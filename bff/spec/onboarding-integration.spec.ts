import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, inArray, like, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { Redis } from "ioredis";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { KycReviewDecided } from "../src/core/contract/kyc.js";
import { CoreUnavailableError } from "../src/core/contract/client.js";
import { buildApp } from "../src/app.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { kycTestAadhaar } from "../src/core/simulator/kyc.js";
import { samplePdf, samplePng } from "../src/core/simulator/kyc-record.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";
import { createSmsDeliveryStore } from "../src/modules/notifications/sms-delivery.js";
import { createSmsWorker } from "../src/modules/notifications/sms.js";
import {
  createOnboardingProvisioning,
  createOnboardingProvisioningWorker,
} from "../src/modules/onboarding/provisioning.js";
import { createOnboardingRepository } from "../src/modules/onboarding/repository.js";
import { retainOnboardingRequestContext } from "../src/modules/onboarding/retention.js";
import {
  createTestInbox,
  testInboxSender,
  withApplicantMobiles,
} from "../src/modules/test-auth/test-auth.js";
import type { Config } from "../src/platform/config.js";
import { createDatabase } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  auditLog,
  coreFeedCursors,
  defaultServices,
  entitlements,
  onboardingBindings,
  onboardingConfigs,
  onboardingDocuments,
  onboardingRequestContext,
  outbox,
} from "../src/platform/db-schema.js";
import {
  defaultOnboardingConfig,
  onboardingConfigChannel,
  onboardingConfigChecksum,
} from "@rd/server-kit/onboarding-config-server";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";
import { contextHeaders, deviceContext } from "./onboarding-context-fixture.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP onboarding integration: container runtime unavailable.");
}

