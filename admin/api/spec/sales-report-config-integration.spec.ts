import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq, like } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import {
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
} from "../src/modules/roles/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  auditLog,
  backofficeUsers,
  salesEmployees,
  salesLevels,
  salesOverdueLoans,
  salesOverdueUploadBatches,
  salesReportVersions,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales report config integration: container runtime unavailable.");
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(!available)("SALES-29 report setup (Postgres as admin_app)", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let ownerDb: ReturnType<typeof createDatabase>;
  let adminDb: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let cookie: string;
  let supportCookie: string;
  let execRole: string;
  let managerRole: string;
  let bareRole: string;
  const people: Record<string, string> = {};
  const origin = "https://admin.local";

  const config = {
    dataset: "overdue_loans",
    levels: [
      {
        columns: [{ column: "employee" }, { column: "count", aggregate: "count" }],
        sort: [{ index: 0, direction: "asc" }],
      },
    ],
    filters: [{ column: "employee", required: false }],
  };
  const content = (over: Json = {}) => ({
    nameEn: "Loans by employee",
    nameHi: "कर्मचारी के अनुसार ऋण",
    groupEn: "Overdue",
    groupHi: "बकाया",
    roleIds: [execRole, managerRole],
    config,
    reason: "Asked by sales",
    ...over,
  });

  async function call(path: string, payload?: Json, status = 200, as = cookie): Promise<Json> {
    const res = await app.inject({
      method: payload ? "POST" : "GET",
      url: `/admin/report-config/v1${path}`,
      headers: { cookie: as, origin, "x-requested-with": "admin" },
      ...(payload && { payload }),
    });
    expect(res.statusCode, res.body).toBe(status);
    return res.json();
  }
  const change = (report: Json, over: Json = {}) => ({
    expectedVersion: report.version,
    reason: "Next step",
    ...over,
  });

  beforeAll(async () => {
    [pg, redisContainer] = await Promise.all([
      new PostgreSqlContainer("postgres:16").start(),
      new GenericContainer("redis:7-alpine").withExposedPorts(6379).start(),
    ]);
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
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-admin-reports'`;
      const grants = new URL("../../../deploy/sql/admin-runtime-grants.sql", import.meta.url);
      await setup.unsafe(await readFile(grants, "utf8")).simple();
    } finally {
      await setup.end();
    }
    const adminUrl = new URL(baseUrl);
    adminUrl.username = "admin_app";
    adminUrl.password = "fake-admin-reports";
    const appConfig = { ...ownerConfig, DATABASE_URL: adminUrl.href };
    adminDb = createDatabase(appConfig);
    redis = createRedis(ownerConfig);
    await redis.connect();
    app = await buildApp(appConfig, { database: adminDb, redis });

    const db = ownerDb.db;
    const passwordHash = await hashPassword("Password123!");
    const login = async (role: "admin" | "support") => {
      const email = `${role}-reports@example.com`;
      await db
        .insert(backofficeUsers)
        .values({ email, name: role, role, passwordHash, mustChange: false });
      const res = await app.inject({
        method: "POST",
        url: "/admin/auth/v1/login",
        headers: { origin, "x-requested-with": "admin" },
        payload: { email, password: "Password123!" },
      });
      expect(res.statusCode).toBe(200);
      return String([res.headers["set-cookie"]].flat()[0]).split(";")[0]!;
    };
    cookie = await login("admin");
    supportCookie = await login("support");

    const roles = await db.select().from(backofficeRoles);
    execRole = roles.find((r) => r.name === "sales_executive")!.id;
    managerRole = roles.find((r) => r.name === "sales_manager")!.id;
    // May open reports, but has no right to the overdue data.
    const [bare] = await db
      .insert(backofficeRoles)
      .values({ portal: "sales", name: "reports_only" })
      .returning();
    bareRole = bare!.id;
    const [duty] = await db
      .insert(backofficeResponsibilities)
      .values({ name: "reports_only_duty" })
      .returning();
    await db
      .insert(backofficeResponsibilityPermissions)
      .values({ responsibilityId: duty!.id, permission: "sales.reports.read" });
    await db
      .insert(backofficeRoleResponsibilities)
      .values({ roleId: bareRole, responsibilityId: duty!.id });

    const levels = await db.select().from(salesLevels);
    const [batch] = await db
      .insert(salesOverdueUploadBatches)
      .values({
        fileDigest: "a".repeat(64),
        asOfDate: "2026-12-28",
        reason: "Seed",
        totalRows: 4,
        addedCount: 4,
        updatedCount: 0,
        unchangedCount: 0,
        removedCount: 0,
      })
      .returning();
    let n = 0;
    const add = async (name: string, manager: string | null, roleId: string, status = "active") => {
      n += 1;
      const [row] = await db
        .insert(salesEmployees)
        .values({
          employeeCode: `REP0${n}`,
          fullName: name,
          mobile: `991200000${n}`,
          email: `rep${n}@example.com`,
          levelId: levels.find((l) => l.rank === (manager ? 2 : 1))!.id,
          roleId,
          managerId: manager && people[manager]!,
          status: status as "active",
          zone: manager ? "West" : null,
          dateOfJoining: "2026-01-01",
          workAddress: "HQ",
          workCity: "Mumbai",
          workPincode: "400001",
          ...(status === "inactive" && {
            lastWorkingDate: "2026-12-01",
            deactivationReason: "Left",
          }),
        })
        .returning();
      people[name] = row!.id;
      await db.insert(salesOverdueLoans).values({
        loanId: `LOAN-${n}`,
        customerName: `Customer ${n}`,
        customerMobile: "9877777771",
        customerType: "merchant",
        overdueAmountPaise: 10_000 * n,
        dpd: 5,
        assignedEmployeeId: row!.id,
        asOfDate: "2026-12-28",
        shopAddress: "1 Road",
        pincode: "400001",
        firstSeenBatchId: batch!.id,
        lastSeenBatchId: batch!.id,
      });
    };
    await add("Top", null, managerRole);
    await add("Asha", "Top", execRole);
    await add("Bina", "Top", execRole);
    await add("Chand", "Top", bareRole);
    await add("Dev", "Top", execRole, "inactive");
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    if (redis?.status === "ready") await redis.quit();
    await Promise.all([adminDb?.close(), ownerDb?.close()]);
    await Promise.all([redisContainer?.stop(), pg?.stop()]);
  });

  it("offers the allow-list and only the data each sales role may read", async () => {
    const { datasets, roles } = await call("/options");
    expect(datasets.map(({ key }: Json) => key)).toContain("overdue_loans");
    expect(JSON.stringify(datasets)).not.toMatch(/sales\.|select |permission/);
    const byId = new Map(roles.map((role: Json) => [role.id, role.datasets]));
    expect(byId.get(execRole)).toContain("overdue_loans");
    expect(byId.get(bareRole)).toEqual([]);
    await call("/options", undefined, 403, supportCookie);
    await call("/reports", content(), 403, supportCookie);
  });

  it("saves versions, publishes, rolls back, archives and records each step", async () => {
    let report = await call("/reports", content(), 201);
    const first = report.latest.id;
    expect(report).toMatchObject({ status: "active", version: 1, publishedVersionId: null });
    report = await call(`/reports/${report.id}/publish`, change(report, { versionId: first }));
    expect(report.publishedVersionId).toBe(first);

    const body = content({ nameEn: "Loans, new" });
    report = await call(`/reports/${report.id}/versions`, { ...body, ...change(report) });
    // Saving never changes what the employees see.
    expect(report).toMatchObject({
      version: 3,
      publishedVersionId: first,
      latest: { versionNo: 2, nameEn: "Loans, new" },
    });
    expect(report.versions.map((v: Json) => [v.versionNo, v.createdByName])).toEqual([
      [2, "admin"],
      [1, "admin"],
    ]);
    const second = report.latest.id;
    const stale = change({ version: 2 }, { versionId: second });
    expect((await call(`/reports/${report.id}/publish`, stale, 409)).code).toBe("VERSION_CONFLICT");
    report = await call(`/reports/${report.id}/publish`, change(report, { versionId: second }));
    report = await call(`/reports/${report.id}/publish`, change(report, { versionId: first }));
    expect(report.publishedVersionId).toBe(first);
    expect(await call(`/reports/${report.id}/versions/${first}`)).toMatchObject({
      nameEn: "Loans by employee",
      config: { dataset: "overdue_loans" },
    });
    await call(`/reports/${report.id}/publish`, change(report, { versionId: first }), 409);

    const { items } = await call("/reports");
    expect(items.find((item: Json) => item.id === report.id)).toMatchObject({
      publishedVersionNo: 1,
      latest: { versionNo: 2 },
    });

    report = await call(`/reports/${report.id}/status`, change(report, { status: "archived" }));
    expect(report).toMatchObject({ status: "archived", publishedVersionId: null });
    await call(`/reports/${report.id}/publish`, change(report, { versionId: first }), 409);
    report = await call(`/reports/${report.id}/status`, change(report, { status: "active" }));
    expect(report).toMatchObject({ status: "active", publishedVersionId: null });

    const rows = await ownerDb.db.select().from(auditLog).where(eq(auditLog.target, report.id));
    expect(rows.map((row) => row.action.split(".").at(-1)).sort()).toEqual(
      ["create", "publish", "save", "publish", "rollback", "archive", "restore"].sort(),
    );
    expect(rows.find((row) => row.action.endsWith("rollback"))!.meta).toMatchObject({
      versionNo: 1,
      previousVersionNo: 2,
      reason: "Next step",
    });
  });

  it("refuses a wrong setup, a wrong role and another report's version", async () => {
    const wrong = await call(
      "/reports",
      content({
        config: { dataset: "overdue_loans", levels: [{ columns: [{ column: "password" }] }] },
      }),
      422,
    );
    expect(wrong.fieldErrors).toEqual({
      "config.levels[0].columns[0].column": "FIELD_REPORT_UNKNOWN_COLUMN",
    });
    const noAccess = await call("/reports", content({ roleIds: [bareRole] }), 422);
    expect(noAccess.fieldErrors).toEqual({ roleIds: "FIELD_REPORT_ROLE_NOT_ALLOWED" });
    const unknown = await call("/reports", content({ roleIds: [randomUUID()] }), 422);
    expect(unknown.fieldErrors).toEqual({ roleIds: "FIELD_REPORT_UNKNOWN_ROLE" });

    const draft = await call("/reports", content({ roleIds: [], nameEn: "Draft" }), 201);
    const publish = `/reports/${draft.id}/publish`;
    const own = change(draft, { versionId: draft.latest.id });
    expect((await call(publish, own, 422)).fieldErrors).toEqual({
      roleIds: "FIELD_REPORT_ROLE_REQUIRED",
    });
    const other = await call("/reports", content({ nameEn: "Other" }), 201);
    await call(publish, change(draft, { versionId: other.latest.id }), 404);
    await call(`/reports/${draft.id}/versions/${other.latest.id}`, undefined, 404);
    await call(`/reports/${randomUUID()}`, undefined, 404);
  });

  it("refuses to publish an old version that no longer follows the rules", async () => {
    const report = await call("/reports", content({ nameEn: "Old rules" }), 201);
    const [old] = await ownerDb.db
      .insert(salesReportVersions)
      .values({
        reportId: report.id,
        versionNo: 2,
        nameEn: "Old",
        nameHi: "Old",
        groupEn: "G",
        groupHi: "G",
        roleIds: [execRole],
        config: { dataset: "gone" },
      })
      .returning();
    expect((await call(`/reports/${report.id}`)).latest.config).toBeNull();
    const answer = await call(
      `/reports/${report.id}/publish`,
      change(report, { versionId: old!.id }),
      422,
    );
    expect(answer.fieldErrors).toEqual({ versionId: "FIELD_REPORT_OUTDATED_VERSION" });
  });

  it("previews an unsaved setup with exactly what the chosen employee may see", async () => {
    const run = async (name: string, over: Json = {}, status = 200) =>
      call("/preview/run", { employeeId: people[name], config, ...over }, status);
    const names = (answer: Json) => answer.items.map(({ cells }: Json) => cells[0]);

    expect(names(await run("Asha"))).toEqual(["Asha"]);
    expect(names(await run("Top"))).toEqual(["Asha", "Bina", "Chand", "Dev", "Top"]);
    // A tail mapping widens the view, as in the Sales app; an inactive one does not.
    const mapping = { viewerEmployeeId: people.Asha!, targetEmployeeId: people.Bina! };
    await ownerDb.db.insert(salesTailMappings).values(mapping);
    expect(names(await run("Asha"))).toEqual(["Asha", "Bina"]);
    await ownerDb.db
      .update(salesTailMappings)
      .set({ status: "removed" })
      .where(eq(salesTailMappings.viewerEmployeeId, people.Asha!));
    expect(names(await run("Asha"))).toEqual(["Asha"]);

    const page = await run("Top", { limit: 2 });
    expect(page).toMatchObject({ nextCursor: 2, capped: false });
    expect(names(await run("Top", { limit: 2, cursor: 2 }))).toEqual(["Chand", "Dev"]);
    const filters = [{ key: "employee", value: { values: [people.Bina] } }];
    expect(names(await run("Top", { filters }))).toEqual(["Bina"]);
    expect(names(await run("Asha", { filters }))).toEqual([]);

    const target = { employeeId: people.Asha, config };
    const lookup = await call("/preview/lookup", { ...target, filter: "employee" });
    expect(lookup.items).toEqual([{ value: people.Asha, label: "Asha (REP02)" }]);
    const hindi = await call("/preview/definition", { ...target, language: "hi" });
    expect(hindi.levels[0].columns[0]).toEqual({ label: "कर्मचारी", type: "text" });

    expect((await run("Dev", {}, 422)).fieldErrors).toEqual({
      employeeId: "FIELD_REPORT_EMPLOYEE_INACTIVE",
    });
    expect((await run("Chand", {}, 422)).fieldErrors).toEqual({
      employeeId: "FIELD_REPORT_EMPLOYEE_NOT_ALLOWED",
    });
    const required = { ...config, filters: [{ column: "employee", required: true }] };
    expect((await run("Asha", { config: required }, 422)).fieldErrors).toEqual({
      "filters.employee": "FIELD_REPORT_REQUIRED",
    });
    await call("/preview/run", target, 403, supportCookie);

    const audits = await ownerDb.db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.target, people.Top!),
          like(auditLog.action, "admin.report_config.preview%"),
        ),
      );
    expect(audits.length).toBeGreaterThan(0);
    expect(JSON.stringify(audits)).not.toContain(people.Bina!);
  });

  it("cannot change a saved version or delete anything as the runtime role", async () => {
    const as = adminDb.db;
    const refused = { cause: { code: "42501" } };
    await expect(as.update(salesReportVersions).set({ nameEn: "x" })).rejects.toMatchObject(
      refused,
    );
    await expect(as.delete(salesReportVersions)).rejects.toMatchObject(refused);
  });
});
