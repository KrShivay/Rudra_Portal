import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../src/platform/db.js";
import {
  salesEmployeeHistory,
  salesEmployees,
  salesLevelHistory,
  salesLevels,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales schema integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));

describe.skipIf(!available)("Sales Schema, Constraints, Migrations & Grants (Postgres)", () => {
  let pg: StartedPostgreSqlContainer;
  let owner: ReturnType<typeof createDatabase>;
  let appDb: ReturnType<typeof createDatabase>;
  let adminDb: ReturnType<typeof createDatabase>;
  let baseUrl: string;
  let salesExecRoleId: string;
  let adminRoleId: string;
  let topLevelId: string;
  let zonalLevelId: string;
  let stateLevelId: string;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    baseUrl = pg.getConnectionUri();
    const config = { ...testConfig(), DATABASE_URL: baseUrl };
    owner = createDatabase(config);

    const setup = postgres(baseUrl, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fake-sales-app'`;
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-sales-admin'`;
      await setup`CREATE DATABASE existing_0064`;

      // Empty DB migration up to latest (0065)
      await migrate(owner.db, { migrationsFolder: drizzleDir });

      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await setup
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await setup.end();
    }

    function asRole(username: string, password: string) {
      const url = new URL(baseUrl);
      url.username = username;
      url.password = password;
      return createDatabase({ ...config, DATABASE_URL: url.href });
    }
    appDb = asRole("app", "fake-sales-app");
    adminDb = asRole("admin_app", "fake-sales-admin");

    const roleRows = await owner.db.execute(
      sql`SELECT id, portal, name FROM admin.backoffice_roles WHERE name IN ('sales_executive', 'admin')`,
    );
    for (const r of roleRows as unknown as Array<{ id: string; portal: string; name: string }>) {
      if (r.name === "sales_executive") salesExecRoleId = r.id;
      if (r.name === "admin") adminRoleId = r.id;
    }

    const levels = await owner.db.select().from(salesLevels);
    topLevelId = levels.find((l) => l.rank === 1)!.id;
    zonalLevelId = levels.find((l) => l.rank === 2)!.id;
    stateLevelId = levels.find((l) => l.rank === 3)!.id;
  });

  afterAll(async () => {
    await Promise.all([appDb?.close(), adminDb?.close(), owner?.close()]);
    await pg?.stop();
  });

  it("seeds initial levels, admin permissions, and sales system roles", async () => {
    const levels = await adminDb.db.select().from(salesLevels).orderBy(salesLevels.rank);
    expect(levels.map((l) => ({ label: l.label, rank: l.rank }))).toEqual([
      { label: "National Sales Head", rank: 1 },
      { label: "Zonal Head", rank: 2 },
      { label: "State Head", rank: 3 },
    ]);

    const adminPerms = await owner.db.execute(sql`
      SELECT p.permission
      FROM admin.backoffice_responsibility_permissions p
      JOIN admin.backoffice_responsibilities r ON r.id = p.responsibility_id
      WHERE r.name = 'system:admin'
        AND p.permission IN (
          'admin.employees.read',
          'admin.employees.manage',
          'admin.hierarchy.read',
          'admin.hierarchy.manage',
          'admin.overdue.read',
          'admin.overdue.manage'
        )
      ORDER BY p.permission
    `);
    expect(
      (adminPerms as unknown as Array<{ permission: string }>).map((x) => x.permission),
    ).toEqual([
      "admin.employees.manage",
      "admin.employees.read",
      "admin.hierarchy.manage",
      "admin.hierarchy.read",
      "admin.overdue.manage",
      "admin.overdue.read",
    ]);

    const salesRoles = await owner.db.execute(sql`
      SELECT r.name, r.portal, array_agg(p.permission ORDER BY p.permission) AS perms
      FROM admin.backoffice_roles r
      JOIN admin.backoffice_role_responsibilities rr ON rr.role_id = r.id
      JOIN admin.backoffice_responsibility_permissions p ON p.responsibility_id = rr.responsibility_id
      WHERE r.portal = 'sales'
      GROUP BY r.name, r.portal
      ORDER BY r.name
    `);
    expect(salesRoles).toEqual([
      {
        name: "sales_executive",
        portal: "sales",
        perms: [
          "sales.attendance.self",
          "sales.dsr.read",
          "sales.joiners.read",
          "sales.leads.create",
          "sales.leads.read",
          "sales.overdue.capture",
          "sales.overdue.read",
          "sales.reports.read",
          "sales.visits.create",
          "sales.visits.read",
        ],
      },
      {
        name: "sales_manager",
        portal: "sales",
        perms: [
          "sales.attendance.self",
          "sales.attendance.team",
          "sales.dsr.read",
          "sales.joiners.read",
          "sales.leads.create",
          "sales.leads.read",
          "sales.leads.remap",
          "sales.overdue.capture",
          "sales.overdue.read",
          "sales.reports.read",
          "sales.team.read",
          "sales.visits.create",
          "sales.visits.read",
        ],
      },
    ]);
  });

  it("migrates cleanly on a database that already has data at 0064", async () => {
    const existingUrl = new URL(baseUrl);
    existingUrl.pathname = "/existing_0064";
    const client = postgres(existingUrl.href, { max: 1 });
    try {
      const files = readdirSync(drizzleDir)
        .filter((f) => /^\d{4}_.*\.sql$/.test(f))
        .sort();
      const upTo0064 = files.filter((f) => f < "0065_");
      for (const file of upTo0064) {
        const content = readFileSync(join(drizzleDir, file), "utf8");
        for (const stmt of content.split("--> statement-breakpoint")) {
          if (stmt.trim()) await client.unsafe(stmt).simple();
        }
      }

      // Seed existing 0064 data (a backoffice user and custom role) before applying 0065
      await client`
        INSERT INTO admin.backoffice_users (email, name, role, password_hash)
        VALUES ('existing-admin@backoffice.example', 'Existing Admin', 'admin', 'hash')
      `;
      await client`
        INSERT INTO admin.backoffice_roles (portal, name, description)
        VALUES ('kyc', 'custom_kyc_reviewer', 'Custom KYC')
      `;

      const mig0065 = readFileSync(
        join(drizzleDir, "0065_sales_schema_and_permissions.sql"),
        "utf8",
      );
      for (const stmt of mig0065.split("--> statement-breakpoint")) {
        if (stmt.trim()) await client.unsafe(stmt).simple();
      }

      const [existingRole] = await client`
        SELECT portal, name FROM admin.backoffice_roles WHERE name = 'custom_kyc_reviewer'
      `;
      expect(existingRole).toEqual({ portal: "kyc", name: "custom_kyc_reviewer" });

      const [levelCount] = await client`SELECT count(*)::int AS cnt FROM sales.levels`;
      expect(levelCount?.cnt).toBe(3);

      // A tenant may have configured a matching option before SALES-24.
      const apply = async (file: string) => {
        for (const statement of readFileSync(join(drizzleDir, file), "utf8").split(
          "--> statement-breakpoint",
        )) {
          if (statement.trim()) await client.unsafe(statement).simple();
        }
      };
      for (const file of files.filter((name) => name >= "0066_" && name < "0073_"))
        await apply(file);
      await client`INSERT INTO sdk_option_lists (key,title_key,owner_role_ids,status) VALUES ('overdueCallOutcomeData','tenant.outcome','{}','active')`;
      await client`INSERT INTO sdk_option_items (list_key,value,label_key,label_en,label_hi,sort,status) VALUES ('overdueCallOutcomeData','paid','tenant.paid','Custom','भुगतान',1,'active')`;
      const migration = "0073_sales_overdue_capture.sql";
      await apply(migration);
      await apply("down/" + migration);
      expect(
        await client`SELECT label_en FROM sdk_option_items WHERE list_key='overdueCallOutcomeData' AND value='paid'`,
      ).toEqual([{ label_en: "Custom" }]);
    } finally {
      await client.end();
    }
  });

  it("enforces employee uniqueness, top-level, self-manager, role-portal, and tail-mapping rules", async () => {
    // 1. Insert active top-level employee
    const [topEmp] = await adminDb.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP001",
        fullName: "National Head",
        mobile: "9876543210",
        email: "nsh@example.com",
        levelId: topLevelId,
        roleId: salesExecRoleId,
        managerId: null,
        dateOfJoining: "2026-01-01",
        workAddress: "HQ",
        workCity: "Mumbai",
        workPincode: "400001",
      })
      .returning();

    // 2. Second active top employee refused
    await expect(
      adminDb.db.insert(salesEmployees).values({
        employeeCode: "EMP002",
        fullName: "Second Top",
        mobile: "9876543211",
        email: "top2@example.com",
        levelId: topLevelId,
        roleId: salesExecRoleId,
        managerId: null,
        dateOfJoining: "2026-01-01",
        workAddress: "HQ",
        workCity: "Mumbai",
        workPincode: "400001",
      }),
    ).rejects.toThrow();

    // 3. Non-sales role refused
    await expect(
      adminDb.db.insert(salesEmployees).values({
        employeeCode: "EMP003",
        fullName: "Wrong Role",
        mobile: "9876543212",
        email: "wrongrole@example.com",
        levelId: zonalLevelId,
        roleId: adminRoleId,
        managerId: topEmp!.id,
        zone: "North",
        dateOfJoining: "2026-01-01",
        workAddress: "Office",
        workCity: "Delhi",
        workPincode: "110001",
      }),
    ).rejects.toThrow();

    // 4. Self-manager refused
    await expect(
      adminDb.db
        .update(salesEmployees)
        .set({ managerId: topEmp!.id })
        .where(eq(salesEmployees.id, topEmp!.id)),
    ).rejects.toThrow();

    // 5. Insert subordinate employee
    const [subEmp] = await adminDb.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP004",
        fullName: "Zonal North",
        mobile: "9876543213",
        email: "north@example.com",
        levelId: zonalLevelId,
        roleId: salesExecRoleId,
        managerId: topEmp!.id,
        zone: "North",
        dateOfJoining: "2026-01-02",
        workAddress: "CP",
        workCity: "Delhi",
        workPincode: "110001",
      })
      .returning();

    // 6. Duplicate active mobile refused
    await expect(
      adminDb.db.insert(salesEmployees).values({
        employeeCode: "EMP005",
        fullName: "Dup Mobile",
        mobile: "9876543213",
        email: "dupmob@example.com",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
        managerId: subEmp!.id,
        zone: "North",
        state: "Delhi",
        dateOfJoining: "2026-01-03",
        workAddress: "CP",
        workCity: "Delhi",
        workPincode: "110001",
      }),
    ).rejects.toThrow();

    // 7. Deactivate subEmp (requires last_working_date and deactivation_reason)
    await expect(
      adminDb.db
        .update(salesEmployees)
        .set({ status: "inactive" })
        .where(eq(salesEmployees.id, subEmp!.id)),
    ).rejects.toThrow();

    await adminDb.db
      .update(salesEmployees)
      .set({
        status: "inactive",
        lastWorkingDate: "2026-02-01",
        deactivationReason: "Resigned",
      })
      .where(eq(salesEmployees.id, subEmp!.id));

    // 8. Mobile is reusable after deactivation, but employee_code is NEVER reusable (case-insensitive)
    await expect(
      adminDb.db.insert(salesEmployees).values({
        employeeCode: "emp004",
        fullName: "Reuse Code",
        mobile: "9876543214",
        email: "reusecode@example.com",
        levelId: zonalLevelId,
        roleId: salesExecRoleId,
        managerId: topEmp!.id,
        zone: "North",
        dateOfJoining: "2026-02-02",
        workAddress: "CP",
        workCity: "Delhi",
        workPincode: "110001",
      }),
    ).rejects.toThrow();

    const [reusedMobileEmp] = await adminDb.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP006",
        fullName: "New Zonal North",
        mobile: "9876543213",
        email: "newnorth@example.com",
        levelId: zonalLevelId,
        roleId: salesExecRoleId,
        managerId: topEmp!.id,
        zone: "North",
        dateOfJoining: "2026-02-02",
        workAddress: "CP",
        workCity: "Delhi",
        workPincode: "110001",
      })
      .returning();

    // 9. Tail mappings: self-tail refused, duplicate active refused, allowed again after removal
    await expect(
      adminDb.db.insert(salesTailMappings).values({
        viewerEmployeeId: topEmp!.id,
        targetEmployeeId: topEmp!.id,
      }),
    ).rejects.toThrow();

    const [tail1] = await adminDb.db
      .insert(salesTailMappings)
      .values({
        viewerEmployeeId: topEmp!.id,
        targetEmployeeId: reusedMobileEmp!.id,
        reason: "Cover North",
      })
      .returning();

    await expect(
      adminDb.db.insert(salesTailMappings).values({
        viewerEmployeeId: topEmp!.id,
        targetEmployeeId: reusedMobileEmp!.id,
      }),
    ).rejects.toThrow();

    await adminDb.db
      .update(salesTailMappings)
      .set({ status: "removed", removedAt: new Date(), reason: "No longer needed" })
      .where(and(eq(salesTailMappings.id, tail1!.id), eq(salesTailMappings.status, "active")));

    const [tail2] = await adminDb.db
      .insert(salesTailMappings)
      .values({
        viewerEmployeeId: topEmp!.id,
        targetEmployeeId: reusedMobileEmp!.id,
        reason: "Re-added",
      })
      .returning();
    expect(tail2!.status).toBe("active");

    // 10. History insert works for admin_app
    await adminDb.db.insert(salesEmployeeHistory).values({
      employeeId: topEmp!.id,
      kind: "created",
      changes: { employeeCode: { old: null, new: "EMP001" } },
      reason: "Initial seed",
    });
    await adminDb.db.insert(salesLevelHistory).values({
      levelId: topLevelId,
      kind: "updated",
      changes: { label: { old: "National Sales Head", new: "National Sales Head" } },
      reason: "Verified",
    });
  });

  it("enforces runtime role grants: no DELETE/TRUNCATE, no history UPDATE, app only updates last_sign_in_at", async () => {
    const [emp] = await appDb.db.select().from(salesEmployees).limit(1);
    expect(emp).toBeDefined();

    // app can update last_sign_in_at
    await appDb.db
      .update(salesEmployees)
      .set({ lastSignInAt: new Date() })
      .where(eq(salesEmployees.id, emp!.id));

    // app cannot update other columns or insert/delete/truncate
    await expect(
      appDb.db
        .update(salesEmployees)
        .set({ fullName: "Hacked" })
        .where(eq(salesEmployees.id, emp!.id)),
    ).rejects.toThrow();
    await expect(
      appDb.db.delete(salesEmployees).where(eq(salesEmployees.id, emp!.id)),
    ).rejects.toThrow();
    await expect(appDb.db.execute(sql`TRUNCATE sales.employees`)).rejects.toThrow();

    // admin_app cannot DELETE or TRUNCATE any sales table, nor UPDATE history
    for (const table of [
      "sales.levels",
      "sales.employees",
      "sales.tail_mappings",
      "sales.employee_history",
      "sales.level_history",
    ]) {
      await expect(adminDb.db.execute(sql.raw(`DELETE FROM ${table}`))).rejects.toThrow();
      await expect(adminDb.db.execute(sql.raw(`TRUNCATE ${table}`))).rejects.toThrow();
    }
    await expect(
      adminDb.db.update(salesEmployeeHistory).set({ reason: "tampered" }),
    ).rejects.toThrow();
    await expect(
      adminDb.db.update(salesLevelHistory).set({ reason: "tampered" }),
    ).rejects.toThrow();

    // Overdue tables (SALES-22): app only reads; admin_app writes without DELETE/TRUNCATE or history UPDATE.
    for (const table of [
      "sales.overdue_upload_batches",
      "sales.overdue_loans",
      "sales.overdue_loan_history",
    ]) {
      await expect(
        appDb.db.execute(sql.raw(`SELECT count(*) FROM ${table}`)),
      ).resolves.toBeDefined();
      await expect(appDb.db.execute(sql.raw(`DELETE FROM ${table}`))).rejects.toThrow();
      await expect(appDb.db.execute(sql.raw(`TRUNCATE ${table}`))).rejects.toThrow();
      await expect(adminDb.db.execute(sql.raw(`DELETE FROM ${table}`))).rejects.toThrow();
      await expect(adminDb.db.execute(sql.raw(`TRUNCATE ${table}`))).rejects.toThrow();
    }
    // Report files (SALES-31): expiry clears the file; the row is never deleted.
    await expect(appDb.db.execute(sql`DELETE FROM sales.report_exports`)).rejects.toThrow();
    await expect(
      appDb.db.execute(sql`UPDATE sales.report_exports SET employee_id = gen_random_uuid()`),
    ).rejects.toThrow();
    await expect(
      adminDb.db.execute(sql`SELECT count(*) FROM sales.report_exports`),
    ).rejects.toThrow();
    // Report tables (SALES-28): the app role only reads what was published.
    for (const table of ["sales.report_definitions", "sales.report_versions"]) {
      await expect(
        appDb.db.execute(sql.raw(`SELECT count(*) FROM ${table}`)),
      ).resolves.toBeDefined();
      await expect(
        appDb.db.execute(sql.raw(`INSERT INTO ${table} DEFAULT VALUES`)),
      ).rejects.toThrow();
      await expect(
        appDb.db.execute(sql.raw(`UPDATE ${table} SET created_at = now()`)),
      ).rejects.toThrow();
      await expect(appDb.db.execute(sql.raw(`DELETE FROM ${table}`))).rejects.toThrow();
    }
    await expect(
      adminDb.db.execute(sql`UPDATE sales.overdue_upload_batches SET reason = 'tampered'`),
    ).rejects.toThrow();
    await expect(
      adminDb.db.execute(sql`UPDATE sales.overdue_loan_history SET reason = 'tampered'`),
    ).rejects.toThrow();
  });
});
