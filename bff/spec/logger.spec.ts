import { createHash, randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { appendAudit } from "../src/platform/audit.js";
import { createLogger, startupDiagnostic } from "../src/platform/logger.js";
import { loadConfig } from "../src/platform/config.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { memoryRedis } from "./auth-fixture.js";
import { fakeEnv, testConfig } from "./helpers.js";

it("reports config keys without inputs in startup diagnostics", () => {
  let failure: unknown;
  try {
    loadConfig({ ...fakeEnv, DATABASE_URL: "https://private.invalid", SESSION_PEPPER: "secret" });
  } catch (error) {
    failure = error;
  }
  expect(startupDiagnostic(failure)).toBe("Invalid configuration: DATABASE_URL, SESSION_PEPPER");
});

it("reports only name and code for other startup failures", () => {
  const failure = Object.assign(new Error("postgres://user:secret@db/private"), {
    name: "PostgresError",
    code: "ECONNREFUSED",
    cause: new Error("more credentials"),
  });
  expect(JSON.parse(startupDiagnostic(failure))).toEqual({
    name: "PostgresError",
    code: "ECONNREFUSED",
  });
  expect(startupDiagnostic(new Error("Invalid configuration: fake-secret"))).not.toContain(
    "fake-secret",
  );
  expect(startupDiagnostic("private failure")).toBe('{"name":"UnknownError"}');
});

it("redacts sensitive structured fields and omits request payloads, headers and URLs", () => {
  const lines: string[] = [];
  const logger = createLogger(
    { ...testConfig(), LOG_LEVEL: "info" },
    {
      write: (line) => {
        lines.push(line);
      },
    },
  );
  logger.info(
    {
      mobile: "9999999999",
      accountNumber: "123456789012",
      authorization: "Bearer fake-token",
      cookie: "sid=fake",
      agent: { mobileNumber: "8888888888", account: "9876543210" },
      settlementReceipt: { accountNumber: "998877665544" },
      headers: { "x-geo": "fixture-raw-geo", "x-agent-geo": "fixture-core-geo" },
      location: { geo: { latitude: 37.12345, longitude: 70.12345 } },
      req: {
        id: "req-1",
        method: "POST",
        url: "/portal/transactions/v1/transactions/events?mobile=7777777777&geo=fixture-query-geo",
        body: { pin: "1234" },
        headers: { authorization: "Bearer private", cookie: "private" },
      },
      res: { statusCode: 200, headers: { "set-cookie": "private-session" } },
    },
    "safe event",
  );
  const output = lines.join("");
  for (const secret of [
    "9999999999",
    "123456789012",
    "fake-token",
    "sid=fake",
    "8888888888",
    "9876543210",
    "998877665544",
    "7777777777",
    "private",
    "fixture-raw-geo",
    "fixture-core-geo",
    "fixture-query-geo",
    "37.12345",
    "70.12345",
  ]) {
    expect(output).not.toContain(secret);
  }
  expect(output).not.toMatch(/\b1234\b/);
  expect(JSON.parse(lines[0]!)).toMatchObject({
    mobile: "[REDACTED]",
    accountNumber: "[REDACTED]",
    settlementReceipt: { accountNumber: "[REDACTED]" },
    req: { id: "req-1", method: "POST" },
    res: { statusCode: 200 },
  });
});

it("redacts postgres query and parameters on serialized errors", () => {
  const lines: string[] = [];
  const logger = createLogger(
    { ...testConfig(), LOG_LEVEL: "info" },
    { write: (line) => lines.push(line) },
  );
  const error = Object.assign(new Error("database failure"), {
    code: "23505",
    query: "select 'private-query-value'",
    parameters: ["private-parameter"],
    detail: "private-detail",
    args: ["private-arg"],
    where: "private-where",
    internal_query: "private-internal-query",
  });

  logger.error({ err: error }, "Request failed");

  expect(lines[0]).not.toContain("private-query-value");
  expect(lines[0]).not.toContain("private-parameter");
  expect(lines[0]).not.toContain("private-detail");
  expect(lines[0]).not.toContain("private-arg");
  expect(lines[0]).not.toContain("private-where");
  expect(lines[0]).not.toContain("private-internal-query");
  expect(JSON.parse(lines[0]!)).toMatchObject({
    err: {
      code: "23505",
      query: "[REDACTED]",
      parameters: "[REDACTED]",
      detail: "[REDACTED]",
      args: "[REDACTED]",
      where: "[REDACTED]",
      internal_query: "[REDACTED]",
    },
  });
});

it("redacts redis commands and fields on serialized causes", () => {
  const lines: string[] = [];
  const logger = createLogger(
    { ...testConfig(), LOG_LEVEL: "info" },
    { write: (line) => lines.push(line) },
  );
  const error = Object.assign(new Error("redis failure"), {
    command: { name: "get", args: ["private-session"] },
    cause: {
      args: ["private-cause-arg"],
      command: { args: ["private-cause-session"] },
      query: "private-cause-query",
      parameters: ["private-cause-parameter"],
      detail: "private-cause-detail",
    },
  });

  logger.error({ err: error }, "Request failed");
  expect(lines[0]).not.toContain("private-");
  expect(JSON.parse(lines[0]!)).toMatchObject({
    err: {
      command: "[REDACTED]",
      cause: {
        args: "[REDACTED]",
        command: "[REDACTED]",
        query: "[REDACTED]",
        parameters: "[REDACTED]",
        detail: "[REDACTED]",
      },
    },
  });

  const cause = Object.assign(new Error("upstream failure"), { parameters: ["private-value"] });
  logger.error({ err: new Error("fetch failure", { cause }) }, "Request failed");
  expect(lines[1]).not.toContain("private-value");
  expect(JSON.parse(lines[1]!).err.message).toBe("fetch failure: upstream failure");
});

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

it("logs matched route templates, actor kinds, status, ms and requestId without leaking PII or query strings", async () => {
  const lines: string[] = [];
  const config = { ...testConfig(), LOG_LEVEL: "info" } as const;
  const { redis } = memoryRedis(config);
  const agentId = randomUUID();
  const applicationId = randomUUID();
  const attemptId = randomUUID();
  const applicantToken = `oa_${"a".repeat(43)}`;
  const tokenHash = createHash("sha256").update(applicantToken).digest("hex");
  await redis.set(
    `onboarding:token:${tokenHash}`,
    JSON.stringify({
      applicationId,
      mobileKey: "mobile-hash",
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    }),
    "EX",
    3600,
  );
  const sessions = createSessionStore(redis, config);
  const { id: sessionId } = await sessions.create(agentId, "active", undefined, {
    generation: 0,
    mfaAt: Date.now(),
  });
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    logDestination: { write: (line) => lines.push(line) },
    authAudit: async () => {},
    authRepository: {
      authenticate: vi.fn(),
      completeLogin: vi.fn(),
      profile: async () => ({
        id: agentId,
        agentCode: "10000001",
        mobile: "9999999999",
        name: "Fictional Agent",
        role: "agent",
        status: "active",
        entitlements: [],
        required: [],
        moneyBlockedUntil: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        tpinChangedAt: null,
        generation: 0,
      }),
    },
    core: {
      getOnboardingWallet: async () => ({
        attemptId,
        redirectUrl: "https://onboarding.example/wallet",
        status: "pending",
        failureCode: null,
        identity: null,
      }),
      close: async () => {},
    } as never,
  });
  cleanup.push(async () => {
    await app.close();
    redis.disconnect();
  });

  const sensitivePan = "ABCDE1234F";
  const sensitiveMobile = "9876543210";
  const sensitiveAadhaar = "234567890124";
  const sensitiveOtp = "654321";
  const sensitiveCookie = `${sessionCookie}=${sessionId}`;
  const sensitiveBearer = `Bearer ${applicantToken}`;

  const reqAnon = "anon-req-1234";
  const anon = await app.inject({
    method: "POST",
    url: `/portal/unknown/${sensitivePan}?pan=${sensitivePan}&mobile=${sensitiveMobile}&aadhaar=${sensitiveAadhaar}&otp=${sensitiveOtp}`,
    headers: {
      "x-request-id": reqAnon,
      "x-client": "Invalid_Client@1.0.0",
      origin: config.PORTAL_ORIGIN,
      "x-requested-with": "portal",
      authorization: "Bearer secret-token-value",
      cookie: `${sessionCookie}=secret-cookie-value`,
    },
    payload: {
      pan: sensitivePan,
      mobile: sensitiveMobile,
      aadhaar: sensitiveAadhaar,
      otp: sensitiveOtp,
      token: "secret-body-token",
    },
  });
  expect(anon.statusCode).toBe(404);
  expect(anon.headers["x-request-id"]).toBe(reqAnon);

  const reqAgent = randomUUID();
  const agentRes = await app.inject({
    method: "GET",
    url: `/portal/auth/v1/me?mobile=${sensitiveMobile}`,
    headers: {
      "x-request-id": reqAgent,
      "x-client": "portal-web/dmt@2026.11.26-1",
      cookie: sensitiveCookie,
    },
  });
  expect(agentRes.statusCode).toBe(200);
  expect(agentRes.headers["x-request-id"]).toBe(reqAgent);

  const reqApplicant = "app-req-123456";
  const applicantRes = await app.inject({
    method: "GET",
    url: `/sdk/onboarding/v1/application/wallet/${attemptId}?otp=${sensitiveOtp}`,
    headers: {
      "x-request-id": reqApplicant,
      "x-client": "onboarding-sdk-android@1.4.0",
      authorization: sensitiveBearer,
    },
  });
  expect(applicantRes.statusCode).toBe(200);
  expect(applicantRes.headers["x-request-id"]).toBe(reqApplicant);

  const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  const completed = records.filter((r) => r.msg === "request completed");
  expect(completed).toHaveLength(3);
  expect(completed[0]).toMatchObject({
    method: "POST",
    route: "unmatched",
    status: 404,
    ms: expect.any(Number),
    actorKind: "anonymous",
    requestId: reqAnon,
  });
  expect(completed[0]).not.toHaveProperty("actorId");
  expect(completed[0]).not.toHaveProperty("client");
  expect(completed[1]).toMatchObject({
    method: "GET",
    route: "/portal/auth/v1/me",
    status: 200,
    ms: expect.any(Number),
    actorKind: "agent",
    actorId: agentId,
    client: "portal-web/dmt@2026.11.26-1",
    requestId: reqAgent,
  });
  expect(completed[2]).toMatchObject({
    method: "GET",
    route: "/sdk/onboarding/v1/application/wallet/:attemptId",
    status: 200,
    ms: expect.any(Number),
    actorKind: "applicant",
    actorId: applicationId,
    client: "onboarding-sdk-android@1.4.0",
    requestId: reqApplicant,
  });

  const allText = lines.join("\n");
  for (const secret of [
    sensitivePan,
    sensitiveMobile,
    sensitiveAadhaar,
    sensitiveOtp,
    applicantToken,
    sessionId,
    "secret-token-value",
    "secret-cookie-value",
    "secret-body-token",
    "?pan=",
    "?mobile=",
    "?otp=",
    attemptId,
    "Invalid_Client@1.0.0",
  ]) {
    expect(allText).not.toContain(secret);
  }
});

