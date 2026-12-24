import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { hashPassword } from "@rd/server-kit/password";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { sha256Hex, type SdkClientRepository } from "../src/modules/sdk/auth.js";
import type { SdkConfigStore } from "../src/modules/sdk/config-store.js";
import { createSdkI18nStore, type SdkLocaleDescriptor } from "../src/modules/sdk/i18n/store.js";
import { buildAllSeedPacks } from "../src/modules/sdk/i18n/seed.js";
import type { SdkOptionSource } from "../src/modules/sdk/options.js";
import type { SdkRepository } from "../src/modules/sdk/repository.js";
import type { SdkClientRecord } from "../src/modules/sdk/types.js";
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

describe("SDK i18n routes (/sdk/i18n/v1/*)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()?.();
    }
    vi.restoreAllMocks();
  });

  async function setup(brandLocales: string[] = ["en", "hi"]) {
    const config = testConfig();
    const { redis } = memoryRedis(config);
    const secret = "test-secret-1234";
    const secretHash = await hashPassword(secret);
    const client: SdkClientRecord = {
      id: randomUUID(),
      tenant: "rudrapay-default",
      name: "Test Client",
      clientId: "test-client",
      secretHash,
      allowedJourneys: ["shop_visit"],
      allowedOrigins: [],
      status: "active",
    };

    const sdkClients: SdkClientRepository = {
      findByClientId: vi.fn(async (id) => (id === client.clientId ? client : null)),
      isActive: vi.fn(async (id) => id === client.id),
    };

    const brand: BrandConfig = {
      ...brandSample,
      locales: { default: "en", enabled: brandLocales },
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
          reason: "TEST_SDK_JOURNEY_NOT_FOUND",
        });
      }),
      invalidate: vi.fn(async () => undefined),
    };

    const allEnabledLocales: SdkLocaleDescriptor[] = [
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
      {
        tag: "mr",
        englishName: "Marathi",
        nativeName: "मराठी",
        script: "Deva",
        direction: "ltr",
        fallbackChain: ["hi", "en"],
        status: "enabled",
      },
    ];

    const packs = new Map<string, { version: number; messages: Record<string, string> }>([
      [
        "hi:sdk.chrome",
        { version: 2, messages: { "sdk.chrome.continue": "आगे बढ़ें", "sdk.chrome.back": "वापस" } },
      ],
      ["hi:sdk.messages", { version: 1, messages: { "sdk.validation.required": "आवश्यक" } }],
    ]);

    const app = await buildApp(config, {
      database: { ping: async () => {} } as never,
      redis,
      authAudit: async () => {},
      sdkClients,
      sdkConfigStore,
      sdkOptionSource: {
        getOptions: vi.fn(async () => {
          throw new ApplicationError(404, "SDK_OPTION_SOURCE_NOT_FOUND", "Not found", {
            reason: "TEST_SDK_OPTION_SOURCE_NOT_FOUND",
          });
        }),
      } satisfies SdkOptionSource,
      sdkRepository: {} as unknown as SdkRepository,
    });

    // Seed Redis cache directly so createSdkI18nStore reads from Redis without needing a live DB.
    await redis.set("sdk:i18n:locales:enabled", JSON.stringify(allEnabledLocales), "EX", 300);
    await redis.set(
      "sdk:i18n:packs:pub:hi",
      JSON.stringify([
        {
          namespace: "sdk.chrome",
          locale: "hi",
          version: packs.get("hi:sdk.chrome")!.version,
          body: packs.get("hi:sdk.chrome")!.messages,
          checksum: sha256Hex(JSON.stringify(packs.get("hi:sdk.chrome")!.messages)),
        },
        {
          namespace: "sdk.messages",
          locale: "hi",
          version: packs.get("hi:sdk.messages")!.version,
          body: packs.get("hi:sdk.messages")!.messages,
          checksum: sha256Hex(JSON.stringify(packs.get("hi:sdk.messages")!.messages)),
        },
      ]),
      "EX",
      300,
    );

    cleanups.push(async () => {
      await app.close();
      redis.disconnect();
    });

    const basic = Buffer.from(`${client.clientId}:${secret}`).toString("base64");
    const sessionRes = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: `Basic ${basic}` },
      payload: { subject: "user-1" },
    });
    expect(sessionRes.statusCode).toBe(201);
    const { token } = sessionRes.json() as { token: string };
    return { app, token, redis };
  }

  it("intersects enabled locales with the tenant brand locales.enabled and supports ETag 304", async () => {
    const { app, token } = await setup(["en", "hi"]);
    const res = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/locales",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    const body = res.json() as SdkLocaleDescriptor[];
    expect(body.map((l) => l.tag)).toEqual(["en", "hi"]);

    const res304 = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/locales",
      headers: {
        authorization: `Bearer ${token}`,
        "if-none-match": res.headers.etag as string,
      },
    });
    expect(res304.statusCode).toBe(304);
  });

  it("returns published pack for a namespace and merged packs when ns is omitted, with strong ETag + 304", async () => {
    const { app, token } = await setup(["en", "hi"]);

    const single = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/packs/hi?ns=sdk.chrome",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(single.statusCode).toBe(200);
    expect(single.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(single.json()).toEqual({
      namespace: "sdk.chrome",
      locale: "hi",
      version: 2,
      messages: {
        "sdk.chrome.continue": "आगे बढ़ें",
        "sdk.chrome.back": "वापस",
      },
    });

    const cached304 = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/packs/hi?ns=sdk.chrome",
      headers: {
        authorization: `Bearer ${token}`,
        "if-none-match": single.headers.etag as string,
      },
    });
    expect(cached304.statusCode).toBe(304);

    const merged = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/packs/hi",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(merged.statusCode).toBe(200);
    expect(merged.json()).toEqual({
      namespace: "*",
      locale: "hi",
      version: 2,
      messages: {
        "sdk.chrome.continue": "आगे बढ़ें",
        "sdk.chrome.back": "वापस",
        "sdk.validation.required": "आवश्यक",
      },
    });
  });

  it("rejects unauthenticated requests and returns 404 when requested namespace is missing", async () => {
    const { app, token } = await setup(["en", "hi"]);

    const unauth = await app.inject({ method: "GET", url: "/sdk/i18n/v1/locales" });
    expect(unauth.statusCode).toBe(401);

    const missing = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/packs/hi?ns=sdk.unknown",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(missing.statusCode).toBe(404);
  });

  it("invalidates Redis cache keys cleanly", async () => {
    const { redis } = memoryRedis(testConfig());
    const store = createSdkI18nStore({
      redis,
      logger: { debug: vi.fn(), error: vi.fn() } as never,
    });
    await redis.set("sdk:i18n:locales:enabled", "[]", "EX", 60);
    await redis.set("sdk:i18n:packs:pub:hi", "[]", "EX", 60);
    await store.invalidateLocales();
    await store.invalidatePack("hi");
    expect(await redis.get("sdk:i18n:locales:enabled")).toBeNull();
    expect(await redis.get("sdk:i18n:packs:pub:hi")).toBeNull();
  });

  it("builds EN/HI sdk.messages, sdk.chrome, and EN/HI sdk.journeys seed packs", () => {
    const packs = buildAllSeedPacks();
    expect(packs.map((p) => `${p.namespace}:${p.locale}`)).toEqual([
      "sdk.chrome:en",
      "sdk.chrome:hi",
      "sdk.messages:en",
      "sdk.messages:hi",
      "sdk.journeys:en",
      "sdk.journeys:hi",
      "portal:en",
      "portal:hi",
      "admin:en",
      "admin:hi",
      "kyc:en",
      "kyc:hi",
    ]);
    const msgEn = packs.find((p) => p.namespace === "sdk.messages" && p.locale === "en")!;
    const msgHi = packs.find((p) => p.namespace === "sdk.messages" && p.locale === "hi")!;
    expect(msgEn.body["sdk.messages.tokenRequired"]).toBeTruthy();
    expect(msgHi.body["sdk.messages.tokenRequired"]).toBeTruthy();
    const journeysEn = packs.find((p) => p.namespace === "sdk.journeys" && p.locale === "en")!;
    const journeysHi = packs.find((p) => p.namespace === "sdk.journeys" && p.locale === "hi")!;
    expect(Object.keys(journeysEn.body).length).toBeGreaterThan(100);
    expect(Object.keys(journeysHi.body).length).toBeGreaterThan(100);
  });
});
