import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, desc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { appRefreshTokens } from "../src/modules/agents/app-device-schema.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  auditLog,
  backofficeUsers,
  entitlements,
  serviceCatalogue,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { hashPassword } from "@rd/server-kit/password";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("ONB-2 C admin integration requires Docker in CI");
  available = false;
  console.warn("SKIP onb2-c admin integration: Docker/container runtime is unavailable.");
}

const config = { ...testConfig(), DATA_KEY_V2: "92".repeat(32) };
const csrf = { origin: config.ADMIN_WEB_ORIGIN, "x-requested-with": "admin" };
const fakePassword = "Fictional-staff-password!42";

function cookieOf(response: {
  headers: { [name: string]: string | string[] | number | undefined };
}) {
  return String(response.headers["set-cookie"]).split(";")[0]!;
}

describe.skipIf(!available)("ONB-2 C admin API (suspend/restore & service switch)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let adminUrl: string;
  let adminDb: Database;
  let migratorDb: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const migratorUrl = pg.getConnectionUri();
    const parsed = new URL(migratorUrl);
    const adminPgUrl = `postgres://admin_app:fake-admin@${parsed.hostname}:${parsed.port}${parsed.pathname}`;
    adminUrl = adminPgUrl;

    const conn = postgres(migratorUrl, { max: 1 });
    try {
      migratorDb = createDatabase({ ...config, DATABASE_URL: migratorUrl });
      await migrate(migratorDb.db, {
        migrationsFolder: new URL("../../../bff/drizzle", import.meta.url).pathname,
      });
      await conn`CREATE ROLE admin_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-admin'`;
      await conn`CREATE ROLE app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-portal'`;
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await conn
          .unsafe(await readFile(new URL(`../../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await conn.end();
    }

    adminDb = createDatabase({ ...config, DATABASE_URL: adminPgUrl });
    redis = createRedis({
      ...config,
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    });
    await redis.connect();
    app = await buildApp(
      { ...config, DATABASE_URL: adminPgUrl, REDIS_URL: redis.options.host ?? "" },
      {
        database: adminDb,
        redis,
        outboxDispatcher: async () => ({ sms: "sent" as const, email: "none" as const }),
      },
    );
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await adminDb?.close();
    await migratorDb?.close();
    await redisContainer?.stop();
    await pg?.stop();
  });

  beforeEach(async () => {
    await migratorDb.db.execute(
      `TRUNCATE public.app_refresh_tokens, public.app_devices, public.entitlements, public.agent_credentials, public.agents, admin.backoffice_users RESTART IDENTITY CASCADE`,
    );
    await migratorDb.db.update(serviceCatalogue).set({ enabled: true });
    await redis.flushall();
  });

  async function loginAs(role: "admin" | "manager" | "officer" | "support") {
    const email = `${role}@example.com`;
    const passwordHash = await hashPassword(fakePassword);
    await adminDb.db.insert(backofficeUsers).values({
      email,
      name: `${role} user`,
      role,
      passwordHash,
      mustChange: false,
    });
    const res = await app.inject({
      method: "POST",
      url: "/admin/auth/v1/login",
      headers: csrf,
      payload: { email, password: fakePassword },
    });
    expect(res.statusCode).toBe(200);
    return cookieOf(res);
  }

  async function seedAgent(status: "active" | "suspended" | "approved" | "applied" | "closed") {
    const id = randomUUID();
    const mobile = `9${Math.floor(100000000 + Math.random() * 899999999)}`;
    await migratorDb.db.insert(agents).values({ id, mobile, name: "Agent One", status });
    await migratorDb.db.insert(agentCredentials).values({
      agentId: id,
      passwordHash: "hash",
      generation: 3,
    });
    return { id, mobile };
  }

  it("suspends an active agent, revokes refresh tokens, increments generation, and audits", async () => {
    const adminCookie = await loginAs("admin");
    const { id } = await seedAgent("active");
    const deviceId = randomUUID();
    await migratorDb.db.execute(
      `INSERT INTO public.app_devices (id, agent_id, install_id, model, app_version, public_key, status, bound_at, last_seen_at)
       VALUES ('${deviceId}', '${id}', 'install-1', 'Pixel', '1.0.0', 'pub-key', 'active', now(), now())`,
    );
    await migratorDb.db.execute(
      `INSERT INTO public.app_refresh_tokens (family_id, agent_id, device_id, generation, token_hash, status, expires_at)
       VALUES ('${randomUUID()}', '${id}', '${deviceId}', 3, 'hash-${randomUUID()}', 'active', now() + interval '1 day')`,
    );

    const badReason = await app.inject({
      method: "POST",
      url: `/admin/agents/v1/${id}/suspend`,
      headers: { ...csrf, cookie: adminCookie },
      payload: { reason: "x" },
    });
    expect(badReason.statusCode).toBe(422);

    const res = await app.inject({
      method: "POST",
      url: `/admin/agents/v1/${id}/suspend`,
      headers: { ...csrf, cookie: adminCookie },
      payload: { reason: "Suspected fraud investigation" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });

    const [agent] = await adminDb.db.select().from(agents).where(eq(agents.id, id));
    expect(agent?.status).toBe("suspended");
    const [cred] = await adminDb.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, id));
    expect(cred?.generation).toBe(4);
    const [token] = await migratorDb.db
      .select()
      .from(appRefreshTokens)
      .where(eq(appRefreshTokens.deviceId, deviceId));
    expect(token?.status).toBe("revoked");
    expect(token?.revokedReason).toBe("admin");

    const [audit] = await adminDb.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, id), eq(auditLog.action, "admin.agent.suspend")))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect((audit?.meta as { reason?: string })?.reason).toBe("Suspected fraud investigation");
  });

  it("restores only suspended agents and enforces permissions", async () => {
    const adminCookie = await loginAs("admin");
    const managerCookie = await loginAs("manager");
    const { id: activeId } = await seedAgent("active");
    const { id: suspendedId } = await seedAgent("suspended");
    const { id: closedId } = await seedAgent("closed");
    const { id: appliedId } = await seedAgent("applied");

    // Manager lacks admin.agents.status.manage
    const forbiddenSuspend = await app.inject({
      method: "POST",
      url: `/admin/agents/v1/${activeId}/suspend`,
      headers: { ...csrf, cookie: managerCookie },
      payload: { reason: "Attempt by manager" },
    });
    expect(forbiddenSuspend.statusCode).toBe(403);

    const forbiddenRestore = await app.inject({
      method: "POST",
      url: `/admin/agents/v1/${suspendedId}/restore`,
      headers: { ...csrf, cookie: managerCookie },
      payload: { reason: "Attempt by manager" },
    });
    expect(forbiddenRestore.statusCode).toBe(403);

    // Cannot restore non-suspended agents
    for (const nonSuspendedId of [activeId, closedId, appliedId]) {
      const badRestore = await app.inject({
        method: "POST",
        url: `/admin/agents/v1/${nonSuspendedId}/restore`,
        headers: { ...csrf, cookie: adminCookie },
        payload: { reason: "Invalid restore" },
      });
      expect(badRestore.statusCode).toBe(409);
      expect(badRestore.json().code).toBe("INVALID_AGENT_STATUS");
    }

    // Restore suspended agent
    const okRestore = await app.inject({
      method: "POST",
      url: `/admin/agents/v1/${suspendedId}/restore`,
      headers: { ...csrf, cookie: adminCookie },
      payload: { reason: "Cleared after review" },
    });
    expect(okRestore.statusCode).toBe(200);
    const [restored] = await adminDb.db.select().from(agents).where(eq(agents.id, suspendedId));
    expect(restored?.status).toBe("active");
    const [cred] = await adminDb.db
      .select()
      .from(agentCredentials)
      .where(eq(agentCredentials.agentId, suspendedId));
    expect(cred?.generation).toBe(3);

    const [audit] = await adminDb.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, suspendedId), eq(auditLog.action, "admin.agent.restore")))
      .limit(1);
    expect((audit?.meta as { reason?: string })?.reason).toBe("Cleared after review");
  });

  it("toggles service_catalogue, switches selected agents atomically, keeps entitlement rows, and blocks DELETE for admin_app", async () => {
    const adminCookie = await loginAs("admin");
    const managerCookie = await loginAs("manager");
    const { id: a1 } = await seedAgent("active");
    const { id: a2 } = await seedAgent("active");

    // Global service switch
    const listRes = await app.inject({
      method: "GET",
      url: "/admin/services/v1",
      headers: { cookie: adminCookie },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json()).toHaveLength(10);

    const toggleOff = await app.inject({
      method: "PUT",
      url: "/admin/services/v1/upi",
      headers: { ...csrf, cookie: adminCookie },
      payload: { enabled: false, reason: "NPCI maintenance window" },
    });
    expect(toggleOff.statusCode).toBe(200);
    expect(toggleOff.json().enabled).toBe(false);

    // Selected agents switch: unknown ID fails atomically (nothing half-applied)
    const missingId = randomUUID();
    const badBulk = await app.inject({
      method: "POST",
      url: "/admin/services/v1/bbps/agents",
      headers: { ...csrf, cookie: adminCookie },
      payload: {
        agentIds: [a1, missingId],
        enabled: true,
        reason: "Enable BBPS",
      },
    });
    expect(badBulk.statusCode).toBe(404);
    expect(badBulk.json().unknownIds).toEqual([missingId]);
    const rowsAfterFail = await adminDb.db
      .select()
      .from(entitlements)
      .where(eq(entitlements.agentId, a1));
    expect(rowsAfterFail).toHaveLength(0);

    // Selected agents switch: succeeds and audits per agent
    const okBulk = await app.inject({
      method: "POST",
      url: "/admin/services/v1/bbps/agents",
      headers: { ...csrf, cookie: adminCookie },
      payload: {
        agentIds: [a1, a2],
        enabled: true,
        reason: "Enable BBPS for batch",
      },
    });
    expect(okBulk.statusCode).toBe(200);
    expect(okBulk.json()).toEqual({ ok: true, count: 2 });

    const audits = await adminDb.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "admin.service.agent_switch"));
    expect(audits).toHaveLength(2);
    expect(
      audits.every((a) => (a.meta as { reason?: string })?.reason === "Enable BBPS for batch"),
    ).toBe(true);

    // replaceEntitlements keeps rows (sets enabled = false instead of DELETE)
    const replace1 = await app.inject({
      method: "PUT",
      url: `/admin/agents/v1/${a1}/entitlements`,
      headers: { ...csrf, cookie: managerCookie },
      payload: { services: ["bbps", "recharge"] },
    });
    expect(replace1.statusCode).toBe(200);
    const replace2 = await app.inject({
      method: "PUT",
      url: `/admin/agents/v1/${a1}/entitlements`,
      headers: { ...csrf, cookie: managerCookie },
      payload: { services: ["recharge"] },
    });
    expect(replace2.statusCode).toBe(200);

    const a1Entitlements = await adminDb.db
      .select()
      .from(entitlements)
      .where(eq(entitlements.agentId, a1));
    expect(a1Entitlements).toHaveLength(2);
    expect(a1Entitlements.find((r) => r.serviceCode === "bbps")?.enabled).toBe(false);
    expect(a1Entitlements.find((r) => r.serviceCode === "recharge")?.enabled).toBe(true);

    // Verify admin_app role cannot DELETE from public.entitlements
    const adminPg = postgres(adminUrl, { max: 1 });
    try {
      await expect(adminPg`DELETE FROM public.entitlements WHERE agent_id = ${a1}`).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await adminPg.end();
    }
  });
});
