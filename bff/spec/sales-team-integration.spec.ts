import { generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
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
  createSalesSessionManager,
  salesSessionCookieSettings,
} from "../src/modules/sales/auth.js";
import { createSalesRepository } from "../src/modules/sales/repository.js";
import { istDateString } from "../src/modules/sdk/attendance.js";
import { attendanceEvents, SALES_CLIENT_ID, sdkClients } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  backofficeRoles,
  salesEmployees,
  salesLevels,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales team integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");

describe.skipIf(!available)("SALES-34 Team List (Postgres as role app + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: ReturnType<typeof createDatabase>;
  let appDb: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const config = testConfig();

  let topId: string;
  let mgrAId: string;
  let empA1Id: string;
  let empA2Id: string;
  let inactiveEmpId: string;
  let peerMgrId: string;
  let tailMgrId: string;
  let chainedViewerId: string;

  const geoHeader = () => `19.076,72.8777,10,${Date.now()},precise,real`;

  async function signInField(employeeId: string) {
    const repo = createSalesRepository(appDb.db, config);
    const sessions = createSalesSessionManager(redis, config);
    const device = await repo.bindFieldDeviceAndCreateSession({
      employeeId,
      generation: 0,
      installId: randomUUID(),
      model: "Pixel",
      appVersion: "1.0.0",
      publicKey: exportKey(deviceKey()),
      tokenHash: randomUUID(),
    });
    return sessions.issueFieldAccess({
      sessionId: device!.sessionId,
      employeeId,
      deviceId: device!.deviceId,
      familyId: device!.familyId,
      generation: 0,
    });
  }

  async function signInWeb(employeeId: string) {
    const repo = createSalesRepository(appDb.db, config);
    const sessions = createSalesSessionManager(redis, config);
    const created = await repo.createWebSession({
      employeeId,
      generation: 0,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const sid = await sessions.issueWebSession({
      sessionId: created!.sessionId,
      employeeId,
      generation: 0,
    });
    const { name } = salesSessionCookieSettings(config);
    return `${name}=${sid.cookieValue}`;
  }

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();

    const baseUrl = pg.getConnectionUri();
    config.DATABASE_URL = baseUrl;
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    config.SALES_ORIGIN = "https://sales.example.test";

    owner = createDatabase(config);
    const setup = postgres(baseUrl, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fake-team-app'`;
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-team-admin'`;
      await migrate(owner.db, { migrationsFolder: drizzleDir });
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await setup
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await setup.end();
    }

    const appUrl = new URL(baseUrl);
    appUrl.username = "app";
    appUrl.password = "fake-team-app";
    appDb = createDatabase({ ...config, DATABASE_URL: appUrl.href });
    redis = createRedis(config);
    await redis.connect();

    await owner.db
      .insert(sdkClients)
      .values({
        id: SALES_CLIENT_ID,
        tenant: "rudrapay-default",
        name: "Sales",
        clientId: "internal-sales-field",
        secretHash: "",
        status: "disabled",
      })
      .onConflictDoNothing();

    const roles = await owner.db.select().from(backofficeRoles);
    const mgrRoleId = roles.find((r) => r.name === "sales_manager")!.id;
    const execRoleId = roles.find((r) => r.name === "sales_executive")!.id;

    const levels = await owner.db.select().from(salesLevels);
    const topLevelId = levels.find((l) => l.rank === 1)!.id;
    const zonalLevelId = levels.find((l) => l.rank === 2)!.id;
    const stateLevelId = levels.find((l) => l.rank === 3)!.id;

    const empBase = {
      dateOfJoining: "2026-01-01",
      workAddress: "HQ",
      workCity: "Mumbai",
      workPincode: "400001",
    };

    const [top] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "TOP01",
        fullName: "Top Head",
        mobile: "9910000001",
        email: "top01@example.com",
        levelId: topLevelId,
        roleId: mgrRoleId,
        managerId: null,
      })
      .returning();
    topId = top!.id;

    const [mgrA] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "MGRA",
        fullName: "Alpha Manager",
        mobile: "9910000002",
        email: "mgra@example.com",
        levelId: zonalLevelId,
        roleId: mgrRoleId,
        managerId: topId,
        zone: "West",
      })
      .returning();
    mgrAId = mgrA!.id;

    const [peerMgr] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "PEER1",
        fullName: "Stranger Manager",
        mobile: "9910000003",
        email: "peer1@example.com",
        levelId: zonalLevelId,
        roleId: mgrRoleId,
        managerId: topId,
        zone: "North",
      })
      .returning();
    peerMgrId = peerMgr!.id;

    const [tailMgr] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "TAIL1",
        fullName: "Tail Manager",
        mobile: "9910000004",
        email: "tail1@example.com",
        levelId: zonalLevelId,
        roleId: mgrRoleId,
        managerId: topId,
        zone: "South",
      })
      .returning();
    tailMgrId = tailMgr!.id;

    const [chainedViewer] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "CHAIN1",
        fullName: "Chained Viewer",
        mobile: "9910000008",
        email: "chain1@example.com",
        levelId: zonalLevelId,
        roleId: mgrRoleId,
        managerId: topId,
        zone: "East",
      })
      .returning();
    chainedViewerId = chainedViewer!.id;

    const [empA1] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "EMPA1",
        fullName: "Beta Exec",
        mobile: "9910000005",
        email: "empa1@example.com",
        levelId: stateLevelId,
        roleId: execRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Maharashtra",
      })
      .returning();
    empA1Id = empA1!.id;

    const [empA2] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "EMPA2",
        fullName: "Gamma Exec",
        mobile: "9910000006",
        email: "empa2@example.com",
        levelId: stateLevelId,
        roleId: execRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Gujarat",
      })
      .returning();
    empA2Id = empA2!.id;

    const [inactiveEmp] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "INACT1",
        fullName: "Inactive Exec",
        mobile: "9910000007",
        email: "inact1@example.com",
        levelId: stateLevelId,
        roleId: execRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Goa",
        status: "inactive",
        lastWorkingDate: "2026-06-01",
        deactivationReason: "Left",
      })
      .returning();
    inactiveEmpId = inactiveEmp!.id;

    // tailMgr -> mgrA, and chainedViewer -> tailMgr (must NOT chain to mgrA).
    await owner.db.insert(salesTailMappings).values([
      { viewerEmployeeId: tailMgrId, targetEmployeeId: mgrAId, status: "active" },
      { viewerEmployeeId: chainedViewerId, targetEmployeeId: tailMgrId, status: "active" },
    ]);

    // Attendance today for empA1 (in) and empA2 (out). mgrA has none.
    const todayIst = istDateString(Date.now());
    const t1 = new Date(Date.now() - 3 * 3600_000);
    const t2 = new Date(Date.now() - 2 * 3600_000);
    const t3 = new Date(Date.now() - 1 * 3600_000);
    await owner.db.insert(attendanceEvents).values([
      {
        clientId: SALES_CLIENT_ID,
        subject: empA1Id,
        eventType: "check_in",
        eventDate: todayIst,
        lat: 19.07,
        lon: 72.87,
        accuracy: 10,
        geofenceStatus: "inside",
        status: "recorded",
        createdAt: t1,
      },
      {
        clientId: SALES_CLIENT_ID,
        subject: empA2Id,
        eventType: "check_in",
        eventDate: todayIst,
        lat: 19.07,
        lon: 72.87,
        accuracy: 10,
        geofenceStatus: "inside",
        status: "recorded",
        createdAt: t2,
      },
      {
        clientId: SALES_CLIENT_ID,
        subject: empA2Id,
        eventType: "check_out",
        eventDate: todayIst,
        lat: 19.07,
        lon: 72.87,
        accuracy: 10,
        geofenceStatus: "inside",
        status: "recorded",
        createdAt: t3,
      },
    ]);

    app = await buildApp(config, { database: appDb, redis });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await Promise.all([appDb?.close(), owner?.close()]);
    await Promise.all([cache?.stop(), pg?.stop()]);
  });

  it("refuses signed-out callers and employees without sales.team.read", async () => {
    const signedOut = await app.inject({
      method: "GET",
      url: "/field/team/v1",
      headers: { "x-geo": geoHeader() },
    });
    expect(signedOut.statusCode).toBe(401);

    const execToken = await signInField(empA1Id);
    const forbidden = await app.inject({
      method: "GET",
      url: "/field/team/v1",
      headers: { authorization: `Bearer ${execToken}`, "x-geo": geoHeader() },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().code).toBe("SALES_TEAM_FORBIDDEN");
  });

  it("lists own line and tail with relations, masked-free response, attendance states, and no tail chaining", async () => {
    const tailToken = await signInField(tailMgrId);
    const res = await app.inject({
      method: "GET",
      url: "/field/team/v1",
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();

    // tailMgr sees: self (tailMgr), tail (mgrA, empA1, empA2). Does NOT see inactiveEmp (status=active default) or top or peerMgr.
    expect(body.total).toBe(4);
    expect(body.items.map((i: { employeeCode: string }) => i.employeeCode)).toEqual([
      "MGRA",
      "TAIL1",
      "EMPA1",
      "EMPA2",
    ]);

    const mgrARow = body.items.find((i: { employeeCode: string }) => i.employeeCode === "MGRA");
    expect(mgrARow.relation).toBe("tail");
    // mgrA's manager is topId (not visible to tailMgr) -> managerId and managerName must be null!
    expect(mgrARow.managerId).toBeNull();
    expect(mgrARow.managerName).toBeNull();
    expect(mgrARow.directReports).toBe(2);
    expect(mgrARow.attendanceToday).toEqual({ state: "none", firstInAt: null, lastOutAt: null });

    const tailSelf = body.items.find((i: { employeeCode: string }) => i.employeeCode === "TAIL1");
    expect(tailSelf.relation).toBe("self");

    const a1Row = body.items.find((i: { employeeCode: string }) => i.employeeCode === "EMPA1");
    expect(a1Row.managerId).toBe(mgrAId);
    expect(a1Row.managerName).toBe("Alpha Manager");
    expect(a1Row.attendanceToday.state).toBe("in");
    expect(a1Row.attendanceToday.firstInAt).toBeTruthy();
    expect(a1Row.attendanceToday.lastOutAt).toBeNull();

    const a2Row = body.items.find((i: { employeeCode: string }) => i.employeeCode === "EMPA2");
    expect(a2Row.attendanceToday.state).toBe("out");
    expect(a2Row.attendanceToday.firstInAt).toBeTruthy();
    expect(a2Row.attendanceToday.lastOutAt).toBeTruthy();

    // No mobile numbers (raw or masked) anywhere in the response.
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("9910000");
    expect(serialized).not.toContain("mobile");
    expect(serialized).not.toContain("******");

    // Tail does NOT chain: chainedViewer -> tailMgr does not see mgrA or empA1.
    const chainCookie = await signInWeb(chainedViewerId);
    const chainRes = await app.inject({
      method: "GET",
      url: "/sales/team/v1",
      headers: { cookie: chainCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(chainRes.statusCode).toBe(200);
    expect(chainRes.json().items.map((i: { employeeCode: string }) => i.employeeCode)).toEqual([
      "CHAIN1",
      "TAIL1",
    ]);
  });

  it("supports managerId filter (404 for stranger), wildcard-escaped search, status filter, and stable paging", async () => {
    const mgrWebCookie = await signInWeb(mgrAId);

    // Stranger's managerId -> 404.
    const strangerRes = await app.inject({
      method: "GET",
      url: `/sales/team/v1?managerId=${peerMgrId}`,
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(strangerRes.statusCode).toBe(404);
    expect(strangerRes.json().code).toBe("SALES_TEAM_MANAGER_NOT_FOUND");

    // Visible managerId filter returns direct reports.
    const directRes = await app.inject({
      method: "GET",
      url: `/sales/team/v1?managerId=${mgrAId}`,
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(directRes.statusCode).toBe(200);
    expect(directRes.json().items.map((i: { employeeCode: string }) => i.employeeCode)).toEqual([
      "EMPA1",
      "EMPA2",
    ]);

    // Status=inactive and status=all include inactiveEmpId.
    const inactiveRes = await app.inject({
      method: "GET",
      url: "/sales/team/v1?status=inactive",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(inactiveRes.statusCode).toBe(200);
    expect(inactiveRes.json().items.map((i: { employeeId: string }) => i.employeeId)).toEqual([
      inactiveEmpId,
    ]);

    // Wildcard search ("%%" or "__") does not match everything.
    const wildcardRes = await app.inject({
      method: "GET",
      url: "/sales/team/v1?search=%25%25",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(wildcardRes.statusCode).toBe(200);
    expect(wildcardRes.json().items).toHaveLength(0);

    // Normal search by code or name works.
    const searchRes = await app.inject({
      method: "GET",
      url: "/sales/team/v1?search=Beta",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().items.map((i: { employeeCode: string }) => i.employeeCode)).toEqual([
      "EMPA1",
    ]);

    // Stable paging across limit=1 pages.
    const p1 = await app.inject({
      method: "GET",
      url: "/sales/team/v1?status=all&limit=1&offset=0",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    const p2 = await app.inject({
      method: "GET",
      url: "/sales/team/v1?status=all&limit=1&offset=1",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    const p3 = await app.inject({
      method: "GET",
      url: "/sales/team/v1?status=all&limit=1&offset=2",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    const p4 = await app.inject({
      method: "GET",
      url: "/sales/team/v1?status=all&limit=1&offset=3",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect([
      p1.json().items[0].employeeCode,
      p2.json().items[0].employeeCode,
      p3.json().items[0].employeeCode,
      p4.json().items[0].employeeCode,
    ]).toEqual(["MGRA", "EMPA1", "EMPA2", "INACT1"]);
  });
});
