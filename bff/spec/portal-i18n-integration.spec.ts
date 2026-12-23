import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { sha256Hex } from "../src/modules/sdk/auth.js";
import { buildAllSeedPacks } from "../src/modules/sdk/i18n/seed.js";
import { createSdkI18nStore } from "../src/modules/sdk/i18n/store.js";
import { i18nLocales, i18nPacks, sdkConfigs } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP portal-i18n integration: container runtime unavailable.");
}

const brandSample = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

describe.skipIf(!available)("Portal i18n routes Postgres + Redis integration", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let i18nStore: ReturnType<typeof createSdkI18nStore>;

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
      migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
    });
    redis = createRedis(config);
    await redis.connect();
    app = await buildApp(config, { database, redis });
    i18nStore = createSdkI18nStore({
      db: database.db,
      redis,
      logger: app.log,
    });

    await database.db.insert(sdkConfigs).values({
      kind: "brand",
      key: "rudrapay-default",
      version: 1,
      status: "published",
      body: brandSample,
      checksum: sha256Hex(JSON.stringify(brandSample)),
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });

    await database.db
      .insert(i18nLocales)
      .values([
        {
          tag: "en",
          englishName: "English",
          nativeName: "English",
          script: "Latn",
          direction: "ltr",
          fallbackChain: [],
          minCompleteness: 100,
          status: "enabled",
        },
        {
          tag: "hi",
          englishName: "Hindi",
          nativeName: "हिन्दी",
          script: "Deva",
          direction: "ltr",
          fallbackChain: ["en"],
          minCompleteness: 80,
          status: "enabled",
        },
        {
          tag: "mr",
          englishName: "Marathi",
          nativeName: "मराठी",
          script: "Deva",
          direction: "ltr",
          fallbackChain: ["hi", "en"],
          minCompleteness: 80,
          status: "disabled",
        },
      ])
      .onConflictDoNothing({ target: i18nLocales.tag });

    for (const pack of buildAllSeedPacks()) {
      await database.db.insert(i18nPacks).values({
        namespace: pack.namespace,
        locale: pack.locale,
        version: 1,
        status: "published",
        body: pack.body,
        checksum: sha256Hex(JSON.stringify(pack.body)),
        createdBy: "test",
        publishedAt: new Date(),
        publishedBy: "test",
      });
    }
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await redisContainer?.stop();
    await pg?.stop();
  });

  it("serves enabled locales and portal pack with ETag/304, blocks private namespaces, and invalidates ETag on edit", async () => {
    const localesRes = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/locales",
    });
    expect(localesRes.statusCode).toBe(200);
    expect(localesRes.headers["cache-control"]).toBe("no-cache");
    const locales = localesRes.json() as Array<{ tag: string }>;
    expect(locales.map((l) => l.tag)).toEqual(["en", "hi"]);

    const locales304 = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/locales",
      headers: { "if-none-match": localesRes.headers.etag as string },
    });
    expect(locales304.statusCode).toBe(304);

    const packRes = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=portal",
    });
    expect(packRes.statusCode).toBe(200);
    const packJson = packRes.json() as {
      namespace: string;
      locale: string;
      version: number;
      messages: Record<string, string>;
    };
    expect(packJson.namespace).toBe("portal");
    expect(packJson.locale).toBe("hi");
    expect(packJson.messages["ui.retry"]).toBe("फिर कोशिश करें");
    expect(packJson.messages["shell.chrome.Home"]).toBe("होम");

    const pack304 = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=portal",
      headers: { "if-none-match": packRes.headers.etag as string },
    });
    expect(pack304.statusCode).toBe(304);

    const sdkBlocked = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=sdk.chrome",
    });
    expect(sdkBlocked.statusCode).toBe(404);
    expect(sdkBlocked.json()).toMatchObject({ reason: "PORTAL_I18N_NAMESPACE_NOT_FOUND" });

    const disabledLocale = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/mr?ns=portal",
    });
    expect(disabledLocale.statusCode).toBe(404);
    expect(disabledLocale.json()).toMatchObject({ reason: "SDK_I18N_LOCALE_UNAVAILABLE" });

    const updatedBody = { ...packJson.messages, "ui.retry": "पुनः प्रयास करें" };
    await database.db
      .update(i18nPacks)
      .set({
        version: 2,
        body: updatedBody,
        checksum: sha256Hex(JSON.stringify(updatedBody)),
      })
      .where(
        and(
          eq(i18nPacks.namespace, "portal"),
          eq(i18nPacks.locale, "hi"),
          eq(i18nPacks.status, "published"),
        ),
      );
    await i18nStore.invalidatePack("hi");

    const afterEdit = await app.inject({
      method: "GET",
      url: "/portal/i18n/v1/packs/hi?ns=portal",
      headers: { "if-none-match": packRes.headers.etag as string },
    });
    expect(afterEdit.statusCode).toBe(200);
    expect(afterEdit.headers.etag).not.toBe(packRes.headers.etag);
    expect((afterEdit.json() as { messages: Record<string, string> }).messages["ui.retry"]).toBe(
      "पुनः प्रयास करें",
    );
  });
});
