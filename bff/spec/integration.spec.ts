import { beforeAll, afterAll, describe, expect, it } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { Registry } from "prom-client";
import { buildApp } from "../src/app.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { appendAudit } from "../src/platform/audit.js";
import { createSecurityEventCounter } from "../src/platform/security-events.js";
import { testConfig } from "./helpers.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP BFF integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("Postgres 16 + Redis 7 integration", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let redisContainer: StartedTestContainer | undefined;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    app = await buildApp(config, { database, redis });
    app
      .withTypeProvider<ZodTypeProvider>()
      .post(
        "/portal/test-validation",
        { schema: { body: z.object({ count: z.number() }) } },
        async () => ({ ok: true }),
      );
  });
  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await redisContainer?.stop();
    await pg?.stop();
  });
  it("is ready with both dependencies and propagates request IDs", async () => {
    const response = await app.inject({
      url: "/readyz",
      headers: { "x-request-id": "integration-id" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["x-request-id"]).toBe("integration-id");
  });
  it("maps schema failures to 422 problem+json", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/portal/test-validation",
      headers: {
        origin: testConfig().PORTAL_ORIGIN,
        "x-requested-with": "portal",
        "x-geo": `28.6139,77.209,10,${Date.now()},precise,real`,
      },
      payload: { count: "invalid" },
    });
    expect(response.statusCode).toBe(422);
    expect(response.headers["content-type"]).toContain("application/problem+json");
  });
  it("writes audit records to a monthly partition and rejects mutation", async () => {
    const registry = new Registry();
    await appendAudit(
      database,
      { action: "auth.login.denied", requestId: "audit-test", meta: { reason: "ACCOUNT_LOCKED" } },
      createSecurityEventCounter(registry),
      app.log,
    );
    expect(await registry.metrics()).toContain(
      'bff_security_events_total{category="lockout",outcome="denied"} 1',
    );
    const rows = await database.db.execute(
      sql`select tableoid::regclass::text as partition from audit_log where request_id = 'audit-test'`,
    );
    expect(rows[0]?.partition).toMatch(/^audit_log_\d{4}_\d{2}$/);
    await expect(
      database.db.execute(sql`delete from audit_log where request_id = 'audit-test'`),
    ).rejects.toThrow();
    const timeout = await database.db.execute(sql`show statement_timeout`);
    expect(timeout[0]?.statement_timeout).toBe("5s");
  });
  it("provisions future audit months idempotently and preserves fallback rows", async () => {
    await database.db.execute(sql`select provision_audit_partitions()`);
    await database.db.execute(sql`select provision_audit_partitions()`);
    await database.db.execute(sql`insert into audit_log(action, request_id, at)
      values ('platform.test', 'future-audit', date_trunc('month', now() at time zone 'UTC') at time zone 'UTC' + interval '3 months'),
             ('platform.test', 'fallback-audit', '2099-01-01T00:00:00Z')`);
    const rows = await database.db
      .execute(sql`select request_id, tableoid::regclass::text as partition
      from audit_log where request_id in ('future-audit', 'fallback-audit') order by request_id`);
    expect(rows[0]?.partition).toBe("audit_log_default");
    expect(rows[1]?.partition).toMatch(/^audit_log_\d{4}_\d{2}$/);
    await expect(
      database.db.execute(sql`delete from audit_log where request_id = 'fallback-audit'`),
    ).rejects.toThrow();
  });
  it("is unready when Redis stops", async () => {
    await redisContainer!.stop();
    redisContainer = undefined;
    const response = await app.inject("/readyz");
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: "NOT_READY" });
    expect((await app.inject("/healthz")).statusCode).toBe(200);
  });
});