it("records valid X-Client in audit_log.meta.client for audited BFF routes", async () => {
  const inserted: Array<Record<string, unknown>> = [];
  const config = { ...testConfig(), LOG_LEVEL: "silent" } as const;
  const { redis } = memoryRedis(config);
  const fakeDatabase = {
    ping: async () => {},
    db: {
      insert: () => ({
        values: async (row: Record<string, unknown>) => {
          inserted.push(row);
          return [];
        },
      }),
    },
  };
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    authAudit: (event) =>
      appendAudit(fakeDatabase as never, event, vi.fn() as never, { warn: vi.fn() }),
  });
  cleanup.push(async () => {
    await app.close();
    redis.disconnect();
  });

  const withClient = await app.inject({
    url: "/portal/auth/v1/captcha",
    headers: { "x-client": "portal-web/auth@2026.11.26-1" },
  });
  expect(withClient.statusCode).toBe(200);

  const withInvalid = await app.inject({
    url: "/portal/auth/v1/captcha",
    headers: { "x-client": "Bad_Client@1" },
  });
  expect(withInvalid.statusCode).toBe(200);

  expect(inserted).toHaveLength(2);
  expect(inserted[0]).toMatchObject({
    action: "auth.captcha.issued",
    meta: { client: "portal-web/auth@2026.11.26-1" },
  });
  expect((inserted[1] as { meta?: Record<string, unknown> }).meta?.client).toBeUndefined();
});

