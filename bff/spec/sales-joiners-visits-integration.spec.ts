import { generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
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
import { createSalesVisitsService } from "../src/modules/sales/visits.js";
import { SALES_CLIENT_ID, sdkClients, sdkFiles } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  agents,
  auditLog,
  backofficeRoles,
  backofficeResponsibilities,
  backofficeRoleResponsibilities,
  backofficeResponsibilityPermissions,
  salesEmployees,
  salesLeads,
  salesLevels,
  salesTailMappings,
  salesOverdueUploadBatches,
  salesOverdueLoans,
  salesOverdueLoanHistory,
  salesVisits,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { seal } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP sales joiners & visits integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");

describe.skipIf(!available)("SALES-21 Joiners & Visits (Postgres as role app + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: ReturnType<typeof createDatabase>;
  let appDb: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let baseUrl: string;
  const logLines: string[] = [];
  const config = testConfig();
  const keyring = createKeyring(config);

  let topId: string;
  let mgrAId: string;
  let empA1Id: string;
  let empA2Id: string;
  let inactiveEmpId: string;
  let peerMgrId: string;
  let tailMgrId: string;
  let salesExecRoleId: string;
  let zonalLevelId: string;
  let stateLevelId: string;

  const geoHeader = (opts?: { mock?: boolean; fixAt?: number; lat?: number; lon?: number }) => {
    const lat = opts?.lat ?? 19.076;
    const lon = opts?.lon ?? 72.8777;
    const fixAt = opts?.fixAt ?? Date.now();
    return `${lat},${lon},10,${fixAt},precise,${opts?.mock ? "mock" : "real"}`;
  };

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

  async function uploadPhoto(employeeId: string, bytes = Buffer.from("fake-jpeg-visit")) {
    const [file] = await owner.db
      .insert(sdkFiles)
      .values({
        clientId: SALES_CLIENT_ID,
        subject: employeeId,
        mime: "image/jpeg",
        size: bytes.length,
        sha256: "0".repeat(64),
        storageRef: `inline:${randomUUID()}`,
        dataEnc: seal(keyring, bytes.toString("base64")),
        status: "uploaded",
      })
      .returning({ id: sdkFiles.id });
    return file!.id;
  }

  async function createLeadDirect(opts: {
    ownerId: string;
    rmn: string;
    customerName: string;
    shopName: string;
    status:
      | "new"
      | "onboarding_in_progress"
      | "kyc_submitted"
      | "approved"
      | "rejected"
      | "not_interested";
    agentId?: string;
    agentStatus?: "active" | "suspended";
    agentCreatedAt?: Date;
    lat?: number;
    lon?: number;
  }) {
    const photoId = await uploadPhoto(opts.ownerId);
    if (opts.agentId) {
      await owner.db.insert(agents).values({
        id: opts.agentId,
        mobile: opts.rmn,
        name: opts.customerName,
        status: opts.agentStatus ?? "active",
        createdAt: opts.agentCreatedAt ?? new Date(),
      });
    }
    const [lead] = await owner.db
      .insert(salesLeads)
      .values({
        customerType: "agent",
        outcome: opts.status === "not_interested" ? "not_interested" : "onboarding",
        status: opts.status,
        customerName: opts.customerName,
        shopName: opts.shopName,
        rmn: opts.rmn,
        shopPhotoFileId: photoId,
        latitude: opts.lat ?? 19.076,
        longitude: opts.lon ?? 72.8777,
        accuracyM: 10,
        locationFixAt: new Date(),
        shopAddress: "123 Market Road",
        pincode: "400001",
        city: "Mumbai",
        district: "Mumbai",
        state: "Maharashtra",
        businessType: "kirana",
        businessPotential: "high",
        remarks: opts.status === "not_interested" ? "Not interested" : null,
        ownerEmployeeId: opts.ownerId,
        createdByEmployeeId: opts.ownerId,
        agentId: opts.agentId ?? null,
        idempotencyKey: randomUUID(),
        requestHash: "hash",
      })
      .returning();
    return lead!;
  }

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16-alpine").start();
    cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
    const baseUrlPg = pg.getConnectionUri();
    const redisUrl = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    config.DATABASE_URL = baseUrlPg;
    config.REDIS_URL = redisUrl;
    config.SALES_ORIGIN = "https://sales.example.test";

    owner = createDatabase(config);
    const setup = postgres(baseUrlPg, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'app_pass'`;
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'admin_pass'`;
      await migrate(owner.db, { migrationsFolder: drizzleDir });
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await setup
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await setup.end();
    }

    const appUrl = new URL(baseUrlPg);
    appUrl.username = "app";
    appUrl.password = "app_pass";
    appDb = createDatabase({ ...config, DATABASE_URL: appUrl.href });
    redis = createRedis(config);
    await redis.connect();

    await owner.db
      .insert(sdkClients)
      .values({
        id: SALES_CLIENT_ID,
        tenant: "rudrapay-default",
        name: "Sales App",
        clientId: "internal-sales-field",
        secretHash: "",
        status: "disabled",
      })
      .onConflictDoNothing();

    const levels = await owner.db.select().from(salesLevels);
    const topLevel = levels.find((l) => l.rank === 1)!;
    zonalLevelId = levels.find((l) => l.rank === 2)!.id;
    stateLevelId = levels.find((l) => l.rank === 3)!.id;

    const roles = await owner.db.select().from(backofficeRoles);
    salesExecRoleId = roles.find((r) => r.portal === "sales" && r.name === "sales_executive")!.id;
    const salesMgrRoleId = roles.find(
      (r) => r.portal === "sales" && r.name === "sales_manager",
    )!.id;

    const [top] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-TOP",
        fullName: "National Head",
        mobile: "9000000001",
        email: "top@sales.example",
        levelId: topLevel.id,
        roleId: salesMgrRoleId,
        dateOfJoining: "2024-01-01",
        workAddress: "HQ",
        workCity: "Mumbai",
        workPincode: "400001",
        status: "active",
      })
      .returning();
    topId = top!.id;

    const [mgrA] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-MGRA",
        fullName: "Manager A",
        mobile: "9000000002",
        email: "mgra@sales.example",
        levelId: zonalLevelId,
        roleId: salesMgrRoleId,
        managerId: topId,
        zone: "West",
        dateOfJoining: "2024-01-01",
        workAddress: "West",
        workCity: "Mumbai",
        workPincode: "400001",
        status: "active",
      })
      .returning();
    mgrAId = mgrA!.id;

    const [peerMgr] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-PEER",
        fullName: "Peer Manager",
        mobile: "9000000003",
        email: "peer@sales.example",
        levelId: zonalLevelId,
        roleId: salesMgrRoleId,
        managerId: topId,
        zone: "North",
        dateOfJoining: "2024-01-01",
        workAddress: "North",
        workCity: "Delhi",
        workPincode: "110001",
        status: "active",
      })
      .returning();
    peerMgrId = peerMgr!.id;

    const [tailMgr] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-TAIL",
        fullName: "Tail Manager",
        mobile: "9000000004",
        email: "tail@sales.example",
        levelId: zonalLevelId,
        roleId: salesMgrRoleId,
        managerId: topId,
        zone: "South",
        dateOfJoining: "2024-01-01",
        workAddress: "South",
        workCity: "Bengaluru",
        workPincode: "560001",
        status: "active",
      })
      .returning();
    tailMgrId = tailMgr!.id;

    await owner.db.insert(salesTailMappings).values({
      viewerEmployeeId: tailMgrId,
      targetEmployeeId: mgrAId,
      reason: "Regional review",
      status: "active",
    });

    const [empA1] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-A1",
        fullName: "Exec A1",
        mobile: "9000000005",
        email: "a1@sales.example",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Maharashtra",
        dateOfJoining: "2024-01-01",
        workAddress: "MH",
        workCity: "Pune",
        workPincode: "411001",
        status: "active",
      })
      .returning();
    empA1Id = empA1!.id;

    const [empA2] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-A2",
        fullName: "Exec A2",
        mobile: "9000000006",
        email: "a2@sales.example",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Maharashtra",
        dateOfJoining: "2024-01-01",
        workAddress: "MH",
        workCity: "Pune",
        workPincode: "411001",
        status: "active",
      })
      .returning();
    empA2Id = empA2!.id;

    const [inactive] = await owner.db
      .insert(salesEmployees)
      .values({
        employeeCode: "EMP-INACT",
        fullName: "Inactive Exec",
        mobile: "9000000007",
        email: "inact@sales.example",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Maharashtra",
        dateOfJoining: "2024-01-01",
        workAddress: "MH",
        workCity: "Pune",
        workPincode: "411001",
        status: "inactive",
        lastWorkingDate: "2024-06-01",
        deactivationReason: "Left",
      })
      .returning();
    inactiveEmpId = inactive!.id;

    app = await buildApp(config, {
      database: appDb,
      redis,
      logDestination: { write: (line) => logLines.push(line) },
    });
    baseUrl = await app.listen({ port: 0, host: "127.0.0.1" });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await appDb?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("enforces joiner visibility, hides pending/rejected, shows blocked status, and supports cursor paging + POST search", async () => {
    const activeAgentId = randomUUID();
    const blockedAgentId = randomUUID();
    const day1 = new Date("2026-12-20T06:00:00Z");
    const day2 = new Date("2026-12-21T06:00:00Z");

    await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876500001",
      customerName: "Pending Lead",
      shopName: "Pending Shop",
      status: "new",
    });
    const rejectedLead = await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876500002",
      customerName: "Rejected Lead",
      shopName: "Rejected Shop",
      status: "rejected",
    });
    const kycLead = await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876500003",
      customerName: "KYC Lead",
      shopName: "KYC Shop",
      status: "kyc_submitted",
    });
    await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876500004",
      customerName: "Active Joiner",
      shopName: "Alpha Telecom",
      status: "approved",
      agentId: activeAgentId,
      agentStatus: "active",
      agentCreatedAt: day1,
    });
    await createLeadDirect({
      ownerId: empA2Id,
      rmn: "9876500005",
      customerName: "Blocked Joiner",
      shopName: "Beta Kirana",
      status: "approved",
      agentId: blockedAgentId,
      agentStatus: "suspended",
      agentCreatedAt: day2,
    });

    const mgrAToken = await signInField(mgrAId);
    const empA1Token = await signInField(empA1Id);
    const tailCookie = await signInWeb(tailMgrId);
    const peerCookie = await signInWeb(peerMgrId);

    // Manager A sees both joiners on both surfaces; pending/rejected/kyc are absent.
    const listRes = await fetch(`${baseUrl}/field/joiners/v1?limit=1`, {
      headers: { authorization: `Bearer ${mgrAToken}`, "x-geo": geoHeader() },
    });
    expect(listRes.status).toBe(200);
    const page1 = (await listRes.json()) as {
      limit: number;
      nextCursor: string | null;
      items: Array<{
        agentId: string;
        agentCode: string | null;
        customerName: string;
        rmnMasked: string;
        agentStatus: string;
      }>;
    };
    expect(page1.items).toHaveLength(1);
    expect(page1.items[0]!.agentId).toBe(blockedAgentId);
    expect(page1.items[0]!.agentStatus).toBe("blocked");
    expect(page1.items[0]!.rmnMasked).toBe("******0005");
    expect(page1.items[0]!.agentCode).toBeTruthy();
    expect(page1.nextCursor).toBeTruthy();

    const page2Res = await fetch(
      `${baseUrl}/field/joiners/v1?limit=1&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      {
        headers: { authorization: `Bearer ${mgrAToken}`, "x-geo": geoHeader() },
      },
    );
    expect(page2Res.status).toBe(200);
    const page2 = (await page2Res.json()) as typeof page1;
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0]!.agentId).toBe(activeAgentId);
    expect(page2.items[0]!.agentStatus).toBe("active");
    expect(page2.nextCursor).toBeNull();

    // Owner A1 sees only own joiner.
    const ownRes = await fetch(`${baseUrl}/field/joiners/v1`, {
      headers: { authorization: `Bearer ${empA1Token}`, "x-geo": geoHeader() },
    });
    const ownData = (await ownRes.json()) as typeof page1;
    expect(ownData.items.map((i) => i.agentId)).toEqual([activeAgentId]);

    // Tail viewer sees both.
    const tailRes = await fetch(`${baseUrl}/sales/joiners/v1`, {
      headers: { cookie: tailCookie, "x-geo": geoHeader() },
    });
    const tailData = (await tailRes.json()) as typeof page1;
    expect(tailData.items).toHaveLength(2);

    // Unrelated manager sees nothing and gets 404 on detail.
    const peerRes = await fetch(`${baseUrl}/sales/joiners/v1`, {
      headers: { cookie: peerCookie, "x-geo": geoHeader() },
    });
    const peerData = (await peerRes.json()) as typeof page1;
    expect(peerData.items).toHaveLength(0);

    const peerDetail = await fetch(`${baseUrl}/sales/joiners/v1/${activeAgentId}`, {
      headers: { cookie: peerCookie, "x-geo": geoHeader() },
    });
    expect(peerDetail.status).toBe(404);

    // Now test web surface (/sales/joiners/v1) for Manager A (single session replaces field token).
    const mgrACookie = await signInWeb(mgrAId);

    // Pending/rejected leads cannot be fetched as joiners.
    expect(
      (
        await fetch(`${baseUrl}/sales/joiners/v1/${rejectedLead.id}`, {
          headers: { cookie: mgrACookie, "x-geo": geoHeader() },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await fetch(`${baseUrl}/sales/joiners/v1/${kycLead.id}`, {
          headers: { cookie: mgrACookie, "x-geo": geoHeader() },
        })
      ).status,
    ).toBe(404);

    // POST search by RMN + date filter.
    const searchRes = await fetch(`${baseUrl}/sales/joiners/v1/search`, {
      method: "POST",
      headers: {
        cookie: mgrACookie,
        origin: config.SALES_ORIGIN!,
        "x-requested-with": "sales",
        "content-type": "application/json",
        "x-geo": geoHeader(),
      },
      body: JSON.stringify({ query: "9876500004", fromDate: "2026-12-20", toDate: "2026-12-20" }),
    });
    expect(searchRes.status).toBe(200);
    const searchData = (await searchRes.json()) as typeof page1;
    expect(searchData.items.map((i) => i.agentId)).toEqual([activeAgentId]);

    // Detail has lead fields, no PAN/Aadhaar/bank/balance/transaction data.
    const detailRes = await fetch(`${baseUrl}/sales/joiners/v1/${activeAgentId}`, {
      headers: { cookie: mgrACookie, "x-geo": geoHeader() },
    });
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as Record<string, unknown>;
    expect(detail.agentId).toBe(activeAgentId);
    expect(detail.rmn).toBe("9876500004");
    expect(detail.businessTypeLabel).toBe("Kirana Store");
    expect(detail).not.toHaveProperty("pan");
    expect(detail).not.toHaveProperty("aadhaar");
    expect(detail).not.toHaveProperty("bankAccount");
    expect(detail).not.toHaveProperty("balance");
  });

  it("handles visits: create on field only, retry, conflict, parallel retry, old/mock location, closed/foreign/tail, remap, photo, and no-update/delete grants", async () => {
    const openLead = await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876510001",
      customerName: "Open Prospect",
      shopName: "Prospect Shop",
      status: "new",
      lat: 19.076,
      lon: 72.8777,
    });
    const closedLead = await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876510002",
      customerName: "Closed Lead",
      shopName: "Closed Shop",
      status: "not_interested",
    });
    const joinerAgentId = randomUUID();
    await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876510003",
      customerName: "Visit Joiner",
      shopName: "Joiner Shop",
      status: "approved",
      agentId: joinerAgentId,
    });

    const empA1Token = await signInField(empA1Id);
    const empA2Token = await signInField(empA2Id);
    const tailToken = await signInField(tailMgrId);
    const peerToken = await signInField(peerMgrId);
    const mgrACookie = await signInWeb(mgrAId);

    // Web surface (/sales/visits/v1) cannot create visits.
    const webCreate = await fetch(`${baseUrl}/sales/visits/v1`, {
      method: "POST",
      headers: {
        cookie: mgrACookie,
        origin: config.SALES_ORIGIN!,
        "x-requested-with": "sales",
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(),
      },
      body: JSON.stringify({
        subjectType: "lead",
        subjectId: openLead.id,
        shopPhotoFileId: randomUUID(),
        outcome: "met_follow_up",
      }),
    });
    expect([403, 404]).toContain(webCreate.status);

    // Mock location rejected (403).
    const mockPhoto = await uploadPhoto(empA1Id);
    const mockRes = await fetch(`${baseUrl}/field/visits/v1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${empA1Token}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader({ mock: true }),
      },
      body: JSON.stringify({
        subjectType: "lead",
        subjectId: openLead.id,
        shopPhotoFileId: mockPhoto,
        outcome: "met_follow_up",
      }),
    });
    expect(mockRes.status).toBe(403);

    // >7 days old location rejected (428), 6 days old accepted.
    const tooOldRes = await fetch(`${baseUrl}/field/visits/v1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${empA1Token}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader({ fixAt: Date.now() - 8 * 86_400_000 }),
      },
      body: JSON.stringify({
        subjectType: "lead",
        subjectId: openLead.id,
        shopPhotoFileId: mockPhoto,
        outcome: "met_follow_up",
      }),
    });
    expect(tooOldRes.status).toBe(428);

    // Foreign subject (peer) -> 404, tail -> 403, closed lead -> 409.
    const peerPhoto = await uploadPhoto(peerMgrId);
    expect(
      (
        await fetch(`${baseUrl}/field/visits/v1`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${peerToken}`,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
            "x-geo": geoHeader(),
          },
          body: JSON.stringify({
            subjectType: "lead",
            subjectId: openLead.id,
            shopPhotoFileId: peerPhoto,
            outcome: "met_follow_up",
          }),
        })
      ).status,
    ).toBe(404);

    const tailPhoto = await uploadPhoto(tailMgrId);
    expect(
      (
        await fetch(`${baseUrl}/field/visits/v1`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${tailToken}`,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
            "x-geo": geoHeader(),
          },
          body: JSON.stringify({
            subjectType: "lead",
            subjectId: openLead.id,
            shopPhotoFileId: tailPhoto,
            outcome: "met_follow_up",
          }),
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/field/visits/v1`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${empA1Token}`,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
            "x-geo": geoHeader(),
          },
          body: JSON.stringify({
            subjectType: "lead",
            subjectId: closedLead.id,
            shopPhotoFileId: mockPhoto,
            outcome: "met_follow_up",
          }),
        })
      ).status,
    ).toBe(409);

    // Create visit on open lead with 6-day-old offline fix, updates nextVisitAt & keeps status 'new'.
    const offlineFixMs = Date.now() - 6 * 86_400_000;
    const nextVisitIso = "2027-01-15T10:00:00.000Z";
    const clientKey = randomUUID();
    const visitPayload = {
      subjectType: "lead",
      subjectId: openLead.id,
      shopPhotoFileId: mockPhoto,
      outcome: "interested",
      remarks: "Will share docs",
      nextVisitAt: nextVisitIso,
    };
    const createRes = await fetch(`${baseUrl}/field/visits/v1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${empA1Token}`,
        "content-type": "application/json",
        "idempotency-key": clientKey,
        "x-geo": geoHeader({ fixAt: offlineFixMs, lat: 19.086, lon: 72.8877 }),
      },
      body: JSON.stringify(visitPayload),
    });
    expect(createRes.status).toBe(201);
    const createdVisit = (await createRes.json()) as {
      id: string;
      locationFixAt: string;
      distanceM: number | null;
    };
    expect(createdVisit.locationFixAt).toBe(new Date(offlineFixMs).toISOString());
    expect(createdVisit.distanceM).toBeGreaterThan(1000);

    const [updatedLead] = await owner.db
      .select({ status: salesLeads.status, nextVisitAt: salesLeads.nextVisitAt })
      .from(salesLeads)
      .where(eq(salesLeads.id, openLead.id));
    expect(updatedLead!.status).toBe("new");
    expect(updatedLead!.nextVisitAt?.toISOString()).toBe(nextVisitIso);

    // Retry with same clientKey returns 200; different body returns 409.
    const retryRes = await fetch(`${baseUrl}/field/visits/v1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${empA1Token}`,
        "content-type": "application/json",
        "idempotency-key": clientKey,
        "x-geo": geoHeader(),
      },
      body: JSON.stringify(visitPayload),
    });
    expect(retryRes.status).toBe(200);
    expect(((await retryRes.json()) as { id: string }).id).toBe(createdVisit.id);

    const conflictRes = await fetch(`${baseUrl}/field/visits/v1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${empA1Token}`,
        "content-type": "application/json",
        "idempotency-key": clientKey,
        "x-geo": geoHeader(),
      },
      body: JSON.stringify({ ...visitPayload, remarks: "Different" }),
    });
    expect(conflictRes.status).toBe(409);

    // Parallel retry with fresh key.
    const parallelPhoto = await uploadPhoto(empA1Id);
    const parallelKey = randomUUID();
    const parallelBody = JSON.stringify({
      subjectType: "joiner",
      subjectId: joinerAgentId,
      shopPhotoFileId: parallelPhoto,
      outcome: "issue_resolved",
    });
    const [p1, p2] = await Promise.all([
      fetch(`${baseUrl}/field/visits/v1`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${empA1Token}`,
          "content-type": "application/json",
          "idempotency-key": parallelKey,
          "x-geo": geoHeader(),
        },
        body: parallelBody,
      }),
      fetch(`${baseUrl}/field/visits/v1`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${empA1Token}`,
          "content-type": "application/json",
          "idempotency-key": parallelKey,
          "x-geo": geoHeader(),
        },
        body: parallelBody,
      }),
    ]);
    expect([p1.status, p2.status].sort()).toEqual([200, 201]);

    // Photo access: visible manager gets bytes, unrelated manager gets 404.
    const photoRes = await fetch(`${baseUrl}/sales/visits/v1/${createdVisit.id}/photo`, {
      headers: { cookie: mgrACookie, "x-geo": geoHeader() },
    });
    expect(photoRes.status).toBe(200);
    expect(Buffer.from(await photoRes.arrayBuffer()).toString()).toBe("fake-jpeg-visit");
    const peerCookieForPhoto = await signInWeb(peerMgrId);
    expect(
      (
        await fetch(`${baseUrl}/sales/visits/v1/${createdVisit.id}/photo`, {
          headers: { cookie: peerCookieForPhoto, "x-geo": geoHeader() },
        })
      ).status,
    ).toBe(404);

    // Remap openLead from empA1 to empA2: history stays with subject; empA2 sees it, empA1 does not.
    const mgrATokenForRemap = await signInField(mgrAId);
    const remapRes = await fetch(`${baseUrl}/field/leads/v1/${openLead.id}/remap`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${mgrATokenForRemap}`,
        "content-type": "application/json",
        "x-geo": geoHeader(),
      },
      body: JSON.stringify({ newOwnerId: empA2Id, remark: "Handover" }),
    });
    expect(remapRes.status).toBe(200);

    const a2VisitsRes = await fetch(
      `${baseUrl}/field/visits/v1?subjectType=lead&subjectId=${openLead.id}`,
      { headers: { authorization: `Bearer ${empA2Token}`, "x-geo": geoHeader() } },
    );
    expect(a2VisitsRes.status).toBe(200);
    const a2Visits = (await a2VisitsRes.json()) as {
      items: Array<{ id: string; employeeId: string }>;
    };
    expect(a2Visits.items).toHaveLength(1);
    expect(a2Visits.items[0]!.employeeId).toBe(empA1Id);

    const a1AfterRemap = await fetch(
      `${baseUrl}/field/visits/v1?subjectType=lead&subjectId=${openLead.id}`,
      { headers: { authorization: `Bearer ${empA1Token}`, "x-geo": geoHeader() } },
    );
    expect(a1AfterRemap.status).toBe(404);

    // Inactive employee rejected (403 on create if deactivated).
    await owner.db
      .update(salesEmployees)
      .set({ status: "active" })
      .where(eq(salesEmployees.id, inactiveEmpId));
    const inactToken = await signInField(inactiveEmpId);
    const inactPhoto = await uploadPhoto(inactiveEmpId);
    await owner.db
      .update(salesEmployees)
      .set({ status: "inactive", lastWorkingDate: "2026-12-20", deactivationReason: "Left" })
      .where(eq(salesEmployees.id, inactiveEmpId));
    const inactCreate = await fetch(`${baseUrl}/field/visits/v1`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${inactToken}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
        "x-geo": geoHeader(),
      },
      body: JSON.stringify({
        subjectType: "joiner",
        subjectId: joinerAgentId,
        shopPhotoFileId: inactPhoto,
        outcome: "met_follow_up",
      }),
    });
    expect([401, 403]).toContain(inactCreate.status);

    // A visit made before the approval stays in the joiner's history.
    const approvedAgentId = randomUUID();
    const sameMoment = "2026-12-22T06:00:00.123456Z";
    await owner.db.insert(agents).values({
      id: approvedAgentId,
      mobile: "9876599001",
      name: "Approved Later",
      role: "agent",
    });
    await owner.db.execute(
      sql`UPDATE agents SET created_at = ${sameMoment}::timestamptz WHERE id IN (${approvedAgentId}, ${joinerAgentId})`,
    );
    await owner.db
      .update(salesLeads)
      .set({ status: "approved", agentId: approvedAgentId })
      .where(eq(salesLeads.id, openLead.id));
    const joinerVisits = (await (
      await fetch(`${baseUrl}/field/visits/v1?subjectType=joiner&subjectId=${approvedAgentId}`, {
        headers: { authorization: `Bearer ${empA2Token}`, "x-geo": geoHeader() },
      })
    ).json()) as { items: Array<{ id: string }> };
    expect(joinerVisits.items.map((v) => v.id)).toEqual(a2Visits.items.map((v) => v.id));

    // Agents created at the same moment are not skipped between pages.
    const seen: Array<{ agentId: string; lastVisitAt: string | null }> = [];
    let cursor: string | null = null;
    do {
      const page = (await (
        await fetch(
          `${baseUrl}/field/joiners/v1?limit=1&fromDate=2026-12-22&toDate=2026-12-22${cursor ? `&cursor=${cursor}` : ""}`,
          { headers: { authorization: `Bearer ${mgrATokenForRemap}`, "x-geo": geoHeader() } },
        )
      ).json()) as { items: typeof seen; nextCursor: string | null };
      seen.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor && seen.length < 10);
    expect(seen.map((j) => j.agentId).sort()).toEqual([approvedAgentId, joinerAgentId].sort());
    expect(seen.find((j) => j.agentId === approvedAgentId)?.lastVisitAt).not.toBeNull();

    // Role app cannot UPDATE or DELETE sales.visits.
    await expect(
      appDb.db
        .update(salesVisits)
        .set({ remarks: "tampered" })
        .where(eq(salesVisits.id, createdVisit.id)),
    ).rejects.toThrow();
    await expect(
      appDb.db.delete(salesVisits).where(eq(salesVisits.id, createdVisit.id)),
    ).rejects.toThrow();

    // No mobile in audit_log for joiner/visit actions.
    const audits = await owner.db.select().from(auditLog);
    const salesAudits = audits.filter(
      (a) => a.action.startsWith("sales.joiner.") || a.action.startsWith("sales.visit."),
    );
    expect(salesAudits.length).toBeGreaterThan(0);
    for (const a of salesAudits) {
      expect(JSON.stringify(a.meta)).not.toMatch(/98765\d{5}/);
    }

    // Attendance day returns employeeName and employeeCode.
    const attRes = await fetch(`${baseUrl}/field/attendance/v1/day?employeeId=${empA1Id}`, {
      headers: { authorization: `Bearer ${mgrATokenForRemap}`, "x-geo": geoHeader() },
    });
    expect(attRes.status).toBe(200);
    const attData = (await attRes.json()) as {
      employeeId: string;
      employeeName: string;
      employeeCode: string;
    };
    expect(attData.employeeName).toBe("Exec A1");
    expect(attData.employeeCode).toBe("EMP-A1");
  });

  it("scopes overdue details, filters, captures and photos and retains history after removal", async () => {
    const [batch] = await owner.db
      .insert(salesOverdueUploadBatches)
      .values({
        fileDigest: "a".repeat(64),
        asOfDate: "2026-11-02",
        reason: "test",
        totalRows: 3,
        addedCount: 3,
        updatedCount: 0,
        unchangedCount: 0,
        removedCount: 0,
      })
      .returning();
    const seed = {
      customerName: "Test Debtor",
      customerMobile: "9876525555",
      customerType: "agent" as const,
      overdueAmountPaise: 8976543,
      dpd: 12,
      assignedEmployeeId: empA1Id,
      asOfDate: "2026-11-02",
      shopAddress: "Private Street",
      pincode: "400001",
      shopName: "Apricot",
      disbursalDate: "2026-08-05",
      firstSeenBatchId: batch!.id,
      lastSeenBatchId: batch!.id,
    };
    const loans = await owner.db
      .insert(salesOverdueLoans)
      .values([
        { ...seed, loanId: "due-1", latitude: 19.076, longitude: 72.8777 },
        { ...seed, loanId: "due-2", assignedEmployeeId: empA2Id, disbursalDate: null },
        { ...seed, loanId: "due-3", dpd: 7 },
      ])
      .returning();
    const id = loans[0]!.id;
    const second = loans[1]!.id;
    await owner.db.insert(salesOverdueLoanHistory).values({
      ...seed,
      loanId: "due-1",
      overdueLoanId: id,
      batchId: batch!.id,
      eventType: "upload_add",
      listed: true,
      assignedEmployeeId: peerMgrId,
    });
    const self = await signInField(empA1Id),
      mgr = await signInField(mgrAId),
      tail = await signInField(tailMgrId),
      peer = await signInField(peerMgrId);
    const request = (
      token: string,
      path: string,
      payload?: Record<string, unknown>,
      key: string = randomUUID(),
      geo = geoHeader(),
    ) =>
      app.inject({
        method: payload ? "POST" : "GET",
        url: "/field/overdue/v1" + path,
        headers: { authorization: "Bearer " + token, "x-geo": geo, "idempotency-key": key },
        payload,
      });
    const web = await app.inject({
      method: "GET",
      url: "/sales/overdue/v1",
      headers: { cookie: await signInWeb(topId), "x-geo": geoHeader() },
    });
    expect(web.statusCode).toBe(200);
    expect(web.json().items).toHaveLength(3);
    expect(web.body).not.toContain(seed.customerMobile);
    expect(web.json().items[0].customerMobileMasked).toBe("******5555");
    expect(
      web.json().items.find((i: { loanId: string }) => i.loanId === "due-1").ownerEmployeeCode,
    ).toBe("EMP-A1");
    expect((await request(self, "")).json().items).toHaveLength(2);
    expect((await request(peer, "")).json().items).toHaveLength(0);
    expect((await request(peer, "/" + id)).statusCode).toBe(404);
    expect((await request(tail, "/" + id)).json()).toMatchObject({
      canRecordVisit: false,
      customerMobile: null,
    });
    for (const token of [self, mgr])
      expect((await request(token, "/" + id)).json()).toMatchObject({
        canRecordVisit: true,
        customerMobile: seed.customerMobile,
      });
    for (const query of ["test debtor", "Apricot", "due-1", seed.customerMobile])
      expect((await request(mgr, "/search", { query })).json().items).toHaveLength(
        query === "due-1" ? 1 : 3,
      );
    for (const [filter, count] of [
      ["ownerId=" + empA2Id, 1],
      ["minDpd=12", 2],
      ["maxDpd=8", 1],
      ["disbursalMonth=2026-08", 2],
    ] as const)
      expect((await request(mgr, "?" + filter)).json().items).toHaveLength(count);
    const first = (await request(mgr, "?limit=1")).json();
    const rest = (await request(mgr, "?limit=2&cursor=" + first.nextCursor)).json();
    expect(rest.items.map((r: { dpd: number }) => r.dpd)).toEqual([12, 7]);
    expect(first.items[0].id).not.toBe(rest.items[0].id);
    const lead = await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876520001",
      customerName: "Open",
      shopName: "Open",
      status: "new",
    });
    const agentId = randomUUID();
    await createLeadDirect({
      ownerId: empA1Id,
      rmn: "9876520002",
      customerName: "Joined",
      shopName: "Joined",
      status: "approved",
      agentId,
    });
    for (const path of ["leads/v1/" + lead.id, "joiners/v1/" + agentId]) {
      for (const token of [self, mgr, tail, peer]) {
        const detail = await app.inject({
          method: "GET",
          url: "/field/" + path,
          headers: { authorization: "Bearer " + token, "x-geo": geoHeader() },
        });
        if (token === peer) expect(detail.statusCode).toBe(404);
        else expect(detail.json().canRecordVisit).toBe(token !== tail);
      }
    }
    const [role] = await owner.db
      .insert(backofficeRoles)
      .values({ portal: "sales", name: "only_admin_overdue", status: "active" })
      .returning();
    const [responsibility] = await owner.db
      .insert(backofficeResponsibilities)
      .values({ name: "only_admin_overdue", status: "active" })
      .returning();
    await owner.db
      .insert(backofficeRoleResponsibilities)
      .values({ roleId: role!.id, responsibilityId: responsibility!.id });
    await owner.db
      .insert(backofficeResponsibilityPermissions)
      .values({ responsibilityId: responsibility!.id, permission: "admin.overdue.manage" });
    await owner.db
      .update(salesEmployees)
      .set({ roleId: role!.id })
      .where(eq(salesEmployees.id, topId));
    const adminOnly = await signInField(topId);
    expect((await request(adminOnly, "")).statusCode).toBe(403);
    expect((await request(adminOnly, "/" + id)).statusCode).toBe(403);
    const choices = (await request(self, "/options")).json();
    expect(choices.outcomes).toContainEqual(
      expect.objectContaining({ value: "promise_to_pay", requiresNextDate: true }),
    );
    expect(choices.nonPaymentReasons).toContainEqual(expect.objectContaining({ value: "other" }));
    const call = "/" + id + "/call";
    const unpaid = {
      ownerId: empA1Id,
      outcome: "refused_to_pay",
      paymentMade: false,
      nonPaymentReason: "other",
      remarks: "Confidential remark",
    };
    expect((await request(adminOnly, call, unpaid)).statusCode).toBe(403);
    expect((await request(tail, call, unpaid)).statusCode).toBe(403);
    expect((await request(peer, call, unpaid)).statusCode).toBe(404);
    const paid = {
      ownerId: empA1Id,
      outcome: "paid",
      paymentMade: true,
      paymentAmountPaise: 349812,
      paymentProofFileId: await uploadPhoto(empA1Id),
    };
    for (const invalid of [
      {
        interactionType: "visit" as const,
        paymentMade: false,
        nonPaymentReason: "other",
        remarks: "required",
      },
      {
        interactionType: "call" as const,
        paymentMade: true,
        paymentProofFileId: paid.paymentProofFileId,
      },
      { interactionType: "call" as const, paymentMade: true, paymentAmountPaise: 100 },
    ]) {
      await expect(
        appDb.db.insert(salesVisits).values({
          subjectType: "overdue_loan",
          subjectId: id,
          employeeId: empA1Id,
          clientKey: randomUUID(),
          requestHash: "invalid",
          outcome: "paid",
          ...invalid,
        }),
      ).rejects.toMatchObject({ cause: { code: "23514" } });
    }
    for (const bad of [
      { ...paid, paymentProofFileId: null },
      { ...paid, paymentAmountPaise: 0 },
      { ...paid, paymentAmountPaise: null },
      { ...paid, paymentProofFileId: await uploadPhoto(empA2Id) },
      { ...unpaid, outcome: "promise_to_pay" },
      { ...unpaid, remarks: " " },
      { ...unpaid, nonPaymentReason: "unknown" },
      { ...unpaid, paymentAmountPaise: 23 },
      { ...unpaid, outcome: "unknown" },
    ])
      expect((await request(self, call, bad)).statusCode).toBe(422);
    expect(
      (await request(self, call, unpaid, randomUUID(), geoHeader({ mock: true }))).statusCode,
    ).toBe(403);
    expect(
      (
        await request(
          self,
          call,
          unpaid,
          randomUUID(),
          geoHeader({ fixAt: Date.now() - 8 * 86400000 }),
        )
      ).statusCode,
    ).toBe(428);
    const key = randomUUID();
    const answered = await Promise.all(
      [1, 2].map(() =>
        request(self, call, paid, key, geoHeader({ fixAt: Date.now() - 6 * 86400000 })),
      ),
    );
    expect(answered.map((r) => r.statusCode).sort()).toEqual([200, 201]);
    const saved = answered[0]!.json();
    expect(saved).toMatchObject({ employeeCode: "EMP-A1", outcomeLabel: expect.any(String) });
    expect(saved.outcomeLabel).not.toBe("paid");
    expect((await request(self, call, paid, key)).json()).toEqual(saved);
    expect((await request(self, call, unpaid, key)).statusCode).toBe(409);
    const proof = "/interactions/" + saved.id + "/photo/proof";
    for (const token of [self, mgr, tail]) {
      const response = await request(token, proof);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).toBe("fake-jpeg-visit");
    }
    expect((await request(peer, proof)).statusCode).toBe(404);
    const visit = {
      ...unpaid,
      outcome: "promise_to_pay",
      nextVisitAt: new Date(Date.now() + 86400000).toISOString(),
      shopAddress: "Changed Street",
      alternateMobile: "9876521111",
      pincode: "411001",
    };
    expect((await request(self, "/" + id + "/visit", visit)).statusCode).toBe(422);
    const recorded = await request(self, "/" + id + "/visit", {
      ...visit,
      shopPhotoFileId: await uploadPhoto(empA1Id),
    });
    expect(recorded.json()).toMatchObject({ distanceM: 0, shopAddress: visit.shopAddress });
    expect(
      (await request(tail, "/interactions/" + recorded.json().id + "/photo/shop")).statusCode,
    ).toBe(200);
    expect(
      (
        await request(mgr, "/" + second + "/visit", {
          ...visit,
          ownerId: empA2Id,
          shopPhotoFileId: await uploadPhoto(mgrAId),
        })
      ).json().distanceM,
    ).toBeNull();
    expect((await request(mgr, "?notContactedSince=2020-01-01")).json().items).toHaveLength(1);
    expect((await request(self, "/" + id)).json()).toMatchObject({
      shopAddress: seed.shopAddress,
      alternateMobile: null,
      overdueAmountPaise: seed.overdueAmountPaise,
    });
    const history = "/" + id + "/history";
    // PostgreSQL defaults can include microseconds missing from JavaScript dates.
    await owner.db.insert(salesVisits).values(
      [321, 654].map((us) => ({
        employeeId: empA2Id,
        subjectType: "overdue_loan" as const,
        subjectId: second,
        interactionType: "call" as const,
        clientKey: randomUUID(),
        requestHash: "prior",
        paymentMade: false,
        nonPaymentReason: "other",
        outcome: "refused_to_pay",
        remarks: "prior",
        createdAt: sql`'2024-01-01'::timestamptz + ${us} * interval '1 microsecond'`,
      })),
    );
    const prior = (await request(mgr, "/" + second + "/history?limit=2")).json();
    const end = (await request(mgr, "/" + second + "/history?cursor=" + prior.nextCursor)).json();
    expect(end.items).toHaveLength(1);
    expect(end.items[0].id).not.toBe(prior.items[1].id);
    const page = (await request(mgr, history + "?limit=1")).json();
    expect(page.items[0].interactionType).toBe("visit");
    expect(page.figureHistory).toEqual([
      {
        asOfDate: seed.asOfDate,
        listed: true,
        dpd: 12,
        overdueAmountPaise: seed.overdueAmountPaise,
      },
    ]);
    expect((await request(mgr, history + "?cursor=" + page.nextCursor)).json().items).toEqual([
      saved,
    ]);
    expect((await request(peer, history)).statusCode).toBe(404);
    const exposure =
      /9876525555|Test Debtor|Private Street|Confidential remark|Changed Street|8976543|349812/;
    const audits = (await owner.db.select().from(auditLog)).filter((a) =>
      a.action.startsWith("sales.overdue."),
    );
    expect(audits.filter((a) => a.action === "sales.overdue.capture")).toHaveLength(3);
    expect(JSON.stringify(audits.map((a) => a.meta))).not.toMatch(exposure);
    expect(logLines.join("")).not.toMatch(exposure);
    const grants = await appDb.db.execute(
      sql`select has_table_privilege('sales.visits','UPDATE,DELETE') as mutable,has_table_privilege('sales.overdue_loans','UPDATE,DELETE') as editable`,
    );
    expect(grants[0]).toMatchObject({ mutable: false, editable: false });

    // Hold the same row update as an upload until capture is waiting on the loan.
    for (const patch of [{ listed: false }, { listed: true, assignedEmployeeId: empA2Id }]) {
      let pending: Promise<number> | undefined;
      await owner.db.transaction(async (tx) => {
        await tx.update(salesOverdueLoans).set(patch).where(eq(salesOverdueLoans.id, id));
        pending = request(mgr, call, unpaid).then((r) => r.statusCode);
        await expect
          .poll(
            async () => {
              const waiting = await owner.db.execute(
                sql`select 1 from pg_stat_activity where wait_event_type='Lock' and query like '%lock_overdue_loan%'`,
              );
              return waiting.length;
            },
            { timeout: 4000 },
          )
          .toBeGreaterThan(0);
      });
      expect(await pending).toBe(409);
      if (!patch.listed) {
        expect((await request(self, "/" + id)).json()).toMatchObject({
          listed: false,
          canRecordVisit: false,
        });
        expect((await request(self, history)).json().items).toHaveLength(2);
        expect((await request(self, "")).json().items).toHaveLength(1);
        expect((await request(self, call, paid, key)).statusCode).toBe(200);
      }
    }
    expect((await request(self, proof)).statusCode).toBe(404);
    // A lost answer still resolves after the loan moved out of view; nothing new can be saved.
    const late = await request(self, call, paid, key);
    expect(late.statusCode).toBe(200);
    expect(late.json()).toEqual(saved);
    expect((await request(self, call, unpaid)).statusCode).toBe(404);
    await owner.db
      .update(salesEmployees)
      .set({ status: "inactive", lastWorkingDate: "2026-12-20", deactivationReason: "Left" })
      .where(eq(salesEmployees.id, empA1Id));
    expect([401, 403]).toContain((await request(self, call, unpaid)).statusCode);
  }, 30000);

  it("returns null distanceM when lead coordinates are missing", async () => {
    const fakeDb = {
      transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          select: () => ({
            from: (table: unknown) => ({
              where: () => {
                const chain = {
                  for: () =>
                    table === salesEmployees
                      ? Promise.resolve([
                          { id: "e1", status: "active", fullName: "Emp", employeeCode: "E1" },
                        ])
                      : table === sdkFiles
                        ? Promise.resolve([
                            {
                              id: "f1",
                              clientId: SALES_CLIENT_ID,
                              subject: "e1",
                              mime: "image/jpeg",
                              status: "uploaded",
                            },
                          ])
                        : {
                            limit: () =>
                              Promise.resolve([
                                {
                                  lead: {
                                    id: "l1",
                                    status: "new",
                                    version: 1,
                                    latitude: null,
                                    longitude: null,
                                  },
                                  inOwnLine: true,
                                },
                              ]),
                          },
                  limit: () => Promise.resolve([]),
                };
                return chain;
              },
              innerJoin: () => ({
                where: () =>
                  Promise.resolve([{ value: "met_follow_up", labelEn: "Met", labelHi: "Met" }]),
              }),
            }),
          }),
          update: () => ({ set: () => ({ where: () => Promise.resolve() }) }),
          transaction: async (spFn: (sp: unknown) => Promise<unknown>) =>
            spFn({
              insert: () => ({
                values: (v: Record<string, unknown>) => ({
                  returning: () =>
                    Promise.resolve([
                      {
                        id: "v1",
                        ...v,
                        locationFixAt: new Date(),
                        createdAt: new Date(),
                      },
                    ]),
                }),
              }),
            }),
        };
        return fn(tx);
      },
    };

    const svc = createSalesVisitsService({
      db: fakeDb as never,
      keyring,
      audit: async () => {},
    });
    const res = await svc.createVisit(
      { employeeId: "e1", permissions: ["sales.visits.create"] },
      {
        subjectType: "lead",
        subjectId: "l1",
        shopPhotoFileId: "f1",
        outcome: "met_follow_up",
      },
      "k1",
      {
        latitude: 19.076,
        longitude: 72.8777,
        accuracyM: 10,
        fixAt: new Date().toISOString(),
        precision: "precise",
        mock: false,
      },
      "en",
      { requestId: "r1", ip: "127.0.0.1" },
    );
    expect(res.visit.distanceM).toBeNull();
  });
});
