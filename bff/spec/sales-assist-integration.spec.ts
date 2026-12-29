import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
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
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";
import { createOnboardingProvisioning } from "../src/modules/onboarding/provisioning.js";
import { createSalesSessionManager } from "../src/modules/sales/auth.js";
import {
  linkLeadOnApplicationCreated,
  linkLeadOnDecision,
  linkLeadOnSubmitted,
} from "../src/modules/sales/leads-link.js";
import { createSalesRepository } from "../src/modules/sales/repository.js";
import { SALES_CLIENT_ID, sdkClients, sdkFiles } from "../src/modules/sdk/schema.js";
import { createDatabase } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  auditLog,
  backofficeRoles,
  defaultServices,
  entitlements,
  onboardingBindings,
  salesAssistTickets,
  salesEmployees,
  salesLeadEvents,
  salesLeads,
  salesLevels,
  salesSessions,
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
  console.warn("SKIP sales assist integration: container runtime unavailable.");
}

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url));
const deviceKey = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const exportKey = (keys: ReturnType<typeof deviceKey>) =>
  keys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

const samplePng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

describe.skipIf(!available)(
  "SALES-13 Assisted onboarding (Postgres as role app + Redis + Simulator)",
  () => {
    let pg: StartedPostgreSqlContainer;
    let simPg: StartedPostgreSqlContainer;
    let cache: StartedTestContainer;
    let owner: ReturnType<typeof createDatabase>;
    let appDb: ReturnType<typeof createDatabase>;
    let simStore: SimulatorStore;
    let simApp: Awaited<ReturnType<typeof buildSimulator>>;
    let simBaseUrl: string;
    let redis: ReturnType<typeof createRedis>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    let baseUrl: string;

    const sentOtps = new Map<string, string[]>();
    const sentEmails = new Map<string, string[]>();
    const config = {
      ...testConfig(),
      AUTH_MOBILE_LIMIT: 50,
      AUTH_IP_LIMIT: 200,
      SALES_ORIGIN: "https://sales.example.test",
    };
    const keyring = createKeyring(config);

    let topId: string;
    let empAId: string;
    let empBId: string;
    let inactiveEmpId: string;
    let salesExecRoleId: string;
    let stateLevelId: string;
    let shopPhotoFileId: string;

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
      const token = await sessions.issueFieldAccess({
        sessionId: device!.sessionId,
        employeeId,
        deviceId: device!.deviceId,
        familyId: device!.familyId,
        generation: 0,
      });
      return { token, sessionId: device!.sessionId, deviceId: device!.deviceId };
    }

    async function createLead(
      ownerEmployeeId: string,
      rmn: string,
      overrides: Partial<typeof salesLeads.$inferInsert> = {},
    ) {
      const [lead] = await appDb.db
        .insert(salesLeads)
        .values({
          customerType: "merchant",
          outcome: "onboarding",
          status: "new",
          customerName: "Ravi Fictional",
          shopName: "Ravi Kirana",
          rmn,
          shopPhotoFileId,
          latitude: 19.076,
          longitude: 72.8777,
          accuracyM: 10,
          locationFixAt: new Date(),
          shopAddress: "12 MG Road",
          pincode: "560001",
          city: "Bengaluru",
          district: "Bengaluru Urban",
          state: "Karnataka",
          businessType: "kirana",
          businessPotential: "medium",
          email: "ravi@example.test",
          ownerEmployeeId,
          createdByEmployeeId: ownerEmployeeId,
          idempotencyKey: randomUUID(),
          requestHash: sha256(randomUUID()),
          ...overrides,
        })
        .returning();
      return lead!;
    }

    async function issueTicket(fieldToken: string, leadId: string) {
      return fetch(`${baseUrl}/field/onboarding/v1/assist-tickets`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${fieldToken}`,
          "content-type": "application/json",
          "x-geo": geoHeader(),
        },
        body: JSON.stringify({ leadId }),
      });
    }

    async function completeOnboardingAndSubmit(token: string, email: string) {
      const headers = (extra: Record<string, string> = {}) => ({
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        ...extra,
      });

      const sendEmailRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/email-otp`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ email }),
      });
      expect(sendEmailRes.status).toBe(200);
      const { challengeId: emailChallengeId } = (await sendEmailRes.json()) as {
        challengeId: string;
      };
      const emailCode = sentEmails.get(email)?.at(-1);
      expect(emailCode).toBeTruthy();
      const verifyEmailRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/email-otp/verify`,
        {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ challengeId: emailChallengeId, otp: emailCode }),
        },
      );
      expect(verifyEmailRes.status).toBe(200);
      let appView = (await verifyEmailRes.json()) as {
        applicationId: string;
        version: number;
        documents: Array<{ documentId: string; type: string }>;
      };

      const panRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/pan-check`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({ expectedVersion: appView.version, name: "Ravi Fictional" }),
      });
      expect(panRes.status).toBe(200);
      appView = (await panRes.json()) as typeof appView;

      const personalRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/sections/personal`,
        {
          method: "PUT",
          headers: headers({ "idempotency-key": randomUUID() }),
          body: JSON.stringify({
            expectedVersion: appView.version,
            data: { name: "Ravi Fictional", dob: "1990-01-01", email, education: "Graduate" },
          }),
        },
      );
      expect(personalRes.status).toBe(200);
      appView = (await personalRes.json()) as typeof appView;

      const aadhaarStart = await fetch(`${baseUrl}/sdk/onboarding/v1/application/aadhaar-otp`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({
          expectedVersion: appView.version,
          aadhaar: "234567890124",
          consent: true,
        }),
      });
      expect(aadhaarStart.status).toBe(200);
      const aadhaarStarted = (await aadhaarStart.json()) as typeof appView & {
        aadhaarOtp: { sessionRef: string };
      };
      const aadhaarVerify = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/aadhaar-otp/verify`,
        {
          method: "POST",
          headers: headers({ "idempotency-key": randomUUID() }),
          body: JSON.stringify({
            expectedVersion: aadhaarStarted.version,
            sessionRef: aadhaarStarted.aadhaarOtp.sessionRef,
            otp: "123456",
          }),
        },
      );
      expect(aadhaarVerify.status).toBe(200);
      appView = (await aadhaarVerify.json()) as typeof appView;

      const addrRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/sections/address`, {
        method: "PUT",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({
          expectedVersion: appView.version,
          data: {
            line1: "12 MG Road",
            pincode: "560001",
            state: "Karnataka",
            district: "Fictional East",
            tehsil: "Cedar",
          },
        }),
      });
      expect(addrRes.status).toBe(200);
      appView = (await addrRes.json()) as typeof appView;

      const declRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/sections/declarations`,
        {
          method: "PUT",
          headers: headers({ "idempotency-key": randomUUID() }),
          body: JSON.stringify({
            expectedVersion: appView.version,
            data: { politicallyExposed: false, selfDeclared: true },
          }),
        },
      );
      expect(declRes.status).toBe(200);
      appView = (await declRes.json()) as typeof appView;

      const bizRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/sections/business`, {
        method: "PUT",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({
          expectedVersion: appView.version,
          data: { name: "Ravi Kirana", category: "Retail", areaType: "urban" },
        }),
      });
      expect(bizRes.status).toBe(200);
      appView = (await bizRes.json()) as typeof appView;

      for (const docType of ["pan_card", "shop_photo", "selfie_with_store"] as const) {
        const docRes = await fetch(
          `${baseUrl}/sdk/onboarding/v1/application/documents?type=${docType}&expectedVersion=${appView.version}`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${token}`,
              "content-type": "image/png",
              "idempotency-key": randomUUID(),
            },
            body: samplePng,
          },
        );
        expect(docRes.status).toBe(200);
        appView = (await docRes.json()) as typeof appView;
      }

      const bankProofRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/documents?type=bank_proof&expectedVersion=${appView.version}`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "image/png",
            "idempotency-key": randomUUID(),
          },
          body: samplePng,
        },
      );
      expect(bankProofRes.status).toBe(200);
      appView = (await bankProofRes.json()) as typeof appView;

      const bankRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/bank-checks`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({
          expectedVersion: appView.version,
          accountType: "savings",
          accountNumber: "123456789011",
          ifsc: "FICT0000001",
          holderName: "Ravi Fictional",
        }),
      });
      expect(bankRes.status).toBe(200);
      appView = (await bankRes.json()) as typeof appView;

      const consentRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/agreement-consent`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({
          expectedVersion: appView.version,
          termsVersion: "v1",
          consent: true,
        }),
      });
      expect(consentRes.status).toBe(200);
      appView = (await consentRes.json()) as typeof appView;

      const genRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/agreement`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({ expectedVersion: appView.version }),
      });
      expect(genRes.status).toBe(200);
      appView = (await genRes.json()) as typeof appView;

      const esignRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/esign`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({ expectedVersion: appView.version }),
      });
      expect(esignRes.status).toBe(200);
      const esignStarted = (await esignRes.json()) as typeof appView & {
        esign: { attemptId: string };
      };
      const completeHosted = await fetch(
        `${simBaseUrl}/_sim/onboarding/hosted/esign/${esignStarted.esign.attemptId}?outcome=success`,
        { method: "POST", redirect: "manual" },
      );
      expect(completeHosted.status).toBe(303);

      const pollEsign = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/esign/${esignStarted.esign.attemptId}`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      expect(pollEsign.status).toBe(200);

      const reloadRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(reloadRes.status).toBe(200);
      appView = (await reloadRes.json()) as typeof appView;

      const submitRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/submit`, {
        method: "POST",
        headers: headers({ "idempotency-key": randomUUID() }),
        body: JSON.stringify({
          expectedVersion: appView.version,
          consentTimestamp: new Date().toISOString(),
        }),
      });
      expect(submitRes.status).toBe(200);
      return (await submitRes.json()) as {
        applicationId: string;
        reviewId: string;
        status: string;
        documents: Array<{ documentId: string }>;
      };
    }

    beforeAll(async () => {
      [pg, simPg, cache] = await Promise.all([
        new PostgreSqlContainer("postgres:16-alpine").start(),
        new PostgreSqlContainer("postgres:16-alpine").start(),
        new GenericContainer("redis:7-alpine").withExposedPorts(6379).start(),
      ]);

      const pgUri = pg.getConnectionUri();
      owner = createDatabase({ ...config, DATABASE_URL: pgUri });
      await migrate(owner.db, { migrationsFolder: drizzleDir });

      const grantSql = await readFile(
        new URL("../../deploy/sql/runtime-grants.sql", import.meta.url),
        "utf8",
      );
      const bootstrapSql = postgres(pgUri, { max: 1 });
      await bootstrapSql.unsafe(`
      CREATE ROLE app LOGIN PASSWORD 'app';
      CREATE ROLE admin_app LOGIN PASSWORD 'admin_app';
      ${grantSql}
    `);
      await bootstrapSql.end();

      const appUrl = new URL(pgUri);
      appUrl.username = "app";
      appUrl.password = "app";
      appDb = createDatabase({ ...config, DATABASE_URL: appUrl.href });

      await migrateSimulator(simPg.getConnectionUri());
      const simConfig = simulatorConfigSchema.parse({
        SIM_DATABASE_URL: simPg.getConnectionUri(),
        LOG_LEVEL: "silent",
        DEPLOY_ENV: "test",
        SIM_RESOLVE_INTERVAL_MS: 3_600_000,
      });
      simStore = createSimulatorStore(simConfig);
      simApp = await buildSimulator(simConfig, { store: simStore });
      simBaseUrl = await simApp.listen({ port: 0, host: "127.0.0.1" });

      redis = createRedis({
        ...config,
        REDIS_URL: `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`,
      });
      await redis.connect();

      const roles = await owner.db.select().from(backofficeRoles);
      salesExecRoleId = roles.find((r) => r.name === "sales_executive")!.id;

      const levels = await owner.db.select().from(salesLevels);
      stateLevelId = levels[0]!.id;

      const [top] = await owner.db
        .insert(salesEmployees)
        .values({
          employeeCode: "10000001",
          fullName: "National Head",
          mobile: "9900000001",
          email: "top@example.test",
          levelId: stateLevelId,
          roleId: salesExecRoleId,
          dateOfJoining: "2026-01-01",
          workAddress: "HQ",
          workCity: "Mumbai",
          workPincode: "400001",
          status: "active",
        })
        .returning();
      topId = top!.id;

      const [empA] = await owner.db
        .insert(salesEmployees)
        .values({
          employeeCode: "10000002",
          fullName: "Emp A",
          mobile: "9900000002",
          email: "empa@example.test",
          levelId: stateLevelId,
          roleId: salesExecRoleId,
          managerId: topId,
          zone: "West",
          dateOfJoining: "2026-01-02",
          workAddress: "Office A",
          workCity: "Pune",
          workPincode: "411001",
          status: "active",
        })
        .returning();
      empAId = empA!.id;

      const [empB] = await owner.db
        .insert(salesEmployees)
        .values({
          employeeCode: "10000003",
          fullName: "Emp B",
          mobile: "9900000003",
          email: "empb@example.test",
          levelId: stateLevelId,
          roleId: salesExecRoleId,
          managerId: topId,
          zone: "West",
          dateOfJoining: "2026-01-03",
          workAddress: "Office B",
          workCity: "Pune",
          workPincode: "411001",
          status: "active",
        })
        .returning();
      empBId = empB!.id;

      const [inactiveEmp] = await owner.db
        .insert(salesEmployees)
        .values({
          employeeCode: "10000004",
          fullName: "Inactive Emp",
          mobile: "9900000004",
          email: "inactive@example.test",
          levelId: stateLevelId,
          roleId: salesExecRoleId,
          managerId: topId,
          zone: "West",
          dateOfJoining: "2026-01-04",
          workAddress: "Office C",
          workCity: "Pune",
          workPincode: "411001",
          status: "inactive",
          lastWorkingDate: "2026-06-01",
          deactivationReason: "Left",
        })
        .returning();
      inactiveEmpId = inactiveEmp!.id;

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

      const [photo] = await owner.db
        .insert(sdkFiles)
        .values({
          clientId: SALES_CLIENT_ID,
          subject: empAId,
          mime: "image/png",
          size: samplePng.length,
          sha256: sha256(samplePng.toString("base64")),
          storageRef: `inline:${randomUUID()}`,
          dataEnc: seal(keyring, samplePng.toString("base64")),
          status: "attached",
        })
        .returning();
      shopPhotoFileId = photo!.id;

      app = await buildApp(
        { ...config, CORE_BASE_URL: simBaseUrl },
        {
          database: appDb,
          redis,
          core: createHttpCoreClient({ ...config, CORE_BASE_URL: simBaseUrl }),
          smsSender: {
            available: () => true,
            async send(mobile, code) {
              const list = sentOtps.get(mobile) ?? [];
              list.push(code);
              sentOtps.set(mobile, list);
            },
          },
          emailSender: {
            available: () => true,
            async send(email, code) {
              const list = sentEmails.get(email.toLowerCase()) ?? [];
              list.push(code);
              sentEmails.set(email.toLowerCase(), list);
            },
          },
        },
      );
      baseUrl = await app.listen({ port: 0, host: "127.0.0.1" });
    });

    afterAll(async () => {
      await app?.close();
      await simApp?.close();
      await simStore?.close();
      await appDb?.close();
      await owner?.close();
      await redis?.quit();
      await cache?.stop();
      await simPg?.stop();
      await pg?.stop();
    });

    it("happy path: ticket -> onboarding -> submit -> approved decision links lead and hides sensitive data", async () => {
      const field = await signInField(empAId);
      const merchantMobile = "9811111101";
      const lead = await createLead(empAId, merchantMobile);

      const ticketRes = await issueTicket(field.token, lead.id);
      expect(ticketRes.status).toBe(200);
      const ticketBody = (await ticketRes.json()) as {
        ticket: string;
        expiresAt: string;
        rmnMasked: string;
        prefill: { customerName: string; shopName: string; pincode: string; email: string | null };
      };
      expect(ticketBody.ticket.length).toBeGreaterThan(30);
      expect(ticketBody.rmnMasked).toBe("XXXXXX1101");
      expect(ticketBody.prefill.customerName).toBe("Ravi Fictional");
      expect(ticketBody.prefill.shopName).toBe("Ravi Kirana");
      expect(ticketBody.prefill.pincode).toBe("560001");
      expect(JSON.stringify(ticketBody)).not.toContain(merchantMobile);

      // Start onboarding session with assistTicket
      const startRes = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: merchantMobile,
          pan: "ABCDE1234A",
          locale: "en",
          assistTicket: ticketBody.ticket,
        }),
      });
      expect(startRes.status).toBe(200);
      const startJson = (await startRes.json()) as { sessionId: string; challengeId: string };
      expect(JSON.stringify(startJson)).not.toContain(merchantMobile);
      expect(JSON.stringify(startJson)).not.toContain(ticketBody.ticket);

      // OTP went to merchant RMN
      const otp = sentOtps.get(merchantMobile)?.at(-1);
      expect(otp).toMatch(/^\d{6}$/);

      const verifyRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/sessions/${startJson.sessionId}/otp/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp }),
        },
      );
      expect(verifyRes.status).toBe(200);
      const verified = (await verifyRes.json()) as { state: string; accessToken: string };
      expect(verified.state).toBe("new");

      const createAppRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${verified.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ agentType: "agent" }),
      });
      expect(createAppRes.status).toBe(200);
      const created = (await createAppRes.json()) as {
        accessToken: string;
        application: { applicationId: string; version: number };
      };
      const appToken = created.accessToken;
      const applicationId = created.application.applicationId;

      // Lead is now onboarding_in_progress with applicationId
      const [afterCreate] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead.id));
      expect(afterCreate?.status).toBe("onboarding_in_progress");
      expect(afterCreate?.applicationId).toBe(applicationId);

      // Core has opaque assistedByRef, NOT employeeId or leadId
      const coreClient = createHttpCoreClient({ ...config, CORE_BASE_URL: simBaseUrl });
      const coreApp = await coreClient.getOnboardingApplication(applicationId, {
        requestId: randomUUID(),
      });
      expect(coreApp.assistedByRef).toBeTruthy();
      expect(coreApp.assistedByRef).not.toBe(empAId);
      expect(coreApp.assistedByRef).not.toBe(lead.id);

      const submitted = await completeOnboardingAndSubmit(appToken, "ravi@example.test");
      expect(submitted.reviewId).toBeTruthy();

      // Lead is now kyc_submitted with kycSubmittedAt
      const [afterSubmit] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead.id));
      expect(afterSubmit?.status).toBe("kyc_submitted");
      expect(afterSubmit?.kycSubmittedAt).toBeInstanceOf(Date);

      // Core KYC review has assistedByRef
      const review = await coreClient.getKycReview(submitted.reviewId, { requestId: randomUUID() });
      expect(review.assistedByRef).toBe(coreApp.assistedByRef);

      // Access after submit: GET /application blocked, GET /application/status allowed
      const readAfterSubmit = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        headers: { authorization: `Bearer ${appToken}` },
      });
      expect(readAfterSubmit.status).toBe(403);
      const statusAfterSubmit = await fetch(`${baseUrl}/sdk/onboarding/v1/application/status`, {
        headers: { authorization: `Bearer ${appToken}` },
      });
      expect(statusAfterSubmit.status).toBe(200);

      // Approve in Core & run provisioning feed
      await coreClient.decideKycReview(
        submitted.reviewId,
        {
          clientRef: randomUUID(),
          actorRef: "kyc-officer-1",
          expectedVersion: review.version,
          outcome: "approved",
          remark: "All verified",
          documents: review.documents.map((d) => ({
            documentId: d.documentId,
            outcome: "approved",
          })),
        },
        { requestId: randomUUID() },
      );

      const provisioning = createOnboardingProvisioning({
        database: appDb,
        core: coreClient,
        config,
        keyring,
        sms: { available: () => true, async send() {} },
      });
      await provisioning.readFeed(randomUUID());
      // Repeated worker run is safe
      await provisioning.readFeed(randomUUID());

      const [afterApprove] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead.id));
      expect(afterApprove?.status).toBe("approved");
      expect(afterApprove?.agentId).toBe(review.agentId);

      // Audit log & lead events never contain ticket, ticketHash, mobile, or OTP
      const audits = await owner.db.select().from(auditLog);
      const auditDump = JSON.stringify(audits);
      expect(auditDump).not.toContain(ticketBody.ticket);
      expect(auditDump).not.toContain(sha256(ticketBody.ticket));
      expect(auditDump).not.toContain(merchantMobile);
      expect(auditDump).not.toContain(otp!);
    });

    it("enforces ticket issuance rules and rejects forged, expired, reused, foreign, and parallel tickets identically", async () => {
      const fieldA = await signInField(empAId);
      const fieldB = await signInField(empBId);

      const leadA = await createLead(empAId, "9811111102");
      const rejectedLead = await createLead(empAId, "9811111103", { status: "rejected" });
      const empRmnLead = await createLead(empAId, "9900000002"); // Emp A's mobile
      const agentMobile = "9811111104";
      await owner.db
        .insert(agents)
        .values({ mobile: agentMobile, name: "Existing Agent", role: "agent", status: "active" });
      const agentLead = await createLead(empAId, agentMobile);

      // Non-field surface -> not mounted on /sales (CSRF or 404)
      const salesSurfaceRes = await fetch(`${baseUrl}/sales/onboarding/v1/assist-tickets`, {
        method: "GET",
        headers: {
          "x-geo": geoHeader(),
        },
      });
      expect(salesSurfaceRes.status).toBe(404);

      // Missing X-Geo -> 428
      const noGeoRes = await fetch(`${baseUrl}/field/onboarding/v1/assist-tickets`, {
        method: "POST",
        headers: { authorization: `Bearer ${fieldA.token}`, "content-type": "application/json" },
        body: JSON.stringify({ leadId: leadA.id }),
      });
      expect(noGeoRes.status).toBe(428);

      // Non-owner -> 403/404
      const nonOwnerRes = await issueTicket(fieldB.token, leadA.id);
      expect([403, 404]).toContain(nonOwnerRes.status);

      // Rejected lead without a Core review -> 409 SALES_ASSIST_STATUS_UNAVAILABLE
      const rejRes = await issueTicket(fieldA.token, rejectedLead.id);
      expect(rejRes.status).toBe(409);
      expect(((await rejRes.json()) as { code: string }).code).toBe(
        "SALES_ASSIST_STATUS_UNAVAILABLE",
      );

      // Employee RMN -> 409 SALES_ASSIST_EMPLOYEE_RMN_FORBIDDEN
      const empRmnRes = await issueTicket(fieldA.token, empRmnLead.id);
      expect(empRmnRes.status).toBe(409);
      expect(((await empRmnRes.json()) as { code: string }).code).toBe(
        "SALES_ASSIST_EMPLOYEE_RMN_FORBIDDEN",
      );

      // Existing agent RMN -> 409 SALES_ASSIST_AGENT_ALREADY_EXISTS
      const agentRes = await issueTicket(fieldA.token, agentLead.id);
      expect(agentRes.status).toBe(409);
      expect(((await agentRes.json()) as { code: string }).code).toBe(
        "SALES_ASSIST_AGENT_ALREADY_EXISTS",
      );

      // Issue ticket 1, then ticket 2 supersedes ticket 1 (no row deleted)
      const t1Res = await issueTicket(fieldA.token, leadA.id);
      expect(t1Res.status).toBe(200);
      const { ticket: t1 } = (await t1Res.json()) as { ticket: string };
      const t2Res = await issueTicket(fieldA.token, leadA.id);
      expect(t2Res.status).toBe(200);
      const { ticket: t2 } = (await t2Res.json()) as { ticket: string };

      const ticketRows = await owner.db
        .select()
        .from(salesAssistTickets)
        .where(eq(salesAssistTickets.leadId, leadA.id));
      expect(ticketRows).toHaveLength(2);
      expect(ticketRows.find((r) => r.ticketHash === sha256(t1))?.status).toBe("superseded");

      const startWithTicket = (mobile: string, ticket: string) =>
        fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mobile, pan: "ABCDE1235F", locale: "en", assistTicket: ticket }),
        });

      // Forged, superseded -> identical 403 ASSIST_TICKET_INVALID
      const forgedRes = await startWithTicket(leadA.rmn, "forged-ticket-value");
      expect(forgedRes.status).toBe(403);
      const forgedBody = (await forgedRes.json()) as { code: string; detail: string };
      expect(forgedBody.code).toBe("ASSIST_TICKET_INVALID");

      const supersededRes = await startWithTicket(leadA.rmn, t1);
      expect(supersededRes.status).toBe(403);
      expect((await supersededRes.json()) as { code: string; detail: string }).toMatchObject({
        code: forgedBody.code,
        detail: forgedBody.detail,
      });

      // RMN mismatch -> 422 ASSIST_TICKET_RMN_MISMATCH (and t2 remains valid)
      const mismatchRes = await startWithTicket("9811111199", t2);
      expect(mismatchRes.status).toBe(422);
      expect(((await mismatchRes.json()) as { code: string }).code).toBe(
        "ASSIST_TICKET_RMN_MISMATCH",
      );

      // Parallel use of t2 -> exactly one wins, one gets 403 ASSIST_TICKET_INVALID
      const [p1, p2] = await Promise.all([
        startWithTicket(leadA.rmn, t2),
        startWithTicket(leadA.rmn, t2),
      ]);
      const statuses = [p1.status, p2.status].sort();
      expect(statuses).toEqual([200, 403]);

      // Reuse -> 403 ASSIST_TICKET_INVALID
      const reuseRes = await startWithTicket(leadA.rmn, t2);
      expect(reuseRes.status).toBe(403);
      expect(((await reuseRes.json()) as { code: string }).code).toBe("ASSIST_TICKET_INVALID");

      // Expired ticket -> 403 ASSIST_TICKET_INVALID
      const t3Res = await issueTicket(fieldA.token, leadA.id);
      const { ticket: t3 } = (await t3Res.json()) as { ticket: string };
      await owner.db
        .update(salesAssistTickets)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(salesAssistTickets.ticketHash, sha256(t3)));
      const expRes = await startWithTicket(leadA.rmn, t3);
      expect(expRes.status).toBe(403);
      expect(((await expRes.json()) as { code: string }).code).toBe("ASSIST_TICKET_INVALID");
    });

    it("ends assisted applicant session on sign-out, other device, deactivation, or lead remap", async () => {
      const fieldA = await signInField(empAId);
      const lead = await createLead(empAId, "9811111105");
      const { ticket } = (await (await issueTicket(fieldA.token, lead.id)).json()) as {
        ticket: string;
      };

      const startRes = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead.rmn,
          pan: "ABCDE1236F",
          locale: "en",
          assistTicket: ticket,
        }),
      });
      const { sessionId } = (await startRes.json()) as { sessionId: string };
      const otp = sentOtps.get(lead.rmn)!.at(-1)!;
      const verifyRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp }),
        },
      );
      const { accessToken: entryToken } = (await verifyRes.json()) as { accessToken: string };
      const createRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        method: "POST",
        headers: { authorization: `Bearer ${entryToken}`, "content-type": "application/json" },
        body: JSON.stringify({ agentType: "agent" }),
      });
      const { accessToken: appToken } = (await createRes.json()) as { accessToken: string };

      // Works initially
      const okRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        headers: { authorization: `Bearer ${appToken}` },
      });
      expect(okRes.status).toBe(200);

      // Remap lead to empB -> applicant session immediately ends with 401 APPLICANT_REQUIRED
      await owner.db
        .update(salesLeads)
        .set({ ownerEmployeeId: empBId })
        .where(eq(salesLeads.id, lead.id));

      const afterRemap = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        headers: { authorization: `Bearer ${appToken}` },
      });
      expect(afterRemap.status).toBe(401);
      expect(((await afterRemap.json()) as { code: string }).code).toBe("APPLICANT_REQUIRED");

      // Sign in on other device (replaces session) -> ticket issued on old session fails
      const fieldB1 = await signInField(empBId);
      const { ticket: bTicket } = (await (await issueTicket(fieldB1.token, lead.id)).json()) as {
        ticket: string;
      };
      await signInField(empBId); // replaces fieldB1 session
      const otherDevRes = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead.rmn,
          pan: "ABCDE1236F",
          locale: "en",
          assistTicket: bTicket,
        }),
      });
      expect(otherDevRes.status).toBe(403);
      expect(((await otherDevRes.json()) as { code: string }).code).toBe("ASSIST_TICKET_INVALID");

      // Employee sign-out invalidates ticket
      const fieldB2 = await signInField(empBId);
      const { ticket: bTicket2 } = (await (await issueTicket(fieldB2.token, lead.id)).json()) as {
        ticket: string;
      };
      await owner.db
        .update(salesSessions)
        .set({ status: "ended", endedReason: "logout", endedAt: new Date() })
        .where(eq(salesSessions.id, fieldB2.sessionId));
      const afterLogout = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead.rmn,
          pan: "ABCDE1236F",
          locale: "en",
          assistTicket: bTicket2,
        }),
      });
      expect(afterLogout.status).toBe(403);

      // Employee deactivation invalidates ticket
      const fieldB3 = await signInField(empBId);
      const { ticket: bTicket3 } = (await (await issueTicket(fieldB3.token, lead.id)).json()) as {
        ticket: string;
      };
      await owner.db
        .update(salesEmployees)
        .set({
          status: "inactive",
          lastWorkingDate: "2026-06-01",
          deactivationReason: "Left",
        })
        .where(eq(salesEmployees.id, empBId));
      const afterDeactivate = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead.rmn,
          pan: "ABCDE1236F",
          locale: "en",
          assistTicket: bTicket3,
        }),
      });
      expect(afterDeactivate.status).toBe(403);
      // Restore empB active for subsequent tests
      await owner.db
        .update(salesEmployees)
        .set({ status: "active", lastWorkingDate: null, deactivationReason: null })
        .where(eq(salesEmployees.id, empBId));
      void inactiveEmpId;
    });

    it("handles rejected decision, decision without lead, conflict protection, and unassisted open-lead RMN", async () => {
      const fieldA = await signInField(empAId);
      const lead = await createLead(empAId, "9811111106");
      const { ticket } = (await (await issueTicket(fieldA.token, lead.id)).json()) as {
        ticket: string;
      };

      const startRes = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead.rmn,
          pan: "ABCDE1237A",
          locale: "en",
          assistTicket: ticket,
        }),
      });
      const { sessionId } = (await startRes.json()) as { sessionId: string };
      const otp = sentOtps.get(lead.rmn)!.at(-1)!;
      const { accessToken: entryToken } = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp }),
        })
      ).json()) as { accessToken: string };
      const { accessToken: appToken } = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
          method: "POST",
          headers: { authorization: `Bearer ${entryToken}`, "content-type": "application/json" },
          body: JSON.stringify({ agentType: "agent" }),
        })
      ).json()) as { accessToken: string };

      const submitted = await completeOnboardingAndSubmit(appToken, "ravi2@example.test");
      const coreClient = createHttpCoreClient({ ...config, CORE_BASE_URL: simBaseUrl });
      const review = await coreClient.getKycReview(submitted.reviewId, { requestId: randomUUID() });

      await coreClient.decideKycReview(
        submitted.reviewId,
        {
          clientRef: randomUUID(),
          actorRef: "kyc-officer-1",
          expectedVersion: review.version,
          outcome: "rejected",
          reasonCode: "OTHER",
          remark: "Shop photo blurry",
          documents: review.documents.map((d, idx) =>
            idx === 0
              ? {
                  documentId: d.documentId,
                  outcome: "rejected",
                  reasonCode: "OTHER",
                  remark: "Shop photo blurry",
                }
              : { documentId: d.documentId, outcome: "approved" },
          ),
        },
        { requestId: randomUUID() },
      );

      const provisioning = createOnboardingProvisioning({
        database: appDb,
        core: coreClient,
        config,
        keyring,
        sms: { available: () => true, async send() {} },
      });
      await provisioning.readFeed(randomUUID());
      await provisioning.readFeed(randomUUID());

      const [afterReject] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead.id));
      expect(afterReject?.status).toBe("rejected");

      // Conflicting application_id is refused, never overwritten
      await expect(
        linkLeadOnApplicationCreated(appDb.db, {
          leadId: lead.id,
          applicationId: randomUUID(),
          requestId: randomUUID(),
        }),
      ).rejects.toThrow();

      // Unassisted onboarding with an RMN that has an open lead leaves the lead alone
      const openLead = await createLead(empAId, "9811111107");
      const soloStart = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mobile: openLead.rmn, pan: "ABCDE1238A", locale: "en" }),
      });
      expect(soloStart.status).toBe(200);
      const { sessionId: soloSess } = (await soloStart.json()) as { sessionId: string };
      const soloOtp = sentOtps.get(openLead.rmn)!.at(-1)!;
      const { accessToken: soloEntry } = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${soloSess}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: soloOtp }),
        })
      ).json()) as { accessToken: string };
      const soloAppRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        method: "POST",
        headers: { authorization: `Bearer ${soloEntry}`, "content-type": "application/json" },
        body: JSON.stringify({ agentType: "agent" }),
      });
      expect(soloAppRes.status).toBe(200);
      const [untouchedLead] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, openLead.id));
      expect(untouchedLead?.status).toBe("new");
      expect(untouchedLead?.applicationId).toBeNull();

      // A ticket for one merchant cannot open another merchant's application by PAN.
      const { accessToken: soloToken } = (await soloAppRes.json()) as { accessToken: string };
      const resumeAssisted = async (identifier: string, mobile: string) => {
        const { ticket: next } = (await (await issueTicket(fieldA.token, openLead.id)).json()) as {
          ticket: string;
        };
        const res = await fetch(`${baseUrl}/sdk/onboarding/v1/resume-sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ identifier, assistTicket: next }),
        });
        expect(res.status).toBe(200);
        const { sessionId: id } = (await res.json()) as { sessionId: string };
        return fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${id}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(mobile)!.at(-1)! }),
        });
      };
      expect((await resumeAssisted("ABCDE1237A", lead.rmn)).status).toBe(403);
      const readOpenLead = async () =>
        (await appDb.db.select().from(salesLeads).where(eq(salesLeads.id, openLead.id)))[0]!;
      expect((await readOpenLead()).applicationId).toBeNull();

      // Helping with a draft the merchant started alone links the lead, and the merchant
      // may then finish without the employee.
      expect((await resumeAssisted(openLead.rmn, openLead.rmn)).status).toBe(200);
      const linked = await readOpenLead();
      expect(linked.status).toBe("onboarding_in_progress");
      expect(linked.applicationId).not.toBeNull();
      await completeOnboardingAndSubmit(soloToken, "solo@example.test");
      expect((await readOpenLead()).status).toBe("kyc_submitted");

      // One application never belongs to two leads.
      const secondLead = await createLead(empAId, "9811111108");
      await expect(
        linkLeadOnApplicationCreated(appDb.db, {
          leadId: secondLead.id,
          applicationId: linked.applicationId!,
        }),
      ).rejects.toMatchObject({ code: "SALES_LEAD_APPLICATION_CONFLICT" });
    });

    it("SALES-17: rejects, locks every non-rejected write route, corrects across same/remapped/solo rounds, heals crashes, and provisions agent on approval", async () => {
      const clearRateLimits = async () => {
        const prefix = redis.options.keyPrefix ?? "";
        const allKeys = await redis.keys(`${prefix}*`);
        const keys = allKeys
          .map((k) => (prefix && k.startsWith(prefix) ? k.slice(prefix.length) : k))
          .filter((k) => k.startsWith("rl:") || k.startsWith("otp:") || k.startsWith("rate-limit"));
        if (keys.length) await redis.del(...keys);
      };
      await clearRateLimits();
      const coreClient = createHttpCoreClient({ ...config, CORE_BASE_URL: simBaseUrl });
      const provisionedEmails: string[] = [];
      const provisionedSms: string[] = [];
      const provisioning = createOnboardingProvisioning({
        database: appDb,
        core: coreClient,
        config,
        keyring,
        sms: {
          available: () => true,
          async send(mobile) {
            provisionedSms.push(mobile);
          },
        },
        email: {
          available: () => true,
          async sendMessage(msg) {
            provisionedEmails.push(msg.to);
          },
        },
      });
      await owner.db
        .insert(defaultServices)
        .values([{ agentType: "agent", serviceCode: "bbps", enabled: true }])
        .onConflictDoNothing();

      const fieldA = await signInField(empAId);
      const fieldB = await signInField(empBId);

      // Helper: onboard a lead from new -> submitted
      const onboardNewLead = async (
        token: string,
        employeeId: string,
        mobile: string,
        pan: string,
        emailAddr: string,
      ) => {
        const lead = await createLead(employeeId, mobile);
        const ticketRes = await issueTicket(token, lead.id);
        expect(ticketRes.status).toBe(200);
        const ticketBody = (await ticketRes.json()) as { ticket: string; mode: string };
        expect(ticketBody.mode).toBe("onboarding");

        const startRes = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mobile, pan, locale: "en", assistTicket: ticketBody.ticket }),
        });
        expect(startRes.status).toBe(200);
        const { sessionId } = (await startRes.json()) as { sessionId: string };
        const verifyRes = await fetch(
          `${baseUrl}/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ otp: sentOtps.get(mobile)!.at(-1)! }),
          },
        );
        expect(verifyRes.status).toBe(200);
        const { accessToken: entryToken } = (await verifyRes.json()) as { accessToken: string };
        const createRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
          method: "POST",
          headers: { authorization: `Bearer ${entryToken}`, "content-type": "application/json" },
          body: JSON.stringify({ agentType: "agent" }),
        });
        expect(createRes.status).toBe(200);
        const { accessToken: appToken, application } = (await createRes.json()) as {
          accessToken: string;
          application: { applicationId: string };
        };
        const submitted = await completeOnboardingAndSubmit(appToken, emailAddr);
        return { lead, app1Id: application.applicationId, review1Id: submitted.reviewId };
      };

      const rejectReview = async (reviewId: string, docType: string, remark: string) => {
        const review = await coreClient.getKycReview(reviewId, { requestId: randomUUID() });
        const targetDoc = review.documents.find((d) => d.type === docType)!;
        await coreClient.decideKycReview(
          reviewId,
          {
            clientRef: randomUUID(),
            actorRef: "kyc-officer-1",
            expectedVersion: review.version,
            outcome: "rejected",
            reasonCode: "OTHER",
            remark,
            documents: review.documents.map((d) =>
              d.documentId === targetDoc.documentId
                ? { documentId: d.documentId, outcome: "rejected", reasonCode: "OTHER", remark }
                : { documentId: d.documentId, outcome: "approved" },
            ),
          },
          { requestId: randomUUID() },
        );
        await provisioning.readFeed(randomUUID());
      };

      const approveReview = async (reviewId: string) => {
        const review = await coreClient.getKycReview(reviewId, { requestId: randomUUID() });
        await coreClient.decideKycReview(
          reviewId,
          {
            clientRef: randomUUID(),
            actorRef: "kyc-officer-1",
            expectedVersion: review.version,
            outcome: "approved",
            remark: "All verified",
            documents: review.documents.map((d) => ({
              documentId: d.documentId,
              outcome: "approved",
            })),
          },
          { requestId: randomUUID() },
        );
        await provisioning.readFeed(randomUUID());
      };

      // 1. Reject -> correct by the same employee -> locked items on EVERY write route -> approve
      const {
        lead: lead1,
        app1Id,
        review1Id,
      } = await onboardNewLead(
        fieldA.token,
        empAId,
        "9811111111",
        "ABCDE1241A",
        "corr1@example.test",
      );
      await rejectReview(review1Id, "shop_photo", "Shop photo unclear");

      const corrTicketRes = await issueTicket(fieldA.token, lead1.id);
      expect(corrTicketRes.status).toBe(200);
      const corrTicketBody = (await corrTicketRes.json()) as {
        ticket: string;
        mode: string;
        corrections?: Array<{ kind: string; key: string; remark?: string }>;
      };
      expect(corrTicketBody.mode).toBe("correction");
      expect(corrTicketBody.corrections).toEqual([
        expect.objectContaining({
          kind: "document",
          key: "shop_photo",
          remark: "Shop photo unclear",
        }),
      ]);

      // Foreign employee cannot get a ticket for lead1
      expect([403, 404]).toContain((await issueTicket(fieldB.token, lead1.id)).status);

      // Start correction via /sessions + /otp/verify
      await clearRateLimits();
      const startCorr = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead1.rmn,
          pan: "ABCDE1241A",
          locale: "en",
          assistTicket: corrTicketBody.ticket,
        }),
      });
      expect(startCorr.status).toBe(200);
      const { sessionId: corrSessId } = (await startCorr.json()) as { sessionId: string };
      const verifyCorr = await fetch(
        `${baseUrl}/sdk/onboarding/v1/sessions/${corrSessId}/otp/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(lead1.rmn)!.at(-1)! }),
        },
      );
      expect(verifyCorr.status).toBe(200);
      const corrVerified = (await verifyCorr.json()) as {
        state: string;
        accessToken: string;
        application: { applicationId: string; version: number; sourceReviewId: string | null };
      };
      expect(corrVerified.state).toBe("rejected");
      expect(corrVerified.application.sourceReviewId).toBe(review1Id);
      const app2Id = corrVerified.application.applicationId;
      expect(app2Id).not.toBe(app1Id);

      // Lead moved rejected -> onboarding_in_progress, application_id = app2Id, event records old & new
      const [lead1AfterStart] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead1.id));
      expect(lead1AfterStart?.status).toBe("onboarding_in_progress");
      expect(lead1AfterStart?.applicationId).toBe(app2Id);
      const lead1Events = await appDb.db
        .select()
        .from(salesLeadEvents)
        .where(eq(salesLeadEvents.leadId, lead1.id));
      expect(
        lead1Events.some(
          (e) =>
            e.fromStatus === "rejected" &&
            e.toStatus === "onboarding_in_progress" &&
            (e.changes as Record<string, unknown>)?.previousApplicationId === app1Id &&
            (e.changes as Record<string, unknown>)?.applicationId === app2Id,
        ),
      ).toBe(true);

      // Call EVERY write route with a locked item and assert refusal + no change in Core
      const v0 = corrVerified.application.version;
      const appAuth = {
        authorization: `Bearer ${corrVerified.accessToken}`,
        "content-type": "application/json",
      };
      const lockedWrites: Array<() => Promise<Response>> = [
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/sections/personal`, {
            method: "PUT",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({
              expectedVersion: v0,
              data: { name: "Changed", dob: "1990-01-01", email: "corr1@example.test" },
            }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/sections/address`, {
            method: "PUT",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({
              expectedVersion: v0,
              data: {
                line1: "Changed",
                pincode: "560001",
                state: "Karnataka",
                district: "Fictional East",
                tehsil: "Cedar",
              },
            }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/sections/declarations`, {
            method: "PUT",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({
              expectedVersion: v0,
              data: { politicallyExposed: false, selfDeclared: true },
            }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/sections/business`, {
            method: "PUT",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({
              expectedVersion: v0,
              data: { name: "Changed Shop", category: "grocery" },
            }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/email-otp`, {
            method: "POST",
            headers: appAuth,
            body: JSON.stringify({ email: "other@example.test" }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/email-otp/verify`, {
            method: "POST",
            headers: appAuth,
            body: JSON.stringify({ challengeId: randomUUID(), otp: "123456" }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/pan-check`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, name: "Ravi" }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/pan-declaration`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, name: "Ravi", consent: true }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/aadhaar-otp`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, aadhaar: "234567890124", consent: true }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/aadhaar-otp/resend`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, sessionRef: randomUUID() }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/aadhaar-otp/verify`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, sessionRef: randomUUID(), otp: "123456" }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/wallet`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, consent: true }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/gstin-check`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0 }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/bank-checks`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({
              expectedVersion: v0,
              accountType: "savings",
              accountNumber: "123456789011",
              ifsc: "FICT0000001",
              holderName: "Ravi Fictional",
            }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/bank-mismatch-consent`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, attemptId: randomUUID(), consent: true }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/bank-ocr`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: v0, documentId: "doc_12345678" }),
          }),
        () =>
          fetch(
            `${baseUrl}/sdk/onboarding/v1/application/documents?type=pan_card&expectedVersion=${v0}`,
            {
              method: "POST",
              headers: {
                authorization: `Bearer ${corrVerified.accessToken}`,
                "content-type": "image/png",
                "idempotency-key": randomUUID(),
              },
              body: samplePng,
            },
          ),
      ];

      for (const [idx, callWrite] of lockedWrites.entries()) {
        const res = await callWrite();
        expect(res.status, `lockedWrite[${idx}]`).toBe(409);
      }
      const coreAfterLocked = await coreClient.getOnboardingApplication(app2Id, {
        requestId: randomUUID(),
      });
      expect(coreAfterLocked.version).toBe(v0);

      // Simulator direct write routes also refuse locked items (409) without changing version
      const simLockedCalls: Array<() => Promise<unknown>> = [
        () =>
          coreClient.updateOnboardingSection(
            app2Id,
            {
              clientRef: randomUUID(),
              expectedVersion: v0,
              section: "personal",
              data: { name: "Changed", dob: "1990-01-01", email: "corr1@example.test" },
            },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.registerOnboardingDocument(
            app2Id,
            {
              clientRef: randomUUID(),
              expectedVersion: v0,
              type: "pan_card",
              contentType: "image/png",
              sizeBytes: samplePng.length,
              contentBase64: samplePng.toString("base64"),
              sha256: sha256(samplePng.toString("binary")),
            },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.checkOnboardingPan(
            app2Id,
            { clientRef: randomUUID(), expectedVersion: v0, name: "Ravi" },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.declareOnboardingPanName(
            app2Id,
            { clientRef: randomUUID(), expectedVersion: v0, name: "Ravi", consent: true },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.startOnboardingAadhaarOtp(
            app2Id,
            {
              clientRef: randomUUID(),
              expectedVersion: v0,
              aadhaar: "234567890124",
              consent: true,
            },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.startOnboardingBankCheck(
            app2Id,
            {
              clientRef: randomUUID(),
              expectedVersion: v0,
              accountType: "savings",
              accountNumber: "123456789011",
              ifsc: "FICT0000001",
              holderName: "Ravi Fictional",
            },
            { requestId: randomUUID() },
          ),
      ];
      for (const simCall of simLockedCalls) {
        await expect(simCall()).rejects.toMatchObject({ status: 409 });
      }
      expect(
        (await coreClient.getOnboardingApplication(app2Id, { requestId: randomUUID() })).version,
      ).toBe(v0);

      // Unfinished correction: employee closes app after correction draft exists, then gets a new ticket and continues
      await clearRateLimits();
      const resumeCorrTicketRes = await issueTicket(fieldA.token, lead1.id);
      expect(resumeCorrTicketRes.status).toBe(200);
      const resumeCorrTicket = (await resumeCorrTicketRes.json()) as {
        ticket: string;
        mode: string;
        corrections?: Array<{ kind: string; key: string }>;
      };
      expect(resumeCorrTicket.mode).toBe("correction");
      expect(resumeCorrTicket.corrections).toEqual([
        expect.objectContaining({ kind: "document", key: "shop_photo" }),
      ]);
      const resumeCorrStart = await fetch(`${baseUrl}/sdk/onboarding/v1/resume-sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: lead1.rmn, assistTicket: resumeCorrTicket.ticket }),
      });
      expect(resumeCorrStart.status).toBe(200);
      const { sessionId: resumeCorrSessId } = (await resumeCorrStart.json()) as {
        sessionId: string;
      };
      const resumeCorrVerify = await fetch(
        `${baseUrl}/sdk/onboarding/v1/sessions/${resumeCorrSessId}/otp/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(lead1.rmn)!.at(-1)! }),
        },
      );
      expect(resumeCorrVerify.status).toBe(200);
      const resumeCorrVerified = (await resumeCorrVerify.json()) as {
        accessToken: string;
        application: { applicationId: string; version: number };
      };
      expect(resumeCorrVerified.application.applicationId).toBe(app2Id);

      // Upload ONLY the rejected document (shop_photo)
      const uploadRes = await fetch(
        `${baseUrl}/sdk/onboarding/v1/application/documents?type=shop_photo&expectedVersion=${v0}`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${corrVerified.accessToken}`,
            "content-type": "image/png",
            "idempotency-key": randomUUID(),
          },
          body: samplePng,
        },
      );
      expect(uploadRes.status).toBe(200);
      const uploadedApp = (await uploadRes.json()) as { version: number };

      // Agreement & eSign are inherited and locked (409) even after readyForReview is true
      for (const [idx, callAgreement] of [
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/agreement-consent`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({
              expectedVersion: uploadedApp.version,
              termsVersion: "v1",
              consent: true,
            }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/agreement`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: uploadedApp.version }),
          }),
        () =>
          fetch(`${baseUrl}/sdk/onboarding/v1/application/esign`, {
            method: "POST",
            headers: { ...appAuth, "idempotency-key": randomUUID() },
            body: JSON.stringify({ expectedVersion: uploadedApp.version }),
          }),
      ].entries()) {
        const res = await callAgreement();
        expect(res.status, `agreementLocked[${idx}]`).toBe(409);
      }
      const coreAfterAgreementLocked = await coreClient.getOnboardingApplication(app2Id, {
        requestId: randomUUID(),
      });
      expect(coreAfterAgreementLocked.version).toBe(uploadedApp.version);

      for (const simCall of [
        () =>
          coreClient.consentOnboardingAgreement(
            app2Id,
            {
              clientRef: randomUUID(),
              expectedVersion: uploadedApp.version,
              termsVersion: "v1",
              consent: true,
            },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.generateOnboardingAgreement(
            app2Id,
            { clientRef: randomUUID(), expectedVersion: uploadedApp.version },
            { requestId: randomUUID() },
          ),
        () =>
          coreClient.startOnboardingEsign(
            app2Id,
            { clientRef: randomUUID(), expectedVersion: uploadedApp.version },
            { requestId: randomUUID() },
          ),
      ]) {
        await expect(simCall()).rejects.toMatchObject({ status: 409 });
      }
      expect(
        (await coreClient.getOnboardingApplication(app2Id, { requestId: randomUUID() })).version,
      ).toBe(uploadedApp.version);

      const submitRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/submit`, {
        method: "POST",
        headers: { ...appAuth, "idempotency-key": randomUUID() },
        body: JSON.stringify({
          expectedVersion: uploadedApp.version,
          consentTimestamp: new Date().toISOString(),
        }),
      });
      expect(submitRes.status).toBe(200);
      const submittedApp2 = (await submitRes.json()) as { reviewId: string };

      // Post-submit assisted session can only read plain status
      const statusRes = await fetch(`${baseUrl}/sdk/onboarding/v1/application/status`, {
        headers: { authorization: `Bearer ${corrVerified.accessToken}` },
      });
      expect(statusRes.status).toBe(200);
      const fullAfterSubmit = await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
        headers: { authorization: `Bearer ${corrVerified.accessToken}` },
      });
      expect(fullAfterSubmit.status).toBe(403);

      // Late/repeated events of older app1Id must NOT move lead1 back or forward
      await expect(linkLeadOnSubmitted(appDb.db, { applicationId: app1Id })).rejects.toMatchObject({
        code: "SALES_LEAD_APPLICATION_CONFLICT",
      });
      await expect(
        linkLeadOnDecision(appDb.db, {
          applicationId: app1Id,
          outcome: "rejected",
          agentId: randomUUID(),
        }),
      ).rejects.toMatchObject({ code: "SALES_LEAD_APPLICATION_CONFLICT" });

      // Approve corrected application -> creates agent (services, credentials, SMS, email) & approves lead
      await approveReview(submittedApp2.reviewId);
      const [approvedLead1] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead1.id));
      expect(approvedLead1?.status).toBe("approved");
      expect(approvedLead1?.agentId).toBeTruthy();
      const agentId1 = approvedLead1!.agentId!;
      expect(await appDb.db.select().from(agents).where(eq(agents.id, agentId1))).toHaveLength(1);
      expect(
        await appDb.db
          .select()
          .from(agentCredentials)
          .where(eq(agentCredentials.agentId, agentId1)),
      ).toHaveLength(1);
      expect(
        await appDb.db.select().from(entitlements).where(eq(entitlements.agentId, agentId1)),
      ).not.toHaveLength(0);
      expect(provisionedSms).toContain(lead1.rmn);
      expect(provisionedEmails).toContain("corr1@example.test");
      await clearRateLimits();

      // Active agent cannot be opened via assisted session
      const activeAgentTicketLead = await createLead(empAId, "9811111112");
      await owner.db.insert(agents).values({
        mobile: activeAgentTicketLead.rmn,
        name: "Active Agent",
        role: "agent",
        status: "active",
      });
      expect((await issueTicket(fieldA.token, activeAgentTicketLead.id)).status).toBe(409);

      // 2. Reject -> remap -> old-owner ticket refused -> new owner corrects -> reject again -> correct -> approve
      const { lead: lead2, review1Id: lead2Rev1 } = await onboardNewLead(
        fieldA.token,
        empAId,
        "9811111113",
        "ABCDE1243A",
        "corr2@example.test",
      );
      await rejectReview(lead2Rev1, "shop_photo", "Unclear round 1");

      // Remap lead2 to empBId
      await owner.db
        .update(salesLeads)
        .set({ ownerEmployeeId: empBId })
        .where(eq(salesLeads.id, lead2.id));

      // Old owner (empA) cannot get a ticket
      expect([403, 404]).toContain((await issueTicket(fieldA.token, lead2.id)).status);

      // New owner (empB) gets correction ticket and starts via /resume-sessions
      await clearRateLimits();
      const bTicketRes = await issueTicket(fieldB.token, lead2.id);
      expect(bTicketRes.status).toBe(200);
      const bTicket = (await bTicketRes.json()) as { ticket: string; mode: string };
      expect(bTicket.mode).toBe("correction");

      const bResume = await fetch(`${baseUrl}/sdk/onboarding/v1/resume-sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: lead2.rmn, assistTicket: bTicket.ticket }),
      });
      expect(bResume.status).toBe(200);
      const { sessionId: bSess } = (await bResume.json()) as { sessionId: string };
      const bVerify = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${bSess}/otp/verify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ otp: sentOtps.get(lead2.rmn)!.at(-1)! }),
      });
      expect(bVerify.status).toBe(200);
      const bApp2 = (await bVerify.json()) as {
        accessToken: string;
        application: { applicationId: string; version: number };
      };
      // New employee got a new assistedByRef in Core
      const bCoreApp2 = await coreClient.getOnboardingApplication(bApp2.application.applicationId, {
        requestId: randomUUID(),
      });
      expect(bCoreApp2.assistedByRef).toBeTruthy();

      // Upload shop_photo, submit, reject AGAIN (round 2)
      const up2 = (await (
        await fetch(
          `${baseUrl}/sdk/onboarding/v1/application/documents?type=shop_photo&expectedVersion=${bApp2.application.version}`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${bApp2.accessToken}`,
              "content-type": "image/png",
              "idempotency-key": randomUUID(),
            },
            body: samplePng,
          },
        )
      ).json()) as { version: number };
      const sub2 = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/application/submit`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${bApp2.accessToken}`,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
          },
          body: JSON.stringify({
            expectedVersion: up2.version,
            consentTimestamp: new Date().toISOString(),
          }),
        })
      ).json()) as { reviewId: string };
      await rejectReview(sub2.reviewId, "selfie_with_store", "Selfie blurry round 2");

      // Round 2 correction by empB -> approve
      await clearRateLimits();
      const bTicket2Res = await issueTicket(fieldB.token, lead2.id);
      expect(bTicket2Res.status).toBe(200);
      const bTicket2 = (await bTicket2Res.json()) as {
        ticket: string;
      };
      const bStart2Res = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mobile: lead2.rmn,
          pan: "ABCDE1243A",
          locale: "en",
          assistTicket: bTicket2.ticket,
        }),
      });
      expect(bStart2Res.status).toBe(200);
      const bStart2 = (await bStart2Res.json()) as { sessionId: string };
      const bVerify2Res = await fetch(
        `${baseUrl}/sdk/onboarding/v1/sessions/${bStart2.sessionId}/otp/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(lead2.rmn)!.at(-1)! }),
        },
      );
      expect(bVerify2Res.status).toBe(200);
      const bVerify2 = (await bVerify2Res.json()) as {
        accessToken: string;
        application: { applicationId: string; version: number };
      };
      const up3 = (await (
        await fetch(
          `${baseUrl}/sdk/onboarding/v1/application/documents?type=selfie_with_store&expectedVersion=${bVerify2.application.version}`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${bVerify2.accessToken}`,
              "content-type": "image/png",
              "idempotency-key": randomUUID(),
            },
            body: samplePng,
          },
        )
      ).json()) as { version: number };
      const sub3 = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/application/submit`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${bVerify2.accessToken}`,
            "content-type": "application/json",
            "idempotency-key": randomUUID(),
          },
          body: JSON.stringify({
            expectedVersion: up3.version,
            consentTimestamp: new Date().toISOString(),
          }),
        })
      ).json()) as { reviewId: string };
      await approveReview(sub3.reviewId);
      const [approvedLead2] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead2.id));
      expect(approvedLead2?.status).toBe("approved");
      expect(approvedLead2?.agentId).toBeTruthy();

      // 3. Merchant corrects alone (no employee) + two parallel starts
      const {
        lead: lead3,
        app1Id: l3App1,
        review1Id: l3Rev1,
      } = await onboardNewLead(
        fieldA.token,
        empAId,
        "9811111114",
        "ABCDE1244A",
        "solo3@example.test",
      );
      await rejectReview(l3Rev1, "shop_photo", "Solo fix");
      const l3Core1 = await coreClient.getOnboardingApplication(l3App1, {
        requestId: randomUUID(),
      });

      // Two parallel starts by merchant alone (mobile /sessions + PAN /resume-sessions)
      await clearRateLimits();
      const p1 = await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mobile: lead3.rmn, pan: "ABCDE1244A", locale: "en" }),
      });
      const otp1 = sentOtps.get(lead3.rmn)!.at(-1)!;
      const p2 = await fetch(`${baseUrl}/sdk/onboarding/v1/resume-sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: "ABCDE1244A" }),
      });
      const otp2 = sentOtps.get(lead3.rmn)!.at(-1)!;
      const [{ sessionId: ps1 }, { sessionId: ps2 }] = (await Promise.all([
        p1.json(),
        p2.json(),
      ])) as [{ sessionId: string }, { sessionId: string }];
      const [pv1, pv2] = await Promise.all([
        fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${ps1}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: otp1 }),
        }),
        fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${ps2}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: otp2 }),
        }),
      ]);
      expect(pv1.status).toBe(200);
      expect(pv2.status).toBe(200);
      const pv1Body = (await pv1.json()) as {
        accessToken: string;
        application: { applicationId: string; version: number };
      };
      const pv2Body = (await pv2.json()) as {
        application: { applicationId: string };
      };
      expect(pv1Body.application.applicationId).toBe(pv2Body.application.applicationId);

      // Core kept previous assistedByRef when merchant corrected alone
      const l3Core2 = await coreClient.getOnboardingApplication(pv1Body.application.applicationId, {
        requestId: randomUUID(),
      });
      expect(l3Core2.assistedByRef).toBe(l3Core1.assistedByRef);

      const [l3AfterStart] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead3.id));
      expect(l3AfterStart?.status).toBe("onboarding_in_progress");
      expect(l3AfterStart?.applicationId).toBe(pv1Body.application.applicationId);

      // 4. Crash/lost answer after Core create heals on linkLeadOnSubmitted
      const {
        lead: lead4,
        app1Id: l4App1,
        review1Id: l4Rev1,
      } = await onboardNewLead(
        fieldA.token,
        empAId,
        "9811111115",
        "ABCDE1245A",
        "heal4@example.test",
      );
      await rejectReview(l4Rev1, "shop_photo", "Heal test");
      const l4Rekyc = await coreClient.createRekycApplication(
        {
          clientRef: randomUUID(),
          sourceReviewId: l4Rev1,
          corrections: [
            { kind: "document", key: "shop_photo", reasonCode: "OTHER", remark: "Heal" },
          ],
        },
        { requestId: randomUUID() },
      );
      // Lead4 is still rejected on l4App1; healing on submit moves it rejected -> onboarding_in_progress -> kyc_submitted
      await linkLeadOnSubmitted(appDb.db, {
        applicationId: l4Rekyc.applicationId,
        correction: {
          mobile: lead4.rmn,
          sourceReviewId: l4Rev1,
          verifySourceApplication: async (leadAppId) => leadAppId === l4App1,
        },
      });
      const [healedLead4] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, lead4.id));
      expect(healedLead4?.status).toBe("kyc_submitted");
      expect(healedLead4?.applicationId).toBe(l4Rekyc.applicationId);
      expect(
        await appDb.db
          .select()
          .from(onboardingBindings)
          .where(eq(onboardingBindings.applicationId, l4Rekyc.applicationId)),
      ).toHaveLength(0);

      // 5. Multiple leads for same RMN (older not_interested + rejected): picks the rejected one
      const dupRmn = "9811111116";
      await createLead(empAId, dupRmn, {
        status: "not_interested",
        outcome: "not_interested",
        remarks: "Not interested",
      });
      const {
        lead: dupLead,
        app1Id: dupApp1,
        review1Id: dupRev1,
      } = await onboardNewLead(fieldA.token, empAId, dupRmn, "ABCDE1246A", "dup@example.test");
      await rejectReview(dupRev1, "shop_photo", "Dup RMN fix");
      const dupRekyc = await coreClient.createRekycApplication(
        {
          clientRef: randomUUID(),
          sourceReviewId: dupRev1,
          corrections: [
            { kind: "document", key: "shop_photo", reasonCode: "OTHER", remark: "Dup" },
          ],
        },
        { requestId: randomUUID() },
      );
      await linkLeadOnSubmitted(appDb.db, {
        applicationId: dupRekyc.applicationId,
        correction: {
          mobile: dupRmn,
          sourceReviewId: dupRev1,
          verifySourceApplication: async (leadAppId) => leadAppId === dupApp1,
        },
      });
      const [dupLeadAfter] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, dupLead.id));
      expect(dupLeadAfter?.status).toBe("kyc_submitted");
      expect(dupLeadAfter?.applicationId).toBe(dupRekyc.applicationId);

      // 6. Interrupted create reserved by merchant alone, then finished by employee -> records employee
      const { lead: lead5, review1Id: l5Rev1 } = await onboardNewLead(
        fieldA.token,
        empAId,
        "9811111117",
        "ABCDE1247A",
        "int5@example.test",
      );
      await rejectReview(l5Rev1, "shop_photo", "Interrupt test");
      await owner.db.insert(onboardingBindings).values({
        scope: `review:${l5Rev1}`,
        clientRef: randomUUID(),
        pendingEnc: seal(
          keyring,
          JSON.stringify({
            sourceReviewId: l5Rev1,
            corrections: [
              {
                kind: "document",
                key: "shop_photo",
                reasonCode: "OTHER",
                remark: "Interrupt test",
              },
            ],
          }),
        ),
      });
      await clearRateLimits();
      const l5Ticket = (await (await issueTicket(fieldA.token, lead5.id)).json()) as {
        ticket: string;
      };
      const l5Start = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            mobile: lead5.rmn,
            pan: "ABCDE1247A",
            locale: "en",
            assistTicket: l5Ticket.ticket,
          }),
        })
      ).json()) as { sessionId: string };
      const l5Verify = await fetch(
        `${baseUrl}/sdk/onboarding/v1/sessions/${l5Start.sessionId}/otp/verify`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(lead5.rmn)!.at(-1)! }),
        },
      );
      expect(l5Verify.status).toBe(200);
      const l5Body = (await l5Verify.json()) as {
        application: { applicationId: string };
      };
      const l5CoreApp = await coreClient.getOnboardingApplication(
        l5Body.application.applicationId,
        {
          requestId: randomUUID(),
        },
      );
      expect(l5CoreApp.assistedByRef).toBeTruthy();
      const [l5Binding] = await appDb.db
        .select()
        .from(onboardingBindings)
        .where(eq(onboardingBindings.scope, `review:${l5Rev1}`));
      expect(l5Binding?.assistEmployeeId).toBe(empAId);
      expect(l5Binding?.assistedByRef).toBe(l5CoreApp.assistedByRef);

      // 7. Approved re-KYC of an existing active agent creates no new credentials/SMS/email and touches no lead
      const beforeCreds = await appDb.db
        .select()
        .from(agentCredentials)
        .where(eq(agentCredentials.agentId, agentId1));
      const beforeEntitlements = await appDb.db
        .select()
        .from(entitlements)
        .where(eq(entitlements.agentId, agentId1));
      const smsCountBefore = provisionedSms.length;
      const emailCountBefore = provisionedEmails.length;
      const rekycProvisioning = createOnboardingProvisioning({
        database: appDb,
        core: {
          listKycReviewChanges: async () => ({
            items: [
              {
                type: "kyc_review_decided",
                reviewId: "kr_existing_agent_rekyc",
                agentId: agentId1,
                applicationId: randomUUID(),
                applicationKind: "rekyc",
                outcome: "approved",
                agentType: "agent",
                distributorRef: null,
              },
            ],
            nextCursor: "rekyc-done",
          }),
          getKycReview: coreClient.getKycReview,
        },
        config,
        keyring,
        sms: {
          available: () => true,
          async send(mobile) {
            provisionedSms.push(mobile);
          },
        },
        email: {
          available: () => true,
          async sendMessage(msg) {
            provisionedEmails.push(msg.to);
          },
        },
      });
      await rekycProvisioning.readFeed(randomUUID());
      expect(
        await appDb.db
          .select()
          .from(agentCredentials)
          .where(eq(agentCredentials.agentId, agentId1)),
      ).toEqual(beforeCreds);
      expect(
        await appDb.db.select().from(entitlements).where(eq(entitlements.agentId, agentId1)),
      ).toEqual(beforeEntitlements);
      expect(provisionedSms.length).toBe(smsCountBefore);
      expect(provisionedEmails.length).toBe(emailCountBefore);

      // 8. Link lost after create heals at submit and decision even when merchant finishes alone
      await clearRateLimits();
      const healLead = await createLead(empAId, "9811111118");
      const healTicket = (await (await issueTicket(fieldA.token, healLead.id)).json()) as {
        ticket: string;
      };
      const healStart = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            mobile: healLead.rmn,
            pan: "ABCDE1248A",
            locale: "en",
            assistTicket: healTicket.ticket,
          }),
        })
      ).json()) as { sessionId: string };
      const healVerify = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${healStart.sessionId}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(healLead.rmn)!.at(-1)! }),
        })
      ).json()) as { accessToken: string };
      const healCreate = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/application`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${healVerify.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ agentType: "agent" }),
        })
      ).json()) as { application: { applicationId: string } };
      // Simulate lost link after create: reset lead back to new with applicationId=null
      await owner.db
        .update(salesLeads)
        .set({ status: "new", applicationId: null })
        .where(eq(salesLeads.id, healLead.id));
      // Merchant resumes alone (no assist ticket) and submits -> heals via onboardingBindings.assistLeadId
      await clearRateLimits();
      const soloHealStart = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/resume-sessions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ identifier: healLead.rmn }),
        })
      ).json()) as { sessionId: string };
      const soloHealVerify = (await (
        await fetch(`${baseUrl}/sdk/onboarding/v1/sessions/${soloHealStart.sessionId}/otp/verify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ otp: sentOtps.get(healLead.rmn)!.at(-1)! }),
        })
      ).json()) as { accessToken: string };
      await completeOnboardingAndSubmit(soloHealVerify.accessToken, "heal8@example.test");
      const [healedSoloLead] = await appDb.db
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, healLead.id));
      expect(healedSoloLead?.status).toBe("kyc_submitted");
      expect(healedSoloLead?.applicationId).toBe(healCreate.application.applicationId);
    }, 120_000);
  },
);
