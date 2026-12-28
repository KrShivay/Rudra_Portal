import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { auditLog, backofficeUsers } from "../src/platform/db-schema.js";
import { backofficeUserRoles } from "../src/modules/roles/schema.js";
import * as logger from "../src/platform/logger.js";
import { verifyPassword } from "@rd/server-kit/password";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Bootstrap integration requires Docker in CI");
  available = false;
  console.warn("SKIP bootstrap integration: Docker unavailable");
}

describe.skipIf(!available)("first-admin bootstrap as admin_app", () => {
  const token = "fictional-bootstrap-token-longer-than-32";
  const payload = {
    email: "First.Admin@example.test",
    name: "Fictional Admin",
    password: "Monsoon-Lantern-82",
  };
  const config = { ...testConfig(), ADMIN_BOOTSTRAP_TOKEN: token, LOG_LEVEL: "info" as const };
  let pg: StartedPostgreSqlContainer | undefined;
  let cache: StartedTestContainer | undefined;
  let database: Database;
  let owner: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let second: typeof app;
  let disabled: typeof app;
  const logs: string[] = [];

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    owner = createDatabase({ ...config, DATABASE_URL: pg.getConnectionUri() });
    const sql = postgres(pg.getConnectionUri(), { max: 1 });
    try {
      await migrate(owner.db, {
        migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
      });
      await sql`CREATE ROLE admin_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-admin'`;
      await sql
        .unsafe(
          await readFile(
            new URL("../../../deploy/sql/admin-runtime-grants.sql", import.meta.url),
            "utf8",
          ),
        )
        .simple();
    } finally {
      await sql.end();
    }
    const uri = new URL(pg.getConnectionUri());
    uri.username = "admin_app";
    uri.password = "fake-admin";
    database = createDatabase({ ...config, DATABASE_URL: uri.href });
    redis = createRedis({
      ...config,
      REDIS_URL: `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`,
    });
    await redis.connect();
    const original = logger.createLogger;
    const spy = vi
      .spyOn(logger, "createLogger")
      .mockImplementation((settings) => original(settings, { write: (line) => logs.push(line) }));
    try {
      app = await buildApp(config, { database, redis });
      second = await buildApp(config, { database, redis });
      disabled = await buildApp({ ...config, ADMIN_BOOTSTRAP_TOKEN: "" }, { database, redis });
    } finally {
      spy.mockRestore();
    }
  });

  afterAll(async () => {
    await app?.close();
    await second?.close();
    await disabled?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const submit = (instance: typeof app, remoteAddress: string, authorized = true) =>
    instance.inject({
      method: "POST",
      url: "/admin/auth/v1/bootstrap",
      headers: { ...(authorized && { authorization: `Bearer ${token}` }) },
      payload,
      remoteAddress,
    });

  it("unregisters the route when unset and limits the CSRF exemption to POST /admin/auth/v1/bootstrap", async () => {
    const missing = await submit(disabled, "192.0.2.1");
    expect(missing.statusCode).toBe(404);
    expect(missing.json().code).toBe("NOT_FOUND");
    for (const [method, url] of [
      ["POST", "/admin/auth/v1/login"],
      ["POST", "/admin/auth/v1/bootstrap/"],
      ["PUT", "/admin/auth/v1/bootstrap"],
    ] as const) {
      const response = await app.inject({ method, url, payload });
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe("CSRF_INVALID");
    }
  });

  it("rejects missing and wrong bearer tokens, applying the shared IP quota first", async () => {
    const missing = await submit(app, "192.0.2.2", false);
    expect(missing.statusCode).toBe(401);
    expect(missing.json().code).toBe("INVALID_CREDENTIALS");

    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/bootstrap",
        headers: { authorization: "Bearer wrong-bootstrap-token" },
        remoteAddress: "192.0.2.2",
        payload,
      });
      expect(response.statusCode).toBe(401);
      expect(response.json().code).toBe("INVALID_CREDENTIALS");
    }
    const limited = await submit(second, "192.0.2.2");
    expect(limited.statusCode).toBe(429);
    expect(limited.json().code).toBe("RATE_LIMITED");
    expect(limited.headers["retry-after"]).toBeDefined();
    expect(await database.db.select().from(backofficeUsers)).toHaveLength(0);
  });

  it("applies the 8–20 rule to the first admin password", async () => {
    for (const [index, [password, fieldCode]] of (
      [
        ["abcde12", "FIELD_PASSWORD_LENGTH"],
        ["abcdefghij12345678901", "FIELD_PASSWORD_LENGTH"],
        ["abcdefgh", "FIELD_PASSWORD_COMPOSITION"],
        ["12345678", "FIELD_PASSWORD_COMPOSITION"],
      ] as const
    ).entries()) {
      const response = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/bootstrap",
        headers: { authorization: `Bearer ${token}` },
        payload: { ...payload, password },
        remoteAddress: `198.51.100.${index + 1}`,
      });
      expect(response.statusCode, password).toBe(422);
      expect(response.json().fieldErrors).toEqual({ password: fieldCode });
    }
    expect(await database.db.select().from(backofficeUsers)).toHaveLength(0);
  });

  it("creates the admin once without a cookie and audits only identifiers", async () => {
    try {
      const weak = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/bootstrap",
        headers: { authorization: `Bearer ${token}` },
        payload: { ...payload, password: "Admin-Lantern-82" },
        remoteAddress: "192.0.2.3",
      });
      expect(weak.statusCode).toBe(422);
      expect(weak.json().code).toBe("WEAK_PASSWORD");
      const created = await submit(app, "192.0.2.3");
      expect(created.statusCode).toBe(201);
      expect(created.headers["set-cookie"]).toBeUndefined();
      const { id } = created.json();
      expect(created.json()).toEqual({
        id: expect.any(String),
        email: payload.email.toLowerCase(),
        role: "admin",
      });
      const [user] = await database.db.select().from(backofficeUsers);
      expect(user).toMatchObject({ id, name: payload.name, mustChange: false, role: "admin" });
      expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
      expect(await verifyPassword(user!.passwordHash, payload.password)).toBe(true);
      const retry = await submit(app, "192.0.2.3");
      expect(retry.statusCode).toBe(404);
      expect(retry.json().code).toBe("NOT_FOUND");
      const events = await database.db.select().from(auditLog).where(eq(auditLog.actorId, id));
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        action: "admin.bootstrap.created",
        target: id,
        meta: { actor: "backoffice", role: "admin" },
      });
      expect(logs.length).toBeGreaterThan(0);
      const evidence = JSON.stringify(events) + logs.join("");
      for (const secret of [token, payload.password, user!.passwordHash]) {
        expect(evidence).not.toContain(secret);
      }
    } finally {
      await owner.db.delete(backofficeUserRoles);
      await owner.db.delete(backofficeUsers);
    }
  });

  it("serializes concurrent requests across two API instances", async () => {
    const responses = await Promise.all([submit(app, "192.0.2.4"), submit(second, "192.0.2.4")]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([201, 404]);
    const users = await database.db.select().from(backofficeUsers);
    expect(users).toHaveLength(1);
    const events = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.actorId, users[0]!.id));
    expect(events).toHaveLength(1);
  });
});
