import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSdkConfig, type BrandConfig, type JourneyConfig } from "@rd/server-kit/sdk-config";
import {
  sdkInvalidationChannel,
  serializeSdkInvalidation,
} from "@rd/server-kit/sdk-config-invalidation";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSdkConfigStore } from "../src/modules/sdk/config-store.js";
import { createSdkI18nStore } from "../src/modules/sdk/i18n/store.js";
import { startSdkInvalidationSubscriber } from "../src/modules/sdk/invalidation.js";
import { registerPortalBrandRoute } from "../src/modules/sdk/portal-brand.js";
import { i18nLocales, i18nPacks, sdkConfigs } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP bff sdk invalidation integration: container runtime unavailable.");
}

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

const sampleJourney = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/journey-attendance.json", import.meta.url),
      "utf8",
    ),
  ),
) as JourneyConfig;

function sha(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

describe.skipIf(!available)("BFF SDK Shared Redis Invalidation (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let pubRedis: ReturnType<typeof createRedis>;
  let app: ReturnType<typeof Fastify>;
  let configStore: ReturnType<typeof createSdkConfigStore>;
  let i18nStore: ReturnType<typeof createSdkI18nStore>;
  let invalidation: Awaited<ReturnType<typeof startSdkInvalidationSubscriber>>;
  const deployEnv = "test" as const;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      DEPLOY_ENV: deployEnv,
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    await migrate(database.db, {
      migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
    });
    redis = createRedis(config);
    await redis.connect();
    pubRedis = createRedis(config);
    await pubRedis.connect();

    app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    configStore = createSdkConfigStore({
      db: database.db,
      redis,
      logger: app.log,
      ttlSeconds: 300,
    });
    i18nStore = createSdkI18nStore({
      db: database.db,
      redis,
      logger: app.log,
      ttlSeconds: 300,
    });
    invalidation = await startSdkInvalidationSubscriber({
      redis,
      deployEnv,
      configStore,
      i18nStore,
      logger: app.log,
    });
    registerPortalBrandRoute(app, { configStore, tenant: "rudrapay-default" });
    await app.ready();
  });

  afterAll(async () => {
    await invalidation?.close();
    await app?.close();
    pubRedis?.disconnect();
    redis?.disconnect();
    await database?.close();
    await Promise.all([pg?.stop(), redisContainer?.stop()]);
  });

  async function waitFor<T>(fn: () => Promise<T>, pred: (val: T) => boolean) {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const val = await fn();
      if (pred(val)) return val;
      await new Promise((r) => setTimeout(r, 25));
    }
    return fn();
  }

  it("drops cached brand, journey, and i18n pack immediately on shared Redis invalidation", async () => {
    const brand1Sum = sha(sampleBrand);
    await database.db.insert(sdkConfigs).values({
      kind: "brand",
      key: "rudrapay-default",
      version: 1,
      status: "published",
      body: sampleBrand,
      checksum: brand1Sum,
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });

    const portal1 = await app.inject({ method: "GET", url: "/portal/config/v1/brand" });
    expect(portal1.statusCode).toBe(200);
    expect(portal1.headers.etag).toBe(`"${brand1Sum}"`);

    const brand2: BrandConfig = { ...sampleBrand, palette: "petrol-teal" };
    const brand2Sum = sha(brand2);
    await database.db
      .update(sdkConfigs)
      .set({ status: "retired" })
      .where(eq(sdkConfigs.key, "rudrapay-default"));
    await database.db.insert(sdkConfigs).values({
      kind: "brand",
      key: "rudrapay-default",
      version: 2,
      status: "published",
      body: brand2,
      checksum: brand2Sum,
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });

    await pubRedis.publish(
      sdkInvalidationChannel(deployEnv),
      serializeSdkInvalidation({ kind: "brand", key: "rudrapay-default", version: 2 }),
    );

    const portal2 = await waitFor(
      async () =>
        (await app.inject({ method: "GET", url: "/portal/config/v1/brand" })).headers.etag,
      (etag) => etag === `"${brand2Sum}"`,
    );
    expect(portal2).toBe(`"${brand2Sum}"`);

    // Journey invalidation
    const j1Sum = sha(sampleJourney);
    await database.db.insert(sdkConfigs).values({
      kind: "journey",
      key: sampleJourney.id,
      version: 1,
      status: "published",
      body: sampleJourney,
      checksum: j1Sum,
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });
    expect((await configStore.getPublishedJourney(sampleJourney.id)).checksum).toBe(j1Sum);

    const j2: JourneyConfig = { ...sampleJourney, version: 2 };
    const j2Sum = sha(j2);
    await database.db
      .update(sdkConfigs)
      .set({ status: "retired" })
      .where(eq(sdkConfigs.key, sampleJourney.id));
    await database.db.insert(sdkConfigs).values({
      kind: "journey",
      key: sampleJourney.id,
      version: 2,
      status: "published",
      body: j2,
      checksum: j2Sum,
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });
    await pubRedis.publish(
      sdkInvalidationChannel(deployEnv),
      serializeSdkInvalidation({ kind: "journey", key: sampleJourney.id, version: 2 }),
    );
    const j2Snap = await waitFor(
      () => configStore.getPublishedJourney(sampleJourney.id),
      (snap) => snap.checksum === j2Sum,
    );
    expect(j2Snap.checksum).toBe(j2Sum);

    // i18n pack invalidation
    await database.db.insert(i18nLocales).values({
      tag: "en",
      englishName: "English",
      nativeName: "English",
      script: "Latn",
      direction: "ltr",
      fallbackChain: ["en"],
      minCompleteness: 100,
      status: "enabled",
    });
    const p1Body = { "sdk.chrome.done": "Done" };
    await database.db.insert(i18nPacks).values({
      namespace: "sdk.chrome",
      locale: "en",
      version: 1,
      status: "published",
      body: p1Body,
      checksum: sha(p1Body),
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });
    expect(
      (await i18nStore.getPublishedPack("en", ["sdk.chrome"])).messages["sdk.chrome.done"],
    ).toBe("Done");

    const p2Body = { "sdk.chrome.done": "Finish" };
    await database.db
      .update(i18nPacks)
      .set({ status: "retired" })
      .where(eq(i18nPacks.locale, "en"));
    await database.db.insert(i18nPacks).values({
      namespace: "sdk.chrome",
      locale: "en",
      version: 2,
      status: "published",
      body: p2Body,
      checksum: sha(p2Body),
      createdBy: "test",
      publishedAt: new Date(),
      publishedBy: "test",
    });
    await pubRedis.publish(
      sdkInvalidationChannel(deployEnv),
      serializeSdkInvalidation({
        kind: "i18n-pack",
        locale: "en",
        namespace: "sdk.chrome",
        version: 2,
      }),
    );
    const p2Snap = await waitFor(
      () => i18nStore.getPublishedPack("en", ["sdk.chrome"]),
      (snap) => snap.messages["sdk.chrome.done"] === "Finish",
    );
    expect(p2Snap.messages["sdk.chrome.done"]).toBe("Finish");
  });
});
