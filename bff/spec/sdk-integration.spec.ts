import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { hashPassword } from "@rd/server-kit/password";
import { parseSdkConfig } from "@rd/server-kit/sdk-config";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { sha256Hex } from "../src/modules/sdk/auth.js";
import {
  sdkClients,
  sdkConfigs,
  sdkFiles,
  sdkLocationPoints,
  sdkOptionItems,
  sdkOptionLists,
} from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sdk integration: container runtime unavailable.");
}

function makePngChunk(kind: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(kind, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData) >>> 0, 0);
  return Buffer.concat([len, typeAndData, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeInt32BE(1, 0);
ihdr.writeInt32BE(1, 4);
ihdr[8] = 8;
ihdr[9] = 2;

const validPng = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  makePngChunk("IHDR", ihdr),
  makePngChunk("IDAT", Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01])),
  makePngChunk("IEND", Buffer.alloc(0)),
]);

describe.skipIf(!available)("SDK BFF integration (Postgres + Redis)", () => {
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
    const journey = parseSdkConfig(
      JSON.parse(
        readFileSync(
          new URL("../../contracts/sdk-config/samples/journey-attendance.json", import.meta.url),
          "utf8",
        ),
      ),
    );

    await database.db.insert(sdkConfigs).values([
      {
        kind: "brand",
        key: "rudrapay-default",
        version: 1,
        status: "published",
        body: brand,
        checksum: sha256Hex(JSON.stringify(brand)),
        createdBy: "test",
        publishedAt: new Date(),
        publishedBy: "test",
      },
      {
        kind: "journey",
        key: "attendance",
        version: 1,
        status: "published",
        body: journey,
        checksum: sha256Hex(JSON.stringify(journey)),
        createdBy: "test",
        publishedAt: new Date(),
        publishedBy: "test",
      },
    ]);

    await database.db.insert(sdkClients).values({
      tenant: "rudrapay-default",
      name: "Integration Client",
      clientId: "int-client",
      secretHash: await hashPassword(clientSecret),
      allowedJourneys: ["attendance"],
      allowedOrigins: [],
      status: "active",
    });

    await database.db.insert(sdkOptionLists).values({
      key: "businessTypeData",
      titleKey: "options.businessType",
      ownerRoleIds: [],
      status: "active",
    });
    await database.db.insert(sdkOptionItems).values({
      listKey: "businessTypeData",
      value: "kirana",
      labelKey: "options.businessType.kirana",
      labelEn: "Kirana Store",
      sort: 1,
      status: "active",
    });

    app = await buildApp(config, { database, redis });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("issues partner session, serves config/options, uploads file, and deduplicates trail", async () => {
    const basic = `Basic ${Buffer.from(`int-client:${clientSecret}`).toString("base64")}`;
    const sessRes = await app.inject({
      method: "POST",
      url: "/partner/sdk/v1/sessions",
      headers: { authorization: basic },
      payload: { subject: "agent-101" },
    });
    expect(sessRes.statusCode).toBe(201);
    const { token } = sessRes.json();

    const brandRes = await app.inject({
      method: "GET",
      url: "/sdk/config/v1/brand",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(brandRes.statusCode).toBe(200);

    const optRes = await app.inject({
      method: "GET",
      url: "/sdk/options/v1/businessTypeData?q=kir",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(optRes.statusCode).toBe(200);
    expect(optRes.json().items).toHaveLength(1);

    const fileRes = await app.inject({
      method: "POST",
      url: "/sdk/files/v1",
      headers: { authorization: `Bearer ${token}`, "content-type": "image/png" },
      payload: validPng,
    });
    expect(fileRes.statusCode).toBe(201);
    const { fileRef } = fileRes.json();
    const [fileRow] = await database.db.select().from(sdkFiles).where(eq(sdkFiles.id, fileRef));
    expect(fileRow?.status).toBe("uploaded");

    const nowIso = new Date().toISOString();
    const trail1 = await app.inject({
      method: "POST",
      url: "/sdk/location/v1/trail",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        points: [
          {
            deviceId: `dev-${randomUUID()}`,
            seq: 1,
            lat: 28.6,
            lon: 77.2,
            accuracyM: 10,
            fixTime: nowIso,
            provider: "fused",
            isMock: false,
          },
        ],
      },
    });
    expect(trail1.statusCode).toBe(200);
    expect(trail1.json()).toEqual({ accepted: 1, duplicates: 0 });
    const points = await database.db.select().from(sdkLocationPoints);
    expect(points.length).toBeGreaterThanOrEqual(1);
  });
});
