import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { Role } from "../src/platform/audit.js";
import { createDatabase } from "../src/platform/db.js";
import type { backofficeUsers } from "../src/platform/db-schema.js";
import { createLogger } from "../src/platform/logger.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

type Grants = typeof backofficeUsers.$inferSelect.grants;
const lines: string[] = [];
const config = { ...testConfig(), LOG_LEVEL: "info" } as const;
const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;

let currentStaff = {
  id: randomUUID(),
  email: "fictional-staff@backoffice.example",
  name: "Fictional Staff",
  role: "manager" as Role,
  grants: [] as Grants,
  mustChange: false,
  disabledAt: null,
  generation: 1,
};

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => currentStaff }),
}));

beforeAll(async () => {
  Object.assign(redis, {
    eval: async () =>
      JSON.stringify({ userId: currentStaff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
  });
  app = await buildApp(config, {
    database,
    redis,
    logDestination: { write: (line) => lines.push(line) },
  });
});

afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

it("redacts sensitive structured fields and omits request payloads, headers and URLs", () => {
  const captured: string[] = [];
  const logger = createLogger(
    { ...testConfig(), LOG_LEVEL: "info" },
    { write: (line) => captured.push(line) },
  );
  logger.info(
    {
      pan: "ABCDE1234F",
      agentPan: "BCDEF2345G",
      mobile: "9876543210",
      agentMobile: "9876543211",
      aadhaar: "234567890124",
      otp: "654321",
      token: "secret-token-value",
      authorization: "Bearer fake-token",
      cookie: "__Host-asid=fake-session",
      req: {
        id: "req-1",
        method: "POST",
        url: "/admin/agents/v1/123?pan=ABCDE1234F",
        body: { otp: "654321" },
        headers: { authorization: "Bearer private", cookie: "private" },
      },
      res: { statusCode: 200, headers: { "set-cookie": "private-session" } },
    },
    "safe event",
  );
  const output = captured.join("");
  for (const secret of [
    "ABCDE1234F",
    "BCDEF2345G",
    "9876543210",
    "9876543211",
    "234567890124",
    "654321",
    "secret-token-value",
    "fake-token",
    "fake-session",
    "/admin/agents/v1/123",
    "private",
  ]) {
    expect(output).not.toContain(secret);
  }
  expect(JSON.parse(captured[0]!)).toMatchObject({
    pan: "[REDACTED]",
    agentPan: "[REDACTED]",
    mobile: "[REDACTED]",
    agentMobile: "[REDACTED]",
    aadhaar: "[REDACTED]",
    otp: "[REDACTED]",
    token: "[REDACTED]",
    req: { id: "req-1", method: "POST" },
    res: { statusCode: 200 },
  });
});

it("logs route templates, status, ms, actor kind and requestId without leaking PII or query strings", async () => {
  lines.length = 0;
  const sensitivePan = "ABCDE1234F";
  const sensitiveMobile = "9876543210";
  const sensitiveAadhaar = "234567890124";
  const sensitiveOtp = "654321";
  const staffCookie = `${sessionCookie}=${"b".repeat(43)}`;

  const staffReqId = "admin-staff-req-1";
  const staffRes = await app.inject({
    method: "DELETE",
    url: `/admin/banners/v1/bad-banner-id?pan=${sensitivePan}&mobile=${sensitiveMobile}`,
    headers: {
      "x-request-id": staffReqId,
      "x-client": "kyc-web@2026.11.26-1",
      origin: config.ADMIN_WEB_ORIGIN,
      "x-requested-with": "admin",
      cookie: staffCookie,
      authorization: "Bearer secret-admin-token",
    },
  });
  expect(staffRes.statusCode).toBe(422);
  expect(staffRes.headers["x-request-id"]).toBe(staffReqId);

  const anonReqId = randomUUID();
  const anonRes = await app.inject({
    method: "POST",
    url: `/admin/unknown/${sensitivePan}?aadhaar=${sensitiveAadhaar}&otp=${sensitiveOtp}`,
    headers: {
      "x-request-id": anonReqId,
      "x-client": "Invalid_Client@1.0",
      origin: config.ADMIN_WEB_ORIGIN,
      "x-requested-with": "admin",
      cookie: "__Host-asid=invalid-cookie-secret",
    },
    payload: {
      pan: sensitivePan,
      mobile: sensitiveMobile,
      aadhaar: sensitiveAadhaar,
      otp: sensitiveOtp,
      token: "body-token-secret",
    },
  });
  expect(anonRes.statusCode).toBe(404);
  expect(anonRes.headers["x-request-id"]).toBe(anonReqId);

  const completed = lines
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((r) => r.msg === "request completed");
  expect(completed).toHaveLength(2);
  expect(completed[0]).toMatchObject({
    method: "DELETE",
    route: "/admin/banners/v1/:id",
    status: 422,
    ms: expect.any(Number),
    actorKind: "staff",
    actorId: currentStaff.id,
    client: "kyc-web@2026.11.26-1",
    requestId: staffReqId,
  });
  expect(completed[1]).toMatchObject({
    method: "POST",
    route: "unmatched",
    status: 404,
    ms: expect.any(Number),
    actorKind: "anonymous",
    requestId: anonReqId,
  });
  expect(completed[1]).not.toHaveProperty("actorId");
  expect(completed[1]).not.toHaveProperty("client");

  const allText = lines.join("\n");
  for (const secret of [
    sensitivePan,
    sensitiveMobile,
    sensitiveAadhaar,
    sensitiveOtp,
    "secret-admin-token",
    "invalid-cookie-secret",
    "body-token-secret",
    "b".repeat(43),
    "bad-banner-id",
    "?pan=",
    "?aadhaar=",
    "Invalid_Client@1.0",
  ]) {
    expect(allText).not.toContain(secret);
  }
});

it("records valid X-Client in audit_log.meta.client for audited admin-api routes", async () => {
  const inserted: Array<Record<string, unknown>> = [];
  const bannerId = randomUUID();
  const previousRole = currentStaff.role;
  currentStaff = { ...currentStaff, role: "manager" };
  const auditRedis = createRedis(config);
  Object.assign(auditRedis, {
    eval: async () =>
      JSON.stringify({ userId: currentStaff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
  });
  const now = new Date("2026-01-01T00:00:00Z");
  const tx = {
    insert: () => ({
      values: (row: Record<string, unknown>) => {
        if ("action" in row) {
          inserted.push(row);
          return Promise.resolve([]);
        }
        return {
          returning: async () => [
            {
              id: bannerId,
              title: row.title,
              body: row.body,
              startsAt: row.startsAt,
              endsAt: null,
              active: true,
              linkRoute: null,
              sortOrder: 0,
              updatedBy: currentStaff.id,
              updatedAt: now,
            },
          ],
        };
      },
    }),
  };
  const auditDb = {
    ping: async () => {},
    db: {
      transaction: async <T>(fn: (dbTx: typeof tx) => Promise<T>) => fn(tx),
    },
  } as unknown as ReturnType<typeof createDatabase>;
  const auditApp = await buildApp(config, {
    database: auditDb,
    redis: auditRedis,
    logDestination: { write: () => {} },
  });
  try {
    const payload = {
      title: "Notice",
      body: "Maintenance window",
      startsAt: "2026-01-01T00:00:00Z",
    };
    const res = await auditApp.inject({
      method: "POST",
      url: "/admin/banners/v1",
      headers: {
        origin: config.ADMIN_WEB_ORIGIN,
        "x-requested-with": "admin",
        "x-client": "admin-web@2026.11.26-2",
        cookie: `${sessionCookie}=${"c".repeat(43)}`,
      },
      payload,
    });
    expect(res.statusCode).toBe(201);

    const invalidRes = await auditApp.inject({
      method: "POST",
      url: "/admin/banners/v1",
      headers: {
        origin: config.ADMIN_WEB_ORIGIN,
        "x-requested-with": "admin",
        "x-client": "Bad_Client@1",
        cookie: `${sessionCookie}=${"c".repeat(43)}`,
      },
      payload,
    });
    expect(invalidRes.statusCode).toBe(201);

    expect(inserted).toHaveLength(2);
    expect(inserted[0]).toMatchObject({
      action: "admin.banner.create",
      meta: { actor: "backoffice", role: "manager", client: "admin-web@2026.11.26-2" },
    });
    expect((inserted[1] as { meta?: Record<string, unknown> }).meta).not.toHaveProperty("client");
  } finally {
    currentStaff = { ...currentStaff, role: previousRole };
    await auditApp.close();
    auditRedis.disconnect();
  }
});
