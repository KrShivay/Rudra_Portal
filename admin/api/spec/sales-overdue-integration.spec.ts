import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, asc, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { OVERDUE_IMPORT_HEADERS, sha256Digest } from "../src/modules/overdue/import.js";
import {
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  backofficeUserRoles,
} from "../src/modules/roles/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  agents,
  auditLog,
  backofficeUsers,
  salesEmployees,
  salesLevels,
  salesOverdueLoanHistory,
  salesOverdueLoans,
  salesVisits,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales overdue integration: container runtime unavailable.");
}

function cookieFrom(res: { headers: Record<string, number | string | string[] | undefined> }) {
  const raw = res.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : typeof raw === "string" ? raw : undefined;
  return first ? first.split(";")[0]! : "";
}

function csvRow(cells: readonly string[]): string {
  return cells.map((c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",");
}

function buildCsv(rows: readonly (readonly string[])[]): string {
  return [csvRow(OVERDUE_IMPORT_HEADERS), ...rows.map(csvRow)].join("\n");
}

function makeLoanRow(overrides: Partial<Record<(typeof OVERDUE_IMPORT_HEADERS)[number], string>>) {
  const base: Record<(typeof OVERDUE_IMPORT_HEADERS)[number], string> = {
    loan_id: "LN-1001",
    customer_name: "Fictional Borrower",
    customer_mobile: "9876543210",
    customer_type: "merchant",
    overdue_amount: "1250.50",
    dpd: "15",
    assigned_employee_id: "EMP-A",
    as_of_date: "2026-12-20",
    shop_address: "123 Market Road",
    pincode: "560001",
    agent_code: "",
    shop_name: "Fictional Store",
    alternate_mobile: "",
    lender: "Fictional NBFC",
    loan_amount: "50000",
    edi: "500",
    disbursal_date: "2026-10-01",
    last_payment_date: "2026-12-01",
    latitude: "12.9716",
    longitude: "77.5946",
  };
  const merged = { ...base, ...overrides };
  return OVERDUE_IMPORT_HEADERS.map((h) => merged[h]);
}

describe.skipIf(!available)(
  "SALES-22 Overdue Loans Upload & Deactivation Integration (Postgres as admin_app)",
  () => {
    let pg: StartedPostgreSqlContainer;
    let redisContainer: StartedTestContainer;
    let ownerDb: ReturnType<typeof createDatabase>;
    let adminDb: ReturnType<typeof createDatabase>;
    let redis: ReturnType<typeof createRedis>;
    let app: Awaited<ReturnType<typeof buildApp>>;

    const logChunks: string[] = [];
    let manageCookie: string;
    let readOnlyCookie: string;
    let empAId: string;
    let empBId: string;
    let empCId: string;

    const origin = "https://admin.local";

    beforeAll(async () => {
      pg = await new PostgreSqlContainer("postgres:16").start();
      redisContainer = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
      const baseUrl = pg.getConnectionUri();
      const ownerConfig = {
        ...testConfig(),
        LOG_LEVEL: "info" as const,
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
        await setup`CREATE ROLE app LOGIN PASSWORD 'fake-sales-app'`;
        await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-sales-admin'`;
        for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
          await setup
            .unsafe(await readFile(new URL(`../../../deploy/sql/${file}`, import.meta.url), "utf8"))
            .simple();
        }
      } finally {
        await setup.end();
      }

      const adminUrl = new URL(baseUrl);
      adminUrl.username = "admin_app";
      adminUrl.password = "fake-sales-admin";
      adminDb = createDatabase({ ...ownerConfig, DATABASE_URL: adminUrl.href });

      const passwordHash = await hashPassword("FictionalPass!12345");
      const [adminUser, readUser] = await ownerDb.db
        .insert(backofficeUsers)
        .values([
          {
            email: "overdue-admin@backoffice.example",
            name: "Overdue Admin",
            role: "admin",
            passwordHash,
            mustChange: false,
          },
          {
            email: "overdue-reader@backoffice.example",
            name: "Overdue Reader",
            role: "support",
            passwordHash,
            mustChange: false,
          },
        ])
        .returning({ id: backofficeUsers.id });

      const [readResp] = await ownerDb.db
        .insert(backofficeResponsibilities)
        .values({ name: "overdue_read_only", description: "Read overdue batches" })
        .returning({ id: backofficeResponsibilities.id });
      await ownerDb.db
        .insert(backofficeResponsibilityPermissions)
        .values([{ responsibilityId: readResp!.id, permission: "admin.overdue.read" }]);
      const [readRole] = await ownerDb.db
        .insert(backofficeRoles)
        .values({ portal: "admin", name: "overdue_reader", description: "Overdue reader" })
        .returning({ id: backofficeRoles.id });
      await ownerDb.db
        .insert(backofficeRoleResponsibilities)
        .values([{ roleId: readRole!.id, responsibilityId: readResp!.id }]);
      await ownerDb.db
        .insert(backofficeUserRoles)
        .values([{ userId: readUser!.id, roleId: readRole!.id }]);

      const levels = await ownerDb.db.select().from(salesLevels).orderBy(asc(salesLevels.rank));
      const [salesRole] = await ownerDb.db
        .select()
        .from(backofficeRoles)
        .where(eq(backofficeRoles.portal, "sales"))
        .limit(1);

      const [empA] = await ownerDb.db
        .insert(salesEmployees)
        .values({
          employeeCode: "EMP-A",
          fullName: "Fictional Head",
          mobile: "9900000001",
          email: "empa@fictional.example",
          levelId: levels[0]!.id,
          roleId: salesRole!.id,
          rolePortal: "sales",
          managerId: null,
          zone: null,
          state: null,
          dateOfJoining: "2026-01-01",
          workAddress: "HQ",
          workCity: "Bengaluru",
          workPincode: "560001",
          status: "active",
        })
        .returning({ id: salesEmployees.id });
      empAId = empA!.id;

      const [empB, empC] = await ownerDb.db
        .insert(salesEmployees)
        .values([
          {
            employeeCode: "EMP-B",
            fullName: "Fictional Rep B",
            mobile: "9900000002",
            email: "empb@fictional.example",
            levelId: levels[1]!.id,
            roleId: salesRole!.id,
            rolePortal: "sales",
            managerId: empAId,
            zone: "South",
            state: null,
            dateOfJoining: "2026-01-02",
            workAddress: "Branch B",
            workCity: "Bengaluru",
            workPincode: "560002",
            status: "active",
          },
          {
            employeeCode: "EMP-C",
            fullName: "Fictional Rep C",
            mobile: "9900000003",
            email: "empc@fictional.example",
            levelId: levels[1]!.id,
            roleId: salesRole!.id,
            rolePortal: "sales",
            managerId: empAId,
            zone: "South",
            state: null,
            dateOfJoining: "2026-01-03",
            workAddress: "Branch C",
            workCity: "Bengaluru",
            workPincode: "560003",
            status: "active",
          },
        ])
        .returning({ id: salesEmployees.id });
      empBId = empB!.id;
      empCId = empC!.id;

      await ownerDb.db.insert(agents).values({
        mobile: "9800000001",
        name: "Fictional Agent",
        status: "active",
        agentCode: 10000001n,
      });

      const logStream = new PassThrough();
      logStream.on("data", (chunk: Buffer) => {
        logChunks.push(chunk.toString("utf8"));
      });

      redis = createRedis(ownerConfig);
      await redis.connect();
      app = await buildApp(
        { ...ownerConfig, DATABASE_URL: adminUrl.href },
        { database: adminDb, redis, logDestination: logStream },
      );

      const login = async (email: string) => {
        const res = await app.inject({
          method: "POST",
          url: "/admin/auth/v1/login",
          headers: { origin, "x-requested-with": "admin" },
          payload: { email, password: "FictionalPass!12345" },
        });
        expect(res.statusCode).toBe(200);
        return cookieFrom(res);
      };

      manageCookie = await login("overdue-admin@backoffice.example");
      readOnlyCookie = await login("overdue-reader@backoffice.example");
      void adminUser;
    });

    afterAll(async () => {
      await app?.close();
      redis?.disconnect();
      await Promise.all([adminDb?.close(), ownerDb?.close()]);
      await Promise.all([redisContainer?.stop(), pg?.stop()]);
    });

    const post = (url: string, cookie: string, payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url,
        headers: { origin, "x-requested-with": "admin", cookie },
        payload,
      });

    it("enforces permissions on template, preview, commit, and batch endpoints", async () => {
      const tplDenied = await app.inject({
        method: "GET",
        url: "/admin/overdue/v1/import/template",
        headers: { origin, cookie: readOnlyCookie },
      });
      expect(tplDenied.statusCode).toBe(403);

      const tplOk = await app.inject({
        method: "GET",
        url: "/admin/overdue/v1/import/template",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
      });
      expect(tplOk.statusCode).toBe(200);
      expect(tplOk.headers["content-type"]).toContain("text/csv");
      expect(tplOk.body.trim()).toBe(csvRow(OVERDUE_IMPORT_HEADERS));

      const batchesRead = await app.inject({
        method: "GET",
        url: "/admin/overdue/v1/batches",
        headers: { origin, cookie: readOnlyCookie },
      });
      expect(batchesRead.statusCode).toBe(200);
    });

    it("previews without saving, commits with counts & history, preserves visits, and handles lost-answer retries", async () => {
      const csv1 = buildCsv([
        makeLoanRow({
          loan_id: "LN-1",
          customer_name: "Fictional Alpha",
          customer_mobile: "9111111111",
          overdue_amount: "1000.50",
          dpd: "10",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-20",
          agent_code: "10000001",
        }),
        makeLoanRow({
          loan_id: "LN-2",
          customer_name: "Fictional Beta",
          customer_mobile: "9222222222",
          overdue_amount: "2000",
          dpd: "20",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-20",
          agent_code: "99999999",
        }),
        makeLoanRow({
          loan_id: "LN-3",
          customer_name: "Fictional Gamma",
          customer_mobile: "9333333333",
          overdue_amount: "3000",
          dpd: "30",
          assigned_employee_id: "EMP-C",
          as_of_date: "2026-12-20",
        }),
      ]);

      const previewRes = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/preview",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: csv1 },
      });
      expect(previewRes.statusCode).toBe(200);
      const preview = previewRes.json();
      expect(preview).toMatchObject({
        valid: true,
        totalRows: 3,
        addedCount: 3,
        updatedCount: 0,
        unchangedCount: 0,
        removedCount: 0,
        isCorrection: false,
        olderAsOfDate: false,
        requiresConfirm: false,
        totalWarnings: 1,
      });
      expect(preview.warnings).toEqual([
        { row: 3, column: "agent_code", code: "WARNING_UNKNOWN_AGENT_CODE" },
      ]);

      // Preview did not save anything
      expect(await ownerDb.db.select().from(salesOverdueLoans)).toHaveLength(0);

      // Wrong digest refused
      const badDigestRes = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: csv1, digest: "0".repeat(64), reason: "Initial load" },
      });
      expect(badDigestRes.statusCode).toBe(422);
      expect(badDigestRes.json().reason).toBe("OVERDUE_IMPORT_DIGEST_MISMATCH");

      // Commit succeeds
      const commitRes = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: csv1, digest: preview.digest, reason: "Initial overdue load" },
      });
      expect(commitRes.statusCode).toBe(200);
      const batch1 = commitRes.json();
      expect(batch1).toMatchObject({
        digest: preview.digest,
        asOfDate: "2026-12-20",
        isCorrection: false,
        totalRows: 3,
        addedCount: 3,
        updatedCount: 0,
        unchangedCount: 0,
        removedCount: 0,
        warningCount: 1,
      });

      // Lost answer retry returns exact same batch
      const retryRes = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: csv1, digest: preview.digest, reason: "Initial overdue load" },
      });
      expect(retryRes.statusCode).toBe(200);
      expect(retryRes.json().id).toBe(batch1.id);

      // Record a visit on LN-1 to verify uploads never touch sales.visits
      const [ln1] = await ownerDb.db
        .select()
        .from(salesOverdueLoans)
        .where(eq(salesOverdueLoans.loanId, "LN-1"));
      expect(ln1!.overdueAmountPaise).toBe(100050);

      const visitId = randomUUID();
      await ownerDb.db.insert(salesVisits).values({
        id: visitId,
        subjectType: "overdue_loan",
        subjectId: ln1!.id,
        interactionType: "call",
        employeeId: empBId,
        outcome: "promise_to_pay",
        paymentMade: false,
        nonPaymentReason: "other",
        remarks: "Will pay tomorrow",
        clientKey: randomUUID(),
        requestHash: "hash-visit-1",
      });

      // Older as_of_date refused
      const olderCsv = buildCsv([
        makeLoanRow({ loan_id: "LN-1", as_of_date: "2026-12-19", assigned_employee_id: "EMP-B" }),
      ]);
      const olderCommit = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: olderCsv, digest: sha256Digest(olderCsv), reason: "Old file" },
      });
      expect(olderCommit.statusCode).toBe(422);
      expect(olderCommit.json().reason).toBe("OVERDUE_IMPORT_OLDER_AS_OF_DATE");

      // Same as_of_date allowed as correction
      const corrCsv = buildCsv([
        makeLoanRow({
          loan_id: "LN-1",
          customer_name: "Fictional Alpha",
          customer_mobile: "9111111111",
          overdue_amount: "1500.00",
          dpd: "11",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-20",
          agent_code: "10000001",
        }),
        makeLoanRow({
          loan_id: "LN-2",
          customer_name: "Fictional Beta",
          customer_mobile: "9222222222",
          overdue_amount: "2000",
          dpd: "20",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-20",
          agent_code: "99999999",
        }),
        makeLoanRow({
          loan_id: "LN-3",
          customer_name: "Fictional Gamma",
          customer_mobile: "9333333333",
          overdue_amount: "3000",
          dpd: "30",
          assigned_employee_id: "EMP-C",
          as_of_date: "2026-12-20",
        }),
      ]);
      const corrCommit = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: corrCsv, digest: sha256Digest(corrCsv), reason: "Same day fix" },
      });
      expect(corrCommit.statusCode).toBe(200);
      expect(corrCommit.json()).toMatchObject({
        isCorrection: true,
        addedCount: 0,
        updatedCount: 1,
        unchangedCount: 2,
        removedCount: 0,
      });

      // Newer date removing > 50% (only LN-1 stays, LN-2 and LN-3 leave = 2 of 3) requires confirm
      const halfLeaveCsv = buildCsv([
        makeLoanRow({
          loan_id: "LN-1",
          customer_name: "Fictional Alpha",
          customer_mobile: "9111111111",
          overdue_amount: "1500.00",
          dpd: "12",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-21",
          agent_code: "10000001",
        }),
      ]);
      const halfPreview = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/preview",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: halfLeaveCsv },
      });
      expect(halfPreview.statusCode).toBe(200);
      expect(halfPreview.json().requiresConfirm).toBe(true);
      expect(halfPreview.json().removedCount).toBe(2);

      const noConfirm = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: {
          csv: halfLeaveCsv,
          digest: sha256Digest(halfLeaveCsv),
          reason: "Next day",
        },
      });
      expect(noConfirm.statusCode).toBe(422);
      expect(noConfirm.json().reason).toBe("OVERDUE_IMPORT_CONFIRM_REQUIRED");

      const withConfirm = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: {
          csv: halfLeaveCsv,
          digest: sha256Digest(halfLeaveCsv),
          reason: "Next day confirmed",
          confirm: true,
        },
      });
      expect(withConfirm.statusCode).toBe(200);
      expect(withConfirm.json().removedCount).toBe(2);

      // LN-2 returns on newer date
      const returnCsv = buildCsv([
        makeLoanRow({
          loan_id: "LN-1",
          customer_name: "Fictional Alpha",
          customer_mobile: "9111111111",
          overdue_amount: "1500.00",
          dpd: "13",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-22",
          agent_code: "10000001",
        }),
        makeLoanRow({
          loan_id: "LN-2",
          customer_name: "Fictional Beta",
          customer_mobile: "9222222222",
          overdue_amount: "2500",
          dpd: "25",
          assigned_employee_id: "EMP-B",
          as_of_date: "2026-12-22",
        }),
      ]);
      const returnCommit = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/commit",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: returnCsv, digest: sha256Digest(returnCsv), reason: "LN-2 returned" },
      });
      expect(returnCommit.statusCode).toBe(200);
      expect(returnCommit.json()).toMatchObject({
        addedCount: 1,
        updatedCount: 1,
        unchangedCount: 0,
        removedCount: 0,
      });

      // History for LN-2 has upload_add -> upload_remove -> upload_return
      const [ln2] = await ownerDb.db
        .select()
        .from(salesOverdueLoans)
        .where(eq(salesOverdueLoans.loanId, "LN-2"));
      const ln2History = await ownerDb.db
        .select()
        .from(salesOverdueLoanHistory)
        .where(eq(salesOverdueLoanHistory.overdueLoanId, ln2!.id))
        .orderBy(asc(salesOverdueLoanHistory.createdAt));
      expect(ln2History.map((h) => h.eventType)).toEqual([
        "upload_add",
        "upload_remove",
        "upload_return",
      ]);

      // Visits untouched
      const visitsAfter = await ownerDb.db
        .select()
        .from(salesVisits)
        .where(eq(salesVisits.id, visitId));
      expect(visitsAfter).toHaveLength(1);
      expect(visitsAfter[0]!.remarks).toBe("Will pay tomorrow");

      // Batch list & single batch
      const listRes = await app.inject({
        method: "GET",
        url: "/admin/overdue/v1/batches",
        headers: { origin, cookie: readOnlyCookie },
      });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().items).toHaveLength(4);

      const getRes = await app.inject({
        method: "GET",
        url: `/admin/overdue/v1/batches/${batch1.id}`,
        headers: { origin, cookie: readOnlyCookie },
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().id).toBe(batch1.id);

      // Audit and logs contain no personal data (names, mobiles, amounts)
      const audits = await ownerDb.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "admin.overdue.import"));
      expect(audits.length).toBeGreaterThanOrEqual(4);
      const serializedAudits = JSON.stringify(audits);
      const serializedLogs = logChunks.join("");
      for (const secret of ["Fictional Alpha", "Fictional Beta", "9111111111", "9222222222"]) {
        expect(serializedAudits).not.toContain(secret);
        expect(serializedLogs).not.toContain(secret);
      }
    });

    it("transfers listed overdue loans on employee deactivation and requires newOwnerId", async () => {
      const [empB] = await ownerDb.db
        .select({ version: salesEmployees.version })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, empBId));

      const missingOwnerRes = await app.inject({
        method: "POST",
        url: `/admin/employees/v1/${empBId}/deactivate`,
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: {
          lastWorkingDate: "2026-12-28",
          reason: "Employee resigned",
          expectedVersion: empB!.version,
        },
      });
      expect(missingOwnerRes.statusCode).toBe(422);

      const okRes = await app.inject({
        method: "POST",
        url: `/admin/employees/v1/${empBId}/deactivate`,
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: {
          lastWorkingDate: "2026-12-28",
          newOwnerId: empCId,
          reason: "Employee resigned",
          expectedVersion: empB!.version,
        },
      });
      expect(okRes.statusCode).toBe(200);

      const transferred = await ownerDb.db
        .select()
        .from(salesOverdueLoans)
        .where(
          and(eq(salesOverdueLoans.assignedEmployeeId, empCId), eq(salesOverdueLoans.listed, true)),
        );
      expect(transferred.map((l) => l.loanId).sort()).toEqual(["LN-1", "LN-2"]);
    });

    const commit = (csv: string, extra: Record<string, unknown> = {}) =>
      post("/admin/overdue/v1/import/commit", manageCookie, {
        csv,
        digest: sha256Digest(csv),
        reason: "Fictional upload",
        ...extra,
      });
    const loan = async (loanId: string) => {
      const [row] = await ownerDb.db
        .select()
        .from(salesOverdueLoans)
        .where(eq(salesOverdueLoans.loanId, loanId));
      return row!;
    };

    it("applies an earlier file again when it undoes a wrong correction", async () => {
      const file = (amount: string) =>
        buildCsv([
          makeLoanRow({
            loan_id: "LN-1",
            overdue_amount: amount,
            assigned_employee_id: "EMP-C",
            as_of_date: "2026-12-23",
          }),
        ]);
      const right = await commit(file("700"), { confirm: true });
      expect(right.statusCode).toBe(200);
      expect((await commit(file("7"))).statusCode).toBe(200);
      expect((await loan("LN-1")).overdueAmountPaise).toBe(700);

      const undo = await commit(file("700"));
      expect(undo.statusCode).toBe(200);
      expect(undo.json()).toMatchObject({ isCorrection: true, updatedCount: 1 });
      expect(undo.json().id).not.toBe(right.json().id);
      expect((await loan("LN-1")).overdueAmountPaise).toBe(70_000);
      // The answer was lost: the same file again gives the same batch.
      expect((await commit(file("700"))).json().id).toBe(undo.json().id);
    });

    it("keeps the last batch that had the loan when it leaves the list", async () => {
      const before = await loan("LN-1");
      const csv = buildCsv([
        makeLoanRow({ loan_id: "LN-7", assigned_employee_id: "EMP-C", as_of_date: "2026-12-24" }),
      ]);
      expect((await commit(csv, { confirm: true })).statusCode).toBe(200);
      const after = await loan("LN-1");
      expect(after.listed).toBe(false);
      expect(after.lastSeenBatchId).toBe(before.lastSeenBatchId);
    });

    it("waits for a deactivation in progress and refuses its employee", async () => {
      const csv = buildCsv([
        makeLoanRow({ loan_id: "LN-7", assigned_employee_id: "EMP-C", as_of_date: "2026-12-24" }),
        makeLoanRow({ loan_id: "LN-8", assigned_employee_id: "EMP-C", as_of_date: "2026-12-24" }),
      ]);
      const locker = postgres(pg.getConnectionUri(), { max: 1 });
      try {
        let pending: ReturnType<typeof commit> | undefined;
        await locker.begin(async (tx) => {
          await tx`SELECT id FROM sales.employees WHERE id = ${empCId} FOR UPDATE`;
          pending = commit(csv);
          const first = await Promise.race([
            pending.then(() => "done"),
            new Promise((resolve) => setTimeout(() => resolve("waiting"), 700)),
          ]);
          expect(first).toBe("waiting");
          await tx`UPDATE sales.employees SET status = 'inactive', last_working_date = '2026-12-28',
            deactivation_reason = 'Fictional' WHERE id = ${empCId}`;
        });
        const res = await pending!;
        expect(res.statusCode).toBe(422);
        expect(res.json().reason).toBe("OVERDUE_IMPORT_VALIDATION_FAILED");
      } finally {
        await locker`UPDATE sales.employees SET status = 'active', last_working_date = NULL,
          deactivation_reason = NULL WHERE id = ${empCId}`;
        await locker.end();
      }
    });

    it("rejects empty file and handles parallel commits with one winning and one getting 409", async () => {
      const emptyRes = await app.inject({
        method: "POST",
        url: "/admin/overdue/v1/import/preview",
        headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
        payload: { csv: "   " },
      });
      expect(emptyRes.statusCode).toBe(422);
      expect(emptyRes.json().reason).toBe("OVERDUE_IMPORT_EMPTY_FILE");

      // Hold advisory lock on a separate connection to deterministically test parallel commit conflict
      const locker = postgres(pg.getConnectionUri(), { max: 1 });
      try {
        await locker.begin(async (tx) => {
          await tx`SELECT pg_advisory_xact_lock(720022)`;
          const csv = buildCsv([
            makeLoanRow({
              loan_id: "LN-99",
              assigned_employee_id: "EMP-C",
              as_of_date: "2026-12-25",
            }),
          ]);
          const res = await app.inject({
            method: "POST",
            url: "/admin/overdue/v1/import/commit",
            headers: { origin, "x-requested-with": "admin", cookie: manageCookie },
            payload: { csv, digest: sha256Digest(csv), reason: "Parallel test" },
          });
          expect(res.statusCode).toBe(409);
          expect(res.json().reason).toBe("OVERDUE_IMPORT_CONFLICT");
        });
      } finally {
        await locker.end();
      }
    });
  },
);
