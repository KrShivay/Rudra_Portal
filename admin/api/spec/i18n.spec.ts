import { randomUUID } from "node:crypto";
import type { InjectOptions } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import {
  diffPack,
  packChecksum,
  validatePackAgainstEnglish,
} from "../src/modules/i18n/validate.js";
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

const listLocales = vi.fn(async () => []);
const getLocale = vi.fn();
const createLocale = vi.fn();
const updateLocale = vi.fn();
const completeness = vi.fn();
const sideBySideExport = vi.fn();
const listPacks = vi.fn(async () => []);
const getPack = vi.fn();
const createPack = vi.fn();
const updatePack = vi.fn();
const validatePack = vi.fn();
const comparePacks = vi.fn();
const publishPack = vi.fn();
const retirePack = vi.fn();

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));
vi.mock("../src/modules/i18n/repository.js", () => ({
  createI18nRepository: () => ({
    listLocales,
    getLocale,
    createLocale,
    updateLocale,
    completeness,
    sideBySideExport,
    listPacks,
    getPack,
    createPack,
    updatePack,
    validatePack,
    comparePacks,
    publishPack,
    retirePack,
  }),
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

const baseUrl = "/admin/i18n/v1";
function inject(method: InjectOptions["method"], path: string, payload?: object, session = true) {
  return app.inject({
    method,
    url: baseUrl + path,
    payload,
    headers: {
      origin: config.ADMIN_WEB_ORIGIN,
      "x-requested-with": "admin",
      ...(session && { cookie: `${sessionCookie}=${"x".repeat(43)}` }),
    },
  });
}

describe("admin i18n routes (/admin/i18n/v1/*)", () => {
  it.each(["admin", "manager", "kyc_manager"] as const)(
    "allows %s to list locales and packs",
    async (role) => {
      staff.role = role;
      expect((await inject("GET", "/locales")).statusCode).toBe(200);
      expect((await inject("GET", "/packs")).statusCode).toBe(200);
    },
  );

  it.each(["officer", "support", "kyc_officer"] as const)(
    "denies %s access to i18n routes",
    async (role) => {
      staff.role = role;
      expect((await inject("GET", "/locales")).statusCode).toBe(403);
      expect((await inject("GET", "/packs")).statusCode).toBe(403);
    },
  );

  it("checks write access before body validation", async () => {
    staff.role = "manager";
    expect((await inject("POST", "/locales", {}, false)).statusCode).toBe(401);
    expect((await inject("POST", "/locales", {})).statusCode).toBe(403);
    expect((await inject("POST", `/${"packs"}/${randomUUID()}/publish`, {})).statusCode).toBe(403);
    expect(createLocale).not.toHaveBeenCalled();
    expect(publishPack).not.toHaveBeenCalled();
  });

  it("propagates completeness guard 422 when enabling a locale below minCompleteness", async () => {
    staff.role = "admin";
    updateLocale.mockRejectedValueOnce(
      new ApplicationError(
        422,
        "VALIDATION_ERROR",
        "Locale completeness (40%) is below minCompleteness (80%).",
        undefined,
        { reason: "STAFF_I18N_LOCALE_COMPLETENESS_BELOW_THRESHOLD" },
      ),
    );
    const res = await inject("PATCH", "/locales/mr", { status: "enabled" });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      detail: expect.stringContaining("minCompleteness"),
    });
  });

  it("computes pack diff against published version", async () => {
    staff.role = "admin";
    const toId = randomUUID();
    const afterBody = { "sdk.chrome.continue": "पुढे जा", "sdk.chrome.back": "मागे" };
    comparePacks.mockResolvedValueOnce({
      from: {
        version: 1,
        body: { "sdk.chrome.continue": "Continue", "sdk.chrome.old": "Old" },
      },
      to: {
        version: 2,
        checksum: packChecksum(afterBody),
        body: afterBody,
      },
    });
    const res = await inject("GET", `/packs/diff?toId=${toId}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      fromVersion: 1,
      toVersion: 2,
      toChecksum: packChecksum(afterBody),
      changes: [
        { key: "sdk.chrome.back", after: "मागे" },
        { key: "sdk.chrome.continue", before: "Continue", after: "पुढे जा" },
        { key: "sdk.chrome.old", before: "Old" },
      ],
    });
  });

  it("supports English-side-by-side export and preview validation", async () => {
    staff.role = "admin";
    sideBySideExport.mockResolvedValueOnce({
      locale: "hi",
      namespaces: [
        {
          namespace: "sdk.chrome",
          entries: [
            { key: "sdk.chrome.continue", en: "Continue", value: "आगे बढ़ें", missing: false },
            { key: "sdk.chrome.back", en: "Back", value: null, missing: true },
          ],
        },
      ],
    });

    const exp = await inject("GET", "/locales/hi/export");
    expect(exp.statusCode).toBe(200);
    expect(exp.json().namespaces[0].entries[1]).toEqual({
      key: "sdk.chrome.back",
      en: "Back",
      value: null,
      missing: true,
    });

    const preview = await inject("POST", "/packs/validate-preview", {
      locale: "hi",
      body: { "a.b": "कम से कम {wrong} अक्षर" },
      englishBody: { "a.b": "At least {min} chars" },
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().valid).toBe(false);
    expect(preview.json().issues[0].code).toBe("PLACEHOLDER_MISMATCH");
  });
});

describe("validatePackAgainstEnglish and diffPack", () => {
  it("validates ICU syntax, placeholders against English, and completeness", () => {
    const en = {
      "k.plain": "Hello",
      "k.arg": "Enter {min} chars",
      "k.plural": "{count, plural, one {# item} other {# items}}",
    };

    const ok = validatePackAgainstEnglish(
      {
        "k.plain": "नमस्ते",
        "k.arg": "{min} अक्षर दर्ज करें",
        "k.plural": "{count, plural, one {# आइटम} other {# आइटम}}",
      },
      en,
      "hi",
    );
    expect(ok).toEqual({
      valid: true,
      issues: [],
      completenessPercent: 100,
      missingKeys: [],
    });

    const bad = validatePackAgainstEnglish(
      {
        "k.plain": "नमस्ते",
        "k.arg": "{max} अक्षर दर्ज करें",
        "k.plural": "{count, plural, one {# आइटम}}",
      },
      en,
      "hi",
    );
    expect(bad.valid).toBe(false);
    expect(bad.issues.map((i) => i.code)).toEqual(["PLACEHOLDER_MISMATCH", "INVALID_ICU"]);
    expect(bad.completenessPercent).toBe(100);
  });

  it("reports missing keys and completeness percentage", () => {
    const en = { a: "One", b: "Two", c: "Three", d: "Four" };
    const result = validatePackAgainstEnglish({ a: "एक", c: "तीन" }, en, "hi");
    expect(result.valid).toBe(true);
    expect(result.completenessPercent).toBe(50);
    expect(result.missingKeys).toEqual(["b", "d"]);
  });

  it("diffs pack bodies deterministically", () => {
    expect(diffPack({ b: "2", a: "1" }, { a: "1", b: "22", c: "3" })).toEqual([
      { key: "b", before: "2", after: "22" },
      { key: "c", after: "3" },
    ]);
  });
});
