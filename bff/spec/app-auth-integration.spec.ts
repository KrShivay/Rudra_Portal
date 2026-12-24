import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { hashPassword } from "@rd/server-kit/password";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp, type Dependencies } from "../src/app.js";
import type { BbpsBiller, DmtSender } from "../src/core/contract/schemas.js";
import { accessKey } from "../src/modules/app-auth/auth.js";
import { createAppRepository, revokeAppDevice } from "../src/modules/app-auth/repository.js";
import type { DevicePurpose } from "../src/modules/app-auth/service.js";
import type { Config } from "../src/platform/config.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  appAuthSettings,
  appDevices,
  appPins,
  appRefreshTokens,
  auditLog,
  entitlements,
  sessionLocations,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

import { createProofRepository, fixtureProofs } from "../src/modules/auth/proofs.js";
import { createSessionStore } from "../src/platform/session.js";
import { createPushTokenRepository } from "../src/modules/agents/push-tokens.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("App auth integration requires Docker in CI");
  dockerAvailable = false;
  console.warn("SKIP App auth integration: Docker/container runtime is unavailable.");
}

const prefix = "/app/auth/v1";
const pin = "417958";
const tpin = "952861";
type Keys = ReturnType<typeof keys>;
type Tokens = { accessToken: string; refreshToken: string };
const keys = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });

