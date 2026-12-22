import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { InjectOptions } from "fastify";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { sdkInvalidationChannel } from "@rd/server-kit/sdk-config-invalidation";
import { buildApp } from "../src/app.js";
import type { Role } from "../src/platform/audit.js";
import { createDatabase } from "../src/platform/db.js";
import { ApplicationError } from "../src/platform/errors.js";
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

const list = vi.fn(async () => []);
const get = vi.fn();
const compare = vi.fn();
const create = vi.fn();
const update = vi.fn();
const publish = vi.fn();
const rollback = vi.fn();
const publishPack = vi.fn();
const retirePack = vi.fn();
const updateLocale = vi.fn();
const notify = vi.fn(async () => 1);

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));
vi.mock("../src/modules/sdk-config/repository.js", () => ({
  createSdkConfigRepository: () => ({ list, get, compare, create, update, publish, rollback }),
}));
vi.mock("../src/modules/i18n/repository.js", () => ({
  createI18nRepository: () => ({
    listLocales: async () => [],
    getLocale: vi.fn(),
    createLocale: vi.fn(),
    updateLocale,
    completeness: vi.fn(),
    sideBySideExport: vi.fn(),
    listPacks: async () => [],
    getPack: vi.fn(),
    createPack: vi.fn(),
    updatePack: vi.fn(),
    validatePack: vi.fn(),
    comparePacks: vi.fn(),
    publishPack,
    retirePack,
  }),
}));

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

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
const baseUrl = "/admin/sdk-config/v1/configs";

function inject(method: InjectOptions["method"], path: string, payload?: object, session = true) {
  return app.inject({
    method,
    url: path,
    payload,
    headers: {
      origin: config.ADMIN_WEB_ORIGIN,
      "x-requested-with": "admin",
      ...(session && { cookie: `${sessionCookie}=${"x".repeat(43)}` }),
    },
  });
}

it.each(["admin", "manager", "kyc_manager"] as const)(
  "allows %s to list SDK configs",
  async (role) => {
    staff.role = role;
    expect((await inject("GET", baseUrl)).statusCode).toBe(200);
  },
);

it.each(["officer", "support", "kyc_officer"] as const)(
  "denies %s access to SDK configs",
  async (role) => {
    staff.role = role;
    expect((await inject("GET", baseUrl)).statusCode).toBe(403);
  },
);

it.each(["manager", "kyc_manager"] as const)(
  "denies write access for %s before validation",
  async (role) => {
    staff.role = role;
    expect((await inject("PATCH", `${baseUrl}/bad`, {}, false)).statusCode).toBe(401);
    expect((await inject("PATCH", `${baseUrl}/bad`, {})).statusCode).toBe(403);
    expect((await inject("POST", `${baseUrl}/${id}/publish`, {})).statusCode).toBe(403);
    expect((await inject("POST", `${baseUrl}/${id}/rollback`, {})).statusCode).toBe(403);
    expect(update).not.toHaveBeenCalled();
  },
);

it("reports schema errors with fieldErrors and issues on PATCH", async () => {
  staff.role = "admin";
  const bad = structuredClone(sampleBrand);
  bad.logoUrl = "http://insecure.example/logo.png";
  const res = await inject("PATCH", `${baseUrl}/${id}`, { body: bad });
  expect(res.statusCode).toBe(422);
  expect(res.headers["content-type"]).toContain("application/problem+json");
  expect(res.json()).toMatchObject({
    code: "VALIDATION_ERROR",
    fieldErrors: expect.objectContaining({ logoUrl: expect.any(String) }),
    issues: expect.arrayContaining([expect.objectContaining({ path: ["logoUrl"] })]),
  });
  expect(update).not.toHaveBeenCalled();
});

it("blocks publish with 422 CONTRAST_CHECK_FAILED and does not notify Redis", async () => {
  staff.role = "admin";
  notify.mockClear();
  const err = new ApplicationError(
    422,
    "CONTRAST_CHECK_FAILED",
    "Brand palette fails WCAG AA contrast checks.",
    undefined,
    { reason: "ADMIN_SDK_CONFIG_BRAND_CONTRAST_FAILED" },
  );
  (err as ApplicationError & { contrastIssues?: unknown[] }).contrastIssues = [
    {
      mode: "light",
      backgroundRole: "primary",
      foregroundRole: "onPrimary",
      ratio: 1,
      required: 4.5,
      severity: "error",
    },
  ];
  publish.mockRejectedValueOnce(err);

  const res = await inject("POST", `${baseUrl}/${id}/publish`, {
    expectedCurrentVersion: null,
    expectedChecksum: "a".repeat(64),
  });
  expect(res.statusCode).toBe(422);
  expect(res.json()).toMatchObject({
    code: "CONTRAST_CHECK_FAILED",
    contrastIssues: [
      expect.objectContaining({ backgroundRole: "primary", foregroundRole: "onPrimary" }),
    ],
  });
  expect(notify).not.toHaveBeenCalled();
});

