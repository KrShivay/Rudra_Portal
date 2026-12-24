import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { agentCredentials, agents } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP referral race: container runtime unavailable.");
}

describe.skipIf(!available)("Referral code allocation under concurrency", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let sessions: ReturnType<typeof createSessionStore>;
  const config = testConfig();
  const base = "/portal/profile/v1/me/profile";

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-profile-app'`;
      await setup
        .unsafe(
          await readFile(new URL("../../deploy/sql/runtime-grants.sql", import.meta.url), "utf8"),
        )
        .simple();
    } finally {
      await setup.end();
    }
    const url = new URL(config.DATABASE_URL);
    url.username = "app";
    url.password = "fixture-profile-app";
    database = createDatabase({ ...config, DATABASE_URL: url.href });
    redis = createRedis(config);
    await redis.connect();
    sessions = createSessionStore(redis, config);
    app = await buildApp(config, { database, redis });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const read = (url: string, session: string) =>
    app.inject({ url: `${base}${url}`, headers: { cookie: session } });

  it("gives every concurrent first read of a fresh agent the same code", async () => {
    for (let round = 0; round < 20; round += 1) {
      const id = randomUUID();
      await owner.db.insert(agents).values({
        id,
        mobile: `99991${String(round).padStart(5, "0")}`,
        name: `Race fixture ${round}`,
        status: "active",
      });
      await owner.db.insert(agentCredentials).values({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
      });
      const session = `${sessionCookie}=${(await sessions.create(id, "active")).id}`;
      const results = await Promise.all(
        Array.from({ length: 10 }, () => read("/referrals", session)),
      );
      const bodies = results.map((result) => result.json());
      expect(results.map((result) => result.statusCode)).toEqual(Array(10).fill(200));
      expect(new Set(bodies.map((body) => body.code)).size).toBe(1);
    }
  }, 60_000);
});
