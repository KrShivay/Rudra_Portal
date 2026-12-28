import { ApplicationError } from "../src/platform/errors.js";
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, type Dependencies } from "../src/app.js";
import { aadhaarValid } from "../src/core/contract/bc.js";
import type { CoreClient } from "../src/core/contract/client.js";
import { accessKey } from "../src/modules/app-auth/auth.js";
import type { AppSession } from "../src/modules/app-auth/repository.js";
import { istDay, type FactorRepository } from "../src/modules/auth/factor-repository.js";
import {
  agentCredentials,
  creditAccounts,
  creditRequests,
  creditSlips,
  entitlements,
  idempotencyKeys,
  onboardingConfigs,
  serviceCatalogue,
  transactions,
} from "../src/platform/db-schema.js";
import { createSessionStore, sessionCookieName } from "../src/platform/session.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

vi.mock("bullmq", async (importOriginal) => ({
  ...(await importOriginal<typeof import("bullmq")>()),
  Queue: class {
    on() {}
    async add() {}
    async close() {}
  },
}));

const walletPath = "/app/wallet/v1/wallet";
const tpin = "952861";
const number = "9876543210";
const biller = {
  id: "cedar-power",
  name: "Cedar Power",
  category: "electricity",
  params: [],
  fetchRequired: true,
  amountRule: "exact",
} as const;
const authorization = (type: "app" | "sdk") =>
  `Bearer ${type}_${randomBytes(32).toString("base64url")}`;
const publicAuthOperations = new Set([
  "appCaptcha",
  "appLogin",
  "appOtpFallback",
  "appRecoverPassword",
  "appVerifyRecoveryPassword",
  "appResetPassword",
  "appOtpResend",
  "appOtpVerify",
  "appChallenge",
  "appBindDevice",
  "appSetupPin",
  "appNonce",
  "appUnlock",
  "appBiometricUnlock",
  "appRefresh",
]);
const methods = ["get", "head", "post", "put", "patch", "delete", "options"] as const;
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
});

const creditAccount = {
  id: randomUUID(),
  accountRef: "credit-account",
  bankName: "Example Bank",
  accountLast4: "1234",
  ifsc: "EXMP0000001",
  modes: ["cash"],
};
const settlementAccount = {
  id: randomUUID(),
  bankName: "Example Bank",
  ifsc: "EXMP0000001",
  accountMasked: "XXXXXX1234",
  holderName: "Example Agent",
  status: "active",
  addedAt: "2026-01-01T00:00:00Z",
  payoutAllowedAt: "2026-01-02T00:00:00Z",
  deletedAt: null,
} as const;
const moneyReads = [
  ["credit", "/accounts"],
  ["settlement", "/accounts"],
  ["network", "/consent"],
  ["upi", "/limits"],
] as const;

const dmtSender = {
  mobile: number,
  name: "Example Sender",
  status: "active",
  kyc: "none",
  aadhaarMasked: null,
  limits: { monthly: 500000, used: 0, available: 500000 },
} as const;
const aepsAuthentication = { authenticated: false, validUntil: null } as const;
const capture = {
  pidData: "<PidData>fixture</PidData>",
  deviceInfo: { dpId: "fixture", rdsId: "fixture", mi: "fixture", dc: "fixture" },
};
const collectionReads = [
  {
    domain: "dmt",
    path: "/senders/lookup",
    method: "POST",
    payload: { mobile: number },
    body: dmtSender,
  },
  { domain: "cms", path: "/billers", method: "GET", body: { items: [] } },
  { domain: "pg", path: "/accounts", method: "GET", body: { items: [] } },
  { domain: "aeps", path: "/authentication", method: "GET", body: aepsAuthentication },
] as const;

// Each fixture exercises one money operation and its retries through the real service.
function moneyDatabase(getEntitlement: () => boolean, isPasswordLocked: () => boolean) {
  let transaction: typeof transactions.$inferInsert | undefined;
  let idempotency: typeof idempotencyKeys.$inferInsert | undefined;
  let creditRequest: typeof creditRequests.$inferInsert | undefined;
  let slip: typeof creditSlips.$inferInsert | undefined;
  const db = {
    execute: async () => {},
    select: () => ({
      from: (table: unknown) => ({
        then:
          table === serviceCatalogue
            ? <T>(resolve: (rows: unknown[]) => T) =>
                Promise.resolve(
                  [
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
                  ].map((code) => ({ code, enabled: true })),
                ).then(resolve)
            : undefined,
        limit: async () => (table === onboardingConfigs ? [{ id: randomUUID() }] : []),
        where: () => ({
          then: <T>(resolve: (rows: unknown[]) => T) =>
            Promise.resolve(
              table === creditSlips && slip && !creditRequest
                ? [slip]
                : table === creditAccounts
                  ? [creditAccount]
                  : table === agentCredentials && isPasswordLocked()
                    ? [{}]
                    : [],
            ).then(resolve),
          for: async () => (table === creditSlips && slip ? [slip] : []),
          orderBy: () => ({
            limit: async () => [],
            then: <T>(resolve: (rows: unknown[]) => T) =>
              Promise.resolve(table === creditAccounts ? [creditAccount] : []).then(resolve),
          }),
          limit: async () => {
            if (table === entitlements) return [{ enabled: getEntitlement() }];
            if (table === idempotencyKeys) return idempotency ? [idempotency] : [];
            if (table === transactions) return transaction ? [transaction] : [];
            throw new Error("Unexpected table");
          },
        }),
        innerJoin: () => ({
          where: () => ({
            then: <T>(resolve: (rows: unknown[]) => T) =>
              Promise.resolve(
                table === creditRequests && creditRequest
                  ? [{ row: creditRequest, account: creditAccount }]
                  : [],
              ).then(resolve),
            orderBy: () => ({ limit: async () => [] }),
            limit: async () => [],
          }),
        }),
      }),
    }),
    insert: (table: unknown) => ({
      values: (row: unknown) => {
        if (table === idempotencyKeys) idempotency = row as typeof idempotencyKeys.$inferInsert;
        if (table === transactions)
          transaction = { partnerRef: null, ...(row as typeof transactions.$inferInsert) };
        if (table === creditSlips)
          slip = { ...(row as typeof creditSlips.$inferInsert), id: randomUUID() };
        if (table === creditRequests)
          creditRequest = {
            state: "pending",
            slipId: null,
            remarks: null,
            branch: null,
            branchCode: null,
            utr: null,
            ...(row as typeof creditRequests.$inferInsert),
          };
        return {
          returning: async () => (table === creditSlips ? [slip] : [transaction]),
          onConflictDoNothing: async () => {},
          onConflictDoUpdate: async () => {},
        };
      },
    }),
    update: (table: unknown) => ({
      set: (
        changes: Partial<typeof transactions.$inferInsert & typeof idempotencyKeys.$inferInsert>,
      ) => ({
        where: () => ({
          then: <T>(resolve: () => T) => {
            if (table === idempotencyKeys) idempotency = { ...idempotency!, ...changes };
            return Promise.resolve().then(resolve);
          },
          returning: async () => {
            if (table === creditRequests) return [];
            transaction = { ...transaction!, ...changes };
            return [transaction];
          },
        }),
      }),
    }),
    transaction: async <T>(run: (tx: unknown) => Promise<T>) => run(db),
  };
  return { db, ping: async () => {} } as unknown as Dependencies["database"];
}

