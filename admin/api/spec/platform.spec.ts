import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createProofRepository } from "../src/modules/agents/proofs.js";
import { loadConfig } from "../src/platform/config.js";
import { createDatabase } from "../src/platform/db.js";
import { createTemporaryCredential, verifyPassword } from "@rd/server-kit/password";
import { createRedis } from "../src/platform/redis.js";
import { dobHmac, fakeEnv, panHmac, testConfig } from "./helpers.js";

const config = testConfig();
const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;
beforeAll(async () => {
  // The login rate-limit hook runs before body validation, even without a Redis connection.
  Object.assign(redis, {
    rateLimit(
      _key: string,
      _window: number,
      _max: number,
      _continueExceeding: boolean,
      _backoff: boolean,
      reply: (error: null, result: [number, number]) => void,
    ) {
      reply(null, [1, 900_000]);
    },
  });
  app = await buildApp(config, { database, redis });
});
afterAll(async () => {
  await app?.close();
  await database.close();
  redis.disconnect();
});

it("requires the exact origin and custom header on matched and unmatched writes", async () => {
  for (const [url, headers, code] of [
    ["/admin/auth/v1/login", {}, "CSRF_INVALID"],
    ["/admin/auth/v1/login", { origin: config.ADMIN_WEB_ORIGIN }, "CSRF_INVALID"],
    [
      "/admin/auth/v1/login",
      { origin: "https://portal.v2.localhost:8443", "x-requested-with": "admin" },
      "ORIGIN_FORBIDDEN",
    ],
    ["/admin/unknown", {}, "CSRF_INVALID"],
  ] as const) {
    const response = await app.inject({ method: "POST", url, headers });
    expect(response.statusCode).toBe(403);
    expect(response.headers["content-type"]).toMatch(/^application\/problem\+json/);
    expect(response.json()).toMatchObject({ code, status: 403 });
  }
});

it("allows credentialed CORS preflight only from the admin origin", async () => {
  const headers = {
    origin: config.ADMIN_WEB_ORIGIN,
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type, x-requested-with",
  };
  const allowed = await app.inject({ method: "OPTIONS", url: "/admin/auth/v1/login", headers });
  expect(allowed.statusCode).toBe(204);
  expect(allowed.headers["access-control-allow-origin"]).toBe(config.ADMIN_WEB_ORIGIN);
  expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
  const denied = await app.inject({
    method: "OPTIONS",
    url: "/admin/auth/v1/login",
    headers: { ...headers, origin: "https://other.example" },
  });
  expect(denied.statusCode).toBe(403);
  expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
});

it("rejects portal cookies, accepts valid request IDs, and replaces invalid ones", async () => {
  for (const invalid of ["bad", "bad/value", "a".repeat(65)]) {
    const response = await app.inject({
      url: "/admin/auth/v1/me",
      headers: { cookie: "__Host-sid=fake-portal-session", "x-request-id": invalid },
    });
    expect(response.statusCode).toBe(401);
    expect(response.headers["x-request-id"]).not.toBe(invalid);
    expect(response.headers["x-request-id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(response.json()).toMatchObject({
      code: "UNAUTHENTICATED",
      requestId: response.headers["x-request-id"],
    });
    expect(response.headers["set-cookie"]).toBeUndefined();
  }

  const valid = await app.inject({
    url: "/admin/auth/v1/me",
    headers: { cookie: "__Host-sid=fake-portal-session", "x-request-id": "caller-req-1" },
  });
  expect(valid.statusCode).toBe(401);
  expect(valid.headers["x-request-id"]).toBe("caller-req-1");
  expect(valid.json()).toMatchObject({ code: "UNAUTHENTICATED", requestId: "caller-req-1" });
});

it("requires the selected identity pepper and an exact origin", () => {
  expect(() => loadConfig({ ...fakeEnv, ADMIN_WEB_ORIGIN: config.ADMIN_WEB_ORIGIN + "/" })).toThrow(
    "ADMIN_WEB_ORIGIN",
  );
  const http = { ...fakeEnv, CORE_BASE_URL: "http://core.example.test" };
  expect(() => loadConfig({ ...http, DEPLOY_ENV: "production" })).toThrow(/CORE_BASE_URL/);
  expect(loadConfig({ ...http, DEPLOY_ENV: "test" }).CORE_BASE_URL).toBe(http.CORE_BASE_URL);
  expect(() => loadConfig({ ...fakeEnv, IDENTITY_PEPPER_CURRENT_VERSION: "2" })).toThrow(
    "IDENTITY_PEPPER_V2",
  );
  const v2 = loadConfig({
    ...fakeEnv,
    IDENTITY_PEPPER_CURRENT_VERSION: "2",
    IDENTITY_PEPPER_V1: "",
    IDENTITY_PEPPER_V2: "fake-local-identity-pepper-v2-long-enough",
  });
  expect(v2.IDENTITY_PEPPER_CURRENT_VERSION).toBe("2");
});