describe.skipIf(!dockerAvailable)("app auth with migrated Postgres and Redis", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let container: StartedTestContainer | undefined;
  let config: Config;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let serial = 0;
  const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config = {
      ...testConfig(),
      APP_SIM_BINDING_NUMBER: "+919000000000",
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${container.getHost()}:${container.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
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

  async function fixture(core?: Dependencies["core"]) {
    let now = Date.now();
    const password = randomBytes(32).toString("base64url");
    const mobile = `900000${String(++serial).padStart(4, "0")}`;
    const [agent] = await database.db
      .insert(agents)
      .values({ name: "Integration App Agent", mobile, status: "active" })
      .returning({ id: agents.id });
    const agentId = agent!.id;
    await database.db.insert(agentCredentials).values({
      agentId,
      passwordHash: await hashPassword(password),
      tpinHash: await hashPassword(tpin),
      pinHash: await hashPassword(pin),
    });
    let otp = "";
    const sendPasswordReset = vi.fn<(mobile: string) => Promise<void>>(async () => {});
    const push = vi.fn(async () => {});
    const app = await buildApp(config, {
      database,
      redis,
      ...(core && { core }),
      appAuthRepository: createAppRepository(database.db, config, () => new Date(now)),
      pushSender: { send: push },
      smsSender: {
        available: () => true,
        sendPasswordReset,
        async send(_mobile, code) {
          otp = code;
        },
      },
    });
    apps.push(app);
    const post = (path: string, payload?: object, accessToken?: string) =>
      app.inject({
        method: "POST",
        url: prefix + path,
        ...(payload && { payload }),
        ...(accessToken && { headers: { authorization: `Bearer ${accessToken}` } }),
      });
    const session = (accessToken: string) =>
      app.inject({ url: prefix + "/session", headers: { authorization: `Bearer ${accessToken}` } });
    async function login(installId: string) {
      const captcha = (await app.inject(prefix + "/captcha")).json<{
        id: string;
        image: string;
        length: number;
      }>();
      expect(captcha.image).toMatch(/^data:image\/png;base64,/);
      expect(captcha.length).toBe(5);
      const answer = "12345";
      await redis.set(
        `captcha:${captcha.id}`,
        createHash("sha256").update(answer).digest("hex"),
        "EX",
        60,
      );
      const login = await post("/login", {
        mobile,
        password,
        captcha: { id: captcha.id, answer },
        installId,
      });
      expect(login.statusCode).toBe(200);
      const { challengeId, method } = login.json<{ challengeId: string; method: string }>();
      expect(method).toBe("sms_otp");
      const verification = await post(`/challenge/${challengeId}/otp/verify`, { code: otp });
      expect(verification.statusCode).toBe(200);
      return challengeId;
    }
    async function bind(installId = randomUUID()) {
      const challengeId = await login(installId);
      const key = keys();
      const publicKey = key.publicKey.export({ format: "der", type: "spki" }).toString("base64");
      const body = {
        challengeId,
        installId,
        model: "Integration phone",
        appVersion: "1.0",
        publicKey,
      };
      const results = await Promise.all([post("/device", body), post("/device", body)]);
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 422]);
      return {
        challengeId,
        key,
        installId,
        ...results
          .find((r) => r.statusCode === 200)!
          .json<{ deviceId: string; pin: "setup" | "verify" }>(),
      };
    }
    async function proof(deviceId: string, purpose: DevicePurpose, key: Keys) {
      const issued = await post("/nonce", { deviceId, purpose });
      expect(issued.statusCode).toBe(200);
      const { nonceId, nonce } = issued.json<{ nonceId: string; nonce: string }>();
      return {
        nonceId,
        signature: sign(
          "sha256",
          Buffer.from(`${nonce}.${deviceId}.${purpose}`),
          key.privateKey,
        ).toString("base64"),
      };
    }
    return {
      app,
      agentId,
      mobile,
      password,
      otp: () => otp,
      sendPasswordReset,
      push,
      post,
      bind,
      proof,
      session,
      advance: (ms: number) => {
        now += ms;
      },
    };
  }

  it("recovers a password on the app surface and revokes existing access and the app PIN", async () => {
    const f = await fixture();
    const { deviceId, challengeId, key } = await f.bind();
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin })).statusCode).toBe(200);
    const unlocked = await f.post("/unlock", {
      deviceId,
      pin,
      ...(await f.proof(deviceId, "unlock", key)),
    });
    expect(unlocked.statusCode).toBe(200);
    const { accessToken, refreshToken } = unlocked.json<Tokens>();
    const refreshProof = await f.proof(deviceId, "refresh", key);
    const web = await createSessionStore(redis, config).create(f.agentId, "active");
    const target = randomUUID();
    await createPushTokenRepository(database).upsert(f.agentId, {
      deviceId: target,
      token: target,
      platform: "android",
    });
    await createProofRepository(database.db, config).writeProofs(f.agentId, fixtureProofs);
    const path = "/recover/password";
    const captcha = (await f.app.inject(prefix + "/captcha")).json<{
      id: string;
      image: string;
      length: number;
    }>();
    expect(captcha.image).toMatch(/^data:image\/png;base64,/);
    expect(captcha.length).toBe(5);
    const answer = "12345";
    await redis.set(
      `captcha:${captcha.id}`,
      createHash("sha256").update(answer).digest("hex"),
      "EX",
      60,
    );
    const start = (answer: string) =>
      f.post(path, { mobile: f.mobile, captcha: { id: captcha.id, answer } });
    const issued = await start(answer);
    expect(issued.statusCode).toBe(200);
    expect((await start(answer)).json().code).toBe("CAPTCHA_INVALID");
    const { id } = issued.json<{ id: string }>();
    const verify = (code: string) => f.post(path + "/verify", { mobile: f.mobile, id, code });
    const code = f.otp();
    expect((await verify(code === "000000" ? "000001" : "000000")).json().code).toBe("OTP_INVALID");
    const verified = await verify(code);
    expect(verified.statusCode).toBe(200);
    const reset = {
      resetToken: verified.json().resetToken,
      secret: { type: "tpin", value: tpin },
      proof: { type: "dob", value: fixtureProofs.dob },
      newPassword: randomBytes(32).toString("base64url"),
    };
    expect(
      (
        await f.post(path + "/reset", { ...reset, proof: { type: "dob", value: "1991-01-01" } })
      ).json(),
    ).toMatchObject({ code: "PROOF_INVALID", attemptsLeft: 4 });
    expect((await f.post(path + "/reset", reset)).json()).toEqual({ status: "ok" });
    expect((await f.post(path + "/reset", reset)).json().code).toBe("OTP_EXPIRED");
    expect((await f.session(accessToken)).statusCode).toBe(401);
    expect((await f.post("/refresh", { refreshToken, ...refreshProof })).statusCode).toBe(401);
    expect(await createSessionStore(redis, config).read(web.id)).toBeNull();
    const [device] = await database.db.select().from(appDevices).where(eq(appDevices.id, deviceId));
    expect(device).toMatchObject({ status: "revoked", revokedReason: "password_reset" });
    const refresh = await database.db
      .select()
      .from(appRefreshTokens)
      .where(eq(appRefreshTokens.agentId, f.agentId));
    // PIN setup and unlock each issue a refresh token; the reset revokes every one.
    expect(refresh.length).toBeGreaterThan(0);
    for (const row of refresh)
      expect(row).toMatchObject({ status: "revoked", revokedReason: "password_reset" });
    const [appPin] = await database.db.select().from(appPins).where(eq(appPins.agentId, f.agentId));
    expect(appPin?.status).toBe("reset");
    expect(f.sendPasswordReset).toHaveBeenCalledExactlyOnceWith(f.mobile);
    expect(f.push).toHaveBeenCalledExactlyOnceWith(target, "password_reset", "android");
  });

  it("reads the wallet on the app surface after binding and unlocking a device", async () => {
    const wallet = {
      currency: "INR",
      balance: 20,
      held: 5,
      available: 15,
      asOf: "2026-01-01T00:00:00Z",
    };
    const getWallet = vi.fn(async (agentId: string) => ({ agentId, ...wallet }));
    const core = { getWallet, close: async () => {} } as unknown as NonNullable<
      Dependencies["core"]
    >;
    const f = await fixture(core);
    const { deviceId, challengeId, key } = await f.bind();
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin })).statusCode).toBe(200);
    const unlocked = await f.post("/unlock", {
      deviceId,
      pin,
      ...(await f.proof(deviceId, "unlock", key)),
    });
    expect(unlocked.statusCode).toBe(200);
    const { accessToken, refreshToken } = unlocked.json<Tokens>();
    const fixes = await database.db
      .select()
      .from(sessionLocations)
      .where(eq(sessionLocations.agentId, f.agentId));
    expect(fixes).toContainEqual(
      expect.objectContaining({
        sessionKey: expect.stringMatching(/^app:/),
        geo: expect.objectContaining({ latitude: 19.076, mock: false }),
      }),
    );
    const readWallet = () =>
      f.app.inject({
        url: "/app/wallet/v1/wallet",
        headers: { authorization: `Bearer ${accessToken}` },
      });
    const response = await readWallet();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(wallet);
    expect(getWallet).toHaveBeenCalledWith(f.agentId, expect.any(Object));

    const refreshProof = await f.proof(deviceId, "refresh", key);
    await revokeAppDevice(database, f.agentId, deviceId, "admin");
    expect(await redis.ttl(accessKey(accessToken))).toBeGreaterThan(0);
    const revokedWallet = await readWallet();
    expect(revokedWallet.statusCode).toBe(401);
    expect(revokedWallet.json()).toMatchObject({ code: "SESSION_EXPIRED" });
    expect(getWallet).toHaveBeenCalledTimes(1);
    const revokedRefresh = await f.post("/refresh", { refreshToken, ...refreshProof });
    expect(revokedRefresh.statusCode).toBe(401);
    expect(revokedRefresh.json()).toMatchObject({ code: "SESSION_EXPIRED" });
  });

  it("lists BBPS billers on the app surface after binding and unlocking a device", async () => {
    const biller = {
      id: "cedar-power",
      name: "Cedar Power",
      category: "electricity",
      fetchRequired: true,
      amountRule: "exact",
      params: [],
    } satisfies BbpsBiller;
    const page = { items: [biller], nextCursor: null };
    const listBbpsBillers = vi.fn(async () => page);
    const core = { listBbpsBillers, close: async () => {} } as unknown as NonNullable<
      Dependencies["core"]
    >;
    const f = await fixture(core);
    const entitlement = { serviceCode: "bbps", enabled: true };
    await database.db.insert(entitlements).values({ agentId: f.agentId, ...entitlement });
    const { deviceId, challengeId, key } = await f.bind();
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin })).statusCode).toBe(200);
    const unlocked = await f.post("/unlock", {
      deviceId,
      pin,
      ...(await f.proof(deviceId, "unlock", key)),
    });
    expect(unlocked.statusCode).toBe(200);
    const { accessToken } = unlocked.json<Tokens>();
    const response = await f.app.inject({
      url: "/app/bbps/v1/billers?category=electricity",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(page);
    expect(listBbpsBillers).toHaveBeenCalledWith({ category: "electricity" }, expect.any(Object));
    expect((await f.session(accessToken)).json()).toMatchObject({
      entitlements: [entitlement],
      moneyBlockedUntil: null,
    });
  });

  it("lists settlement accounts on the app surface after binding and unlocking a device", async () => {
    const listSettlementAccounts = vi.fn(async () => ({ items: [] }));
    const core = { listSettlementAccounts, close: async () => {} } as unknown as NonNullable<
      Dependencies["core"]
    >;
    const f = await fixture(core);
    await database.db.insert(entitlements).values({
      agentId: f.agentId,
      serviceCode: "settlement",
      enabled: true,
    });
    const { deviceId, challengeId, key } = await f.bind();
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin })).statusCode).toBe(200);
    const unlocked = await f.post("/unlock", {
      deviceId,
      pin,
      ...(await f.proof(deviceId, "unlock", key)),
    });
    expect(unlocked.statusCode).toBe(200);
    const { accessToken } = unlocked.json<Tokens>();
    const response = await f.app.inject({
      url: "/app/settlement/v1/accounts",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      items: [],
      limits: { dailyUsedPaise: 0, maxAccounts: 3 },
    });
    expect(listSettlementAccounts).toHaveBeenCalledWith(f.agentId, expect.any(Object));
  });

  it("looks up a DMT sender on the app surface after binding and unlocking a device", async () => {
    const sender = {
      mobile: "9876543210",
      name: "Example Sender",
      status: "active",
      kyc: "none",
      aadhaarMasked: null,
      limits: { monthly: 500000, used: 0, available: 500000 },
    } satisfies DmtSender;
    const getDmtSender = vi.fn(async () => sender);
    const core = { getDmtSender, close: async () => {} } as unknown as NonNullable<
      Dependencies["core"]
    >;
    const f = await fixture(core);
    await database.db.insert(entitlements).values({
      agentId: f.agentId,
      serviceCode: "bc",
      enabled: true,
    });
    const { deviceId, challengeId, key } = await f.bind();
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin })).statusCode).toBe(200);
    const unlocked = await f.post("/unlock", {
      deviceId,
      pin,
      ...(await f.proof(deviceId, "unlock", key)),
    });
    expect(unlocked.statusCode).toBe(200);
    const { accessToken } = unlocked.json<Tokens>();
    const response = await f.app.inject({
      method: "POST",
      url: "/app/dmt/v1/senders/lookup",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { mobile: sender.mobile },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(sender);
    expect(getDmtSender).toHaveBeenCalledExactlyOnceWith(sender.mobile, expect.any(Object));
  });

  it("seeds settings, retains device and token history and invalidates families on reuse and replacement", async () => {
    const [settings] = await database.db.select().from(appAuthSettings);
    expect(settings).toMatchObject({ id: 1, simBinding: "off", unlockIdleSeconds: 300 });
    const f = await fixture();
    const first = await f.bind();
    const { deviceId, challengeId, key } = first;
    expect(first.pin).toBe("setup");
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin: tpin })).json().code).toBe(
      "APP_PIN_SAME_AS_TPIN",
    );
    const setup = await f.post("/pin/setup", { deviceId, challengeId, pin });
    expect(setup.statusCode).toBe(200);
    const original = setup.json<Tokens>();
    const refresh = async (refreshToken: string) =>
      f.post("/refresh", { refreshToken, ...(await f.proof(deviceId, "refresh", key)) });
    const rotated = await refresh(original.refreshToken);
    expect(rotated.statusCode).toBe(200);
    expect((await f.session(original.accessToken)).statusCode).toBe(200);
    expect((await refresh(original.refreshToken)).statusCode).toBe(401);
    const current = rotated.json<Tokens>();
    expect((await f.session(current.accessToken)).statusCode).toBe(401);
    const history = await database.db
      .select()
      .from(appRefreshTokens)
      .where(eq(appRefreshTokens.agentId, f.agentId));
    expect(history).toHaveLength(2);
    expect(history.every((row) => row.status === "revoked" && row.revokedReason === "reuse")).toBe(
      true,
    );
    expect(
      history.some(
        (row) => row.tokenHash === original.refreshToken || row.tokenHash === current.refreshToken,
      ),
    ).toBe(false);

    const unlock = async (binding: typeof first) =>
      f.post("/unlock", {
        pin,
        deviceId: binding.deviceId,
        ...(await f.proof(binding.deviceId, "unlock", binding.key)),
      });
    const unlocked = await unlock(first);
    expect(unlocked.statusCode).toBe(200);
    const active = unlocked.json<Tokens>();
    const priorProof = await f.proof(deviceId, "refresh", key);
    const second = await f.bind();
    expect(second.pin).toBe("verify");
    expect((await f.session(active.accessToken)).statusCode).toBe(401);
    expect(
      (await f.post("/refresh", { refreshToken: active.refreshToken, ...priorProof })).statusCode,
    ).toBe(401);
    expect(
      (await database.db.select().from(appDevices).where(eq(appDevices.id, deviceId)))[0],
    ).toMatchObject({ status: "revoked", revokedReason: "replaced" });
    const next = await unlock(second);
    expect(next.statusCode).toBe(200);
    await revokeAppDevice(database, f.agentId, second.deviceId, "test_admin");
    expect((await f.session(next.json<Tokens>().accessToken)).statusCode).toBe(401);
    const events = await database.db.select().from(auditLog).where(eq(auditLog.actorId, f.agentId));
    expect(events.map((event) => event.action)).toContain("app.auth.refresh.reuse");
  });

  it("persists daily lockout and resets an existing app PIN only after another verified login", async () => {
    const f = await fixture();
    const first = await f.bind();
    const { deviceId, challengeId, key } = first;
    expect((await f.post("/pin/setup", { deviceId, challengeId, pin })).statusCode).toBe(200);
    const unlock = async (value: string) =>
      f.post("/unlock", { deviceId, pin: value, ...(await f.proof(deviceId, "unlock", key)) });
    expect((await unlock(tpin)).json()).toMatchObject({
      code: "APP_PIN_INVALID",
      attemptsLeft: config.FACTOR_DAILY_LOCK_THRESHOLD - 1,
    });
    f.advance(24 * 60 * 60 * 1000);
    for (let index = 1; index <= config.FACTOR_DAILY_LOCK_THRESHOLD; index++) {
      const denied = await unlock(tpin);
      expect(denied.json().code).toBe(
        index === config.FACTOR_DAILY_LOCK_THRESHOLD ? "APP_PIN_LOCKED" : "APP_PIN_INVALID",
      );
    }
    expect((await unlock(pin)).json().code).toBe("APP_PIN_LOCKED");
    const [locked] = await database.db.select().from(appPins).where(eq(appPins.agentId, f.agentId));
    expect(locked).toMatchObject({
      status: "active",
      failedCount: config.FACTOR_DAILY_LOCK_THRESHOLD,
    });
    expect(locked?.lockedAt).toBeInstanceOf(Date);
    const recovery = await f.bind(first.installId);
    const [reset] = await database.db.select().from(appPins).where(eq(appPins.agentId, f.agentId));
    expect(reset?.status).toBe("reset");
    expect(
      (
        await f.post("/pin/setup", {
          deviceId: recovery.deviceId,
          challengeId: recovery.challengeId,
          pin,
        })
      ).statusCode,
    ).toBe(200);
    const [active] = await database.db.select().from(appPins).where(eq(appPins.agentId, f.agentId));
    expect(active).toMatchObject({
      status: "active",
      failedCount: 0,
      lockedAt: null,
      generation: 2,
    });
    expect(active?.pinHash).not.toBe(pin);
  });

  it("transitions an open SIM-binding challenge to SMS OTP on fallback and rejects reuse", async () => {
    const f = await fixture();
    await database.db
      .insert(appAuthSettings)
      .values({ id: 1, simBinding: "required", unlockIdleSeconds: 300 })
      .onConflictDoUpdate({
        target: appAuthSettings.id,
        set: { simBinding: "required" },
      });
    try {
      const captcha = (await f.app.inject(prefix + "/captcha")).json<{
        id: string;
        image: string;
        length: number;
      }>();
      expect(captcha.image).toMatch(/^data:image\/png;base64,/);
      expect(captcha.length).toBe(5);
      const answer = "12345";
      await redis.set(
        `captcha:${captcha.id}`,
        createHash("sha256").update(answer).digest("hex"),
        "EX",
        60,
      );
      const login = await f.post("/login", {
        mobile: f.mobile,
        password: f.password,
        captcha: { id: captcha.id, answer },
        installId: randomUUID(),
      });
      expect(login.statusCode).toBe(200);
      const loginBody = login.json<{ challengeId: string; method: string }>();
      expect(loginBody.method).toBe("sim_binding");

      const fallback = await f.post(`/challenge/${loginBody.challengeId}/otp/fallback`);
      expect(fallback.statusCode).toBe(200);
      expect(fallback.json()).toEqual({
        expiresIn: config.OTP_TTL_SECONDS,
        resendIn: config.OTP_RESEND_SECONDS,
        sendsLeft: expect.any(Number),
      });

      const secondFallback = await f.post(`/challenge/${loginBody.challengeId}/otp/fallback`);
      expect(secondFallback.statusCode).toBe(422);
      expect(secondFallback.json().code).toBe("APP_CHALLENGE_INVALID");

      const verify = await f.post(`/challenge/${loginBody.challengeId}/otp/verify`, {
        code: f.otp(),
      });
      expect(verify.statusCode).toBe(200);
      expect(verify.json()).toEqual({ status: "verified" });

      const events = await database.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.actorId, f.agentId));
      expect(events.map((e) => e.action)).toContain("app.auth.otp.sent");
    } finally {
      await database.db
        .update(appAuthSettings)
        .set({ simBinding: "off" })
        .where(eq(appAuthSettings.id, 1));
    }
  });
});