async function fixture(role = "distributor") {
  const config = testConfig();
  // These in-process fixtures exercise auth and routing independently of load shedding.
  config.MAX_EVENT_LOOP_DELAY_MS = Number.MAX_SAFE_INTEGER;
  config.MAX_HEAP_USED_BYTES = Number.MAX_SAFE_INTEGER;
  config.MAX_RSS_BYTES = Number.MAX_SAFE_INTEGER;
  const { redis } = memoryRedis(config, Date.now);
  const agentId = randomUUID();
  const deviceId = randomUUID();
  const familyId = randomUUID();
  const mobile = "9000000001";
  const name = "App routes agent";
  const createdAt = new Date();
  let generation = 7;
  let enabled = true;
  let passwordLocked = false;
  let required: Array<"pin_setup" | "tpin_setup" | "password_change"> = [];
  const liveSession = async (session: AppSession) =>
    session.agentId === agentId &&
    session.deviceId === deviceId &&
    session.familyId === familyId &&
    session.generation === generation
      ? {
          identity: {
            agentCode: "10000001",
            name,
            mobile,
            tpinSetupRequired: required.includes("tpin_setup"),
            biometricEnabled: false,
          },
        }
      : {
          error: new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
            reason: "CREDENTIAL_CHANGED",
          }),
        };
  const identity = vi.fn(async (id: string) =>
    id === agentId
      ? {
          name,
          mobile,
          generation,
          hasPin: !required.includes("pin_setup"),
          hasTpin: !required.includes("tpin_setup"),
          pinLocked: false,
          tpinLocked: false,
        }
      : null,
  );
  const getWallet = vi.fn(async (id: string) => ({
    agentId: id,
    currency: "INR",
    balance: 20,
    held: 5,
    available: 15,
    asOf: "2026-01-01T00:00:00Z",
  }));
  const verifyFactor = vi.fn<FactorRepository["verifyFactor"]>(
    async (_kind, _id, candidate, generation) =>
      candidate === tpin ? { status: "ok", generation } : { status: "invalid", attemptsLeft: 4 },
  );
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const quoteRef = randomUUID();
  const createTransaction = vi.fn<CoreClient["createTransaction"]>(async (input) => {
    const at = new Date().toISOString();
    return {
      replayed: false,
      transaction: {
        ...input,
        id: randomUUID(),
        state: input.service === "credit" ? "pending" : "success",
        reason: null,
        partnerRef: "recharge-ref",
        result: input.service === "settlement" ? { bankRef: "example-settlement" } : null,
        createdAt: at,
        updatedAt: at,
        completedAt: input.service === "credit" ? null : at,
        reversedAt: null,
      },
    };
  });
  const deleteSettlementAccount = vi.fn<CoreClient["deleteSettlementAccount"]>(async () => {});
  const createNetworkTransfer = vi.fn<CoreClient["createNetworkTransfer"]>(async () => ({
    replayed: false,
    transfer: {
      id: randomUUID(),
      kind: "credit",
      direction: "sent",
      counterparty: { id: randomUUID(), name: "Example Recipient", mobile: number },
      amount: 25000,
      fee: 0,
      total: 25000,
      remarks: null,
      status: "success",
      reason: null,
      createdAt: createdAt.toISOString(),
      completedAt: createdAt.toISOString(),
    },
  }));
  const createNetworkReversal = vi.fn<CoreClient["createNetworkReversal"]>(async (...args) => {
    const result = await createNetworkTransfer.getMockImplementation()!(...args);
    return { ...result, transfer: { ...result.transfer, kind: "reversal", direction: "received" } };
  });
  const createUpiCollection = vi.fn<CoreClient["createUpiCollection"]>(async (_id, input) => ({
    replayed: false,
    collection: {
      id: randomUUID(),
      clientRef: input.clientRef,
      customerMobile: input.customerMobile,
      amount: input.amount,
      fee: input.payable - input.amount,
      payable: input.payable,
      commission: 300,
      status: "pending",
      reason: null,
      qrPayload: "upi://pay?pa=example@example",
      expiresAt,
      utr: null,
      walletCredit: null,
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
      paidAt: null,
      completedAt: null,
    },
  }));
  const payCms = vi.fn<CoreClient["payCms"]>(async (_id, input) => ({
    replayed: false,
    payment: {
      id: input.clientRef,
      status: "success",
      billerId: "loan",
      billerName: "Example Finance",
      reference: "LOAN1000",
      amount: input.amount,
      fee: input.expectedTotal - input.amount,
      total: input.expectedTotal,
      providerRef: "cms-fixture",
      reason: null,
      createdAt: createdAt.toISOString(),
      completedAt: createdAt.toISOString(),
    },
  }));
  const createPgSession = vi.fn<CoreClient["createPgSession"]>(async (_id, input) => ({
    replayed: false,
    session: {
      id: input.clientRef,
      status: "pending",
      method: input.method,
      amount: input.amount,
      fee: input.expectedFee,
      settlementAmount: input.amount - input.expectedFee,
      card: { type: "debit", network: "Visa" },
      accountId: null,
      accountLast4: null,
      reason: null,
      providerRef: null,
      createdAt: createdAt.toISOString(),
      expiresAt,
      completedAt: null,
      redirectUrl: "https://gateway.example.test/checkout",
    },
  }));
  const pgAccount = {
    id: randomUUID(),
    holderName: "Example Holder",
    last4: "1234",
    ifsc: "EXMP0000001",
    otpExpiresAt: null,
  };
  const setPgAccountStatus = vi.fn<CoreClient["setPgAccountStatus"]>(
    async (_id, id, { status }) => ({
      ...pgAccount,
      id,
      status,
    }),
  );
  const addPgAccount = vi.fn<CoreClient["addPgAccount"]>(async () => ({
    ...pgAccount,
    status: "active",
  }));
  const verifyPgAccount = vi.fn<CoreClient["verifyPgAccount"]>(async (_id, id) => ({
    ...pgAccount,
    id,
    status: "active",
  }));
  const authenticateAepsAgent = vi.fn<CoreClient["authenticateAepsAgent"]>(async () => ({
    validUntil: expiresAt,
  }));
  const registerDmtSender = vi.fn<CoreClient["registerDmtSender"]>(async () => ({
    otpRef: "fixture-otp-ref",
  }));
  const core = {
    payCms,
    createPgSession,
    setPgAccountStatus,
    addPgAccount,
    verifyPgAccount,
    authenticateAepsAgent,
    registerDmtSender,
    getDmtConfig: async () => ({
      splitEnabled: true,
      chunkAmount: 500_000,
      requiredSenderFields: [],
    }),
    getDmtSender: async () => dmtSender,
    listDmtBeneficiaries: async () => ({ items: [] }),
    getAepsAuthentication: async () => aepsAuthentication,
    listCmsBillers: async () => ({ items: [] }),
    listPgAccounts: async () => ({ items: [] }),
    quoteDmt: async () => ({ quoteRef, amount: 20000, fee: 500, total: 20500, expiresAt }),
    getWallet,
    deleteSettlementAccount,
    createNetworkTransfer,
    createNetworkReversal,
    createUpiCollection,
    listSettlementAccounts: async () => ({ items: [settlementAccount] }),
    quoteSettlement: async () => ({
      quoteRef,
      amount: 20000,
      fee: 600,
      gst: 108,
      total: 20708,
      expiresAt,
    }),
    listNetworkTransfers: async () => ({ items: [], nextCursor: null }),
    getNetworkConsent: async () => ({
      accepted: false,
      termsVersion: "v1",
      terms: "Consent terms",
      updatedAt: expiresAt,
      managerId: agentId,
      reversal: {
        accepted: false,
        termsVersion: "v1",
        terms: "Reversal terms",
        updatedAt: expiresAt,
      },
    }),
    getUpiLimits: async () => ({
      minAmount: 10000,
      maxAmount: 500000,
      step: 10000,
      dailyMax: 5000000,
      dailyUsed: 0,
      quickAmounts: [10000],
      qrValiditySeconds: 120,
    }),
    createTransaction,
    listRechargeOperators: async () => ({
      items: [{ code: "EXAMPLE", name: "Example Wireless", kind: "prepaid" }],
    }),
    listRechargeCircles: async () => ({ items: [{ code: "KA", name: "Karnataka" }] }),
    lookupRechargeNumber: async () => ({ operatorCode: "EXAMPLE", circleCode: "KA" }),
    listRechargePlans: async () => ({ items: [], version: "1" }),
    listBbpsCategories: async () => ({ items: [{ code: "electricity", name: "Electricity" }] }),
    listBbpsBillers: async () => ({ items: [biller], nextCursor: null }),
    fetchBbpsBill: async () => ({ fetchRef: "fetch-ref", amount: 20000, expiresAt }),
    quoteBbpsPayment: async () => ({
      quoteRef,
      billAmount: 20000,
      fee: 0,
      total: 20000,
      payerRequired: false,
      expiresAt,
    }),
    getCommissionPlan: async () => ({
      items: [
        { service: "recharge", label: "Recharge", slabs: [] },
        { service: "aeps", label: "AePS", slabs: [] },
      ],
    }),
    getCommissionEarnings: async () => ({
      from: "2026-01-01",
      to: "2026-01-01",
      earned: 12500,
      items: [{ service: "recharge", earned: 12500, transactionCount: 3 }],
    }),
    listDeviceCatalogue: async () => ({
      items: [
        {
          id: "rd-scan",
          name: "RD Scanner",
          kind: "rd",
          price: 150000,
          deposit: 0,
          subscription: null,
          gst: 27000,
          total: 177000,
          available: true,
        },
      ],
    }),
    listDeviceBookings: async () => ({ items: [], nextCursor: null }),
    listDeviceSubscriptions: async () => ({ items: [], nextCursor: null }),
    getDeviceBooking: async (_agentId: string, id: string) => ({
      id,
      model: {
        id: "rd-scan",
        name: "RD Scanner",
        kind: "rd",
        price: 150000,
        deposit: 0,
        subscription: null,
        gst: 27000,
        total: 177000,
        available: true,
      },
      quantity: 1,
      total: 177000,
      status: "booked",
      createdAt: createdAt.toISOString(),
      courier: null,
      trackingNumber: null,
      dispatchedAt: null,
      deliveredAt: null,
      payment: { id: "pay-1", state: "success", reason: null },
      address: {
        recipient: "Example Agent",
        line1: "12 Example Road",
        city: "Pune",
        state: "Maharashtra",
        postalCode: "411001",
      },
      events: [{ status: "booked", at: createdAt.toISOString() }],
    }),
    close: async () => {},
  } as unknown as CoreClient;
  vi.spyOn(redis, "publish").mockResolvedValue(0);
  const { redis: subscriber } = memoryRedis(config);
  vi.spyOn(subscriber, "connect").mockResolvedValue(undefined);
  vi.spyOn(subscriber, "subscribe").mockResolvedValue(1);
  vi.spyOn(subscriber, "quit").mockResolvedValue("OK");
  vi.spyOn(redis, "duplicate").mockReturnValue(subscriber);
  const evalScript = vi.mocked(redis.eval).getMockImplementation()!;
  vi.mocked(redis.eval).mockImplementation((...args: unknown[]) =>
    String(args[0]).includes("redis.call('get', KEYS[1]) == ARGV[1]")
      ? redis.del(String(args[2]))
      : Reflect.apply(evalScript, redis, args),
  );
  const app = await buildApp(config, {
    database: moneyDatabase(
      () => enabled,
      () => passwordLocked,
    ),
    redis,
    core,
    appAuthRepository: { liveSession } as Dependencies["appAuthRepository"],
    factorRepository: { identity, verifyFactor } as unknown as Dependencies["factorRepository"],
    authAudit: async () => {},
    authRepository: {
      authenticate: async () => ({ reason: "INVALID_CREDENTIALS" }),
      completeLogin: async () => true,
      profile: async (id) =>
        id === agentId
          ? {
              id,
              agentCode: "10000001",
              name,
              mobile,
              role,
              status: "active",
              entitlements: ["network", "upi", "cms", "pg", "recharge", "aeps"].map(
                (serviceCode) => ({
                  serviceCode,
                  enabled,
                }),
              ),
              required,
              moneyBlockedUntil: null,
              tpinChangedAt: null,
              createdAt,
              generation,
            }
          : null,
    },
  });
  apps.push(app);
  await app.ready();
  const headers = { authorization: authorization("app") };
  const access = { agentId, deviceId, familyId, generation };
  await redis.set(
    accessKey(headers.authorization.slice("Bearer ".length)),
    JSON.stringify(access),
    "EX",
    600,
  );
  const cookieFor = async (id: string) => {
    const session = await createSessionStore(redis, config).create(id, "active", undefined, {
      generation,
    });
    return `${sessionCookieName(config)}=${session.id}`;
  };
  return {
    app,
    agentId,
    getWallet,
    payCms,
    createPgSession,
    setPgAccountStatus,
    addPgAccount,
    verifyPgAccount,
    authenticateAepsAgent,
    registerDmtSender,
    createTransaction,
    deleteSettlementAccount,
    createNetworkTransfer,
    createNetworkReversal,
    createUpiCollection,
    verifyFactor,
    identity,
    headers,
    cookie: await cookieFor(agentId),
    cookieFor,
    portalWriteHeaders: { origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
    disableEntitlement: () => {
      enabled = false;
    },
    lockPassword: () => {
      passwordLocked = true;
    },
    changeGeneration: () => ++generation,
    setRequired: (...items: typeof required) => {
      required = items;
    },
  };
}

