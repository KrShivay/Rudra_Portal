import { randomUUID } from "node:crypto";
import type { InjectOptions } from "fastify";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { defaultOnboardingConfig } from "@rd/server-kit/onboarding-config-server";
import { buildApp } from "../src/app.js";
import { diffConfig } from "../src/modules/onboarding-config/diff.js";
import type { Role } from "../src/platform/audit.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

const config = testConfig();
const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;
const staff = {
  id: randomUUID(),
  email: "fictional-admin@backoffice.example",
  name: "Fictional Admin",
  role: "admin" as Role,
  grants: [],
  mustChange: false,
  disabledAt: null,
  generation: 1,
};
const update = vi.fn();
const convert = vi.fn();
const list = vi.fn(async () => []);
const publish = vi.fn();
const notify = vi.fn();

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));
vi.mock("../src/modules/onboarding-config/repository.js", () => ({
  createOnboardingConfigRepository: () => ({ list, update, convert, publish }),
}));

beforeAll(async () => {
  Object.assign(redis, {
    eval: async () =>
      JSON.stringify({ userId: staff.id, generation: 1, expiresAt: Date.now() + 60_000 }),
    publish: notify,
  });
  app = await buildApp(config, { database, redis });
});

afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

const id = randomUUID();
const url = "/admin/onboarding-config/v1";
function inject(method: InjectOptions["method"], path: string, payload?: object, session = true) {
  return app.inject({
    method,
    url: url + path,
    payload,
    headers: {
      origin: config.ADMIN_WEB_ORIGIN,
      "x-requested-with": "admin",
      ...(session && { cookie: `${sessionCookie}=${"x".repeat(43)}` }),
    },
  });
}

it.each(["admin", "manager", "kyc_manager"] as const)(
  "allows %s to list versions",
  async (role) => {
    staff.role = role;
    expect((await inject("GET", "")).statusCode).toBe(200);
  },
);

it.each(["officer", "support", "kyc_officer"] as const)(
  "denies %s access to versions",
  async (role) => {
    staff.role = role;
    expect((await inject("GET", "")).statusCode).toBe(403);
  },
);

it.each(["manager", "kyc_manager"] as const)(
  "checks write access before validation for %s",
  async (role) => {
    staff.role = role;
    expect((await inject("PATCH", "/bad", {}, false)).statusCode).toBe(401);
    expect((await inject("PATCH", "/bad", {})).statusCode).toBe(403);
    expect((await inject("POST", `/${id}/publish`, {})).statusCode).toBe(403);
    expect(update).not.toHaveBeenCalled();
  },
);

it("reports shared schema issues with paths", async () => {
  staff.role = "admin";
  const body = structuredClone(defaultOnboardingConfig);
  body.fields["personal.name"].required = false;
  const response = await inject("PATCH", `/${id}`, { body });
  expect(response.statusCode).toBe(422);
  expect(response.headers["content-type"]).toContain("application/problem+json");
  expect(response.json()).toMatchObject({
    code: "VALIDATION_ERROR",
    issues: [
      {
        path: ["fields", "personal.name", "required"],
        code: "custom",
        message: expect.stringContaining("Core-required"),
      },
    ],
  });
  expect(update).not.toHaveBeenCalled();

  const badDocs = structuredClone(defaultOnboardingConfig) as unknown as {
    documents: { requiredByAgentType: { agent: string[] } };
  };
  badDocs.documents.requiredByAgentType.agent = ["pan_card", "unknown_doc"];
  const docResponse = await inject("PATCH", `/${id}`, { body: badDocs });
  expect(docResponse.statusCode).toBe(422);
  expect(docResponse.json()).toMatchObject({
    code: "VALIDATION_ERROR",
    issues: [
      expect.objectContaining({
        path: ["documents", "requiredByAgentType", "agent", 1],
      }),
    ],
  });
});

it("notifies the BFF after persistence resolves, even if Redis delivery fails", async () => {
  staff.role = "admin";
  const checksum = "a".repeat(64);
  publish.mockImplementationOnce(async () => {
    expect(notify).not.toHaveBeenCalled();
    return {
      id,
      version: 2,
      checksum,
      status: "published",
      createdBy: staff.id,
      publishedBy: staff.id,
      createdAt: "2026-12-04T00:00:00Z",
      publishedAt: "2026-12-04T00:00:00Z",
    };
  });
  notify.mockRejectedValueOnce(new Error("offline"));
  const response = await inject("POST", `/${id}/publish`, {
    expectedCurrentVersion: 1,
    expectedChecksum: checksum,
  });
  expect(response.statusCode).toBe(200);
  expect(notify).toHaveBeenCalledExactlyOnceWith(
    `bff:${config.DEPLOY_ENV}:onboarding:config-updated`,
    "2",
  );
});

it("reports added, removed and changed JSON paths without comparing object key order", () => {
  expect(
    diffConfig(
      { "a/b": { "~": false }, removed: [], equal: { b: 2, a: 1 } },
      {
        equal: { a: 1, b: 2 },
        "a/b": { "~": true },
        added: ["a"],
      },
    ),
  ).toEqual([
    { path: "/a~1b/~0", before: false, after: true },
    { path: "/added/0", before: undefined, after: "a" },
    { path: "/removed", before: [], after: undefined },
  ]);
});

it("guards convert endpoint by permission and returns diff or 422 on invalid config", async () => {
  staff.role = "manager";
  expect((await inject("POST", `/${id}/convert`, {})).statusCode).toBe(403);
  expect(convert).not.toHaveBeenCalled();

  staff.role = "admin";
  convert.mockResolvedValueOnce({
    id,
    version: 2,
    checksum: "b".repeat(64),
    status: "draft",
    createdBy: staff.id,
    publishedBy: null,
    createdAt: "2026-12-23T00:00:00Z",
    publishedAt: null,
    body: defaultOnboardingConfig,
    changes: [{ path: "/schemaVersion", before: undefined, after: 2 }],
  });
  const okRes = await inject("POST", `/${id}/convert`, { expectedChecksum: "a".repeat(64) });
  expect(okRes.statusCode).toBe(200);
  expect(okRes.json().changes).toEqual([{ path: "/schemaVersion", before: undefined, after: 2 }]);

  convert.mockRejectedValueOnce(new Error("Field personal.name pattern is not portable"));
  const badRes = await inject("POST", `/${id}/convert`, {});
  expect(badRes.statusCode).toBe(422);
  expect(badRes.json()).toMatchObject({
    code: "VALIDATION_ERROR",
    reason: "ONBOARDING_CONFIG_SCHEMA_INVALID",
  });
});