const productionCoreEnv = {
  ...fakeEnv,
  NODE_ENV: "production",
  DEPLOY_ENV: "production",
  CORE_BASE_URL: "https://core.invalid",
};

it("lists missing Core mTLS files when Core is enabled in production", () => {
  expect(() => loadConfig(productionCoreEnv)).toThrow(
    "Invalid configuration: CORE_TLS_CA_FILE, CORE_TLS_CERT_FILE, CORE_TLS_KEY_FILE (mTLS files required in production)",
  );
});

it("accepts HTTPS Core with all three TLS file paths in production", () => {
  const tlsFiles = {
    CORE_TLS_CA_FILE: "/path/to/core-ca.pem",
    CORE_TLS_CERT_FILE: "/path/to/admin-client.pem",
    CORE_TLS_KEY_FILE: "/path/to/admin-client-key.pem",
  };
  expect(loadConfig({ ...productionCoreEnv, ...tlsFiles })).toMatchObject({
    CORE_BASE_URL: productionCoreEnv.CORE_BASE_URL,
    ...tlsFiles,
  });
});

it("treats empty Core TLS paths as unset outside production", () => {
  expect(loadConfig({ ...productionCoreEnv, DEPLOY_ENV: "test" })).toMatchObject({
    CORE_BASE_URL: productionCoreEnv.CORE_BASE_URL,
    CORE_TLS_CA_FILE: undefined,
    CORE_TLS_CERT_FILE: undefined,
    CORE_TLS_KEY_FILE: undefined,
  });
});

it("rejects empty CORE_BASE_URL in production", () => {
  expect(() => loadConfig({ ...productionCoreEnv, CORE_BASE_URL: "" })).toThrow(
    "Invalid configuration: CORE_BASE_URL (HTTPS required in production)",
  );
});

it("defaults temporary credentials to 24 hours and validates the configured range", () => {
  expect(config.TEMP_CREDENTIAL_TTL_HOURS).toBe(24);
  for (const hours of [1, 168])
    expect(
      loadConfig({ ...fakeEnv, TEMP_CREDENTIAL_TTL_HOURS: String(hours) })
        .TEMP_CREDENTIAL_TTL_HOURS,
    ).toBe(hours);
  for (const hours of ["0", "169", "1.5", "invalid"])
    expect(() => loadConfig({ ...fakeEnv, TEMP_CREDENTIAL_TTL_HOURS: hours })).toThrow(
      "TEMP_CREDENTIAL_TTL_HOURS",
    );
});

it("issues a hashed temporary password with the configured lifetime", async () => {
  const { TEMP_CREDENTIAL_TTL_HOURS } = loadConfig({ ...fakeEnv, TEMP_CREDENTIAL_TTL_HOURS: "2" });
  const start = Date.now();
  const credential = await createTemporaryCredential(TEMP_CREDENTIAL_TTL_HOURS);
  const lifetime = 2 * 3_600_000;
  expect(credential.temporaryExpiresAt.getTime()).toBeGreaterThanOrEqual(start + lifetime);
  expect(credential.temporaryExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + lifetime);
  expect(await verifyPassword(credential.passwordHash, credential.temporaryPassword)).toBe(true);
});

it("matches the BFF identity-proof vectors", () => {
  const proofs = createProofRepository(database.db, config);
  expect(proofs.proofHmac("pan", " abcde1234f ", "1")).toBe(panHmac);
  expect(proofs.proofHmac("dob", "1990-01-01", "1")).toBe(dobHmac);
});

it("requires at least 32 characters for a configured bootstrap token", () => {
  expect(config.ADMIN_BOOTSTRAP_TOKEN).toBe("");
  expect(() => loadConfig({ ...fakeEnv, ADMIN_BOOTSTRAP_TOKEN: "too-short" })).toThrow(
    "ADMIN_BOOTSTRAP_TOKEN",
  );
});

it("returns the ordinary missing-route response for bootstrap when disabled", async () => {
  const response = await app.inject({ method: "POST", url: "/admin/auth/v1/bootstrap" });
  expect(response.statusCode).toBe(404);
  expect(response.json().code).toBe("NOT_FOUND");
});

it("checks bearer credentials before validating the bootstrap body", async () => {
  const token = "fictional-token-for-platform-tests";
  const enabled = await buildApp({ ...config, ADMIN_BOOTSTRAP_TOKEN: token }, { database, redis });
  try {
    const submit = (authorization?: string) =>
      enabled.inject({
        method: "POST",
        url: "/admin/auth/v1/bootstrap",
        headers: authorization ? { authorization } : {},
        payload: { password: "too-short" },
      });
    for (const header of [undefined, "Bearer wrong-token"]) {
      const denied = await submit(header);
      expect(denied.statusCode).toBe(401);
      expect(denied.json().code).toBe("INVALID_CREDENTIALS");
    }
    const invalid = await submit(`Bearer ${token}`);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json().code).toBe("VALIDATION_ERROR");
    expect(invalid.headers["set-cookie"]).toBeUndefined();
  } finally {
    await enabled.close();
  }
});

