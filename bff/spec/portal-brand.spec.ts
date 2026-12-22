import { readFileSync } from "node:fs";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { afterAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { SdkConfigStore } from "../src/modules/sdk/config-store.js";
import { ApplicationError } from "../src/platform/errors.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

const customFontBrand = parseSdkConfig({
  ...sampleBrand,
  palette: "emerald-green",
  overrides: {
    light: { primaryHover: "#065F46", textMuted: "#52525B" },
  },
  chrome: { surfaces: "tinted", navigation: "brand" },
  typography: {
    ...sampleBrand.typography,
    font: {
      custom: {
        family: "Tenant Sans",
        files: [
          {
            weight: 400,
            style: "normal",
            url: "https://cdn.example.test/tenant-400.woff2",
            sha256: "a".repeat(64),
          },
        ],
      },
    },
  },
}) as BrandConfig;

describe("GET /portal/config/v1/brand", () => {
  const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
  });

  it("serves published brand mapped for web with app constants, ETag/304, and no X-Geo required", async () => {
    const getPublishedBrand = vi.fn(async () => ({
      kind: "brand" as const,
      key: "rudrapay-default",
      version: 1,
      status: "published" as const,
      config: customFontBrand,
      checksum: "brand-sha-1",
      publishedAt: "2026-12-22T00:00:00.000Z",
    }));
    const sdkConfigStore: SdkConfigStore = {
      getPublishedBrand,
      listPublishedJourneys: async () => [],
      getPublishedJourney: async () => {
        throw new ApplicationError(404, "SDK_JOURNEY_NOT_FOUND", "Not found", {
          reason: "TEST_JOURNEY_MISSING",
        });
      },
      invalidate: async () => undefined,
    };

    const app = await buildApp(testConfig(), {
      database: { db: undefined as never, ping: async () => undefined },
      redis: memoryRedis(testConfig()).redis,
      sdkConfigStore,
    });
    apps.push(app);

    // Unauthenticated & without X-Geo header (location-exempt)
    const first = await app.inject({
      method: "GET",
      url: "/portal/config/v1/brand",
    });
    expect(first.statusCode).toBe(200);
    expect(first.headers.etag).toBe('"brand-sha-1"');
    expect(first.headers["cache-control"]).toBe("no-cache");
    const body = first.json();
    expect(body).toMatchObject({
      palette: "emerald-green",
      overrides: {
        light: {
          "primary-hover": "#065F46",
          "text-muted": "#52525B",
        },
      },
      chrome: { surfaces: "tinted", navigation: "brand" },
      typography: {
        font: {
          family: "Tenant Sans",
          files: [
            {
              weight: 400,
              style: "normal",
              url: "https://cdn.example.test/tenant-400.woff2",
              sha256: "a".repeat(64),
            },
          ],
        },
      },
      app: {
        name: "RudraPay Field",
        appName: { en: "RudraPay Field", hi: "रुद्रपे" },
        legalName: "RudraPay Fintech Pvt.Ltd",
        support: {
          phone: "+911244010100",
          email: "support@rudrapay.example",
          grievanceEmail: "grievanceofficer@rudrapay.example",
        },
      },
    });
    expect(body.app.urls.privacyPolicyUrl).toContain("https://");

    const second = await app.inject({
      method: "GET",
      url: "/portal/config/v1/brand",
      headers: { "if-none-match": '"brand-sha-1"' },
    });
    expect(second.statusCode).toBe(304);
    expect(second.headers.etag).toBe('"brand-sha-1"');
  });

  it("returns 404 when no brand configuration is published", async () => {
    const sdkConfigStore: SdkConfigStore = {
      getPublishedBrand: async () => {
        throw new ApplicationError(404, "SDK_BRAND_NOT_FOUND", "Brand configuration not found", {
          reason: "SDK_CONFIG_BRAND_MISSING",
        });
      },
      listPublishedJourneys: async () => [],
      getPublishedJourney: async () => {
        throw new ApplicationError(404, "SDK_JOURNEY_NOT_FOUND", "Not found", {
          reason: "TEST_JOURNEY_MISSING",
        });
      },
      invalidate: async () => undefined,
    };

    const app = await buildApp(testConfig(), {
      database: { db: undefined as never, ping: async () => undefined },
      redis: memoryRedis(testConfig()).redis,
      sdkConfigStore,
    });
    apps.push(app);

    const res = await app.inject({ method: "GET", url: "/portal/config/v1/brand" });
    expect(res.statusCode).toBe(404);
    expect(res.json().code).toBe("SDK_BRAND_NOT_FOUND");
  });
});
