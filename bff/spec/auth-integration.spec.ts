import { beforeAll, afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { CoreClient } from "../src/core/contract/client.js";
import { testConfig } from "./helpers.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import {
  agents,
  agentCredentials,
  auditLog,
  entitlements,
  sessionLocations,
} from "../src/platform/db-schema.js";
import { buildApp, type Dependencies } from "../src/app.js";
import { hashPassword } from "@rd/server-kit/password";
import { createSessionStore } from "../src/platform/session.js";
import { createCaptchaProvider } from "../src/modules/auth/captcha.js";
import type { Config } from "../src/platform/config.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Auth integration requires Docker in CI");
  dockerAvailable = false;
  console.warn("SKIP auth integration: Docker/container runtime is unavailable.");
}
describe.skipIf(!dockerAvailable)("auth: real Postgres 16 and Redis 7", () => {
  let pg: StartedPostgreSqlContainer | undefined, container: StartedTestContainer | undefined;
  let database: Database, redis: ReturnType<typeof createRedis>, config: Config;
  let passwordHash: string,
    serial = 0;
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];
  const headers = { origin: "http://localhost:3000", "x-requested-with": "portal" };
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config = {
      ...testConfig(),
      AUTH_LOCK_THRESHOLD: 2,
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${container.getHost()}:${container.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    passwordHash = await hashPassword("fictional-password");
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
  async function fixture(
    status = "active",
    limits = {},
    dependencies: Partial<Dependencies> = {},
    build = buildApp,
  ) {
    await redis.flushdb();
    const mobile = `90000${String(++serial).padStart(5, "0")}`;
    const [agent] = await database.db
      .insert(agents)
      .values({ mobile, name: "Fictional Integration Agent", status })
      .returning();
    await database.db.insert(agentCredentials).values({ agentId: agent!.id, passwordHash });
    await database.db
      .insert(entitlements)
      .values({ agentId: agent!.id, serviceCode: "recharge", enabled: true });
    const app = await build({ ...config, ...limits }, { database, redis, ...dependencies });
    apps.push(app);
    const challenge = async () => {
      let answer = "";
      const captcha = await createCaptchaProvider(
        redis,
        config.CAPTCHA_TTL_SECONDS,
        async (_id, code) => {
          answer = code;
        },
      ).issue();
      return { id: captcha.id, answer };
    };
    const login = async (password = "fictional-password", targetMobile = mobile, cookie?: string) =>
      app.inject({
        method: "POST",
        url: "/portal/auth/v1/login",
        headers: { ...headers, ...(cookie ? { cookie } : {}) },
        payload: { mobile: targetMobile, password, captcha: await challenge() },
      });
    // Every login ends in pending_2fa; a session past the factor step is created directly.
    const active = async () =>
      `__Host-sid=${(await createSessionStore(redis, config).create(agent!.id, "active")).id}`;
    return { app, login, mobile, id: agent!.id, challenge, active };
  }
  it("saves the sign-in fix and throttles last-known session updates across reads", async () => {
    const actual = await vi.importActual<typeof import("../src/app.js")>("../src/app.js");
    const { app, id, mobile, challenge, active } = await fixture("active", {}, {}, actual.buildApp);
    const fixAt = new Date();
    const requestGeo = (lat: number, mock = false) =>
      [lat, 72.8777, 10, fixAt.getTime(), "precise", ...(mock ? ["mock"] : [])].join(",");
    const response = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers: { ...headers, "x-geo": requestGeo(19.076) },
      payload: { mobile, password: "fictional-password", captcha: await challenge() },
    });
    expect(response.json().code).toBe("TWO_FACTOR_REQUIRED");
    const audit = await database.db.select().from(auditLog).where(eq(auditLog.actorId, id));
    expect(audit.find((row) => row.action === "auth.login.accepted")?.geo).toMatchObject({
      latitude: 19.076,
      fixAt: fixAt.toISOString(),
      mock: false,
    });
    const locations = () =>
      database.db.select().from(sessionLocations).where(eq(sessionLocations.agentId, id));
    expect(await locations()).toMatchObject([{ geo: { latitude: 19.076 } }]);
    await database.db
      .update(agentCredentials)
      .set({ pinHash: passwordHash, tpinHash: passwordHash })
      .where(eq(agentCredentials.agentId, id));
    const cookie = await active();
    const read = (geo: string) =>
      app.inject({ url: "/portal/auth/v1/me", headers: { cookie, "x-geo": geo } });
    expect((await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } })).json().code).toBe(
      "LOCATION_REQUIRED",
    );
    expect((await read(requestGeo(20).replace(String(fixAt.getTime()), "1000"))).json().code).toBe(
      "LOCATION_STALE",
    );
    expect((await read(requestGeo(20, true))).statusCode).toBe(200);
    const first = (await locations()).find((row) => row.geo.latitude === 20)!;
    expect(first.geo.mock).toBe(true);
    expect((await read(requestGeo(21))).statusCode).toBe(200);
    expect((await locations()).find((row) => row.sessionKey === first.sessionKey)?.geo).toEqual(
      first.geo,
    );
    await database.db
      .update(sessionLocations)
      .set({ receivedAt: new Date(first.receivedAt.getTime() - 30_001) })
      .where(eq(sessionLocations.sessionKey, first.sessionKey));
    expect((await read(requestGeo(21))).statusCode).toBe(200);
    expect(
      (await locations()).find((row) => row.sessionKey === first.sessionKey)?.geo.latitude,
    ).toBe(21);
    const mockedWrite = await app.inject({
      method: "POST",
      url: "/portal/transactions/v1/transactions",
      headers: {
        ...headers,
        cookie,
        "idempotency-key": randomUUID(),
        "x-geo": requestGeo(20, true),
      },
      payload: {
        service: "recharge",
        amount: 10_000,
        details: {
          kind: "prepaid",
          operatorCode: "EXAMPLE",
          circleCode: "KA",
          number: "9876543210",
        },
        tpin: "135790",
      },
    });
    expect(mockedWrite.statusCode).toBe(403);
    expect(mockedWrite.json().code).toBe("LOCATION_MOCKED");
  });
  it("verifies single-use network reversal SMS consent against real Redis and audits the change", async () => {
    const managerId = randomUUID();
    const termsVersion = "reversal-1";
    const consent = {
      managerId,
      accepted: false,
      termsVersion: "1",
      terms: "Credit terms",
      updatedAt: null,
      reversal: { accepted: false, termsVersion, terms: "Reversal terms", updatedAt: null },
    };
    const setNetworkReversalConsent = vi.fn<CoreClient["setNetworkReversalConsent"]>(
      async (_agent, input) => ({
        ...consent,
        reversal: { ...consent.reversal, accepted: input.accepted },
      }),
    );
    const sms = vi.fn();
    const { app, id, mobile, active } = await fixture(
      "active",
      {},
      {
        core: {
          close: async () => {},
          getNetworkConsent: async () => consent,
          setNetworkReversalConsent,
        } as unknown as CoreClient,
        smsSender: { available: () => true, send: sms },
      },
    );
    await database.db
      .insert(entitlements)
      .values({ agentId: id, serviceCode: "network", enabled: true });
    await database.db
      .update(agentCredentials)
      .set({ pinHash: passwordHash, tpinHash: passwordHash })
      .where(eq(agentCredentials.agentId, id));
    const cookie = await active();
    const scope = { managerId, termsVersion };
    const post = (path: string, payload: object) =>
      app.inject({
        method: "POST",
        url: `/portal/network/v1/consent${path}`,
        headers: { ...headers, cookie },
        payload,
      });
    const issued = await post("/otp", scope);
    expect(issued.statusCode).toBe(200);
    const { challengeId } = issued.json<{ challengeId: string }>();
    const [destination, code, smsId] = sms.mock.calls[0]!;
    expect([destination, smsId]).toEqual([mobile, challengeId]);
    expect(issued.body).not.toContain(`"${code}"`);
    const cooldown = await post("/otp", scope);
    expect(cooldown.json().code).toBe("OTP_RESEND_COOLDOWN");
    expect(Number(cooldown.headers["retry-after"])).toBeGreaterThan(0);
    expect(
      (
        await app.inject({
          url: `/portal/network/v1/consent/otp/${challengeId}/delivery`,
          headers: { cookie },
        })
      ).json(),
    ).toEqual({ status: "sent" });
    const verify = (value: string) =>
      post("", { ...scope, accepted: true, otp: { challengeId, code: value } });
    expect((await verify(code === "900000" ? "900001" : "900000")).json()).toMatchObject({
      code: "OTP_INVALID",
      attemptsLeft: config.OTP_ATTEMPTS - 1,
    });
    expect((await verify(code)).json().reversal.accepted).toBe(true);
    expect((await verify(code)).json().code).toBe("OTP_EXPIRED");
    expect((await post("", { ...scope, accepted: false })).json().reversal.accepted).toBe(false);
    expect(setNetworkReversalConsent).toHaveBeenCalledTimes(2);
    const rows = await database.db.select().from(auditLog).where(eq(auditLog.actorId, id));
    expect(
      rows
        .filter((row) => row.action === "network.reversal_consent.requested")
        .map((row) => row.meta),
    ).toEqual(
      expect.arrayContaining([
        { accepted: true, termsVersion },
        { accepted: false, termsVersion },
      ]),
    );
  });

  it("returns distinct numeric agent codes from /me", async () => {
    const codes: string[] = [];
    for (let index = 0; index < 2; index++) {
      const { app, active } = await fixture();
      const response = await app.inject({
        url: "/portal/auth/v1/me",
        headers: { cookie: await active() },
      });
      expect(response.statusCode).toBe(200);
      const { agentCode } = response.json<{ agentCode: string }>();
      expect(agentCode).toMatch(/^\d{8,}$/);
      codes.push(agentCode);
    }
    expect(new Set(codes).size).toBe(2);
  });
  it("logs in, reads real entitlements, rotates and revokes with durable audit rows", async () => {
    const { app, login, id, active } = await fixture();
    const result = await login();
    expect(result.statusCode).toBe(403);
    expect(result.json().code).toBe("TWO_FACTOR_REQUIRED");
    const pendingCookie = String(result.headers["set-cookie"]).split(";")[0]!;
    const cookie = await active();
    const me = await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().entitlements).toEqual([{ serviceCode: "recharge", enabled: true }]);
    const rawId = pendingCookie.split("=")[1]!;
    const keys = await redis.keys(`${redis.options.keyPrefix}sess:*`);
    for (const key of keys) {
      expect(key).not.toContain(rawId);
      expect(await redis.get(key.slice(String(redis.options.keyPrefix).length))).not.toContain(
        rawId,
      );
    }
    const next = await login("fictional-password", undefined, pendingCookie);
    expect(next.statusCode).toBe(403);
    expect(
      (await app.inject({ url: "/portal/auth/v1/me", headers: { cookie: pendingCookie } })).json()
        .code,
    ).toBe("SESSION_EXPIRED");
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/portal/auth/v1/logout",
          headers: { ...headers, cookie },
        })
      ).statusCode,
    ).toBe(200);
    expect((await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } })).json().code).toBe(
      "SESSION_EXPIRED",
    );
    const rows = await database.db.select().from(auditLog).where(eq(auditLog.actorId, id));
    expect(rows.map((r) => r.action)).toContain("auth.login.accepted");
    expect(rows.map((r) => r.action)).toContain("auth.session.accepted");
    expect(rows.map((r) => r.action)).toContain("auth.logout");
  });
  it("denies an expired temporary password only after verification and clears expiry on change", async () => {
    const { app, login, id, active } = await fixture();
    const setExpiry = (temporaryExpiresAt: Date) =>
      database.db
        .update(agentCredentials)
        .set({ mustChange: true, temporaryExpiresAt })
        .where(eq(agentCredentials.agentId, id));

    await setExpiry(new Date(0));
    const wrong = await login("wrong-password");
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().code).toBe("INVALID_CREDENTIALS");

    const expired = await login();
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toMatchObject({
      code: "TEMPORARY_PASSWORD_EXPIRED",
    });
    expect(expired.headers["set-cookie"]).toBeUndefined();
    const rows = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.requestId, expired.json().requestId));
    expect(rows).toEqual([
      expect.objectContaining({
        action: "auth.login.denied",
        actorId: id,
        meta: expect.objectContaining({ reason: "temporary_expired" }),
      }),
    ]);

    await setExpiry(new Date(Date.now() + 3_600_000));
    expect((await login()).json().code).toBe("TWO_FACTOR_REQUIRED");
    const newPassword = "Monsoon-Lantern-82";
    const changed = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/password/change",
      headers: { ...headers, cookie: await active() },
      payload: { currentPassword: "fictional-password", newPassword },
    });
    expect(changed.statusCode).toBe(200);
    const [credential] = await database.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, id));
    expect(credential).toMatchObject({ mustChange: false, temporaryExpiresAt: null });
    expect((await login(newPassword)).json().code).toBe("TWO_FACTOR_REQUIRED");
  });

  it("keeps a 30-character password set before the 8–20 rule working", async () => {
    const { app, login, id, active } = await fixture();
    const existing = "Fictional-old-passphrase-2026!";
    expect(existing).toHaveLength(30);
    await database.db
      .update(agentCredentials)
      .set({ passwordHash: await hashPassword(existing) })
      .where(eq(agentCredentials.agentId, id));
    expect((await login(existing)).json().code).toBe("TWO_FACTOR_REQUIRED");
    const changed = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/password/change",
      headers: { ...headers, cookie: await active() },
      payload: { currentPassword: existing, newPassword: "kv7!mq2z" },
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect((await login("kv7!mq2z")).json().code).toBe("TWO_FACTOR_REQUIRED");
  });

  it("lists only the agent's sign-in activity and revokes indexed sessions with TPIN", async () => {
    const { app, login, id, active } = await fixture();
    const [pinHash, tpinHash] = await Promise.all([hashPassword("246810"), hashPassword("135790")]);
    await database.db
      .update(agentCredentials)
      .set({ pinHash, tpinHash })
      .where(eq(agentCredentials.agentId, id));
    const anonymous = await app.inject({ url: "/portal/auth/v1/me/sessions" });
    expect(anonymous.statusCode).toBe(401);
    expect((await login("wrong-password")).statusCode).toBe(401);

    const pending = String((await login()).headers["set-cookie"]).split(";")[0]!;
    const get = (path: string, cookie: string) =>
      app.inject({ url: `/portal/auth/v1/me/${path}`, headers: { cookie } });
    expect((await get("login-history", pending)).json().code).toBe("TWO_FACTOR_REQUIRED");
    const verify = (code: string) =>
      app.inject({
        method: "POST",
        url: "/portal/auth/v1/2fa/pin/verify",
        headers: {
          ...headers,
          cookie: pending,
          "user-agent": "Mozilla/5.0 (Linux; Android 15) Chrome/130.0",
        },
        remoteAddress: "192.0.2.10",
        payload: { code },
      });
    expect((await verify("000000")).statusCode).toBe(422);
    const success = await verify("246810");
    expect(success.statusCode).toBe(200);
    const current = String(success.headers["set-cookie"]).split(";")[0]!;
    const other = await active();
    const pendingOther = String((await login()).headers["set-cookie"]).split(";")[0]!;
    const store = createSessionStore(redis, config);
    const foreign = await store.create(randomUUID(), "active");
    await database.db.insert(auditLog).values({
      actorId: foreign.session.agentId,
      action: "auth.logout",
      requestId: randomUUID(),
    });

    expect((await get("login-history", current)).json().items).toEqual([
      expect.objectContaining({
        current: true,
        result: "success",
        device: "Chrome · Android",
        ipMasked: "192.0.×.×",
      }),
      expect.objectContaining({ current: false, result: "two_factor_failed" }),
      expect.objectContaining({ current: false, result: "wrong_password" }),
    ]);
    const listed = await get("sessions", current);
    expect(listed.json().items).toEqual([
      expect.objectContaining({ current: true, device: "Chrome · Android" }),
      expect.objectContaining({ current: false, device: "Unknown device" }),
    ]);
    expect(listed.payload).not.toContain(current.split("=")[1]);
    const revoke = (scope: "all" | "others", tpin: string, cookie = current) =>
      app.inject({
        method: "POST",
        url: "/portal/auth/v1/me/sessions/revoke",
        headers: { ...headers, cookie },
        payload: { scope, tpin },
      });
    expect((await revoke("others", "000000")).json().code).toBe("TPIN_INVALID");
    expect((await get("sessions", other)).statusCode).toBe(200);
    const others = await revoke("others", "135790");
    expect(others.json()).toEqual({ revoked: 2 });
    expect(others.headers["set-cookie"]).toBeUndefined();
    expect((await get("sessions", other)).statusCode).toBe(401);
    expect((await get("sessions", pendingOther)).statusCode).toBe(401);
    expect((await get("sessions", current)).json().items).toHaveLength(1);
    const all = await revoke("all", "135790");
    expect(all.json()).toEqual({ revoked: 1 });
    expect(all.headers["set-cookie"]).toContain("__Host-sid=;");
    expect((await get("sessions", current)).statusCode).toBe(401);
    expect(await store.peek(foreign.id)).not.toBeNull();
    const rows = await database.db.select().from(auditLog).where(eq(auditLog.actorId, id));
    expect(
      rows.filter((row) => row.action === "auth.sessions.revoked").map((row) => row.meta),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ scope: "others", revoked: 2 }),
        expect.objectContaining({ scope: "all", revoked: 1 }),
      ]),
    );
  });
  it("rejects a factor rotation overtaken by revoking other sessions", async () => {
    const { app, login, id, active } = await fixture();
    const [pinHash, tpinHash] = await Promise.all([hashPassword("246810"), hashPassword("135790")]);
    await database.db
      .update(agentCredentials)
      .set({ pinHash, tpinHash })
      .where(eq(agentCredentials.agentId, id));
    const current = await active();
    const pending = String((await login()).headers["set-cookie"]).split(";")[0]!;
    let consumed!: () => void;
    let resume!: () => void;
    const reachedRotation = new Promise<void>((resolve) => {
      consumed = resolve;
    });
    const finishRotation = new Promise<void>((resolve) => {
      resume = resolve;
    });
    // Pause after the atomic rotate script consumes the pending session, before the new one is created.
    const evaluate = redis.eval.bind(redis) as (...args: unknown[]) => Promise<unknown>;
    const spy = vi.spyOn(redis, "eval").mockImplementation((async (...args: unknown[]) => {
      const raw = await evaluate(...args);
      if (String(args[0]).includes("-- session-rotate")) {
        consumed();
        await finishRotation;
      }
      return raw;
    }) as never);
    const verification = app.inject({
      method: "POST",
      url: "/portal/auth/v1/2fa/pin/verify",
      headers: { ...headers, cookie: pending },
      payload: { code: "246810" },
    });
    try {
      // If verification never reaches rotation, fail without hanging the test.
      await Promise.race([
        reachedRotation,
        verification.then(() => {
          throw new Error("Expected the pending session to reach rotation");
        }),
      ]);
      const revoked = await app.inject({
        method: "POST",
        url: "/portal/auth/v1/me/sessions/revoke",
        headers: { ...headers, cookie: current },
        payload: { scope: "others", tpin: "135790" },
      });
      expect(revoked.statusCode).toBe(200);
    } finally {
      resume();
      spy.mockRestore();
    }
    const response = await verification;
    expect(response.json().code).toBe("SESSION_EXPIRED");
    expect(response.headers["set-cookie"]).toBeUndefined();
    const store = createSessionStore(redis, config);
    expect(await store.list(id, 0, current.split("=")[1]!)).toHaveLength(1);
  });
  it("locks atomically, hides missing/locked/wrong accounts and unlocks after deadline", async () => {
    const { login, id } = await fixture();
    const failed = await Promise.all([login("wrong"), login("wrong")]);
    expect(failed.map((r) => r.statusCode)).toEqual([401, 401]);
    const [credential] = await database.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, id));
    expect(credential!.failedCount).toBe(2);
    expect(credential!.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    const locked = await login(),
      missing = await login("fictional-password", "9999999999");
    expect(locked.statusCode).toBe(401);
    expect(missing.statusCode).toBe(401);
    const { requestId: _locked, ...a } = locked.json(),
      { requestId: _missing, ...b } = missing.json();
    expect(a).toEqual(b);
    expect(_locked).toBeTruthy();
    expect(_missing).toBeTruthy();
    await database.db
      .update(agentCredentials)
      .set({ lockedUntil: new Date(Date.now() - 1) })
      .where(eq(agentCredentials.agentId, id));
    expect((await login()).statusCode).toBe(403);
  });
  it.each(["applied", "under_review", "approved", "suspended", "closed"])(
    "rejects %s agents",
    async (status) => {
      const { login } = await fixture(status);
      expect((await login()).json().code).toBe("INVALID_CREDENTIALS");
    },
  );
  it("denies pending sessions on /me: every agent must pass a second factor", async () => {
    const { app, login } = await fixture();
    const result = await login();
    expect(result.json().code).toBe("TWO_FACTOR_REQUIRED");
    const cookie = String(result.headers["set-cookie"]).split(";")[0]!;
    for (const url of ["/portal/auth/v1/me", "/portal/wallet/v1/wallet"]) {
      const response = await app.inject({ url, headers: { cookie } });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: "TWO_FACTOR_REQUIRED" });
    }
  });
  it.each(["disabled agent", "stale generation", "revoked session"] as const)(
    "rejects %s on /me and protected wallet reads",
    async (reason) => {
      const { app, id } = await fixture();
      const store = createSessionStore(redis, config);
      const sessions = await Promise.all(
        ["/portal/auth/v1/me", "/portal/wallet/v1/wallet"].flatMap((url) =>
          (["active", "pending_2fa"] as const).map(async (state) => ({
            url,
            id: (await store.create(id, state)).id,
          })),
        ),
      );
      if (reason === "disabled agent")
        await database.db.update(agents).set({ status: "suspended" }).where(eq(agents.id, id));
      if (reason === "stale generation")
        await database.db
          .update(agentCredentials)
          .set({ generation: 1 })
          .where(eq(agentCredentials.agentId, id));
      if (reason === "revoked session") await store.revokeAll(id);
      for (const { url, id: sessionId } of sessions) {
        const response = await app.inject({
          url,
          headers: { cookie: `__Host-sid=${sessionId}` },
        });
        expect(response.statusCode).toBe(401);
        expect(response.json()).toMatchObject({ code: "SESSION_EXPIRED" });
        expect(response.headers["set-cookie"]).toBeUndefined();
        expect(await store.peek(sessionId)).toBeNull();
      }
    },
  );
  it("reports required setup on /me while wallet reads require completed setup", async () => {
    const { app, active } = await fixture();
    const cookie = await active();
    const me = await app.inject({ url: "/portal/auth/v1/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().required).toEqual(["pin_setup", "tpin_setup"]);
    const wallet = await app.inject({ url: "/portal/wallet/v1/wallet", headers: { cookie } });
    expect(wallet.statusCode).toBe(403);
    expect(wallet.json()).toMatchObject({
      code: "SETUP_REQUIRED",
      required: ["pin_setup", "tpin_setup"],
    });
  });
  it("invalid captchas do not consume a victim's login failure quota", async () => {
    const { app, login, mobile } = await fixture("active", { AUTH_MOBILE_LIMIT: 1 });
    for (let i = 0; i < 3; i++)
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/portal/auth/v1/login",
            headers,
            payload: { mobile, password: "wrong", captcha: { id: randomUUID(), answer: "wrong" } },
          })
        ).json().code,
      ).toBe("CAPTCHA_INVALID");
    expect((await login()).statusCode).toBe(403);
    expect((await login("wrong")).statusCode).toBe(401);
    expect((await login()).statusCode).toBe(429);
  });
  it("successful logins do not exhaust shared IP or mobile failure budgets", async () => {
    const { login } = await fixture("active", { AUTH_IP_LIMIT: 1, AUTH_MOBILE_LIMIT: 1 });
    for (let i = 0; i < 3; i++) expect((await login()).statusCode).toBe(403);
  });
  it.each([{ AUTH_IP_LIMIT: 1 }, { AUTH_MOBILE_LIMIT: 1 }])(
    "enforces distributed auth limits: %j",
    async (limits) => {
      const { login } = await fixture("active", limits);
      expect((await login("wrong")).statusCode).toBe(401);
      const result = await login("wrong");
      expect(result.statusCode).toBe(429);
      expect(result.headers["retry-after"]).toBe("900");
    },
  );
  it("uses single-use Redis captcha and real Lua session idle/absolute expiry with previous pepper", async () => {
    const { id } = await fixture();
    let answer = "";
    const provider = createCaptchaProvider(redis, config.CAPTCHA_TTL_SECONDS, async (_id, code) => {
        answer = code;
      }),
      captcha = await provider.issue();
    expect(await provider.consume(captcha.id, answer)).toBe(true);
    expect(await provider.consume(captcha.id, answer)).toBe(false);
    let time = Date.now();
    const store = createSessionStore(redis, config, () => time),
      first = await store.create(id, "pending_2fa");
    const rotated = await store.rotate(first.id, "active");
    expect(await store.read(first.id)).toBeNull();
    const nextConfig = {
      ...config,
      SESSION_PEPPER_V2: "fictional-second-pepper-at-least-32-characters",
      SESSION_PEPPER_CURRENT_VERSION: "2" as const,
    };
    expect(
      await createSessionStore(redis, nextConfig, () => time).read(rotated!.id),
    ).not.toBeNull();
    time += 900_000;
    expect(await store.read(rotated!.id)).toBeNull();
    const second = await store.create(randomUUID(), "active");
    time = second.session.expiresAt;
    expect(await store.read(second.id)).toBeNull();
  });
  it("limits before CSRF and bounds denial audit writes across clients", async () => {
    const { app } = await fixture("active", { RATE_LIMIT_MAX: 2, AUDIT_DENIED_MAX: 1 });
    const responses = [];
    for (let i = 0; i < 6; i++)
      responses.push(
        await app.inject({
          method: "POST",
          url: "/portal/auth/v1/logout",
          remoteAddress: i < 3 ? "203.0.113.1" : "203.0.113.2",
        }),
      );
    expect(responses.map((r) => r.statusCode)).toEqual([403, 403, 429, 403, 403, 429]);
    const rows = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.requestId, responses[0]!.json().requestId));
    expect(rows).toHaveLength(1);
    const denied = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "auth.request.denied"));
    const ids = new Set(responses.map((r) => r.json().requestId));
    expect(denied.filter((r) => ids.has(r.requestId))).toHaveLength(1);
  });
  it("persists one denied-login row, skips anonymous me and audits encoded writes/captcha", async () => {
    const { app, mobile, challenge } = await fixture();
    const rowsFor = (requestId: string) =>
      database.db.select().from(auditLog).where(eq(auditLog.requestId, requestId));
    const loginId = randomUUID();
    const login = await app.inject({
      method: "POST",
      url: "/%70ortal/auth/v1/login",
      headers: { ...headers, "x-request-id": loginId },
      payload: { mobile, password: "wrong", captcha: await challenge() },
    });
    expect(login.statusCode).toBe(401);
    expect(await rowsFor(loginId)).toEqual([
      expect.objectContaining({ action: "auth.login.denied" }),
    ]);
    const meId = randomUUID();
    expect(
      (await app.inject({ url: "/%70ortal/auth/v1/me", headers: { "x-request-id": meId } }))
        .statusCode,
    ).toBe(401);
    expect(await rowsFor(meId)).toHaveLength(0);
    const logoutId = randomUUID();
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/%76%31/logout",
          headers: { "x-request-id": logoutId },
        })
      ).statusCode,
    ).toBe(403);
    expect(await rowsFor(logoutId)).toEqual([
      expect.objectContaining({ action: "auth.request.denied", meta: { code: "CSRF_INVALID" } }),
    ]);
    const captchaId = randomUUID();
    expect(
      (
        await app.inject({
          url: "/%70ortal/auth/v1/captcha",
          headers: { "x-request-id": captchaId },
        })
      ).statusCode,
    ).toBe(200);
    expect(await rowsFor(captchaId)).toEqual([
      expect.objectContaining({ action: "auth.captcha.issued" }),
    ]);
  });
});
