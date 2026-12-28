import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { hashPassword } from "@rd/server-kit/password";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { desc, eq, sql } from "drizzle-orm";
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
  auditLog,
  backofficeUsers,
  salesEmployeeHistory,
  salesEmployees,
  salesLevelHistory,
  salesLevels,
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
  console.warn("SKIP sales employees & hierarchy integration: container runtime unavailable.");
}

function cookieFrom(res: { headers: Record<string, number | string | string[] | undefined> }) {
  const raw = res.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : typeof raw === "string" ? raw : undefined;
  return first ? first.split(";")[0]! : "";
}

describe.skipIf(!available)(
  "SALES-2 Employees & Hierarchy Integration (Postgres as admin_app)",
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

    let level1Id: string;
    let level2Id: string;
    let level3Id: string;
    let salesExecRoleId: string;
    let salesMgrRoleId: string;
    let adminRoleId: string;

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
            email: "sales-admin@backoffice.example",
            name: "Sales Admin",
            role: "admin",
            passwordHash,
            mustChange: false,
          },
          {
            email: "sales-reader@backoffice.example",
            name: "Sales Reader",
            role: "officer",
            passwordHash,
            mustChange: false,
          },
          {
            email: "sales-none@backoffice.example",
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
          name: "sales_read_only",
          description: "Read employees and hierarchy",
          status: "active",
        })
        .returning();
      await ownerDb.db.insert(backofficeResponsibilityPermissions).values([
        { responsibilityId: readResp!.id, permission: "admin.employees.read" },
        { responsibilityId: readResp!.id, permission: "admin.hierarchy.read" },
      ]);
      const [readRole] = await ownerDb.db
        .insert(backofficeRoles)
        .values({
          portal: "admin",
          name: "sales_reader_role",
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

      const levels = await ownerDb.db.select().from(salesLevels);
      level1Id = levels.find((l) => l.rank === 1)!.id;
      level2Id = levels.find((l) => l.rank === 2)!.id;
      level3Id = levels.find((l) => l.rank === 3)!.id;

      const roles = await ownerDb.db.select().from(backofficeRoles);
      salesExecRoleId = roles.find((r) => r.portal === "sales" && r.name === "sales_executive")!.id;
      salesMgrRoleId = roles.find((r) => r.portal === "sales" && r.name === "sales_manager")!.id;
      adminRoleId = roles.find((r) => r.portal === "admin" && r.name === "admin")!.id;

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
      manageCookie = await login("sales-admin@backoffice.example");
      readOnlyCookie = await login("sales-reader@backoffice.example");
      noPermCookie = await login("sales-none@backoffice.example");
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
      method: "GET" | "POST" | "PATCH",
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

    it("enforces 401 and 403 permissions on every employee and hierarchy route", async () => {
      const id = randomUUID();
      const readRoutes: string[] = [
        "/admin/employees/v1",
        `/admin/employees/v1/${id}`,
        `/admin/employees/v1/${id}/history`,
        "/admin/hierarchy/v1/levels",
        "/admin/hierarchy/v1/tree",
        `/admin/hierarchy/v1/path/${id}`,
        `/admin/hierarchy/v1/tail-mappings/${id}`,
      ];
      for (const url of readRoutes) {
        expect((await req("GET", url, "")).statusCode, `401 ${url}`).toBe(401);
        expect((await req("GET", url, noPermCookie)).statusCode, `403 ${url}`).toBe(403);
      }

      const writeRoutes: Array<["POST" | "PATCH", string, Record<string, unknown>]> = [
        ["POST", "/admin/employees/v1", { reason: "test" }],
        ["PATCH", `/admin/employees/v1/${id}`, { expectedVersion: 1, reason: "test" }],
        [
          "POST",
          `/admin/employees/v1/${id}/move`,
          { managerId: null, expectedVersion: 1, reason: "test" },
        ],
        [
          "POST",
          `/admin/employees/v1/${id}/deactivate`,
          { lastWorkingDate: "2026-12-28", newOwnerId: id, expectedVersion: 1, reason: "test" },
        ],
        ["POST", `/admin/employees/v1/${id}/reactivate`, { expectedVersion: 1, reason: "test" }],
        ["POST", "/admin/hierarchy/v1/levels", { label: "X", reason: "test" }],
        ["PATCH", `/admin/hierarchy/v1/levels/${id}`, { expectedVersion: 1, reason: "test" }],
        [
          "POST",
          "/admin/hierarchy/v1/levels/reorder",
          { items: [{ id, expectedVersion: 1 }], reason: "test" },
        ],
        ["POST", `/admin/hierarchy/v1/levels/${id}/retire`, { expectedVersion: 1, reason: "test" }],
        [
          "POST",
          "/admin/hierarchy/v1/tail-mappings",
          { viewerEmployeeId: id, targetEmployeeId: id, reason: "test" },
        ],
        ["POST", `/admin/hierarchy/v1/tail-mappings/${id}/remove`, { reason: "test" }],
      ];
      for (const [method, url, body] of writeRoutes) {
        expect((await req(method, url, "", body)).statusCode, `401 ${method} ${url}`).toBe(401);
        expect(
          (await req(method, url, readOnlyCookie, body)).statusCode,
          `403 ${method} ${url}`,
        ).toBe(403);
      }
    });

    it("supports full employee lifecycle, rules, concurrency, deactivate/reactivate, masking, and audit without PII", async () => {
      const createTop = await req("POST", "/admin/employees/v1", manageCookie, {
        employeeCode: "NSH001",
        fullName: "National Head",
        mobile: "9000000001",
        email: "nsh@example.com",
        levelId: level1Id,
        roleId: salesMgrRoleId,
        managerId: null,
        dateOfJoining: "2026-01-01",
        workAddress: "HQ Tower 1",
        workCity: "Mumbai",
        workPincode: "400001",
        reason: "Initial national head",
      });
      expect(createTop.statusCode, createTop.body).toBe(201);
      const top = createTop.json();

      // Only one active top employee allowed
      const secondTop = await req("POST", "/admin/employees/v1", manageCookie, {
        employeeCode: "NSH002",
        fullName: "Second Head",
        mobile: "9000000002",
        email: "nsh2@example.com",
        levelId: level1Id,
        roleId: salesMgrRoleId,
        managerId: null,
        dateOfJoining: "2026-01-01",
        workAddress: "HQ",
        workCity: "Mumbai",
        workPincode: "400001",
        reason: "Should fail",
      });
      expect(secondTop.statusCode).toBe(422);
      expect(secondTop.json().fieldErrors.managerId).toBe("FIELD_TOP_EMPLOYEE_EXISTS");

      // Non-sales role refused
      const badRole = await req("POST", "/admin/employees/v1", manageCookie, {
        employeeCode: "ZON001",
        fullName: "Zonal North",
        mobile: "9000000003",
        email: "zn@example.com",
        levelId: level2Id,
        roleId: adminRoleId,
        managerId: top.id,
        zone: "North",
        dateOfJoining: "2026-01-02",
        workAddress: "North Office",
        workCity: "Delhi",
        workPincode: "110001",
        reason: "Bad role",
      });
      expect(badRole.statusCode).toBe(422);
      expect(badRole.json().fieldErrors.roleId).toBe("FIELD_ROLE_INVALID");

      // Create two zonal heads and two state heads
      const zNorth = (
        await req("POST", "/admin/employees/v1", manageCookie, {
          employeeCode: "ZON001",
          fullName: "Zonal North",
          mobile: "9000000011",
          email: "znorth@example.com",
          levelId: level2Id,
          roleId: salesMgrRoleId,
          managerId: top.id,
          zone: "North",
          dateOfJoining: "2026-01-02",
          workAddress: "North Office",
          workCity: "Delhi",
          workPincode: "110001",
          reason: "Onboard north head",
        })
      ).json();

      const zSouth = (
        await req("POST", "/admin/employees/v1", manageCookie, {
          employeeCode: "ZON002",
          fullName: "Zonal South",
          mobile: "9000000012",
          email: "zsouth@example.com",
          levelId: level2Id,
          roleId: salesMgrRoleId,
          managerId: top.id,
          zone: "South",
          dateOfJoining: "2026-01-02",
          workAddress: "South Office",
          workCity: "Bengaluru",
          workPincode: "560001",
          reason: "Onboard south head",
        })
      ).json();

      const sDelhi = (
        await req("POST", "/admin/employees/v1", manageCookie, {
          employeeCode: "STA001",
          fullName: "State Delhi",
          mobile: "9000000021",
          email: "sdelhi@example.com",
          levelId: level3Id,
          roleId: salesExecRoleId,
          managerId: zNorth.id,
          zone: "North",
          state: "Delhi",
          dateOfJoining: "2026-01-03",
          workAddress: "CP",
          workCity: "Delhi",
          workPincode: "110002",
          reason: "Onboard state head",
        })
      ).json();

      // List masks mobile; detail masks for .read and shows full + audits for .manage
      const listRes = await req("GET", "/admin/employees/v1?search=ZON001", readOnlyCookie);
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().items[0].mobileMasked).toBe("******0011");
      expect(listRes.json().items[0].mobile).toBeUndefined();

      const detailReadOnly = await req("GET", `/admin/employees/v1/${zNorth.id}`, readOnlyCookie);
      expect(detailReadOnly.statusCode).toBe(200);
      expect(detailReadOnly.json().mobile).toBeNull();
      expect(detailReadOnly.json().mobileMasked).toBe("******0011");

      const detailManage = await req("GET", `/admin/employees/v1/${zNorth.id}`, manageCookie);
      expect(detailManage.statusCode).toBe(200);
      expect(detailManage.json().mobile).toBe("9000000011");

      // Stale version gives 409
      const staleEdit = await req("PATCH", `/admin/employees/v1/${sDelhi.id}`, manageCookie, {
        fullName: "Stale Name",
        expectedVersion: 99,
        reason: "Stale version test",
      });
      expect(staleEdit.statusCode).toBe(409);

      // Code cannot be changed
      const codeChange = await req("PATCH", `/admin/employees/v1/${sDelhi.id}`, manageCookie, {
        employeeCode: "OTHER",
        expectedVersion: sDelhi.version,
        reason: "Attempt code change",
      });
      expect(codeChange.statusCode).toBe(422);
      expect(codeChange.json().fieldErrors.employeeCode).toBe("FIELD_IMMUTABLE");

      // Edit mobile bumps generation
      const editRes = await req("PATCH", `/admin/employees/v1/${sDelhi.id}`, manageCookie, {
        mobile: "9000000022",
        expectedVersion: sDelhi.version,
        reason: "Updated mobile number",
      });
      expect(editRes.statusCode).toBe(200);
      expect(editRes.json().generation).toBe(1);
      const sDelhiV2 = editRes.json();

      // Concurrent moves on same employee: exactly one wins, other gets 409
      const [m1, m2] = await Promise.all([
        req("POST", `/admin/employees/v1/${sDelhiV2.id}/move`, manageCookie, {
          managerId: zSouth.id,
          expectedVersion: sDelhiV2.version,
          reason: "Parallel move 1",
        }),
        req("POST", `/admin/employees/v1/${sDelhiV2.id}/move`, manageCookie, {
          managerId: zSouth.id,
          expectedVersion: sDelhiV2.version,
          reason: "Parallel move 2",
        }),
      ]);
      expect([m1.statusCode, m2.statusCode].sort()).toEqual([200, 409]);

      // Concurrent level edit on manager (level2 -> level3) + move of report under that manager:
      // advisory lock serializes them so no wrong-level assignment is ever committed.
      const zNorthDetail = (
        await req("GET", `/admin/employees/v1/${zNorth.id}`, manageCookie)
      ).json();
      const sDelhiLatest = (
        await req("GET", `/admin/employees/v1/${sDelhi.id}`, manageCookie)
      ).json();
      const [demoteMgr, moveReport] = await Promise.all([
        req("PATCH", `/admin/employees/v1/${zNorth.id}`, manageCookie, {
          levelId: level3Id,
          state: "Delhi",
          expectedVersion: zNorthDetail.version,
          reason: "Demote zonal to state",
        }),
        req("POST", `/admin/employees/v1/${sDelhi.id}/move`, manageCookie, {
          managerId: zNorth.id,
          expectedVersion: sDelhiLatest.version,
          reason: "Move under zNorth",
        }),
      ]);
      expect([demoteMgr.statusCode, moveReport.statusCode].sort()).toEqual([200, 422]);

      // Tree and path reads
      const treeRoot = await req("GET", "/admin/hierarchy/v1/tree", readOnlyCookie);
      expect(treeRoot.statusCode).toBe(200);
      expect(treeRoot.json().items[0]).toMatchObject({
        id: top.id,
        directReportCount: 2,
        totalSubtreeCount: 3,
      });
      const expectedMgrId = moveReport.statusCode === 200 ? zNorth.id : zSouth.id;
      const pathRes = await req("GET", `/admin/hierarchy/v1/path/${sDelhi.id}`, readOnlyCookie);
      expect(pathRes.statusCode).toBe(200);
      expect(pathRes.json().items.map((n: { id: string }) => n.id)).toEqual([
        top.id,
        expectedMgrId,
        sDelhi.id,
      ]);

      if (moveReport.statusCode === 200) {
        const movedBack = await req("POST", `/admin/employees/v1/${sDelhi.id}/move`, manageCookie, {
          managerId: zSouth.id,
          expectedVersion: moveReport.json().version,
          reason: "Place under zSouth for deactivate test",
        });
        expect(movedBack.statusCode).toBe(200);
      }

      // Tail mappings: add, refuse self/duplicate/subtree, remove
      const selfTail = await req("POST", "/admin/hierarchy/v1/tail-mappings", manageCookie, {
        viewerEmployeeId: zNorth.id,
        targetEmployeeId: zNorth.id,
        reason: "Self tail",
      });
      expect(selfTail.statusCode).toBe(422);

      const subtreeTail = await req("POST", "/admin/hierarchy/v1/tail-mappings", manageCookie, {
        viewerEmployeeId: zSouth.id,
        targetEmployeeId: sDelhi.id,
        reason: "Already in subtree",
      });
      expect(subtreeTail.statusCode).toBe(422);
      expect(subtreeTail.json().fieldErrors.targetEmployeeId).toBe("FIELD_TAIL_ALREADY_IN_SUBTREE");

      const addTail = await req("POST", "/admin/hierarchy/v1/tail-mappings", manageCookie, {
        viewerEmployeeId: zNorth.id,
        targetEmployeeId: zSouth.id,
        reason: "Cross-zone cover",
      });
      expect(addTail.statusCode).toBe(201);
      const tailId = addTail.json().id;

      // Deactivate zSouth with newOwner = top (moves sDelhi to top, removes tail mapping, bumps generation)
      const zSouthLatest = (
        await req("GET", `/admin/employees/v1/${zSouth.id}`, manageCookie)
      ).json();
      const deact = await req("POST", `/admin/employees/v1/${zSouth.id}/deactivate`, manageCookie, {
        lastWorkingDate: "2026-12-28",
        newOwnerId: top.id,
        expectedVersion: zSouthLatest.version,
        reason: "Resigned",
      });
      expect(deact.statusCode, deact.body).toBe(200);
      expect(deact.json().status).toBe("inactive");
      expect(deact.json().generation).toBe(1);

      const [movedReport] = await ownerDb.db
        .select()
        .from(salesEmployees)
        .where(eq(salesEmployees.id, sDelhi.id));
      expect(movedReport?.managerId).toBe(top.id);

      const [tailRow] = await ownerDb.db
        .select()
        .from(salesTailMappings)
        .where(eq(salesTailMappings.id, tailId));
      expect(tailRow?.status).toBe("removed");

      // Reactivate zSouth succeeds and does NOT restore removed tail mapping
      const react = await req("POST", `/admin/employees/v1/${zSouth.id}/reactivate`, manageCookie, {
        expectedVersion: deact.json().version,
        reason: "Rejoined",
      });
      expect(react.statusCode, react.body).toBe(200);
      expect(react.json().status).toBe("active");
      const [tailAfterReact] = await ownerDb.db
        .select()
        .from(salesTailMappings)
        .where(eq(salesTailMappings.id, tailId));
      expect(tailAfterReact?.status).toBe("removed");

      // History is paged and audit_log contains no PII (mobile, email, address)
      const hist = await req(
        "GET",
        `/admin/employees/v1/${sDelhi.id}/history?limit=2`,
        readOnlyCookie,
      );
      expect(hist.statusCode).toBe(200);
      expect(hist.json().items.length).toBe(2);
      expect(hist.json().nextCursor).toBeTruthy();

      const audits = await ownerDb.db.select().from(auditLog).orderBy(desc(auditLog.at));
      const serializedAudit = JSON.stringify(audits);
      expect(serializedAudit).not.toContain("9000000011");
      expect(serializedAudit).not.toContain("9000000022");
      expect(serializedAudit).not.toContain("znorth@example.com");
      expect(serializedAudit).not.toContain("North Office");
    });

    it("refuses level reorder or flag tightening or retire when active employees would break", async () => {
      const levelsRes = await req("GET", "/admin/hierarchy/v1/levels", readOnlyCookie);
      expect(levelsRes.statusCode).toBe(200);
      const active = levelsRes
        .json()
        .items.filter((l: { status: string }) => l.status === "active");
      const l1 = active.find((l: { rank: number }) => l.rank === 1);
      const l2 = active.find((l: { rank: number }) => l.rank === 2);
      const l3 = active.find((l: { rank: number }) => l.rank === 3);

      // Retire top level refused
      const retireTop = await req(
        "POST",
        `/admin/hierarchy/v1/levels/${l1.id}/retire`,
        manageCookie,
        {
          expectedVersion: l1.version,
          reason: "Cannot retire top",
        },
      );
      expect(retireTop.statusCode).toBe(422);

      // Retire level 3 while active employee uses it refused
      const retireL3 = await req(
        "POST",
        `/admin/hierarchy/v1/levels/${l3.id}/retire`,
        manageCookie,
        {
          expectedVersion: l3.version,
          reason: "In use",
        },
      );
      expect(retireL3.statusCode).toBe(422);
      expect(retireL3.json().detail).toContain("active employee(s) affected");

      // Reorder that breaks active employee (swapping level 1 and level 2) refused
      const badReorder = await req("POST", "/admin/hierarchy/v1/levels/reorder", manageCookie, {
        items: [
          { id: l2.id, expectedVersion: l2.version },
          { id: l1.id, expectedVersion: l1.version },
          { id: l3.id, expectedVersion: l3.version },
        ],
        reason: "Invalid swap",
      });
      expect(badReorder.statusCode).toBe(422);
      expect(badReorder.json().detail).toContain("affected:");

      // Add a new level, rename it, then retire it cleanly (unused)
      const addLvl = await req("POST", "/admin/hierarchy/v1/levels", manageCookie, {
        label: "Territory Executive",
        requiresZone: true,
        requiresState: true,
        reason: "Add ground level",
      });
      expect(addLvl.statusCode).toBe(201);
      const lvl = addLvl.json();
      const renamed = await req("PATCH", `/admin/hierarchy/v1/levels/${lvl.id}`, manageCookie, {
        label: "Field Executive",
        expectedVersion: lvl.version,
        reason: "Rename level",
      });
      expect(renamed.statusCode).toBe(200);
      const retired = await req(
        "POST",
        `/admin/hierarchy/v1/levels/${lvl.id}/retire`,
        manageCookie,
        {
          expectedVersion: renamed.json().version,
          reason: "Retire unused level",
        },
      );
      expect(retired.statusCode).toBe(200);
      expect(retired.json().status).toBe("retired");

      const histRows = await ownerDb.db
        .select()
        .from(salesLevelHistory)
        .where(eq(salesLevelHistory.levelId, lvl.id));
      expect(histRows.length).toBe(3);

      const empHistRows = await ownerDb.db.select().from(salesEmployeeHistory);
      expect(empHistRows.length).toBeGreaterThan(0);
    });

    it("masks history, pages rows created together, and hands over the top position", async () => {
      const byCode = async (code: string) =>
        (await ownerDb.db.select().from(salesEmployees)).find((e) => e.employeeCode === code)!;
      const list = (query: string) => req("GET", `/admin/employees/v1?${query}`, readOnlyCookie);
      const top = await byCode("NSH001");
      const heir = await byCode("ZON002");
      const state = await byCode("STA001");

      const history = await req(
        "GET",
        `/admin/employees/v1/${state.id}/history?limit=100`,
        manageCookie,
      );
      expect(history.body).toContain("******0022");
      expect(history.body).not.toContain("9000000022");

      // A partial number must not reveal masked digits; the whole number still finds the person.
      expect((await list("search=90000")).json().items).toEqual([]);
      expect((await list("search=9000000022")).json().items).toHaveLength(1);
      expect((await list("search=%25")).json().items).toEqual([]);

      await ownerDb.db
        .update(salesEmployees)
        .set({ createdAt: sql`'2026-12-28 10:00:00.123456+00'::timestamptz` });
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page = (await list(`limit=1${cursor ? `&cursor=${cursor}` : ""}`)).json() as {
          items: { id: string }[];
          nextCursor: string | null;
        };
        seen.push(...page.items.map((e) => e.id));
        cursor = page.nextCursor;
      } while (cursor && seen.length < 20);
      const total = (await ownerDb.db.select().from(salesEmployees)).length;
      expect(new Set(seen).size).toBe(total);
      expect(seen).toHaveLength(total);

      const removed = (flag: string) =>
        req(
          "GET",
          `/admin/hierarchy/v1/tail-mappings/${heir.id}?includeRemoved=${flag}`,
          readOnlyCookie,
        );
      expect((await removed("true")).json().asTarget).toHaveLength(1);
      expect((await removed("false")).json().asTarget).toEqual([]);

      const leave = (lastWorkingDate: string) =>
        req("POST", `/admin/employees/v1/${top.id}/deactivate`, manageCookie, {
          lastWorkingDate,
          newOwnerId: heir.id,
          expectedVersion: top.version,
          reason: "Retired",
        });
      for (const date of ["2026-02-30", "2025-12-31"]) {
        const refused = await leave(date);
        expect(refused.statusCode).toBe(422);
        expect(refused.json().fieldErrors).toEqual({ lastWorkingDate: "FIELD_INVALID_DATE" });
      }
      const left = await leave("2026-12-28");
      expect(left.statusCode, left.body).toBe(200);
      expect(await byCode("ZON002")).toMatchObject({
        levelId: level1Id,
        managerId: null,
        version: heir.version + 1,
      });
      expect((await byCode("STA001")).managerId).toBe(heir.id);
      const root = await req("GET", "/admin/hierarchy/v1/tree", readOnlyCookie);
      expect(root.json().items.map((n: { id: string }) => n.id)).toEqual([heir.id]);

      // The former head can return only below the new one; one edit fixes level and manager.
      const back = (expectedVersion: number) =>
        req("POST", `/admin/employees/v1/${top.id}/reactivate`, manageCookie, {
          expectedVersion,
          reason: "Rejoined",
        });
      expect((await back(left.json().version)).json().fieldErrors.managerId).toBe(
        "FIELD_TOP_EMPLOYEE_EXISTS",
      );
      const edited = await req("PATCH", `/admin/employees/v1/${top.id}`, manageCookie, {
        levelId: level2Id,
        managerId: heir.id,
        zone: "West",
        expectedVersion: left.json().version,
        reason: "Returns as zonal head",
      });
      expect(edited.statusCode, edited.body).toBe(200);
      expect((await back(edited.json().version)).statusCode).toBe(200);
      expect(await byCode("NSH001")).toMatchObject({
        status: "active",
        lastWorkingDate: null,
        deactivationReason: null,
      });
    });

    describe("rules that must refuse", () => {
      let headId: string;
      let serial = 0;

      const create = async (overrides: Record<string, unknown> = {}) => {
        serial += 1;
        const res = await req("POST", "/admin/employees/v1", manageCookie, {
          employeeCode: `RULE${serial}`,
          fullName: `Rule Person ${serial}`,
          mobile: String(9100000000 + serial),
          email: `rule${serial}@example.com`,
          levelId: level2Id,
          roleId: salesMgrRoleId,
          managerId: headId,
          zone: "East",
          dateOfJoining: "2026-01-05",
          workAddress: "East Office",
          workCity: "Kolkata",
          workPincode: "700001",
          reason: "Rule test",
          ...overrides,
        });
        expect(res.statusCode, res.body).toBe(201);
        return res.json() as { id: string; version: number };
      };
      const act = (id: string, action: string, body: Record<string, unknown>) =>
        req("POST", `/admin/employees/v1/${id}/${action}`, manageCookie, {
          reason: "Rule test",
          ...body,
        });
      const leave = (person: { id: string; version: number }, newOwnerId: string) =>
        act(person.id, "deactivate", {
          lastWorkingDate: "2026-12-28",
          newOwnerId,
          expectedVersion: person.version,
        });
      const refusal = (res: Awaited<ReturnType<typeof req>>) => {
        expect(res.statusCode, res.body).toBe(422);
        return res.json().fieldErrors as Record<string, string>;
      };

      beforeAll(async () => {
        const rows = await ownerDb.db.select().from(salesEmployees);
        headId = rows.find((e) => e.status === "active" && e.managerId === null)!.id;
      });

      it("lets only one of two parallel edits through when both together would form a loop", async () => {
        const [a, b] = [await create(), await create()];
        const below = (person: { id: string; version: number }, managerId: string) =>
          req("PATCH", `/admin/employees/v1/${person.id}`, manageCookie, {
            levelId: level3Id,
            state: "West Bengal",
            managerId,
            expectedVersion: person.version,
            reason: "Parallel loop",
          });
        const results = await Promise.all([below(a, b.id), below(b, a.id)]);
        expect(results.map((r) => r.statusCode).sort()).toEqual([200, 422]);
        const rows = await ownerDb.db.select().from(salesEmployees);
        const managers = [a, b].map((p) => rows.find((e) => e.id === p.id)!.managerId);
        expect(managers).toContain(headId);
      });

      it("recovers an inactive employee whose manager left and whose level was retired with one edit", async () => {
        const manager = await create();
        const added = await req("POST", "/admin/hierarchy/v1/levels", manageCookie, {
          label: "Area Head",
          requiresZone: true,
          requiresState: false,
          reason: "Temporary level",
        });
        expect(added.statusCode, added.body).toBe(201);
        const person = await create({ levelId: added.json().id, managerId: manager.id });
        const left = await leave(person, manager.id);
        expect(left.statusCode, left.body).toBe(200);
        expect((await leave(manager, headId)).statusCode).toBe(200);
        const retired = await req(
          "POST",
          `/admin/hierarchy/v1/levels/${added.json().id}/retire`,
          manageCookie,
          { expectedVersion: added.json().version, reason: "Level closed" },
        );
        expect(retired.statusCode, retired.body).toBe(200);

        const stuck = await ownerDb.db
          .select()
          .from(salesEmployees)
          .where(eq(salesEmployees.id, person.id));
        const version = stuck[0]!.version;
        expect(refusal(await act(person.id, "reactivate", { expectedVersion: version }))).toEqual({
          levelId: "FIELD_LEVEL_INVALID",
          managerId: "FIELD_MANAGER_INVALID",
        });
        const edited = await req("PATCH", `/admin/employees/v1/${person.id}`, manageCookie, {
          levelId: level2Id,
          managerId: headId,
          expectedVersion: version,
          reason: "New place",
        });
        expect(edited.statusCode, edited.body).toBe(200);
        const back = await act(person.id, "reactivate", {
          expectedVersion: edited.json().version,
        });
        expect(back.statusCode, back.body).toBe(200);
      });

      it("refuses duplicates, bad new owners, repeated status changes and a bad cursor", async () => {
        const manager = await create();
        const report = await create({
          levelId: level3Id,
          state: "Bihar",
          managerId: manager.id,
        });
        const peer = await create({ levelId: level3Id, state: "Bihar" });
        const [saved] = await ownerDb.db
          .select()
          .from(salesEmployees)
          .where(eq(salesEmployees.id, peer.id));
        const copy = await req("POST", "/admin/employees/v1", manageCookie, {
          employeeCode: saved!.employeeCode.toLowerCase(),
          fullName: "Copy",
          mobile: saved!.mobile,
          email: saved!.email.toUpperCase(),
          levelId: level2Id,
          roleId: salesMgrRoleId,
          managerId: headId,
          zone: "East",
          dateOfJoining: "2026-01-05",
          workAddress: "East Office",
          workCity: "Kolkata",
          workPincode: "700001",
          reason: "Duplicate",
        });
        expect(refusal(copy)).toEqual({
          employeeCode: "FIELD_EMPLOYEE_CODE_EXISTS",
          mobile: "FIELD_MOBILE_EXISTS",
          email: "FIELD_EMAIL_EXISTS",
        });

        expect(refusal(await leave(manager, manager.id))).toEqual({
          newOwnerId: "FIELD_NEW_OWNER_INVALID",
        });
        expect(refusal(await leave(manager, report.id))).toEqual({
          newOwnerId: "FIELD_HIERARCHY_LOOP",
        });
        expect(refusal(await leave(manager, peer.id))).toEqual({
          newOwnerId: "FIELD_MANAGER_LEVEL_INVALID",
        });
        expect(
          refusal(await act(peer.id, "reactivate", { expectedVersion: peer.version })),
        ).toEqual({ status: "FIELD_ALREADY_ACTIVE" });
        const left = await leave(peer, headId);
        expect(left.statusCode, left.body).toBe(200);
        expect(refusal(await leave({ ...peer, version: left.json().version }, headId))).toEqual({
          status: "FIELD_ALREADY_INACTIVE",
        });
        expect(refusal(await leave(manager, peer.id))).toEqual({
          newOwnerId: "FIELD_NEW_OWNER_INVALID",
        });
        expect(
          refusal(await req("GET", "/admin/employees/v1?cursor=broken", manageCookie)),
        ).toEqual({ cursor: "FIELD_INVALID_CURSOR" });
      });

      it("refuses repeated and inactive tail mappings, repeated labels, retired levels and a partial reorder", async () => {
        const [viewer, target, gone] = [await create(), await create(), await create()];
        expect((await leave(gone, headId)).statusCode).toBe(200);
        const map = (viewerEmployeeId: string, targetEmployeeId: string) =>
          req("POST", "/admin/hierarchy/v1/tail-mappings", manageCookie, {
            viewerEmployeeId,
            targetEmployeeId,
            reason: "Rule test",
          });
        const mapped = await map(viewer.id, target.id);
        expect(mapped.statusCode, mapped.body).toBe(201);
        expect(refusal(await map(viewer.id, target.id))).toEqual({
          targetEmployeeId: "FIELD_TAIL_DUPLICATE",
        });
        expect(refusal(await map(viewer.id, gone.id))).toEqual({
          targetEmployeeId: "FIELD_EMPLOYEE_INVALID",
        });
        expect(refusal(await map(gone.id, target.id))).toEqual({
          viewerEmployeeId: "FIELD_EMPLOYEE_INVALID",
        });

        const level = (path: string, body: Record<string, unknown>) =>
          req("POST", `/admin/hierarchy/v1/levels${path}`, manageCookie, {
            reason: "Rule test",
            ...body,
          });
        const added = await level("", { label: "Cluster Head" });
        expect(added.statusCode, added.body).toBe(201);
        expect(refusal(await level("", { label: "cluster head" }))).toEqual({
          label: "FIELD_LEVEL_LABEL_EXISTS",
        });
        expect(
          refusal(
            await level("/reorder", {
              items: [{ id: added.json().id, expectedVersion: added.json().version }],
            }),
          ),
        ).toEqual({ items: "FIELD_REORDER_INVALID_SET" });
        const retired = await level(`/${added.json().id}/retire`, {
          expectedVersion: added.json().version,
        });
        expect(retired.statusCode, retired.body).toBe(200);
        expect(
          refusal(
            await level(`/${added.json().id}/retire`, { expectedVersion: retired.json().version }),
          ),
        ).toEqual({ status: "FIELD_LEVEL_RETIRED" });
      });
    });
  },
);
