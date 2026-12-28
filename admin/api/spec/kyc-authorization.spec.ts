import { randomUUID } from "node:crypto";
import type { InjectOptions } from "fastify";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { Role } from "../src/platform/audit.js";
import { createDatabase } from "../src/platform/db.js";
import type { backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

type Grants = typeof backofficeUsers.$inferSelect.grants;
const config = testConfig();
const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;
const staff = {
  id: randomUUID(),
  email: "fictional-user@backoffice.example",
  name: "Fictional User",
  role: "kyc_officer" as Role,
  grants: [] as Grants,
  mustChange: false,
  disabledAt: null,
  generation: 1,
};

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));

beforeAll(async () => {
  Object.assign(redis, {
    eval: async () =>
      JSON.stringify({ userId: staff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
  });
  app = await buildApp(config, { database, redis });
});

afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

const guards: [InjectOptions["method"], string, Role, Grants?][] = [
  ["GET", "/kyc/queue", "kyc_manager"],
  ["GET", "/kyc/queue/counts", "kyc_manager"],
  ["GET", "/kyc/open", "kyc_officer"],
  ["GET", "/kyc/dashboard", "kyc_officer"],
  ["GET", "/kyc/officers", "kyc_officer"],
  ["GET", "/kyc/reasons", "support", ["kyc_crm_agent"]],
  ["POST", "/kyc/reasons", "kyc_manager"],
  ["PUT", "/kyc/reasons/OTHER", "kyc_manager"],
  ["POST", "/kyc/reasons/OTHER/retire", "kyc_manager"],
  ["POST", "/kyc/reasons/OTHER/restore", "kyc_manager"],
  ["GET", "/kyc/reviews/bad", "support", ["kyc_crm_agent"]],
  ["GET", "/kyc/reviews/bad/documents/bad", "support", ["kyc_crm_agent"]],
  ["PUT", "/kyc/reviews/bad/documents/bad/type", "kyc_manager"],
  ["POST", "/kyc/reviews/bad/decision", "kyc_manager"],
  ["POST", "/kyc/reviews/bad/reassign", "kyc_officer"],
  ["POST", "/kyc/reports", "support", ["kyc_crm_agent"]],
  ["POST", "/kyc/reports/export", "kyc_officer"],
  ["POST", "/kyc/crm/agents", "kyc_manager"],
  ["POST", "/kyc/profile/lookup", "kyc_manager"],
  ["GET", "/kyc/profile/reviews/bad/documents/bad", "support", ["kyc_crm_agent"]],
  ["PATCH", "/kyc/profile", "kyc_manager"],
  ["POST", "/kyc/profile/quick-upload", "kyc_manager"],
];

it.each(guards)(
  "%s %s checks authentication and permissions before request validation",
  async (method, route, role, grants = []) => {
    Object.assign(staff, { role, grants });
    const invoke = (cookie?: string) =>
      app.inject({
        method,
        url: `/kyc/cases/v1${route.replace(/^\/kyc/, "")}`,
        headers: {
          origin: config.KYC_WEB_ORIGIN!,
          "x-requested-with": "admin",
          ...(cookie && { cookie }),
        },
        ...(method !== "GET" && { payload: {} }),
      });
    expect((await invoke()).statusCode).toBe(401);
    const denied = await invoke(`${sessionCookie}=${"x".repeat(43)}`);
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe("FORBIDDEN");
  },
);

it("requires a temporary-password change before entering an authorized KYC route", async () => {
  Object.assign(staff, { role: "kyc_manager", grants: [], mustChange: true });
  const response = await app.inject({
    url: "/kyc/cases/v1/officers",
    headers: { origin: config.KYC_WEB_ORIGIN, cookie: `${sessionCookie}=${"x".repeat(43)}` },
  });
  expect(response.statusCode).toBe(403);
  expect(response.json().code).toBe("PASSWORD_CHANGE_REQUIRED");
});

it("validates correction payloads for a profile editor without a KYC role", async () => {
  Object.assign(staff, { role: "support", grants: ["kyc_profile_edit"], mustChange: false });
  const response = await app.inject({
    method: "PATCH",
    url: "/kyc/cases/v1/profile",
    payload: {},
    headers: {
      origin: config.KYC_WEB_ORIGIN!,
      "x-requested-with": "admin",
      cookie: `${sessionCookie}=${"x".repeat(43)}`,
    },
  });
  expect(response.statusCode).toBe(422);
});
