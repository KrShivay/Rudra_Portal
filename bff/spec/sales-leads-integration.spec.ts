import { generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import {
  createSalesSessionManager,
  salesSessionCookieSettings,
} from "../src/modules/sales/auth.js";
import {
  canTransitionLeadStatus,
  transitionLeadStatus,
  type LeadStatus,
} from "../src/modules/sales/leads-status.js";
import { createSalesRepository } from "../src/modules/sales/repository.js";
import { istDateString } from "../src/modules/sdk/attendance.js";
import {
  SALES_CLIENT_ID,
  sdkClients,
  sdkFiles,
  sdkOptionItems,
} from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  auditLog,
  backofficeRoles,
  salesEmployees,
  salesLeads,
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
  console.warn("SKIP sales leads integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");

describe.skipIf(!available)("SALES-11 Leads (Postgres as role app + Redis)", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: ReturnType<typeof createDatabase>;
  let appDb: ReturnType<typeof createDatabase>;
  let adminDb: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let baseUrl: string;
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

  const geoHeader = (mock = false) =>
    `19.076,72.8777,10,${Date.now()},precise,${mock ? "mock" : "real"}`;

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

  async function insertShopPhoto(employeeId: string, mime = "image/jpeg") {
    const content = Buffer.from("fake-jpeg-bytes");
    const [row] = await owner.db
      .insert(sdkFiles)
      .values({
        clientId: SALES_CLIENT_ID,
        subject: employeeId,
        sha256: "abc",
        mime,
        size: content.length,
        storageRef: `inline:${randomUUID()}`,
        dataEnc: seal(keyring, content.toString("base64")),
        status: "uploaded",
      })
      .returning({ id: sdkFiles.id });
    return row!.id;
  }

  function validLeadBody(
    rmn: string,
    shopPhotoFileId: string,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      customerType: "merchant",
      outcome: "prospect",
      customerName: "Ramesh Kumar",
      shopName: "Ramesh Kirana",
      rmn,
      shopPhotoFileId,
      shopAddress: "12 MG Road",
      pincode: "400001",
      city: "Mumbai",
      district: "Mumbai",
      state: "Maharashtra",
      businessType: "kirana",
      businessPotential: "high",
      nextVisitAt: new Date(Date.now() + 86_400_000).toISOString(),
      productsInterested: ["aeps", "bbps"],
      ...overrides,
    };
  }

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();

    baseUrl = pg.getConnectionUri();
    const redisUrl = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    config.DATABASE_URL = baseUrl;
    config.REDIS_URL = redisUrl;
    config.SALES_ORIGIN = "https://sales.example.test";

    owner = createDatabase(config);
    const setup = postgres(baseUrl, { max: 1 });
    try {
      await setup`CREATE ROLE app LOGIN PASSWORD 'fake-leads-app'`;
      await setup`CREATE ROLE admin_app LOGIN PASSWORD 'fake-leads-admin'`;
      await migrate(owner.db, { migrationsFolder: drizzleDir });
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await setup
          .unsafe(await readFile(new URL(`../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await setup.end();
    }

    const asRole = (user: string, pass: string) => {
      const u = new URL(baseUrl);
      u.username = user;
      u.password = pass;
      return createDatabase({ ...config, DATABASE_URL: u.href });
    };
    appDb = asRole("app", "fake-leads-app");
    adminDb = asRole("admin_app", "fake-leads-admin");
    redis = createRedis(config);
    await redis.connect();

    // Ensure SALES_CLIENT_ID exists in sdk_clients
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
    salesExecRoleId = roles.find((r) => r.name === "sales_executive")!.id;

    const levels = await owner.db.select().from(salesLevels);
    const topLevelId = levels.find((l) => l.rank === 1)!.id;
    zonalLevelId = levels.find((l) => l.rank === 2)!.id;
    stateLevelId = levels.find((l) => l.rank === 3)!.id;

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
        mobile: "9900000001",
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
        fullName: "Manager A",
        mobile: "9900000002",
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
        fullName: "Peer Manager",
        mobile: "9900000003",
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
        mobile: "9900000004",
        email: "tail1@example.com",
        levelId: zonalLevelId,
        roleId: mgrRoleId,
        managerId: topId,
        zone: "South",
      })
      .returning();
    tailMgrId = tailMgr!.id;

    const [empA1] = await owner.db
      .insert(salesEmployees)
      .values({
        ...empBase,
        employeeCode: "EMPA1",
        fullName: "Exec A1",
        mobile: "9900000005",
        email: "empa1@example.com",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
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
        fullName: "Exec A2",
        mobile: "9900000006",
        email: "empa2@example.com",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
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
        mobile: "9900000007",
        email: "inact1@example.com",
        levelId: stateLevelId,
        roleId: salesExecRoleId,
        managerId: mgrAId,
        zone: "West",
        state: "Goa",
        status: "inactive",
        lastWorkingDate: "2026-06-01",
        deactivationReason: "Left",
      })
      .returning();
    inactiveEmpId = inactiveEmp!.id;

    await owner.db.insert(salesTailMappings).values({
      viewerEmployeeId: tailMgrId,
      targetEmployeeId: mgrAId,
      status: "active",
    });

    app = await buildApp(config, {
      database: appDb,
      redis,
    });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await redis?.quit();
    await Promise.all([appDb?.close(), adminDb?.close(), owner?.close()]);
    await Promise.all([cache?.stop(), pg?.stop()]);
  });

  it("enforces no DELETE grants on leads, lead_events, and option tables", async () => {
    for (const role of ["app", "admin_app"]) {
      const res = await owner.db.execute(sql`
          SELECT table_schema, table_name, privilege_type
          FROM information_schema.role_table_grants
          WHERE grantee = ${role}
            AND privilege_type = 'DELETE'
            AND (
              (table_schema = 'sales' AND table_name IN ('leads', 'lead_events'))
              OR (table_schema = 'public' AND table_name IN ('sdk_option_lists', 'sdk_option_items', 'sdk_option_history'))
            )
        `);
      expect(res).toEqual([]);
    }
  });

  it("handles parallel create with same RMN, idempotent retry, and mismatched idempotency key", async () => {
    const token1 = await signInField(empA1Id);
    const token2 = await signInField(empA2Id);
    const photo1 = await insertShopPhoto(empA1Id);
    const photo2 = await insertShopPhoto(empA2Id);
    const sharedRmn = "9811111111";
    const key1 = randomUUID();
    const key2 = randomUUID();

    const body1 = validLeadBody(sharedRmn, photo1);
    const body2 = validLeadBody(sharedRmn, photo2);

    const [res1, res2] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${token1}`,
          "x-geo": geoHeader(),
          "idempotency-key": key1,
        },
        payload: body1,
      }),
      app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${token2}`,
          "x-geo": geoHeader(),
          "idempotency-key": key2,
        },
        payload: body2,
      }),
    ]);

    const statuses = [res1.statusCode, res2.statusCode].sort();
    expect(statuses).toEqual([201, 409]);

    const winnerRes = res1.statusCode === 201 ? res1 : res2;
    const loserRes = res1.statusCode === 409 ? res1 : res2;
    const winnerKey = res1.statusCode === 201 ? key1 : key2;
    const winnerToken = res1.statusCode === 201 ? token1 : token2;
    const winnerPayload = res1.statusCode === 201 ? body1 : body2;
    const winnerPhoto = res1.statusCode === 201 ? photo1 : photo2;
    const winnerId = winnerRes.json().id;

    // Loser gets generic message and NO details (no id, name, owner, status).
    const loserBody = loserRes.json();
    expect(loserBody.code).toBe("LEAD_RMN_EXISTS");
    expect(loserBody.detail).toBe("This mobile number already exists.");
    expect(JSON.stringify(loserBody)).not.toContain(winnerId);
    expect(JSON.stringify(loserBody)).not.toContain("Ramesh");

    // Unrelated peer employee gets the exact same code and message.
    const peerToken = await signInField(peerMgrId);
    const peerPhoto = await insertShopPhoto(peerMgrId);
    const peerDup = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${peerToken}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody(sharedRmn, peerPhoto),
    });
    expect(peerDup.statusCode).toBe(409);
    expect(peerDup.json().code).toBe(loserBody.code);
    expect(peerDup.json().detail).toBe(loserBody.detail);

    // Idempotent retry returns the first lead.
    const retry = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${winnerToken}`,
        "x-geo": geoHeader(),
        "idempotency-key": winnerKey,
      },
      payload: winnerPayload,
    });
    expect(retry.statusCode).toBe(200);
    expect(retry.json().id).toBe(winnerId);

    // Same key with different body returns 409 IDEMPOTENCY_CONFLICT.
    const mismatch = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${winnerToken}`,
        "x-geo": geoHeader(),
        "idempotency-key": winnerKey,
      },
      payload: validLeadBody(sharedRmn, winnerPhoto, { shopName: "Other Shop" }),
    });
    expect(mismatch.statusCode).toBe(409);
    expect(mismatch.json().code).toBe("IDEMPOTENCY_CONFLICT");

    // Raw mobile must not appear in audit_log.
    const audits = await owner.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "sales.lead.create"));
    expect(JSON.stringify(audits)).not.toContain(sharedRmn);
  });

  it("enforces photo ownership, image mime, unused check, and mock location refusal", async () => {
    const tokenA1 = await signInField(empA1Id);
    const otherPhoto = await insertShopPhoto(empA2Id);
    const pdfPhoto = await insertShopPhoto(empA1Id, "application/pdf");
    const ownPhoto = await insertShopPhoto(empA1Id);

    // Mock location refused.
    const mockRes = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(true),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9822222221", ownPhoto),
    });
    expect(mockRes.statusCode).toBe(403);
    expect(mockRes.json().code).toBe("LOCATION_MOCKED");

    // Photo owned by another employee refused.
    const otherRes = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9822222222", otherPhoto),
    });
    expect(otherRes.statusCode).toBe(422);
    expect(otherRes.json().fieldErrors?.shopPhotoFileId).toBeTruthy();

    // Non-image (PDF) refused.
    const pdfRes = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9822222223", pdfPhoto),
    });
    expect(pdfRes.statusCode).toBe(422);
    expect(pdfRes.json().fieldErrors?.shopPhotoFileId).toBeTruthy();

    // Valid photo succeeds and marks file attached; reusing it fails.
    const okRes = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9822222224", ownPhoto),
    });
    expect(okRes.statusCode).toBe(201);

    const reuseRes = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9822222225", ownPhoto),
    });
    expect(reuseRes.statusCode).toBe(422);
    expect(reuseRes.json().fieldErrors?.shopPhotoFileId).toBeTruthy();
  });

  it("enforces line and tail visibility, masked list, search pre-KYC only, and photo visibility", async () => {
    const tokenA1 = await signInField(empA1Id);
    const mgrWebCookie = await signInWeb(mgrAId);
    const tailToken = await signInField(tailMgrId);
    const peerToken = await signInField(peerMgrId);

    const photo = await insertShopPhoto(empA1Id);
    const rmn = "9833333331";
    const created = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody(rmn, photo),
    });
    expect(created.statusCode).toBe(201);
    const leadId = created.json().id;

    // List returns masked RMN.
    const listRes = await app.inject({
      method: "GET",
      url: "/sales/leads/v1",
      headers: { cookie: mgrWebCookie, "x-geo": geoHeader(), origin: config.SALES_ORIGIN },
    });
    expect(listRes.statusCode).toBe(200);
    const foundInList = listRes.json().items.find((i: { id: string }) => i.id === leadId);
    expect(foundInList).toBeTruthy();
    expect(foundInList.rmnMasked).toBe("******3331");
    expect(foundInList.rmn).toBeUndefined();
    expect(foundInList.ownerName).toBe("Exec A1");
    expect(foundInList.ownerEmployeeCode).toBe("EMPA1");

    // Tail manager sees it; unrelated peer gets 404 (same as unknown).
    const tailDetail = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
    });
    expect(tailDetail.statusCode).toBe(200);
    expect(tailDetail.json().ownerName).toBe("Exec A1");
    expect(tailDetail.json().ownerEmployeeCode).toBe("EMPA1");

    const peerDetail = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${peerToken}`, "x-geo": geoHeader() },
    });
    const unknownDetail = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${randomUUID()}`,
      headers: { authorization: `Bearer ${peerToken}`, "x-geo": geoHeader() },
    });
    expect(peerDetail.statusCode).toBe(404);
    expect(unknownDetail.statusCode).toBe(404);
    expect(peerDetail.json().code).toBe(unknownDetail.json().code);

    // Photo download obeys visibility.
    const tailPhoto = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${leadId}/photo`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
    });
    expect(tailPhoto.statusCode).toBe(200);
    expect(tailPhoto.headers["content-type"]).toContain("image/jpeg");

    const peerPhoto = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${leadId}/photo`,
      headers: { authorization: `Bearer ${peerToken}`, "x-geo": geoHeader() },
    });
    expect(peerPhoto.statusCode).toBe(404);

    // Search by RMN and by submission date finds it before KYC submission.
    const todayIst = istDateString(Date.now());
    const searchByRmn = await app.inject({
      method: "POST",
      url: "/field/leads/v1/search",
      payload: { rmn: rmn },
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
    });
    expect(searchByRmn.statusCode).toBe(200);
    const foundInSearch = searchByRmn.json().items.find((i: { id: string }) => i.id === leadId);
    expect(foundInSearch).toBeTruthy();
    expect(foundInSearch.ownerName).toBe("Exec A1");
    expect(foundInSearch.ownerEmployeeCode).toBe("EMPA1");

    const searchByDate = await app.inject({
      method: "POST",
      url: "/field/leads/v1/search",
      payload: { submittedDate: todayIst },
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
    });
    expect(searchByDate.statusCode).toBe(200);
    expect(searchByDate.json().items.some((i: { id: string }) => i.id === leadId)).toBe(true);

    // Advance via internal system status machine to kyc_submitted -> excluded from search & edit!
    await owner.db.transaction(async (tx) => {
      await transitionLeadStatus(tx, {
        leadId,
        toStatus: "onboarding_in_progress",
        actorType: "system",
        applicationId: randomUUID(),
      });
      await transitionLeadStatus(tx, {
        leadId,
        toStatus: "kyc_submitted",
        actorType: "system",
        kycSubmittedAt: new Date(),
      });
    });

    const searchAfterKyc = await app.inject({
      method: "POST",
      url: "/field/leads/v1/search",
      payload: { rmn: rmn },
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
    });
    expect(searchAfterKyc.statusCode).toBe(200);
    expect(searchAfterKyc.json().items).toHaveLength(0);

    // Edit after KYC submission is refused.
    const editAfterKyc = await app.inject({
      method: "PATCH",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { expectedVersion: 3, shopName: "Blocked Edit" },
    });
    expect(editAfterKyc.statusCode).toBe(409);
    expect(editAfterKyc.json().code).toBe("SALES_LEAD_NOT_EDITABLE");
  });

  it("validates the status machine, not-interested freeing RMN, and reopen", async () => {
    // Exhaustive check on employee vs system transitions.
    const statuses: LeadStatus[] = [
      "new",
      "onboarding_in_progress",
      "kyc_submitted",
      "approved",
      "rejected",
      "not_interested",
    ];
    for (const from of statuses) {
      for (const to of statuses) {
        if (
          to === "onboarding_in_progress" ||
          to === "kyc_submitted" ||
          to === "approved" ||
          to === "rejected"
        ) {
          expect(canTransitionLeadStatus(from, to, "employee")).toBe(false);
        }
      }
    }

    const tokenA1 = await signInField(empA1Id);
    const tokenA2 = await signInField(empA2Id);
    const photo1 = await insertShopPhoto(empA1Id);
    const rmn = "9844444441";

    const created = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody(rmn, photo1),
    });
    expect(created.statusCode).toBe(201);
    const lead1Id = created.json().id;

    // Mark not interested -> frees RMN.
    const niRes = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${lead1Id}/not-interested`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { remark: "Customer declined" },
    });
    expect(niRes.statusCode).toBe(200);
    expect(niRes.json().status).toBe("not_interested");

    // Another employee can now create an open lead for the same RMN.
    const photo2 = await insertShopPhoto(empA2Id);
    const created2 = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA2}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody(rmn, photo2),
    });
    expect(created2.statusCode).toBe(201);
    const lead2Id = created2.json().id;

    // Reopening lead1 while lead2 is open fails with LEAD_RMN_EXISTS.
    const reopenBlocked = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${lead1Id}/reopen`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { outcome: "onboarding", remark: "Try reopen" },
    });
    expect(reopenBlocked.statusCode).toBe(409);
    expect(reopenBlocked.json().code).toBe("LEAD_RMN_EXISTS");

    // Mark lead2 not_interested, then reopen lead1 succeeds!
    await app.inject({
      method: "POST",
      url: `/field/leads/v1/${lead2Id}/not-interested`,
      headers: { authorization: `Bearer ${tokenA2}`, "x-geo": geoHeader() },
      payload: { remark: "Closed" },
    });

    const reopenOk = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${lead1Id}/reopen`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { outcome: "onboarding", remark: "Customer reconsidered" },
    });
    expect(reopenOk.statusCode).toBe(200);
    expect(reopenOk.json().status).toBe("new");
    expect(reopenOk.json().outcome).toBe("onboarding");
  });

  it("handles remap (one, bulk, all-or-nothing, outside line, inactive target, parallel) and history", async () => {
    const tokenA1 = await signInField(empA1Id);
    const mgrToken = await signInField(mgrAId);
    const tokenA2 = await signInField(empA2Id);
    const peerToken = await signInField(peerMgrId);

    const p1 = await insertShopPhoto(empA1Id);
    const p2 = await insertShopPhoto(empA1Id);
    const pPeer = await insertShopPhoto(peerMgrId);

    const l1 = (
      await app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${tokenA1}`,
          "x-geo": geoHeader(),
          "idempotency-key": randomUUID(),
        },
        payload: validLeadBody("9855555551", p1),
      })
    ).json();
    const l2 = (
      await app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${tokenA1}`,
          "x-geo": geoHeader(),
          "idempotency-key": randomUUID(),
        },
        payload: validLeadBody("9855555552", p2),
      })
    ).json();
    const lPeer = (
      await app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${peerToken}`,
          "x-geo": geoHeader(),
          "idempotency-key": randomUUID(),
        },
        payload: validLeadBody("9855555553", pPeer),
      })
    ).json();

    // Executive without sales.leads.remap permission is forbidden.
    const execRemap = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${l1.id}/remap`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { newOwnerId: empA2Id, remark: "Move" },
    });
    expect(execRemap.statusCode).toBe(403);

    // Inactive target refused.
    const inactiveTarget = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${l1.id}/remap`,
      headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
      payload: { newOwnerId: inactiveEmpId, remark: "Move" },
    });
    expect(inactiveTarget.statusCode).toBe(422);
    expect(inactiveTarget.json().fieldErrors?.newOwnerId).toBeTruthy();

    // Target outside visible line (peerMgrId) refused.
    const outsideTarget = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${l1.id}/remap`,
      headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
      payload: { newOwnerId: peerMgrId, remark: "Move" },
    });
    expect(outsideTarget.statusCode).toBe(422);
    expect(outsideTarget.json().fieldErrors?.newOwnerId).toBeTruthy();

    // Bulk remap with one hidden/invalid lead among valid ones -> all or nothing, per-lead reason.
    const partialInvalid = await app.inject({
      method: "POST",
      url: "/field/leads/v1/remap",
      headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
      payload: { leadIds: [l1.id, lPeer.id], newOwnerId: empA2Id, remark: "Bulk move" },
    });
    expect(partialInvalid.statusCode).toBe(422);
    expect(partialInvalid.json().fieldErrors?.[`leadIds.${lPeer.id}`]).toBeTruthy();

    // Verify l1 was NOT remapped.
    const l1AfterFail = await owner.db
      .select({ ownerEmployeeId: salesLeads.ownerEmployeeId })
      .from(salesLeads)
      .where(eq(salesLeads.id, l1.id));
    expect(l1AfterFail[0]?.ownerEmployeeId).toBe(empA1Id);

    // Valid bulk remap of l1 and l2 to empA2Id.
    const bulkOk = await app.inject({
      method: "POST",
      url: "/field/leads/v1/remap",
      headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
      payload: { leadIds: [l2.id, l1.id], newOwnerId: empA2Id, remark: "Territory rebalance" },
    });
    expect(bulkOk.statusCode).toBe(200);
    expect(bulkOk.json().remappedCount).toBe(2);

    // New owner sees full history including creation and remap events.
    const detailAsNewOwner = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${l1.id}`,
      headers: { authorization: `Bearer ${tokenA2}`, "x-geo": geoHeader() },
    });
    expect(detailAsNewOwner.statusCode).toBe(200);
    expect(detailAsNewOwner.json().events.map((e: { eventType: string }) => e.eventType)).toEqual([
      "created",
      "remapped",
    ]);

    // Parallel remaps do not deadlock, whichever owner id sorts first; several rounds cover each owner.
    for (let round = 0; round < 4; round += 1) {
      const [par1, par2] = await Promise.all([
        app.inject({
          method: "POST",
          url: "/field/leads/v1/remap",
          headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
          payload: { leadIds: [l1.id, l2.id], newOwnerId: empA1Id, remark: "Parallel 1" },
        }),
        app.inject({
          method: "POST",
          url: "/field/leads/v1/remap",
          headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
          payload: { leadIds: [l2.id, l1.id], newOwnerId: empA2Id, remark: "Parallel 2" },
        }),
      ]);
      if (par2.statusCode !== 200) console.error("PAR2_ERR:", par2.statusCode, par2.body);
      expect(par1.statusCode).toBe(200);
      expect(par2.statusCode).toBe(200);
    }
  });

  it("returns dropdown options in EN and HI and keeps disabled values readable on existing leads", async () => {
    const tokenA1 = await signInField(empA1Id);
    const enRes = await app.inject({
      method: "GET",
      url: "/field/leads/v1/options",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "accept-language": "en",
      },
    });
    expect(enRes.statusCode).toBe(200);
    expect(
      enRes
        .json()
        .businessTypes.some(
          (i: { value: string; label: string }) =>
            i.value === "kirana" && i.label === "Kirana Store",
        ),
    ).toBe(true);

    const hiRes = await app.inject({
      method: "GET",
      url: "/field/leads/v1/options",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "accept-language": "hi",
      },
    });
    expect(hiRes.statusCode).toBe(200);
    expect(
      hiRes
        .json()
        .businessTypes.some(
          (i: { value: string; label: string }) =>
            i.value === "kirana" && i.label === "किराना स्टोर",
        ),
    ).toBe(true);

    // Disable 'travel', verify it's excluded from active options, but readable on an existing lead.
    const photo = await insertShopPhoto(empA1Id);
    const leadRes = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9866666661", photo, { businessType: "travel" }),
    });
    expect(leadRes.statusCode).toBe(201);
    const leadId = leadRes.json().id;

    await owner.db
      .update(sdkOptionItems)
      .set({ status: "disabled" })
      .where(
        and(eq(sdkOptionItems.listKey, "businessTypeData"), eq(sdkOptionItems.value, "travel")),
      );

    const afterDisableOpts = await app.inject({
      method: "GET",
      url: "/field/leads/v1/options",
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
    });
    expect(
      afterDisableOpts.json().businessTypes.some((i: { value: string }) => i.value === "travel"),
    ).toBe(false);

    const detailAfterDisable = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
    });
    expect(detailAfterDisable.statusCode).toBe(200);
    expect(detailAfterDisable.json().businessTypeLabel).toBe("Travel Agency");

    // Re-enable travel for subsequent tests
    await owner.db
      .update(sdkOptionItems)
      .set({ status: "active" })
      .where(
        and(eq(sdkOptionItems.listKey, "businessTypeData"), eq(sdkOptionItems.value, "travel")),
      );
  });

  it("enforces tail-mapping read-only writes (403) while keeping hidden leads 404", async () => {
    const tokenA1 = await signInField(empA1Id);
    const tailToken = await signInField(tailMgrId);
    const photo = await insertShopPhoto(empA1Id);

    const created = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9871111111", photo),
    });
    expect(created.statusCode).toBe(201);
    const leadId = created.json().id;

    // Reading via tail mapping works.
    const readRes = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
    });
    expect(readRes.statusCode).toBe(200);

    // Every write via tail mapping returns 403 SALES_LEAD_TAIL_READ_ONLY.
    const editTail = await app.inject({
      method: "PATCH",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
      payload: { expectedVersion: 1, shopName: "Tail Edit" },
    });
    expect(editTail.statusCode).toBe(403);
    expect(editTail.json().code).toBe("SALES_LEAD_TAIL_READ_ONLY");

    const niTail = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${leadId}/not-interested`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
      payload: { remark: "Tail NI" },
    });
    expect(niTail.statusCode).toBe(403);
    expect(niTail.json().code).toBe("SALES_LEAD_TAIL_READ_ONLY");

    const remapTail = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${leadId}/remap`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
      payload: { newOwnerId: tailMgrId, remark: "Tail steal" },
    });
    expect(remapTail.statusCode).toBe(403);
    expect(remapTail.json().code).toBe("SALES_LEAD_TAIL_READ_ONLY");

    // Mark not_interested as owner, then verify tail reopen is also 403.
    await app.inject({
      method: "POST",
      url: `/field/leads/v1/${leadId}/not-interested`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { remark: "Closed" },
    });
    const reopenTail = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${leadId}/reopen`,
      headers: { authorization: `Bearer ${tailToken}`, "x-geo": geoHeader() },
      payload: { outcome: "onboarding", remark: "Tail reopen" },
    });
    expect(reopenTail.statusCode).toBe(403);
    expect(reopenTail.json().code).toBe("SALES_LEAD_TAIL_READ_ONLY");
  });

  it("handles parallel identical Idempotency-Key creates and retry after option disabled", async () => {
    const tokenA1 = await signInField(empA1Id);
    const photo = await insertShopPhoto(empA1Id);
    const idemKey = randomUUID();
    const payload = validLeadBody("9872222221", photo, { businessType: "pharmacy" });

    // Parallel requests with the exact same Idempotency-Key serialize on creator lock
    // and both succeed (one 201, one 200) without failing on photo already attached.
    const [r1, r2] = await Promise.all([
      app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${tokenA1}`,
          "x-geo": geoHeader(),
          "idempotency-key": idemKey,
        },
        payload,
      }),
      app.inject({
        method: "POST",
        url: "/field/leads/v1",
        headers: {
          authorization: `Bearer ${tokenA1}`,
          "x-geo": geoHeader(),
          "idempotency-key": idemKey,
        },
        payload,
      }),
    ]);

    expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 201]);
    expect(r1.json().id).toBe(r2.json().id);

    // Disable 'pharmacy', then retry with the same key -> still returns the first lead (200).
    await owner.db
      .update(sdkOptionItems)
      .set({ status: "disabled" })
      .where(
        and(eq(sdkOptionItems.listKey, "businessTypeData"), eq(sdkOptionItems.value, "pharmacy")),
      );

    const retryAfterDisable = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": idemKey,
      },
      payload,
    });
    expect(retryAfterDisable.statusCode).toBe(200);
    expect(retryAfterDisable.json().id).toBe(r1.json().id);

    // Edit sending full form with unchanged disabled 'pharmacy' succeeds; changing to another disabled option fails.
    const editUnchanged = await app.inject({
      method: "PATCH",
      url: `/field/leads/v1/${r1.json().id}`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: {
        expectedVersion: 1,
        businessType: "pharmacy",
        shopName: "Updated Shop Name",
      },
    });
    expect(editUnchanged.statusCode).toBe(200);
    expect(editUnchanged.json().shopName).toBe("Updated Shop Name");

    await owner.db
      .update(sdkOptionItems)
      .set({ status: "active" })
      .where(
        and(eq(sdkOptionItems.listKey, "businessTypeData"), eq(sdkOptionItems.value, "pharmacy")),
      );
  });

  it("enforces reopen outcome/nextVisitAt, inactive-owner transfer on reopen, RMN lock after onboarding, and single-step edit to not_interested", async () => {
    const tokenA1 = await signInField(empA1Id);
    const mgrToken = await signInField(mgrAId);
    const photo = await insertShopPhoto(empA1Id);

    const created = await app.inject({
      method: "POST",
      url: "/field/leads/v1",
      headers: {
        authorization: `Bearer ${tokenA1}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      payload: validLeadBody("9873333331", photo),
    });
    expect(created.statusCode).toBe(201);
    const leadId = created.json().id;

    // Edit with outcome='not_interested' routes through transitionLeadStatus with ONE version step (1 -> 2).
    const editNi = await app.inject({
      method: "PATCH",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: {
        expectedVersion: 1,
        outcome: "not_interested",
        remarks: "Declined via edit",
        nextVisitAt: null,
        shopName: "Edited Before NI",
      },
    });
    expect(editNi.statusCode).toBe(200);
    expect(editNi.json().status).toBe("not_interested");
    expect(editNi.json().version).toBe(2);
    expect(editNi.json().shopName).toBe("Edited Before NI");

    // Reopen as prospect without nextVisitAt -> 422 with fieldErrors.nextVisitAt.
    const reopenMissingVisit = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${leadId}/reopen`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { outcome: "prospect", remark: "Retry" },
    });
    expect(reopenMissingVisit.statusCode).toBe(422);
    expect(reopenMissingVisit.json().fieldErrors?.nextVisitAt).toBeTruthy();

    // Create a lead owned by inactiveEmpId in not_interested state; manager reopens it -> becomes owner with history!
    const inactivePhoto = await insertShopPhoto(inactiveEmpId);
    const [inactiveLead] = await owner.db
      .insert(salesLeads)
      .values({
        customerType: "merchant",
        outcome: "not_interested",
        status: "not_interested",
        customerName: "Inactive Owner Lead",
        shopName: "Old Shop",
        rmn: "9873333332",
        shopPhotoFileId: inactivePhoto,
        latitude: 19.07,
        longitude: 72.87,
        accuracyM: 10,
        locationFixAt: new Date(),
        shopAddress: "Old Road",
        pincode: "400001",
        city: "Mumbai",
        district: "Mumbai",
        state: "Maharashtra",
        businessType: "kirana",
        businessPotential: "high",
        remarks: "Declined earlier",
        ownerEmployeeId: inactiveEmpId,
        createdByEmployeeId: inactiveEmpId,
        idempotencyKey: randomUUID(),
        requestHash: "h-inact",
      })
      .returning();

    const reopenInactive = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${inactiveLead!.id}/reopen`,
      headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
      payload: {
        outcome: "prospect",
        nextVisitAt: new Date(Date.now() + 86_400_000).toISOString(),
        remark: "Manager taking over",
      },
    });
    expect(reopenInactive.statusCode).toBe(200);
    expect(reopenInactive.json().ownerEmployeeId).toBe(mgrAId);

    const reopenDetail = await app.inject({
      method: "GET",
      url: `/field/leads/v1/${inactiveLead!.id}`,
      headers: { authorization: `Bearer ${mgrToken}`, "x-geo": geoHeader() },
    });
    const reopenEvent = reopenDetail.json().events.at(-1);
    expect(reopenEvent.eventType).toBe("reopened");
    expect(reopenEvent.fromOwnerId).toBe(inactiveEmpId);
    expect(reopenEvent.toOwnerId).toBe(mgrAId);

    // Reopen leadId as onboarding, advance to onboarding_in_progress -> RMN edit must be refused!
    const reopenLeadOk = await app.inject({
      method: "POST",
      url: `/field/leads/v1/${leadId}/reopen`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { outcome: "onboarding", remark: "Ready for KYC" },
    });
    expect(reopenLeadOk.statusCode).toBe(200);

    await owner.db.transaction(async (tx) => {
      await transitionLeadStatus(tx, {
        leadId,
        toStatus: "onboarding_in_progress",
        actorType: "system",
        applicationId: randomUUID(),
      });
    });

    const rmnEditLocked = await app.inject({
      method: "PATCH",
      url: `/field/leads/v1/${leadId}`,
      headers: { authorization: `Bearer ${tokenA1}`, "x-geo": geoHeader() },
      payload: { expectedVersion: 4, rmn: "9873333399" },
    });
    expect(rmnEditLocked.statusCode).toBe(422);
    expect(rmnEditLocked.json().fieldErrors?.rmn).toBeTruthy();
  });

  it("applies migration 0069 down cleanly on a dedicated database", async () => {
    const downDbName = "sales_leads_down_test";
    const setup = postgres(baseUrl, { max: 1 });
    try {
      await setup.unsafe(`CREATE DATABASE ${downDbName}`);
    } finally {
      await setup.end();
    }
    const downUrl = new URL(baseUrl);
    downUrl.pathname = `/${downDbName}`;
    const downDb = createDatabase({ ...config, DATABASE_URL: downUrl.href });
    const raw = postgres(downUrl.href, { max: 1 });
    try {
      await migrate(downDb.db, { migrationsFolder: drizzleDir });
      for (const downFile of ["0070_sales_assist_tickets.sql", "0069_sales_leads.sql"]) {
        const downSql = await readFile(
          new URL(`../drizzle/down/${downFile}`, import.meta.url),
          "utf8",
        );
        for (const stmt of downSql.split("--> statement-breakpoint")) {
          if (stmt.trim()) await raw.unsafe(stmt).simple();
        }
      }
      const checkTables = await raw`
          SELECT table_name FROM information_schema.tables
          WHERE table_schema = 'sales' AND table_name IN ('leads', 'lead_events')
        `;
      expect(checkTables).toHaveLength(0);
    } finally {
      await raw.end();
      await downDb.close();
    }
  });
});