function appOperations(app: Awaited<ReturnType<typeof buildApp>>) {
  const spec = app.swagger();
  if (!("openapi" in spec)) throw new Error("OpenAPI contract is required");
  return Object.entries(spec.paths ?? {}).flatMap(([path, operations]) =>
    path.startsWith("/app/")
      ? methods.flatMap((method) => {
          const operation = operations?.[method];
          return operation ? [{ path, method, operation }] : [];
        })
      : [],
  );
}

describe("app service routes", () => {
  it("shares wallet and dashboard responses with the portal and uses the bearer identity", async () => {
    const { app, headers, cookie, cookieFor, agentId, getWallet } = await fixture();
    const otherCookie = await cookieFor(randomUUID());
    for (const [portalPath, appPath] of [
      ["/portal/wallet/v1/wallet", walletPath],
      ["/portal/dashboard/v1/profile", "/app/dashboard/v1/profile"],
    ]) {
      const portal = await app.inject({ url: portalPath, headers: { cookie } });
      expect(portal.statusCode).toBe(200);
      const mobile = await app.inject({
        url: appPath,
        headers: { ...headers, cookie: otherCookie },
      });
      expect(mobile.statusCode).toBe(200);
      expect(mobile.json()).toEqual(portal.json());
      const wrongSurface = await app.inject({ url: portalPath, headers });
      expect(wrongSurface.statusCode).toBe(401);
      expect(wrongSurface.json().code).toBe("APP_TOKEN_WRONG_SURFACE");
    }
    expect(getWallet).toHaveBeenCalledTimes(2);
    expect(getWallet).toHaveBeenLastCalledWith(agentId, expect.any(Object));
  });

  it("shares recharge and BBPS catalogue, lookup, fetch and quote responses with the portal", async () => {
    const { app, headers, cookie, portalWriteHeaders } = await fixture();
    const bill = { billerId: biller.id, params: {} };
    const reads: Array<[string, string, object?]> = [
      ["recharge", "/operators?kind=prepaid"],
      ["recharge", "/circles"],
      ["recharge", "/lookup", { number }],
      ["recharge", "/suggestions?number=" + number],
      ["recharge", "/plans?operatorCode=EXAMPLE&circleCode=KA"],
      ["bbps", "/categories"],
      ["bbps", "/billers?category=electricity"],
      ["bbps", "/bills/fetch", bill],
      ["bbps", "/payments/quote", { ...bill, fetchRef: "fetch-ref", billAmount: 20000 }],
    ];
    for (const [domain, suffix, payload] of reads) {
      const method = payload ? "POST" : "GET";
      const portal = await app.inject({
        method,
        url: `/portal/${domain}/v1${suffix}`,
        headers: { cookie, ...portalWriteHeaders },
        ...(payload && { payload }),
      });
      const mobile = await app.inject({
        method,
        url: `/app/${domain}/v1${suffix}`,
        headers,
        ...(payload && { payload }),
      });
      expect(portal.statusCode, suffix).toBe(200);
      expect(mobile.statusCode, suffix).toBe(200);
      expect(mobile.json()).toEqual(portal.json());
    }
  });

  it("blocks recharge with the same entitlement error on both surfaces", async () => {
    const { app, headers, cookie, disableEntitlement } = await fixture();
    disableEntitlement();
    const suffix = "/operators?kind=prepaid";
    const portal = await app.inject({ url: "/portal/recharge/v1" + suffix, headers: { cookie } });
    const mobile = await app.inject({ url: "/app/recharge/v1" + suffix, headers });
    for (const response of [portal, mobile]) {
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe("SERVICE_NOT_ENABLED");
    }
  });

  it.each(moneyReads)("shares the %s read response with the portal", async (domain, suffix) => {
    const { app, headers, cookie } = await fixture();
    const portal = await app.inject({ url: `/portal/${domain}/v1${suffix}`, headers: { cookie } });
    const mobile = await app.inject({ url: `/app/${domain}/v1${suffix}`, headers });
    expect(portal.statusCode).toBe(200);
    expect(mobile.statusCode).toBe(200);
    expect(mobile.json()).toEqual(portal.json());
  });

  it.each(moneyReads)("preserves the %s access check on both surfaces", async (domain, suffix) => {
    const { app, headers, cookie, disableEntitlement, lockPassword } = await fixture();
    disableEntitlement();
    const read = async () => [
      await app.inject({ url: `/portal/${domain}/v1${suffix}`, headers: { cookie } }),
      await app.inject({ url: `/app/${domain}/v1${suffix}`, headers }),
    ];
    if (domain === "credit") {
      // Credit has no entitlement. The shared credit guard checks the account lock.
      expect((await read()).map(({ statusCode }) => statusCode)).toEqual([200, 200]);
      lockPassword();
    }
    for (const response of await read()) {
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe(
        domain === "credit" ? "ACCOUNT_LOCKED" : "SERVICE_NOT_ENABLED",
      );
    }
  });

  it("accepts a raw credit slip using app bearer authentication", async () => {
    const { app, headers } = await fixture();
    const response = await app.inject({
      method: "POST",
      url: "/app/credit/v1/slips",
      headers: { ...headers, "content-type": "application/pdf" },
      payload: Buffer.from("%PDF-1.7\n%%EOF\n"),
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().slipId).toEqual(expect.any(String));
  });

  it.each([
    "credit",
    "payout",
    "settlement account deletion",
    "network",
    "network reversal",
    "upi",
  ] as const)(
    "checks TPIN as the portal does for %s and replays without submitting to Core again",
    async (operation) => {
      const f = await fixture();
      const { app, headers, agentId, verifyFactor } = f;
      const key = randomUUID();
      const accountId = settlementAccount.id;
      const cases = {
        credit: {
          url: "/app/credit/v1/requests",
          body: {
            accountId: creditAccount.id,
            mode: "cash",
            amount: 20000,
            depositDate: istDay(new Date()),
            branchName: "Main Branch",
            branchCode: "MB001",
            remarks: "Cash deposit at branch",
          } as Record<string, unknown>,
          coreCall: f.createTransaction,
          inputIndex: 0,
        },
        payout: {
          url: "/app/transactions/v1/transactions",
          body: { service: "settlement", amount: 20708, details: {} },
          coreCall: f.createTransaction,
          inputIndex: 0,
        },
        "settlement account deletion": {
          url: `/app/settlement/v1/accounts/${accountId}`,
          body: {},
          coreCall: f.deleteSettlementAccount,
          inputIndex: 0,
        },
        network: {
          url: "/app/network/v1/transfers",
          body: { quoteId: randomUUID(), expectedTotal: 25000 },
          coreCall: f.createNetworkTransfer,
          inputIndex: 1,
        },
        "network reversal": {
          url: "/app/network/v1/reversals",
          body: { quoteId: randomUUID(), expectedTotal: 25000 },
          coreCall: f.createNetworkReversal,
          inputIndex: 1,
        },
        upi: {
          url: "/app/upi/v1/collections",
          body: { customerMobile: number, amount: 100000, payable: 100500, consent: true },
          coreCall: f.createUpiCollection,
          inputIndex: 1,
        },
      };
      if (operation === "payout") {
        const quote = await app.inject({
          method: "POST",
          url: "/app/settlement/v1/quote",
          headers,
          payload: { kind: "payout", accountId, amount: 20000, mode: "imps" },
        });
        expect(quote.statusCode).toBe(200);
        cases.payout.body.details = {
          kind: "payout",
          accountId,
          mode: "imps",
          quoteRef: quote.json().quoteRef,
        };
      }
      if (operation === "credit") {
        const slip = await app.inject({
          method: "POST",
          url: "/app/credit/v1/slips",
          headers: { ...headers, "content-type": "application/pdf" },
          payload: Buffer.from("%PDF-1.7\n%%EOF\n"),
        });
        expect(slip.statusCode).toBe(201);
        cases.credit.body.slipId = slip.json().slipId;
      }
      const { url, body, coreCall, inputIndex } = cases[operation];
      const deletion = operation === "settlement account deletion";
      const submit = (candidate?: string) =>
        app.inject({
          method: deletion ? "DELETE" : "POST",
          url,
          headers: { ...headers, "idempotency-key": key },
          payload: { ...body, tpin: candidate },
        });
      const accepted = await submit(tpin);
      expect(accepted.statusCode, accepted.body).toBe(deletion ? 204 : 201);
      const invalid = await submit("842619");
      expect(invalid.statusCode).toBe(422);
      expect(invalid.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 4 });
      const missing = await submit();
      if (operation === "credit") {
        expect(missing.statusCode).toBe(422);
        expect(missing.json()).toMatchObject({
          code: "VALIDATION_ERROR",
          fieldErrors: { tpin: "FIELD_ENTER_TPIN" },
        });
      } else {
        expect(missing.json().code).toBe("TPIN_REQUIRED");
      }
      const replay = await submit(tpin);
      expect(replay.statusCode).toBe(deletion ? 204 : 200);
      expect(replay.body).toEqual(accepted.body);
      expect(verifyFactor.mock.calls).toEqual([
        ["tpin", agentId, tpin, 7, true],
        ["tpin", agentId, "842619", 7, true],
        ["tpin", agentId, tpin, 7, true],
      ]);
      expect(coreCall).toHaveBeenCalledOnce();
      if (!deletion) expect(coreCall.mock.calls[0]![inputIndex]).not.toHaveProperty("tpin");
    },
  );

  it("verifies the app caller's TPIN on every recharge submit and charges only once", async () => {
    const { app, headers, agentId, verifyFactor, createTransaction, setRequired } = await fixture();
    setRequired("pin_setup");
    const key = randomUUID();
    const submit = (candidate?: string) =>
      app.inject({
        method: "POST",
        url: "/app/transactions/v1/transactions",
        headers: { ...headers, "idempotency-key": key },
        payload: {
          service: "recharge",
          amount: 20000,
          details: { kind: "prepaid", number, operatorCode: "EXAMPLE", circleCode: "KA" },
          tpin: candidate,
        },
      });
    const created = await submit(tpin);
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ service: "recharge", state: "success" });
    const wrong = await submit("842619");
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 4 });
    expect((await submit()).json().code).toBe("TPIN_REQUIRED");
    const replay = await submit(tpin);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(created.json());
    expect(verifyFactor.mock.calls).toEqual([
      ["tpin", agentId, tpin, 7, true],
      ["tpin", agentId, "842619", 7, true],
      ["tpin", agentId, tpin, 7, true],
    ]);
    expect(createTransaction).toHaveBeenCalledTimes(1);
    expect(createTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ agentId, clientRef: created.json().id }),
      expect.any(Object),
    );
    expect(createTransaction.mock.calls[0]![0]).not.toHaveProperty("tpin");
  });

  it.each(collectionReads)(
    "matches the portal $domain response and entitlement check",
    async (read) => {
      const f = await fixture();
      const fetch = (prefix: string, headers: Record<string, string>) =>
        f.app.inject({
          method: read.method,
          url: prefix + read.path,
          headers,
          ...("payload" in read && { payload: read.payload }),
        });
      const portalHeaders = { ...f.portalWriteHeaders, cookie: f.cookie };
      const portal = await fetch(`/portal/${read.domain}/v1`, portalHeaders);
      const native = await fetch(`/app/${read.domain}/v1`, f.headers);
      expect(portal.statusCode, portal.body).toBe(200);
      expect(native.statusCode, native.body).toBe(200);
      expect(native.json()).toEqual(portal.json());
      expect(native.json()).toEqual(read.body);
      f.disableEntitlement();
      for (const response of [
        await fetch(`/portal/${read.domain}/v1`, portalHeaders),
        await fetch(`/app/${read.domain}/v1`, f.headers),
      ]) {
        expect(response.statusCode).toBe(403);
        expect(response.json().code).toBe("SERVICE_NOT_ENABLED");
      }
    },
  );

  it.each([
    "CMS payment",
    "PG hosted session",
    "DMT transfer",
    "DMT beneficiary verification",
    "AePS withdrawal",
    "AePS Aadhaar Pay",
    "AePS balance enquiry",
    "AePS mini statement",
  ] as const)("checks a fresh TPIN and replays %s across app and portal", async (operation) => {
    const f = await fixture();
    const beneficiaryId = randomUUID();
    const aadhaar = [..."0123456789"].map((digit) => `23456789012${digit}`).find(aadhaarValid)!;
    const aeps = (kind: string, amount: number) => ({
      service: "aeps",
      amount,
      details: { ...capture, aadhaar, customerMobile: number, iin: "900001", consent: true, kind },
    });
    const details = { senderMobile: number, beneficiaryId };
    const cases = {
      "CMS payment": {
        domain: "cms",
        path: "/payments",
        body: { fetchRef: randomUUID(), amount: 125000, expectedTotal: 125500 },
        core: f.payCms,
      },
      "PG hosted session": {
        domain: "pg",
        path: "/sessions",
        body: {
          mode: "settle_later",
          method: "card",
          category: "TRAVEL",
          customerMobile: number,
          amount: 150000,
          bin: "400000",
          last4: "1234",
          expectedFee: 750,
          accountId: null,
        },
        core: f.createPgSession,
      },
      "DMT transfer": {
        domain: "transactions",
        path: "/transactions",
        body: {
          service: "bc",
          amount: 20500,
          details: { ...details, kind: "transfer", mode: "imps", quoteRef: "" },
        },
        core: f.createTransaction,
      },
      "DMT beneficiary verification": {
        domain: "transactions",
        path: "/transactions",
        body: { service: "bc", amount: 300, details: { ...details, kind: "verify" } },
        core: f.createTransaction,
      },
      "AePS withdrawal": {
        domain: "transactions",
        path: "/transactions",
        body: aeps("withdrawal", 12000),
        core: f.createTransaction,
      },
      "AePS Aadhaar Pay": {
        domain: "transactions",
        path: "/transactions",
        body: aeps("aadhaar_pay", 12000),
        core: f.createTransaction,
      },
      "AePS balance enquiry": {
        domain: "transactions",
        path: "/transactions",
        body: aeps("balance", 0),
        core: f.createTransaction,
      },
      "AePS mini statement": {
        domain: "transactions",
        path: "/transactions",
        body: aeps("mini_statement", 0),
        core: f.createTransaction,
      },
    };
    if (operation === "DMT transfer") {
      const quote = await f.app.inject({
        method: "POST",
        url: "/app/dmt/v1/quote",
        headers: f.headers,
        payload: { kind: "transfer", senderMobile: number, amount: 20000, mode: "imps" },
      });
      expect(quote.statusCode, quote.body).toBe(200);
      cases[operation].body.details.quoteRef = quote.json().quoteRef;
    }
    const { domain, path, body, core } = cases[operation];
    const key = randomUUID();
    const submit = (candidate?: string, portal = false) =>
      f.app.inject({
        method: "POST",
        url: `/${portal ? "portal" : "app"}/${domain}/v1` + path,
        headers: {
          ...(portal ? { ...f.portalWriteHeaders, cookie: f.cookie } : f.headers),
          "idempotency-key": key,
        },
        payload: { ...body, tpin: candidate },
      });
    const accepted = await submit(tpin);
    expect(accepted.statusCode, accepted.body).toBe(201);
    for (const portal of [false, true]) {
      const wrong = await submit("842619", portal);
      expect(wrong.statusCode, wrong.body).toBe(422);
      expect(wrong.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 4 });
      const missing = (await submit(undefined, portal)).json();
      if (domain === "pg") expect(missing.fieldErrors.tpin).toBeTypeOf("string");
      else expect(missing.code).toBe("TPIN_REQUIRED");
      const replay = await submit(tpin, portal);
      expect(replay.statusCode, replay.body).toBe(200);
      expect(replay.json()).toEqual(accepted.json());
    }
    expect(f.verifyFactor.mock.calls).toEqual(
      [tpin, "842619", tpin, "842619", tpin].map((candidate) => [
        "tpin",
        f.agentId,
        candidate,
        7,
        true,
      ]),
    );
    expect(core).toHaveBeenCalledOnce();
    expect(core.mock.calls[0]![domain === "transactions" ? 0 : 1]).not.toHaveProperty("tpin");
    if (operation === "PG hosted session") {
      expect(accepted.json().redirectUrl).toBe("https://gateway.example.test/checkout");
      expect(f.createPgSession.mock.calls[0]![1].returnUrl).toBe(
        new URL("/pg/return", f.portalWriteHeaders.origin).href,
      );
    }
  });

  it("requires fresh TPIN for PG account status on both surfaces", async () => {
    const f = await fixture();
    const id = randomUUID();
    const key = randomUUID();
    for (const portal of [false, true]) {
      const submit = (tpin?: string) =>
        f.app.inject({
          method: "PUT",
          url: (portal ? "/portal/pg/v1" : "/app/pg/v1") + `/accounts/${id}/status`,
          headers: {
            ...(portal ? { ...f.portalWriteHeaders, cookie: f.cookie } : f.headers),
            "idempotency-key": key,
          },
          payload: { status: "inactive", tpin },
        });
      expect((await submit()).json().fieldErrors.tpin).toBeTypeOf("string");
      const wrong = await submit("842619");
      expect(wrong.statusCode).toBe(422);
      expect(wrong.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 4 });
      expect(wrong.json().fieldErrors.tpin).toBeTypeOf("string");
      const accepted = await submit(tpin);
      expect(accepted.statusCode, accepted.body).toBe(200);
      expect(accepted.json().status).toBe("inactive");
    }
    expect(f.setPgAccountStatus.mock.calls).toEqual(
      Array.from({ length: 2 }, () => [f.agentId, id, { status: "inactive" }, expect.any(Object)]),
    );
  });

  it("keeps sender registration, AePS biometric auth and PG beneficiary OTP flows free of TPIN", async () => {
    const f = await fixture();
    const id = randomUUID();
    const cases = [
      {
        domain: "dmt",
        path: "/senders",
        body: { mobile: number, name: "Example Sender" },
        status: 201,
        core: f.registerDmtSender,
      },
      {
        domain: "aeps",
        path: "/authenticate",
        body: capture,
        status: 200,
        core: f.authenticateAepsAgent,
      },
      {
        domain: "pg",
        path: `/accounts/${id}/verify`,
        body: { otp: "123456" },
        status: 200,
        core: f.verifyPgAccount,
      },
    ];
    for (const { domain, path, body, status, core } of cases) {
      const native = await f.app.inject({
        method: "POST",
        url: `/app/${domain}/v1${path}`,
        headers: f.headers,
        payload: body,
      });
      const portal = await f.app.inject({
        method: "POST",
        url: `/portal/${domain}/v1${path}`,
        headers: { ...f.portalWriteHeaders, cookie: f.cookie },
        payload: body,
      });
      expect(native.statusCode, native.body).toBe(status);
      expect(portal.statusCode, portal.body).toBe(status);
      expect(native.json()).toEqual(portal.json());
      expect(core).toHaveBeenCalledTimes(2);
    }
    expect(f.verifyFactor).not.toHaveBeenCalled();
  });

  it("rejects missing, portal and SDK credentials on every guarded app operation", async () => {
    const { app, cookie } = await fixture();
    const sdk = { authorization: authorization("sdk") };
    const nonceId = randomUUID();
    for (const { path, method, operation } of appOperations(app)) {
      if (path.startsWith("/app/auth/v1/") && publicAuthOperations.has(operation.operationId!))
        continue;
      const url = path.replaceAll(/\{[^}]+\}/g, randomUUID());
      const verb = method.toUpperCase() as Uppercase<typeof method>;
      const verbs = [verb];
      if (
        verb === "GET" &&
        app.hasRoute({ method: "HEAD", url: path.replaceAll(/\{([^}]+)\}/g, ":$1") })
      )
        verbs.push("HEAD");
      for (const method of verbs) {
        for (const headers of [{}, { cookie }, sdk]) {
          const response = await app.inject({
            method,
            url,
            headers,
            ...(operation.operationId === "appRegisterBiometric" && {
              payload: { nonceId, signature: "proof", publicKey: "key" },
            }),
          });
          expect(response.statusCode, `${method} ${path} ${response.body}`).toBe(401);
        }
      }
    }
  });

  it("checks credential generation at the guard and again when reading the agent identity", async () => {
    const { app, headers, changeGeneration, identity } = await fixture();
    expect((await app.inject({ url: walletPath, headers })).statusCode).toBe(200);
    identity.mockImplementationOnce(async (id) => {
      changeGeneration();
      return identity.getMockImplementation()!(id);
    });
    for (let i = 0; i < 2; i++) {
      const expired = await app.inject({ url: walletPath, headers });
      expect(expired.statusCode).toBe(401);
      expect(expired.json().code).toBe("SESSION_EXPIRED");
    }
    expect(identity).toHaveBeenCalledTimes(2);
  });

  it("skips web PIN setup for the app and enforces TPIN and password setup", async () => {
    const { app, headers, cookie, setRequired } = await fixture();
    const appRequest = () => app.inject({ url: walletPath, headers });
    const portalRequest = () =>
      app.inject({ url: "/portal/wallet/v1/wallet", headers: { cookie } });
    setRequired("pin_setup");
    expect((await appRequest()).statusCode).toBe(200);
    expect((await portalRequest()).json()).toMatchObject({
      code: "SETUP_REQUIRED",
      required: ["pin_setup"],
    });
    for (const item of ["tpin_setup", "password_change"] as const) {
      setRequired("pin_setup", item);
      for (const [response, required] of [
        [await appRequest(), [item]],
        [await portalRequest(), ["pin_setup", item]],
      ] as const) {
        expect(response.statusCode).toBe(403);
        expect(response.json()).toMatchObject({ code: "SETUP_REQUIRED", required });
      }
    }
  });

  it("documents unique bearer-secured app operations and excludes portal session routes", async () => {
    const { app, headers } = await fixture("agent");
    const operations = appOperations(app).filter(({ path }) => !path.startsWith("/app/auth/v1/"));
    expect(operations.filter(({ path }) => path.startsWith("/app/support/v1/"))).toHaveLength(5);
    expect(operations).toHaveLength(202);
    expect(
      operations.filter(({ path }) => path.startsWith("/app/cms/v1/depositions")),
    ).toHaveLength(6);
    expect(
      operations.filter(({ path }) => path.startsWith("/app/network/v1/reversals")),
    ).toHaveLength(3);
    const ids = new Set<string>();
    for (const { path, method, operation } of operations) {
      expect(operation.operationId, `${method} ${path}`).toMatch(/^app[A-Z]/);
      expect(operation.security).toEqual([{ appBearer: [] }]);
      ids.add(operation.operationId!);
    }
    expect(ids.size).toBe(operations.length);
    const stream = "/transactions/events";
    // The parameterized transaction details route can match this URL, but there is no SSE route.
    expect(app.hasRoute({ method: "GET", url: "/app/transactions/v1" + stream })).toBe(false);
    expect(app.hasRoute({ method: "GET", url: "/portal/transactions/v1" + stream })).toBe(true);
    const upload = await app.inject({
      method: "POST",
      url: "/app/profile/v1/me/profile/iibf",
      headers,
    });
    expect(upload.statusCode).toBe(415);
    expect(app.hasRoute({ method: "POST", url: "/app/devices/v1/bookings" })).toBe(true);
    const dispatch = "/app/devices/v1/dispatches";
    expect(app.hasRoute({ method: "POST", url: dispatch })).toBe(true);
    expect((await app.inject({ url: dispatch })).statusCode).toBe(401);
    const denied = await app.inject({ url: dispatch, headers });
    expect([denied.statusCode, denied.json().code]).toEqual([403, "DEVICE_DISPATCH_FORBIDDEN"]);
    expect(app.hasRoute({ method: "GET", url: "/app/downloads/v1" })).toBe(true);
    expect(app.hasRoute({ method: "POST", url: "/app/downloads/v1/:id/file" })).toBe(true);
    expect(app.hasRoute({ method: "GET", url: "/app/transactions/v1/refunds" })).toBe(true);
    expect(app.hasRoute({ method: "GET", url: "/app/transactions/v1/refunds/:id" })).toBe(true);
    expect(app.hasRoute({ method: "GET", url: "/app/kyc/v1" })).toBe(true);
    expect(app.hasRoute({ method: "POST", url: "/app/kyc/v1/otp" })).toBe(true);
    expect(
      operations.some(({ method, path }) => method === "get" && path === "/app/kyc/v1/record"),
    ).toBe(true);
    // Partner KYC is for distributors and stays on the web portal.
    expect(
      operations.filter(({ path }) => path.startsWith("/app/kyc/") && path.includes("partner")),
    ).toEqual([]);
    expect(app.hasRoute({ method: "GET", url: "/app/pg/v1/billers" })).toBe(true);
    expect(app.hasRoute({ method: "POST", url: "/app/pg/v1/bills/fetch" })).toBe(true);
  });

  it("shares commission and read-only device routes with the portal and enforces entitlements", async () => {
    const { app, headers, cookie, disableEntitlement } = await fixture();
    const bookingId = "booking-1";
    for (const [portalPath, appPath] of [
      ["/portal/commission/v1/commission/plan", "/app/commission/v1/commission/plan"],
      [
        "/portal/commission/v1/commission/earnings?from=2026-01-01&to=2026-01-01",
        "/app/commission/v1/commission/earnings?from=2026-01-01&to=2026-01-01",
      ],
      ["/portal/devices/v1/catalogue", "/app/devices/v1/catalogue"],
      ["/portal/devices/v1/bookings", "/app/devices/v1/bookings"],
      ["/portal/devices/v1/subscriptions", "/app/devices/v1/subscriptions"],
      [`/portal/devices/v1/bookings/${bookingId}`, `/app/devices/v1/bookings/${bookingId}`],
    ]) {
      const portal = await app.inject({ url: portalPath, headers: { cookie } });
      const mobile = await app.inject({ url: appPath, headers });
      expect(portal.statusCode, portalPath).toBe(200);
      expect(mobile.statusCode, appPath).toBe(200);
      expect(mobile.json(), appPath).toEqual(portal.json());
    }

    const hi = await app.inject({
      url: `/app/devices/v1/bookings/${bookingId}`,
      headers: { ...headers, "accept-language": "hi" },
    });
    const en = await app.inject({
      url: `/app/devices/v1/bookings/${bookingId}`,
      headers: { ...headers, "accept-language": "en" },
    });
    expect(hi.statusCode).toBe(200);
    expect(en.statusCode).toBe(200);
    expect(hi.json().message).toBeTruthy();
    expect(hi.json().message).not.toBe(en.json().message);

    disableEntitlement();
    const blockedDevice = await app.inject({ url: "/app/devices/v1/bookings", headers });
    expect(blockedDevice.statusCode).toBe(403);
    expect(blockedDevice.json().code).toBe("SERVICE_NOT_ENABLED");

    const emptyPlan = await app.inject({ url: "/app/commission/v1/commission/plan", headers });
    expect(emptyPlan.statusCode).toBe(200);
    expect(emptyPlan.json()).toEqual({ items: [] });
  });
});
