import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { hashPassword } from "@rd/server-kit/password";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { DevicePurpose } from "../src/modules/app-auth/service.js";
import { createCaptchaProvider } from "../src/modules/auth/captcha.js";
import type { Config } from "../src/platform/config.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  appAuthSettings,
  auditLog,
  entitlements,
  securitySettings,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookieName } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Single-session integration requires Docker in CI");
  dockerAvailable = false;
  console.warn("SKIP single-session integration: Docker/container runtime is unavailable.");
}

const webHeaders = { origin: "http://localhost:3000", "x-requested-with": "portal" };
const geoHeaders = () => ({ "x-geo": `28.6139,77.2090,10,${Date.now()},precise` });
const pin = "417958";
const appKeys = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });

describe.skipIf(!dockerAvailable)("single-session binding: real Postgres 16 and Redis 7", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let container: StartedTestContainer | undefined;
  let config: Config;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let serial = 0;
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config = {
      ...testConfig(),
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

  async function setSingleSession(mode: "off" | "web_and_app_each" | "one_total") {
    await database.db
      .insert(securitySettings)
      .values({ id: 1, singleSession: mode, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: securitySettings.id,
        set: { singleSession: mode, updatedAt: new Date() },
      });
    await redis.publish(`rd:${config.DEPLOY_ENV}:security-settings:invalidated`, "1");
  }

  async function setupFixture() {
    await redis.flushdb();
    await setSingleSession("off");
    await database.db
      .insert(appAuthSettings)
      .values({ id: 1, simBinding: "off" })
      .onConflictDoUpdate({ target: appAuthSettings.id, set: { simBinding: "off" } });

    const mobile = `90001${String(++serial).padStart(5, "0")}`;
    const password = randomBytes(18).toString("base64url");
    const [agent] = await database.db
      .insert(agents)
      .values({ mobile, name: "Single Session Agent", status: "active" })
      .returning();
    await database.db.insert(agentCredentials).values({
      agentId: agent!.id,
      passwordHash: await hashPassword(password),
      pinHash: await hashPassword(pin),
    });
    await database.db
      .insert(entitlements)
      .values({ agentId: agent!.id, serviceCode: "recharge", enabled: true });

    const sentAlerts: Array<{ agentId: string; event: string }> = [];
    const otps: string[] = [];
    const app = await buildApp(config, {
      database,
      redis,
      smsSender: {
        available: () => true,
        send: async (_to, code) => {
          otps.push(code);
        },
      },
      alerts: {
        send: async (agentId, event) => {
          sentAlerts.push({ agentId, event });
        },
      },
    });
    apps.push(app);

    const cookieName = sessionCookieName(config);
    const solveCaptcha = async () => {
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

    const startWebLogin = async () => {
      const captcha = await solveCaptcha();
      const loginRes = await app.inject({
        method: "POST",
        url: "/portal/auth/v1/login",
        headers: { ...webHeaders, ...geoHeaders() },
        payload: { mobile, password, captcha },
      });
      expect(loginRes.statusCode).toBe(403);
      return loginRes.cookies.find((c) => c.name === cookieName)!.value;
    };

    const webSignIn = async () => {
      const pendingCookie = await startWebLogin();
      const pinRes = await app.inject({
        method: "POST",
        url: "/portal/auth/v1/2fa/pin/verify",
        headers: { ...webHeaders, ...geoHeaders(), cookie: `${cookieName}=${pendingCookie}` },
        payload: { code: pin },
      });
      expect(pinRes.statusCode).toBe(200);
      return pinRes.cookies.find((c) => c.name === cookieName)!.value;
    };

    const signNonce = async (
      deviceId: string,
      purpose: DevicePurpose,
      keys: ReturnType<typeof appKeys>,
    ) => {
      const nonceRes = await app.inject({
        method: "POST",
        url: "/app/auth/v1/nonce",
        headers: geoHeaders(),
        payload: { deviceId, purpose },
      });
      expect(nonceRes.statusCode).toBe(200);
      const { nonceId, nonce } = nonceRes.json() as { nonceId: string; nonce: string };
      const signature = sign(
        "sha256",
        Buffer.from(`${nonce}.${deviceId}.${purpose}`),
        keys.privateKey,
      ).toString("base64");
      return { nonceId, signature };
    };

    const appBindAndSetup = async () => {
      const keys = appKeys();
      const installId = randomUUID();
      const captcha = await solveCaptcha();
      const loginRes = await app.inject({
        method: "POST",
        url: "/app/auth/v1/login",
        headers: geoHeaders(),
        payload: { mobile, password, captcha, installId },
      });
      expect(loginRes.statusCode).toBe(200);
      const { challengeId } = loginRes.json() as { challengeId: string };
      const otpCode = otps.pop()!;
      const otpRes = await app.inject({
        method: "POST",
        url: `/app/auth/v1/challenge/${challengeId}/otp/verify`,
        headers: geoHeaders(),
        payload: { code: otpCode },
      });
      expect(otpRes.statusCode).toBe(200);
      const publicKey = keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
      const bindRes = await app.inject({
        method: "POST",
        url: "/app/auth/v1/device",
        headers: geoHeaders(),
        payload: { challengeId, installId, publicKey, model: "Pixel", appVersion: "1.0.0" },
      });
      expect(bindRes.statusCode).toBe(200);
      const { deviceId } = bindRes.json() as { deviceId: string };
      const pinRes = await app.inject({
        method: "POST",
        url: "/app/auth/v1/pin/setup",
        headers: geoHeaders(),
        payload: { challengeId, deviceId, pin },
      });
      expect(pinRes.statusCode).toBe(200);
      const tokens = pinRes.json() as { accessToken: string; refreshToken: string };
      return { deviceId, keys, ...tokens };
    };

    const appUnlock = async (deviceId: string, keys: ReturnType<typeof appKeys>) => {
      const proof = await signNonce(deviceId, "unlock", keys);
      const res = await app.inject({
        method: "POST",
        url: "/app/auth/v1/unlock",
        headers: geoHeaders(),
        payload: { deviceId, pin, ...proof },
      });
      expect(res.statusCode).toBe(200);
      return res.json() as { accessToken: string; refreshToken: string };
    };

    return {
      agent: agent!,
      app,
      cookieName,
      sentAlerts,
      startWebLogin,
      webSignIn,
      appBindAndSetup,
      appUnlock,
      signNonce,
    };
  }

  it("off (default) keeps several web sessions and app session active", async () => {
    const f = await setupFixture();
    const web1 = await f.webSignIn();
    const web2 = await f.webSignIn();
    const app1 = await f.appBindAndSetup();

    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/portal/auth/v1/me",
          headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web1}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/portal/auth/v1/me",
          headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web2}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/app/auth/v1/session",
          headers: { ...geoHeaders(), authorization: `Bearer ${app1.accessToken}` },
        })
      ).statusCode,
    ).toBe(200);
  });

  it("web_and_app_each keeps one web and one app session, revoking older same-channel sessions with 401 SESSION_REPLACED", async () => {
    const f = await setupFixture();
    await setSingleSession("web_and_app_each");

    const web1 = await f.webSignIn();
    const app1 = await f.appBindAndSetup();

    // New web login revokes web1, keeps app1
    const web2 = await f.webSignIn();
    const web1Res = await f.app.inject({
      method: "GET",
      url: "/portal/auth/v1/me",
      headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web1}` },
    });
    expect(web1Res.statusCode).toBe(401);
    expect(web1Res.json().code).toBe("SESSION_REPLACED");
    expect(web1Res.json().detail).toBe(
      "You were signed out because your account signed in on another device.",
    );

    // Hindi message check
    const web1Hi = await f.app.inject({
      method: "GET",
      url: "/portal/auth/v1/me",
      headers: { ...geoHeaders(), "accept-language": "hi", cookie: `${f.cookieName}=${web1}` },
    });
    expect(web1Hi.statusCode).toBe(401);
    expect(web1Hi.json().code).toBe("SESSION_REPLACED");
    expect(web1Hi.json().detail).toContain("साइन आउट");

    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/portal/auth/v1/me",
          headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web2}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/app/auth/v1/session",
          headers: { ...geoHeaders(), authorization: `Bearer ${app1.accessToken}` },
        })
      ).statusCode,
    ).toBe(200);

    // New app unlock revokes app1, keeps web2
    const app2 = await f.appUnlock(app1.deviceId, app1.keys);
    const app1Res = await f.app.inject({
      method: "GET",
      url: "/app/auth/v1/session",
      headers: { ...geoHeaders(), authorization: `Bearer ${app1.accessToken}` },
    });
    expect(app1Res.statusCode).toBe(401);
    expect(app1Res.json().code).toBe("SESSION_REPLACED");

    const proof = await f.signNonce(app1.deviceId, "refresh", app1.keys);
    const app1Refresh = await f.app.inject({
      method: "POST",
      url: "/app/auth/v1/refresh",
      headers: geoHeaders(),
      payload: { refreshToken: app1.refreshToken, ...proof },
    });
    expect(app1Refresh.statusCode).toBe(401);
    expect(app1Refresh.json().code).toBe("SESSION_REPLACED");

    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/portal/auth/v1/me",
          headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web2}` },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/app/auth/v1/session",
          headers: { ...geoHeaders(), authorization: `Bearer ${app2.accessToken}` },
        })
      ).statusCode,
    ).toBe(200);

    // Audit & alert checks
    const audits = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.actorId, f.agent.id));
    const replacedAudits = audits.filter((a) => a.action === "SESSION_REPLACED");
    expect(replacedAudits.length).toBe(2);
    expect(replacedAudits.map((a) => a.meta)).toEqual(
      expect.arrayContaining([
        { channel: "web", count: 1 },
        { channel: "app", count: 1 },
      ]),
    );
    expect(f.sentAlerts.filter((a) => a.event === "session_replaced").length).toBe(2);
  });

  it("one_total keeps only one session across web and app", async () => {
    const f = await setupFixture();
    await setSingleSession("one_total");

    const web1 = await f.webSignIn();
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/portal/auth/v1/me",
          headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web1}` },
        })
      ).statusCode,
    ).toBe(200);

    // App sign-in revokes web1
    const app1 = await f.appBindAndSetup();
    const web1AfterApp = await f.app.inject({
      method: "GET",
      url: "/portal/auth/v1/me",
      headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web1}` },
    });
    expect(web1AfterApp.statusCode).toBe(401);
    expect(web1AfterApp.json().code).toBe("SESSION_REPLACED");
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/app/auth/v1/session",
          headers: { ...geoHeaders(), authorization: `Bearer ${app1.accessToken}` },
        })
      ).statusCode,
    ).toBe(200);

    // Web sign-in revokes app1
    const web2 = await f.webSignIn();
    const app1AfterWeb = await f.app.inject({
      method: "GET",
      url: "/app/auth/v1/session",
      headers: { ...geoHeaders(), authorization: `Bearer ${app1.accessToken}` },
    });
    expect(app1AfterWeb.statusCode).toBe(401);
    expect(app1AfterWeb.json().code).toBe("SESSION_REPLACED");
    expect(
      (
        await f.app.inject({
          method: "GET",
          url: "/portal/auth/v1/me",
          headers: { ...geoHeaders(), cookie: `${f.cookieName}=${web2}` },
        })
      ).statusCode,
    ).toBe(200);
  });

  it("concurrent web logins leave exactly one active session", async () => {
    const f = await setupFixture();
    await setSingleSession("web_and_app_each");

    const pending = await Promise.all([f.startWebLogin(), f.startWebLogin(), f.startWebLogin()]);
    const pinResults = await Promise.all(
      pending.map((p) =>
        f.app.inject({
          method: "POST",
          url: "/portal/auth/v1/2fa/pin/verify",
          headers: { ...webHeaders, ...geoHeaders(), cookie: `${f.cookieName}=${p}` },
          payload: { code: pin },
        }),
      ),
    );
    const issuedCookies = pinResults
      .filter((r) => r.statusCode === 200)
      .map((r) => r.cookies.find((c) => c.name === f.cookieName)!.value);
    expect(issuedCookies.length).toBeGreaterThanOrEqual(1);
    const statuses = await Promise.all(
      issuedCookies.map(
        async (c) =>
          (
            await f.app.inject({
              method: "GET",
              url: "/portal/auth/v1/me",
              headers: { ...geoHeaders(), cookie: `${f.cookieName}=${c}` },
            })
          ).statusCode,
      ),
    );
    expect(statuses.filter((s) => s === 200).length).toBe(1);
  });
});