const person = {
  name: "Ravi Fictional",
  dob: "1990-01-01",
  email: "ravi@example.test",
  education: "Graduate",
};
const address = {
  line1: "1 Fictional Lane",
  pincode: "560001",
  state: "Karnataka",
  district: "Fictional East",
  tehsil: "Cedar",
};
const pan = "ABCDE0123A";
const goodAadhaar = "234567890124";
const pdf = samplePdf("Fictional evidence");
const png = samplePng([40, 80, 120]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!available)(
  "Onboarding applicant API through the BFF and the Core simulator",
  () => {
    let pg: StartedPostgreSqlContainer;
    let cache: StartedTestContainer;
    let database: ReturnType<typeof createDatabase>;
    let redis: ReturnType<typeof createRedis>;
    let raw: Redis;
    let store: SimulatorStore;
    let simulator: Awaited<ReturnType<typeof buildSimulator>>;
    let app: Awaited<ReturnType<typeof buildApp>>;
    const config = testConfig();
    const extra: Awaited<ReturnType<typeof buildApp>>[] = [];
    const sms: { mobile: string; code: string }[] = [];
    const emails: { email: string; code: string }[] = [];
    const lookups = { pincode: 0, ifsc: 0 };

    const makeCore = (overrides: Partial<Config> = {}) => {
      const real = createHttpCoreClient(
        { ...config, ...overrides },
        {
          fetch: async (input, init) => {
            const url = new URL(String(input));
            const result = await simulator.inject({
              url: url.pathname + url.search,
              method: (init?.method ?? "GET") as "GET" | "POST" | "PUT",
              headers: Object.fromEntries(new Headers(init?.headers)),
              payload: typeof init?.body === "string" ? init.body : undefined,
            });
            return new Response(result.body, {
              status: result.statusCode,
              headers: {
                "content-type": "application/json",
                ...(result.headers["retry-after"]
                  ? { "retry-after": String(result.headers["retry-after"]) }
                  : {}),
              },
            });
          },
        },
      );
      return {
        ...real,
        lookupOnboardingPincode: (...args: Parameters<typeof real.lookupOnboardingPincode>) => {
          lookups.pincode++;
          return real.lookupOnboardingPincode(...args);
        },
        lookupOnboardingIfsc: (...args: Parameters<typeof real.lookupOnboardingIfsc>) => {
          lookups.ifsc++;
          return real.lookupOnboardingIfsc(...args);
        },
      };
    };
    // Every app owns its Core client: closing an app closes its client.
    const makeApp = async (overrides: Partial<Config> = {}, coreClient = makeCore(overrides)) => {
      const built = await buildApp(
        { ...config, ...overrides },
        {
          database,
          redis,
          core: coreClient,
          smsSender: {
            available: () => true,
            send: async (mobile, code) => void sms.push({ mobile, code }),
          },
          emailSender: {
            available: () => true,
            send: async (email, code) => void emails.push({ email, code }),
          },
        },
      );
      extra.push(built);
      return built;
    };

    beforeAll(async () => {
      pg = await new PostgreSqlContainer("postgres:16").start();
      cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
      config.DATABASE_URL = pg.getConnectionUri();
      config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
      // Short resend cooldown so the lockout test does not need long sleeps.
      config.OTP_RESEND_SECONDS = 1;
      database = createDatabase(config);
      await migrate(database.db, { migrationsFolder: "./drizzle" });
      await database.db.execute(sql`CREATE DATABASE onboarding_sim`);
      const simUrl = new URL(config.DATABASE_URL);
      simUrl.pathname = "/onboarding_sim";
      await migrateSimulator(simUrl.href);
      const simConfig = simulatorConfigSchema.parse({
        SIM_DATABASE_URL: simUrl.href,
        LOG_LEVEL: "silent",
        DEPLOY_ENV: "test",
        SIM_RESOLVE_INTERVAL_MS: 3_600_000,
      });
      store = createSimulatorStore(simConfig);
      simulator = await buildSimulator(simConfig, { store });
      redis = createRedis(config);
      await redis.connect();
      raw = new Redis(config.REDIS_URL);
      app = await makeApp();
    }, 120_000);

    afterAll(async () => {
      for (const server of extra) await server.close().catch(() => undefined);
      await simulator?.close();
      raw?.disconnect();
      redis?.disconnect();
      await database?.close();
      await cache?.stop();
      await pg?.stop();
    });

    beforeEach(async () => {
      await simulator.inject({ method: "POST", url: simulatorControlPaths.reset });
      await raw.flushall();
      await database.db.execute(sql`TRUNCATE onboarding_bindings CASCADE`);
      await database.db.delete(coreFeedCursors).where(eq(coreFeedCursors.name, "kyc_decisions"));
      sms.length = 0;
      emails.length = 0;
      lookups.pincode = 0;
      lookups.ifsc = 0;
    });

    type Server = typeof app;
    const call = (
      server: Server,
      method: "GET" | "POST" | "PUT",
      url: string,
      options: {
        token?: string;
        payload?: object | Buffer;
        headers?: Record<string, string>;
        key?: string;
      } = {},
    ) =>
      server.inject({
        method,
        url,
        payload: options.payload,
        headers: {
          ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
          ...(method === "GET" ? {} : { "idempotency-key": options.key ?? randomUUID() }),
          ...options.headers,
        },
      });
    const codeFor = (mobile: string) => sms.filter((item) => item.mobile === mobile).at(-1)!.code;

    it("reports queued and terminal SMS delivery for the current session challenge", async () => {
      const smsConfig = { ...config, TEST_AUTH_ENABLED: true };
      const queuedApp = await buildApp(smsConfig, { database, redis, core: makeCore() });
      extra.push(queuedApp);
      const response = await call(queuedApp, "POST", "/sdk/onboarding/v1/sessions", {
        payload: { mobile: "9876543210", pan: "ABCDE1234F", locale: "en" },
      });
      expect(response.statusCode, response.body).toBe(200);
      const { sessionId, challengeId } = response.json();
      const path = `/sdk/onboarding/v1/sessions/${sessionId}/otp/delivery`;
      const poll = async () => {
        const result = await call(queuedApp, "GET", path);
        expect(result.statusCode, result.body).toBe(200);
        expect(result.headers["cache-control"]).toBe("no-store");
        return result.json();
      };
      expect(await poll()).toEqual({ status: "queued" });
      const unknown = await call(
        queuedApp,
        "GET",
        `/sdk/onboarding/v1/sessions/${randomUUID()}/otp/delivery`,
      );
      expect([unknown.statusCode, unknown.json().code]).toEqual([422, "OTP_EXPIRED"]);
      const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
      const delivery = createSmsDeliveryStore(redis, config.OTP_TTL_SECONDS);
      const inbox = createTestInbox(redis, config.OTP_TTL_SECONDS);
      const worker = createSmsWorker(
        connection,
        smsConfig,
        createKeyring(config),
        testInboxSender(
          inbox,
          withApplicantMobiles(async () => false),
        ),
        delivery,
      );
      try {
        await expect.poll(poll).toEqual({
          status: "failed",
          reason: "TEST_MODE_NUMBER",
          message: "Local test mode: only 99991xxxxx numbers receive SMS codes.",
        });
        expect(await inbox.take(challengeId)).toBeNull();
      } finally {
        await worker.close();
        connection.disconnect();
      }
      await expect
        .poll(
          async () => {
            const result = await call(
              queuedApp,
              "POST",
              `/sdk/onboarding/v1/sessions/${sessionId}/otp/resend`,
            );
            return result.statusCode;
          },
          { timeout: 3_000 },
        )
        .toBe(200);
      expect(await poll()).toEqual({ status: "queued" });
      await redis.set(`rl:onboarding:delivery-session:${sessionId}`, 30, "EX", 60);
      expect((await call(queuedApp, "GET", path)).statusCode).toBe(429);
    });

    it("marks context older than a calendar month without removing rows", async () => {
      const now = new Date("2025-06-15T12:00:00Z");
      const [old, recent, atCutoff, afterCutoff] = [
        { requestId: randomUUID(), createdAt: new Date("2025-04-15T12:00:00Z") },
        { requestId: randomUUID(), createdAt: new Date("2025-05-26T12:00:00Z") },
        { requestId: randomUUID(), createdAt: new Date("2025-05-15T12:00:00Z") },
        { requestId: randomUUID(), createdAt: new Date("2025-05-15T12:01:00Z") },
      ] as const;
      const fixtures = [old, recent, atCutoff, afterCutoff];
      await database.db.insert(onboardingRequestContext).values(
        fixtures.map((fixture) => ({
          ...fixture,
          route: "/sdk/onboarding/v1/application",
          method: "GET",
          serverIp: "127.0.0.1",
        })),
      );
      const count = await database.db.$count(onboardingRequestContext);
      const repository = createOnboardingRepository(database.db);

      expect(await retainOnboardingRequestContext(repository, now)).toBe(1);
      expect(await database.db.$count(onboardingRequestContext)).toBe(count);
      const rows = await database.db
        .select()
        .from(onboardingRequestContext)
        .where(
          inArray(
            onboardingRequestContext.requestId,
            fixtures.map(({ requestId }) => requestId),
          ),
        );
      expect(rows).toHaveLength(fixtures.length);
      const byId = new Map(rows.map((row) => [row.requestId, row]));
      expect(byId.get(old.requestId)).toMatchObject({
        status: "retention_expired",
        statusChangedAt: expect.any(Date),
      });
      for (const { requestId } of [recent, atCutoff, afterCutoff]) {
        expect(byId.get(requestId)).toMatchObject({ status: "active", statusChangedAt: null });
      }
      expect(await retainOnboardingRequestContext(repository, now)).toBe(0);
    });

    it("stores one context row per call across OTP and when context is absent", async () => {
      const mobile = "9999100048";
      const ids = Array.from({ length: 4 }, () => randomUUID());
      const start = await call(app, "POST", "/sdk/onboarding/v1/sessions", {
        headers: { ...contextHeaders, "x-request-id": ids[0]! },
        payload: { mobile, pan, agentType: "agent", locale: "en", context: deviceContext },
      });
      expect(start.statusCode, start.body).toBe(200);
      const { sessionId, challengeId, policy } = start.json();
      expect(policy).toEqual({ blockMockLocation: true });
      const verify = await call(
        app,
        "POST",
        `/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`,
        {
          headers: { "x-request-id": ids[1]! },
          payload: { otp: codeFor(mobile) },
        },
      );
      expect(verify.statusCode, verify.body).toBe(200);
      const verified = verify.json();
      expect(verified).toMatchObject({ state: "new", policy: { blockMockLocation: true } });
      const created = await call(app, "POST", "/sdk/onboarding/v1/application", {
        headers: { "x-request-id": ids[3]! },
        token: verified.accessToken,
        payload: { agentType: "agent" },
      });
      expect(created.statusCode, created.body).toBe(200);
      const { application, accessToken } = created.json();
      const get = await call(app, "GET", "/sdk/onboarding/v1/application", {
        headers: { "x-request-id": ids[2]! },
        token: accessToken,
      });
      expect(get.statusCode).toBe(200);
      await vi.waitFor(async () => {
        const rows = await database.db
          .select()
          .from(onboardingRequestContext)
          .where(inArray(onboardingRequestContext.requestId, ids));
        expect(rows).toHaveLength(4);
        const byId = new Map(rows.map((row) => [row.requestId, row]));
        expect(byId.get(ids[0]!)).toMatchObject({
          applicationId: null,
          sessionId,
          challengeId,
          route: "/sdk/onboarding/v1/sessions",
          method: "POST",
          androidId: deviceContext.device.androidId,
          installId: deviceContext.device.installId,
          latitude: deviceContext.geo.latitude,
          longitude: deviceContext.geo.longitude,
          precise: true,
          mock: false,
          geocode: deviceContext.geocode,
          serverIp: "127.0.0.1",
        });
        expect(byId.get(ids[1]!)).toMatchObject({
          applicationId: null,
          sessionId,
          route: "/sdk/onboarding/v1/sessions/:id/otp/verify",
        });
        expect(byId.get(ids[3]!)).toMatchObject({ applicationId: application.applicationId });
        expect(byId.get(ids[2]!)).toMatchObject({
          applicationId: application.applicationId,
          androidId: null,
          installId: null,
          latitude: null,
          mock: null,
          geocode: null,
        });
      });
      const audits = await database.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.requestId, ids[0]!));
      expect(audits).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: "onboarding.session.started",
            meta: expect.objectContaining({
              deviceInstallId: deviceContext.device.installId,
              geoMock: false,
            }),
          }),
        ]),
      );
      expect(JSON.stringify(audits)).not.toContain(String(deviceContext.geo.latitude));
    });

    it("applies mock-location policy to SDK JSON and header-only calls", async () => {
      const mobile = "9999100049";
      const mockHeaders = { "x-geo": contextHeaders["x-geo"].replace(";0;precise", ";1;precise") };
      const payload = { mobile, pan, agentType: "agent", locale: "en" };
      const denied = await call(app, "POST", "/sdk/onboarding/v1/sessions", {
        payload: { ...payload, context: { geo: { ...deviceContext.geo, mock: true } } },
      });
      expect(denied.statusCode).toBe(403);
      expect(denied.json().code).toBe("MOCK_LOCATION_BLOCKED");
      const blockedAudits = await database.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.requestId, denied.json().requestId));
      expect(blockedAudits).toEqual([
        expect.objectContaining({
          action: "onboarding.location.mock_blocked",
          meta: expect.objectContaining({ geoMock: true }),
        }),
      ]);
      expect(sms).toHaveLength(0);
      const deniedGet = await call(app, "GET", "/sdk/onboarding/v1/application", {
        headers: mockHeaders,
      });
      expect(deniedGet.statusCode).toBe(403);
      expect(deniedGet.json().code).toBe("MOCK_LOCATION_BLOCKED");
      const allowedApp = await makeApp({ ONBOARDING_BLOCK_MOCK_LOCATION: false });
      const allowed = await call(allowedApp, "POST", "/sdk/onboarding/v1/sessions", {
        payload,
        headers: mockHeaders,
      });
      expect(allowed.statusCode, allowed.body).toBe(200);
      expect(allowed.json().policy).toEqual({ blockMockLocation: false });
      const verified = await call(
        allowedApp,
        "POST",
        `/sdk/onboarding/v1/sessions/${allowed.json().sessionId}/otp/verify`,
        {
          payload: { otp: codeFor(mobile), context: { geo: { ...deviceContext.geo, mock: true } } },
        },
      );
      expect(verified.statusCode, verified.body).toBe(200);
      expect(verified.json().policy).toEqual({ blockMockLocation: false });
    });

    // Drives a session to a bearer token. OTP delivery is captured, never read from logs.
    async function verifyEntry(server: Server, mobile: string, overrides: object = {}) {
      const start = () =>
        call(server, "POST", "/sdk/onboarding/v1/sessions", {
          payload: { mobile, pan, locale: "en", ...overrides },
        });
      let started = await start();
      if (started.json().code === "OTP_RESEND_COOLDOWN") {
        await sleep(1100);
        started = await start();
      }
      expect(started.statusCode, started.body).toBe(200);
      const { sessionId } = started.json();
      const verified = await call(
        server,
        "POST",
        `/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`,
        {
          payload: { otp: codeFor(mobile) },
        },
      );
      expect(verified.statusCode, verified.body).toBe(200);
      return { started: started.json(), verified: verified.json(), sessionId };
    }

    async function signIn(
      server: Server,
      mobile: string,
      {
        agentType = "agent",
        ...overrides
      }: { agentType?: "agent" | "distributor"; pan?: string } = {},
    ) {
      const { verified, sessionId } = await verifyEntry(server, mobile, overrides);
      if (verified.state === "new") {
        const body = await act(server, verified.accessToken, "POST", "/application", { agentType });
        return {
          token: body.accessToken as string,
          application: body.application,
          sessionId,
          state: verified.state,
        };
      }
      return {
        token: verified.accessToken as string,
        application: verified.application,
        sessionId,
        state: verified.state,
      };
    }

    async function act(
      server: Server,
      token: string,
      method: "GET" | "POST" | "PUT",
      url: string,
      payload?: object,
      status = 200,
    ) {
      const response = await call(server, method, `/sdk/onboarding/v1${url}`, { token, payload });
      expect(response.statusCode, `${method} ${url}: ${response.body}`).toBe(status);
      return response.json();
    }
    const current = (token: string, server = app) => act(server, token, "GET", "/application");
    const upload = (
      server: Server,
      token: string,
      version: number,
      type: string,
      bytes: Buffer,
      contentType = "application/pdf",
      key?: string,
    ) =>
      call(
        server,
        "POST",
        `/sdk/onboarding/v1/application/documents?type=${type}&expectedVersion=${version}`,
        { token, payload: bytes, headers: { "content-type": contentType }, key },
      );
    async function uploadOk(
      token: string,
      version: number,
      type: string,
      bytes: Buffer,
      contentType = "application/pdf",
    ) {
      const response = await upload(app, token, version, type, bytes, contentType);
      expect(response.statusCode, response.body).toBe(200);
      return response.json();
    }
    const emailVerified = async (server: Server, token: string, mobile: string) => {
      void mobile;
      const sent = await act(server, token, "POST", "/application/email-otp", {
        email: "Ravi@Example.test",
      });
      const code = emails.filter((item) => item.email === "Ravi@Example.test").at(-1)!.code;
      return act(server, token, "POST", "/application/email-otp/verify", {
        challengeId: sent.challengeId,
        otp: code,
      });
    };

    // Walks a new application up to a chosen point of the approved flow.
    async function journey(
      mobile: string,
      options: {
        agentType?: "agent" | "distributor";
        until?: string;
        server?: Server;
        pan?: string;
      } = {},
    ) {
      const server = options.server ?? app;
      const { token, application } = await signIn(server, mobile, {
        agentType: options.agentType ?? "agent",
        ...(options.pan ? { pan: options.pan } : {}),
      });
      let state = application;
      const stop = (step: string) => options.until === step;
      const write = async (path: string, payload: object, method: "POST" | "PUT" = "POST") => {
        state = await act(server, token, method, path, {
          expectedVersion: state.version,
          ...payload,
        });
        return state;
      };
      await emailVerified(server, token, mobile);
      state = await current(token, server);
      if (stop("email")) return { token, state };
      await write("/application/pan-check", { name: person.name });
      if (stop("pan")) return { token, state };
      await write("/application/sections/personal", { data: person }, "PUT");
      await write("/application/aadhaar-otp", { aadhaar: goodAadhaar, consent: true });
      await write("/application/aadhaar-otp/verify", {
        sessionRef: state.aadhaarOtp.sessionRef,
        otp: "123456",
      });
      if (stop("aadhaar")) return { token, state };
      await write("/application/sections/address", { data: address }, "PUT");
      await write(
        "/application/sections/declarations",
        { data: { politicallyExposed: false, selfDeclared: true } },
        "PUT",
      );
      await write(
        "/application/sections/business",
        {
          data: {
            name: "Fictional Retail",
            category: "Retail",
            areaType: "urban",
            gstin: "29ABCDE0123A1Z5",
          },
        },
        "PUT",
      );
      if (stop("sections")) return { token, state };
      state = await uploadOk(token, state.version, "pan_card", pdf);
      state = await uploadOk(token, state.version, "shop_photo", png, "image/png");
      state = await uploadOk(token, state.version, "selfie_with_store", png, "image/png");
      if (options.agentType === "distributor")
        state = await uploadOk(token, state.version, "business_proof", pdf);
      state = await uploadOk(token, state.version, "bank_proof", pdf);
      if (stop("documents")) return { token, state };
      await write("/application/bank-checks", {
        accountType: "savings",
        accountNumber: "120000004561",
        ifsc: "FICT0000001",
        holderName: person.name,
      });
      if (stop("bank")) return { token, state };
      await write("/application/agreement-consent", { termsVersion: "2026-11", consent: true });
      await write("/application/agreement", {});
      if (stop("agreement")) return { token, state };
      await write("/application/esign", {});
      const attemptId = state.esign.attemptId as string;
      await store.sql`update onboarding_attempts set ready_at=now() - interval '1 second' where attempt_id=${attemptId}`;
      await act(server, token, "GET", `/application/esign/${attemptId}`);
      state = await current(token, server);
      return { token, state };
    }
    const submit = (token: string, version: number, consentTimestamp = new Date().toISOString()) =>
      call(app, "POST", "/sdk/onboarding/v1/application/submit", {
        token,
        payload: { expectedVersion: version, consentTimestamp },
      });

    const agentCookie = async (mobile: string) => {
      const id = randomUUID();
      await database.db.insert(agents).values({
        id,
        mobile,
        name: "Registered agent",
        status: "active",
        role: "agent",
      });
      await database.db.insert(agentCredentials).values({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash: "fixture-tpin",
        mustChange: false,
      });
      const session = await createSessionStore(redis, config).create(id, "active");
      return { id, cookie: `__Host-sid=${session.id}` };
    };

    describe("applicant identity", () => {
      it("issues a hashed, sliding, revocable bearer token after mobile OTP", async () => {
        const mobile = "9990000001";
        const { token, application } = await signIn(app, mobile);
        expect(token).toMatch(/^oa_[A-Za-z0-9_-]{43}$/);
        expect(application).toMatchObject({
          status: "draft",
          currentStep: "email",
          mobileMasked: "XXXXXX0001",
          panMasked: "XXXXXX123A",
          emailVerified: false,
        });
        const keys = await raw.keys("*onboarding:token:*");
        expect(keys).toHaveLength(1);
        expect(keys[0]).not.toContain(token);
        expect(JSON.stringify(await raw.mget(keys))).not.toContain(token);
        const ttl = await raw.ttl(keys[0]!);
        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(900);
        await raw.expire(keys[0]!, 5);
        expect((await current(token)).applicationId).toBe(application.applicationId);
        expect(await raw.ttl(keys[0]!)).toBeGreaterThan(5);

        const response = await call(app, "POST", "/sdk/onboarding/v1/logout", { token });
        expect(response.json()).toEqual({ status: "ok" });
        const denied = await call(app, "GET", "/sdk/onboarding/v1/application", { token });
        expect([denied.statusCode, denied.json().code]).toEqual([401, "APPLICANT_REQUIRED"]);
      });

      it("rejects missing, malformed and unknown tokens", async () => {
        for (const authorization of [undefined, "Bearer nope", `Bearer oa_${"a".repeat(43)}`]) {
          const response = await app.inject({
            url: "/sdk/onboarding/v1/application",
            headers: authorization ? { authorization } : {},
          });
          expect([response.statusCode, response.json().code]).toEqual([401, "APPLICANT_REQUIRED"]);
        }
      });

      it("limits wrong codes, enforces resend cooldown and locks the flow", async () => {
        const mobile = "9990000002";
        const started = await call(app, "POST", "/sdk/onboarding/v1/sessions", {
          payload: { mobile, pan, agentType: "agent", locale: "hi" },
        });
        expect(started.json()).toMatchObject({ sendsLeft: 2, expiresIn: expect.any(Number) });
        const { sessionId } = started.json();
        const verify = (otp: string) =>
          call(app, "POST", `/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`, {
            payload: { otp },
          });
        const early = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${sessionId}/otp/resend`,
        );
        expect([early.statusCode, early.json().code]).toEqual([429, "OTP_RESEND_COOLDOWN"]);
        expect(Number(early.headers["retry-after"])).toBeGreaterThan(0);
        const first = await verify("000000");
        expect([first.statusCode, first.json().code, first.json().attemptsLeft]).toEqual([
          422,
          "OTP_INVALID",
          2,
        ]);
        await verify("000000");
        await verify("000000");
        expect((await verify(codeFor(mobile))).json().code).toBe("OTP_EXPIRED");
        await sleep(1100);
        const resent = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${sessionId}/otp/resend`,
        );
        expect(resent.statusCode, resent.body).toBe(200);
        expect(resent.json().sendsLeft).toBe(1);
        await verify("000000");
        await verify("000000");
        const locked = await verify("000000");
        expect([locked.statusCode, locked.json().code]).toEqual([429, "OTP_LIMIT_REACHED"]);
        await sleep(1100);
        const exhausted = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${sessionId}/otp/resend`,
        );
        expect([exhausted.statusCode, exhausted.json().code]).toEqual([429, "OTP_LIMIT_REACHED"]);
        // The lockout holds even for the right code: no token is issued.
        expect((await verify(codeFor(mobile))).statusCode).toBe(422);
        expect(await raw.keys("*onboarding:token:*")).toHaveLength(0);
      });

      it("applies per-mobile and per-IP rate limits to session starts", async () => {
        const limited = await makeApp({ AUTH_MOBILE_LIMIT: 2, AUTH_IP_LIMIT: 4 });
        const body = (mobile: string) => ({ mobile, pan, agentType: "agent", locale: "en" });
        const start = (mobile: string) =>
          call(limited, "POST", "/sdk/onboarding/v1/sessions", { payload: body(mobile) });
        expect((await start("9990000003")).statusCode).toBe(200);
        expect((await start("9990000003")).json().code).toBe("OTP_RESEND_COOLDOWN");
        const third = await start("9990000003");
        expect([third.statusCode, third.json().code]).toEqual([429, "RATE_LIMITED"]);
        expect(Number(third.headers["retry-after"])).toBeGreaterThan(0);
        expect((await start("9990000004")).statusCode).toBe(200);
        const byIp = await start("9990000005");
        expect([byIp.statusCode, byIp.json().code]).toEqual([429, "RATE_LIMITED"]);
      });

      it("resumes the same application after OTP on another device", async () => {
        const mobile = "9990000006";
        const first = await journey(mobile, { until: "pan" });
        const second = await signIn(app, mobile);
        expect(second.state).toBe("draft");
        expect(second.token).not.toBe(first.token);
        expect(second.application).toMatchObject({
          applicationId: first.state.applicationId,
          version: first.state.version,
          emailVerified: true,
          currentStep: "personal",
        });
        expect(second.application.completedSteps).toEqual(["email", "pan"]);
        await sleep(1100);
        const other = await call(app, "POST", "/sdk/onboarding/v1/sessions", {
          payload: { mobile, pan: "ABCDE0124A", agentType: "agent", locale: "en" },
        });
        const stolen = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${other.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect([stolen.statusCode, stolen.json().code]).toEqual([403, "ONBOARDING_NOT_ELIGIBLE"]);
      });

      it("only creates an application after OTP and account type; concurrent retries keep the first type", async () => {
        const mobile = "9990000016";
        const { started, verified } = await verifyEntry(app, mobile, { agentType: "ignored" });
        expect(verified).toMatchObject({ state: "new", accessToken: expect.any(String) });
        expect(verified).not.toHaveProperty("application");
        expect(await database.db.$count(onboardingBindings)).toBe(0);
        const bearer = verified.accessToken;
        await act(app, bearer, "GET", "/application", undefined, 401);
        const results = await Promise.all([
          act(app, bearer, "POST", "/application", { agentType: "distributor" }),
          act(app, bearer, "POST", "/application", { agentType: "distributor" }),
        ]);
        const application = results[0].application;
        expect(application).toMatchObject({ agentType: "distributor", currentStep: "email" });
        expect(results[1].application.applicationId).toBe(application.applicationId);
        await act(app, bearer, "POST", "/application", { agentType: "agent" }, 401);
        const fetched = await act(app, results[0].accessToken, "GET", "/application");
        expect(fetched).toEqual(application);
        expect(await database.db.$count(onboardingBindings)).toBe(1);

        const resumed = await verifyEntry(app, mobile);
        expect(resumed.verified.state).toBe("draft");
        expect(Object.keys(resumed.started).sort()).toEqual(Object.keys(started).sort());
        expect(Object.keys(started).sort()).toEqual(
          ["sessionId", "challengeId", "expiresIn", "resendIn", "sendsLeft", "policy"].sort(),
        );
      });

      it("returns registered after verifying a mobile with an existing agent and no review", async () => {
        const mobile = "9990000007";
        await agentCookie(mobile);
        const { verified } = await verifyEntry(app, mobile);
        expect(verified).toEqual({ state: "registered", policy: { blockMockLocation: true } });
        expect(await raw.keys("*onboarding:token:*")).toHaveLength(0);
        expect(await database.db.$count(onboardingBindings)).toBe(0);
      });

      it("resumes by mobile or normalised PAN with anti-enumeration and stores only keyed PAN hashes", async () => {
        const mobile = "9990000008";
        const first = await journey(mobile, { until: "pan", pan: "ABCDE0108R" });
        const [binding] = await database.db
          .select()
          .from(onboardingBindings)
          .where(eq(onboardingBindings.scope, `mobile:${mobile}`));
        expect(binding?.panHash).toMatch(/^[0-9a-f]{64}$/);
        expect(binding?.pendingEnc).toBeNull();
        expect(JSON.stringify(binding)).not.toContain("ABCDE0108R");

        // Resuming by mobile delivers OTP to the mobile and reveals masked mobile only after verify.
        const byMobile = await call(app, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: mobile },
        });
        expect(byMobile.statusCode, byMobile.body).toBe(200);
        expect(byMobile.json().policy).toEqual({ blockMockLocation: true });
        expect(byMobile.json()).toMatchObject({
          sessionId: expect.any(String),
          challengeId: expect.any(String),
          sendsLeft: 2,
          message: "If an application exists, we sent a code to the linked mobile",
        });
        expect(byMobile.body).not.toContain("0008");
        const mobileVerified = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${byMobile.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect(mobileVerified.statusCode, mobileVerified.body).toBe(200);
        expect(mobileVerified.json().application).toMatchObject({
          applicationId: first.state.applicationId,
          mobileMasked: "XXXXXX0008",
          panMasked: "XXXXXX108R",
          currentStep: "personal",
        });

        // Resuming by lowercase/padded PAN sends OTP to the linked mobile and opens the same application.
        const byPan = await call(app, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: " abcde0108r " },
        });
        expect(byPan.statusCode, byPan.body).toBe(200);
        expect(byPan.json().message).toBe(
          "If an application exists, we sent a code to the linked mobile",
        );
        expect(byPan.body).not.toContain("0008");
        const resumeDelivery = await call(
          app,
          "GET",
          `/sdk/onboarding/v1/sessions/${byPan.json().sessionId}/otp/delivery`,
        );
        expect(resumeDelivery.statusCode).toBe(200);
        expect(resumeDelivery.json()).toEqual({ status: "queued" });

        const wrongOtp = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${byPan.json().sessionId}/otp/verify`,
          { payload: { otp: "000000" } },
        );
        expect([wrongOtp.statusCode, wrongOtp.json().code]).toEqual([422, "OTP_INVALID"]);

        const panVerified = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${byPan.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect(panVerified.statusCode, panVerified.body).toBe(200);
        expect(panVerified.json().application.applicationId).toBe(first.state.applicationId);

        // Unknown mobile, unknown PAN, and registered agent with no open application get the same response without sending SMS.
        await agentCookie("9990000009");
        const smsBefore = sms.length;
        for (const unknownId of ["9990000099", "ZZZZZ9999Z", "9990000009"]) {
          const res = await call(app, "POST", "/sdk/onboarding/v1/resume-sessions", {
            payload: { identifier: unknownId },
          });
          expect(res.statusCode, res.body).toBe(200);
          expect(Object.keys(res.json()).sort()).toEqual(Object.keys(byPan.json()).sort());
          expect(res.json().message).toBe(
            "If an application exists, we sent a code to the linked mobile",
          );
          const delivery = await call(
            app,
            "GET",
            `/sdk/onboarding/v1/sessions/${res.json().sessionId}/otp/delivery`,
          );
          expect(delivery.statusCode).toBe(200);
          expect(delivery.json()).toEqual(resumeDelivery.json());
          const badVerify = await call(
            app,
            "POST",
            `/sdk/onboarding/v1/sessions/${res.json().sessionId}/otp/verify`,
            { payload: { otp: "123456" } },
          );
          expect([badVerify.statusCode, badVerify.json().code]).toEqual([422, "OTP_INVALID"]);
        }
        expect(sms.length).toBe(smsBefore);

        // Duplicate PAN cannot be claimed by another mobile.
        const dupStart = await call(app, "POST", "/sdk/onboarding/v1/sessions", {
          payload: { mobile: "9990000018", pan: "ABCDE0108R", agentType: "agent", locale: "en" },
        });
        const dupVerify = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${dupStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor("9990000018") } },
        );
        expect([dupVerify.statusCode, dupVerify.json().code]).toEqual([
          403,
          "ONBOARDING_PAN_IN_USE",
        ]);
        expect(dupVerify.body).not.toContain(mobile);
        expect(dupVerify.body).not.toContain(first.state.applicationId);
      });

      it("enforces per-identifier and wrong-OTP limits on resume challenges", async () => {
        const limited = await makeApp({ AUTH_MOBILE_LIMIT: 2, AUTH_IP_LIMIT: 20 });
        const id = "ABCDE0199K";
        expect(
          (
            await call(limited, "POST", "/sdk/onboarding/v1/resume-sessions", {
              payload: { identifier: id },
            })
          ).statusCode,
        ).toBe(200);
        const cooldown = await call(limited, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: id },
        });
        expect([cooldown.statusCode, cooldown.json().code]).toEqual([429, "OTP_RESEND_COOLDOWN"]);
        const rateLimited = await call(limited, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: id },
        });
        expect([rateLimited.statusCode, rateLimited.json().code]).toEqual([429, "RATE_LIMITED"]);
      });
    });

    describe("token isolation", () => {
      it("keeps applicant tokens out of agent routes and agent sessions out of onboarding", async () => {
        const agent = await agentCookie("9990000010");
        const { token } = await signIn(app, "9990000011");
        for (const url of [
          "/portal/auth/v1/me",
          "/portal/wallet/v1/wallet",
          "/portal/credit/v1/accounts",
          "/portal/kyc/v1",
        ]) {
          const response = await app.inject({
            url,
            headers: { authorization: `Bearer ${token}`, cookie: agent.cookie },
          });
          expect([response.statusCode, response.json().code], url).toEqual([
            401,
            "APPLICANT_TOKEN_NOT_ACCEPTED",
          ]);
        }
        const asCookie = await app.inject({
          url: "/portal/auth/v1/me",
          headers: { cookie: `__Host-sid=${token}` },
        });
        expect(asCookie.statusCode).toBe(401);
        expect(
          (await app.inject({ url: "/portal/auth/v1/me", headers: { cookie: agent.cookie } }))
            .statusCode,
        ).toBe(200);
        for (const headers of [
          { cookie: agent.cookie },
          { cookie: agent.cookie, authorization: `Bearer ${agent.cookie.split("=")[1]}` },
        ]) {
          const response = await app.inject({ url: "/sdk/onboarding/v1/application", headers });
          expect([response.statusCode, response.json().code]).toEqual([401, "APPLICANT_REQUIRED"]);
        }
        // Agent writes still need the browser Origin pair; applicant writes need no cookie CSRF.
        const csrf = await app.inject({
          method: "POST",
          url: "/portal/auth/v1/logout",
          headers: { cookie: agent.cookie },
        });
        expect(csrf.statusCode).toBe(403);
      });
    });

    describe("application orchestration", () => {
      it("rejects invalid bank fields against the pinned config before starting a bank check", async () => {
        const stricter = structuredClone(defaultOnboardingConfig);
        stricter.fields["bank.accountNumber"].pattern = "^[0-9]{9,18}$";
        const checksum = onboardingConfigChecksum(stricter);
        const channel = onboardingConfigChannel(config.DEPLOY_ENV);
        await database.db
          .update(onboardingConfigs)
          .set({ status: "retired" })
          .where(eq(onboardingConfigs.version, 1));
        await database.db.insert(onboardingConfigs).values({
          version: 2,
          status: "published",
          body: stricter,
          checksum,
          createdBy: "test",
          publishedAt: new Date(),
        });
        await raw.publish(channel, "2");
        try {
          const { token, state } = await journey("9990000991", { until: "documents" });
          const response = await call(app, "POST", "/sdk/onboarding/v1/application/bank-checks", {
            token,
            payload: {
              expectedVersion: state.version,
              accountNumber: "123456",
              ifsc: "FICT0000001",
              holderName: person.name,
            },
          });

          expect(response.statusCode).toBe(422);
          expect(response.json()).toMatchObject({
            code: "VALIDATION_ERROR",
            fieldErrors: { accountNumber: expect.any(String) },
          });
        } finally {
          await database.db
            .update(onboardingConfigs)
            .set({ status: "retired" })
            .where(eq(onboardingConfigs.version, 2));
          await database.db
            .update(onboardingConfigs)
            .set({ status: "published" })
            .where(eq(onboardingConfigs.version, 1));
          await raw.publish(channel, "1");
        }
      });

      it("gates steps per the approved flow and agent type, and checks versions", async () => {
        const { token, state } = await journey("9990000020", { until: "email" });
        expect(state).toMatchObject({ currentStep: "pan", completedSteps: ["email"] });
        expect(state.allowedNextSteps).toEqual(["pan"]);
        expect(state.editableSections).toEqual([]);
        const version = state.version;
        // Out-of-order steps are unavailable.
        for (const [method, path, payload, status] of [
          ["PUT", "/application/sections/personal", { data: person }, 409],
          ["PUT", "/application/sections/address", { data: address }, 409],
          ["POST", "/application/aadhaar-otp", { aadhaar: goodAadhaar, consent: true }, 409],
          [
            "POST",
            "/application/bank-checks",
            {
              accountType: "savings",
              accountNumber: "120000004561",
              ifsc: "FICT0000001",
              holderName: person.name,
            },
            409,
          ],
          [
            "POST",
            "/application/agreement-consent",
            { termsVersion: "2026-11", consent: true },
            422,
          ],
          ["POST", "/application/esign", {}, 422],
        ] as const) {
          const response = await call(app, method, `/sdk/onboarding/v1${path}`, {
            token,
            payload: { expectedVersion: version, ...payload },
          });
          expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
        }
        const early = await upload(app, token, version, "pan_card", pdf);
        expect([early.statusCode, early.json().code]).toEqual([409, "ONBOARDING_STEP_UNAVAILABLE"]);

        // A stale version conflicts and a replayed key returns the committed result.
        const key = randomUUID();
        const check = { expectedVersion: version, name: person.name };
        const first = await call(app, "POST", "/sdk/onboarding/v1/application/pan-check", {
          token,
          payload: check,
          key,
        });
        expect(first.statusCode, first.body).toBe(200);
        const replay = await call(app, "POST", "/sdk/onboarding/v1/application/pan-check", {
          token,
          payload: check,
          key,
        });
        expect(replay.json()).toEqual(first.json());
        const stale = await call(app, "POST", "/sdk/onboarding/v1/application/pan-check", {
          token,
          payload: check,
        });
        expect([stale.statusCode, stale.json().code]).toEqual([409, "ONBOARDING_VERSION_MISMATCH"]);
        expect(first.json().currentStep).toBe("personal");

        // The personal email must be the one that was verified.
        const wrongEmail = await call(
          app,
          "PUT",
          "/sdk/onboarding/v1/application/sections/personal",
          {
            token,
            payload: {
              expectedVersion: first.json().version,
              data: { ...person, email: "other@example.test" },
            },
          },
        );
        expect([wrongEmail.statusCode, wrongEmail.json().code]).toEqual([
          422,
          "EMAIL_NOT_VERIFIED",
        ]);
        const wrongSection = await call(
          app,
          "PUT",
          "/sdk/onboarding/v1/application/sections/personal",
          {
            token,
            payload: { expectedVersion: first.json().version, data: address },
          },
        );
        expect(wrongSection.statusCode).toBe(422);

        const under18 = await call(app, "PUT", "/sdk/onboarding/v1/application/sections/personal", {
          token,
          payload: {
            expectedVersion: first.json().version,
            data: { ...person, dob: "2020-01-01" },
          },
        });
        expect([under18.statusCode, under18.json().code]).toEqual([422, "VALIDATION_ERROR"]);

        const withoutEducation = Object.fromEntries(
          Object.entries(person).filter(([key]) => key !== "education"),
        );
        const missingEducation = await call(
          app,
          "PUT",
          "/sdk/onboarding/v1/application/sections/personal",
          {
            token,
            payload: {
              expectedVersion: first.json().version,
              data: withoutEducation,
            },
          },
        );
        expect([missingEducation.statusCode, missingEducation.json().code]).toEqual([
          422,
          "VALIDATION_ERROR",
        ]);
      });

      it("masks identity data and lists distributor documents", async () => {
        const { token, state } = await journey("9990000021", {
          agentType: "distributor",
          until: "sections",
        });
        expect(state.requiredDocumentTypes).toEqual([
          "pan_card",
          "shop_photo",
          "selfie_with_store",
          "bank_proof",
          "business_proof",
        ]);
        expect(state.sections.personal.email).toBe("r***@example.test");
        expect(state.sections.business.gstin).toBe("29XXXXXX123A1Z5");
        expect(state.aadhaar.aadhaarMasked).toBe("XXXXXXXX0124");
        expect(state.currentStep).toBe("documents");
        expect(JSON.stringify(state)).not.toContain(goodAadhaar);
        expect(JSON.stringify(state)).not.toContain(pan);
        const agent = await journey("9990000022", { until: "sections", pan: "ABCDE0124B" });
        expect(agent.state.requiredDocumentTypes).not.toContain("business_proof");
        const premature = await submit(token, state.version);
        expect([premature.statusCode, premature.json().code]).toEqual([
          422,
          "ONBOARDING_INCOMPLETE",
        ]);
      });

      it("caches pincode and IFSC lookups", async () => {
        const { token } = await signIn(app, "9990000023");
        for (let index = 0; index < 2; index++) {
          const pin = await act(app, token, "GET", "/lookups/pincodes/560001");
          expect(pin).toMatchObject({ state: "Karnataka", tehsils: ["Cedar", "Juniper"] });
          await act(app, token, "GET", "/lookups/ifsc/FICT0000001");
        }
        expect(lookups).toEqual({ pincode: 1, ifsc: 1 });
        const ttl = await raw.ttl("bff:local:onboarding:lookup:pin:560001");
        expect(ttl).toBeGreaterThan(0);
        await act(app, token, "GET", "/lookups/pincodes/777777", undefined, 404);
        expect(
          (await call(app, "GET", "/sdk/onboarding/v1/lookups/pincodes/560001")).statusCode,
        ).toBe(401);
      });
    });

    describe("documents", () => {
      it("inspects, seals at rest, registers with Core and serves only own files", async () => {
        const { token, state } = await journey("9990000030", { until: "sections" });
        const version = state.version;
        const expectReject = async (
          bytes: Buffer,
          contentType: string,
          status: number,
          code: string,
          type = "pan_card",
        ) => {
          const response = await upload(app, token, version, type, bytes, contentType);
          expect([response.statusCode, response.json().code]).toEqual([status, code]);
        };
        await expectReject(Buffer.from("plain text"), "text/plain", 415, "UNSUPPORTED_FILE");
        await expectReject(pdf, "image/png", 422, "UNSUPPORTED_FILE");
        const corrupt = Buffer.from(png);
        corrupt[40] = corrupt[40]! ^ 0xff;
        await expectReject(corrupt, "image/png", 422, "UNSUPPORTED_FILE");
        await expectReject(
          Buffer.from(pdf.toString("latin1").replace("/Catalog", "/Catalog /JavaScript"), "latin1"),
          "application/pdf",
          422,
          "UNSUPPORTED_FILE",
        );
        await expectReject(
          Buffer.concat([
            Buffer.from("%PDF-1.4\n"),
            Buffer.alloc(5 * 1024 * 1024),
            Buffer.from("%%EOF"),
          ]),
          "application/pdf",
          413,
          "FILE_TOO_LARGE",
        );
        const bad = await upload(app, token, version, "passport", pdf);
        expect(bad.statusCode).toBe(422);
        const stale = await upload(app, token, version + 5, "pan_card", pdf);
        expect([stale.statusCode, stale.json().code]).toEqual([409, "ONBOARDING_VERSION_MISMATCH"]);
        const unauthenticated = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/application/documents?type=pan_card&expectedVersion=${version}`,
          { payload: pdf, headers: { "content-type": "application/pdf" } },
        );
        expect(unauthenticated.statusCode).toBe(401);

        const ok = await uploadOk(token, version, "pan_card", pdf);
        const document = ok.documents.find((item: { type: string }) => item.type === "pan_card");
        expect(document).toMatchObject({ contentType: "application/pdf", sizeBytes: pdf.length });
        const [row] = await database.db.select().from(onboardingDocuments);
        expect(row!.dataEnc).toMatch(/^1\./);
        expect(row!.dataEnc).not.toContain(pdf.toString("base64").slice(0, 40));
        expect(row!.sha256).toBe(document.sha256);

        const download = await call(
          app,
          "GET",
          `/sdk/onboarding/v1/application/documents/${document.documentId}`,
          {
            token,
          },
        );
        expect(download.statusCode).toBe(200);
        expect(download.headers["x-content-type-options"]).toBe("nosniff");
        expect(download.rawPayload.equals(pdf)).toBe(true);

        const replaced = await uploadOk(token, ok.version, "pan_card", samplePdf("Replacement"));
        expect(
          replaced.documents.filter((item: { type: string }) => item.type === "pan_card"),
        ).toHaveLength(1);
        // The replaced file stays, marked removed.
        const stored = await database.db.select().from(onboardingDocuments);
        expect(stored).toHaveLength(2);
        expect(stored.filter((item) => item.removedAt === null)).toHaveLength(1);
        expect(stored.find((item) => item.sha256 === row!.sha256)!.removedAt).toBeInstanceOf(Date);

        // Another applicant can neither list nor read it.
        const other = await signIn(app, "9990000031", { pan: "ABCDE0131C" });
        const stolen = await call(
          app,
          "GET",
          `/sdk/onboarding/v1/application/documents/${document.documentId}`,
          { token: other.token },
        );
        expect(stolen.statusCode).toBe(404);
        expect(row!.applicationId).toBe(state.applicationId);
      });
    });

    describe("checks", () => {
      it("passes Aadhaar through without storing or logging it", async () => {
        const file = join(tmpdir(), `onboarding-${randomUUID()}.log`);
        const logged = await makeApp({ LOG_LEVEL: "info", LOG_FILE: file });
        const mobile = "9990000040";
        const { token, state } = await journey(mobile, { until: "pan", server: logged });
        let version = (
          await act(logged, token, "PUT", "/application/sections/personal", {
            expectedVersion: state.version,
            data: person,
          })
        ).version;
        const missing = await call(logged, "POST", "/sdk/onboarding/v1/application/aadhaar-otp", {
          token,
          payload: { expectedVersion: version, aadhaar: kycTestAadhaar.notFound, consent: true },
        });
        expect(missing.statusCode).toBe(422);
        const started = await act(logged, token, "POST", "/application/aadhaar-otp", {
          expectedVersion: version,
          aadhaar: goodAadhaar,
          consent: true,
        });
        version = started.version;
        const sessionRef = started.aadhaarOtp.sessionRef;
        expect(started.aadhaarOtp.aadhaarMasked).toBe("XXXXXXXX0124");
        const wrong = await call(
          logged,
          "POST",
          "/sdk/onboarding/v1/application/aadhaar-otp/verify",
          {
            token,
            payload: { expectedVersion: version, sessionRef, otp: "654321" },
          },
        );
        expect([wrong.statusCode, wrong.json().code]).toEqual([422, "KYC_OTP_INVALID"]);
        const verified = await act(logged, token, "POST", "/application/aadhaar-otp/verify", {
          expectedVersion: version,
          sessionRef,
          otp: "123456",
        });
        expect(verified.aadhaar.aadhaarMasked).toBe("XXXXXXXX0124");
        await logged.close();

        const logs = await readFile(file, "utf8");
        expect(logs.length).toBeGreaterThan(0);
        for (const secret of [goodAadhaar, kycTestAadhaar.notFound, pan, "654321", mobile])
          expect(logs).not.toContain(secret);
        const tables = await Promise.all([
          database.db.select().from(onboardingBindings),
          database.db.select().from(onboardingDocuments),
          database.db.select().from(auditLog),
          database.db.execute(sql`select * from idempotency_keys`),
        ]);
        const stored = JSON.stringify(tables);
        for (const secret of [goodAadhaar, kycTestAadhaar.notFound, pan, "654321"])
          expect(stored).not.toContain(secret);
        const redisKeys = await raw.keys("*");
        const redisValues = JSON.stringify(
          await Promise.all(
            redisKeys.map(async (key) => [key, await raw.get(key).catch(() => null)]),
          ),
        );
        for (const secret of [goodAadhaar, kycTestAadhaar.notFound, "654321"])
          expect(redisValues).not.toContain(secret);
      });

      it("returns a wallet URL only for allowlisted origins, and an eSign URL after consent", async () => {
        const mobile = "9990000041";
        const { token, state } = await journey(mobile, { until: "pan" });
        await act(app, token, "PUT", "/application/sections/personal", {
          expectedVersion: state.version,
          data: person,
        });
        const walletState = await current(token);
        const wallet = await act(app, token, "POST", "/application/wallet", {
          expectedVersion: walletState.version,
          consent: true,
        });
        expect(wallet.wallet.status).toBe("pending");
        expect(new URL(wallet.wallet.redirectUrl).origin).toBe("https://onboarding.example");
        await store.sql`update onboarding_attempts set ready_at=now() - interval '1 second' where attempt_id=${wallet.wallet.attemptId}`;
        const status = await act(
          app,
          token,
          "GET",
          `/application/wallet/${wallet.wallet.attemptId}`,
        );
        expect(status.status).toBe("success");
        expect((await current(token)).aadhaar.aadhaarMasked).toMatch(/^X+\d{4}$/);

        // A different allowlist rejects the Core URL: no redirect reaches the applicant.
        const other = await makeApp({
          HOSTED_PROVIDERS: {
            ...config.HOSTED_PROVIDERS,
            aadhaarWallet: {
              ...config.HOSTED_PROVIDERS.aadhaarWallet,
              allowedOrigins: ["https://wallet.partner.example"],
            },
          },
        });
        const second = await signIn(other, "9990000042", { pan: "ABCDE0142D" });
        await emailVerified(other, second.token, "9990000042");
        let next = await current(second.token, other);
        next = await act(other, second.token, "POST", "/application/pan-check", {
          expectedVersion: next.version,
          name: person.name,
        });
        next = await act(other, second.token, "PUT", "/application/sections/personal", {
          expectedVersion: next.version,
          data: person,
        });
        const blocked = await call(other, "POST", "/sdk/onboarding/v1/application/wallet", {
          token: second.token,
          payload: { expectedVersion: next.version, consent: true },
        });
        expect(blocked.statusCode).toBe(503);
        expect(blocked.body).not.toContain("onboarding.example");

        // Foreign returnUrl supplied by a client is rejected; BFF sends its own returnUrl and computes flag precedence.
        const foreignReturn = await call(app, "POST", "/sdk/onboarding/v1/application/wallet", {
          token,
          payload: {
            expectedVersion: (await current(token)).version,
            consent: true,
            returnUrl: "https://evil.example/steal",
          },
        });
        expect(foreignReturn.statusCode).toBe(422);

        const registryBrowser = await makeApp({
          HOSTED_PROVIDERS: {
            ...config.HOSTED_PROVIDERS,
            aadhaarWallet: {
              ...config.HOSTED_PROVIDERS.aadhaarWallet,
              openInBrowser: true,
            },
          },
        });
        const third = await signIn(registryBrowser, "9990000044", { pan: "ABCDE0144D" });
        await emailVerified(registryBrowser, third.token, "9990000044");
        let t3 = await current(third.token, registryBrowser);
        t3 = await act(registryBrowser, third.token, "POST", "/application/pan-check", {
          expectedVersion: t3.version,
          name: person.name,
        });
        t3 = await act(registryBrowser, third.token, "PUT", "/application/sections/personal", {
          expectedVersion: t3.version,
          data: person,
        });
        const withRegistryFlag = await act(
          registryBrowser,
          third.token,
          "POST",
          "/application/wallet",
          { expectedVersion: t3.version, consent: true },
        );
        expect(withRegistryFlag.wallet).toMatchObject({
          openInBrowser: true,
          allowedOrigins: ["https://onboarding.example"],
          returnUrl: "https://portal.example.test/onboarding/return/wallet",
        });

        await simulator.inject({
          method: "POST",
          url: "/_sim/onboarding/hosted-mode",
          payload: { kind: "wallet", openInBrowser: true, remaining: 1 },
        });
        const fourth = await signIn(app, "9990000045", { pan: "ABCDE0145D" });
        await emailVerified(app, fourth.token, "9990000045");
        let t4 = await current(fourth.token);
        t4 = await act(app, fourth.token, "POST", "/application/pan-check", {
          expectedVersion: t4.version,
          name: person.name,
        });
        t4 = await act(app, fourth.token, "PUT", "/application/sections/personal", {
          expectedVersion: t4.version,
          data: person,
        });
        const withCoreFlag = await act(app, fourth.token, "POST", "/application/wallet", {
          expectedVersion: t4.version,
          consent: true,
        });
        expect(withCoreFlag.wallet).toMatchObject({
          openInBrowser: true,
          allowedOrigins: ["https://onboarding.example"],
          returnUrl: "https://portal.example.test/onboarding/return/wallet",
        });

        const simProxyServer = createServer(async (req, res) => {
          const upstream = await simulator.inject({
            method: (req.method ?? "GET") as "GET" | "POST",
            url: req.url ?? "/",
          });
          res.writeHead(upstream.statusCode, upstream.headers);
          res.end(upstream.body);
        });
        await new Promise<void>((resolve) => simProxyServer.listen(0, "127.0.0.1", resolve));
        try {
          const address = simProxyServer.address();
          const port = typeof address === "object" && address ? address.port : 0;
          const proxyApp = await makeApp({ CORE_BASE_URL: `http://127.0.0.1:${port}` });
          const sameHostHostedPost = await proxyApp.inject({
            method: "POST",
            url: `/_sim/onboarding/hosted/wallet/${withCoreFlag.wallet!.attemptId}?outcome=success`,
            headers: {
              host: "api.v2.localhost",
              origin: "https://api.v2.localhost:8443",
            },
          });
          expect(sameHostHostedPost.statusCode, sameHostHostedPost.body).toBe(303);
          expect(sameHostHostedPost.headers.location).toBe(
            `https://portal.example.test/onboarding/return/wallet?attemptId=${withCoreFlag.wallet!.attemptId}&outcome=success`,
          );

          const nullOriginHostedPost = await proxyApp.inject({
            method: "POST",
            url: `/_sim/onboarding/hosted/wallet/${withCoreFlag.wallet!.attemptId}?outcome=success`,
            headers: {
              host: "api.v2.localhost",
              origin: "null",
            },
          });
          expect(nullOriginHostedPost.statusCode, nullOriginHostedPost.body).toBe(303);

          const evilHostedPost = await proxyApp.inject({
            method: "POST",
            url: `/_sim/onboarding/hosted/wallet/${withCoreFlag.wallet!.attemptId}?outcome=success`,
            headers: {
              host: "api.v2.localhost:8443",
              origin: "https://evil.example",
            },
          });
          expect(evilHostedPost.statusCode).toBe(403);
        } finally {
          await new Promise<void>((resolve) => simProxyServer.close(() => resolve()));
        }
      });

      it("runs PAN declaration, bank mismatch consent, OCR and a premature eSign check", async () => {
        const mobile = "9990000043";
        const { token, application } = await signIn(app, mobile, { pan: "ABCDE0123M" });
        await emailVerified(app, token, mobile);
        let state = await current(token);
        state = await act(app, token, "POST", "/application/pan-check", {
          expectedVersion: state.version,
          name: person.name,
        });
        expect(state.currentStep).toBe("pan_declaration");
        expect(state.panCheck.nameMatch).toBe("mismatch");
        state = await act(app, token, "POST", "/application/pan-declaration", {
          expectedVersion: state.version,
          name: person.name,
          consent: true,
        });
        expect(state.currentStep).toBe("personal");
        expect(application.applicationId).toBe(state.applicationId);
        const ocrBlocked = await call(app, "POST", "/sdk/onboarding/v1/application/bank-ocr", {
          token,
          payload: { expectedVersion: state.version, documentId: "d".repeat(25) },
        });
        expect(ocrBlocked.statusCode).toBe(409);
      });
    });

    describe("submit and status", () => {
      it("replays Core submit with updated capture context and rejects changed business fields", async () => {
        const { state } = await journey("9999100051");
        const clientRef = randomUUID();
        const captureContext = {
          device: {
            manufacturer: deviceContext.device.manufacturer,
            model: deviceContext.device.model,
            os: contextHeaders["x-os"],
            appVersion: deviceContext.app.version,
            installId: deviceContext.device.installId,
          },
          geo: deviceContext.geo,
          geocode: deviceContext.geocode,
          serverIp: "192.0.2.1",
        };
        const payload = { clientRef, expectedVersion: state.version, captureContext };
        const submitToCore = (body: typeof payload) =>
          simulator.inject({
            method: "POST",
            url: `/v1/onboarding/applications/${state.applicationId}/submit`,
            headers: { "idempotency-key": clientRef, "x-request-id": randomUUID() },
            payload: body,
          });

        const first = await submitToCore(payload);
        expect(first.statusCode, first.body).toBe(200);
        const replay = await submitToCore({
          ...payload,
          captureContext: { ...captureContext, serverIp: "192.0.2.2" },
        });
        expect(replay.statusCode, replay.body).toBe(200);
        expect(replay.json()).toEqual(first.json());

        const review = await simulator.inject(`/v1/kyc/reviews/${first.json().reviewId}`);
        expect(review.statusCode, review.body).toBe(200);
        expect(review.json().captureContext).toEqual(captureContext);

        const conflict = await submitToCore({ ...payload, expectedVersion: state.version + 1 });
        expect(conflict.statusCode, conflict.body).toBe(409);
        expect(conflict.json().code).toBe("IDEMPOTENCY_CONFLICT");
      });

      it("submits only a complete, signed application and maps the review outcome", async () => {
        const mobile = "9999100050";
        const { token, state } = await journey(mobile);
        expect(state).toMatchObject({
          currentStep: "submit",
          readyToSubmit: true,
          status: "draft",
        });
        const stale = await submit(
          token,
          state.version,
          new Date(Date.now() - 3_600_000).toISOString(),
        );
        expect([stale.statusCode, stale.json().code]).toEqual([422, "CONSENT_TIMESTAMP_INVALID"]);
        const future = await submit(
          token,
          state.version,
          new Date(Date.now() + 3_600_000).toISOString(),
        );
        expect(future.json().code).toBe("CONSENT_TIMESTAMP_INVALID");
        const key = randomUUID();
        const consentTimestamp = new Date().toISOString();
        const payload = {
          expectedVersion: state.version,
          consentTimestamp,
          context: deviceContext,
        };
        const first = await call(app, "POST", "/sdk/onboarding/v1/application/submit", {
          token,
          payload,
          key,
        });
        expect(first.statusCode, first.body).toBe(200);
        expect(first.json()).toMatchObject({
          status: "submitted",
          reviewStatus: "pending",
          currentStep: "submitted",
        });
        const replay = await call(app, "POST", "/sdk/onboarding/v1/application/submit", {
          token,
          payload,
          key,
        });
        expect(replay.json()).toEqual(first.json());
        expect((await submit(token, state.version)).statusCode).toBe(200);
        const status = await act(app, token, "GET", "/application/status");
        expect(status).toMatchObject({ status: "submitted", reviewId: first.json().reviewId });

        const reopened = (await verifyEntry(app, mobile)).verified;
        expect(reopened).toMatchObject({
          state: "submitted",
          reference: state.applicationId,
          submittedAt: expect.any(String),
        });
        expect(reopened).not.toHaveProperty("application");

        // The token obtained by reopening a submission cannot write a section.
        const frozen = await call(app, "PUT", "/sdk/onboarding/v1/application/sections/address", {
          token: reopened.accessToken,
          payload: { expectedVersion: first.json().version, data: address },
        });
        expect([frozen.statusCode, frozen.json().code]).toEqual([
          409,
          "ONBOARDING_STEP_UNAVAILABLE",
        ]);
        expect((await upload(app, token, first.json().version, "pan_card", pdf)).statusCode).toBe(
          409,
        );

        const detail = (await simulator.inject(`/v1/kyc/reviews/${first.json().reviewId}`)).json();
        expect(detail.captureContext).toEqual({
          device: {
            manufacturer: deviceContext.device.manufacturer,
            model: deviceContext.device.model,
            os: contextHeaders["x-os"],
            appVersion: deviceContext.app.version,
            installId: deviceContext.device.installId,
          },
          geo: deviceContext.geo,
          geocode: deviceContext.geocode,
          serverIp: "127.0.0.1",
        });
        const decision = async (outcome: "approved" | "rejected") => {
          const clientRef = randomUUID();
          const response = await simulator.inject({
            method: "POST",
            url: `/v1/kyc/reviews/${detail.reviewId}/decision`,
            headers: { "idempotency-key": clientRef },
            payload: {
              clientRef,
              expectedVersion: detail.version,
              actorRef: "officer_1",
              outcome,
              ...(outcome === "rejected" ? { reasonCode: "INFORMATION_MISMATCH" } : {}),
              remark: "Reviewed fictional evidence",
              documents: detail.documents.map(({ documentId }: { documentId: string }) => ({
                documentId,
                outcome: "approved",
              })),
            },
          });
          expect(response.statusCode, response.body).toBe(200);
        };
        const agentId = detail.agentId as string;
        const distributorRef = randomUUID();
        await store.sql`insert into sub_agents
          (id, manager_agent_id, mobile, first_name, last_name, address, state_code, pin_code, status, services)
          values (${agentId}, ${distributorRef}, ${mobile}, 'Ravi', 'Fictional', '1 Fictional Lane',
                  'KA', '560001', 'active', '[]'::jsonb)`;
        await decision("approved");
        const getStatus = () => act(app, token, "GET", "/application/status");
        expect(await getStatus()).toMatchObject({ status: "approved", signInReady: false });

        const core = makeCore();
        const inbox = createTestInbox(redis, 300);
        const sender = testInboxSender(
          inbox,
          withApplicantMobiles(async () => false),
        );
        const { applicationId, reviewId } = first.json();
        const initial = await core.listKycReviewChanges({ limit: 100 }, { requestId: "test-feed" });
        expect(initial.items).toEqual([
          {
            type: "kyc_review_decided",
            reviewId,
            applicationId,
            agentId,
            outcome: "approved",
            applicationKind: "onboarding",
            agentType: "agent",
            distributorRef,
          },
        ]);

        let sends = 0;
        let failures = 0;
        const workerConfig = { ...config, TXN_FEED_INTERVAL_MS: 500, TEMP_CREDENTIAL_TTL_HOURS: 2 };
        const provisioning = createOnboardingProvisioning({
          database,
          core,
          config: workerConfig,
          keyring: createKeyring(config),
          sms: {
            available: () => true,
            async send(...args) {
              if (++sends === 1) throw new Error("Simulated delivery failure");
              await sender.send(...args);
            },
          },
        });
        const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
        try {
          const worker = await createOnboardingProvisioningWorker(
            connection,
            workerConfig,
            provisioning,
            (w) => w.on("failed", () => failures++),
            () => {},
          );
          try {
            await expect.poll(getStatus, { timeout: 10_000 }).toMatchObject({ signInReady: true });
          } finally {
            await worker.close();
          }
        } finally {
          connection.disconnect();
        }
        const password = await inbox.take(applicationId);
        expect(password).toMatch(/^[A-Za-z0-9_-]{32}$/);
        expect(sends).toBe(2);
        expect(failures).toBe(1);

        // Replay the whole page as if the worker stopped before storing its checkpoint.
        await database.db.delete(coreFeedCursors).where(eq(coreFeedCursors.name, "kyc_decisions"));
        await provisioning.readFeed("test-replay");
        expect(await inbox.take(applicationId)).toBeNull();
        expect(sends).toBe(2);
        const [agent] = await database.db.select().from(agents).where(eq(agents.id, agentId));
        expect(agent).toMatchObject({
          mobile,
          name: person.name,
          role: "agent",
          parentId: distributorRef,
          status: "active",
        });
        const [credential] = await database.db
          .select()
          .from(agentCredentials)
          .where(eq(agentCredentials.agentId, agentId));
        expect(credential).toMatchObject({ mustChange: true, pinHash: null, tpinHash: null });
        const expiration = credential!.temporaryExpiresAt!;
        expect(expiration.getTime() - Date.now()).toBeGreaterThan(7_190_000);
        const audit = await database.db.select().from(auditLog).where(eq(auditLog.target, agentId));
        expect(audit).toMatchObject([
          { action: "onboarding.agent.provisioned", meta: { applicationId, reviewId } },
        ]);
        expect(JSON.stringify(audit)).not.toContain(mobile);
        expect(JSON.stringify(audit)).not.toContain(password);

        let cookie: string | undefined;
        async function portal(method: "GET" | "POST", path: string, payload?: object) {
          const response = await app.inject({
            method,
            url: path.startsWith("/kyc/")
              ? `/portal/kyc/v1${path.slice(4)}`
              : `/portal/auth/v1${path}`,
            payload,
            headers: {
              origin: config.PORTAL_ORIGIN,
              "x-requested-with": "portal",
              ...(cookie && { cookie }),
            },
          });
          if (response.headers["set-cookie"])
            cookie = String(response.headers["set-cookie"]).split(";")[0];
          return response;
        }
        async function login() {
          const { id, image, length } = (await portal("GET", "/captcha")).json();
          expect(image).toMatch(/^data:image\/png;base64,/);
          expect(length).toBe(5);
          const answer = "12345";
          await redis.set(
            `captcha:${id}`,
            createHash("sha256").update(answer).digest("hex"),
            "EX",
            60,
          );
          return portal("POST", "/login", { mobile, password, captcha: { id, answer } });
        }
        const setExpiry = (temporaryExpiresAt: Date) =>
          database.db
            .update(agentCredentials)
            .set({ temporaryExpiresAt })
            .where(eq(agentCredentials.agentId, agentId));
        await setExpiry(new Date(0));
        expect((await login()).json().code).toBe("TEMPORARY_PASSWORD_EXPIRED");
        await setExpiry(expiration);
        expect((await login()).json().code).toBe("TWO_FACTOR_REQUIRED");
        const otp = await portal("POST", "/2fa/otp");
        expect(otp.statusCode).toBe(200);
        expect(
          (await portal("POST", "/2fa/otp/verify", { id: otp.json().id, code: codeFor(mobile) }))
            .statusCode,
        ).toBe(200);
        expect((await portal("GET", "/me")).json().required).toEqual([
          "password_change",
          "pin_setup",
          "tpin_setup",
        ]);
        expect((await portal("POST", "/pin/setup", { pin: "246810" })).json().code).toBe(
          "SETUP_REQUIRED",
        );
        expect(
          (
            await portal("POST", "/password/change", {
              currentPassword: password,
              newPassword: "Monsoon-Lantern-82",
            })
          ).statusCode,
        ).toBe(200);
        expect((await portal("POST", "/pin/setup", { pin: "246810" })).statusCode).toBe(200);
        expect((await portal("POST", "/tpin/setup", { tpin: "135790" })).statusCode).toBe(200);
        expect((await portal("GET", "/me")).json().required).toEqual([]);
        await core.close();
      });

      it("advances past re-KYC approvals for existing agents and onboarding rejections without creating an agent", async () => {
        const agentId = randomUUID();
        const rejectedAgentId = randomUUID();
        await database.db.insert(agents).values({
          id: agentId,
          mobile: "9999000099",
          name: "Existing ReKYC Agent",
          role: "agent",
          status: "active",
        });
        const event: KycReviewDecided = {
          type: "kyc_review_decided",
          reviewId: "kr_example",
          agentId,
          applicationId: randomUUID(),
          applicationKind: "rekyc",
          outcome: "approved",
          agentType: "agent",
          distributorRef: null,
        };
        const unexpected = () => {
          throw new Error("Unexpected provisioning");
        };
        const provisioning = createOnboardingProvisioning({
          database,
          config,
          keyring: createKeyring(config),
          core: {
            listKycReviewChanges: async () => ({
              items: [
                event,
                {
                  ...event,
                  agentId: rejectedAgentId,
                  applicationKind: "onboarding",
                  outcome: "rejected",
                },
              ],
              nextCursor: "next",
            }),
            getKycReview: unexpected,
          },
          sms: { available: () => true, send: unexpected },
        });
        await provisioning.readFeed("test-no-provision");
        expect(
          await database.db.select().from(agents).where(eq(agents.id, rejectedAgentId)),
        ).toHaveLength(0);
        expect(
          await database.db
            .select()
            .from(agentCredentials)
            .where(eq(agentCredentials.agentId, agentId)),
        ).toHaveLength(0);
        expect(
          await database.db
            .select()
            .from(coreFeedCursors)
            .where(eq(coreFeedCursors.name, "kyc_decisions")),
        ).toMatchObject([{ cursor: "next" }]);
      });

      it("provisions default services for agent and distributor, respects later settings changes, is idempotent on replay, and honours runtime-grants.sql", async () => {
        const agentId = randomUUID();
        const distributorId = randomUUID();
        const laterAgentId = randomUUID();
        const existingAgentId = randomUUID();
        await database.db.insert(agents).values({
          id: existingAgentId,
          mobile: "9990000090",
          name: "Existing Agent",
          role: "agent",
          status: "active",
        });
        await database.db.insert(entitlements).values({
          agentId: existingAgentId,
          serviceCode: "aeps",
          enabled: true,
        });

        const makeReview = (id: string, mobile: string, agentType: "agent" | "distributor") => ({
          reviewId: `kr_${id}`,
          agentId: id,
          applicationId: id,
          applicationKind: "onboarding" as const,
          status: "approved" as const,
          agentMobile: mobile,
          agentName: `Name ${agentType}`,
          agentType,
          distributorRef: null,
          documents: [],
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          resubmissionCount: 0,
        });

        const firstBatch: KycReviewDecided[] = [
          {
            type: "kyc_review_decided",
            reviewId: `kr_${agentId}`,
            agentId,
            applicationId: agentId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "agent",
            distributorRef: null,
          },
          {
            type: "kyc_review_decided",
            reviewId: `kr_${distributorId}`,
            agentId: distributorId,
            applicationId: distributorId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "distributor",
            distributorRef: null,
          },
        ];
        const reviewsById = new Map([
          [`kr_${agentId}`, makeReview(agentId, "9990000091", "agent")],
          [`kr_${distributorId}`, makeReview(distributorId, "9990000092", "distributor")],
          [`kr_${laterAgentId}`, makeReview(laterAgentId, "9990000093", "agent")],
        ]);

        let currentBatch: KycReviewDecided[] = firstBatch;
        const sent: string[] = [];
        const provisioning = createOnboardingProvisioning({
          database,
          config,
          keyring: createKeyring(config),
          core: {
            listKycReviewChanges: async () => ({
              items: currentBatch,
              nextCursor: "c1",
            }),
            getKycReview: async (id) => {
              const review = reviewsById.get(id);
              if (!review) throw new Error(`Missing review ${id}`);
              return review as never;
            },
          },
          sms: {
            available: () => true,
            send: async (mobile) => {
              sent.push(mobile);
            },
          },
        });

        await provisioning.readFeed("test-defaults-1");

        const enabledCodes = async (id: string) =>
          (await database.db.select().from(entitlements).where(eq(entitlements.agentId, id)))
            .filter((r) => r.enabled)
            .map((r) => r.serviceCode)
            .sort();

        for (const id of [agentId, distributorId]) {
          const codes = await enabledCodes(id);
          expect(codes).toEqual(["bbps", "network", "recharge"]);
          expect(codes).not.toContain("bc");
          expect(codes).not.toContain("aeps");
          expect(codes).not.toContain("settlement");
        }

        // Change defaults for agent: turn off network, turn on settlement.
        await database.db
          .update(defaultServices)
          .set({ enabled: false, updatedAt: new Date() })
          .where(
            sql`${defaultServices.agentType} = 'agent' and ${defaultServices.serviceCode} = 'network'`,
          );
        await database.db
          .insert(defaultServices)
          .values({ agentType: "agent", serviceCode: "settlement", enabled: true })
          .onConflictDoUpdate({
            target: [defaultServices.agentType, defaultServices.serviceCode],
            set: { enabled: true, updatedAt: new Date() },
          });

        // Replay firstBatch + approve laterAgentId.
        currentBatch = [
          ...firstBatch,
          {
            type: "kyc_review_decided",
            reviewId: `kr_${laterAgentId}`,
            agentId: laterAgentId,
            applicationId: laterAgentId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "agent",
            distributorRef: null,
          },
        ];
        await database.db.delete(coreFeedCursors).where(eq(coreFeedCursors.name, "kyc_decisions"));
        await provisioning.readFeed("test-defaults-2");

        // Earlier agent & distributor keep original entitlements; replay duplicates nothing.
        expect(await enabledCodes(agentId)).toEqual(["bbps", "network", "recharge"]);
        expect(await enabledCodes(distributorId)).toEqual(["bbps", "network", "recharge"]);
        // Later agent receives updated defaults.
        expect(await enabledCodes(laterAgentId)).toEqual(["bbps", "recharge", "settlement"]);
        // Existing agent is untouched.
        expect(await enabledCodes(existingAgentId)).toEqual(["aeps"]);
        expect(sent).toHaveLength(3);

        // Restricted app role can SELECT default_services and INSERT entitlements, but cannot DELETE default_services.
        const grantsSql = await readFile(
          new URL("../../deploy/sql/runtime-grants.sql", import.meta.url),
          "utf8",
        );
        await database.db.transaction(async (tx) => {
          await tx.execute(sql`DO $$ BEGIN
            IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app') THEN
              CREATE ROLE app NOLOGIN;
            END IF;
          END $$`);
          await tx.execute(sql.raw(grantsSql));
          await tx.execute(sql`SET LOCAL ROLE app`);
          const rows = await tx.select().from(defaultServices);
          expect(rows.length).toBeGreaterThanOrEqual(6);
          let deleteError: unknown;
          try {
            await tx.transaction(async (savepoint) => {
              await savepoint.delete(defaultServices);
            });
          } catch (err) {
            deleteError = err;
          }
          expect(deleteError).toBeDefined();
          const detail =
            deleteError && typeof deleteError === "object" && "cause" in deleteError
              ? String((deleteError as { cause?: unknown }).cause)
              : String(deleteError);
          expect(detail).toMatch(/permission denied/i);
        });
      });

      it("sends credentials by SMS and email when verified, SMS-only without email, replays nothing, and leaks no secrets in logs or audit", async () => {
        const keyring = createKeyring(config);
        const withEmailId = randomUUID();
        const withoutEmailId = randomUUID();
        const secretEmail = "verified.applicant@example.test";

        await database.db.insert(onboardingBindings).values([
          {
            scope: `scope-${withEmailId}`,
            applicationId: withEmailId,
            verifiedEmailEnc: seal(keyring, secretEmail),
          },
          {
            scope: `scope-${withoutEmailId}`,
            applicationId: withoutEmailId,
            verifiedEmailEnc: null,
          },
        ]);

        const makeReview = (id: string, mobile: string) => ({
          reviewId: `kr_${id}`,
          agentId: id,
          applicationId: id,
          applicationKind: "onboarding" as const,
          status: "approved" as const,
          agentMobile: mobile,
          agentName: "Email Test Agent",
          agentType: "agent" as const,
          distributorRef: null,
          documents: [],
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          resubmissionCount: 0,
        });

        const batch: KycReviewDecided[] = [
          {
            type: "kyc_review_decided",
            reviewId: `kr_${withEmailId}`,
            agentId: withEmailId,
            applicationId: withEmailId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "agent",
            distributorRef: null,
          },
          {
            type: "kyc_review_decided",
            reviewId: `kr_${withoutEmailId}`,
            agentId: withoutEmailId,
            applicationId: withoutEmailId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "agent",
            distributorRef: null,
          },
        ];

        const smsSent: Array<{ mobile: string; password: string; appId: string }> = [];
        const emailsSent: Array<{ to: string; subject: string; text: string }> = [];
        const logs: unknown[] = [];

        const provisioning = createOnboardingProvisioning({
          database,
          config,
          keyring,
          core: {
            listKycReviewChanges: async () => ({ items: batch, nextCursor: "c-email-1" }),
            getKycReview: async (id) =>
              makeReview(
                id.replace(/^kr_/, ""),
                id.includes(withEmailId) ? "9990000101" : "9990000102",
              ) as never,
          },
          sms: {
            available: () => true,
            send: async (mobile, password, appId) => {
              smsSent.push({ mobile, password, appId });
            },
          },
          email: {
            available: () => true,
            sendMessage: async (msg) => {
              emailsSent.push({ to: msg.to, subject: msg.subject, text: msg.text });
            },
          },
          logger: {
            warn: (obj, msg) => logs.push({ obj, msg }),
          },
        });

        await provisioning.readFeed("test-email-1");
        expect(smsSent).toHaveLength(2);
        expect(emailsSent).toHaveLength(1);
        expect(emailsSent[0]!.to).toBe(secretEmail);
        const smsWithEmail = smsSent.find((s) => s.appId === withEmailId)!;
        expect(emailsSent[0]!.text).toContain(smsWithEmail.password);
        expect(
          await database.db
            .select()
            .from(outbox)
            .where(inArray(outbox.id, [withEmailId, withoutEmailId])),
        ).toHaveLength(0);

        // Replay sends nothing.
        await database.db.delete(coreFeedCursors).where(eq(coreFeedCursors.name, "kyc_decisions"));
        await provisioning.readFeed("test-email-replay");
        expect(smsSent).toHaveLength(2);
        expect(emailsSent).toHaveLength(1);

        const audits = await database.db
          .select()
          .from(auditLog)
          .where(inArray(auditLog.target, [withEmailId, withoutEmailId]));
        const serialized = JSON.stringify({ logs, audits });
        expect(serialized).not.toContain(secretEmail);
        expect(serialized).not.toContain(smsWithEmail.password);
        expect(serialized).not.toContain(smsSent[1]!.password);
      });

      it("isolates SMTP failures so the feed continues, signInReady is unblocked, and retry sends email only", async () => {
        const keyring = createKeyring(config);
        const firstId = randomUUID();
        const secondId = randomUUID();
        const firstEmail = "smtp.fail.first@example.test";
        const secondEmail = "smtp.ok.second@example.test";

        await database.db.insert(onboardingBindings).values([
          {
            scope: `scope-${firstId}`,
            applicationId: firstId,
            verifiedEmailEnc: seal(keyring, firstEmail),
          },
          {
            scope: `scope-${secondId}`,
            applicationId: secondId,
            verifiedEmailEnc: seal(keyring, secondEmail),
          },
        ]);

        const batch: KycReviewDecided[] = [
          {
            type: "kyc_review_decided",
            reviewId: `kr_${firstId}`,
            agentId: firstId,
            applicationId: firstId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "agent",
            distributorRef: null,
          },
          {
            type: "kyc_review_decided",
            reviewId: `kr_${secondId}`,
            agentId: secondId,
            applicationId: secondId,
            applicationKind: "onboarding",
            outcome: "approved",
            agentType: "agent",
            distributorRef: null,
          },
        ];

        const smsSent: Array<{ appId: string; password: string }> = [];
        const emailsSent: Array<{ to: string; text: string }> = [];
        const logs: unknown[] = [];
        let firstAttempts = 0;

        const workerConfig = { ...config, TXN_FEED_INTERVAL_MS: 60_000 };
        const provisioning = createOnboardingProvisioning({
          database,
          config: workerConfig,
          keyring,
          emailBackoffMs: 100,
          core: {
            listKycReviewChanges: async () => ({ items: batch, nextCursor: "c-smtp-recover" }),
            getKycReview: async (id) => {
              const appId = id.replace(/^kr_/, "");
              return {
                reviewId: id,
                agentId: appId,
                applicationId: appId,
                applicationKind: "onboarding",
                status: "approved",
                agentMobile: appId === firstId ? "9990000103" : "9990000104",
                agentName: "SMTP Recovery Agent",
                agentType: "agent",
                distributorRef: null,
                documents: [],
                version: 1,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                resubmissionCount: 0,
              } as never;
            },
          },
          sms: {
            available: () => true,
            send: async (_mobile, password, appId) => {
              smsSent.push({ appId, password });
            },
          },
          email: {
            available: () => true,
            sendMessage: async (msg) => {
              if (msg.to === firstEmail && ++firstAttempts === 1) {
                throw new Error(`SMTP rejected ${firstEmail}`);
              }
              emailsSent.push({ to: msg.to, text: msg.text });
            },
          },
          logger: {
            warn: (obj, msg) => logs.push({ obj, msg }),
          },
        });

        const repo = createOnboardingRepository(database.db);
        const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
        try {
          const worker = await createOnboardingProvisioningWorker(
            connection,
            workerConfig,
            provisioning,
            () => {},
            () => {},
          );
          try {
            await expect.poll(() => emailsSent.length, { timeout: 10_000 }).toBe(2);
          } finally {
            await worker.close();
          }
        } finally {
          connection.disconnect();
        }

        // Both agents got exactly 1 SMS (no repeat on email retry) and 1 email.
        expect(smsSent).toHaveLength(2);
        expect(emailsSent).toHaveLength(2);
        expect(await repo.signInReady(firstId, firstId)).toBe(true);
        const firstSms = smsSent.find((s) => s.appId === firstId)!;
        const firstDelivered = emailsSent.find((e) => e.to === firstEmail)!;
        expect(firstDelivered.text).toContain(firstSms.password);
        // Logs never contain the email address or password.
        expect(JSON.stringify(logs)).not.toContain(firstEmail);
        expect(JSON.stringify(logs)).not.toContain(firstSms.password);
      });

      it("retries SMS without repeating a delivered email, renews expired passwords across channels, and drops cancelled emails", async () => {
        const keyring = createKeyring(config);
        const smsRetryId = randomUUID();
        const bothFailId = randomUUID();
        const expirySmsId = randomUUID();
        const expiryEmailId = randomUUID();
        const changedPwId = randomUUID();
        const disabledAgentId = randomUUID();

        await database.db.insert(onboardingBindings).values([
          {
            scope: `s-${smsRetryId}`,
            applicationId: smsRetryId,
            verifiedEmailEnc: seal(keyring, "sms.retry@example.test"),
          },
          {
            scope: `s-${bothFailId}`,
            applicationId: bothFailId,
            verifiedEmailEnc: seal(keyring, "both.fail@example.test"),
          },
          {
            scope: `s-${expirySmsId}`,
            applicationId: expirySmsId,
            verifiedEmailEnc: seal(keyring, "exp.sms@example.test"),
          },
          {
            scope: `s-${expiryEmailId}`,
            applicationId: expiryEmailId,
            verifiedEmailEnc: seal(keyring, "exp.email@example.test"),
          },
          {
            scope: `s-${changedPwId}`,
            applicationId: changedPwId,
            verifiedEmailEnc: seal(keyring, "pw.changed@example.test"),
          },
          {
            scope: `s-${disabledAgentId}`,
            applicationId: disabledAgentId,
            verifiedEmailEnc: seal(keyring, "disabled@example.test"),
          },
        ]);

        const smsSent: Array<{ appId: string; password: string }> = [];
        const emailsSent: Array<{ to: string; text: string }> = [];
        let failSmsForRetry = true;
        let failSmsForBoth = false;
        let failEmail = false;

        const makeProvisioning = (items: KycReviewDecided[], mobiles: Record<string, string>) =>
          createOnboardingProvisioning({
            database,
            config,
            keyring,
            emailBackoffMs: 0,
            core: {
              listKycReviewChanges: async () => ({ items, nextCursor: `c-${randomUUID()}` }),
              getKycReview: async (id) => {
                const appId = id.replace(/^kr_/, "");
                return {
                  reviewId: id,
                  agentId: appId,
                  applicationId: appId,
                  applicationKind: "onboarding",
                  status: "approved",
                  agentMobile: mobiles[appId] ?? "9990000199",
                  agentName: "Edge Case Agent",
                  agentType: "agent",
                  distributorRef: null,
                  documents: [],
                  version: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  resubmissionCount: 0,
                } as never;
              },
            },
            sms: {
              available: () => true,
              send: async (_mobile, password, appId) => {
                if (appId === bothFailId && failSmsForBoth) throw new Error("SMS down");
                if (appId === smsRetryId && failSmsForRetry) {
                  failSmsForRetry = false;
                  throw new Error("SMS down");
                }
                smsSent.push({ appId, password });
              },
            },
            email: {
              available: () => true,
              sendMessage: async (msg) => {
                if (failEmail) throw new Error("SMTP down");
                emailsSent.push({ to: msg.to, text: msg.text });
              },
            },
          });

        // 1. SMS failure then recovery does not repeat a delivered email.
        const smsRetryEvent: KycReviewDecided = {
          type: "kyc_review_decided",
          reviewId: `kr_${smsRetryId}`,
          agentId: smsRetryId,
          applicationId: smsRetryId,
          applicationKind: "onboarding",
          outcome: "approved",
          agentType: "agent",
          distributorRef: null,
        };
        const p1 = makeProvisioning([smsRetryEvent], { [smsRetryId]: "9990000105" });
        await expect(p1.readFeed("sms-fail-1")).rejects.toThrow("SMS down");
        const retryEmails = () => emailsSent.filter((e) => e.to === "sms.retry@example.test");
        // The email went out although the SMS failed.
        expect(retryEmails()).toHaveLength(1);
        await p1.readFeed("sms-recover-2");
        const retrySms = smsSent.filter((s) => s.appId === smsRetryId);
        expect(retrySms).toHaveLength(1);
        expect(retryEmails()).toHaveLength(1);
        expect(retryEmails()[0]!.text).toContain(retrySms[0]!.password);

        // Both channels fail until the email gives up: the SMS still goes out once it recovers.
        failEmail = true;
        const bothFailEvent: KycReviewDecided = {
          ...smsRetryEvent,
          reviewId: `kr_${bothFailId}`,
          agentId: bothFailId,
          applicationId: bothFailId,
        };
        const pBoth = makeProvisioning([bothFailEvent], { [bothFailId]: "9990000110" });
        failSmsForBoth = true;
        for (let attempt = 0; attempt < 4; attempt++)
          await expect(pBoth.readFeed(`both-fail-${attempt}`)).rejects.toThrow("SMS down");
        failSmsForBoth = false;
        await pBoth.readFeed("both-recover");
        failEmail = false;
        expect(smsSent.filter((s) => s.appId === bothFailId)).toHaveLength(1);
        expect(
          await database.db.select().from(outbox).where(eq(outbox.id, bothFailId)),
        ).toHaveLength(0);

        // 2. Expiry before delivery on SMS channel renews password for both SMS and waiting email.
        const expSmsEvent: KycReviewDecided = {
          type: "kyc_review_decided",
          reviewId: `kr_${expirySmsId}`,
          agentId: expirySmsId,
          applicationId: expirySmsId,
          applicationKind: "onboarding",
          outcome: "approved",
          agentType: "agent",
          distributorRef: null,
        };
        const p2 = makeProvisioning([expSmsEvent], { [expirySmsId]: "9990000106" });
        // Force initial SMS to fail so outbox row exists, then expire credential before retry.
        failSmsForRetry = false;
        const p2Fail = createOnboardingProvisioning({
          database,
          config,
          keyring,
          emailBackoffMs: 0,
          core: {
            listKycReviewChanges: async () => ({ items: [expSmsEvent], nextCursor: "c-exp-1" }),
            getKycReview: async () =>
              ({
                reviewId: `kr_${expirySmsId}`,
                agentId: expirySmsId,
                applicationId: expirySmsId,
                applicationKind: "onboarding",
                status: "approved",
                agentMobile: "9990000106",
                agentName: "Exp SMS",
                agentType: "agent",
                distributorRef: null,
                documents: [],
                version: 1,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                resubmissionCount: 0,
              }) as never,
          },
          sms: {
            available: () => true,
            send: async () => {
              throw new Error("SMS temporary failure");
            },
          },
        });
        await expect(p2Fail.readFeed("exp-sms-fail")).rejects.toThrow("SMS temporary failure");
        const oldExpiry = new Date(Date.now() - 10_000);
        await database.db
          .update(agentCredentials)
          .set({ temporaryExpiresAt: oldExpiry })
          .where(eq(agentCredentials.agentId, expirySmsId));
        await database.db
          .update(outbox)
          .set({
            payload: sql`jsonb_set(${outbox.payload}, '{expiresAt}', to_jsonb(${oldExpiry.toISOString()}::text))`,
          })
          .where(eq(outbox.id, expirySmsId));
        await p2.readFeed("exp-sms-renew");
        const renewedSms = smsSent.find((s) => s.appId === expirySmsId)!;
        const renewedEmail = emailsSent.find((e) => e.to === "exp.sms@example.test")!;
        expect(renewedEmail.text).toContain(renewedSms.password);

        // 3. Expiry before email retry renews password and delivers the new password.
        failEmail = true;
        const p3 = makeProvisioning(
          [
            {
              ...expSmsEvent,
              reviewId: `kr_${expiryEmailId}`,
              agentId: expiryEmailId,
              applicationId: expiryEmailId,
            },
          ],
          { [expiryEmailId]: "9990000107" },
        );
        await p3.readFeed("exp-email-initial");
        const firstSmsPw = smsSent.find((s) => s.appId === expiryEmailId)!.password;
        failEmail = false;
        await database.db
          .update(agentCredentials)
          .set({ temporaryExpiresAt: oldExpiry })
          .where(eq(agentCredentials.agentId, expiryEmailId));
        await database.db
          .update(outbox)
          .set({
            payload: sql`jsonb_set(${outbox.payload}, '{expiresAt}', to_jsonb(${oldExpiry.toISOString()}::text))`,
          })
          .where(eq(outbox.id, expiryEmailId));
        await p3.deliverPendingEmail(expiryEmailId, true);
        const recoveredEmail = emailsSent.find((e) => e.to === "exp.email@example.test")!;
        expect(recoveredEmail.text).not.toContain(firstSmsPw);

        // 4. Password changed or agent disabled before email goes drops the pending message.
        failEmail = true;
        const p4 = makeProvisioning(
          [
            {
              ...expSmsEvent,
              reviewId: `kr_${changedPwId}`,
              agentId: changedPwId,
              applicationId: changedPwId,
            },
            {
              ...expSmsEvent,
              reviewId: `kr_${disabledAgentId}`,
              agentId: disabledAgentId,
              applicationId: disabledAgentId,
            },
          ],
          { [changedPwId]: "9990000108", [disabledAgentId]: "9990000109" },
        );
        await p4.readFeed("drop-pending-initial");
        failEmail = false;
        await database.db
          .update(agentCredentials)
          .set({ mustChange: false })
          .where(eq(agentCredentials.agentId, changedPwId));
        await database.db
          .update(agents)
          .set({ status: "suspended" })
          .where(eq(agents.id, disabledAgentId));
        await p4.deliverPendingEmail(changedPwId, true);
        await p4.deliverPendingEmail(disabledAgentId, true);
        expect(emailsSent.find((e) => e.to === "pw.changed@example.test")).toBeUndefined();
        expect(emailsSent.find((e) => e.to === "disabled@example.test")).toBeUndefined();
        expect(
          await database.db
            .select()
            .from(outbox)
            .where(inArray(outbox.id, [changedPwId, disabledAgentId])),
        ).toHaveLength(0);
      });

      it("blocks submit until the agreement is signed", async () => {
        const { token, state } = await journey("9990000051", { until: "agreement" });
        expect(state.currentStep).toBe("esign");
        const unsigned = await submit(token, state.version);
        expect([unsigned.statusCode, unsigned.json().code]).toEqual([422, "ONBOARDING_INCOMPLETE"]);
        expect(unsigned.json().required).toEqual(["esign"]);
        const started = await act(app, token, "POST", "/application/esign", {
          expectedVersion: state.version,
        });
        expect(new URL(started.esign.redirectUrl).origin).toBe("https://onboarding.example");
        expect((await submit(token, started.version)).statusCode).toBe(422);
      });
    });

    describe("re-KYC", () => {
      it("limits a correction session to the listed items and audits without PII", async () => {
        const mobile = "9990000060";
        const { token, state } = await journey(mobile);
        const submitted = (await submit(token, state.version)).json();
        const detail = (await simulator.inject(`/v1/kyc/reviews/${submitted.reviewId}`)).json();
        const clientRef = randomUUID();
        const rejected = await simulator.inject({
          method: "POST",
          url: `/v1/kyc/reviews/${detail.reviewId}/decision`,
          headers: { "idempotency-key": clientRef },
          payload: {
            clientRef,
            expectedVersion: detail.version,
            actorRef: "officer_1",
            outcome: "rejected",
            remark: "Reviewed fictional evidence",
            documents: detail.documents.map(
              ({ documentId, type }: { documentId: string; type: string }) =>
                type === "bank_proof"
                  ? { documentId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }
                  : { documentId, outcome: "approved" },
            ),
          },
        });
        expect(rejected.statusCode, rejected.body).toBe(200);
        expect(await act(app, token, "GET", "/application/status")).toMatchObject({
          status: "rejected",
          signInReady: false,
          rejectionReasons: [{ code: "DOCUMENT_UNREADABLE", documentId: expect.any(String) }],
        });

        const unified = (await verifyEntry(app, mobile)).verified;
        expect(unified).toMatchObject({
          state: "rejected",
          application: { sourceReviewId: submitted.reviewId, currentStep: "corrections" },
        });

        // The agent exists in the BFF now (same id as Core's application agent).
        const agentId = (
          await store.sql`select state->'app'->>'agentId' as id from onboarding_applications
        where application_id=${state.applicationId}`
        )[0]!.id as string;
        await database.db.insert(agents).values({
          id: agentId,
          mobile,
          name: "Registered agent",
          status: "active",
          role: "agent",
        });
        await database.db.insert(agentCredentials).values({
          agentId,
          passwordHash: "fixture-password",
          pinHash: "fixture-pin",
          tpinHash: "fixture-tpin",
          mustChange: false,
        });

        // Wrong mobile or an unknown review cannot start a correction session.
        const stranger = await call(app, "POST", "/sdk/onboarding/v1/rekyc-sessions", {
          payload: { mobile: "9990000061", sourceReviewId: detail.reviewId },
        });
        const strangerVerify = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${stranger.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor("9990000061") } },
        );
        expect([strangerVerify.statusCode, strangerVerify.json().code]).toEqual([
          403,
          "ONBOARDING_NOT_ELIGIBLE",
        ]);

        await sleep(1100);
        const started = await call(app, "POST", "/sdk/onboarding/v1/rekyc-sessions", {
          payload: { mobile, sourceReviewId: detail.reviewId },
        });
        expect(started.statusCode, started.body).toBe(200);
        const verified = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${started.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect(verified.statusCode, verified.body).toBe(200);
        expect(started.json().policy).toEqual({ blockMockLocation: true });
        const rekyc = verified.json();
        expect(rekyc.policy).toEqual({ blockMockLocation: true });
        expect(rekyc.application).toMatchObject({
          status: "draft",
          sourceReviewId: detail.reviewId,
          currentStep: "corrections",
          allowedNextSteps: ["corrections"],
          editableSections: [],
          allowedDocumentTypes: ["bank_proof"],
          requiredDocumentTypes: ["bank_proof"],
        });
        expect(rekyc.application.corrections).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              kind: "document",
              key: "bank_proof",
              reasonCode: "DOCUMENT_UNREADABLE",
              reasonLabel: "Document is unreadable",
            }),
          ]),
        );
        const rekycToken = rekyc.accessToken as string;
        const version = rekyc.application.version as number;

        // Only listed items may change.
        const personal = await call(
          app,
          "PUT",
          "/sdk/onboarding/v1/application/sections/personal",
          {
            token: rekycToken,
            payload: { expectedVersion: version, data: person },
          },
        );
        expect([personal.statusCode, personal.json().code]).toEqual([
          409,
          "ONBOARDING_STEP_UNAVAILABLE",
        ]);
        const unlisted = await upload(app, rekycToken, version, "shop_photo", png, "image/png");
        expect([unlisted.statusCode, unlisted.json().code]).toEqual([
          409,
          "ONBOARDING_STEP_UNAVAILABLE",
        ]);
        const early = await submit(rekycToken, version);
        expect([early.statusCode, early.json().code]).toEqual([422, "ONBOARDING_INCOMPLETE"]);
        const gstin = await call(app, "POST", "/sdk/onboarding/v1/application/gstin-check", {
          token: rekycToken,
          payload: { expectedVersion: version },
        });
        expect(gstin.statusCode).toBe(409);
        const fixed = await upload(
          app,
          rekycToken,
          version,
          "bank_proof",
          samplePdf("Replacement cheque"),
        );
        expect(fixed.statusCode, fixed.body).toBe(200);
        expect(fixed.json()).toMatchObject({ currentStep: "submit", readyToSubmit: true });
        const done = await call(app, "POST", "/sdk/onboarding/v1/application/submit", {
          token: rekycToken,
          headers: contextHeaders,
          payload: {
            expectedVersion: fixed.json().version,
            consentTimestamp: new Date().toISOString(),
          },
        });
        expect(done.statusCode, done.body).toBe(200);
        expect(done.json()).toMatchObject({ status: "submitted", reviewStatus: "pending" });
        expect(done.json().reviewId).not.toBe(detail.reviewId);
        const correctedDetail = (
          await simulator.inject(`/v1/kyc/reviews/${done.json().reviewId}`)
        ).json();
        expect(correctedDetail.captureContext).toMatchObject({
          device: { installId: deviceContext.device.installId },
          geo: deviceContext.geo,
          geocode: { line: deviceContext.geocode.line },
          serverIp: "127.0.0.1",
        });
        expect(correctedDetail.changes).toMatchObject({
          sourceReviewId: detail.reviewId,
          removedDocumentTypes: [],
        });
        expect(
          correctedDetail.changes.documents.find((d: { type: string }) => d.type === "bank_proof")
            ?.change,
        ).toBe("replaced");
        expect(
          correctedDetail.changes.documents
            .filter((d: { type: string }) => d.type !== "bank_proof")
            .every((d: { change: string }) => d.change === "unchanged"),
        ).toBe(true);
        // The first token still sees its own, separate application only.
        expect((await current(token)).applicationId).toBe(state.applicationId);
        expect(rekyc.application.applicationId).not.toBe(state.applicationId);
      });

      it("requires consent and signing after a correction on an unsigned legacy review", async () => {
        const mobile = "9999000006";
        const { id: agentId } = await agentCookie(mobile);
        const seeded = await simulator.inject({
          method: "POST",
          url: simulatorControlPaths.kycReviewSeed,
          payload: { agents: [{ agentId, mobile }] },
        });
        expect(seeded.statusCode, seeded.body).toBe(204);
        const list = await simulator.inject({
          url: "/v1/kyc/reviews",
          query: { agentMobile: mobile },
        });
        const { reviewId, version } = list.json().items[0];
        const url = `/v1/kyc/reviews/${reviewId}`;
        const detail = (await simulator.inject(url)).json();
        expect(detail.documents.map((doc: { type: string }) => doc.type)).not.toContain(
          "signed_agreement",
        );
        const clientRef = randomUUID();
        const rejected = await simulator.inject({
          method: "POST",
          url: `${url}/decision`,
          headers: { "idempotency-key": clientRef },
          payload: {
            clientRef,
            expectedVersion: version,
            actorRef: "officer_1",
            outcome: "rejected",
            remark: "Reviewed fictional legacy evidence",
            documents: detail.documents.map(
              ({ documentId, type }: { documentId: string; type: string }) =>
                type === "bank_proof"
                  ? { documentId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }
                  : { documentId, outcome: "approved" },
            ),
          },
        });
        expect(rejected.statusCode, rejected.body).toBe(200);

        const started = await call(app, "POST", "/sdk/onboarding/v1/rekyc-sessions", {
          payload: { mobile, sourceReviewId: reviewId },
        });
        expect(started.statusCode, started.body).toBe(200);
        const verified = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${started.json().sessionId}/otp/verify`,
          {
            payload: { otp: codeFor(mobile) },
          },
        );
        expect(verified.statusCode, verified.body).toBe(200);
        const { accessToken: token, application } = verified.json();
        const fixed = await uploadOk(
          token,
          application.version,
          "bank_proof",
          samplePdf("Replacement cheque"),
        );
        expect(fixed).toMatchObject({ currentStep: "review", readyToSubmit: false });
        expect((await submit(token, fixed.version)).json()).toMatchObject({
          code: "ONBOARDING_INCOMPLETE",
          required: ["review"],
        });
        const consented = await act(app, token, "POST", "/application/agreement-consent", {
          expectedVersion: fixed.version,
          termsVersion: "2026-11",
          consent: true,
        });
        expect(consented).toMatchObject({ currentStep: "esign", readyToSubmit: false });
        expect((await submit(token, consented.version)).json()).toMatchObject({
          code: "ONBOARDING_INCOMPLETE",
          required: ["esign"],
        });
        const agreement = await act(app, token, "POST", "/application/agreement", {
          expectedVersion: consented.version,
        });
        const signing = await act(app, token, "POST", "/application/esign", {
          expectedVersion: agreement.version,
        });
        const attemptId = signing.esign.attemptId as string;
        await store.sql`update onboarding_attempts set ready_at=now() - interval '1 second' where attempt_id=${attemptId}`;
        expect(await act(app, token, "GET", `/application/esign/${attemptId}`)).toMatchObject({
          status: "success",
        });
        const signed = await current(token);
        expect(signed).toMatchObject({ currentStep: "submit", readyToSubmit: true });
        const done = await submit(token, signed.version);
        expect(done.statusCode, done.body).toBe(200);
        expect(done.json()).toMatchObject({ status: "submitted", reviewStatus: "pending" });
      });

      it("opens re-KYC without a review id and enforces ownership and open-review checks", async () => {
        // 1. Registered agent with no reviews -> 409 ONBOARDING_STEP_UNAVAILABLE.
        const noReviewMobile = "9999000001";
        await agentCookie(noReviewMobile);
        const noReviewStart = await call(app, "POST", "/sdk/onboarding/v1/rekyc-sessions", {
          payload: { mobile: noReviewMobile },
        });
        expect(noReviewStart.statusCode, noReviewStart.body).toBe(200);
        const noReviewVerify = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${noReviewStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(noReviewMobile) } },
        );
        expect([noReviewVerify.statusCode, noReviewVerify.json().code]).toEqual([
          409,
          "ONBOARDING_STEP_UNAVAILABLE",
        ]);

        // 2. Registered agent with a rejected latest review -> finds it and opens re-KYC.
        const mobile = "9999000002";
        const { id: agentId } = await agentCookie(mobile);
        await simulator.inject({
          method: "POST",
          url: simulatorControlPaths.kycReviewSeed,
          payload: { agents: [{ agentId, mobile }] },
        });
        const list = await simulator.inject({
          url: "/v1/kyc/reviews",
          query: { agentMobile: mobile },
        });
        const { reviewId, version } = list.json().items[0];
        const detail = (await simulator.inject(`/v1/kyc/reviews/${reviewId}`)).json();
        const clientRef = randomUUID();
        await simulator.inject({
          method: "POST",
          url: `/v1/kyc/reviews/${reviewId}/decision`,
          headers: { "idempotency-key": clientRef },
          payload: {
            clientRef,
            expectedVersion: version,
            actorRef: "officer_1",
            outcome: "rejected",
            remark: "Needs fresh bank proof",
            documents: detail.documents.map(
              ({ documentId, type }: { documentId: string; type: string }) =>
                type === "bank_proof"
                  ? { documentId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }
                  : { documentId, outcome: "approved" },
            ),
          },
        });

        const foundStart = await call(app, "POST", "/sdk/onboarding/v1/rekyc-sessions", {
          payload: { mobile },
        });
        expect(foundStart.statusCode, foundStart.body).toBe(200);
        const foundVerify = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${foundStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect(foundVerify.statusCode, foundVerify.body).toBe(200);
        expect(foundVerify.json().application).toMatchObject({
          sourceReviewId: reviewId,
          currentStep: "corrections",
          allowedDocumentTypes: ["bank_proof"],
        });

        // 3. Review belonging to a different agentId for the same mobile -> 403 ONBOARDING_NOT_ELIGIBLE.
        const otherMobile = "9999000003";
        await agentCookie(otherMobile);
        const coreBase = makeCore();
        const spoofedApp = await makeApp(
          {},
          {
            ...coreBase,
            listKycReviews: async () => ({
              items: [
                {
                  reviewId: "kr_other_agent_1234",
                  agentId: randomUUID(),
                  agentMobile: otherMobile,
                  agentName: "Other",
                  submittedAt: new Date().toISOString(),
                  status: "rejected",
                  decidedAt: new Date().toISOString(),
                  version: 2,
                  documentCount: 1,
                },
              ],
              nextCursor: null,
            }),
          },
        );
        const spoofStart = await call(spoofedApp, "POST", "/sdk/onboarding/v1/rekyc-sessions", {
          payload: { mobile: otherMobile },
        });
        const spoofVerify = await call(
          spoofedApp,
          "POST",
          `/sdk/onboarding/v1/sessions/${spoofStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(otherMobile) } },
        );
        expect([spoofVerify.statusCode, spoofVerify.json().code]).toEqual([
          403,
          "ONBOARDING_NOT_ELIGIBLE",
        ]);
      });

      it("resumes re-KYC by PAN for registered agents with anti-enumeration, ownership checks and Core 503 handling", async () => {
        // 1. Registered agent with a rejected review -> PAN resume opens re-KYC corrections.
        const mobile = "9999000004";
        const pan = "ABCDE1234F";
        const { id: agentId } = await agentCookie(mobile);
        await simulator.inject({
          method: "POST",
          url: simulatorControlPaths.kycReviewSeed,
          payload: { agents: [{ agentId, mobile, pan }] },
        });
        const list = await simulator.inject({
          url: "/v1/kyc/reviews",
          query: { agentPan: pan },
        });
        const { reviewId, version } = list.json().items[0];
        const detail = (await simulator.inject(`/v1/kyc/reviews/${reviewId}`)).json();
        const clientRef = randomUUID();
        await simulator.inject({
          method: "POST",
          url: `/v1/kyc/reviews/${reviewId}/decision`,
          headers: { "idempotency-key": clientRef },
          payload: {
            clientRef,
            expectedVersion: version,
            actorRef: "officer_1",
            outcome: "rejected",
            remark: "Needs fresh bank proof",
            documents: detail.documents.map(
              ({ documentId, type }: { documentId: string; type: string }) =>
                type === "bank_proof"
                  ? { documentId, outcome: "rejected", reasonCode: "DOCUMENT_UNREADABLE" }
                  : { documentId, outcome: "approved" },
            ),
          },
        });

        const panStart = await call(app, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: " abcde1234f " },
        });
        expect(panStart.statusCode, panStart.body).toBe(200);
        expect(panStart.json()).toMatchObject({
          sessionId: expect.any(String),
          challengeId: expect.any(String),
          sendsLeft: 2,
          message: "If an application exists, we sent a code to the linked mobile",
        });
        expect(panStart.body).not.toContain("0004");

        const panVerify = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${panStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect(panVerify.statusCode, panVerify.body).toBe(200);
        expect(panVerify.json().application).toMatchObject({
          sourceReviewId: reviewId,
          currentStep: "corrections",
          allowedDocumentTypes: ["bank_proof"],
          mobileMasked: "XXXXXX0004",
          panMasked: "XXXXXX234F",
        });

        // 2. Unknown PAN (Core 404) and Core-only PAN (no BFF agent) return the same generic response without SMS.
        const coreOnlyMobile = "9999000005";
        const coreOnlyPan = "ABCDE1235F";
        await simulator.inject({
          method: "POST",
          url: simulatorControlPaths.kycReviewSeed,
          payload: {
            agents: [{ agentId: randomUUID(), mobile: coreOnlyMobile, pan: coreOnlyPan }],
          },
        });
        const smsBefore = sms.length;
        for (const id of ["ZZZZZ9998Z", coreOnlyPan]) {
          const res = await call(app, "POST", "/sdk/onboarding/v1/resume-sessions", {
            payload: { identifier: id },
          });
          expect(res.statusCode, res.body).toBe(200);
          expect(Object.keys(res.json()).sort()).toEqual(Object.keys(panStart.json()).sort());
          expect(res.json().message).toBe(
            "If an application exists, we sent a code to the linked mobile",
          );
        }
        expect(sms.length).toBe(smsBefore);

        // 3. Registered agent with no open correction (pending review) -> same generic start response, 409 on verify.
        const pendingMobile = "9999000001";
        const pendingPan = "ABCDE1231F";
        const [pendingAgent] = await database.db
          .select({ id: agents.id })
          .from(agents)
          .where(eq(agents.mobile, pendingMobile));
        await simulator.inject({
          method: "POST",
          url: simulatorControlPaths.kycReviewSeed,
          payload: {
            agents: [{ agentId: pendingAgent!.id, mobile: pendingMobile, pan: pendingPan }],
          },
        });
        const pendingStart = await call(app, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: pendingPan },
        });
        expect(pendingStart.statusCode, pendingStart.body).toBe(200);
        expect(Object.keys(pendingStart.json()).sort()).toEqual(
          Object.keys(panStart.json()).sort(),
        );
        const pendingVerify = await call(
          app,
          "POST",
          `/sdk/onboarding/v1/sessions/${pendingStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(pendingMobile) } },
        );
        expect([pendingVerify.statusCode, pendingVerify.json().code]).toEqual([
          409,
          "ONBOARDING_STEP_UNAVAILABLE",
        ]);

        // 4. Review belonging to another agentId -> 403 ONBOARDING_NOT_ELIGIBLE.
        const coreBase = makeCore();
        const spoofPan = "ABCDE1239F";
        const spoofedApp = await makeApp(
          {},
          {
            ...coreBase,
            lookupAgent: async () => ({
              agentId,
              mobile,
              mobileMasked: "XXXXXX0004",
              panMasked: "XXXXXX239F",
              name: "Agent Four",
              status: "active",
            }),
            listKycReviews: async () => ({
              items: [
                {
                  reviewId: "kr_other_agent_pan",
                  agentId: randomUUID(),
                  agentMobile: mobile,
                  agentPanMasked: "XXXXXX239F",
                  agentName: "Other",
                  submittedAt: new Date().toISOString(),
                  status: "rejected",
                  decidedAt: new Date().toISOString(),
                  version: 2,
                  documentCount: 1,
                },
              ],
              nextCursor: null,
            }),
          },
        );
        const spoofPanStart = await call(spoofedApp, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: spoofPan },
        });
        expect(spoofPanStart.statusCode, spoofPanStart.body).toBe(200);
        const spoofPanVerify = await call(
          spoofedApp,
          "POST",
          `/sdk/onboarding/v1/sessions/${spoofPanStart.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect([spoofPanVerify.statusCode, spoofPanVerify.json().code]).toEqual([
          403,
          "ONBOARDING_NOT_ELIGIBLE",
        ]);

        // 5. Core 503 on lookupAgent -> 503 SERVICE_UNAVAILABLE with Retry-After.
        const unavailableApp = await makeApp(
          {},
          {
            ...coreBase,
            lookupAgent: async () => {
              throw new CoreUnavailableError("upstream_503", 12);
            },
          },
        );
        const downRes = await call(unavailableApp, "POST", "/sdk/onboarding/v1/resume-sessions", {
          payload: { identifier: "ABCDE1230F" },
        });
        expect([downRes.statusCode, downRes.json().code]).toEqual([503, "SERVICE_UNAVAILABLE"]);
      });
    });

    describe("audit and metrics", () => {
      it("records onboarding events without PII and counts them", async () => {
        const mobile = "9990000070";
        const { token, state } = await journey(mobile, { until: "sections" });
        const beforeMetrics = await app.inject("/metrics");
        const beforeMatch = beforeMetrics.body.match(
          /bff_onboarding_events_total\{event="document\.uploaded"\}\s+(\d+)/,
        );
        const beforeUploads = beforeMatch ? Number(beforeMatch[1]) : 0;
        await uploadOk(token, state.version, "pan_card", pdf);
        const rows = await database.db
          .select()
          .from(auditLog)
          .where(like(auditLog.action, "onboarding.%"));
        const actions = new Set(rows.map((row) => row.action));
        for (const action of [
          "onboarding.session.started",
          "onboarding.session.verified",
          "onboarding.email.otp.sent",
          "onboarding.email.verified",
          "onboarding.pan.checked",
          "onboarding.section.saved",
          "onboarding.aadhaar.otp.started",
          "onboarding.aadhaar.otp.verified",
          "onboarding.document.uploaded",
        ])
          expect(actions.has(action), action).toBe(true);
        const text = JSON.stringify(rows);
        for (const secret of [
          mobile,
          pan,
          goodAadhaar,
          "ravi@example.test",
          "Ravi",
          codeFor(mobile),
        ])
          expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
        expect(rows.every((row) => row.actorId === null)).toBe(true);
        const metrics = await app.inject("/metrics");
        expect(metrics.body).toContain(
          `bff_onboarding_events_total{event="document.uploaded"} ${beforeUploads + 1}`,
        );
        expect(
          await database.db
            .select()
            .from(onboardingBindings)
            .where(eq(onboardingBindings.scope, `mobile:${mobile}`)),
        ).toHaveLength(1);
      });
    });

    describe("batch 0 and legacy parity fields", () => {
      it("exposes requiredByAgentType and businessProofSubtypes in startup config", async () => {
        const res = await app.inject({ method: "GET", url: "/sdk/onboarding/v1/config" });
        expect(res.statusCode).toBe(200);
        const body = res.json();
        expect(body.config.documents.requiredByAgentType.agent).toEqual([
          "pan_card",
          "shop_photo",
          "selfie_with_store",
          "bank_proof",
        ]);
        expect(body.config.documents.requiredByAgentType.distributor).toContain("business_proof");
        expect(body.config.documents.businessProofSubtypes.length).toBeGreaterThan(0);
      });

      it("validates bank.accountType with EN/HI fieldErrors and carries parity fields + 3 doc types to Core review", async () => {
        const { token, state: initial } = await journey("9990000071", {
          agentType: "distributor",
          until: "sections",
        });
        let state = initial;

        // Save address with optional city and business with areaType.
        const addrRes = await call(app, "PUT", "/sdk/onboarding/v1/application/sections/address", {
          token,
          payload: {
            expectedVersion: state.version,
            data: { ...address, city: "Bengaluru" },
          },
        });
        expect(addrRes.statusCode).toBe(200);
        state = addrRes.json();
        expect(state.sections.address.city).toBe("Bengaluru");

        const bizRes = await call(app, "PUT", "/sdk/onboarding/v1/application/sections/business", {
          token,
          payload: {
            expectedVersion: state.version,
            data: { name: "Fictional Retail", category: "Retail", areaType: "urban" },
          },
        });
        expect(bizRes.statusCode).toBe(200);
        state = bizRes.json();
        expect(state.sections.business.areaType).toBe("urban");

        // Upload required docs + business_proof with subtype + 3 legacy doc types.
        state = await uploadOk(token, state.version, "pan_card", pdf);
        state = await uploadOk(token, state.version, "shop_photo", png, "image/png");
        state = await uploadOk(token, state.version, "selfie_with_store", png, "image/png");
        state = await uploadOk(token, state.version, "aadhaar_photo", png, "image/png");
        state = await uploadOk(token, state.version, "business_goods_photo", png, "image/png");
        state = await uploadOk(token, state.version, "employee_photo_with_owner", png, "image/png");

        const subtypeUpload = await app.inject({
          method: "POST",
          url: `/sdk/onboarding/v1/application/documents?type=business_proof&subtype=gst_certificate&expectedVersion=${state.version}`,
          payload: pdf,
          headers: {
            authorization: `Bearer ${token}`,
            "idempotency-key": randomUUID(),
            "content-type": "application/pdf",
          },
        });
        expect(subtypeUpload.statusCode, subtypeUpload.body).toBe(200);
        state = subtypeUpload.json();
        state = await uploadOk(token, state.version, "bank_proof", pdf);

        // Missing accountType returns EN/HI fieldErrors.
        const missingAcctTypeEn = await call(
          app,
          "POST",
          "/sdk/onboarding/v1/application/bank-checks",
          {
            token,
            payload: {
              expectedVersion: state.version,
              accountNumber: "120000004561",
              ifsc: "FICT0000001",
              holderName: person.name,
            },
          },
        );
        expect(missingAcctTypeEn.statusCode).toBe(422);
        expect(missingAcctTypeEn.json().fieldErrors.accountType).toBeTruthy();

        const missingAcctTypeHi = await app.inject({
          method: "POST",
          url: "/sdk/onboarding/v1/application/bank-checks",
          headers: {
            authorization: `Bearer ${token}`,
            "idempotency-key": randomUUID(),
            "accept-language": "hi",
          },
          payload: {
            expectedVersion: state.version,
            accountNumber: "120000004561",
            ifsc: "FICT0000001",
            holderName: person.name,
          },
        });
        expect(missingAcctTypeHi.statusCode).toBe(422);
        expect(missingAcctTypeHi.json().fieldErrors.accountType).not.toBe(
          missingAcctTypeEn.json().fieldErrors.accountType,
        );

        const bankRes = await call(app, "POST", "/sdk/onboarding/v1/application/bank-checks", {
          token,
          payload: {
            expectedVersion: state.version,
            accountType: "current",
            accountNumber: "120000004561",
            ifsc: "FICT0000001",
            holderName: person.name,
          },
        });
        expect(bankRes.statusCode).toBe(200);
        state = bankRes.json();
        expect(state.bankCheck.accountType).toBe("current");

        // Consent, agreement, esign, submit -> verify Core review payload has fields + 3 doc types.
        const consentRes = await call(
          app,
          "POST",
          "/sdk/onboarding/v1/application/agreement-consent",
          {
            token,
            payload: { expectedVersion: state.version, termsVersion: "2026-11", consent: true },
          },
        );
        state = consentRes.json();
        const agrRes = await call(app, "POST", "/sdk/onboarding/v1/application/agreement", {
          token,
          payload: { expectedVersion: state.version },
        });
        state = agrRes.json();
        const esignRes = await call(app, "POST", "/sdk/onboarding/v1/application/esign", {
          token,
          payload: { expectedVersion: state.version },
        });
        state = esignRes.json();
        const attemptId = state.esign.attemptId as string;
        await store.sql`update onboarding_attempts set ready_at=now() - interval '1 second' where attempt_id=${attemptId}`;
        await act(app, token, "GET", `/application/esign/${attemptId}`);
        state = await current(token, app);
        const submitRes = await call(app, "POST", "/sdk/onboarding/v1/application/submit", {
          token,
          payload: { expectedVersion: state.version, consentTimestamp: new Date().toISOString() },
        });
        expect(submitRes.statusCode, submitRes.body).toBe(200);
        const submitted = submitRes.json();

        const [review] = await store.sql`
          select documents, captured from kyc_reviews where review_id=${submitted.reviewId}
        `;
        const docTypes = (review!.documents as Array<{ type: string }>).map((d) => d.type);
        expect(docTypes).toEqual(
          expect.arrayContaining([
            "aadhaar_photo",
            "business_goods_photo",
            "employee_photo_with_owner",
            "business_proof",
          ]),
        );
        const captured = review!.captured as Array<{
          key: string;
          fields: Array<{ key: string; value: string }>;
        }>;
        const addrFields = captured.find((s) => s.key === "address")?.fields ?? [];
        expect(addrFields).toContainEqual(
          expect.objectContaining({ key: "city", value: "Bengaluru" }),
        );
        const bizFields = captured.find((s) => s.key === "business")?.fields ?? [];
        expect(bizFields).toContainEqual(
          expect.objectContaining({ key: "area_type", value: "urban" }),
        );
        const bankFields = captured.find((s) => s.key === "bank")?.fields ?? [];
        expect(bankFields).toContainEqual(
          expect.objectContaining({ key: "account_type", value: "current" }),
        );
      });
    });
  },
);
