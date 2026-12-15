import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { hashPassword } from "@rd/server-kit/password";
import { parseSdkConfig } from "@rd/server-kit/sdk-config";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { sha256Hex } from "../src/modules/sdk/auth.js";
import { i18nLocales, i18nPacks, sdkClients, sdkConfigs } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sdk i18n integration: container runtime unavailable.");
}

describe.skipIf(!available)("SDK i18n BFF integration (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const config = testConfig();
  const clientSecret = randomUUID();

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    redis = createRedis(config);
    await redis.connect();

    const brand = parseSdkConfig(
      JSON.parse(
        readFileSync(
          new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
          "utf8",
        ),
      ),
    );
    await database.db.insert(sdkConfigs).values({
      kind: "brand",
      key: "rudrapay-default",
      version: 1,
      status: "published",
      body: brand,
      checksum: sha256Hex(JSON.stringify(brand)),
      createdBy: "integration-test",
      publishedBy: "integration-test",
      publishedAt: new Date(),
    });

    await database.db.insert(i18nLocales).values([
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
        status: "draft",
      },
    ]);

    const hiChrome = { "sdk.chrome.continue": "आगे बढ़ें" };
    await database.db.insert(i18nPacks).values({
      namespace: "sdk.chrome",
      locale: "hi",
      version: 1,
      status: "published",
      body: hiChrome,
      checksum: sha256Hex(JSON.stringify(hiChrome)),
      createdBy: "integration-test",
      publishedBy: "integration-test",
      publishedAt: new Date(),
    });

    await database.db.insert(sdkClients).values({
      tenant: "rudrapay-default",
      name: "Integration Client",
      clientId: "i18n-integ-client",
      secretHash: await hashPassword(clientSecret),
      allowedJourneys: ["shop_visit"],
      allowedOrigins: [],
      status: "active",
    });

    app = await buildApp(config, { database, redis });
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("serves enabled locales intersected with brand config and published packs with 304", async () => {
    const basic = Buffer.from(`i18n-integ-client:${clientSecret}`).toString("base64");
    const sessionRes = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: `Basic ${basic}` },
      payload: { subject: "agent-1" },
    });
    expect(sessionRes.statusCode).toBe(201);
    const { token } = sessionRes.json() as { token: string };

    const localesRes = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/locales",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(localesRes.statusCode).toBe(200);
    const locales = localesRes.json() as Array<{ tag: string }>;
    expect(locales.map((l) => l.tag)).toEqual(["en", "hi"]);

    const packRes = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/packs/hi?ns=sdk.chrome",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(packRes.statusCode).toBe(200);
    expect(packRes.json()).toMatchObject({
      namespace: "sdk.chrome",
      locale: "hi",
      version: 1,
      messages: { "sdk.chrome.continue": "आगे बढ़ें" },
    });

    const cachedRes = await app.inject({
      method: "GET",
      url: "/sdk/i18n/v1/packs/hi?ns=sdk.chrome",
      headers: {
        authorization: `Bearer ${token}`,
        "if-none-match": packRes.headers.etag as string,
      },
    });
    expect(cachedRes.statusCode).toBe(304);
  });
});
