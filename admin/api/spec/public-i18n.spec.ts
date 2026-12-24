import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

describe("Public admin and KYC language-pack routes", () => {
  const config = { ...testConfig(), KYC_WEB_ORIGIN: "https://kyc.example.test" };
  const database = createDatabase(config);
  const redis = createRedis(config);
  const cache = new Map<string, string>();
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    Object.assign(redis, {
      get: async (key: string) => cache.get(key) ?? null,
      set: async (key: string, value: string) => {
        cache.set(key, value);
        return "OK";
      },
      del: async (key: string) => {
        cache.delete(key);
        return 1;
      },
      eval: async () => [1, 60_000],
      rateLimit(
        _key: string,
        _window: number,
        _max: number,
        _continueExceeding: boolean,
        _backoff: boolean,
        reply: (error: null, result: [number, number]) => void,
      ) {
        reply(null, [1, 60_000]);
      },
      ping: async () => "PONG",
    });
    app = await buildApp(config, { database, redis });
  });

  beforeEach(() => {
    cache.clear();
  });

  afterAll(async () => {
    await app?.close();
    redis.disconnect();
    await database.close();
  });

  it("serves admin locales and packs with ETag/304 and no auth", async () => {
    cache.set(
      "admin:i18n:pub:locales:enabled",
      JSON.stringify([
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
          tag: "mr",
          englishName: "Marathi",
          nativeName: "मराठी",
          script: "Deva",
          direction: "ltr",
          fallbackChain: ["hi", "en"],
          status: "enabled",
        },
      ]),
    );
    cache.set(
      "admin:i18n:pub:pack:admin:mr",
      JSON.stringify({
        namespace: "admin",
        locale: "mr",
        version: 1,
        messages: { "admin.messages.login": "साइन इन करा" },
        checksum: "admin-mr-v1",
      }),
    );

    const localesRes = await app.inject({
      method: "GET",
      url: "/admin/i18n/v1/public/locales",
    });
    expect(localesRes.statusCode).toBe(200);
    expect(localesRes.headers.etag).toBeTruthy();
    expect(localesRes.json()).toHaveLength(2);

    const locales304 = await app.inject({
      method: "GET",
      url: "/admin/i18n/v1/public/locales",
      headers: { "if-none-match": localesRes.headers.etag as string },
    });
    expect(locales304.statusCode).toBe(304);

    const packRes = await app.inject({
      method: "GET",
      url: "/admin/i18n/v1/public/packs/mr?ns=admin",
    });
    expect(packRes.statusCode).toBe(200);
    expect(packRes.headers.etag).toBe('"admin-mr-v1"');
    expect(packRes.json()).toEqual({
      namespace: "admin",
      locale: "mr",
      version: 1,
      messages: { "admin.messages.login": "साइन इन करा" },
    });

    const pack304 = await app.inject({
      method: "GET",
      url: "/admin/i18n/v1/public/packs/mr?ns=admin",
      headers: { "if-none-match": '"admin-mr-v1"' },
    });
    expect(pack304.statusCode).toBe(304);
  });

  it("rejects non-matching namespace on admin and kyc routes with 404", async () => {
    const adminWrongNs = await app.inject({
      method: "GET",
      url: "/admin/i18n/v1/public/packs/en?ns=kyc",
    });
    expect(adminWrongNs.statusCode).toBe(404);
    expect(adminWrongNs.json().code).toBe("NOT_FOUND");

    const kycWrongNs = await app.inject({
      method: "GET",
      url: "/kyc/i18n/v1/packs/en?ns=admin",
      headers: { origin: "https://kyc.example.test" },
    });
    expect(kycWrongNs.statusCode).toBe(404);
    expect(kycWrongNs.json().code).toBe("NOT_FOUND");
  });

  it("allows KYC_WEB_ORIGIN on /kyc/i18n/v1/* and denies it on /admin/i18n/v1/public/*", async () => {
    cache.set(
      "admin:i18n:pub:pack:kyc:hi",
      JSON.stringify({
        namespace: "kyc",
        locale: "hi",
        version: 1,
        messages: { "kyc.messages.signIn": "साइन इन करें" },
        checksum: "kyc-hi-v1",
      }),
    );

    const kycRes = await app.inject({
      method: "GET",
      url: "/kyc/i18n/v1/packs/hi?ns=kyc",
      headers: { origin: "https://kyc.example.test" },
    });
    expect(kycRes.statusCode).toBe(200);
    expect(kycRes.json().messages["kyc.messages.signIn"]).toBe("साइन इन करें");

    const deniedRes = await app.inject({
      method: "GET",
      url: "/admin/i18n/v1/public/locales",
      headers: { origin: "https://kyc.example.test" },
    });
    expect(deniedRes.statusCode).toBe(403);
    expect(deniedRes.json().code).toBe("ORIGIN_FORBIDDEN");
  });
});
