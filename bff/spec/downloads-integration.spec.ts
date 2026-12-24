import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq } from "drizzle-orm";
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
import { agentCredentials, agents, downloads, entitlements } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP downloads integration: container runtime unavailable.");
}

describe.skipIf(!available)("Downloads with PostgreSQL and Redis", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let pendingCookie: string;
  const agentId = randomUUID();
  const config = testConfig();
  const route = "/portal/downloads/v1";
  const pdf = Buffer.from("%PDF-1.4\n%%EOF");
  const contentType = "application/pdf" as const;
  const base = { category: "Forms", contentType, data: pdf, size: pdf.length, active: true };
  const first = { ...base, id: randomUUID(), title: "Blank request form", sortOrder: 1 };
  const allowed = {
    ...base,
    id: randomUUID(),
    title: "Recharge form",
    service: "recharge",
    sortOrder: 2,
  };
  const blocked = { ...base, id: randomUUID(), title: "AePS form", service: "aeps" };
  const inactive = { ...base, id: randomUUID(), title: "Archived form", active: false };
  const other = { ...base, id: randomUUID(), title: "Setup instructions", category: "Guides" };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-downloads-app'`;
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
    url.password = "fixture-downloads-app";
    database = createDatabase({ ...config, DATABASE_URL: url.href });
    await owner.db
      .insert(agents)
      .values({ id: agentId, mobile: "9999000420", name: "Downloads fixture", status: "active" });
    await owner.db.insert(agentCredentials).values({
      agentId,
      passwordHash: "fixture-password",
      pinHash: "fixture-pin",
      tpinHash: "fixture-tpin",
    });
    await owner.db.insert(entitlements).values([
      { agentId, serviceCode: "recharge", enabled: true },
      { agentId, serviceCode: "aeps", enabled: false },
    ]);
    await owner.db.insert(downloads).values([allowed, blocked, inactive, other, first]);

    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `${sessionCookie}=${(await sessions.create(agentId, "active")).id}`;
    pendingCookie = `${sessionCookie}=${(await sessions.create(agentId, "pending_2fa")).id}`;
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

  const post = (id: string, session = cookie) =>
    app.inject({
      method: "POST",
      url: `${route}/${id}/file`,
      headers: { cookie: session, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
    });
  const list = () => app.inject({ url: route, headers: { cookie } });

  it("lists ordered metadata and checks the current entitlement on every file request", async () => {
    expect((await app.inject({ url: route })).statusCode).toBe(401);
    expect((await post(first.id, pendingCookie)).statusCode).toBe(403);
    const response = await list();
    expect(response.statusCode).toBe(200);
    const item = ({
      id,
      title,
      service,
      contentType,
      size,
    }: Omit<typeof first, "sortOrder"> & { service?: string }) => ({
      id,
      title,
      service: service ?? null,
      contentType,
      size,
      description: "",
    });
    expect(response.json()).toEqual({
      groups: [
        { category: "Forms", items: [item(first), item(allowed)] },
        { category: "Guides", items: [item(other)] },
      ],
    });

    expect((await post(blocked.id)).statusCode).toBe(404);
    expect((await post(inactive.id)).statusCode).toBe(404);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${route}/${allowed.id}/file`,
          headers: { cookie },
        })
      ).statusCode,
    ).toBe(403);
    const file = await post(allowed.id);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload).toEqual(pdf);
    expect(file.headers["x-content-type-options"]).toBe("nosniff");

    await owner.db
      .update(entitlements)
      .set({ enabled: false })
      .where(and(eq(entitlements.agentId, agentId), eq(entitlements.serviceCode, "recharge")));
    expect((await post(allowed.id)).statusCode).toBe(404);
    expect((await list()).json().groups[0].items).toEqual([item(first)]);
    expect((await post(first.id)).statusCode).toBe(200);
  });
});
