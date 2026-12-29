import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { kycReviewDetailSchema } from "../src/modules/kyc/core-schemas.js";
import { createKycRepository } from "../src/modules/kyc/repository.js";
import { detailResponse } from "../src/modules/kyc/schemas.js";
import { createKycService } from "../src/modules/kyc/service.js";
import { backofficeRoles } from "../src/modules/roles/schema.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  backofficeUsers,
  kycReviews,
  onboardingBindings,
  salesAssistTickets,
  salesEmployees,
  salesLeads,
  salesLevels,
} from "../src/platform/db-schema.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("KYC assistedBy integration requires Docker in CI");
  available = false;
  console.warn("SKIP kyc-assisted-by integration: Docker/container runtime is unavailable.");
}

const config = testConfig();

describe.skipIf(!available)("SALES-16 KYC case assistedBy (admin_app column grants)", () => {
  let pg: StartedPostgreSqlContainer;
  let adminDb: Database;
  let migratorDb: Database;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    const migratorUrl = pg.getConnectionUri();
    const parsed = new URL(migratorUrl);
    const adminPgUrl = `postgres://admin_app:fake-admin@${parsed.hostname}:${parsed.port}${parsed.pathname}`;

    const conn = postgres(migratorUrl, { max: 1 });
    try {
      migratorDb = createDatabase({ ...config, DATABASE_URL: migratorUrl });
      await migrate(migratorDb.db, {
        migrationsFolder: new URL("../../../bff/drizzle", import.meta.url).pathname,
      });
      await conn`CREATE ROLE admin_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-admin'`;
      await conn`CREATE ROLE app LOGIN NOSUPERUSER NOCREATEROLE PASSWORD 'fake-portal'`;
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"]) {
        await conn
          .unsafe(await readFile(new URL(`../../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
      }
    } finally {
      await conn.end();
    }
    adminDb = createDatabase({ ...config, DATABASE_URL: adminPgUrl });
  }, 120_000);

  afterAll(async () => {
    await adminDb?.close();
    await migratorDb?.close();
    await pg?.stop();
  });

  beforeEach(async () => {
    await migratorDb.db.execute(
      `TRUNCATE public.onboarding_bindings, sales.assist_tickets, sales.leads, sales.employees, admin.kyc_reviews, admin.backoffice_users RESTART IDENTITY CASCADE`,
    );
  });

  it("resolves assistedBy (present, absent, unknown, earlier helper, no mobile/email, officer access)", async () => {
    const roles = await migratorDb.db.select().from(backofficeRoles);
    const salesExecRoleId = roles.find((r) => r.name === "sales_executive")!.id;
    const levels = await migratorDb.db.select().from(salesLevels);
    const topLevelId = levels.find((l) => l.rank === 1)!.id;
    const zonalLevelId = levels.find((l) => l.rank === 2)!.id;
    const empBase = {
      dateOfJoining: "2026-01-01",
      workAddress: "HQ",
      workCity: "Mumbai",
      workPincode: "400001",
    };

    const managerId = randomUUID();
    const emp1Id = randomUUID();
    const emp2Id = randomUUID();
    const leadId = randomUUID();
    const ref1 = randomUUID();
    const ref2 = randomUUID();
    const unknownRef = randomUUID();
    const officerAId = randomUUID();
    const officerBId = randomUUID();
    const managerActorId = randomUUID();

    await migratorDb.db.insert(salesEmployees).values([
      {
        ...empBase,
        id: managerId,
        employeeCode: "MGR001",
        fullName: "Manager One",
        mobile: "9900000001",
        email: "mgr@example.test",
        levelId: topLevelId,
        roleId: salesExecRoleId,
        status: "active",
      },
      {
        ...empBase,
        id: emp1Id,
        employeeCode: "EMP001",
        fullName: "Helper One",
        mobile: "9900000002",
        email: "emp1@example.test",
        levelId: zonalLevelId,
        roleId: salesExecRoleId,
        managerId,
        zone: "West",
        status: "inactive",
        lastWorkingDate: "2026-12-20",
        deactivationReason: "resigned",
      },
      {
        ...empBase,
        id: emp2Id,
        employeeCode: "EMP002",
        fullName: "Helper Two",
        mobile: "9900000003",
        email: "emp2@example.test",
        levelId: zonalLevelId,
        roleId: salesExecRoleId,
        managerId,
        zone: "West",
        status: "active",
      },
    ]);

    const sdkClientRows = await migratorDb.db.execute<{ id: string }>(
      `SELECT id FROM public.sdk_clients LIMIT 1`,
    );
    let clientId = sdkClientRows[0]?.id;
    if (!clientId) {
      clientId = randomUUID();
      await migratorDb.db.execute(
        `INSERT INTO public.sdk_clients (id, name, status) VALUES ('${clientId}', 'sales-app', 'active')`,
      );
    }
    const shopPhotoFileId = randomUUID();
    await migratorDb.db.execute(
      `INSERT INTO public.sdk_files (id, client_id, subject, mime, size, sha256, storage_ref, status)
       VALUES ('${shopPhotoFileId}', '${clientId}', '${emp1Id}', 'image/png', 1, '${"0".repeat(64)}', 'inline:${shopPhotoFileId}', 'attached')`,
    );
    const leadCreatedAt = new Date("2026-12-20T10:00:00.000Z");
    await migratorDb.db.insert(salesLeads).values({
      id: leadId,
      customerType: "merchant",
      outcome: "onboarding",
      rmn: "9811111199",
      customerName: "Merchant One",
      shopName: "Shop One",
      shopPhotoFileId,
      latitude: 19.076,
      longitude: 72.8777,
      accuracyM: 10,
      locationFixAt: leadCreatedAt,
      shopAddress: "1 Main St",
      pincode: "110001",
      city: "Delhi",
      district: "Central Delhi",
      state: "Delhi",
      businessType: "kirana",
      businessPotential: "medium",
      ownerEmployeeId: emp2Id,
      createdByEmployeeId: emp1Id,
      idempotencyKey: randomUUID(),
      requestHash: randomUUID(),
      status: "kyc_submitted",
      createdAt: leadCreatedAt,
      updatedAt: leadCreatedAt,
    });

    const dev1Id = randomUUID();
    const dev2Id = randomUUID();
    const sess1Id = randomUUID();
    const sess2Id = randomUUID();
    await migratorDb.db.execute(
      `INSERT INTO sales.devices (id, employee_id, install_id, model, app_version, public_key, status)
       VALUES
         ('${dev1Id}', '${emp1Id}', '${randomUUID()}', 'Pixel', '1.0.0', 'pk1', 'active'),
         ('${dev2Id}', '${emp2Id}', '${randomUUID()}', 'Pixel', '1.0.0', 'pk2', 'active')`,
    );
    await migratorDb.db.execute(
      `INSERT INTO sales.sessions (id, employee_id, surface, device_id, generation, status, expires_at)
       VALUES
         ('${sess1Id}', '${emp1Id}', 'field', '${dev1Id}', 0, 'active', '2027-01-01T00:00:00Z'),
         ('${sess2Id}', '${emp2Id}', 'field', '${dev2Id}', 0, 'active', '2027-01-01T00:00:00Z')`,
    );

    const ticket1Id = randomUUID();
    const ticket2Id = randomUUID();
    await migratorDb.db.insert(salesAssistTickets).values([
      {
        id: ticket1Id,
        ticketHash: "hash1",
        leadId,
        employeeId: emp1Id,
        employeeSessionId: sess1Id,
        deviceId: dev1Id,
        status: "consumed",
        createdAt: new Date("2026-12-20T11:00:00.000Z"),
        expiresAt: new Date("2026-12-20T11:10:00.000Z"),
      },
      {
        id: ticket2Id,
        ticketHash: "hash2",
        leadId,
        employeeId: emp2Id,
        employeeSessionId: sess2Id,
        deviceId: dev2Id,
        status: "consumed",
        createdAt: new Date("2026-12-21T11:00:00.000Z"),
        expiresAt: new Date("2026-12-21T11:10:00.000Z"),
      },
    ]);

    await migratorDb.db.insert(onboardingBindings).values([
      {
        scope: `mobile:9811111199`,
        assistedByRef: ref1,
        assistLeadId: leadId,
        assistEmployeeId: emp1Id,
        assistTicketId: ticket1Id,
      },
      {
        scope: `review:kr_prev`,
        assistedByRef: ref2,
        assistLeadId: leadId,
        assistEmployeeId: emp2Id,
        assistTicketId: ticket2Id,
      },
    ]);

    await migratorDb.db.insert(backofficeUsers).values([
      {
        id: officerAId,
        email: "offa@example.test",
        name: "Officer A",
        passwordHash: "hash",
        role: "kyc_officer",
      },
      {
        id: officerBId,
        email: "offb@example.test",
        name: "Officer B",
        passwordHash: "hash",
        role: "kyc_officer",
      },
      {
        id: managerActorId,
        email: "kycmgr@example.test",
        name: "KYC Manager",
        passwordHash: "hash",
        role: "kyc_manager",
      },
    ]);

    const reviewId = "kr_assist_case_1";
    await migratorDb.db.insert(kycReviews).values({
      reviewId,
      agentId: randomUUID(),
      agentMobile: "9811111199",
      agentName: "Merchant One",
      status: "pending",
      version: 1,
      documentCount: 0,
      submittedAt: new Date("2026-12-21T10:00:00.000Z"),
      officerId: officerAId,
    });

    const baseDetail = {
      reviewId,
      agentId: randomUUID(),
      agentMobile: "9811111199",
      agentName: "Merchant One",
      submittedAt: "2026-12-21T10:00:00.000Z",
      status: "pending" as const,
      decidedAt: null,
      version: 1,
      documentCount: 0,
      captured: [],
      documents: [],
      decisionHistory: [],
    };

    let currentRef: string | undefined = ref2;
    const service = createKycService(createKycRepository(adminDb.db), {
      detail: async () =>
        kycReviewDetailSchema.parse({
          ...baseDetail,
          ...(currentRef ? { assistedByRef: currentRef } : {}),
        }),
    } as never);

    // 1. Assigned officer gets assistedBy with earlierHelpers, never mobile/email
    const res = detailResponse.parse(
      await service.detail(
        {
          actor: { id: officerAId, role: "kyc_officer" } as never,
          requestId: randomUUID(),
          ip: "127.0.0.1",
        },
        reviewId,
      ),
    );
    expect(res.assistedBy).toEqual({
      status: "resolved",
      employeeCode: "EMP002",
      employeeName: "Helper Two",
      employeeStatus: "active",
      managerName: "Manager One",
      leadId,
      leadCreatedAt: leadCreatedAt.toISOString(),
      earlierHelpers: [
        {
          employeeCode: "EMP001",
          employeeName: "Helper One",
          employeeStatus: "inactive",
          managerName: "Manager One",
        },
      ],
    });
    expect(JSON.stringify(res.assistedBy)).not.toContain("990000000");
    expect(JSON.stringify(res.assistedBy)).not.toContain("example.test");

    // 1b. Opening the older case (ref1) must NOT list later helper EMP002
    currentRef = ref1;
    const olderRes = detailResponse.parse(
      await service.detail(
        {
          actor: { id: officerAId, role: "kyc_officer" } as never,
          requestId: randomUUID(),
          ip: "127.0.0.1",
        },
        reviewId,
      ),
    );
    expect(olderRes.assistedBy).toMatchObject({
      status: "resolved",
      employeeCode: "EMP001",
      earlierHelpers: [],
    });
    currentRef = ref2;

    // 2. Unassigned officer cannot open the case (404)
    await expect(
      service.detail(
        {
          actor: { id: officerBId, role: "kyc_officer" } as never,
          requestId: randomUUID(),
          ip: "127.0.0.1",
        },
        reviewId,
      ),
    ).rejects.toMatchObject({ status: 404 });

    // 3. Unknown ref returns { status: "unknown" }, never an error
    currentRef = unknownRef;
    const unknownRes = detailResponse.parse(
      await service.detail(
        {
          actor: { id: managerActorId, role: "kyc_manager" } as never,
          requestId: randomUUID(),
          ip: "127.0.0.1",
        },
        reviewId,
      ),
    );
    expect(unknownRes.assistedBy).toEqual({ status: "unknown" });

    // 4. Case without a ref has no assistedBy field
    currentRef = undefined;
    const absentRes = detailResponse.parse(
      await service.detail(
        {
          actor: { id: managerActorId, role: "kyc_manager" } as never,
          requestId: randomUUID(),
          ip: "127.0.0.1",
        },
        reviewId,
      ),
    );
    expect(absentRes.assistedBy).toBeUndefined();
    expect("assistedBy" in absentRes).toBe(false);
  });
});
