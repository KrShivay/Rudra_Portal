import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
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
import { createDatabase } from "../src/platform/db.js";
import {
  backofficeUsers,
  salesEmployees,
  salesLeadEvents,
  salesLeads,
  salesLevels,
} from "../src/platform/db-schema.js";
import { backofficeRoles } from "../src/modules/roles/schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales leads admin integration: container runtime unavailable.");
}

function cookieFrom(res: { headers: Record<string, number | string | string[] | undefined> }) {
  const raw = res.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : typeof raw === "string" ? raw : undefined;
  return first ? first.split(";")[0]! : "";
}

describe.skipIf(!available)(
  "SALES-11 Admin Deactivation Lead Transfer & Lead Options (Postgres as admin_app)",
  () => {
    let pg: StartedPostgreSqlContainer;
    let redisContainer: StartedTestContainer;
    let ownerDb: ReturnType<typeof createDatabase>;
    let adminDb: ReturnType<typeof createDatabase>;
    let redis: ReturnType<typeof createRedis>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let adminCookie: string;
    let supportCookie: string;
    let topEmpId: string;
    let empLeavingId: string;
    let empNewOwnerId: string;
    const origin = "https://admin.local";

    beforeAll(async () => {
      pg = await new PostgreSqlContainer("postgres:16").start();
      redisContainer = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
      const baseUrl = pg.getConnectionUri();
      const ownerConfig = {
        ...testConfig(),
        LOG_LEVEL: "error" as const,
        ADMIN_WEB_ORIGIN: origin,
        DATABASE_URL: baseUrl,
        REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
      };
      ownerDb = createDatabase(ownerConfig);
      await migrate(ownerDb.db, {
        migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
      });

      const setup = postgres(baseUrl, { max: 1 });
      try {
        await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-admin-leads'`;
        await setup
          .unsafe(
            await readFile(
              new URL("../../../deploy/sql/admin-runtime-grants.sql", import.meta.url),
              "utf8",
            ),
          )
          .simple();
      } finally {
        await setup.end();
      }

      const adminUrl = new URL(baseUrl);
      adminUrl.username = "admin_app";
      adminUrl.password = "fake-admin-leads";
      adminDb = createDatabase({ ...ownerConfig, DATABASE_URL: adminUrl.href });
      redis = createRedis(ownerConfig);
      await redis.connect();
      app = await buildApp(
        { ...ownerConfig, DATABASE_URL: adminUrl.href },
        { database: adminDb, redis },
      );

      const pwHash = await hashPassword("Password123!");
      await ownerDb.db.insert(backofficeUsers).values([
        {
          email: "admin-leads@example.com",
          name: "Admin",
          role: "admin",
          passwordHash: pwHash,
          mustChange: false,
        },
        {
          email: "support-leads@example.com",
          name: "Support",
          role: "support",
          passwordHash: pwHash,
          mustChange: false,
        },
      ]);

      const loginAdmin = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/login",
        headers: { origin, "x-requested-with": "admin" },
        payload: { email: "admin-leads@example.com", password: "Password123!" },
      });
      expect(loginAdmin.statusCode).toBe(200);
      adminCookie = cookieFrom(loginAdmin);

      const loginSupport = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/login",
        headers: { origin, "x-requested-with": "admin" },
        payload: { email: "support-leads@example.com", password: "Password123!" },
      });
      expect(loginSupport.statusCode).toBe(200);
      supportCookie = cookieFrom(loginSupport);

      const roles = await ownerDb.db.select().from(backofficeRoles);
      const salesExecRoleId = roles.find((r) => r.name === "sales_executive")!.id;
      const salesMgrRoleId = roles.find((r) => r.name === "sales_manager")!.id;
      const levels = await ownerDb.db.select().from(salesLevels);
      const topLevelId = levels.find((l) => l.rank === 1)!.id;
      const zonalLevelId = levels.find((l) => l.rank === 2)!.id;

      const empBase = {
        dateOfJoining: "2026-01-01",
        workAddress: "HQ",
        workCity: "Mumbai",
        workPincode: "400001",
      };

      const [top] = await ownerDb.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          employeeCode: "TOP01",
          fullName: "Top",
          mobile: "9911000001",
          email: "top@example.com",
          levelId: topLevelId,
          roleId: salesMgrRoleId,
          managerId: null,
        })
        .returning();
      topEmpId = top!.id;

      const [leaving] = await ownerDb.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          employeeCode: "LEAVE01",
          fullName: "Leaving",
          mobile: "9911000002",
          email: "leaving@example.com",
          levelId: zonalLevelId,
          roleId: salesExecRoleId,
          managerId: topEmpId,
          zone: "West",
        })
        .returning();
      empLeavingId = leaving!.id;

      const [newOwner] = await ownerDb.db
        .insert(salesEmployees)
        .values({
          ...empBase,
          employeeCode: "KEEP01",
          fullName: "Keeper",
          mobile: "9911000003",
          email: "keeper@example.com",
          levelId: zonalLevelId,
          roleId: salesExecRoleId,
          managerId: topEmpId,
          zone: "West",
        })
        .returning();
      empNewOwnerId = newOwner!.id;
    }, 120_000);

    afterAll(async () => {
      await app?.close();
      if (redis?.status === "ready") await redis.quit();
      await Promise.all([adminDb?.close(), ownerDb?.close()]);
      await Promise.all([redisContainer?.stop(), pg?.stop()]);
    });

    it("transfers open leads on employee deactivation and records deactivation_transfer events", async () => {
      // Seed an sdk_client and sdk_file for the lead FK.
      const rawUrl = pg.getConnectionUri();
      const raw = postgres(rawUrl, { max: 1 });
      const clientId = randomUUID();
      const fileId1 = randomUUID();
      const fileId2 = randomUUID();
      try {
        await raw`
          INSERT INTO public.sdk_clients (id, tenant, name, client_id, secret_hash, status)
          VALUES (${clientId}, 'rudrapay-default', 'Sales', 'test-sales', '', 'disabled')
        `;
        await raw`
          INSERT INTO public.sdk_files (id, client_id, subject, sha256, mime, size, storage_ref, status)
          VALUES
            (${fileId1}, ${clientId}, ${empLeavingId}, 'h1', 'image/jpeg', 10, 'ref1', 'attached'),
            (${fileId2}, ${clientId}, ${empLeavingId}, 'h2', 'image/jpeg', 10, 'ref2', 'attached')
        `;
      } finally {
        await raw.end();
      }

      const [openLead] = await ownerDb.db
        .insert(salesLeads)
        .values({
          customerType: "merchant",
          outcome: "prospect",
          status: "new",
          customerName: "Open Customer",
          shopName: "Open Shop",
          rmn: "9877777771",
          shopPhotoFileId: fileId1,
          latitude: 19.07,
          longitude: 72.87,
          accuracyM: 10,
          locationFixAt: new Date(),
          shopAddress: "1 Road",
          pincode: "400001",
          city: "Mumbai",
          district: "Mumbai",
          state: "Maharashtra",
          businessType: "kirana",
          businessPotential: "high",
          nextVisitAt: new Date(Date.now() + 86_400_000),
          ownerEmployeeId: empLeavingId,
          createdByEmployeeId: empLeavingId,
          idempotencyKey: randomUUID(),
          requestHash: "h1",
        })
        .returning();

      const [closedLead] = await ownerDb.db
        .insert(salesLeads)
        .values({
          customerType: "merchant",
          outcome: "not_interested",
          status: "not_interested",
          customerName: "Closed Customer",
          shopName: "Closed Shop",
          rmn: "9877777772",
          shopPhotoFileId: fileId2,
          latitude: 19.07,
          longitude: 72.87,
          accuracyM: 10,
          locationFixAt: new Date(),
          shopAddress: "2 Road",
          pincode: "400001",
          city: "Mumbai",
          district: "Mumbai",
          state: "Maharashtra",
          businessType: "kirana",
          businessPotential: "low",
          remarks: "Not interested",
          ownerEmployeeId: empLeavingId,
          createdByEmployeeId: empLeavingId,
          idempotencyKey: randomUUID(),
          requestHash: "h2",
        })
        .returning();

      // Deactivating without newOwnerId is refused.
      const missingOwner = await app.inject({
        method: "POST",
        url: `/admin/employees/v1/${empLeavingId}/deactivate`,
        headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
        payload: {
          lastWorkingDate: "2026-12-28",
          expectedVersion: 1,
          reason: "Resigned",
        },
      });
      expect(missingOwner.statusCode).toBe(422);

      // Deactivating with newOwnerId transfers open lead, leaves closed lead, and records history.
      const ok = await app.inject({
        method: "POST",
        url: `/admin/employees/v1/${empLeavingId}/deactivate`,
        headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
        payload: {
          lastWorkingDate: "2026-12-28",
          newOwnerId: empNewOwnerId,
          expectedVersion: 1,
          reason: "Resigned",
        },
      });
      expect(ok.statusCode).toBe(200);

      const [openAfter] = await ownerDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, openLead!.id));
      expect(openAfter?.ownerEmployeeId).toBe(empNewOwnerId);

      const [closedAfter] = await ownerDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, closedLead!.id));
      expect(closedAfter?.ownerEmployeeId).toBe(empLeavingId);

      const events = await ownerDb.db
        .select()
        .from(salesLeadEvents)
        .where(eq(salesLeadEvents.leadId, openLead!.id));
      expect(events).toHaveLength(1);
      expect(events[0]?.eventType).toBe("deactivation_transfer");
      expect(events[0]?.fromOwnerId).toBe(empLeavingId);
      expect(events[0]?.toOwnerId).toBe(empNewOwnerId);
    });

    it("manages lead dropdown lists in admin with history and permissions", async () => {
      // Support user lacks admin.sdk-options.edit.
      const forbidden = await app.inject({
        method: "GET",
        url: "/admin/lead-options/v1",
        headers: { cookie: supportCookie, origin },
      });
      expect(forbidden.statusCode).toBe(403);

      // List all.
      const listRes = await app.inject({
        method: "GET",
        url: "/admin/lead-options/v1",
        headers: { cookie: adminCookie, origin },
      });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().lists).toHaveLength(6);
      const outcomes = listRes
        .json()
        .lists.find((l: { key: string }) => l.key === "overdueCallOutcomeData");
      const promise = outcomes.items.find((i: { value: string }) => i.value === "promise_to_pay");
      expect(promise.requiresNextDate).toBe(true);
      for (const [payload, expected] of [
        [{ labelEn: "Promised" }, true],
        [{ requiresNextDate: false }, false],
      ] as const) {
        const changed = await app.inject({
          method: "PATCH",
          url: `/admin/lead-options/v1/overdueCallOutcomeData/items/${promise.id}`,
          headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
          payload: { ...payload, reason: "Owner edit" },
        });
        expect(changed.statusCode).toBe(200);
        expect(changed.json().requiresNextDate).toBe(expected);
      }

      // Add item.
      const addRes = await app.inject({
        method: "POST",
        url: "/admin/lead-options/v1/businessTypeData/items",
        headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
        payload: {
          value: "hardware",
          labelEn: "Hardware Store",
          labelHi: "हार्डवेयर स्टोर",
          reason: "New category",
        },
      });
      expect(addRes.statusCode).toBe(201);
      expect(addRes.json().requiresNextDate).toBe(false);
      const itemId = addRes.json().id;

      // Rename item.
      const renameRes = await app.inject({
        method: "PATCH",
        url: `/admin/lead-options/v1/businessTypeData/items/${itemId}`,
        headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
        payload: {
          labelEn: "Hardware & Tools",
          reason: "Clarify label",
        },
      });
      expect(renameRes.statusCode).toBe(200);
      expect(renameRes.json().labelEn).toBe("Hardware & Tools");

      // Switch off (disable).
      const disableRes = await app.inject({
        method: "PATCH",
        url: `/admin/lead-options/v1/businessTypeData/items/${itemId}`,
        headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
        payload: {
          status: "disabled",
          reason: "Retired",
        },
      });
      expect(disableRes.statusCode).toBe(200);
      expect(disableRes.json().status).toBe("disabled");

      // History recorded.
      const histRes = await app.inject({
        method: "GET",
        url: "/admin/lead-options/v1/businessTypeData/history",
        headers: { cookie: adminCookie, origin },
      });
      expect(histRes.statusCode).toBe(200);
      expect(histRes.json().items.length).toBeGreaterThanOrEqual(3);
    });

    it("prevents an inactive employee from owning a new open lead under parallel deactivation", async () => {
      const roles = await ownerDb.db.select().from(backofficeRoles);
      const salesExecRoleId = roles.find((r) => r.name === "sales_executive")!.id;
      const levels = await ownerDb.db.select().from(salesLevels);
      const zonalLevelId = levels.find((l) => l.rank === 2)!.id;

      const [racer] = await ownerDb.db
        .insert(salesEmployees)
        .values({
          employeeCode: "RACE01",
          fullName: "Racer",
          mobile: "9911000099",
          email: "racer@example.com",
          levelId: zonalLevelId,
          roleId: salesExecRoleId,
          managerId: topEmpId,
          zone: "West",
          dateOfJoining: "2026-01-01",
          workAddress: "HQ",
          workCity: "Mumbai",
          workPincode: "400001",
        })
        .returning();

      const raw = postgres(pg.getConnectionUri(), { max: 1 });
      const fileId = randomUUID();
      try {
        const rows = await raw<Array<{ id: string }>>`SELECT id FROM public.sdk_clients LIMIT 1`;
        const clientId = rows[0]!.id;
        await raw`
          INSERT INTO public.sdk_files (id, client_id, subject, sha256, mime, size, storage_ref, status)
          VALUES (${fileId}, ${clientId}, ${racer!.id}, 'hr', 'image/jpeg', 10, 'refr', 'attached')
        `;
      } finally {
        await raw.end();
      }

      const [deactRes, createOutcome] = await Promise.all([
        app.inject({
          method: "POST",
          url: `/admin/employees/v1/${racer!.id}/deactivate`,
          headers: { cookie: adminCookie, origin, "x-requested-with": "admin" },
          payload: {
            lastWorkingDate: "2026-12-28",
            newOwnerId: empNewOwnerId,
            expectedVersion: 1,
            reason: "Race test",
          },
        }),
        ownerDb.db.transaction(async (tx) => {
          const [emp] = await tx
            .select({ id: salesEmployees.id, status: salesEmployees.status })
            .from(salesEmployees)
            .where(eq(salesEmployees.id, racer!.id))
            .for("update");
          if (!emp || emp.status !== "active") return "refused_inactive";
          await tx.insert(salesLeads).values({
            customerType: "merchant",
            outcome: "onboarding",
            status: "new",
            customerName: "Race Lead",
            shopName: "Race Shop",
            rmn: "9899999901",
            shopPhotoFileId: fileId,
            latitude: 19.07,
            longitude: 72.87,
            accuracyM: 10,
            locationFixAt: new Date(),
            shopAddress: "Race Road",
            pincode: "400001",
            city: "Mumbai",
            district: "Mumbai",
            state: "Maharashtra",
            businessType: "kirana",
            businessPotential: "high",
            ownerEmployeeId: racer!.id,
            createdByEmployeeId: racer!.id,
            idempotencyKey: randomUUID(),
            requestHash: "hrace",
          });
          return "created";
        }),
      ]);

      expect(deactRes.statusCode).toBe(200);
      expect(["created", "refused_inactive"]).toContain(createOutcome);

      // Either the lead was refused, or it was created before deactivation and transferred to empNewOwnerId.
      const racerOpenLeads = await ownerDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.ownerEmployeeId, racer!.id));
      expect(racerOpenLeads).toHaveLength(0);
    });
  },
);