it("publishes shared Redis invalidation on config publish and rollback, even if Redis fails", async () => {
  staff.role = "admin";
  notify.mockClear();
  const checksum = "b".repeat(64);
  const summary = {
    id,
    kind: "brand",
    key: "rudrapay-default",
    version: 2,
    status: "published",
    checksum,
    createdBy: staff.id,
    publishedBy: staff.id,
    createdAt: "2026-12-22T00:00:00Z",
    updatedAt: "2026-12-22T00:00:00Z",
    publishedAt: "2026-12-22T00:00:00Z",
  };
  publish.mockResolvedValueOnce(summary);
  notify.mockRejectedValueOnce(new Error("redis offline"));

  const pubRes = await inject("POST", `${baseUrl}/${id}/publish`, {
    expectedCurrentVersion: 1,
    expectedChecksum: checksum,
  });
  expect(pubRes.statusCode).toBe(200);
  expect(notify).toHaveBeenCalledWith(
    sdkInvalidationChannel(config.DEPLOY_ENV),
    JSON.stringify({ kind: "brand", key: "rudrapay-default", version: 2 }),
  );

  notify.mockClear();
  rollback.mockResolvedValueOnce({ ...summary, version: 3 });
  const rbRes = await inject("POST", `${baseUrl}/${id}/rollback`, {
    expectedCurrentVersion: 2,
  });
  expect(rbRes.statusCode).toBe(201);
  expect(notify).toHaveBeenCalledWith(
    sdkInvalidationChannel(config.DEPLOY_ENV),
    JSON.stringify({ kind: "brand", key: "rudrapay-default", version: 3 }),
  );
});

it("publishes shared Redis invalidation on i18n pack publish, retire, and locale update", async () => {
  staff.role = "admin";
  notify.mockClear();
  const packSummary = {
    id,
    namespace: "sdk.chrome",
    locale: "hi",
    version: 2,
    status: "published",
    checksum: "c".repeat(64),
    createdAt: "2026-12-22T00:00:00Z",
    createdBy: staff.id,
    updatedAt: "2026-12-22T00:00:00Z",
    publishedAt: "2026-12-22T00:00:00Z",
    publishedBy: staff.id,
  };
  publishPack.mockResolvedValueOnce(packSummary);
  retirePack.mockResolvedValueOnce({ ...packSummary, status: "retired" });
  updateLocale.mockResolvedValueOnce({
    tag: "hi",
    englishName: "Hindi",
    nativeName: "हिन्दी",
    script: "Deva",
    direction: "ltr",
    fallbackChain: ["en"],
    minCompleteness: 80,
    status: "enabled",
    createdAt: "2026-12-22T00:00:00Z",
    updatedAt: "2026-12-22T00:00:00Z",
  });

  expect((await inject("POST", `/admin/i18n/v1/packs/${id}/publish`, {})).statusCode).toBe(200);
  expect(notify).toHaveBeenCalledWith(
    sdkInvalidationChannel(config.DEPLOY_ENV),
    JSON.stringify({ kind: "i18n-pack", locale: "hi", namespace: "sdk.chrome", version: 2 }),
  );

  notify.mockClear();
  expect((await inject("POST", `/admin/i18n/v1/packs/${id}/retire`, {})).statusCode).toBe(200);
  expect(notify).toHaveBeenCalledWith(
    sdkInvalidationChannel(config.DEPLOY_ENV),
    JSON.stringify({ kind: "i18n-pack", locale: "hi", namespace: "sdk.chrome", version: 2 }),
  );

  notify.mockClear();
  expect(
    (await inject("PATCH", "/admin/i18n/v1/locales/hi", { status: "enabled" })).statusCode,
  ).toBe(200);
  expect(notify).toHaveBeenCalledWith(
    sdkInvalidationChannel(config.DEPLOY_ENV),
    JSON.stringify({ kind: "i18n-locale", locale: "hi" }),
  );
});