it("returns field identifiers and stable validation codes without reflecting values", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/admin/auth/v1/login",
    headers: {
      origin: config.ADMIN_WEB_ORIGIN,
      "x-requested-with": "admin",
      "accept-language": "hi-IN",
    },
    payload: { email: "fictional-invalid-email" },
  });
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({
    code: "VALIDATION_ERROR",
    invalidFields: ["email", "password"],
    fieldErrors: { email: "FIELD_EMAIL_FORMAT", password: "FIELD_REQUIRED" },
  });
  expect(response.payload).not.toContain("fictional-invalid-email");
});

it("exposes bounded request metrics and keeps the scrape endpoint out of OpenAPI", async () => {
  await app.inject("/admin/agents/v1/private-id?account=private-data");
  await app.inject({
    url: "/admin/agents/v1/private-id",
    headers: { "x-client": "admin-web@2026.11.26-1" },
  });
  const response = await app.inject("/metrics");
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toContain("text/plain; version=0.0.4");
  expect(response.body).toContain(
    'admin_http_requests_total{method="GET",route="/admin/agents/v1/:id",status_class="4xx",client="unknown"}',
  );
  expect(response.body).toContain(
    'admin_http_requests_total{method="GET",route="/admin/agents/v1/:id",status_class="4xx",client="admin-web"}',
  );
  expect(response.body).toMatch(/admin_http_request_duration_seconds_bucket.*le="\+Inf"/);
  expect(response.body).not.toMatch(/private-|route="\/metrics"|2026\.11\.26-1/);
  expect(app.swagger().paths).not.toHaveProperty("/metrics");
});

it("allows the exact KYC origin to access KYC and shared auth endpoints only", async () => {
  const origin = config.KYC_WEB_ORIGIN!;
  const preflight = await app.inject({
    method: "OPTIONS",
    url: "/kyc/cases/v1/reports",
    headers: { origin, "access-control-request-method": "POST" },
  });
  expect(preflight.statusCode).toBe(204);
  expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
  expect(preflight.headers["access-control-allow-credentials"]).toBe("true");

  const write = (headers: Record<string, string>) =>
    app.inject({ method: "POST", url: "/kyc/cases/v1/reports", headers, payload: {} });
  expect((await write({ origin })).json().code).toBe("CSRF_INVALID");
  expect((await write({ origin: origin + ".evil", "x-requested-with": "admin" })).json().code).toBe(
    "ORIGIN_FORBIDDEN",
  );
  expect((await write({ origin, "x-requested-with": "admin" })).json().code).toBe(
    "UNAUTHENTICATED",
  );
  expect((await app.inject({ url: "/admin/auth/v1/me", headers: { origin } })).statusCode).toBe(
    401,
  );
  expect((await app.inject({ url: "/admin/users/v1", headers: { origin } })).json().code).toBe(
    "ORIGIN_FORBIDDEN",
  );
  const agentsForbidden = await app.inject({ url: "/admin/agents/v1", headers: { origin } });
  expect(agentsForbidden.statusCode).toBe(403);
  expect(agentsForbidden.json().code).toBe("ORIGIN_FORBIDDEN");
  const bootstrapForbidden = await app.inject({
    method: "POST",
    url: "/admin/auth/v1/bootstrap",
    headers: { origin, "x-requested-with": "admin" },
    payload: {},
  });
  expect(bootstrapForbidden.statusCode).toBe(403);
  expect(bootstrapForbidden.json().code).toBe("ORIGIN_FORBIDDEN");
});

it("sets secure response headers globally and preserves route Cache-Control overrides", async () => {
  const fresh = await buildApp(config, { database, redis });
  fresh.get("/test-default-headers", async () => ({ ok: true }));
  fresh.get("/test-custom-cache", async (_request, reply) => {
    reply.header("Cache-Control", "private, max-age=30");
    return { ok: true };
  });
  try {
    const defaultRes = await fresh.inject("/test-default-headers");
    expect(defaultRes.statusCode).toBe(200);
    expect(defaultRes.headers["cache-control"]).toBe("no-store");
    expect(defaultRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(defaultRes.headers["referrer-policy"]).toBe("no-referrer");
    expect(defaultRes.headers["cross-origin-resource-policy"]).toBe("same-site");

    const customRes = await fresh.inject("/test-custom-cache");
    expect(customRes.statusCode).toBe(200);
    expect(customRes.headers["cache-control"]).toBe("private, max-age=30");
    expect(customRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(customRes.headers["referrer-policy"]).toBe("no-referrer");
    expect(customRes.headers["cross-origin-resource-policy"]).toBe("same-site");
  } finally {
    await fresh.close();
  }
});
