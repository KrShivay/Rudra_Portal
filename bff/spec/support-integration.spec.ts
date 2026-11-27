import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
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
import { agentCredentials, agents, auditLog, supportTickets } from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { seal, unseal } from "../src/platform/sealed.js";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP support integration: container runtime unavailable.");
}

describe.skipIf(!available)("Support tickets with PostgreSQL and Redis", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let otherCookie: string;
  const [agentId, otherId] = [randomUUID(), randomUUID()];
  const config = testConfig();
  const route = "/v1/support/tickets";
  const body = {
    subject: "Settlement was not credited",
    description: "The bank credit has not arrived.",
  };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-support-app'`;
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
    url.password = "fixture-support-app";
    database = createDatabase({ ...config, DATABASE_URL: url.href });
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000400", name: "Support fixture", status: "active" },
      { id: otherId, mobile: "9999000401", name: "Other fixture", status: "active" },
    ]);
    await owner.db.insert(agentCredentials).values(
      [agentId, otherId].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
      })),
    );
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `${sessionCookie}=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `${sessionCookie}=${(await sessions.create(otherId, "active")).id}`;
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

  const submit = (session: string) =>
    app.inject({
      method: "POST",
      url: route,
      payload: body,
      headers: { cookie: session, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
    });

  it("uses the restricted runtime role to store an encrypted complaint with an audit row and lists it only for its owner", async () => {
    const created = await submit(cookie);
    expect(created.statusCode).toBe(201);
    const ticket = created.json<{ reference: string }>();
    const [row] = await owner.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, ticket.reference));
    expect(row).toMatchObject({ agentId, status: "open" });
    expect(row!.subjectEnc).not.toContain(body.subject);
    expect(row!.descriptionEnc).not.toContain(body.description);
    expect(unseal(createKeyring(config), row!.descriptionEnc)).toBe(body.description);
    const [audit] = await owner.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.target, ticket.reference));
    expect(audit).toMatchObject({ actorId: agentId, action: "support.ticket.created", meta: {} });
    const list = await app.inject({ url: route, headers: { cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({ items: [created.json()], hasMore: false });
    const repliedAt = new Date("2026-11-22T12:30:00.000Z");
    await owner.db
      .update(supportTickets)
      .set({
        replyEnc: seal(createKeyring(config), "We fixed it"),
        status: "resolved",
        repliedAt,
      })
      .where(eq(supportTickets.id, ticket.reference));
    const answered = await app.inject({ url: route, headers: { cookie } });
    expect(answered.json().items[0]).toMatchObject({
      status: "resolved",
      reply: "We fixed it",
      updatedAt: repliedAt.toISOString(),
    });
    const other = await app.inject({ url: route, headers: { cookie: otherCookie } });
    expect(other.statusCode).toBe(200);
    expect(other.json()).toEqual({ items: [], hasMore: false });
    expect((await app.inject({ url: route })).statusCode).toBe(401);
  });

  it("limits concurrent writes per agent", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => submit(otherCookie)));
    expect(results.map((result) => result.statusCode).sort()).toEqual([
      201, 201, 201, 201, 201, 429,
    ]);
    expect(
      Number(results.find((result) => result.statusCode === 429)?.headers["retry-after"]),
    ).toBeGreaterThan(0);
  });
});