it("accepts valid X-Request-ID values and replaces invalid or oversized ones", async () => {
  const lines: string[] = [];
  const config = { ...testConfig(), LOG_LEVEL: "info" } as const;
  const { redis } = memoryRedis(config);
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    logDestination: { write: (line) => lines.push(line) },
  });
  cleanup.push(async () => {
    await app.close();
    redis.disconnect();
  });

  const valid = await app.inject({
    url: "/healthz",
    headers: { "x-request-id": "android-sdk-id-42" },
  });
  expect(valid.headers["x-request-id"]).toBe("android-sdk-id-42");

  for (const invalid of ["short", "bad/value", "a".repeat(65)]) {
    const replaced = await app.inject({
      url: "/healthz",
      headers: { "x-request-id": invalid },
    });
    expect(replaced.headers["x-request-id"]).not.toBe(invalid);
    expect(replaced.headers["x-request-id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  }

  const completed = lines
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((r) => r.msg === "request completed");
  expect(completed[0]?.requestId).toBe("android-sdk-id-42");
  expect(completed[1]?.requestId).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
});

it("logs agentId, deviceId on /app/* requests and idempotencyKey only on idempotent routes", async () => {
  const lines: string[] = [];
  const config = { ...testConfig(), LOG_LEVEL: "info" } as const;
  const { redis } = memoryRedis(config);
  const agentId = randomUUID();
  const deviceId = randomUUID();
  const appToken = `app_${"b".repeat(43)}`;
  const appTokenHash = createHash("sha256").update(appToken).digest("hex");
  await redis.set(
    `app:access:${appTokenHash}`,
    JSON.stringify({
      agentId,
      deviceId,
      familyId: randomUUID(),
      generation: 0,
    }),
    "EX",
    600,
  );
  const sessions = createSessionStore(redis, config);
  const { id: sessionId } = await sessions.create(agentId, "active", undefined, {
    generation: 0,
    mfaAt: Date.now(),
  });
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    logDestination: { write: (line) => lines.push(line) },
    authAudit: async () => {},
    authRepository: {
      authenticate: vi.fn(),
      completeLogin: vi.fn(),
      profile: async () => ({
        id: agentId,
        agentCode: "10000001",
        mobile: "9999999999",
        name: "Fictional Agent",
        role: "agent",
        status: "active",
        entitlements: [],
        required: [],
        moneyBlockedUntil: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        tpinChangedAt: null,
        generation: 0,
      }),
    },
    appAuthRepository: {
      liveSession: async () => ({ ok: true }),
    } as never,
    factorRepository: {
      identity: async () => ({ generation: 0 }),
    } as never,
  });
  cleanup.push(async () => {
    await app.close();
    redis.disconnect();
  });

  const idemKey = randomUUID();

  // 1. /app/* request (also hits 401/404 or valid route after appAuthGuard) -> logs agentId + deviceId; ignores Idempotency-Key if non-idempotent
  const appRes = await app.inject({
    method: "POST",
    url: "/app/transactions/v1/transactions",
    headers: {
      authorization: `Bearer ${appToken}`,
      "idempotency-key": idemKey,
    },
    payload: {
      modelId: "rd-1",
      quantity: 1,
      address: {
        recipient: "Fictional Agent",
        line1: "1 Example Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
      },
      total: 1000,
    },
  });
  expect(appRes.statusCode).toBeGreaterThanOrEqual(400);

  // 2. Agent web non-idempotent route -> logs agentId, does NOT log idempotencyKey even if header sent
  const webMe = await app.inject({
    method: "GET",
    url: "/portal/auth/v1/me",
    headers: {
      cookie: `${sessionCookie}=${sessionId}`,
      "idempotency-key": idemKey,
    },
  });
  expect(webMe.statusCode).toBe(200);

  // 3. Agent web idempotent route -> logs agentId and idempotencyKey
  const webIdem = await app.inject({
    method: "POST",
    url: "/portal/devices/v1/bookings",
    headers: {
      origin: config.PORTAL_ORIGIN,
      "x-requested-with": "portal",
      cookie: `${sessionCookie}=${sessionId}`,
      "idempotency-key": idemKey,
    },
    payload: {
      modelId: "rd-1",
      quantity: 1,
      address: {
        recipient: "Fictional Agent",
        line1: "1 Example Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
      },
      total: 1000,
    },
  });
  expect(webIdem.statusCode).toBeGreaterThanOrEqual(400);

  const completed = lines
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((r) => r.msg === "request completed");

  expect(completed[0]).toMatchObject({
    route: "/app/transactions/v1/transactions",
    actorKind: "agent",
    agentId,
    deviceId,
    idempotencyKey: idemKey,
  });
  expect(completed[1]).toMatchObject({
    route: "/portal/auth/v1/me",
    actorKind: "agent",
    agentId,
  });
  expect(completed[1]?.deviceId).toBeUndefined();
  expect(completed[1]?.idempotencyKey).toBeUndefined();
  expect(completed[2]).toMatchObject({
    route: "/portal/devices/v1/bookings",
    actorKind: "agent",
    agentId,
    idempotencyKey: idemKey,
  });
});
