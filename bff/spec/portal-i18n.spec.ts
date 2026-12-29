import { readFileSync } from "node:fs";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { sha256Hex } from "../src/modules/sdk/auth.js";
import type { SdkConfigStore } from "../src/modules/sdk/config-store.js";
import type { SdkI18nStore, SdkLocaleDescriptor } from "../src/modules/sdk/i18n/store.js";
import { ApplicationError } from "../src/platform/errors.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

const brandSample = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

describe("Portal i18n public routes (/portal/i18n/v1/*)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
    vi.restoreAllMocks();
  });

  async function setup(options?: { brandLocales?: string[] }) {
    const config = testConfig();
    const { redis } = memoryRedis(config);
    const brand: BrandConfig = {
      ...brandSample,
      locales: { default: "en", enabled: options?.brandLocales ?? ["en", "hi"] },
    };

    const sdkConfigStore: SdkConfigStore = {
      getPublishedBrand: vi.fn(async () => ({
        kind: "brand" as const,
        key: "rudrapay-default",
        version: 1,
        status: "published" as const,
        config: brand,
        checksum: sha256Hex(JSON.stringify(brand)),
        publishedAt: new Date().toISOString(),
      })),
      listPublishedJourneys: vi.fn(async () => []),
      getPublishedJourney: vi.fn(async () => {
        throw new ApplicationError(404, "SDK_JOURNEY_NOT_FOUND", "Not found", {
          reason: "TEST_PORTAL_JOURNEY_NOT_FOUND",
        });
      }),
      invalidate: vi.fn(async () => undefined),
    };

    const enabledLocales: SdkLocaleDescriptor[] = [
      {
        tag: "en",
        englishName: "English",
        nativeName: "English",
        script: "Latn",
        direction: "ltr",
        fallbackChain: [],
        status: "enabled",
      },
      {
        tag: "hi",
        englishName: "Hindi",
        nativeName: "हिन्दी",
        script: "Deva",
        direction: "ltr",
        fallbackChain: ["en"],
        status: "enabled",
      },
    ];

    let portalHiVersion = 1;
    let portalHiMessages: Record<string, string> = { "ui.retry": "फिर कोशिश करें" };

    const sdkI18nStore: SdkI18nStore = {
      getEnabledLocales: vi.fn(async (brandTags) => {
        const allowed = new Set(brandTags);
        const filtered = enabledLocales.filter((l) => allowed.has(l.tag));
        return { locales: filtered, etag: sha256Hex(JSON.stringify(filtered)) };
      }),
      getPublishedPack: vi.fn(async (locale, namespaces) => {
        if (locale !== "en" && locale !== "hi") {
          throw new ApplicationError(404, "NOT_FOUND", "Locale is not available", {
            reason: "SDK_I18N_LOCALE_UNAVAILABLE",
          });
        }
        const ns = namespaces?.[0] ?? "portal";
        if (ns !== "portal") {
          throw new ApplicationError(404, "NOT_FOUND", "Published language pack not found", {
            reason: "SDK_I18N_PUBLISHED_PACK_MISSING",
          });
        }
        const messages = locale === "hi" ? portalHiMessages : { "ui.retry": "Retry" };
        const version = locale === "hi" ? portalHiVersion : 1;
        return {
          namespace: "portal",
          locale,
          version,
          messages,
          checksum: sha256Hex(JSON.stringify({ locale, version, messages })),
        };
      }),
      invalidateLocales: vi.fn(async () => undefined),
      invalidatePack: vi.fn(async () => undefined),
    };

    const app = await buildApp(config, {
      database: { db: undefined as never, ping: async () => undefined },
      redis,
      sdkConfigStore,
      sdkI18nStore,
    });
    cleanups.push(() => app.close());

    return {
      app,
      sdkI18nStore,
      bumpHiPack: (messages: Record<string, string>) => {
        portalHiVersion += 1;
        portalHiMessages = messages;
      },
    };
  }

  it("lists enabled locales without auth or X-Geo and supports ETag/304", async () => {
    const { app } = await setup();

    const first = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/locales",
    });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-cache");
    expect(first.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(first.json()).toEqual([
      {
        tag: "en",
        englishName: "English",
        nativeName: "English",
        script: "Latn",
        direction: "ltr",
        fallbackChain: [],
        status: "enabled",
      },
      {
        tag: "hi",
        englishName: "Hindi",
        nativeName: "हिन्दी",
        script: "Deva",
        direction: "ltr",
        fallbackChain: ["en"],
        status: "enabled",
      },
    ]);

    const notModified = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/locales",
      headers: { "if-none-match": first.headers.etag as string },
    });
    expect(notModified.statusCode).toBe(304);
  });

  it("serves the portal pack with ETag/304 and changes ETag after a pack edit", async () => {
    const { app, bumpHiPack } = await setup();

    const first = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=portal",
    });
    expect(first.statusCode).toBe(200);
    expect(first.headers["cache-control"]).toBe("no-cache");
    expect(first.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(first.json()).toEqual({
      namespace: "portal",
      locale: "hi",
      version: 1,
      messages: { "ui.retry": "फिर कोशिश करें" },
    });

    const cached = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=portal",
      headers: { "if-none-match": first.headers.etag as string },
    });
    expect(cached.statusCode).toBe(304);

    bumpHiPack({ "ui.retry": "दोबारा कोशिश करें" });

    const edited = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=portal",
      headers: { "if-none-match": first.headers.etag as string },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.headers.etag).not.toBe(first.headers.etag);
    expect(edited.json()).toMatchObject({
      namespace: "portal",
      locale: "hi",
      version: 2,
      messages: { "ui.retry": "दोबारा कोशिश करें" },
    });
  });

  it("blocks non-portal namespaces and returns 404 with reason code", async () => {
    const { app, sdkI18nStore } = await setup();

    for (const ns of [
      "sdk.chrome",
      "sdk.journeys",
      "sdk.messages",
      "admin",
      "portal,sdk.chrome",
      "",
    ]) {
      const res = await app.inject({
        method: "GET",
        url: `/portal/i18n/v1/packs/hi?ns=${encodeURIComponent(ns)}`,
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({
        code: "NOT_FOUND",
        reason: "PORTAL_I18N_NAMESPACE_NOT_FOUND",
      });
    }
    expect(sdkI18nStore.getPublishedPack).not.toHaveBeenCalled();
  });

  it("returns 404 with reason code for unknown or disabled locales", async () => {
    const { app } = await setup();

    const res = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/zz?ns=portal",
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      code: "NOT_FOUND",
      reason: "SDK_I18N_LOCALE_UNAVAILABLE",
    });
  });
});
