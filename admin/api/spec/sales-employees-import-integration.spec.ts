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
import { EMPLOYEE_IMPORT_HEADERS } from "../src/modules/employees/import.js";
import { createDatabase } from "../src/platform/db.js";
import {
  auditLog,
  backofficeUsers,
  salesEmployeeHistory,
  salesEmployees,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import {
  backofficeResponsibilities,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  backofficeUserRoles,
} from "../src/modules/roles/schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales employees import integration: container runtime unavailable.");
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
  return [csvRow(EMPLOYEE_IMPORT_HEADERS), ...rows.map(csvRow)].join("\n");
}

describe.skipIf(!available)(
  "SALES-3 Employee CSV Import Integration (Postgres as admin_app)",
  () => {
    let pg: StartedPostgreSqlContainer;
    let redisContainer: StartedTestContainer;
    let ownerDb: ReturnType<typeof createDatabase>;
    let adminDb: ReturnType<typeof createDatabase>;
    let redis: ReturnType<typeof createRedis>;
    let app: Awaited<ReturnType<typeof buildApp>>;

    let manageCookie: string;
    let readOnlyCookie: string;
    let noPermCookie: string;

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
      const adminConfig = { ...ownerConfig, DATABASE_URL: adminUrl.href };
      adminDb = createDatabase(adminConfig);

      const passwordHash = await hashPassword("FictionalPass!12345");
      const [adminUser, readUser] = await ownerDb.db
        .insert(backofficeUsers)
        .values([
          {
            email: "sales-import-admin@backoffice.example",
            name: "Sales Admin",
            role: "admin",
            passwordHash,
            mustChange: false,
          },
          {
            email: "sales-import-reader@backoffice.example",
            name: "Sales Reader",
            role: "officer",
            passwordHash,
            mustChange: false,
          },
          {
            email: "sales-import-none@backoffice.example",
            name: "No Perm",
            role: "officer",
            passwordHash,
            mustChange: false,
          },
        ])
        .returning();

      const [readResp] = await ownerDb.db
        .insert(backofficeResponsibilities)
        .values({
          name: "sales_import_read_only",
          description: "Read employees only",
          status: "active",
        })
        .returning();
      await ownerDb.db
        .insert(backofficeResponsibilityPermissions)
        .values([{ responsibilityId: readResp!.id, permission: "admin.employees.read" }]);
      const [readRole] = await ownerDb.db
        .insert(backofficeRoles)
        .values({
          portal: "admin",
          name: "sales_import_reader_role",
          description: "Reader",
          status: "active",
        })
        .returning();
      await ownerDb.db
        .insert(backofficeRoleResponsibilities)
        .values({ roleId: readRole!.id, responsibilityId: readResp!.id });
      await ownerDb.db
        .insert(backofficeUserRoles)
        .values({ userId: readUser!.id, roleId: readRole!.id, grantedBy: adminUser!.id });

      redis = createRedis(adminConfig);
      await redis.connect();
      app = await buildApp(adminConfig, { database: adminDb, redis });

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
      manageCookie = await login("sales-import-admin@backoffice.example");
      readOnlyCookie = await login("sales-import-reader@backoffice.example");
      noPermCookie = await login("sales-import-none@backoffice.example");
    });

    afterAll(async () => {
      await app?.close();
      redis?.disconnect();
      await adminDb?.close();
      await ownerDb?.close();
      await redisContainer?.stop();
      await pg?.stop();
    });

    const req = async (
      method: "GET" | "POST",
      url: string,
      cookie: string,
      payload?: Record<string, unknown>,
    ) =>
      app.inject({
        method,
        url,
        headers: {
          ...(cookie ? { cookie } : {}),
          ...(method !== "GET" ? { origin, "x-requested-with": "admin" } : {}),
        },
        ...(payload !== undefined ? { payload } : {}),
      });

    it("enforces 401 and 403 on template, preview, and commit routes", async () => {
      const templateNoAuth = await req("GET", "/admin/employees/v1/import/template", "");
      expect(templateNoAuth.statusCode).toBe(401);
      expect(
        (await req("GET", "/admin/employees/v1/import/template", readOnlyCookie)).statusCode,
      ).toBe(403);
      expect(
        (await req("GET", "/admin/employees/v1/import/template", noPermCookie)).statusCode,
      ).toBe(403);

      for (const [url, payload] of [
        ["/admin/employees/v1/import/preview", { csv: "a" }],
        [
          "/admin/employees/v1/import/commit",
          { csv: "a", digest: "0".repeat(64), reason: "test import" },
        ],
      ] as const) {
        expect((await req("POST", url, "", payload)).statusCode, `401 ${url}`).toBe(401);
        expect(
          (await req("POST", url, readOnlyCookie, payload)).statusCode,
          `403 read ${url}`,
        ).toBe(403);
        expect((await req("POST", url, noPermCookie, payload)).statusCode, `403 none ${url}`).toBe(
          403,
        );
      }
    });

    it("downloads the CSV template with section 15 header columns", async () => {
      const res = await req("GET", "/admin/employees/v1/import/template", manageCookie);
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.body.trim()).toBe(EMPLOYEE_IMPORT_HEADERS.join(","));
    });

    it("rejects missing, unknown, and repeated headers cleanly", async () => {
      const badHeaderCsv = "employee_id,employee_id,unknown_col\nE1,E1,foo";
      const res = await req("POST", "/admin/employees/v1/import/preview", manageCookie, {
        csv: badHeaderCsv,
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().reason).toBe("EMPLOYEES_IMPORT_INVALID_HEADERS");
      expect(res.json().detail).toContain("missing:");
      expect(res.json().detail).toContain("unknown:");
      expect(res.json().detail).toContain("repeated:");
    });

    it("never repeats the first row of a file that has no header", async () => {
      const res = await req("POST", "/admin/employees/v1/import/preview", manageCookie, {
        csv: "E1,Asha Rao,9876500077,asha.leak@example.com\nE2,B,9876500078,b@example.com",
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().detail).toContain("unknown: column 1, 2, 3, 4");
      expect(res.body).not.toMatch(/Asha|9876500077|asha\.leak/);
    });

    it("skips empty rows and keeps the row numbers of the file", async () => {
      const row = (code: string) => [
        code,
        ...Array<string>(EMPLOYEE_IMPORT_HEADERS.length - 1).fill(""),
      ];
      const lines = buildCsv([row("GAP1"), row(""), row("GAP2")]).split("\n");
      lines.splice(1, 0, "");
      const res = await req("POST", "/admin/employees/v1/import/preview", manageCookie, {
        csv: [...lines, row("").join(","), ""].join("\n"),
      });
      expect(res.statusCode).toBe(200);
      expect([...new Set(res.json().errors.map((item: { row: number }) => item.row))]).toEqual([
        3, 5,
      ]);
    });

    it("reports row errors for bad rows, duplicates, loops, two tops, and tail mapping rules without saving or echoing PII", async () => {
      const badMobile = "9876500099";
      const badEmail = "leakcheck@example.com";
      const csv = buildCsv([
        // Row 2: valid top person
        [
          "TOP1",
          "Top One",
          "9876500001",
          "top1@example.com",
          "national sales head",
          "SALES_MANAGER",
          "",
          "",
          "",
          "2026-01-01",
          "HQ Street 1",
          "Mumbai",
          "400001",
          "",
          "",
          "",
          "",
        ],
        // Row 3: second top person + duplicate mobile/email with row 4
        [
          "TOP2",
          "Top Two",
          badMobile,
          badEmail,
          "National Sales Head",
          "sales_manager",
          "",
          "",
          "",
          "2026-01-01",
          "HQ Street 2",
          "Mumbai",
          "400001",
          "",
          "",
          "",
          "",
        ],
        // Row 4: duplicate code (TOP1), duplicate mobile & email, bad pincode, unknown role
        [
          "top1",
          "Dup Code",
          badMobile,
          badEmail,
          "Zonal Head",
          "nonexistent_role",
          "TOP1",
          "North",
          "",
          "2026-02-30",
          "Addr",
          "Delhi",
          "123",
          "",
          "",
          "",
          "",
        ],
        // Row 5 & Row 6: loop A <-> B
        [
          "LOOPA",
          "Loop A",
          "9876500005",
          "loopa@example.com",
          "Zonal Head",
          "sales_manager",
          "LOOPB",
          "East",
          "",
          "2026-01-01",
          "Addr",
          "Kolkata",
          "700001",
          "",
          "",
          "",
          "",
        ],
        [
          "LOOPB",
          "Loop B",
          "9876500006",
          "loopb@example.com",
          "State Head",
          "sales_executive",
          "LOOPA",
          "East",
          "WB",
          "2026-01-01",
          "Addr",
          "Kolkata",
          "700001",
          "",
          "",
          "",
          "",
        ],
        // Row 7: tail mapping self
        [
          "TAILV",
          "Tail Viewer",
          "9876500007",
          "tailv@example.com",
          "Zonal Head",
          "sales_manager",
          "TOP1",
          "West",
          "",
          "2026-01-01",
          "Addr",
          "Pune",
          "411001",
          "",
          "",
          "",
          "TAILV",
        ],
        // Row 8: tail mapping already in subtree (TAILSUB2 reports to TAILSUB)
        [
          "TAILSUB",
          "Tail Sub",
          "9876500008",
          "tailsub@example.com",
          "State Head",
          "sales_executive",
          "TAILV",
          "West",
          "MH",
          "2026-01-01",
          "Addr",
          "Pune",
          "411001",
          "",
          "",
          "",
          "TAILSUB2",
        ],
        // Row 9: tail mapping duplicate (TOP1;TOP1)
        [
          "TAILSUB2",
          "Tail Sub 2",
          "9876500009",
          "tailsub2@example.com",
          "State Head",
          "sales_executive",
          "TAILSUB",
          "West",
          "MH",
          "2026-01-01",
          "Addr",
          "Pune",
          "411001",
          "",
          "",
          "",
          "TOP1;TOP1",
        ],
        // Row 10: tail mapping unknown employee
        [
          "TAILUNK",
          "Tail Unknown",
          "9876500010",
          "tailunk@example.com",
          "State Head",
          "sales_executive",
          "TAILV",
          "West",
          "MH",
          "2026-01-01",
          "Addr",
          "Pune",
          "411001",
          "",
          "",
          "",
          "UNKNOWN_EMP",
        ],
      ]);

      const previewRes = await req("POST", "/admin/employees/v1/import/preview", manageCookie, {
        csv,
      });
      expect(previewRes.statusCode).toBe(200);
      const preview = previewRes.json();
      expect(preview.valid).toBe(false);
      expect(preview.totalRows).toBe(9);
      expect(preview.errorRows).toBeGreaterThan(0);
      expect(previewRes.body).not.toContain(badMobile);
      expect(previewRes.body).not.toContain(badEmail);

      const hasErr = (row: number, column: string, code: string) =>
        preview.errors.some(
          (e: { row: number; column: string; code: string }) =>
            e.row === row && e.column === column && e.code === code,
        );

      expect(hasErr(3, "manager_employee_id", "FIELD_TOP_EMPLOYEE_EXISTS")).toBe(true);
      expect(hasErr(4, "employee_id", "FIELD_EMPLOYEE_CODE_EXISTS")).toBe(true);
      expect(hasErr(4, "mobile", "FIELD_MOBILE_EXISTS")).toBe(true);
      expect(hasErr(4, "email", "FIELD_EMAIL_EXISTS")).toBe(true);
      expect(hasErr(4, "role", "FIELD_ROLE_INVALID")).toBe(true);
      expect(hasErr(4, "work_pincode", "FIELD_INVALID_PINCODE")).toBe(true);
      expect(hasErr(4, "date_of_joining", "FIELD_INVALID_DATE")).toBe(true);
      expect(hasErr(5, "manager_employee_id", "FIELD_HIERARCHY_LOOP")).toBe(true);
      expect(hasErr(6, "manager_employee_id", "FIELD_HIERARCHY_LOOP")).toBe(true);
      expect(hasErr(7, "tail_mapped_employee_ids", "FIELD_TAIL_SELF_FORBIDDEN")).toBe(true);
      expect(hasErr(8, "tail_mapped_employee_ids", "FIELD_TAIL_ALREADY_IN_SUBTREE")).toBe(true);
      expect(hasErr(9, "tail_mapped_employee_ids", "FIELD_TAIL_DUPLICATE")).toBe(true);
      expect(hasErr(10, "tail_mapped_employee_ids", "FIELD_EMPLOYEE_INVALID")).toBe(true);

      // Nothing saved on preview or failed commit
      expect(await ownerDb.db.select().from(salesEmployees)).toHaveLength(0);
      const commitBad = await req("POST", "/admin/employees/v1/import/commit", manageCookie, {
        csv,
        digest: preview.digest,
        reason: "Should fail validation",
      });
      expect(commitBad.statusCode).toBe(422);
      expect(await ownerDb.db.select().from(salesEmployees)).toHaveLength(0);
    });

    it("imports a reverse-ordered hierarchy with BOM, CRLF, quoted fields, tail mappings, history, audit, and blocks wrong digest, replay, and concurrent commits", async () => {
      const csvBody = [
        csvRow(EMPLOYEE_IMPORT_HEADERS),
        // Bottom level first, quoting commas in address
        csvRow([
          "SH_WEST",
          "State Head West",
          "9876540003",
          "sh.west@example.com",
          "state head",
          "sales_executive",
          "zh_west",
          "west",
          "Maharashtra",
          "2026-02-01",
          "12, MG Road, Floor 2",
          "Pune",
          "411001",
          "Pune",
          "West-1",
          "9876540099",
          "",
        ]),
        // Middle level with tail mapping to SH_EAST (outside its subtree)
        csvRow([
          "ZH_WEST",
          "Zonal Head West",
          "9876540002",
          "zh.west@example.com",
          "Zonal Head",
          "sales_manager",
          "nsh_1",
          "West",
          "",
          "2026-01-15",
          "Tower A, BKC",
          "Mumbai",
          "400051",
          "",
          "",
          "",
          "sh_east",
        ]),
        csvRow([
          "SH_EAST",
          "State Head East",
          "9876540004",
          "sh.east@example.com",
          "State Head",
          "sales_executive",
          "NSH_1",
          "East",
          "West Bengal",
          "2026-02-10",
          "Salt Lake Sector V",
          "Kolkata",
          "700091",
          "",
          "",
          "",
          "",
        ]),
        // Top level last
        csvRow([
          "NSH_1",
          "National Sales Head",
          "9876540001",
          "nsh1@example.com",
          "National Sales Head",
          "sales_manager",
          "",
          "",
          "",
          "2026-01-01",
          "Corporate HQ",
          "Mumbai",
          "400001",
          "",
          "",
          "",
          "",
        ]),
      ].join("\r\n");
      const csv = `\uFEFF${csvBody}`;

      const previewRes = await req("POST", "/admin/employees/v1/import/preview", manageCookie, {
        csv,
      });
      expect(previewRes.statusCode).toBe(200);
      const preview = previewRes.json();
      expect(preview.valid).toBe(true);
      expect(preview.totalRows).toBe(4);
      expect(preview.validRows).toBe(4);
      expect(preview.errorRows).toBe(0);
      expect(preview.tailMappingCount).toBe(1);

      // Wrong digest refused
      const wrongDigest = await req("POST", "/admin/employees/v1/import/commit", manageCookie, {
        csv,
        digest: "f".repeat(64),
        reason: "Wrong digest test",
      });
      expect(wrongDigest.statusCode).toBe(422);
      expect(wrongDigest.json().reason).toBe("EMPLOYEES_IMPORT_DIGEST_MISMATCH");

      // Concurrent commits: exactly one wins, one is refused cleanly
      const [c1, c2] = await Promise.all([
        req("POST", "/admin/employees/v1/import/commit", manageCookie, {
          csv,
          digest: preview.digest,
          reason: "Initial org import",
        }),
        req("POST", "/admin/employees/v1/import/commit", manageCookie, {
          csv,
          digest: preview.digest,
          reason: "Concurrent org import",
        }),
      ]);
      const statuses = [c1.statusCode, c2.statusCode].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 422]);

      const savedEmps = await ownerDb.db.select().from(salesEmployees);
      expect(savedEmps).toHaveLength(4);
      const savedTails = await ownerDb.db.select().from(salesTailMappings);
      expect(savedTails).toHaveLength(1);
      const savedHistory = await ownerDb.db.select().from(salesEmployeeHistory);
      expect(savedHistory.filter((h) => h.kind === "create")).toHaveLength(4);
      expect(savedHistory.filter((h) => h.kind === "tail_mapping_add")).toHaveLength(1);
      expect((savedHistory[0]?.changes as { source?: string }).source).toBe("import");

      // Repeated commit refused cleanly
      const repeatRes = await req("POST", "/admin/employees/v1/import/commit", manageCookie, {
        csv,
        digest: preview.digest,
        reason: "Duplicate commit",
      });
      expect(repeatRes.statusCode).toBe(422);

      // Audit log has counts and digest only, NO mobile/email/address
      const audits = await ownerDb.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "admin.employee.import"));
      expect(audits).toHaveLength(1);
      const auditJson = JSON.stringify(audits[0]);
      expect(auditJson).toContain(preview.digest);
      expect(auditJson).not.toContain("9876540001");
      expect(auditJson).not.toContain("nsh1@example.com");
      expect(auditJson).not.toContain("Corporate HQ");

      // Metrics include privileged_change event
      const metricsRes = await app.inject({ method: "GET", url: "/metrics" });
      expect(metricsRes.body).toContain(
        'admin_security_events_total{category="privileged_change",outcome="success"}',
      );
    });

    it("previews and commits 2,000 rows in a few seconds", async () => {
      // NSH_1 already exists in DB from previous test; attach 2,000 new employees under NSH_1
      const rows: string[][] = [];
      for (let i = 1; i <= 2000; i++) {
        const code = `BULK${String(i).padStart(4, "0")}`;
        const isZonal = i <= 20;
        const managerCode = isZonal
          ? "NSH_1"
          : `BULK${String(((i - 21) % 20) + 1).padStart(4, "0")}`;
        rows.push([
          code,
          `Bulk Employee ${i}`,
          `8${String(100000000 + i)}`,
          `bulk${i}@example.com`,
          isZonal ? "Zonal Head" : "State Head",
          isZonal ? "sales_manager" : "sales_executive",
          managerCode,
          "North",
          isZonal ? "" : "Delhi",
          "2026-03-01",
          `Bulk Street ${i}`,
          "Delhi",
          "110001",
          "",
          "",
          "",
          "",
        ]);
      }
      // Reverse order so State Heads appear before Zonal Heads
      rows.reverse();
      const csv = buildCsv(rows);

      const t0 = performance.now();
      const previewRes = await req("POST", "/admin/employees/v1/import/preview", manageCookie, {
        csv,
      });
      const previewMs = performance.now() - t0;
      expect(previewRes.statusCode).toBe(200);
      expect(previewRes.json().valid).toBe(true);
      expect(previewRes.json().totalRows).toBe(2000);

      const t1 = performance.now();
      const commitRes = await req("POST", "/admin/employees/v1/import/commit", manageCookie, {
        csv,
        digest: previewRes.json().digest,
        reason: "2000-row benchmark import",
      });
      const commitMs = performance.now() - t1;
      expect(commitRes.statusCode).toBe(200);
      expect(commitRes.json().createdCount).toBe(2000);

      console.info(
        `[SALES-3 benchmark] 2000 rows preview=${previewMs.toFixed(0)}ms commit=${commitMs.toFixed(0)}ms`,
      );
      expect(previewMs).toBeLessThan(10_000);
      expect(commitMs).toBeLessThan(10_000);
    }, 60_000);
  },
);
