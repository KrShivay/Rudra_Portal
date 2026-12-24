import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSdkConfig, type BrandConfig } from "@rd/server-kit/sdk-config";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP admin brand integration: container runtime unavailable.");
}

const sampleBrand = parseSdkConfig(
  JSON.parse(
    readFileSync(
      new URL("../../../contracts/sdk-config/samples/brand-default.json", import.meta.url),
      "utf8",
    ),
  ),
) as BrandConfig;

describe.skipIf(!available)(
  "Admin API GET /admin/config/v1/brand integration (Postgres + Redis)",
  () => {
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
        KYC_WEB_ORIGIN: "https://kyc.example.test",
      };
      database = createDatabase(config);
      await migrate(database.db, {
        migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
      });
      redis = createRedis(config);
      await redis.connect();
      app = await buildApp(config, { database, redis });
    });

    afterAll(async () => {
      await app?.close();
      redis?.disconnect();
      await database?.close();
      await Promise.all([pg?.stop(), redisContainer?.stop()]);
    });

    it("returns 404 when unpublished, then serves published brand with ETag/304", async () => {
      const missing = await app.inject({ method: "GET", url: "/admin/config/v1/brand" });
      expect(missing.statusCode).toBe(404);
      expect(missing.json().code).toBe("BRAND_NOT_FOUND");

      const checksum = createHash("sha256").update(JSON.stringify(sampleBrand)).digest("hex");
      await database.db.execute(
        sql`INSERT INTO sdk_configs (kind, key, version, status, body, checksum, created_by, published_at, published_by)
          VALUES ('brand', 'rudrapay-default', 1, 'published', ${JSON.stringify(sampleBrand)}::jsonb, ${checksum}, 'test', now(), 'test')`,
      );

      const first = await app.inject({
        method: "GET",
        url: "/admin/config/v1/brand",
        headers: { origin: "https://kyc.example.test" },
      });
      expect(first.statusCode).toBe(200);
      expect(first.headers.etag).toBe(`"${checksum}"`);
      expect(first.headers["cache-control"]).toBe("no-cache");
      expect(first.json()).toEqual({
        palette: "graphite-emerald",
        chrome: { surfaces: "neutral", navigation: "neutral" },
        typography: { font: { preset: "inter" } },
      });

      const notModified = await app.inject({
        method: "GET",
        url: "/admin/config/v1/brand",
        headers: { "if-none-match": `"${checksum}"` },
      });
      expect(notModified.statusCode).toBe(304);
      expect(notModified.headers.etag).toBe(`"${checksum}"`);
    });
  },
);
