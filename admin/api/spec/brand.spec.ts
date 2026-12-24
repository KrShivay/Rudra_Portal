import { readFileSync } from "node:fs";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

const customBrand = parseSdkConfig({
  ...sampleBrand,
  palette: "petrol-teal",
  overrides: { dark: { primaryHover: "#5EEAD4" } },
  typography: {
    ...sampleBrand.typography,
    font: {
      custom: {
        family: "Admin Sans",
        files: [
          {
            weight: 600,
            style: "normal",
            url: "https://cdn.example.test/admin-600.woff2",
            sha256: "b".repeat(64),
          },
        ],
      },
    },
  },
}) as BrandConfig;

describe("GET /admin/config/v1/brand", () => {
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

  afterAll(async () => {
    await app?.close();
    redis.disconnect();
    await database.close();
  });

  it("serves cached published brand with ETag/304 and allows KYC_WEB_ORIGIN", async () => {
    cache.set(
      "sdk:config:pub:brand:rudrapay-default",
      JSON.stringify({
        kind: "brand",
        key: "rudrapay-default",
        version: 2,
        status: "published",
        config: customBrand,
        checksum: "admin-brand-v2",
        publishedAt: "2026-12-22T00:00:00.000Z",
      }),
    );

    const res = await app.inject({
      method: "GET",
      url: "/admin/config/v1/brand",
      headers: { origin: "https://kyc.example.test" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers.etag).toBe('"admin-brand-v2"');
    expect(res.headers["cache-control"]).toBe("no-cache");
    expect(res.headers["access-control-allow-origin"]).toBe("https://kyc.example.test");
    expect(res.json()).toEqual({
      palette: "petrol-teal",
      overrides: { dark: { "primary-hover": "#5EEAD4" } },
      chrome: { surfaces: "neutral", navigation: "neutral" },
      typography: {
        font: {
          family: "Admin Sans",
          files: [
            {
              weight: 600,
              style: "normal",
              url: "https://cdn.example.test/admin-600.woff2",
              sha256: "b".repeat(64),
            },
          ],
        },
      },
    });

    const notModified = await app.inject({
      method: "GET",
      url: "/admin/config/v1/brand",
      headers: {
        origin: config.ADMIN_WEB_ORIGIN,
        "if-none-match": '"admin-brand-v2"',
      },
    });
    expect(notModified.statusCode).toBe(304);
    expect(notModified.headers.etag).toBe('"admin-brand-v2"');
  });
});
