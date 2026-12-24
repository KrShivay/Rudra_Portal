import { beforeAll, afterAll, afterEach, describe, expect, it } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { testConfig } from "./helpers.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import {
  agents,
  agentCredentials,
  authSettings,
  auditLog,
  devices,
  agentIdentityProofs,
  entitlements,
  idempotencyKeys,
  pushTokens,
  transactions,
} from "../src/platform/db-schema.js";
import { buildApp } from "../src/app.js";
import { hashPassword, verifyPassword } from "@rd/server-kit/password";
import { createSessionStore } from "../src/platform/session.js";
import { createOtpStore } from "../src/modules/auth/otp.js";
import { createCaptchaProvider } from "../src/modules/auth/captcha.js";
import { createFactorRepository, istDay } from "../src/modules/auth/factor-repository.js";
import { createPushQueue, createPushWorker } from "../src/modules/notifications/push.js";
import { createPushTokenRepository } from "../src/modules/agents/push-tokens.js";
import { Queue } from "bullmq";
import { redisPrefix } from "../src/platform/redis.js";
import { createProofRepository, fixtureProofs } from "../src/modules/auth/proofs.js";
import { Redis } from "ioredis";
import type { Config } from "../src/platform/config.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("P1.2 integration requires Docker in CI");
  available = false;
  console.warn("SKIP P1.2 integration: Docker unavailable");
}
describe.skipIf(!available)("P1.2 real Postgres and Redis", () => {
  let pg: StartedPostgreSqlContainer | undefined, container: StartedTestContainer | undefined;
  let database: Database,
    redis: ReturnType<typeof createRedis>,
    config: Config,
    passwordHash: string,
    pinHash: string,
    tpinHash: string;
  let serial = 100;
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];
  const headers = { origin: "http://localhost:3000", "x-requested-with": "portal" };
  beforeAll(async () => {
    await Promise.all([
      new PostgreSqlContainer("postgres:16").start().then((c) => {
        pg = c;
      }),
      new GenericContainer("redis:7")
        .withExposedPorts(6379)
        .start()
        .then((c) => {
          container = c;
        }),
    ]);
    config = {
      ...testConfig(),
      AUTH_IP_LIMIT: 100,
      AUTH_MOBILE_LIMIT: 100,
      FACTOR_AGENT_LIMIT: 100,
      AUTH_LOCK_THRESHOLD: 2,
      DATABASE_URL: pg!.getConnectionUri(),
      REDIS_URL: `redis://${container!.getHost()}:${container!.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    passwordHash = await hashPassword("fictional-password");
    pinHash = await hashPassword("246810");
    tpinHash = await hashPassword("135790");
  });
  afterEach(async () => {
    for (const app of apps.splice(0)) await app.close();
  });
  afterAll(async () => {
    redis?.disconnect();
    await database?.close();
    await container?.stop();
    await pg?.stop();
  });
  const cookie = (r: { headers: Record<string, unknown> }) =>
    String(r.headers["set-cookie"]).split(";")[0]!;
  async function fixture(
    overrides = {},
    setup: { pin?: boolean; tpin?: boolean; core?: string } = {},
  ) {
    const { pin = true, tpin = true } = setup;
    await redis.flushdb();
    const mobile = `90000${String(++serial).padStart(5, "0")}`;
    const [agent] = await database.db
      .insert(agents)
      .values({ mobile, name: "Fictional Factor Agent", status: "active" })
      .returning();
    const id = agent!.id;
    await database.db.insert(agentCredentials).values({
      agentId: id,
      passwordHash,
      pinHash: pin ? pinHash : null,
      tpinHash: tpin ? tpinHash : null,
      tpinChangedAt: tpin ? new Date() : null,
    });
    await createProofRepository(database.db, config).writeProofs(id, fixtureProofs);
    const messages: Array<{ mobile: string; code: string }> = [];
    const app = await buildApp(
      { ...config, ...overrides },
      {
        database,
        redis,
        smsSender: {
          available: () => true,
          async send(mobile, code) {
            messages.push({ mobile, code });
          },
        },
      },
    );
    apps.push(app);
    const captcha = async () => {
      let answer = "";
      const c = await createCaptchaProvider(
        redis,
        config.CAPTCHA_TTL_SECONDS,
        async (_id, code) => {
          answer = code;
        },
      ).issue();
      return { id: c.id, answer };
    };
    const post = (url: string, payload?: Record<string, unknown>, sid?: string) =>
      app.inject({
        method: "POST",
        url: url.startsWith("/push-tokens") ? `/portal/push/v1${url}` : `/portal/auth/v1${url}`,
        headers: { ...headers, ...(sid ? { cookie: sid } : {}) },
        ...(payload === undefined ? {} : { payload }),
      });
    const login = async (deviceId?: string, password = "fictional-password") =>
      post("/login", {
        mobile,
        password,
        captcha: await captcha(),
        ...(deviceId ? { deviceId } : {}),
      });
    const me = (sid: string) => app.inject({ url: "/portal/auth/v1/me", headers: { cookie: sid } });
    // A session that already passed a second factor, without going through the login flow.
    const active = async (generation = 0) =>
      "__Host-sid=" +
      (
        await createSessionStore(redis, config).create(id, "active", undefined, {
          generation,
          mfaAt: Date.now(),
        })
      ).id;
    return { id, mobile, app, messages, captcha, post, login, me, active };
  }
  it("offers OTP always and PIN only when set and unlocked, without auditing", async () => {
    const f = await fixture();
    const sid = cookie(await f.login());
    const before = await database.db.select().from(auditLog);
    const methods = async () =>
      (await f.app.inject({ url: "/portal/auth/v1/2fa", headers: { cookie: sid } })).json();
    expect(await methods()).toEqual({ methods: ["otp", "pin"] });
    await database.db
      .update(agentCredentials)
      .set({ pinLockedAt: new Date() })
      .where(eq(agentCredentials.agentId, f.id));
    expect(await methods()).toEqual({ methods: ["otp"] });
    await database.db
      .update(agentCredentials)
      .set({ pinLockedAt: null, pinHash: null })
      .where(eq(agentCredentials.agentId, f.id));
    expect(await methods()).toEqual({ methods: ["otp"] });
    expect(await database.db.select().from(auditLog)).toHaveLength(before.length);
    await database.db
      .update(agentCredentials)
      .set({ generation: 1 })
      .where(eq(agentCredentials.agentId, f.id));
    const revoked = await f.app.inject({ url: "/portal/auth/v1/2fa", headers: { cookie: sid } });
    expect(revoked.statusCode).toBe(401);
    expect(revoked.json().code).toBe("SESSION_EXPIRED");
    expect(await database.db.select().from(auditLog)).toHaveLength(before.length);
  });
  it("rejects active and expired sessions on /2fa without audit", async () => {
    const f = await fixture();
    const before = await database.db.select().from(auditLog);
    const activeResponse = await f.app.inject({
      url: "/portal/auth/v1/2fa",
      headers: { cookie: await f.active() },
    });
    expect(activeResponse.statusCode).toBe(409);
    expect(activeResponse.json().code).toBe("ALREADY_ACTIVE");
    const expired = await f.app.inject({ url: "/portal/auth/v1/2fa" });
    expect(expired.statusCode).toBe(401);
    expect(expired.json().code).toBe("SESSION_EXPIRED");
    expect(await database.db.select().from(auditLog)).toHaveLength(before.length);
  });
  it("OTP is hashed, session-bound, single-use and rotates pending session with factor evidence", async () => {
    const f = await fixture(),
      first = cookie(await f.login()),
      second = cookie(await f.login());
    const issued = await f.post("/2fa/otp", undefined, first);
    expect(issued.statusCode).toBe(200);
    const payload = { id: issued.json().id, code: f.messages[0]!.code };
    const raw = await redis.get(`otp:${payload.id}`);
    expect(raw).not.toContain(payload.code);
    expect((await f.post("/2fa/otp/verify", payload, second)).json().code).toBe("OTP_INVALID");
    const response = await f.post("/2fa/otp/verify", payload, first);
    expect(response.statusCode).toBe(200);
    const active = cookie(response);
    expect(active).not.toBe(first);
    expect((await f.me(first)).json().code).toBe("SESSION_EXPIRED");
    expect((await f.me(active)).statusCode).toBe(200);
    expect((await createSessionStore(redis, config).read(active.split("=")[1]))?.mfaAt).toBeTypeOf(
      "number",
    );
    expect((await f.post("/2fa/otp/verify", payload, first)).statusCode).toBe(401);
    await expect(
      createOtpStore(redis, config).consume(
        payload.id,
        payload.code,
        `factor:${createHash("sha256").update(first.split("=")[1]!).digest("hex")}`,
      ),
    ).rejects.toMatchObject({ code: "OTP_EXPIRED" });
  });
  const flowScope = (sid: string) =>
    createHash("sha256")
      .update(`factor:${createHash("sha256").update(sid.split("=")[1]!).digest("hex")}`)
      .digest("hex");
  it("caps OTP sends per flow, keeps the last challenge and ends the login on a refused send", async () => {
    const f = await fixture();
    const sid = cookie(await f.login());
    const first = await f.post("/2fa/otp", undefined, sid);
    expect(first.json()).toMatchObject({ resendIn: config.OTP_RESEND_SECONDS, sendsLeft: 2 });
    const cooldown = await f.post("/2fa/otp", undefined, sid);
    expect(cooldown.json().code).toBe("OTP_RESEND_COOLDOWN");
    expect(Number(cooldown.headers["retry-after"])).toBeGreaterThan(0);
    expect(f.messages).toHaveLength(1);
    const scope = flowScope(sid);
    await redis.del(`otp:cooldown:${scope}`);
    expect((await f.post("/2fa/otp", undefined, sid)).json().sendsLeft).toBe(1);
    await redis.del(`otp:cooldown:${scope}`);
    const last = await f.post("/2fa/otp", undefined, sid);
    expect(last.json()).toMatchObject({ resendIn: null, sendsLeft: 0 });
    await redis.del(`otp:cooldown:${scope}`);
    const denied = await f.post("/2fa/otp", undefined, sid);
    expect(denied.statusCode).toBe(429);
    expect(denied.json().code).toBe("OTP_LIMIT_REACHED");
    expect(denied.headers["set-cookie"]).toContain("Max-Age=0");
    expect(f.messages).toHaveLength(3);
    expect(
      (await f.app.inject({ url: "/portal/auth/v1/2fa", headers: { cookie: sid } })).statusCode,
    ).toBe(401);
    expect(
      (await f.post("/2fa/otp/verify", { id: last.json().id, code: f.messages[2]!.code }, sid))
        .statusCode,
    ).toBe(401);
    // The agent restarts from the password step with a fresh flow.
    const again = cookie(await f.login());
    expect((await f.post("/2fa/otp", undefined, again)).json().sendsLeft).toBe(2);
  });
  it.each([true, false])(
    "recovery send cap has identical responses for known=%s",
    async (known) => {
      const f = await fixture({ OTP_FLOW_MAX_SENDS: 1 });
      const mobile = known ? f.mobile : "9000099999";
      const request = async () =>
        f.post("/recovery/password", { mobile, captcha: await f.captcha() });
      expect((await request()).json()).toMatchObject({ resendIn: null, sendsLeft: 0 });
      const denied = await request();
      expect(denied.statusCode).toBe(429);
      expect(denied.json().code).toBe("OTP_LIMIT_REACHED");
      expect(denied.headers["set-cookie"]).toBeUndefined();
      expect(f.messages).toHaveLength(known ? 1 : 0);
    },
  );
  it("allows OTP_ATTEMPTS tries per OTP, then the OTP is gone; concurrent guesses cannot exceed it", async () => {
    const f = await fixture(),
      sid = cookie(await f.login());
    const issued = await f.post("/2fa/otp", undefined, sid),
      id = issued.json().id;
    expect((await f.post("/2fa/otp", undefined, sid)).json().code).toBe("OTP_RESEND_COOLDOWN");
    await redis.del(`otp:cooldown:${flowScope(sid)}`);
    const next = await f.post("/2fa/otp", undefined, sid);
    expect(
      (await f.post("/2fa/otp/verify", { id, code: f.messages[0]!.code }, sid)).json().code,
    ).toBe("OTP_EXPIRED");
    const nextId = next.json().id,
      correct = f.messages.at(-1)!.code,
      wrong = correct === "000000" ? "111111" : "000000";
    const results = await Promise.all(
      Array.from({ length: 8 }, () => f.post("/2fa/otp/verify", { id: nextId, code: wrong }, sid)),
    );
    expect(results.map((r) => r.json().code).sort()).toEqual([
      ...Array(5).fill("OTP_EXPIRED"),
      ...Array(config.OTP_ATTEMPTS).fill("OTP_INVALID"),
    ]);
    const invalid = results.filter((r) => r.json().code === "OTP_INVALID");
    expect(invalid.map((r) => r.json().attemptsLeft).sort()).toEqual([0, 1, 2]);
    // The tried-out OTP is deleted: even the correct code no longer works.
    expect((await f.post("/2fa/otp/verify", { id: nextId, code: correct }, sid)).json().code).toBe(
      "OTP_EXPIRED",
    );
    // Not the whole flow: a new OTP is still allowed.
    await redis.del(`otp:cooldown:${flowScope(sid)}`);
    expect((await f.post("/2fa/otp", undefined, sid)).statusCode).toBe(200);
  });
  it("ends the login after OTP_FLOW_MAX_WRONG wrong entries across resends", async () => {
    const f = await fixture(),
      sid = cookie(await f.login());
    for (let send = 0; send < 2; send++) {
      await redis.del(`otp:cooldown:${flowScope(sid)}`);
      const issued = await f.post("/2fa/otp", undefined, sid);
      const correct = f.messages.at(-1)!.code,
        wrong = correct === "000000" ? "111111" : "000000";
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = await f.post("/2fa/otp/verify", { id: issued.json().id, code: wrong }, sid);
        if (send === 1 && attempt === 2) {
          expect(result.statusCode).toBe(429);
          expect(result.json().code).toBe("OTP_LIMIT_REACHED");
          expect(result.headers["set-cookie"]).toContain("Max-Age=0");
        } else expect(result.json()).toMatchObject({ code: "OTP_INVALID" });
      }
    }
    expect(
      (await f.app.inject({ url: "/portal/auth/v1/2fa", headers: { cookie: sid } })).statusCode,
    ).toBe(401);
    // No day lock or support lock: a fresh login can request a new OTP.
    const again = cookie(await f.login());
    expect((await f.post("/2fa/otp", undefined, again)).statusCode).toBe(200);
  });
  it("only one concurrent OTP consume wins and Redis TTL really expires", async () => {
    const otp = createOtpStore(redis, { ...config, OTP_TTL_SECONDS: 1 });
    const issued = await otp.issue(randomUUID(), "payload");
    // Use a separate binding for the concurrent race.
    const binding = randomUUID(),
      challenge = await otp.issue(binding, "payload");
    const results = await Promise.allSettled([
      otp.consume(challenge.id, challenge.code, binding),
      otp.consume(challenge.id, challenge.code, binding),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && (await redis.get(`otp:${issued.id}`)) !== null)
      await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await redis.get(`otp:${issued.id}`)).toBeNull();
  });
  const credentialOf = async (id: string) =>
    (await database.db.select().from(agentCredentials).where(eq(agentCredentials.agentId, id)))[0]!;
  it.each(["otp", "pin"] as const)(
    "completed %s login clears password failures",
    async (method) => {
      const f = await fixture();
      await database.db
        .update(agentCredentials)
        .set({ failedCount: 1 })
        .where(eq(agentCredentials.agentId, f.id));
      const sid = cookie(await f.login());
      expect((await credentialOf(f.id)).failedCount).toBe(1);
      let payload: Record<string, unknown> = { code: "246810" };
      if (method === "otp") {
        const issued = await f.post("/2fa/otp", undefined, sid);
        payload = { id: issued.json().id, code: f.messages[0]!.code };
      }
      expect((await f.post(`/2fa/${method}/verify`, payload, sid)).statusCode).toBe(200);
      expect((await credentialOf(f.id)).failedCount).toBe(0);
    },
  );
  it("PIN failures survive password relogin and lock after FACTOR_DAILY_LOCK_THRESHOLD wrong entries", async () => {
    const f = await fixture(),
      sid = cookie(await f.login());
    const wrong = (cookieValue: string) =>
      f.post("/2fa/pin/verify", { code: "000001" }, cookieValue);
    const first = await wrong(sid);
    expect(first.statusCode).toBe(422);
    expect(first.json()).toMatchObject({ code: "PIN_INVALID", attemptsLeft: 2 });
    const nextSid = cookie(await f.login());
    expect((await wrong(nextSid)).json()).toMatchObject({ code: "PIN_INVALID", attemptsLeft: 1 });
    const third = await wrong(nextSid);
    expect(third.statusCode).toBe(403);
    expect(third.json().code).toBe("PIN_LOCKED");
    const row = await credentialOf(f.id);
    expect(row.pinFailedCount).toBe(3);
    expect(row.pinFailedDay).toBe(istDay(new Date()));
    expect(row.pinLockedAt).not.toBeNull();
    // Locked: even the right PIN is rejected, without counting.
    const locked = await f.post("/2fa/pin/verify", { code: "246810" }, nextSid);
    expect(locked.json().code).toBe("PIN_LOCKED");
    expect((await credentialOf(f.id)).pinFailedCount).toBe(3);
  });
  it("a locked PIN leaves the password step, OTP login and /2fa methods working", async () => {
    const f = await fixture();
    await database.db
      .update(agentCredentials)
      .set({ pinLockedAt: new Date() })
      .where(eq(agentCredentials.agentId, f.id));
    const login = await f.login();
    expect(login.statusCode).toBe(403);
    expect(login.json().code).toBe("TWO_FACTOR_REQUIRED");
    const sid = cookie(login);
    expect(
      (await f.app.inject({ url: "/portal/auth/v1/2fa", headers: { cookie: sid } })).json(),
    ).toEqual({
      methods: ["otp"],
    });
    const issued = await f.post("/2fa/otp", undefined, sid);
    const verified = await f.post(
      "/2fa/otp/verify",
      { id: issued.json().id, code: f.messages[0]!.code },
      sid,
    );
    expect(verified.statusCode).toBe(200);
    expect((await f.me(cookie(verified))).statusCode).toBe(200);
  });
  it("a locked TPIN does not affect login or the password step", async () => {
    const f = await fixture();
    await database.db
      .update(agentCredentials)
      .set({ tpinLockedAt: new Date() })
      .where(eq(agentCredentials.agentId, f.id));
    const sid = cookie(await f.login());
    expect((await f.post("/2fa/pin/verify", { code: "246810" }, sid)).statusCode).toBe(200);
  });
  it("locks the password for AUTH_LOCK_SECONDS and unlocks automatically", async () => {
    const f = await fixture({ AUTH_LOCK_THRESHOLD: 5 });
    const wrongLogin = async () =>
      f.post("/login", {
        mobile: f.mobile,
        password: "wrong-password",
        captcha: await f.captcha(),
      });
    for (let i = 0; i < 5; i++)
      expect((await wrongLogin()).json().code).toBe("INVALID_CREDENTIALS");
    const row = await credentialOf(f.id);
    expect(row.failedCount).toBe(5);
    const remaining = row.lockedUntil!.getTime() - Date.now();
    expect(remaining).toBeGreaterThan(3_590_000);
    expect(remaining).toBeLessThanOrEqual(3_600_000);
    expect(await queuedEvents(f.id)).toEqual(["wrong_password", "factor_locked"]);
    // Locked: the right password is refused with the same public error.
    const refused = await f.login();
    expect(refused.statusCode).toBe(401);
    expect(refused.json().code).toBe("INVALID_CREDENTIALS");
    await database.db
      .update(agentCredentials)
      .set({ lockedUntil: new Date(Date.now() - 1000) })
      .where(eq(agentCredentials.agentId, f.id));
    expect((await f.login()).json().code).toBe("TWO_FACTOR_REQUIRED");
    // After expiry a wrong password starts a fresh count instead of re-locking at once.
    await wrongLogin();
    const fresh = await credentialOf(f.id);
    expect(fresh.failedCount).toBe(1);
    expect(fresh.lockedUntil).toBeNull();
  });
  describe.each(["pin", "tpin"] as const)("%s daily lockout (Postgres only)", (kind) => {
    const wrongSecret = "000001",
      rightSecret = kind === "pin" ? "246810" : "135790";
    let at = new Date("2026-11-17T06:00:00Z");
    const repo = () => createFactorRepository(database, config, () => at);
    const read = async (id: string) => {
      const row = await credentialOf(id);
      return kind === "pin"
        ? { count: row.pinFailedCount, day: row.pinFailedDay, lockedAt: row.pinLockedAt }
        : { count: row.tpinFailedCount, day: row.tpinFailedDay, lockedAt: row.tpinLockedAt };
    };
    const verify = (id: string, secret: string) => repo().verifyFactor(kind, id, secret, 0);
    it("locks on the third wrong entry of one IST day and rejects further entries uncounted", async () => {
      at = new Date("2026-11-17T06:00:00Z");
      const f = await fixture();
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "invalid", attemptsLeft: 2 });
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "invalid", attemptsLeft: 1 });
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "locked", justLocked: true });
      expect(await verify(f.id, rightSecret)).toEqual({ status: "locked" });
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "locked" });
      const state = await read(f.id);
      expect(state).toMatchObject({ count: 3, day: "2026-11-17" });
      expect(state.lockedAt).toEqual(at);
    });
    it("resets below-limit counts at IST midnight", async () => {
      at = new Date("2026-11-17T18:29:59Z");
      const f = await fixture();
      await verify(f.id, wrongSecret);
      await verify(f.id, wrongSecret);
      expect((await read(f.id)).day).toBe("2026-11-17");
      // 18:30 UTC is 00:00 IST of the next day.
      at = new Date("2026-11-17T18:30:00Z");
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "invalid", attemptsLeft: 2 });
      expect(await read(f.id)).toMatchObject({ count: 1, day: "2026-11-18", lockedAt: null });
    });
    it("a correct entry between failures does not reset the count", async () => {
      at = new Date("2026-11-17T06:00:00Z");
      const f = await fixture();
      await verify(f.id, wrongSecret);
      expect(await verify(f.id, rightSecret)).toEqual({ status: "ok" });
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "invalid", attemptsLeft: 1 });
      expect(await verify(f.id, rightSecret)).toEqual({ status: "ok" });
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "locked", justLocked: true });
    });
    it("concurrent wrong attempts neither exceed nor skip the threshold", async () => {
      at = new Date("2026-11-17T06:00:00Z");
      const f = await fixture();
      const results = await Promise.all(Array.from({ length: 8 }, () => verify(f.id, wrongSecret)));
      expect(results.filter((r) => r.status === "invalid")).toHaveLength(2);
      expect(results.filter((r) => r.status === "locked")).toHaveLength(6);
      expect(
        results.flatMap((r) => (r.status === "invalid" ? [r.attemptsLeft] : [])).sort(),
      ).toEqual([1, 2]);
      expect((await read(f.id)).count).toBe(3);
    });
    it("the lock lives in Postgres and survives a Redis flush", async () => {
      at = new Date("2026-11-17T06:00:00Z");
      const f = await fixture();
      for (let i = 0; i < 3; i++) await verify(f.id, wrongSecret);
      await redis.flushdb();
      expect(await verify(f.id, rightSecret)).toEqual({ status: "locked" });
    });
    it("reports a stale generation and an unset factor without counting", async () => {
      const f = await fixture({}, { pin: kind !== "pin", tpin: kind !== "tpin" });
      expect(await verify(f.id, wrongSecret)).toEqual({ status: "unset" });
      expect(await repo().verifyFactor(kind, f.id, wrongSecret, 7)).toEqual({ status: "stale" });
      expect((await read(f.id)).count).toBe(0);
    });
  });
  it("istDay switches at 18:30 UTC", () => {
    expect(istDay(new Date("2026-11-17T18:29:59.999Z"))).toBe("2026-11-17");
    expect(istDay(new Date("2026-11-17T18:30:00Z"))).toBe("2026-11-18");
  });
  const pan = { type: "pan", value: fixtureProofs.pan };
  const dob = { type: "dob", value: fixtureProofs.dob };
  const tpin = { type: "tpin", value: "135790" };
  const newPassword = "Monsoon-Lantern-82-Ridge";
  const newPin = "246801";
  const dig = (value: string) => createHash("sha256").update(value).digest("hex");
  const wrongCode = (code: string) => (code === "000000" ? "000001" : "000000");
  async function registerPushForReset(agentId: string) {
    const deviceId = randomUUID();
    await createPushTokenRepository(database).upsert(agentId, {
      deviceId,
      token: `fictional-reset-test-${deviceId}`,
      platform: "web",
    });
    return deviceId;
  }
  async function recoverPassword(f: Awaited<ReturnType<typeof fixture>>, wrongs = 0) {
    const issued = await f.post("/recovery/password", {
      mobile: f.mobile,
      captcha: await f.captcha(),
    });
    expect(issued.statusCode).toBe(200);
    const code = f.messages.at(-1)!.code;
    const body = { mobile: f.mobile, id: issued.json().id, code };
    for (let i = 0; i < wrongs; i++) {
      const r = await f.post("/recovery/password/verify", { ...body, code: wrongCode(code) });
      expect(r.json()).toMatchObject({ code: "OTP_INVALID", attemptsLeft: 2 - i });
    }
    const verified = await f.post("/recovery/password/verify", body);
    expect(verified.statusCode).toBe(200);
    expect((await f.post("/recovery/password/verify", body)).json().code).toBe("OTP_EXPIRED");
    return {
      resetToken: verified.json().resetToken,
      secret: { type: "pin", value: "246810" },
      proof: pan,
      newPassword,
    };
  }
  async function recoverPin(f: Awaited<ReturnType<typeof fixture>>, sid: string) {
    const issued = await f.post("/recovery/pin", undefined, sid);
    expect(issued.statusCode).toBe(200);
    const body = { id: issued.json().id, code: f.messages.at(-1)!.code };
    const verified = await f.post("/recovery/pin/verify", body, sid);
    expect(verified.statusCode).toBe(200);
    return { resetToken: verified.json().resetToken, proof: dob, newPin };
  }
  it("changes password through the setup gate after applying the login lock rules", async () => {
    const f = await fixture({ AUTH_LOCK_THRESHOLD: 5 });
    const sid = await f.active(),
      other = await f.active();
    const change = (currentPassword: string, replacement = newPassword) =>
      f.post("/password/change", { currentPassword, newPassword: replacement }, sid);
    await database.db
      .update(agentCredentials)
      .set({ mustChange: true })
      .where(eq(agentCredentials.agentId, f.id));
    expect((await f.me(sid)).json().required).toContain("password_change");
    for (let i = 1; i <= 5; i++) {
      expect((await change("wrong-password")).json().code).toBe("INVALID_CREDENTIALS");
      expect((await credentialOf(f.id)).failedCount).toBe(i);
    }
    const lockedUntil = (await credentialOf(f.id)).lockedUntil!.getTime();
    expect(lockedUntil - Date.now()).toBeGreaterThan(3_590_000);
    expect(lockedUntil - Date.now()).toBeLessThanOrEqual(3_600_000);
    expect((await change("fictional-password")).statusCode).toBe(401);
    expect(await queuedEvents(f.id)).toEqual(["wrong_password", "factor_locked"]);
    await database.db
      .update(agentCredentials)
      .set({ lockedUntil: new Date(0) })
      .where(eq(agentCredentials.agentId, f.id));
    const weak = await change("fictional-password", `Lantern-${f.mobile.slice(-6)}-Ridge`);
    expect(weak.statusCode).toBe(422);
    expect(weak.json().code).toBe("WEAK_PASSWORD");
    expect(weak.headers["set-cookie"]).toBeUndefined();
    expect((await f.me(sid)).json().required).toContain("password_change");
    const changed = await change("fictional-password");
    expect(changed.statusCode).toBe(200);
    expect((await f.me(cookie(changed))).json().required).toEqual([]);
    expect((await f.me(other)).statusCode).toBe(401);
    expect((await f.me(sid)).statusCode).toBe(401);
    expect(await credentialOf(f.id)).toMatchObject({
      generation: 1,
      mustChange: false,
      failedCount: 0,
      lockedUntil: null,
    });
    expect((await f.login(undefined, newPassword)).json().code).toBe("TWO_FACTOR_REQUIRED");
  });
  it("changes PIN with policy errors outside the IST-day failure count and rotates on success", async () => {
    const f = await fixture();
    const sid = await f.active();
    const change = (currentPin: string, value: string) =>
      f.post("/pin/change", { currentPin, newPin: value }, sid);
    expect((await change("000000", "123456")).json().code).toBe("PIN_TOO_WEAK");
    expect((await change("000000", tpin.value)).json()).toMatchObject({
      code: "PIN_INVALID",
      attemptsLeft: 2,
    });
    expect((await change("246810", tpin.value)).json().code).toBe("TPIN_SAME_AS_PIN");
    expect((await credentialOf(f.id)).pinFailedCount).toBe(1);
    const changed = await change("246810", newPin);
    expect(changed.statusCode).toBe(200);
    expect((await f.me(sid)).statusCode).toBe(401);
    expect((await f.me(cookie(changed))).statusCode).toBe(200);
    expect(await credentialOf(f.id)).toMatchObject({
      generation: 1,
      pinFailedCount: 0,
      pinFailedDay: null,
    });
  });
  it("counts PIN change failures to the support lock and sends both alerts once", async () => {
    const f = await fixture(),
      sid = await f.active();
    for (const remaining of [2, 1, 0]) {
      const result = await f.post("/pin/change", { currentPin: "000000", newPin }, sid);
      expect(result.json()).toMatchObject(
        remaining ? { code: "PIN_INVALID", attemptsLeft: remaining } : { code: "PIN_LOCKED" },
      );
    }
    expect(await credentialOf(f.id)).toMatchObject({
      pinFailedCount: 3,
      pinFailedDay: istDay(new Date()),
      pinLockedAt: expect.any(Date),
    });
    expect(await queuedEvents(f.id)).toEqual(["wrong_pin", "factor_locked"]);
  });
  it("requires TPIN change OTP and a set, unlocked TPIN; blocks money and enqueues the change", async () => {
    const f = await fixture(),
      sid = await f.active();
    const change = (id: string, code: string) =>
      f.post("/tpin/change", { id, code, newTpin: newPin }, sid);
    expect((await change(randomUUID(), "000000")).json().code).toBe("OTP_EXPIRED");
    const otp = await f.post("/tpin/change/otp", undefined, sid);
    expect(otp.statusCode).toBe(200);
    const id = otp.json().id,
      code = f.messages[0]!.code;
    await database.db
      .update(agentCredentials)
      .set({ tpinLockedAt: new Date() })
      .where(eq(agentCredentials.agentId, f.id));
    expect((await change(id, code)).json().code).toBe("TPIN_LOCKED");
    await database.db
      .update(agentCredentials)
      .set({ tpinLockedAt: null, tpinHash: null })
      .where(eq(agentCredentials.agentId, f.id));
    expect((await change(id, code)).json().code).toBe("TPIN_SETUP_REQUIRED");
    await database.db
      .update(agentCredentials)
      .set({ tpinHash })
      .where(eq(agentCredentials.agentId, f.id));
    const changed = await change(id, code);
    expect(changed.statusCode).toBe(200);
    const row = await credentialOf(f.id);
    expect(row.moneyBlockedUntil!.getTime() - row.tpinChangedAt!.getTime()).toBe(
      config.MONEY_COOLDOWN_SECONDS * 1000,
    );
    expect(row).toMatchObject({ generation: 1, tpinFailedCount: 0 });
    expect(await queuedEvents(f.id)).toEqual(["tpin_changed"]);
    await database.db
      .insert(entitlements)
      .values({ agentId: f.id, serviceCode: "recharge", enabled: true });
    const money = await f.app.inject({
      method: "POST",
      url: "/portal/transactions/v1/transactions",
      headers: { ...headers, cookie: cookie(changed), "idempotency-key": randomUUID() },
      payload: {
        service: "recharge",
        amount: 100,
        details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
        tpin: newPin,
      },
    });
    expect(money.json().code).toBe("MONEY_COOLDOWN");
    expect(Number(money.headers["retry-after"])).toBeGreaterThan(0);
  });
  it("shares TPIN change OTP limits across sends and keeps the active session", async () => {
    const f = await fixture(),
      sid = await f.active();
    for (let send = 0; send < 2; send++) {
      const otp = await f.post("/tpin/change/otp", undefined, sid);
      expect(otp.statusCode).toBe(200);
      const code = wrongCode(f.messages.at(-1)!.code);
      for (let i = 0; i < 3; i++) {
        const result = await f.post(
          "/tpin/change",
          { id: otp.json().id, code, newTpin: newPin },
          sid,
        );
        expect(result.json()).toMatchObject(
          send === 1 && i === 2
            ? { code: "OTP_LIMIT_REACHED" }
            : { code: "OTP_INVALID", attemptsLeft: 2 - i },
        );
      }
      await redis.del(`otp:cooldown:${dig(`tpin-change:${dig(sid.split("=")[1]!)}`)}`);
    }
    expect((await f.me(sid)).statusCode).toBe(200);
    await expect.poll(() => queuedEvents(f.id)).toEqual(["wrong_otp"]);
  });
  it("counts wrong PIN, PAN and DOB together with wrong OTPs without touching the PIN lock", async () => {
    const f = await fixture();
    const body = await recoverPassword(f, 2);
    const path = "/recovery/password/reset";
    for (const [index, update] of [
      { secret: { type: "pin", value: "000000" } },
      { proof: { ...pan, value: "ZZZZZ9999Z" } },
      { proof: { ...dob, value: "1990-02-01" } },
    ].entries())
      expect((await f.post(path, { ...body, ...update })).json()).toMatchObject({
        code: "PROOF_INVALID",
        attemptsLeft: 3 - index,
      });
    expect(
      (await f.post(path, { ...body, secret: { type: "pin", value: "000000" } })).json().code,
    ).toBe("OTP_LIMIT_REACHED");
    expect((await f.post(path, body)).json().code).toBe("OTP_EXPIRED");
    expect(await credentialOf(f.id)).toMatchObject({
      generation: 0,
      pinFailedCount: 0,
      pinLockedAt: null,
    });
    await expect.poll(() => queuedEvents(f.id)).toEqual(["wrong_otp", "wrong_pin"]);
  });
  it.each([pan, dob])("recovers an app-only agent with TPIN and %j", async (proof) => {
    const f = await fixture({}, { pin: false });
    const result = await f.post("/recovery/password/reset", {
      ...(await recoverPassword(f)),
      secret: { type: "tpin", value: "135790" },
      proof,
    });
    expect(result.statusCode).toBe(200);
    expect(await credentialOf(f.id)).toMatchObject({
      pinHash: null,
      passwordResetAt: expect.any(Date),
      generation: 1,
    });
  });

  it("charges wrong TPINs to the shared factor and recovery budgets", async () => {
    const f = await fixture({ FACTOR_AGENT_LIMIT: 1 });
    const body = { ...(await recoverPassword(f)), secret: { type: "tpin", value: "000001" } };
    const reset = () => f.post("/recovery/password/reset", body);
    expect((await reset()).json()).toMatchObject({ code: "PROOF_INVALID", attemptsLeft: 5 });
    expect((await credentialOf(f.id)).tpinFailedCount).toBe(1);
    expect((await reset()).json().code).toBe("RATE_LIMITED");
  });

  it("refuses password recovery with a locked TPIN", async () => {
    const f = await fixture();
    const body = { ...(await recoverPassword(f)), secret: { type: "tpin", value: "135790" } };
    await database.db
      .update(agentCredentials)
      .set({ tpinLockedAt: new Date() })
      .where(eq(agentCredentials.agentId, f.id));
    const result = await f.post("/recovery/password/reset", body);
    expect(result.statusCode).toBe(403);
    expect(result.json().code).toBe("TPIN_LOCKED");
  });

  it.each(["missing", "locked"])(
    "password reset treats a %s PIN as a failed proof",
    async (state) => {
      const f = await fixture();
      await database.db
        .update(agentCredentials)
        .set(state === "missing" ? { pinHash: null } : { pinLockedAt: new Date() })
        .where(eq(agentCredentials.agentId, f.id));
      const result = await f.post("/recovery/password/reset", await recoverPassword(f));
      expect(result.json()).toMatchObject({ code: "PROOF_INVALID", attemptsLeft: 5 });
      expect((await credentialOf(f.id)).pinFailedCount).toBe(0);
    },
  );
  it("password reset succeeds only once, revokes sessions, and allows login with the new password", async () => {
    const f = await fixture(),
      a = await f.active(),
      b = cookie(await f.login());
    const [other] = await database.db
      .insert(agents)
      .values({
        mobile: `90000${String(++serial).padStart(5, "0")}`,
        name: "Other",
        status: "active",
      })
      .returning();
    const otherDevice = await registerPushForReset(other!.id);
    await registerPushForReset(f.id);
    await registerPushForReset(f.id);
    const body = await recoverPassword(f);
    const weak = await f.post("/recovery/password/reset", {
      ...body,
      newPassword: "W3lc0m3@2026!",
    });
    expect(weak.statusCode).toBe(422);
    expect(weak.json().code).toBe("WEAK_PASSWORD");
    const results = await Promise.all([1, 2].map(() => f.post("/recovery/password/reset", body)));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 422]);
    expect(results.find((r) => r.statusCode === 422)!.json().code).toBe("OTP_EXPIRED");
    expect((await f.me(a)).statusCode).toBe(401);
    expect((await f.me(b)).statusCode).toBe(401);
    expect(await redis.zcard(`agent:${f.id}:sessions`)).toBe(0);
    expect(await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id))).toEqual(
      [],
    );
    expect(
      await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, other!.id)),
    ).toEqual([expect.objectContaining({ deviceId: otherDevice })]);
    expect((await f.login(undefined, newPassword)).json().code).toBe("TWO_FACTOR_REQUIRED");
    expect(await credentialOf(f.id)).toMatchObject({
      generation: 1,
      failedCount: 0,
      lockedUntil: null,
    });
    const rows = await database.db.select().from(auditLog);
    expect(rows).toContainEqual(
      expect.objectContaining({ action: "auth.recovery.reset", meta: { kind: "password" } }),
    );
    expect(JSON.stringify(rows)).not.toContain(body.resetToken);
    expect(JSON.stringify(rows)).not.toContain(newPassword);
    expect(JSON.stringify(rows)).not.toContain(fixtureProofs.pan);
  });
  it("password recovery gives missing accounts the same issue and failed proof responses", async () => {
    const f = await fixture();
    const missing = "9999999999";
    const request = (mobile: string) =>
      f.captcha().then((captcha) => f.post("/recovery/password", { mobile, captcha }));
    const knownIssue = await request(f.mobile),
      missingIssue = await request(missing);
    expect(missingIssue.statusCode).toBe(knownIssue.statusCode);
    expect(missingIssue.json()).toEqual({ ...knownIssue.json(), id: expect.any(String) });
    expect(f.messages).toHaveLength(1);
    const responses = [];
    for (const [mobile, agentId] of [
      [f.mobile, f.id],
      [missing, null],
    ] as const) {
      const binding = `recovery:password:${dig(mobile)}`;
      await redis.del(`otp:cooldown:${dig(binding)}`);
      const issued = await createOtpStore(redis, config).issue(
        binding,
        JSON.stringify({ kind: "password", agentId, generation: 0, binding }),
      );
      const verified = await f.post("/recovery/password/verify", {
        mobile,
        id: issued.id,
        code: issued.code,
      });
      const response = await f.post("/recovery/password/reset", {
        resetToken: verified.json().resetToken,
        secret: { type: "tpin", value: "000000" },
        proof: pan,
        newPassword,
      });
      expect(response.statusCode).toBe(422);
      responses.push(response.json());
    }
    expect(responses[0]).toMatchObject({ code: "PROOF_INVALID", attemptsLeft: 5 });
    expect(responses[1]).toEqual({ ...responses[0], requestId: expect.any(String) });
  });
  it("PIN recovery requires pending 2FA and rejects a locked PIN", async () => {
    const f = await fixture(),
      sid = cookie(await f.login());
    expect((await f.post("/recovery/pin")).json().code).toBe("SESSION_EXPIRED");
    expect((await f.post("/recovery/pin", undefined, await f.active())).json().code).toBe(
      "TWO_FACTOR_REQUIRED",
    );
    await database.db
      .update(agentCredentials)
      .set({ pinLockedAt: new Date() })
      .where(eq(agentCredentials.agentId, f.id));
    expect((await f.post("/recovery/pin", undefined, sid)).json().code).toBe("PIN_LOCKED");
  });
  it("keeps PIN verify and reset tied to the issuing session and rejects expired tokens", async () => {
    const f = await fixture(),
      sid = cookie(await f.login()),
      another = cookie(await f.login());
    const issued = await f.post("/recovery/pin", undefined, sid);
    const body = { id: issued.json().id, code: f.messages[0]!.code };
    expect((await f.post("/recovery/pin/verify", body)).statusCode).toBe(401);
    expect((await f.post("/recovery/pin/verify", body, another)).json().code).toBe("OTP_INVALID");
    expect(
      (await f.post("/recovery/password/verify", { ...body, mobile: f.mobile })).json().code,
    ).toBe("OTP_INVALID");
    const verified = await f.post("/recovery/pin/verify", body, sid);
    const resetToken = verified.json().resetToken;
    const reset = { resetToken, proof: dob, newPin };
    expect((await f.post("/recovery/pin/reset", reset, another)).json().code).toBe("OTP_EXPIRED");
    await redis.del(`reset:${dig(resetToken)}`);
    expect((await f.post("/recovery/pin/reset", reset, sid)).json().code).toBe("OTP_EXPIRED");
    expect((await credentialOf(f.id)).generation).toBe(0);
  });
  it.each([tpin, pan, dob])("resets PIN with $type and revokes sessions", async (proof) => {
    const f = await fixture(),
      sid = cookie(await f.login()),
      other = await f.active();
    const deviceId = await registerPushForReset(f.id);
    const body = await recoverPin(f, sid);
    const matchingPin = await f.post(
      "/recovery/pin/reset",
      { ...body, proof, newPin: tpin.value },
      sid,
    );
    expect(matchingPin.statusCode).toBe(422);
    expect(matchingPin.json().code).toBe("TPIN_SAME_AS_PIN");
    expect(await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id))).toEqual(
      [expect.objectContaining({ deviceId })],
    );
    const reset = await f.post("/recovery/pin/reset", { ...body, proof }, sid);
    expect(reset.statusCode).toBe(200);
    expect(String(reset.headers["set-cookie"])).toContain("__Host-sid=;");
    expect((await f.me(sid)).statusCode).toBe(401);
    expect((await f.me(other)).statusCode).toBe(401);
    expect(await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id))).toEqual(
      [],
    );
    const pending = cookie(await f.login());
    expect((await f.post("/2fa/pin/verify", { code: newPin }, pending)).statusCode).toBe(200);
  });
  it("checks new PIN policy first and never counts wrong TPIN proofs toward the support lock", async () => {
    const f = await fixture(),
      sid = cookie(await f.login());
    const body = { ...(await recoverPin(f, sid)), proof: { ...tpin, value: "000000" } };
    const reset = (data: typeof body) => f.post("/recovery/pin/reset", data, sid);
    expect((await reset({ ...body, newPin: "123456" })).json().code).toBe("PIN_TOO_WEAK");
    expect((await reset({ ...body, newPin: tpin.value })).json()).toMatchObject({
      code: "PROOF_INVALID",
      attemptsLeft: 5,
    });
    for (const attemptsLeft of [4, 3]) {
      expect((await reset(body)).json()).toMatchObject({ code: "PROOF_INVALID", attemptsLeft });
    }
    const lockedAt = new Date();
    await database.db
      .update(agentCredentials)
      .set({ tpinLockedAt: lockedAt })
      .where(eq(agentCredentials.agentId, f.id));
    expect((await reset({ ...body, proof: tpin })).json()).toMatchObject({
      code: "PROOF_INVALID",
      attemptsLeft: 2,
    });
    expect(await credentialOf(f.id)).toMatchObject({ tpinFailedCount: 0, tpinLockedAt: lockedAt });
    await expect.poll(() => queuedEvents(f.id)).toEqual(["wrong_tpin"]);
  });
  it.each(["change", "reset"] as const)(
    "rate limits PIN %s matches without changing credentials or sending alerts",
    async (flow) => {
      const agentLimit = 2;
      const f = await fixture({ FACTOR_AGENT_LIMIT: agentLimit });
      const sid = flow === "change" ? await f.active() : cookie(await f.login());
      const payload = flow === "change" ? { currentPin: "246810" } : await recoverPin(f, sid);
      const path = flow === "change" ? "/pin/change" : "/recovery/pin/reset";
      const before = await credentialOf(f.id);
      const attempt = () => f.post(path, { ...payload, newPin: tpin.value }, sid);
      for (let i = 0; i < agentLimit; i++) {
        const response = await attempt();
        expect(response.statusCode).toBe(422);
        expect(response.json().code).toBe("TPIN_SAME_AS_PIN");
      }
      const limited = await attempt();
      expect(limited.statusCode).toBe(429);
      expect(limited.json().code).toBe("RATE_LIMITED");
      expect(await credentialOf(f.id)).toEqual(before);
      expect(await queuedEvents(f.id)).toEqual([]);
    },
  );
  it("stores only HMACs and verifies older rows after switching pepper versions", async () => {
    const f = await fixture();
    const v1 = createProofRepository(database.db, config);
    const v2 = createProofRepository(database.db, {
      ...config,
      IDENTITY_PEPPER_CURRENT_VERSION: "2",
      IDENTITY_PEPPER_V2: "2".repeat(32),
    });
    expect(v1.proofHmac("pan", "  abcde1234f  ", "1")).toBe(
      v1.proofHmac("pan", fixtureProofs.pan, "1"),
    );
    const [stored] = await database.db
      .select()
      .from(agentIdentityProofs)
      .where(eq(agentIdentityProofs.agentId, f.id));
    expect(stored).toMatchObject({
      pepperVersion: "1",
      panHmac: expect.stringMatching(/^[a-f0-9]{64}$/),
      dobHmac: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(JSON.stringify(stored)).not.toContain(fixtureProofs.pan);
    expect(JSON.stringify(stored)).not.toContain(fixtureProofs.dob);
    expect(await v2.checkProof(f.id, "pan", "abcde1234f")).toBe(true);
    await expect(v2.writeProofs(f.id, { pan: fixtureProofs.pan })).rejects.toThrow(
      "Pepper rotation",
    );
    await v2.writeProofs(f.id, fixtureProofs);
    expect(await v2.checkProof(f.id, "dob", fixtureProofs.dob)).toBe(true);
    expect(await v2.checkProof(null, "dob", fixtureProofs.dob)).toBe(false);
  });
  async function queuedEvents(agentId: string) {
    const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
    const queue = new Queue("push", { connection, prefix: `${redisPrefix(config)}queue` });
    try {
      return (await queue.getJobs(["waiting"], 0, -1, true))
        .filter((job) => job.data.agentId === agentId)
        .map((job) => job.data.event);
    } finally {
      await queue.close();
      connection.disconnect();
    }
  }
  it("remembers login devices, alerts on unfamiliar devices, and leaves another agent's row alone", async () => {
    const f = await fixture();
    const deviceId = randomUUID(),
      newer = randomUUID(),
      foreign = randomUUID();
    const [other] = await database.db
      .insert(agents)
      .values({ mobile: "9000099988", name: "Other", status: "active" })
      .returning();
    await database.db.insert(devices).values({ id: foreign, agentId: other!.id, label: "web" });
    const complete = async (device?: string) => {
      const verified = await f.post(
        "/2fa/pin/verify",
        { code: "246810" },
        cookie(await f.login(device)),
      );
      expect(verified.statusCode).toBe(200);
      return verified;
    };
    const first = await complete(deviceId);
    const firstSession = await createSessionStore(redis, config).peek(cookie(first).split("=")[1]);
    expect(firstSession?.deviceId).toBe(deviceId);
    await complete(deviceId);
    expect(await queuedEvents(f.id)).toEqual([]);
    await complete(newer);
    expect(await queuedEvents(f.id)).toEqual(["new_device_login"]);
    await complete(newer);
    await complete(foreign);
    await complete();
    expect(await queuedEvents(f.id)).toEqual(Array(3).fill("new_device_login"));
    const rows = await database.db.select().from(devices).where(eq(devices.agentId, f.id));
    expect(rows.map(({ id }) => id).sort()).toEqual([deviceId, newer].sort());
  });
  it.each([true, false])("caps daily recovery SMS across IP windows, known=%s", async (known) => {
    const f = await fixture({ RECOVERY_SMS_DAILY_LIMIT: 2 });
    const mobile = known ? f.mobile : "9999999999";
    const request = async (ip: string) =>
      f.app.inject({
        method: "POST",
        url: "/portal/auth/v1/recovery/password",
        remoteAddress: ip,
        headers,
        payload: { mobile, captcha: await f.captcha() },
      });
    for (let i = 0; i < 2; i++) {
      expect((await request(`203.0.113.${i + 1}`)).statusCode).toBe(200);
      for (const key of await redis.keys(`${redis.options.keyPrefix}otp:cooldown:*`))
        await redis.del(key.slice(String(redis.options.keyPrefix).length));
    }
    expect((await request("203.0.113.3")).json().code).toBe("RATE_LIMITED");
    expect(f.messages).toHaveLength(known ? 2 : 0);
    const keys = await redis.keys(`${redis.options.keyPrefix}rl:factor:recovery-daily:*`);
    expect(keys).toHaveLength(1);
    const ttl = await redis.ttl(keys[0]!.slice(String(redis.options.keyPrefix).length));
    expect(ttl).toBeGreaterThan(86000);
    expect(ttl).toBeLessThanOrEqual(86400);
  });
  it("invalid captchas do not consume a victim's mobile recovery quota", async () => {
    const f = await fixture({ AUTH_MOBILE_LIMIT: 1 });
    for (let i = 0; i < 2; i++)
      expect(
        (
          await f.post("/recovery/password", {
            mobile: f.mobile,
            captcha: { id: randomUUID(), answer: "wrong" },
          })
        ).json().code,
      ).toBe("CAPTCHA_INVALID");
    expect(
      (await f.post("/recovery/password", { mobile: f.mobile, captcha: await f.captcha() }))
        .statusCode,
    ).toBe(200);
    expect(
      (await f.post("/recovery/password", { mobile: f.mobile, captcha: await f.captcha() })).json()
        .code,
    ).toBe("RATE_LIMITED");
    expect(await redis.keys(`${redis.options.keyPrefix}rl:p12:*`)).toHaveLength(0);
    expect((await redis.keys(`${redis.options.keyPrefix}rl:factor:*`)).length).toBeGreaterThan(0);
  });
  it("generation rejects a late rotation after reset, even if the index missed the new ID", async () => {
    const f = await fixture(),
      sid = cookie(await f.login());
    const store = createSessionStore(redis, config),
      prior = await store.read(sid.split("=")[1]);
    expect(
      await createFactorRepository(database, config).reset(f.id, "pin", "654321", 0),
    ).toMatchObject({ status: "ok" });
    await store.revokeAll(f.id);
    const stale = await store.create(f.id, "active", prior!.expiresAt, {
      generation: prior!.generation,
    });
    expect((await f.me(`__Host-sid=${stale.id}`)).json().code).toBe("SESSION_EXPIRED");
    expect(
      (await f.post("/tpin/setup", { tpin: "135790" }, `__Host-sid=${stale.id}`)).statusCode,
    ).toBe(401);
  });
  it("successful PIN logins preserve factor failure budgets and failed PINs exhaust them", async () => {
    const f = await fixture({ FACTOR_IP_LIMIT: 1, FACTOR_AGENT_LIMIT: 1, AUTH_MOBILE_LIMIT: 1 });
    for (let i = 0; i < 3; i++) {
      const result = await f.post("/2fa/pin/verify", { code: "246810" }, cookie(await f.login()));
      expect(result.statusCode).toBe(200);
    }
    const sid = cookie(await f.login());
    expect((await f.post("/2fa/pin/verify", { code: "000001" }, sid)).json().code).toBe(
      "PIN_INVALID",
    );
    expect((await f.post("/2fa/pin/verify", { code: "246810" }, sid)).json().code).toBe(
      "RATE_LIMITED",
    );
  });
  it.each(["device", "token"] as const)(
    "push %s registration transfers the destination to the latest active agent",
    async (key) => {
      const f = await fixture(),
        pending = cookie(await f.login()),
        deviceId = randomUUID();
      const payload = { deviceId, token: "fictional-push-token-" + f.id, platform: "web" };
      expect((await f.post("/push-tokens", payload, pending)).statusCode).toBe(403);
      const sid = await f.active();
      expect((await f.post("/push-tokens", payload, sid)).statusCode).toBe(200);
      expect((await f.post("/push-tokens", payload, sid)).statusCode).toBe(200);
      expect(
        await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id)),
      ).toHaveLength(1);
      const [other] = await database.db
        .insert(agents)
        .values({
          mobile: "90000" + String(++serial).padStart(5, "0"),
          name: "Fictional Other",
          status: "active",
        })
        .returning();
      await database.db.insert(agentCredentials).values({ agentId: other!.id, passwordHash });
      const otherSid =
        "__Host-sid=" + (await createSessionStore(redis, config).create(other!.id, "active")).id;
      const moved =
        key === "device"
          ? { ...payload, token: "fictional-new-token-" + other!.id }
          : { ...payload, deviceId: randomUUID() };
      const competing = await Promise.all([
        f.post("/push-tokens", payload, sid),
        f.post("/push-tokens", moved, otherSid),
      ]);
      expect(competing.map((result) => result.statusCode)).toEqual([200, 200]);
      expect((await f.post("/push-tokens", moved, otherSid)).statusCode).toBe(200);
      expect(
        await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id)),
      ).toHaveLength(0);
      expect(
        await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, other!.id)),
      ).toEqual([expect.objectContaining({ deviceId: moved.deviceId, token: moved.token })]);
      // A late logout from the previous owner cannot remove B's registration.
      expect((await f.post("/logout", { deviceId }, sid)).statusCode).toBe(200);
      expect(
        await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, other!.id)),
      ).toHaveLength(1);
      expect(
        (
          await f.app.inject({
            method: "DELETE",
            url: "/portal/push/v1/push-tokens",
            headers: { ...headers, cookie: otherSid },
            payload: { deviceId: moved.deviceId },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, other!.id)),
      ).toHaveLength(0);
    },
  );
  it("logout unregisters only the supplied browser device and revokes its session", async () => {
    const f = await fixture(),
      sid = await f.active(),
      deviceId = randomUUID(),
      otherDevice = randomUUID();
    await f.post(
      "/push-tokens",
      { deviceId, token: "fictional-logout-token-" + f.id, platform: "web" },
      sid,
    );
    await f.post(
      "/push-tokens",
      { deviceId: otherDevice, token: "fictional-other-device-" + f.id, platform: "web" },
      sid,
    );
    const loggedOut = await f.post("/logout", { deviceId }, sid);
    expect(loggedOut.statusCode).toBe(200);
    expect(loggedOut.headers["set-cookie"]).toContain("Max-Age=0");
    expect((await f.me(sid)).statusCode).toBe(401);
    expect(await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id))).toEqual(
      [expect.objectContaining({ deviceId: otherDevice })],
    );
    expect((await f.post("/logout", { deviceId })).statusCode).toBe(200);
  });
  it("BullMQ resolves tokens and delivers via the injected fake sender", async () => {
    const f = await fixture(),
      sid = await f.active();
    await f.post(
      "/push-tokens",
      { deviceId: randomUUID(), token: "fictional-delivery-token", platform: "web" },
      sid,
    );
    const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
    const queue = createPushQueue(connection, config),
      deliveries: string[] = [];
    const worker = createPushWorker(connection, config, createPushTokenRepository(database), {
      async send(token) {
        deliveries.push(token);
      },
    });
    try {
      await worker.waitUntilReady();
      const completed = new Promise<void>((resolve, reject) => {
        worker.once("completed", () => resolve());
        worker.once("failed", (_job, error) => reject(error));
      });
      await queue.enqueue({ agentId: f.id, event: "new_device_login" });
      await completed;
      expect(deliveries).toEqual(["fictional-delivery-token"]);
    } finally {
      await worker.close();
      await queue.close();
      connection.disconnect();
    }
  });
  it("push device quota caps storage while permitting updates to an owned device", async () => {
    const f = await fixture(),
      sid = await f.active();
    const repository = createPushTokenRepository(database),
      deviceIds = Array.from({ length: 20 }, () => randomUUID());
    for (const [index, deviceId] of deviceIds.entries())
      await repository.upsert(f.id, {
        deviceId,
        token: `fictional-${f.id}-${index}`,
        platform: "web",
      });
    expect(
      (
        await f.post(
          "/push-tokens",
          { deviceId: randomUUID(), token: `fictional-${f.id}-overflow`, platform: "web" },
          sid,
        )
      ).json().code,
    ).toBe("RATE_LIMITED");
    expect(
      (
        await f.post(
          "/push-tokens",
          { deviceId: deviceIds[0], token: `fictional-${f.id}-updated`, platform: "web" },
          sid,
        )
      ).statusCode,
    ).toBe(200);
  });
  it("first login requires PIN then TPIN setup, gates protected routes and rotates sessions", async () => {
    const f = await fixture({}, { pin: false, tpin: false });
    const sid = cookie(await f.login());
    expect(
      (await f.app.inject({ url: "/portal/auth/v1/2fa", headers: { cookie: sid } })).json(),
    ).toEqual({
      methods: ["otp"],
    });
    // A pending login cannot set up anything.
    expect((await f.post("/pin/setup", { pin: "246810" }, sid)).statusCode).toBe(403);
    const issued = await f.post("/2fa/otp", undefined, sid);
    const first = cookie(
      await f.post("/2fa/otp/verify", { id: issued.json().id, code: f.messages[0]!.code }, sid),
    );
    const bystander = await f.active();
    const me = await f.me(first);
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      required: ["pin_setup", "tpin_setup"],
      moneyBlockedUntil: null,
    });
    const gated = await f.app.inject({
      url: `/portal/transactions/v1/transactions/${randomUUID()}`,
      headers: { cookie: first },
    });
    expect(gated.statusCode).toBe(403);
    expect(gated.json()).toMatchObject({
      code: "SETUP_REQUIRED",
      required: ["pin_setup", "tpin_setup"],
    });
    // Opt-in routes stay open during setup.
    const push = {
      deviceId: randomUUID(),
      token: "fictional-setup-token-" + f.id,
      platform: "web",
    };
    expect((await f.post("/push-tokens", push, first)).statusCode).toBe(200);
    expect((await f.post("/pin/setup", { pin: "12345" }, first)).statusCode).toBe(422);
    for (const weak of ["111111", "123456", "654321", "012345", "987654"])
      expect((await f.post("/pin/setup", { pin: weak }, first)).json().code).toBe("PIN_TOO_WEAK");
    const pinDone = await f.post("/pin/setup", { pin: "246810" }, first);
    expect(pinDone.statusCode).toBe(200);
    const second = cookie(pinDone);
    expect(second).not.toBe(first);
    // Rotation continues this session on the new generation; every other session dies.
    expect((await f.me(first)).statusCode).toBe(401);
    expect((await f.me(bystander)).statusCode).toBe(401);
    expect((await f.me(second)).json().required).toEqual(["tpin_setup"]);
    expect((await f.post("/pin/setup", { pin: "135790" }, second)).json().code).toBe("ALREADY_SET");
    expect((await f.post("/tpin/setup", { tpin: "246810" }, second)).json().code).toBe(
      "TPIN_SAME_AS_PIN",
    );
    expect((await f.post("/tpin/setup", { tpin: "222222" }, second)).json().code).toBe(
      "PIN_TOO_WEAK",
    );
    const tpinDone = await f.post("/tpin/setup", { tpin: "135790" }, second);
    expect(tpinDone.statusCode).toBe(200);
    const third = cookie(tpinDone);
    expect((await f.me(second)).statusCode).toBe(401);
    expect((await f.me(third)).json()).toMatchObject({ required: [], moneyBlockedUntil: null });
    expect((await f.post("/tpin/setup", { tpin: "864209" }, third)).json().code).toBe(
      "ALREADY_SET",
    );
    const row = await credentialOf(f.id);
    expect(row.generation).toBe(2);
    expect(row.tpinChangedAt).not.toBeNull();
    // First setup has no cooldown.
    expect(row.moneyBlockedUntil).toBeNull();
    expect(await verifyPassword(row.pinHash!, "246810")).toBe(true);
    expect(await verifyPassword(row.tpinHash!, "135790")).toBe(true);
    const rows = await database.db.select().from(auditLog);
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(["auth.pin.setup", "auth.tpin.setup"]),
    );
    expect(JSON.stringify(rows)).not.toMatch(/(?<![a-f0-9])(?:246810|135790)(?![a-f0-9])/i);
  });
  it("PIN setup must differ from an existing TPIN", async () => {
    const f = await fixture({}, { pin: false, tpin: true });
    const sid = await f.active();
    expect((await f.post("/pin/setup", { pin: "135790" }, sid)).json().code).toBe(
      "TPIN_SAME_AS_PIN",
    );
    expect((await f.post("/pin/setup", { pin: "246810" }, sid)).statusCode).toBe(200);
  });
  it("TPIN setup after a support reset clears the TPIN lock and starts the money cooldown", async () => {
    const f = await fixture();
    await registerPushForReset(f.id);
    // Support reset: hash and lock cleared, tpin_changed_at kept.
    await database.db
      .update(agentCredentials)
      .set({
        tpinHash: null,
        tpinLockedAt: new Date(),
        tpinFailedCount: 3,
        tpinFailedDay: "2026-11-17",
      })
      .where(eq(agentCredentials.agentId, f.id));
    const sid = await f.active();
    expect((await f.me(sid)).json().required).toEqual(["tpin_setup"]);
    const before = Date.now();
    const done = await f.post("/tpin/setup", { tpin: "864209" }, sid);
    expect(done.statusCode).toBe(200);
    expect(await database.db.select().from(pushTokens).where(eq(pushTokens.agentId, f.id))).toEqual(
      [],
    );
    const row = await credentialOf(f.id);
    expect(row).toMatchObject({ tpinLockedAt: null, tpinFailedCount: 0, tpinFailedDay: null });
    const wait = row.moneyBlockedUntil!.getTime() - before;
    expect(wait).toBeGreaterThan(config.MONEY_COOLDOWN_SECONDS * 1000 - 5000);
    expect(wait).toBeLessThan(config.MONEY_COOLDOWN_SECONDS * 1000 + 5000);
    const me = (await f.me(cookie(done))).json();
    expect(me.moneyBlockedUntil).toBe(row.moneyBlockedUntil!.toISOString());
    expect(await queuedEvents(f.id)).toEqual(["tpin_changed"]);
    expect(me.required).toEqual([]);
  });
  it("removed TOTP and step-up routes are gone", async () => {
    const f = await fixture(),
      sid = await f.active();
    for (const url of ["/2fa/totp/verify", "/2fa/totp/enroll", "/2fa/totp/confirm", "/step-up"])
      expect((await f.post(url, {}, sid)).statusCode).toBe(404);
    expect((await f.post("/step-up/check", undefined, sid)).statusCode).toBe(404);
  });
  describe("TPIN inside POST /v1/transactions", () => {
    let core: Server | undefined;
    let coreUrl = "";
    beforeAll(async () => {
      core = createServer((request, response) => {
        let raw = "";
        request.on("data", (chunk: Buffer) => (raw += chunk.toString()));
        request.on("end", () => {
          // Only transaction creates are faked; catalogue reads (recharge receipts) get 503.
          if (request.method !== "POST" || !raw) {
            response.writeHead(503, { "content-type": "application/json" });
            response.end("{}");
            return;
          }
          const body = JSON.parse(raw) as Record<string, unknown>;
          const now = new Date().toISOString();
          response.writeHead(201, { "content-type": "application/json" });
          response.end(
            JSON.stringify({
              id: `core-${String(body.clientRef)}`,
              clientRef: body.clientRef,
              agentId: body.agentId,
              service: body.service,
              amount: body.amount,
              state: "pending",
              reason: null,
              partnerRef: null,
              result: null,
              createdAt: now,
              updatedAt: now,
              completedAt: null,
              reversedAt: null,
            }),
          );
        });
      });
      await new Promise<void>((resolve) => core!.listen(0, "127.0.0.1", resolve));
      coreUrl = `http://127.0.0.1:${(core.address() as AddressInfo).port}`;
    });
    afterAll(async () => {
      await new Promise((resolve) => core?.close(resolve));
    });
    async function money(setup: { pin?: boolean; tpin?: boolean } = {}) {
      const f = await fixture({ CORE_BASE_URL: coreUrl }, setup);
      await database.db
        .insert(entitlements)
        .values({ agentId: f.id, serviceCode: "recharge", enabled: true });
      const sid = await f.active();
      const body = {
        service: "recharge",
        amount: 100,
        details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
      };
      const pay = (
        key: string,
        tpin?: string,
        payload: Record<string, unknown> = body,
        cookie = sid,
      ) =>
        f.app.inject({
          method: "POST",
          url: "/portal/transactions/v1/transactions",
          headers: { ...headers, cookie, "idempotency-key": key },
          payload: { ...payload, ...(tpin === undefined ? {} : { tpin }) },
        });
      return { ...f, sid, body, pay };
    }
    it("verifies the TPIN before every write, including idempotent replays", async () => {
      const m = await money(),
        key = randomUUID();
      const missing = await m.pay(key);
      expect(missing.statusCode).toBe(422);
      expect(missing.json().code).toBe("TPIN_REQUIRED");
      const wrong = await m.pay(key, "000001");
      expect(wrong.statusCode).toBe(422);
      expect(wrong.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 2 });
      const created = await m.pay(key, "135790");
      expect(created.statusCode).toBe(201);
      // A retry with the same key still needs the right TPIN before the replay is returned.
      const replayWrong = await m.pay(key, "000001");
      expect(replayWrong.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 1 });
      const replay = await m.pay(key, "135790");
      expect(replay.statusCode).toBe(200);
      expect(replay.json().id).toBe(created.json().id);
      const conflict = await m.pay(key, "135790", { ...m.body, amount: 200 });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().code).toBe("IDEMPOTENCY_CONFLICT");
      // TPIN checks do not rotate the session.
      expect((await m.me(m.sid)).statusCode).toBe(200);
      // The third wrong entry of the day locks the TPIN; a correct one no longer helps.
      const locked = await m.pay(randomUUID(), "000001");
      expect(locked.statusCode).toBe(403);
      expect(locked.json().code).toBe("TPIN_LOCKED");
      expect((await m.pay(randomUUID(), "135790")).json().code).toBe("TPIN_LOCKED");
      expect(await queuedEvents(m.id)).toEqual(["wrong_tpin", "factor_locked"]);
      // The password and the PIN are unaffected.
      expect(
        (await m.post("/2fa/pin/verify", { code: "246810" }, cookie(await m.login()))).statusCode,
      ).toBe(200);
      const audits = await database.db.select().from(auditLog);
      const tpinAudits = audits.filter((row) => row.action.startsWith("transaction.tpin."));
      expect(tpinAudits.filter((r) => r.action.endsWith("accepted"))).toHaveLength(3);
      expect(tpinAudits.filter((r) => r.action.endsWith("rejected"))).toHaveLength(4);
      for (const row of tpinAudits)
        expect(row.meta).toEqual(
          row.action.endsWith("accepted")
            ? { idempotencyKey: expect.any(String) }
            : { idempotencyKey: expect.any(String), reason: expect.any(String) },
        );
      // The TPIN is never audited, hashed into the request or stored.
      expect(JSON.stringify(audits)).not.toMatch(/135790|000001/);
      const stored = await database.db.select().from(idempotencyKeys);
      const txns = await database.db.select().from(transactions);
      expect(JSON.stringify([stored, txns])).not.toMatch(/135790|000001/);
    });
    it("blocks money inside the cooldown without counting TPIN attempts", async () => {
      const m = await money();
      await database.db
        .update(agentCredentials)
        .set({ moneyBlockedUntil: new Date(Date.now() + 120_000) })
        .where(eq(agentCredentials.agentId, m.id));
      const blocked = await m.pay(randomUUID(), "000001");
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json().code).toBe("MONEY_COOLDOWN");
      expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(100);
      expect((await credentialOf(m.id)).tpinFailedCount).toBe(0);
      await database.db
        .update(agentCredentials)
        .set({ moneyBlockedUntil: new Date(Date.now() - 1000) })
        .where(eq(agentCredentials.agentId, m.id));
      expect((await m.pay(randomUUID(), "135790")).statusCode).toBe(201);
    });
    it("applies the recovery cooling-off and uses DB changes without a restart", async () => {
      const m = await money();
      const reset = await m.post("/recovery/password/reset", await recoverPassword(m));
      expect(reset.statusCode).toBe(200);
      const row = await credentialOf(m.id);
      const session = await m.active(row.generation);
      expect((await m.me(session)).statusCode).toBe(200);
      const pay = () => m.pay(randomUUID(), "135790", m.body, session);
      const blocked = await pay();
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json()).toMatchObject({
        code: "PASSWORD_RESET_COOL_OFF",
        moneyBlockedUntil: new Date(row.passwordResetAt!.getTime() + 86_400_000).toISOString(),
      });
      const set = (passwordResetCoolOffMinutes: number) =>
        database.db
          .insert(authSettings)
          .values({ id: 1, passwordResetCoolOffMinutes })
          .onConflictDoUpdate({ target: authSettings.id, set: { passwordResetCoolOffMinutes } });
      await set(0);
      expect((await pay()).statusCode).toBe(201);
      await set(5);
      expect((await pay()).json().code).toBe("PASSWORD_RESET_COOL_OFF");
      await database.db
        .update(agentCredentials)
        .set({ passwordResetAt: new Date(Date.now() - 5 * 60_000) })
        .where(eq(agentCredentials.agentId, m.id));
      expect((await pay()).statusCode).toBe(201);
    });

    it("asks for setup when the TPIN (or PIN) is not set", async () => {
      const noTpin = await money({ tpin: false });
      const needTpin = await noTpin.pay(randomUUID(), "135790");
      expect(needTpin.statusCode).toBe(403);
      expect(needTpin.json()).toMatchObject({
        code: "TPIN_SETUP_REQUIRED",
        required: ["tpin_setup"],
      });
      const none = await money({ pin: false, tpin: false });
      expect((await none.pay(randomUUID(), "135790")).json()).toMatchObject({
        code: "SETUP_REQUIRED",
        required: ["pin_setup", "tpin_setup"],
      });
    });
  });
});
