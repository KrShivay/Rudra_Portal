import { generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { describeDatasets } from "@rd/server-kit/sales-reports";
import { and, eq } from "drizzle-orm";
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
import { createReportExports } from "../src/modules/sales/report-files.js";
import { createSalesRepository } from "../src/modules/sales/repository.js";
import { istDateString } from "../src/modules/sdk/attendance.js";
import { attendanceEvents, SALES_CLIENT_ID, sdkClients } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import { createKeyring } from "../src/platform/keyring.js";
import {
  auditLog,
  backofficeResponsibilityPermissions,
  backofficeRoleResponsibilities,
  backofficeRoles,
  salesEmployees,
  salesLevels,
  salesReportDefinitions,
  salesReportExports,
  salesReportVersions,
  salesTailMappings,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { seedDsr } from "./sales-dsr-fixture.js";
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
  const logs: string[] = [];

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

    app = await buildApp(
      { ...config, LOG_LEVEL: "info" },
      { database: appDb, redis, logDestination: { write: (line) => logs.push(line) } },
    );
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

  describe("SALES-26 daily activity", () => {
    let self: string, manager: string, peer: string, admin: string, web: string;
    let ids: Awaited<ReturnType<typeof seedDsr>>;
    const day = "fromDate=2026-05-04&toDate=2026-05-04";
    const expected = {
      daysPresent: 1,
      firstInAt: "2026-05-03T18:30:00.000Z",
      lastOutAt: "2026-05-03T19:30:00.000Z",
      leadsCreated: 1,
      leadsMovedToOnboarding: 1,
      kycSubmitted: 1,
      approved: 0,
      rejected: 1,
      leadVisits: 1,
      agentVisits: 1,
      overdueCalls: 1,
      overdueVisits: 1,
      customerReportedPaymentCount: 2,
      customerReportedPaymentPaise: 691356,
    };
    beforeAll(async () => {
      ids = await seedDsr(owner.db, empA1Id, empA2Id, inactiveEmpId, peerMgrId, chainedViewerId);
      self = await signInField(empA1Id);
      manager = await signInField(mgrAId);
      peer = await signInField(peerMgrId);
      admin = await signInField(chainedViewerId);
      web = await signInWeb(tailMgrId);
    });
    async function get(token: string, path: string, status = 200, lang = "en") {
      const browser = token === web;
      const res = await app.inject({
        method: "GET",
        url: (browser ? "/sales" : "/field") + "/dsr/v1" + path,
        headers: {
          "x-geo": geoHeader(),
          "accept-language": lang,
          ...(browser
            ? { cookie: token, origin: config.SALES_ORIGIN }
            : { authorization: "Bearer " + token }),
        },
      });
      expect(res.statusCode, res.statusCode === status ? "" : res.json().code).toBe(status);
      expect(res.headers["cache-control"]).toBe("no-store");
      return res.json();
    }
    it("matches mixed source events on both surfaces, including corrected punches and offline fixes", async () => {
      const filter = "?employeeId=" + empA1Id + "&" + day;
      const result = await get(manager, filter);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].totals).toEqual(expected);
      expect(await get(web, filter)).toEqual(result);
      for (const token of [self, manager, web]) {
        const detail = await get(token, "/" + empA1Id + "?" + day);
        expect(detail.totals).toEqual(expected);
        expect(detail.days).toEqual([{ date: "2026-05-04", totals: expected }]);
      }
    });
    it("separates IST midnight, retains credit across a remap and reopen, and deduplicates resubmissions", async () => {
      const range = "?fromDate=2026-05-04&toDate=2026-05-07";
      const result = await get(self, "/" + empA1Id + range);
      expect(result.totals).toEqual({
        ...expected,
        firstInAt: null,
        lastOutAt: null,
        approved: 1,
        leadVisits: 2,
      });
      expect(result.days).toHaveLength(4);
      expect(result.days[0].totals).toEqual(expected);
      expect(result.days[1].totals).toMatchObject({ kycSubmitted: 1, approved: 1, leadVisits: 1 });
      expect(result.days[2].totals).toMatchObject({
        leadsCreated: 0,
        leadVisits: 0,
      });
      expect((await get(peer, "/" + peerMgrId + range)).totals).toMatchObject({
        approved: 0,
        kycSubmitted: 0,
        leadsCreated: 0,
      });
      expect(
        (await get(self, "/" + empA1Id + "/activities?date=2026-05-06")).items.map(
          (i: { outcomeLabel: string }) => i.outcomeLabel,
        ),
      ).toEqual(["New", "Not interested"]);
    });
    it("pages same-name employees and inactive contributors without leaking unrelated employees", async () => {
      const ids: string[] = [];
      let cursor = "";
      do {
        const result = await get(manager, "?managerId=" + mgrAId + "&" + day + "&limit=1" + cursor);
        ids.push(result.items[0].employeeId);
        if (result.items[0].employeeId === empA2Id)
          expect(Object.values(result.items[0].totals).every((v) => v === 0 || v === null)).toBe(
            true,
          );
        cursor = result.nextCursor ? "&cursor=" + result.nextCursor : "";
      } while (cursor && ids.length < 5);
      expect(ids).toEqual([empA1Id, empA2Id, inactiveEmpId].sort());
      const today = await get(manager, "");
      expect(today.fromDate).toBe(istDateString(Date.now()));
      expect(today.items.map((i: { employeeId: string }) => i.employeeId).sort()).toEqual(
        [mgrAId, empA1Id, empA2Id].sort(),
      );
      for (const path of [
        "?employeeId=" + empA1Id,
        "?managerId=" + mgrAId,
        "/" + empA1Id,
        "/" + empA1Id + "/activities",
      ])
        await get(peer, path, 404);
      await get(admin, "", 403);
    });
    it("enforces inclusive ranges and field errors", async () => {
      expect(
        (await get(self, "/" + empA1Id + "?fromDate=2026-05-01&toDate=2026-05-31")).days,
      ).toHaveLength(31);
      for (const query of [
        "fromDate=2026-05-01&toDate=2026-06-01",
        "fromDate=2026-05-05&toDate=2026-05-04",
        "toDate=2999-01-01",
      ])
        expect((await get(self, "?" + query, 422)).fieldErrors.toDate).toBeTruthy();
      expect(
        (await get(self, "/" + empA1Id + "/activities?date=2999-01-01", 422)).fieldErrors.date,
      ).toBeTruthy();
      await get(self, "/" + empA1Id + "/activities?cursor=bad", 422);
    });
    it("pages tied events, hides moved subjects and keeps private data out of activities, audit and logs", async () => {
      const path = "/" + empA1Id + "/activities?date=2026-05-04";
      const all = (await get(web, path)).items;
      expect(all).toHaveLength(10);
      const items = [];
      let cursor = "";
      do {
        const page = await get(manager, path + "&limit=2" + cursor);
        items.push(...page.items);
        cursor = page.nextCursor ? "&cursor=" + page.nextCursor : "";
      } while (cursor && items.length < 12);
      expect(items).toEqual(all);
      expect(items[0].time).toBe("2026-05-04T18:29:59.999000Z");
      expect(items.at(-1).time).toBe("2026-05-03T18:30:00.000000Z");
      const hidden = items.filter((i) => i.subjectHidden);
      expect(hidden).toHaveLength(6);
      for (const item of hidden) {
        expect(item).not.toHaveProperty("subjectId");
        expect(item).not.toHaveProperty("subjectName");
      }
      expect(items).toContainEqual(
        expect.objectContaining({
          kind: "overdue_visit",
          subjectId: ids.loanId,
          subjectName: "Test debtor",
          distanceM: 42,
          outcomeLabel: "Payment made",
        }),
      );
      const top = await signInField(topId);
      const visible = (await get(top, path, 200, "hi")).items;
      expect(visible).toContainEqual(
        expect.objectContaining({
          kind: "agent_visit",
          subjectId: ids.agentId,
          subjectName: "Agent shop",
          outcomeLabel: "इच्छुक",
        }),
      );
      expect(visible).toContainEqual(
        expect.objectContaining({
          kind: "lead_created",
          subjectId: ids.leadId,
          subjectName: "Hidden shop",
        }),
      );
      const audits = (await owner.db.select().from(auditLog)).filter((a) =>
        a.action.startsWith("sales.dsr."),
      );
      expect(audits.length).toBeGreaterThan(0);
      expect(logs.length).toBeGreaterThan(0);
      const recorded = JSON.stringify([audits.map((a) => a.meta), logs]);
      expect(recorded).not.toMatch(
        /Beta Exec|Hidden shop|Test debtor|customerReportedPayment|leadsCreated/,
      );
      expect(JSON.stringify([items, visible, recorded])).not.toMatch(
        /987654321|Private lane|Private note|345678|691356|1234567|paymentAmount|remarks|shopAddress|customerMobile/,
      );
    });
  });

  describe("SALES-28 reports", () => {
    let exec: string, manager: string, peer: string, top: string, noAccess: string, web: string;
    let execRole: string, managerRole: string;
    const range = { from: "2026-05-01", to: "2026-05-31" };
    const byEmployee = {
      dataset: "visits",
      levels: [
        {
          columns: [
            { column: "employee" },
            { column: "manager" },
            { column: "count", aggregate: "count" },
            { column: "reported_payment", aggregate: "sum" },
          ],
          sort: [{ index: 2, direction: "desc" }],
        },
        {
          columns: [{ column: "worked_on" }, { column: "kind" }, { column: "visit_outcome" }],
          sort: [{ index: 0, direction: "desc" }],
        },
      ],
      filters: [{ column: "employee" }, { column: "kind" }],
      date: { column: "worked_on", mode: "range", required: true, maxDays: 31, start: "today" },
    };

    async function publish(config: object, roleIds: string[], name = "Report", archived = false) {
      const [report] = await owner.db.insert(salesReportDefinitions).values({}).returning();
      const versionId = await addVersion(report!.id, 1, config, roleIds, name);
      if (archived)
        await owner.db
          .update(salesReportDefinitions)
          .set({ status: "archived" })
          .where(eq(salesReportDefinitions.id, report!.id));
      return { id: report!.id, versionId };
    }
    async function addVersion(
      reportId: string,
      versionNo: number,
      config: object,
      roleIds: string[],
      name: string,
    ) {
      const [version] = await owner.db
        .insert(salesReportVersions)
        .values({
          reportId,
          versionNo,
          nameEn: name,
          nameHi: name + " हिंदी",
          groupEn: "Field",
          groupHi: "फ़ील्ड",
          roleIds,
          config: config as Record<string, unknown>,
        })
        .returning();
      await owner.db
        .update(salesReportDefinitions)
        .set({ publishedVersionId: version!.id })
        .where(eq(salesReportDefinitions.id, reportId));
      return version!.id;
    }
    async function call(token: string, path: string, body?: object, status = 200, lang = "en") {
      const browser = token === web;
      const res = await app.inject({
        method: body ? "POST" : "GET",
        url: (browser ? "/sales" : "/field") + "/reports/v1" + path,
        headers: {
          "x-geo": geoHeader(),
          "accept-language": lang,
          ...(browser
            ? { cookie: token, origin: config.SALES_ORIGIN, "x-requested-with": "sales" }
            : { authorization: "Bearer " + token }),
        },
        ...(body && { payload: body }),
      });
      expect(res.statusCode, res.body).toBe(status);
      expect(res.headers["cache-control"]).toBe("no-store");
      const type = String(res.headers["content-type"]);
      return type.startsWith("text/csv") ? res.body : res.json();
    }
    const cells = (answer: { items: { cells: (string | null)[] }[] }) =>
      answer.items.map((i) => i.cells);

    beforeAll(async () => {
      exec = await signInField(empA1Id);
      manager = await signInField(mgrAId);
      peer = await signInField(peerMgrId);
      top = await signInField(topId);
      noAccess = await signInField(chainedViewerId);
      web = await signInWeb(tailMgrId);
      const roles = await owner.db
        .select({ id: salesEmployees.id, roleId: salesEmployees.roleId })
        .from(salesEmployees);
      execRole = roles.find((r) => r.id === empA1Id)!.roleId;
      managerRole = roles.find((r) => r.id === mgrAId)!.roleId;
      expect(execRole).not.toBe(managerRole);
    });

    it("shows only published reports shared with the viewer's role", async () => {
      const shared = await publish(byEmployee, [execRole, managerRole], "Shared");
      const managers = await publish(byEmployee, [managerRole], "Managers");
      await publish(byEmployee, [execRole], "Archived", true);
      const broken = await publish({ dataset: "gone" }, [execRole], "Broken");
      const [draft] = await owner.db.insert(salesReportDefinitions).values({}).returning();

      const list = await call(exec, "/");
      expect(list.items).toEqual([{ ...shared, name: "Shared", group: "Field" }]);
      expect((await call(manager, "/", undefined, 200, "hi")).items).toContainEqual({
        ...managers,
        name: "Managers हिंदी",
        group: "फ़ील्ड",
      });
      const run = { versionId: managers.versionId, date: range };
      for (const id of [managers.id, broken.id, draft!.id, randomUUID()]) {
        await call(exec, "/" + id, undefined, 404);
        await call(exec, `/${id}/run`, run, 404);
        await call(exec, `/${id}/lookup`, { versionId: run.versionId, filter: "employee" }, 404);
      }
      await call(noAccess, "/", undefined, 403);
      await call(noAccess, `/${shared.id}/run`, run, 403);
    });

    it("counts only visible work, opens a row and never follows a key outside the team", async () => {
      const report = await publish(byEmployee, [execRole, managerRole], "Drill");
      const body = { versionId: report.versionId, date: range };
      const own = await call(manager, `/${report.id}/run`, body);
      // The manager is named only to someone who may see that manager.
      expect(cells(own)).toEqual([[expect.any(String), "Alpha Manager", "5", "691356"]]);
      expect(cells(await call(exec, `/${report.id}/run`, body))[0]!.slice(1)).toEqual([
        null,
        "5",
        "691356",
      ]);
      expect(cells(await call(web, `/${report.id}/run`, body))).toEqual(cells(own));
      expect(await call(peer, `/${report.id}/run`, body)).toMatchObject({ items: [] });

      const path = [own.items[0].key];
      const opened = await call(manager, `/${report.id}/run`, { ...body, path }, 200, "hi");
      expect(opened.items).toHaveLength(5);
      expect(opened.items[0]).toEqual({
        cells: ["2026-05-05", "लीड विज़िट", "इच्छुक"],
        key: null,
      });
      expect(cells(opened).filter((c) => c[1] === "बकाया लोन कॉल")).toEqual([
        ["2026-05-04", "बकाया लोन कॉल", null],
      ]);
      expect((await call(peer, `/${report.id}/run`, { ...body, path })).items).toEqual([]);

      const seen = [];
      let cursor: number | null = 0;
      while (cursor !== null) {
        const page: { items: { cells: string[] }[]; nextCursor: number | null } = await call(
          manager,
          `/${report.id}/run`,
          { ...body, path, limit: 2, cursor },
        );
        seen.push(...cells(page));
        cursor = page.nextCursor;
      }
      expect(seen).toEqual(cells(await call(manager, `/${report.id}/run`, { ...body, path })));
    });

    it("filters by looked-up people, checks input and asks again after a new version", async () => {
      const report = await publish(byEmployee, [execRole, managerRole], "Filters");
      const { versionId } = report;
      const view = await call(manager, "/" + report.id);
      expect(view.levels.map((l: { columns: unknown[] }) => l.columns.length)).toEqual([4, 3]);
      expect(view.levels[0].columns[3]).toEqual({
        label: "Payment reported by customer (total)",
        type: "money",
      });
      expect(view.date.start).toEqual({
        from: istDateString(Date.now()),
        to: istDateString(Date.now()),
      });
      const lookup = { versionId, filter: "employee" };
      const people = await call(manager, `/${report.id}/lookup`, lookup);
      expect(people.items.map((p: { value: string }) => p.value)).toEqual([empA1Id]);
      expect((await call(peer, `/${report.id}/lookup`, lookup)).items).toEqual([]);
      const nobody = { ...lookup, search: "%_nobody" };
      expect((await call(manager, `/${report.id}/lookup`, nobody)).items).toEqual([]);

      const body = { versionId, date: range };
      const filters = (key: string, ...values: string[]) => [{ key, values }];
      const kinds = await call(manager, `/${report.id}/run`, {
        ...body,
        filters: [...filters("kind", "overdue_call"), ...filters("employee", empA1Id)],
      });
      expect(cells(kinds)[0]!.slice(2)).toEqual(["1", "345678"]);
      const refused: [object, string][] = [
        [{ versionId }, "date"],
        [{ ...body, date: { from: "2026-05-01", to: "2026-06-01" } }, "date"],
        [{ ...body, filters: filters("zone", "North") }, "filters.zone"],
        [{ ...body, filters: filters("kind", "other") }, "filters.kind"],
        [{ ...body, path: ["nonsense"] }, "path"],
      ];
      for (const [input, field] of refused)
        expect(
          (await call(manager, `/${report.id}/run`, input, 422)).fieldErrors[field],
        ).toBeTruthy();

      await addVersion(report.id, 2, byEmployee, [managerRole], "Filters 2");
      expect((await call(manager, `/${report.id}/run`, body, 409)).code).toBe(
        "SALES_REPORT_CHANGED",
      );
      await call(exec, "/" + report.id, undefined, 404);
    });

    it("runs every column and aggregate of every data set, scoped and without private data", async () => {
      const ownRows: Record<string, number> = {};
      for (const dataset of describeDatasets()) {
        const plain = dataset.columns.filter((c) => c.plain).map((c) => ({ column: c.key }));
        const configs = [
          { dataset: dataset.key, levels: [{ columns: plain }] },
          ...["count", "count_distinct", "sum", "avg", "min", "max"].flatMap((aggregate) => {
            const columns = dataset.columns
              .filter((c) => c.aggregates.includes(aggregate))
              .map((c) => ({ column: c.key, aggregate }));
            return columns.length
              ? [{ dataset: dataset.key, levels: [{ columns: [{ column: "zone" }, ...columns] }] }]
              : [];
          }),
        ];
        for (const [i, config] of configs.entries()) {
          const report = await publish(config, [execRole, managerRole], dataset.key + i);
          const run = `/${report.id}/run`;
          const answer = await call(exec, run, { versionId: report.versionId });
          if (i === 0) {
            ownRows[dataset.key] = answer.items.length;
            const all = await call(manager, run, { versionId: report.versionId, limit: 100 });
            expect(JSON.stringify(all)).not.toMatch(
              /987654321|Private lane|Private note|test-hash/,
            );
          }
        }
      }
      // Both seeded leads now belong to someone else.
      expect(ownRows).toEqual({ leads: 0, visits: 5, overdue_loans: 1, attendance: 2 });
    });

    it("needs the permission for the data too, and offers a file-only report no table", async () => {
      const loans = {
        dataset: "overdue_loans",
        levels: [{ columns: [{ column: "loan_id" }, { column: "overdue_amount" }] }],
      };
      const report = await publish(loans, [execRole], "Loans");
      const body = { versionId: report.versionId };
      expect(cells(await call(exec, `/${report.id}/run`, body))).toEqual([
        ["test-loan", "1234567"],
      ]);
      const file = await publish(
        { ...loans, output: { table: false, download: true, background: false } },
        [execRole],
        "File",
      );
      expect((await call(exec, `/${file.id}/run`, { versionId: file.versionId }, 409)).code).toBe(
        "SALES_REPORT_FILE_ONLY",
      );

      const [mapped] = await owner.db
        .select()
        .from(backofficeRoleResponsibilities)
        .where(eq(backofficeRoleResponsibilities.roleId, execRole));
      const permission = and(
        eq(backofficeResponsibilityPermissions.responsibilityId, mapped!.responsibilityId),
        eq(backofficeResponsibilityPermissions.permission, "sales.overdue.read"),
      );
      await owner.db.delete(backofficeResponsibilityPermissions).where(permission);
      try {
        await call(exec, "/" + report.id, undefined, 404);
        await call(exec, `/${report.id}/run`, body, 404);
        const names = (await call(exec, "/")).items.map((i: { name: string }) => i.name);
        expect(names).not.toContain("Loans");
      } finally {
        await owner.db.insert(backofficeResponsibilityPermissions).values({
          responsibilityId: mapped!.responsibilityId,
          permission: "sales.overdue.read",
        });
      }
    });

    describe("SALES-31 files", () => {
      const loans = {
        dataset: "overdue_loans",
        levels: [{ columns: [{ column: "loan_id" }, { column: "overdue_amount" }] }],
        filters: [{ column: "employee" }],
      };
      const files = (download: boolean, background: boolean) => ({
        ...loans,
        output: { table: true, download, background },
      });
      const worker = () => createReportExports(appDb.db, createKeyring(config));
      const stored = async (id: string) =>
        (await owner.db.select().from(salesReportExports).where(eq(salesReportExports.id, id)))[0]!;

      it("downloads what the viewer may see, in their language", async () => {
        const report = await publish(files(true, false), [execRole, managerRole], "Direct");
        const body = { versionId: report.versionId };
        const run = `/${report.id}/download`;
        expect(await call(exec, run, body)).toBe(
          '\uFEFF"Loan ID","Overdue amount (₹)"\r\n"test-loan",12345.67',
        );
        expect(await call(peer, run, body)).toBe('\uFEFF"Loan ID","Overdue amount (₹)"');
        expect(await call(exec, run, body, 200, "hi")).toContain("(₹)");
        const off = await call(exec, `/${report.id}/exports`, body, 409);
        expect(off.code).toBe("SALES_REPORT_NO_FILE");
        const wrong = { ...body, filters: [{ key: "employee", text: "x" }] };
        expect((await call(exec, run, wrong, 422)).fieldErrors).toHaveProperty("filters.employee");
      });

      it("prepares a file in the background for the person who asked, for 24 hours", async () => {
        const report = await publish(files(false, true), [execRole, managerRole], "Prepared");
        const body = { versionId: report.versionId };
        const ask = `/${report.id}/exports`;
        expect((await call(exec, `/${report.id}/download`, body, 409)).code).toBe(
          "SALES_REPORT_NO_FILE",
        );
        const wrong = { ...body, filters: [{ key: "employee", text: "x" }] };
        await call(exec, ask, wrong, 422);

        const filters = [{ key: "employee", values: [empA1Id] }];
        const item = await call(exec, ask, { ...body, filters }, 202);
        expect(item).toMatchObject({ status: "queued", name: "Prepared", expiresAt: null });
        // The filter is sealed, never readable in the table.
        expect((await stored(item.id)).requestEnc).not.toContain(empA1Id);
        expect((await call(exec, ask, body, 409)).code).toBe("SALES_REPORT_EXPORT_BUSY");
        const file = `/exports/${item.id}/file`;
        expect((await call(exec, file, undefined, 409)).code).toBe("SALES_REPORT_EXPORT_NOT_READY");

        // A version published meanwhile does not change what was asked for.
        await addVersion(report.id, 2, files(false, true), [execRole], "Prepared 2");
        expect(await worker().processNext()).toBe(true);
        expect(await worker().processNext()).toBe(false);
        const [ready] = (await call(exec, "/exports")).items;
        expect(ready).toMatchObject({ id: item.id, status: "ready", rowCount: 1, capped: false });
        expect(await call(exec, file)).toBe(
          '\uFEFF"Loan ID","Overdue amount (₹)"\r\n"test-loan",12345.67',
        );
        expect((await stored(item.id)).dataEnc).not.toContain("test-loan");
        // Neither a manager nor a stranger can open it.
        for (const other of [manager, peer]) {
          await call(other, file, undefined, 404);
          expect((await call(other, "/exports")).items).toEqual([]);
        }

        const past = new Date(Date.now() - 1000);
        await owner.db
          .update(salesReportExports)
          .set({ expiresAt: past })
          .where(eq(salesReportExports.id, item.id));
        expect((await call(exec, file, undefined, 409)).code).toBe("SALES_REPORT_EXPORT_EXPIRED");
        expect(await worker().expire()).toBe(1);
        expect(await stored(item.id)).toMatchObject({ status: "expired", dataEnc: null });
        expect((await call(exec, "/exports")).items[0].status).toBe("expired");
      });

      it("fails a request whose right was taken away, and takes over a run that died", async () => {
        const report = await publish(files(false, true), [execRole], "Rights");
        const ask = `/${report.id}/exports`;
        const first = await call(exec, ask, { versionId: report.versionId }, 202);
        const archive = (status: "active" | "archived") =>
          owner.db
            .update(salesReportDefinitions)
            .set({ status })
            .where(eq(salesReportDefinitions.id, report.id));
        await archive("archived");
        await worker().processNext();
        expect((await call(exec, "/exports")).items[0]).toMatchObject({
          id: first.id,
          status: "failed",
          failure: "not_allowed",
        });
        await archive("active");

        const second = await call(exec, ask, { versionId: report.versionId }, 202);
        const died = (minutes: number, attempts: number) =>
          owner.db
            .update(salesReportExports)
            .set({
              status: "running",
              attempts,
              startedAt: new Date(Date.now() - minutes * 60_000),
            })
            .where(eq(salesReportExports.id, second.id));
        await died(5, 1);
        expect(await worker().processNext()).toBe(false);
        await died(11, 1);
        expect(await worker().processNext()).toBe(true);
        expect(await stored(second.id)).toMatchObject({ status: "ready", attempts: 2 });
        await archive("archived");
        await call(exec, `/exports/${second.id}/file`, undefined, 404);
        await archive("active");

        const third = await call(exec, ask, { versionId: report.versionId }, 202);
        await owner.db
          .update(salesReportExports)
          .set({ status: "running", attempts: 3, startedAt: new Date(0) })
          .where(eq(salesReportExports.id, third.id));
        await worker().processNext();
        expect(await stored(third.id)).toMatchObject({ status: "failed", failure: "error" });
      });

      it("lets one of two clicks through", async () => {
        const report = await publish(files(false, true), [execRole], "Twice");
        const send = () =>
          app.inject({
            method: "POST",
            url: `/field/reports/v1/${report.id}/exports`,
            headers: { "x-geo": geoHeader(), authorization: "Bearer " + exec },
            payload: { versionId: report.versionId },
          });
        const codes = (await Promise.all([send(), send(), send()])).map((res) => res.statusCode);
        expect(codes.sort()).toEqual([202, 409, 409]);
        await worker().processNext();
      });
    });

    it("names the report in the audit, never its filters or rows", async () => {
      const report = await publish(byEmployee, [managerRole], "Audited");
      await call(top, "/" + report.id, undefined, 200);
      await call(manager, `/${report.id}/lookup`, {
        versionId: report.versionId,
        filter: "employee",
        search: "Secret name",
      });
      const audits = (await owner.db.select().from(auditLog)).filter((a) =>
        a.action.startsWith("sales.reports."),
      );
      expect(audits.map((a) => a.meta)).toContainEqual({ reportId: report.id });
      const actions = new Set(audits.map((a) => a.action));
      expect(actions).toContain("sales.reports.export_download");
      expect(actions).not.toContain("sales.reports.export_list");
      expect(JSON.stringify([audits, logs])).not.toMatch(/Secret name|Beta Exec|691356/);
    });
  });
});
