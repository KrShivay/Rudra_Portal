import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  parseSdkConfig,
  resolveBrandColors,
  type BrandConfig,
  type JourneyConfig,
} from "@rd/server-kit/sdk-config";
import {
  parseSdkInvalidation,
  sdkInvalidationChannel,
  type SdkInvalidationEvent,
} from "@rd/server-kit/sdk-config-invalidation";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { desc } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { auditLog, backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP admin sdk-config integration: container runtime unavailable.");
}

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

const sampleJourney = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../../contracts/sdk-config/samples/journey-attendance.json", import.meta.url),
      "utf8",
    ),
  ),
) as JourneyConfig;

describe.skipIf(!available)("Admin SDK Config Integration (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let observerSub: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let adminCookie: string;
  const receivedEvents: SdkInvalidationEvent[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    await migrate(database.db, {
      migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
    });
    redis = createRedis(config);
    await redis.connect();
    observerSub = redis.duplicate();
    observerSub.on("message", (_ch, raw) => {
      const event = parseSdkInvalidation(raw);
      if (event) receivedEvents.push(event);
    });
    if (observerSub.status === "wait") await observerSub.connect();
    await observerSub.subscribe(sdkInvalidationChannel(config.DEPLOY_ENV));

    const passwordHash = await hashPassword("FictionalAdminPass!123");
    await database.db.insert(backofficeUsers).values({
      email: "sdk-admin@backoffice.example",
      name: "SDK Admin",
      role: "admin",
      passwordHash,
      mustChange: false,
    });

    app = await buildApp(config, { database, redis });

    const loginRes = await app.inject({
      method: "POST",
      url: "/admin/auth/v1/login",
      payload: { email: "sdk-admin@backoffice.example", password: "FictionalAdminPass!123" },
      headers: { origin: config.ADMIN_WEB_ORIGIN, "x-requested-with": "admin" },
    });
    expect(loginRes.statusCode).toBe(200);
    adminCookie = loginRes.headers["set-cookie"]!.toString().split(";")[0]!;
  });

  afterAll(async () => {
    await observerSub?.unsubscribe().catch(() => {});
    observerSub?.disconnect();
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await Promise.all([pg?.stop(), redisContainer?.stop()]);
  });

  function adminInject(method: "GET" | "POST" | "PATCH", url: string, payload?: object) {
    return app.inject({
      method,
      url,
      payload,
      headers: {
        origin: testConfig().ADMIN_WEB_ORIGIN,
        "x-requested-with": "admin",
        cookie: adminCookie,
      },
    });
  }

  async function waitForEtagChange(
    fetchEtag: () => Promise<string | undefined>,
    previousEtag: string,
  ) {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const current = await fetchEtag();
      if (current && current !== previousEtag) return current;
      await new Promise((r) => setTimeout(r, 25));
    }
    return fetchEtag();
  }

  it("enforces AA contrast on brand publish, invalidates /admin/config/v1/brand immediately, and supports rollback", async () => {
    const createV1 = await adminInject("POST", "/admin/sdk-config/v1/configs", {
      kind: "brand",
      key: "rudrapay-default",
      body: sampleBrand,
    });
    expect(createV1.statusCode).toBe(201);
    const v1 = createV1.json();

    const pubV1 = await adminInject("POST", `/admin/sdk-config/v1/configs/${v1.id}/publish`, {
      expectedCurrentVersion: null,
      expectedChecksum: v1.checksum,
    });
    expect(pubV1.statusCode).toBe(200);

    const adminBrand1 = await app.inject({ method: "GET", url: "/admin/config/v1/brand" });
    expect(adminBrand1.statusCode).toBe(200);
    expect(adminBrand1.headers.etag).toBe(`"${v1.checksum}"`);

    const badBrand: BrandConfig = {
      ...structuredClone(sampleBrand),
      palette: "custom",
      colors: {
        light: {
          ...resolveBrandColors(sampleBrand, "light"),
          primary: "#047857",
          onPrimary: "#047857",
        },
        dark: resolveBrandColors(sampleBrand, "dark"),
      },
    };
    const createV2 = await adminInject("POST", "/admin/sdk-config/v1/configs", {
      kind: "brand",
      key: "rudrapay-default",
      body: badBrand,
    });
    expect(createV2.statusCode).toBe(201);
    const v2 = createV2.json();

    const blocked = await adminInject("POST", `/admin/sdk-config/v1/configs/${v2.id}/publish`, {
      expectedCurrentVersion: 1,
      expectedChecksum: v2.checksum,
    });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe("CONTRAST_CHECK_FAILED");

    const fixedBrand: BrandConfig = {
      ...structuredClone(sampleBrand),
      palette: "petrol-teal",
      chrome: { surfaces: "tinted", navigation: "brand" },
    };
    const patchV2 = await adminInject("PATCH", `/admin/sdk-config/v1/configs/${v2.id}`, {
      body: fixedBrand,
      expectedChecksum: v2.checksum,
    });
    expect(patchV2.statusCode).toBe(200);
    const v2Updated = patchV2.json();

    const pubV2 = await adminInject("POST", `/admin/sdk-config/v1/configs/${v2.id}/publish`, {
      expectedCurrentVersion: 1,
      expectedChecksum: v2Updated.checksum,
    });
    expect(pubV2.statusCode).toBe(200);

    const newAdminEtag = await waitForEtagChange(
      async () =>
        (await app.inject({ method: "GET", url: "/admin/config/v1/brand" })).headers.etag as
          string | undefined,
      `"${v1.checksum}"`,
    );
    expect(newAdminEtag).toBe(`"${v2Updated.checksum}"`);

    const rb = await adminInject("POST", `/admin/sdk-config/v1/configs/${v1.id}/rollback`, {
      expectedCurrentVersion: 2,
    });
    expect(rb.statusCode).toBe(201);
    const v3 = rb.json();
    expect(v3.version).toBe(3);
    expect(v3.status).toBe("published");

    const rolledBackEtag = await waitForEtagChange(
      async () =>
        (await app.inject({ method: "GET", url: "/admin/config/v1/brand" })).headers.etag as
          string | undefined,
      `"${v2Updated.checksum}"`,
    );
    expect(rolledBackEtag).toBe(`"${v1.checksum}"`);

    const audits = await database.db
      .select({ action: auditLog.action })
      .from(auditLog)
      .orderBy(desc(auditLog.at));
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has("admin.sdk_config.create")).toBe(true);
    expect(actions.has("admin.sdk_config.update")).toBe(true);
    expect(actions.has("admin.sdk_config.publish")).toBe(true);
    expect(actions.has("admin.sdk_config.rollback")).toBe(true);
  });

  it("publishes shared Redis invalidation events for journey and i18n packs", async () => {
    receivedEvents.length = 0;
    const createJ1 = await adminInject("POST", "/admin/sdk-config/v1/configs", {
      kind: "journey",
      key: sampleJourney.id,
      body: sampleJourney,
    });
    const j1 = createJ1.json();
    expect(
      (
        await adminInject("POST", `/admin/sdk-config/v1/configs/${j1.id}/publish`, {
          expectedCurrentVersion: null,
          expectedChecksum: j1.checksum,
        })
      ).statusCode,
    ).toBe(200);

    await adminInject("POST", "/admin/i18n/v1/locales", {
      tag: "en",
      englishName: "English",
      nativeName: "English",
      script: "Latn",
      direction: "ltr",
      fallbackChain: ["en"],
      minCompleteness: 100,
    });
    await adminInject("PATCH", "/admin/i18n/v1/locales/en", { status: "enabled" });
    const createPack = await adminInject("POST", "/admin/i18n/v1/packs", {
      namespace: "sdk.chrome",
      locale: "en",
      body: { "sdk.chrome.done": "Done" },
    });
    const p1 = createPack.json();
    await adminInject("POST", `/admin/i18n/v1/packs/${p1.id}/publish`, {
      expectedCurrentVersion: null,
    });

    await new Promise((r) => setTimeout(r, 100));
    expect(receivedEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "journey", key: sampleJourney.id, version: 1 }),
        expect.objectContaining({ kind: "i18n-locale", locale: "en" }),
        expect.objectContaining({
          kind: "i18n-pack",
          locale: "en",
          namespace: "sdk.chrome",
          version: 1,
        }),
      ]),
    );
  });
});
