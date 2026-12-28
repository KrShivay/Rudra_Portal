import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createCoreReviews } from "../src/modules/kyc/core.js";
import type { Role } from "../src/platform/audit.js";
import { createCoreTransport } from "../src/platform/core.js";
import { createDatabase } from "../src/platform/db.js";
import type { backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

type Grants = typeof backofficeUsers.$inferSelect.grants;

const config = {
  ...testConfig(),
  CORE_BASE_URL: "http://core.invalid",
};
const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;

const staff = {
  id: randomUUID(),
  email: "kyc-admin@backoffice.example",
  name: "KYC Admin",
  role: "kyc_manager" as Role,
  grants: [] as Grants,
  mustChange: false,
  disabledAt: null,
  generation: 1,
};

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));

vi.mock("../src/modules/kyc/repository.js", () => ({
  createKycRepository: () => ({
    current: async () => [{ officer: { id: staff.id, name: staff.name } }],
    write: async (
      _ctx: unknown,
      _id: unknown,
      _action: unknown,
      fn: (tx: unknown, review: { officerId: string }) => unknown,
    ) => fn({}, { officerId: staff.id }),
    persist: async () => undefined,
  }),
}));

let nextCoreResponse: () => Response = () =>
  new Response(JSON.stringify({}), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const transport = createCoreTransport(config, async () => nextCoreResponse());

beforeAll(async () => {
  Object.assign(redis, {
    eval: async () =>
      JSON.stringify({ userId: staff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
  });
  app = await buildApp(config, {
    database,
    redis,
    coreReviews: createCoreReviews(transport),
  });
});

afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

const headers = {
  cookie: `${sessionCookie}=${"x".repeat(43)}`,
  origin: config.KYC_WEB_ORIGIN!,
  "x-requested-with": "admin",
};

describe("ONB-2 G admin/api follow-ups", () => {
  it("refuses retiring OTHER with 422 KYC_REASON_PROTECTED", async () => {
    staff.role = "admin";
    const res = await app.inject({
      method: "POST",
      url: "/kyc/cases/v1/reasons/OTHER/retire",
      headers: { ...headers, origin: config.ADMIN_WEB_ORIGIN },
      payload: {
        clientRef: randomUUID(),
        expectedVersion: 1,
        reason: "Attempt to retire OTHER",
      },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: "KYC_REASON_PROTECTED" });
  });

  it("maps Core 422 KYC_REASON_RETIRED and KYC_REASON_UNKNOWN through admin API", async () => {
    staff.role = "kyc_officer";
    const reviewId = "kr_review_test_1";
    const decideBody = {
      clientRef: randomUUID(),
      expectedVersion: 1,
      outcome: "rejected",
      reasonCode: "RETIRED_CODE",
      remark: "Testing retired reason",
      documents: [
        {
          documentId: "doc_12345678",
          outcome: "rejected",
          reasonCode: "RETIRED_CODE",
        },
      ],
    };

    nextCoreResponse = () =>
      new Response(JSON.stringify({ code: "KYC_REASON_RETIRED", detail: "Reason retired" }), {
        status: 422,
        headers: { "content-type": "application/json" },
      });
    const retiredRes = await app.inject({
      method: "POST",
      url: `/kyc/cases/v1/reviews/${reviewId}/decision`,
      headers,
      payload: decideBody,
    });
    expect(retiredRes.statusCode).toBe(422);
    expect(retiredRes.json()).toMatchObject({ code: "KYC_REASON_RETIRED" });

    nextCoreResponse = () =>
      new Response(JSON.stringify({ code: "KYC_REASON_UNKNOWN", detail: "Reason unknown" }), {
        status: 422,
        headers: { "content-type": "application/json" },
      });
    const unknownRes = await app.inject({
      method: "POST",
      url: `/kyc/cases/v1/reviews/${reviewId}/decision`,
      headers,
      payload: decideBody,
    });
    expect(unknownRes.statusCode).toBe(422);
    expect(unknownRes.json().code).toBe("KYC_REASON_UNKNOWN");
  });

  it("refuses a rejection that names no rejected document and no field", async () => {
    staff.role = "kyc_officer";
    const res = await app.inject({
      method: "POST",
      url: "/kyc/cases/v1/reviews/kr_review_test_2/decision",
      headers,
      payload: {
        clientRef: randomUUID(),
        expectedVersion: 1,
        outcome: "rejected",
        reasonCode: "OTHER",
        remark: "No document or field specified",
        documents: [{ documentId: "doc_12345678", outcome: "approved" }],
      },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe("VALIDATION_ERROR");
  });
});
