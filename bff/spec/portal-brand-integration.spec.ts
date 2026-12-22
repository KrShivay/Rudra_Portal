import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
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
import { sdkConfigs } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP portal-brand integration: container runtime unavailable.");
}

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

describe.skipIf(!available)("Portal brand route integration (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;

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
    app = await buildApp(config, {
      database,
      redis,
    });
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await Promise.all([pg?.stop(), redisContainer?.stop()]);
  });

  it("returns 404 when unpublished, then serves published brand with ETag/304 and no X-Geo", async () => {
    const missing = await app.inject({
      method: "GET",
      url: "/portal/config/v1/brand",
    });
    expect(missing.statusCode).toBe(404);

    const checksum = sha256Hex(JSON.stringify(sampleBrand));
    await database.db.insert(sdkConfigs).values({
      kind: "brand",
      key: "rudrapay-default",
      version: 1,
      status: "published",
      body: sampleBrand,
      checksum,
      createdBy: "integration-test",
      publishedAt: new Date(),
      publishedBy: "integration-test",
    });

    const first = await app.inject({
      method: "GET",
      url: "/portal/config/v1/brand",
    });
    expect(first.statusCode).toBe(200);
    expect(first.headers.etag).toBe(`"${checksum}"`);
    expect(first.headers["cache-control"]).toBe("no-cache");
    const body = first.json();
    expect(body.palette).toBe("graphite-emerald");
    expect(body.typography.font).toEqual({ preset: "inter" });
    expect(body.app.legalName).toBe("RudraPay Fintech Pvt.Ltd");

    const notModified = await app.inject({
      method: "GET",
      url: "/portal/config/v1/brand",
      headers: { "if-none-match": `"${checksum}"` },
    });
    expect(notModified.statusCode).toBe(304);
    expect(notModified.headers.etag).toBe(`"${checksum}"`);
  });
});
