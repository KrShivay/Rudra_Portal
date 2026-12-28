import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createAuthRepository } from "../src/modules/auth/repository.js";
import { backofficeRoles, backofficeUserRoles } from "../src/modules/roles/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { backofficeUsers } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales roles isolation: container runtime unavailable.");
}

function cookieFrom(res: { headers: Record<string, number | string | string[] | undefined> }) {
  const raw = res.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : typeof raw === "string" ? raw : undefined;
  return first ? first.split(";")[0]! : "";
}

describe.skipIf(!available)("Sales Portal Role Isolation in Admin/KYC/Support", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let adminCookie: string;
  let targetUserId: string;
  let salesRoleId: string;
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
    await database.db.insert(backofficeUsers).values({
      email: "sales-iso-admin@backoffice.example",
      name: "Isolation Admin",
      role: "admin",
      passwordHash,
      mustChange: false,
    });
    const [targetUser] = await database.db
      .insert(backofficeUsers)
      .values({
        email: "sales-iso-target@backoffice.example",
        name: "Isolation Target",
        role: "officer",
        passwordHash,
        mustChange: false,
      })
      .returning();
    targetUserId = targetUser!.id;

    const [salesRole] = await database.db
      .select({ id: backofficeRoles.id })
      .from(backofficeRoles)
      .where(eq(backofficeRoles.portal, "sales"))
      .limit(1);
    salesRoleId = salesRole!.id;

    redis = createRedis(config);
    await redis.connect();
    app = await buildApp(config, { database, redis });

    const loginRes = await app.inject({
      method: "POST",
      url: "/admin/auth/v1/login",
      headers: { origin, "x-requested-with": "admin" },
      payload: { email: "sales-iso-admin@backoffice.example", password: "FictionalPass!12345" },
    });
    adminCookie = cookieFrom(loginRes);
  });

  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await database?.close();
    await Promise.all([pg?.stop(), redisContainer?.stop()]);
  });

  it("lists seeded sales roles and refuses assigning a sales role to a back-office user", async () => {
    const listRes = await app.inject({
      method: "GET",
      url: "/admin/roles/v1/roles?portal=sales",
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
    });
    expect(listRes.statusCode).toBe(200);
    const names = (listRes.json().roles as Array<{ name: string }>).map((r) => r.name);
    expect(names).toEqual(["sales_executive", "sales_manager"]);

    const assignRes = await app.inject({
      method: "POST",
      url: `/admin/roles/v1/users/${targetUserId}/roles`,
      headers: { origin, "x-requested-with": "admin", cookie: adminCookie },
      payload: { roleId: salesRoleId },
    });
    expect(assignRes.statusCode).toBe(422);
    expect(assignRes.json().reason).toBe("ADMIN_ROLES_SALES_PORTAL_FORBIDDEN");
  });

  it("never grants back-office permissions from a sales role even if present in DB", async () => {
    await database.db
      .insert(backofficeUserRoles)
      .values({ userId: targetUserId, roleId: salesRoleId, status: "active" })
      .onConflictDoNothing();

    const authRepo = createAuthRepository(database.db);
    const found = await authRepo.findUser(targetUserId);
    expect(found).toBeDefined();
    expect(found!.permissions).toEqual([]);

    const authResult = await authRepo.authenticate(
      { ip: "127.0.0.1", requestId: "req-iso-1" },
      "FictionalPass!12345",
      { email: "sales-iso-target@backoffice.example" },
    );
    expect("user" in authResult && authResult.user).toBeTruthy();
    if ("user" in authResult && authResult.user) {
      expect(authResult.user.permissions).toEqual([]);
    }

    // Also verify kycOrigin is refused
    const kycResult = await authRepo.authenticate(
      { ip: "127.0.0.1", requestId: "req-iso-2" },
      "FictionalPass!12345",
      { email: "sales-iso-target@backoffice.example", kycOrigin: true },
    );
    expect(kycResult).toEqual({ reason: "FORBIDDEN" });

    // Clean up
    await database.db.execute(
      sql`DELETE FROM admin.backoffice_user_roles WHERE user_id = ${targetUserId}`,
    );
  });
});
