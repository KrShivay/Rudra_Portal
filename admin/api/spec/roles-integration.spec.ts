import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { desc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import { createAuthService } from "../src/modules/auth/service.js";
import { createDatabase } from "../src/platform/db.js";
import { auditLog, backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP admin roles integration: container runtime unavailable.");
}

function cookieFrom(res: { headers: Record<string, number | string | string[] | undefined> }) {
  const raw = res.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : typeof raw === "string" ? raw : undefined;
  return first ? first.split(";")[0]! : "";
}

describe.skipIf(!available)("Admin Roles & Responsibilities Integration (Postgres + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let adminCookie: string;
  let managerCookie: string;
  let scopedUserId: string;
  let scopedCookie: string;
  const origin = "https://admin.local";

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    redisContainer = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      LOG_LEVEL: "error" as const,
      ADMIN_WEB_ORIGIN: origin,
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    await migrate(database.db, {
      migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
    });
    const passwordHash = await hashPassword("FictionalPass!12345");
    const [adminUser] = await database.db
      .insert(backofficeUsers)
      .values({
        email: "roles-admin@backoffice.example",
        name: "Roles Admin",
        role: "admin",
        passwordHash,
        mustChange: false,
      })
      .returning();
    const [managerUser] = await database.db
      .insert(backofficeUsers)
      .values({
        email: "roles-manager@backoffice.example",
        name: "Roles Manager",
        role: "manager",
        passwordHash,
        mustChange: false,
      })
      .returning();
    const [scopedUser] = await database.db
      .insert(backofficeUsers)
      .values({
        email: "roles-scoped@backoffice.example",
        name: "Scoped Editor",
        role: "officer",
        passwordHash,
        mustChange: false,
      })
      .returning();
    scopedUserId = scopedUser!.id;

    // Re-run 0056 down + up after test users exist so backfill is exercised meaningfully.
    // Roll back 0065 first because sales.employees references admin.backoffice_roles.
    const down0065 = readFileSync(
      fileURLToPath(
        new URL("../../../bff/drizzle/down/0065_sales_schema_and_permissions.sql", import.meta.url),
      ),
      "utf8",
    );
    const up0065 = readFileSync(
      fileURLToPath(
        new URL("../../../bff/drizzle/0065_sales_schema_and_permissions.sql", import.meta.url),
      ),
      "utf8",
    );
    const downSql = readFileSync(
      fileURLToPath(
        new URL("../../../bff/drizzle/down/0056_roles_responsibilities.sql", import.meta.url),
      ),
      "utf8",
    );
    const upSql = readFileSync(
      fileURLToPath(
        new URL("../../../bff/drizzle/0056_roles_responsibilities.sql", import.meta.url),
      ),
      "utf8",
    );
    await database.db.execute(sql.raw(down0065));
    await database.db.execute(sql.raw(downSql));
    await database.db.execute(sql.raw(upSql));
    await database.db.execute(sql.raw(up0065));

    redis = createRedis(config);
    await redis.connect();
    app = await buildApp(config, { database, redis });

    // Register a test-only scoped route using requirePermission(perm, scopeFrom)
    const testAuth = createAuthService(
      createAuthRepository(database.db),
      createSessionStore(redis, config),
    );
    app.put(
      "/test-scoped/options/:key",
      {
        preHandler: testAuth.requirePermission(
          "admin.sdk-options.edit",
          (req) => (req.params as { key?: string }).key,
        ),
      },
      async (req) => ({ ok: true, key: (req.params as { key: string }).key }),
    );

    const adminLogin = await app.inject({
      method: "POST",
      url: "/admin/auth/v1/login",
      headers: { origin, "x-requested-with": "admin" },
      payload: { email: adminUser!.email, password: "FictionalPass!12345" },
    });
    expect(adminLogin.statusCode, adminLogin.body).toBe(200);
    adminCookie = cookieFrom(adminLogin);
    const adminBody = adminLogin.json();
    expect(
      adminBody.permissions.some(
        (p: { permission: string }) => p.permission === "admin.roles.manage",
      ),
    ).toBe(true);

    const mgrLogin = await app.inject({
      method: "POST",
      url: "/admin/auth/v1/login",
      headers: { origin, "x-requested-with": "admin" },
      payload: { email: managerUser!.email, password: "FictionalPass!12345" },
    });
    expect(mgrLogin.statusCode).toBe(200);
    managerCookie = cookieFrom(mgrLogin);

    const scopedLogin = await app.inject({
      method: "POST",
      url: "/admin/auth/v1/login",
      headers: { origin, "x-requested-with": "admin" },
      payload: { email: scopedUser!.email, password: "FictionalPass!12345" },
    });
    expect(scopedLogin.statusCode).toBe(200);
    scopedCookie = cookieFrom(scopedLogin);
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await redisContainer?.stop();
    await pg?.stop();
  });

  it("enforces admin.roles.manage, system role immutability, scoped permissions, no-escalation, audit, and down migration", async () => {
    // 1. Manager cannot access /admin/roles/v1/roles
    const mgrRes = await app.inject({
      method: "GET",
      url: "/admin/roles/v1/roles",
      headers: { origin, cookie: managerCookie },
    });
    expect(mgrRes.statusCode).toBe(403);

    // 2. System roles are seeded and immutable
    const rolesRes = await app.inject({
      method: "GET",
      url: "/admin/roles/v1/roles?portal=admin",
      headers: { origin, cookie: adminCookie },
    });
    expect(rolesRes.statusCode).toBe(200);
    const adminRole = rolesRes.json().roles.find((r: { name: string }) => r.name === "admin");
    expect(adminRole.isSystem).toBe(true);

    const disableSystemRes = await app.inject({
      method: "PATCH",
      url: `/admin/roles/v1/roles/${adminRole.id}`,
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
      payload: { status: "disabled" },
    });
    expect(disableSystemRes.statusCode).toBe(409);

    // 3. Create scoped responsibility & custom role for business_type option list + admin.roles.manage
    const createResp = await app.inject({
      method: "POST",
      url: "/admin/roles/v1/responsibilities",
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
      payload: {
        name: "Business type upkeep",
        description: "Edit business_type option list only",
        permissions: [
          { permission: "admin.sdk-options.edit", scopes: ["business_type"] },
          { permission: "admin.roles.manage", scopes: null },
        ],
      },
    });
    expect(createResp.statusCode).toBe(201);
    const respId = createResp.json().id;

    const createRole = await app.inject({
      method: "POST",
      url: "/admin/roles/v1/roles",
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
      payload: {
        portal: "admin",
        name: "Options editor",
        description: "Scoped option list editor",
        responsibilityIds: [respId],
      },
    });
    expect(createRole.statusCode).toBe(201);
    const customRoleId = createRole.json().id;

    // 4. Assign custom role to scopedUserId
    const assignRes = await app.inject({
      method: "POST",
      url: `/admin/roles/v1/users/${scopedUserId}/roles`,
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
      payload: { roleId: customRoleId },
    });
    expect(assignRes.statusCode).toBe(200);

    // 5. Verify /admin/auth/v1/me returns merged permissions with scopes
    const meRes = await app.inject({
      method: "GET",
      url: "/admin/auth/v1/me",
      headers: { origin, cookie: scopedCookie },
    });
    expect(meRes.statusCode).toBe(200);
    const optPerm = meRes
      .json()
      .permissions.find((p: { permission: string }) => p.permission === "admin.sdk-options.edit");
    expect(optPerm).toEqual({ permission: "admin.sdk-options.edit", scopes: ["business_type"] });

    // 6. Scoped route: allowed for business_type, forbidden for business_potential
    const allowedOpt = await app.inject({
      method: "PUT",
      url: "/test-scoped/options/business_type",
      headers: { origin, "x-requested-with": "admin", cookie: scopedCookie },
    });
    expect(allowedOpt.statusCode).toBe(200);

    const deniedOpt = await app.inject({
      method: "PUT",
      url: "/test-scoped/options/business_potential",
      headers: { origin, "x-requested-with": "admin", cookie: scopedCookie },
    });
    expect(deniedOpt.statusCode).toBe(403);

    // 7. No-escalation: scopedUser cannot grant business_potential or unscoped admin.sdk-options.edit
    const escalateScope = await app.inject({
      method: "POST",
      url: "/admin/roles/v1/responsibilities",
      headers: { origin, "x-requested-with": "admin", cookie: scopedCookie },
      payload: {
        name: "Escalated list",
        permissions: [{ permission: "admin.sdk-options.edit", scopes: ["business_potential"] }],
      },
    });
    expect(escalateScope.statusCode).toBe(403);

    const escalateUnscoped = await app.inject({
      method: "POST",
      url: "/admin/roles/v1/responsibilities",
      headers: { origin, "x-requested-with": "admin", cookie: scopedCookie },
      payload: {
        name: "Escalated unscoped",
        permissions: [{ permission: "admin.sdk-options.edit", scopes: null }],
      },
    });
    expect(escalateUnscoped.statusCode).toBe(403);

    // 8. Role-wise employees & who-can lookup
    const empRes = await app.inject({
      method: "GET",
      url: `/admin/roles/v1/roles/${customRoleId}/employees`,
      headers: { origin, cookie: adminCookie },
    });
    expect(empRes.statusCode).toBe(200);
    expect(empRes.json().employees.map((e: { userId: string }) => e.userId)).toContain(
      scopedUserId,
    );

    const whoCanRes = await app.inject({
      method: "GET",
      url: "/admin/roles/v1/who-can?permission=admin.sdk-options.edit&scope=business_type",
      headers: { origin, cookie: adminCookie },
    });
    expect(whoCanRes.statusCode).toBe(200);
    expect(whoCanRes.json().users.map((u: { userId: string }) => u.userId)).toContain(scopedUserId);

    // 9. Disable custom role & revoke user role (status change, audit rows with before/after)
    const revokeRes = await app.inject({
      method: "POST",
      url: `/admin/roles/v1/users/${scopedUserId}/roles/${customRoleId}/revoke`,
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
    });
    expect(revokeRes.statusCode).toBe(200);
    expect(revokeRes.json().status).toBe("revoked");

    const disableRes = await app.inject({
      method: "PATCH",
      url: `/admin/roles/v1/roles/${customRoleId}`,
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
      payload: { status: "disabled" },
    });
    expect(disableRes.statusCode).toBe(200);
    expect(disableRes.json().status).toBe("disabled");

    const auditRows = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "admin.roles.role.create"))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]!.meta).toMatchObject({
      before: null,
      after: { id: customRoleId, name: "Options editor" },
    });

    // 10. Down migration cleanly drops the 5 tables (after rolling back dependent 0065)
    const down0065 = readFileSync(
      fileURLToPath(
        new URL("../../../bff/drizzle/down/0065_sales_schema_and_permissions.sql", import.meta.url),
      ),
      "utf8",
    );
    const downSql = readFileSync(
      fileURLToPath(
        new URL("../../../bff/drizzle/down/0056_roles_responsibilities.sql", import.meta.url),
      ),
      "utf8",
    );
    await database.db.execute(sql.raw(down0065));
    await database.db.execute(sql.raw(downSql));
    const checkTables = await database.db.execute(sql`
      SELECT count(*)::int AS cnt
      FROM information_schema.tables
      WHERE table_schema = 'admin'
        AND table_name IN (
          'backoffice_roles',
          'backoffice_responsibilities',
          'backoffice_responsibility_permissions',
          'backoffice_role_responsibilities',
          'backoffice_user_roles'
        )
    `);
    expect((checkTables[0] as { cnt: number }).cnt).toBe(0);
  });
});
