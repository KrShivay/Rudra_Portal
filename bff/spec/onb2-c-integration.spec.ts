import { pgTransferOperations } from "../src/core/contract/pg-transfers.js";
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { hashPassword } from "@rd/server-kit/password";
import { and, eq, ne } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { CoreClient } from "../src/core/contract/client.js";
import { createCaptchaProvider } from "../src/modules/auth/captcha.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  appDevices,
  appPins,
  appRefreshTokens,
  entitlements,
  serviceCatalogue,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore, sessionCookieName } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("ONB-2 C BFF integration requires Docker in CI");
  available = false;
  console.warn("SKIP onb2-c BFF integration: Docker/container runtime is unavailable.");
}

const allServices = [
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
  "upi",
  "pg",
  "insurance",
  "cms",
  "network",
] as const;

const tpin = "952861";
const pin = "417958";
const password = "Fictional-Agent-Password!42";
const geoHeaders = () => ({
  "x-geo": `12.9716,77.5946,20,${Date.now()},precise,real`,
});

describe.skipIf(!available)("ONB-2 C BFF (suspend/restore & all 10 service guards)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let config: ReturnType<typeof testConfig>;
  let sessions: ReturnType<typeof createSessionStore>;
  const nowIso = new Date().toISOString();
  // Must match the channel published by admin/api/src/modules/services/routes.ts.
  const invalidationChannel = () => `rd:${config.DEPLOY_ENV}:service-access:invalidated`;

  const coreSpies = {
    listRechargeOperators: vi.fn(async () => ({ items: [] })),
    listBbpsCategories: vi.fn(async () => ({ items: [] })),
    getDmtConfig: vi.fn(async () => ({
      splitEnabled: false,
      chunkAmount: 500000,
      requiredSenderFields: [],
    })),
    listDmtBeneficiaries: vi.fn(async () => ({ items: [] })),
    getDmtChunk: vi.fn(async () => ({
      id: "chunk-1",
      clientRef: randomUUID(),
      status: "success",
      amount: 10000,
      fee: 100,
      utr: "UTR123",
      createdAt: nowIso,
      updatedAt: nowIso,
    })),
    listSettlementAccounts: vi.fn(async () => ({ items: [] })),
    getAepsLimits: vi.fn(async () => ({
      minAmount: 10000,
      maxAmount: 1000000,
      step: 10000,
      bankSteps: {},
    })),
    getUpiLimits: vi.fn(async () => ({
      minAmount: 10000,
      maxAmount: 500000,
      step: 10000,
      dailyMax: 5000000,
      dailyUsed: 0,
      quickAmounts: [10000],
      qrValiditySeconds: 120,
    })),
    quoteUpi: vi.fn(async () => ({
      quoteRef: "q-1",
      amount: 10000,
      fee: 0,
      gst: 0,
      payable: 10000,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    })),
    createUpiCollection: vi.fn(
      async (
        _agentId: string,
        body: { clientRef: string; amount: number; customerMobile: string },
      ) => ({
        replayed: false,
        collection: {
          id: randomUUID(),
          clientRef: body.clientRef,
          customerMobile: body.customerMobile,
          amount: body.amount,
          fee: 0,
          payable: body.amount,
          commission: 0,
          status: "pending",
          reason: null,
          qrPayload: "upi://pay?pa=test@upi",
          expiresAt: new Date(Date.now() + 900_000).toISOString(),
          utr: null,
          walletCredit: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          paidAt: null,
          completedAt: null,
        },
      }),
    ),
    listUpiCollections: vi.fn(async () => ({ items: [], nextCursor: null })),
    listPgAccounts: vi.fn(async () => ({ items: [] })),
    listPgPayments: vi.fn(async () => ({ items: [], nextCursor: null })),
    listInsurancePartners: vi.fn(async () => ({ items: [] })),
    listLicPayments: vi.fn(async () => ({ items: [], nextCursor: null })),
    listCmsBillers: vi.fn(async () => ({ items: [] })),
    listCmsPayments: vi.fn(async () => ({ items: [], nextCursor: null })),
    listNetworkMembers: vi.fn(async () => ({ items: [], nextCursor: null })),
    listNetworkTransfers: vi.fn(async () => ({ items: [], nextCursor: null })),
    getNetworkConsent: vi.fn(async () => ({
      accepted: false,
      termsVersion: "v1",
      terms: "Consent terms",
      updatedAt: nowIso,
      managerId: randomUUID(),
      reversal: {
        accepted: false,
        termsVersion: "v1",
        terms: "Reversal terms",
        updatedAt: nowIso,
      },
    })),
    createTransaction: vi.fn(
      async (input: { clientRef: string; agentId: string; service: string; amount: number }) => ({
        id: `core-${input.clientRef}`,
        clientRef: input.clientRef,
        agentId: input.agentId,
        service: input.service,
        amount: input.amount,
        state: "success" as const,
        reason: null,
        partnerRef: "P123",
        result: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: nowIso,
        reversedAt: null,
      }),
    ),
    pgTransfer: vi.fn(async () => ({
      value: {
        id: randomUUID(),
        counterparty: { id: randomUUID(), name: "Agent Two", mobile: "9876543210", zone: "North" },
        mode: "push",
        amount: 10000,
        originalTransferId: null,
        remaining: null,
        status: "success",
        createdAt: nowIso,
      },
      replayed: false,
    })),
    listAgentReports: vi.fn(async () => ({ items: [], nextCursor: null })),
    getWallet: vi.fn(async () => ({ balance: 500000, availableBalance: 500000, currency: "INR" })),
    close: vi.fn(async () => {}),
  };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config = {
      ...testConfig(),
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
      MONEY_AGENT_LIMIT: 500,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    sessions = createSessionStore(redis, config, Date.now, database.db);
    app = await buildApp(config, {
      database,
      redis,
      core: coreSpies as unknown as CoreClient,
    });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await database?.close();
    await redisContainer?.stop();
    await pg?.stop();
  });

  beforeEach(async () => {
    await database.db.execute(
      `TRUNCATE public.idempotency_keys, public.transactions, public.standalone_transactions, public.app_refresh_tokens, public.app_pins, public.app_devices, public.entitlements, public.agent_credentials, public.agents RESTART IDENTITY CASCADE`,
    );
    await database.db.update(serviceCatalogue).set({ enabled: true });
    await redis.flushall();
    await redis.publish(invalidationChannel(), "1");
    vi.clearAllMocks();
  });

  async function seedAgent(services: readonly string[] = allServices, role = "distributor") {
    const id = randomUUID();
    const mobile = `9${Math.floor(100000000 + Math.random() * 899999999)}`;
    const passwordHash = await hashPassword(password);
    const tpinHash = await hashPassword(tpin);
    const pinHash = await hashPassword(pin);
    await database.db.insert(agents).values({
      id,
      mobile,
      name: "Agent Test",
      role,
      status: "active",
    });
    await database.db.insert(agentCredentials).values({
      agentId: id,
      passwordHash,
      pinHash,
      tpinHash,
      tpinChangedAt: new Date(Date.now() - 10 * 86_400_000),
      generation: 1,
    });
    if (services.length > 0) {
      await database.db
        .insert(entitlements)
        .values(services.map((serviceCode) => ({ agentId: id, serviceCode, enabled: true })));
    }
    const session = await sessions.create(id, "active", undefined, {
      generation: 1,
      mfaAt: Date.now(),
    });
    const cookie = `${sessionCookieName(config)}=${session.id}`;
    return { id, mobile, cookie, pinHash };
  }

  it("blocks old web session, app access, app refresh, and sign-in on suspend; restore does not revive old sessions", async () => {
    const { id, mobile, cookie, pinHash } = await seedAgent();
    const deviceId = randomUUID();
    const familyId = randomUUID();
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pubDer = publicKey.export({ type: "spki", format: "der" }).toString("base64");
    await database.db.insert(appDevices).values({
      id: deviceId,
      agentId: id,
      installId: "install-1",
      model: "Pixel",
      appVersion: "1.0.0",
      publicKey: pubDer,
      status: "active",
      boundAt: new Date(),
      lastSeenAt: new Date(),
    });
    await database.db.insert(appPins).values({
      agentId: id,
      pinHash,
      status: "active",
      generation: 1,
    });
    const rawRefresh = `apr_${randomBytes(32).toString("base64url")}`;
    const tokenHash = createHash("sha256").update(rawRefresh).digest("hex");
    await database.db.insert(appRefreshTokens).values({
      familyId,
      agentId: id,
      deviceId,
      generation: 1,
      tokenHash,
      status: "active",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const proof = async (purpose: "refresh") => {
      const nonceRes = await app.inject({
        method: "POST",
        url: "/app/auth/v1/nonce",
        headers: geoHeaders(),
        payload: { deviceId, purpose },
      });
      expect(nonceRes.statusCode, nonceRes.body).toBe(200);
      const { nonceId, nonce } = nonceRes.json<{ nonceId: string; nonce: string }>();
      return {
        nonceId,
        signature: sign(
          "sha256",
          Buffer.from(`${nonce}.${deviceId}.${purpose}`),
          privateKey,
        ).toString("base64"),
      };
    };

    // Issue a live app access token via refresh
    const refresh1 = await app.inject({
      method: "POST",
      url: "/app/auth/v1/refresh",
      headers: geoHeaders(),
      payload: { refreshToken: rawRefresh, ...(await proof("refresh")) },
    });
    expect(refresh1.statusCode, refresh1.body).toBe(200);
    const { accessToken, refreshToken: refresh2 } = refresh1.json();

    // Verify web + app work before suspend
    expect(
      (
        await app.inject({
          url: "/portal/recharge/v1/operators?kind=prepaid",
          headers: { ...geoHeaders(), cookie },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          url: "/app/recharge/v1/operators?kind=prepaid",
          headers: { ...geoHeaders(), authorization: `Bearer ${accessToken}` },
        })
      ).statusCode,
    ).toBe(200);

    // Suspend the agent (mirrors admin/api suspend transaction)
    await database.db.transaction(async (tx) => {
      await tx
        .update(agents)
        .set({ status: "suspended", updatedAt: new Date() })
        .where(eq(agents.id, id));
      await tx
        .update(agentCredentials)
        .set({ generation: 2 })
        .where(eq(agentCredentials.agentId, id));
      await tx
        .update(appRefreshTokens)
        .set({ status: "revoked", revokedReason: "admin", revokedAt: new Date() })
        .where(and(eq(appRefreshTokens.agentId, id), ne(appRefreshTokens.status, "revoked")));
    });

    // Old web session fails
    const webAfter = await app.inject({
      url: "/portal/recharge/v1/operators?kind=prepaid",
      headers: { ...geoHeaders(), cookie },
    });
    expect(webAfter.statusCode).toBe(401);

    // Old app access token fails
    const appAfter = await app.inject({
      url: "/app/recharge/v1/operators?kind=prepaid",
      headers: { ...geoHeaders(), authorization: `Bearer ${accessToken}` },
    });
    expect(appAfter.statusCode).toBe(401);

    // Old app refresh fails
    const refreshAfter = await app.inject({
      method: "POST",
      url: "/app/auth/v1/refresh",
      headers: geoHeaders(),
      payload: { refreshToken: refresh2, ...(await proof("refresh")) },
    });
    expect(refreshAfter.statusCode).toBe(401);

    // Web sign-in refused with generic code
    let captchaAnswer = "";
    const captcha = await createCaptchaProvider(
      redis,
      config.CAPTCHA_TTL_SECONDS,
      async (_id, code) => {
        captchaAnswer = code;
      },
    ).issue();
    const webLogin = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers: { ...geoHeaders(), origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { mobile, password, captcha: { id: captcha.id, answer: captchaAnswer } },
    });
    expect(webLogin.statusCode, webLogin.body).toBe(401);
    expect(webLogin.json().code).toBe("INVALID_CREDENTIALS");

    // Restore agent
    await database.db
      .update(agents)
      .set({ status: "active", updatedAt: new Date() })
      .where(eq(agents.id, id));

    // Old web session & old refresh token remain dead after restore
    expect(
      (
        await app.inject({
          url: "/portal/recharge/v1/operators?kind=prepaid",
          headers: { ...geoHeaders(), cookie },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/app/auth/v1/refresh",
          headers: geoHeaders(),
          payload: { refreshToken: refresh2, ...(await proof("refresh")) },
        })
      ).statusCode,
    ).toBe(401);
  });

  const serviceProbes: Array<{
    code: (typeof allServices)[number];
    newBusinessPath: string;
    historyPath?: string;
  }> = [
    {
      code: "recharge",
      newBusinessPath: "/recharge/v1/operators?kind=prepaid",
      historyPath: "/transactions/v1/transactions?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "bbps",
      newBusinessPath: "/bbps/v1/categories",
      historyPath: "/transactions/v1/transactions?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "bc",
      newBusinessPath: "/dmt/v1/config",
      historyPath: "/transactions/v1/transactions?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "settlement",
      newBusinessPath: "/settlement/v1/accounts",
      historyPath: "/transactions/v1/transactions?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "aeps",
      newBusinessPath: "/aeps/v1/limits",
      historyPath: "/transactions/v1/transactions?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "upi",
      newBusinessPath: "/upi/v1/limits",
      historyPath: "/upi/v1/collections?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "pg",
      newBusinessPath: "/pg/v1/accounts",
      historyPath: "/pg/v1/payments?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "insurance",
      newBusinessPath: "/insurance/v1/renewals/partners",
      historyPath: "/insurance/v1/lic/payments?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "cms",
      newBusinessPath: "/cms/v1/billers",
      historyPath: "/cms/v1/payments?from=2026-01-01&to=2026-01-01",
    },
    {
      code: "network",
      newBusinessPath: "/network/v1/consent",
      historyPath: "/network/v1/transfers?from=2026-01-01&to=2026-01-01",
    },
  ];

  it("enforces global catalogue switch and per-agent entitlement switch for every service code while keeping history/status open", async () => {
    const a1 = await seedAgent();
    const a2 = await seedAgent();

    for (const probe of serviceProbes) {
      // 1. Disable globally in service_catalogue
      await database.db
        .update(serviceCatalogue)
        .set({ enabled: false })
        .where(eq(serviceCatalogue.code, probe.code));
      await redis.publish(invalidationChannel(), "1");
      await new Promise((r) => setTimeout(r, 30));

      const portalDisabled = await app.inject({
        method: "GET",
        url: `/portal${probe.newBusinessPath}`,
        headers: {
          ...geoHeaders(),
          cookie: a1.cookie,
        },
      });
      expect(
        portalDisabled.statusCode,
        `${probe.code} global disable: ${portalDisabled.body}`,
      ).toBe(403);
      expect(portalDisabled.json().code).toBe("SERVICE_NOT_ENABLED");

      if (probe.historyPath) {
        const historyRes = await app.inject({
          url: `/portal${probe.historyPath}`,
          headers: { ...geoHeaders(), cookie: a1.cookie },
        });
        expect(historyRes.statusCode, `${probe.code} history while globally disabled`).toBe(200);
      }

      // Re-enable globally
      await database.db
        .update(serviceCatalogue)
        .set({ enabled: true })
        .where(eq(serviceCatalogue.code, probe.code));
      await redis.publish(invalidationChannel(), "1");
      await new Promise((r) => setTimeout(r, 30));

      // 2. Disable for a1 only
      await database.db
        .update(entitlements)
        .set({ enabled: false })
        .where(and(eq(entitlements.agentId, a1.id), eq(entitlements.serviceCode, probe.code)));

      const a1Blocked = await app.inject({
        method: "GET",
        url: `/portal${probe.newBusinessPath}`,
        headers: {
          ...geoHeaders(),
          cookie: a1.cookie,
        },
      });
      expect(a1Blocked.statusCode, `${probe.code} disabled for a1`).toBe(403);
      expect(a1Blocked.json().code).toBe("SERVICE_NOT_ENABLED");

      // a2 is unaffected
      const a2Allowed = await app.inject({
        method: "GET",
        url: `/portal${probe.newBusinessPath}`,
        headers: {
          ...geoHeaders(),
          cookie: a2.cookie,
        },
      });
      expect(a2Allowed.statusCode, `${probe.code} unaffected for a2`).toBe(200);
    }
  });

  it("replays an accepted idempotency key after disabling, and refuses a new key with no Core call and no TPIN attempt used", async () => {
    const a1 = await seedAgent();
    const key1 = randomUUID();
    const key2 = randomUUID();
    const headers = {
      ...geoHeaders(),
      cookie: a1.cookie,
      origin: config.PORTAL_ORIGIN,
      "x-requested-with": "portal",
    };

    // Submit accepted UPI collection with key1
    const payload = {
      amount: 10000,
      payable: 10000,
      customerMobile: "9876543210",
      consent: true as const,
    };
    const first = await app.inject({
      method: "POST",
      url: "/portal/upi/v1/collections",
      headers: { ...headers, "idempotency-key": key1 },
      payload: { ...payload, tpin },
    });
    expect(first.statusCode, first.body).toBe(201);
    expect(coreSpies.createUpiCollection).toHaveBeenCalledTimes(1);

    // Disable upi for a1
    await database.db
      .update(entitlements)
      .set({ enabled: false })
      .where(and(eq(entitlements.agentId, a1.id), eq(entitlements.serviceCode, "upi")));

    // Replay key1 -> still returns 200 with real outcome!
    const replay = await app.inject({
      method: "POST",
      url: "/portal/upi/v1/collections",
      headers: { ...headers, "idempotency-key": key1 },
      payload: { ...payload, tpin },
    });
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json().id).toBe(first.json().id);
    expect(coreSpies.createUpiCollection).toHaveBeenCalledTimes(1);

    // New key2 with wrong TPIN -> refused 403 SERVICE_NOT_ENABLED, no Core call, no TPIN attempt consumed!
    const refused = await app.inject({
      method: "POST",
      url: "/portal/upi/v1/collections",
      headers: { ...headers, "idempotency-key": key2 },
      payload: { ...payload, tpin: "000000" },
    });
    expect(refused.statusCode, refused.body).toBe(403);
    expect(refused.json().code).toBe("SERVICE_NOT_ENABLED");
    expect(coreSpies.createUpiCollection).toHaveBeenCalledTimes(1);

    const [cred] = await database.db
      .select({ tpinFailedCount: agentCredentials.tpinFailedCount })
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, a1.id));
    expect(cred?.tpinFailedCount).toBe(0);
  });

  it("replays an accepted PG wallet transfer and keeps PG receipts open after PG is switched off", async () => {
    const agent = await seedAgent();
    const headers = {
      ...geoHeaders(),
      cookie: agent.cookie,
      origin: config.PORTAL_ORIGIN,
      "x-requested-with": "portal",
    };
    const submit = (key: string) =>
      app.inject({
        method: "POST",
        url: `/portal/pg${pgTransferOperations.createPgInterTransfer.path.replace("/v1/agents/:agentId/pg", "/v1")}`,
        headers: { ...headers, "idempotency-key": key },
        payload: { counterpartyId, amount: 10000, mode: "push", tpin },
      });
    const counterpartyId = randomUUID();
    const key = randomUUID();
    const first = await submit(key);
    expect(first.statusCode, first.body).toBe(201);

    await database.db
      .update(entitlements)
      .set({ enabled: false })
      .where(and(eq(entitlements.agentId, agent.id), eq(entitlements.serviceCode, "pg")));

    const replay = await submit(key);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json().id).toBe(first.json().id);
    const refused = await submit(randomUUID());
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe("SERVICE_NOT_ENABLED");
    expect(coreSpies.pgTransfer).toHaveBeenCalledTimes(1);

    const receipt = await app.inject({
      url: `/portal/pg/v1/add-funds/sessions/${randomUUID()}`,
      headers,
    });
    expect(receipt.json().code).not.toBe("SERVICE_NOT_ENABLED");

    // History and export stay open on both portal and /app when an entitlement is disabled,
    // while another agent's transaction detail stays 404.
    const other = await seedAgent();
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    for (const url of [
      `/portal/reports/v1/reports?service=pg&from=${day}&to=${day}`,
      `/portal/reports/v1/reports/export?service=pg&from=${day}&to=${day}`,
      `/portal/transactions/v1/transactions?from=${day}&to=${day}`,
    ]) {
      const res = await app.inject({ url, headers: { cookie: agent.cookie } });
      expect(res.statusCode, url).toBe(200);
    }
    const otherDetail = await app.inject({
      url: `/portal/transactions/v1/transactions/${first.json().id}`,
      headers: { cookie: other.cookie },
    });
    expect(otherDetail.statusCode).toBe(404);
  });
});
