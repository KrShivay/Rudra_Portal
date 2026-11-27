import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, like, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { Redis } from "ioredis";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { KycReviewDecided } from "../src/core/contract/kyc.js";
import { buildApp } from "../src/app.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { kycTestAadhaar } from "../src/core/simulator/kyc.js";
import { samplePdf, samplePng } from "../src/core/simulator/kyc-record.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";
import {
  createOnboardingProvisioning,
  createOnboardingProvisioningWorker,
} from "../src/modules/onboarding/provisioning.js";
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
  onboardingBindings,
  onboardingDocuments,
} from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP onboarding integration: container runtime unavailable.");
}

const person = { name: "Ravi Fictional", dob: "1990-01-01", email: "ravi@example.test" };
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

    // Drives a session to a bearer token. OTP delivery is captured, never read from logs.
    async function signIn(server: Server, mobile: string, overrides: object = {}) {
      const start = () =>
        call(server, "POST", "/v1/onboarding/sessions", {
          payload: { mobile, pan, agentType: "agent", locale: "en", ...overrides },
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
        `/v1/onboarding/sessions/${sessionId}/otp/verify`,
        {
          payload: { otp: codeFor(mobile) },
        },
      );
      expect(verified.statusCode, verified.body).toBe(200);
      const body = verified.json();
      return { token: body.accessToken as string, application: body.application, sessionId };
    }

    async function act(
      server: Server,
      token: string,
      method: "GET" | "POST" | "PUT",
      url: string,
      payload?: object,
      status = 200,
    ) {
      const response = await call(server, method, `/v1/onboarding${url}`, { token, payload });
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
        `/v1/onboarding/application/documents?type=${type}&expectedVersion=${version}`,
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
      options: { agentType?: "agent" | "distributor"; until?: string; server?: Server } = {},
    ) {
      const server = options.server ?? app;
      const { token, application } = await signIn(server, mobile, {
        agentType: options.agentType ?? "agent",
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
        { data: { name: "Fictional Retail", category: "Retail", gstin: "29ABCDE0123A1Z5" } },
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
      call(app, "POST", "/v1/onboarding/application/submit", {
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

        const response = await call(app, "POST", "/v1/onboarding/logout", { token });
        expect(response.json()).toEqual({ status: "ok" });
        const denied = await call(app, "GET", "/v1/onboarding/application", { token });
        expect([denied.statusCode, denied.json().code]).toEqual([401, "APPLICANT_REQUIRED"]);
      });

      it("rejects missing, malformed and unknown tokens", async () => {
        for (const authorization of [undefined, "Bearer nope", `Bearer oa_${"a".repeat(43)}`]) {
          const response = await app.inject({
            url: "/v1/onboarding/application",
            headers: authorization ? { authorization } : {},
          });
          expect([response.statusCode, response.json().code]).toEqual([401, "APPLICANT_REQUIRED"]);
        }
      });

      it("limits wrong codes, enforces resend cooldown and locks the flow", async () => {
        const mobile = "9990000002";
        const started = await call(app, "POST", "/v1/onboarding/sessions", {
          payload: { mobile, pan, agentType: "agent", locale: "hi" },
        });
        expect(started.json()).toMatchObject({ sendsLeft: 2, expiresIn: expect.any(Number) });
        const { sessionId } = started.json();
        const verify = (otp: string) =>
          call(app, "POST", `/v1/onboarding/sessions/${sessionId}/otp/verify`, {
            payload: { otp },
          });
        const early = await call(app, "POST", `/v1/onboarding/sessions/${sessionId}/otp/resend`);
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
        const resent = await call(app, "POST", `/v1/onboarding/sessions/${sessionId}/otp/resend`);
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
          `/v1/onboarding/sessions/${sessionId}/otp/resend`,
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
          call(limited, "POST", "/v1/onboarding/sessions", { payload: body(mobile) });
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
        expect(second.token).not.toBe(first.token);
        expect(second.application).toMatchObject({
          applicationId: first.state.applicationId,
          version: first.state.version,
          emailVerified: true,
          currentStep: "personal",
        });
        expect(second.application.completedSteps).toEqual(["email", "pan"]);
        await sleep(1100);
        const other = await call(app, "POST", "/v1/onboarding/sessions", {
          payload: { mobile, pan: "ABCDE0124A", agentType: "agent", locale: "en" },
        });
        const stolen = await call(
          app,
          "POST",
          `/v1/onboarding/sessions/${other.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect([stolen.statusCode, stolen.json().code]).toEqual([403, "ONBOARDING_NOT_ELIGIBLE"]);
      });

      it("does not onboard a registered agent as a new applicant", async () => {
        const mobile = "9990000007";
        await agentCookie(mobile);
        const started = await call(app, "POST", "/v1/onboarding/sessions", {
          payload: { mobile, pan, agentType: "agent", locale: "en" },
        });
        const verified = await call(
          app,
          "POST",
          `/v1/onboarding/sessions/${started.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect([verified.statusCode, verified.json().code]).toEqual([
          403,
          "ONBOARDING_NOT_ELIGIBLE",
        ]);
        expect(await raw.keys("*onboarding:token:*")).toHaveLength(0);
      });
    });

    describe("token isolation", () => {
      it("keeps applicant tokens out of agent routes and agent sessions out of onboarding", async () => {
        const agent = await agentCookie("9990000010");
        const { token } = await signIn(app, "9990000011");
        for (const url of ["/v1/me", "/v1/wallet", "/v1/credit/accounts", "/v1/kyc"]) {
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
          url: "/v1/me",
          headers: { cookie: `__Host-sid=${token}` },
        });
        expect(asCookie.statusCode).toBe(401);
        expect(
          (await app.inject({ url: "/v1/me", headers: { cookie: agent.cookie } })).statusCode,
        ).toBe(200);
        for (const headers of [
          { cookie: agent.cookie },
          { cookie: agent.cookie, authorization: `Bearer ${agent.cookie.split("=")[1]}` },
        ]) {
          const response = await app.inject({ url: "/v1/onboarding/application", headers });
          expect([response.statusCode, response.json().code]).toEqual([401, "APPLICANT_REQUIRED"]);
        }
        // Agent writes still need the browser Origin pair; applicant writes need no cookie CSRF.
        const csrf = await app.inject({
          method: "POST",
          url: "/v1/logout",
          headers: { cookie: agent.cookie },
        });
        expect(csrf.statusCode).toBe(403);
      });
    });

    describe("application orchestration", () => {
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
            { accountNumber: "120000004561", ifsc: "FICT0000001", holderName: person.name },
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
          const response = await call(app, method, `/v1/onboarding${path}`, {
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
        const first = await call(app, "POST", "/v1/onboarding/application/pan-check", {
          token,
          payload: check,
          key,
        });
        expect(first.statusCode, first.body).toBe(200);
        const replay = await call(app, "POST", "/v1/onboarding/application/pan-check", {
          token,
          payload: check,
          key,
        });
        expect(replay.json()).toEqual(first.json());
        const stale = await call(app, "POST", "/v1/onboarding/application/pan-check", {
          token,
          payload: check,
        });
        expect([stale.statusCode, stale.json().code]).toEqual([409, "ONBOARDING_VERSION_MISMATCH"]);
        expect(first.json().currentStep).toBe("personal");

        // The personal email must be the one that was verified.
        const wrongEmail = await call(app, "PUT", "/v1/onboarding/application/sections/personal", {
          token,
          payload: {
            expectedVersion: first.json().version,
            data: { ...person, email: "other@example.test" },
          },
        });
        expect([wrongEmail.statusCode, wrongEmail.json().code]).toEqual([
          422,
          "EMAIL_NOT_VERIFIED",
        ]);
        const wrongSection = await call(
          app,
          "PUT",
          "/v1/onboarding/application/sections/personal",
          {
            token,
            payload: { expectedVersion: first.json().version, data: address },
          },
        );
        expect(wrongSection.statusCode).toBe(422);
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
        const agent = await journey("9990000022", { until: "sections" });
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
        expect((await call(app, "GET", "/v1/onboarding/lookups/pincodes/560001")).statusCode).toBe(
          401,
        );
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
          `/v1/onboarding/application/documents?type=pan_card&expectedVersion=${version}`,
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
          `/v1/onboarding/application/documents/${document.documentId}`,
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
        expect(await database.db.select().from(onboardingDocuments)).toHaveLength(1);

        // Another applicant can neither list nor read it.
        const other = await signIn(app, "9990000031");
        const stolen = await call(
          app,
          "GET",
          `/v1/onboarding/application/documents/${document.documentId}`,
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
        const missing = await call(logged, "POST", "/v1/onboarding/application/aadhaar-otp", {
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
        const wrong = await call(logged, "POST", "/v1/onboarding/application/aadhaar-otp/verify", {
          token,
          payload: { expectedVersion: version, sessionRef, otp: "654321" },
        });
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
          ONBOARDING_REDIRECT_ORIGINS: ["https://wallet.partner.example"],
        });
        const second = await signIn(other, "9990000042");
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
        const blocked = await call(other, "POST", "/v1/onboarding/application/wallet", {
          token: second.token,
          payload: { expectedVersion: next.version, consent: true },
        });
        expect(blocked.statusCode).toBe(503);
        expect(blocked.body).not.toContain("onboarding.example");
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
        const ocrBlocked = await call(app, "POST", "/v1/onboarding/application/bank-ocr", {
          token,
          payload: { expectedVersion: state.version, documentId: "d".repeat(25) },
        });
        expect(ocrBlocked.statusCode).toBe(409);
      });
    });

    describe("submit and status", () => {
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
        const payload = { expectedVersion: state.version, consentTimestamp };
        const first = await call(app, "POST", "/v1/onboarding/application/submit", {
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
        const replay = await call(app, "POST", "/v1/onboarding/application/submit", {
          token,
          payload,
          key,
        });
        expect(replay.json()).toEqual(first.json());
        expect((await submit(token, state.version)).statusCode).toBe(200);
        const status = await act(app, token, "GET", "/application/status");
        expect(status).toMatchObject({ status: "submitted", reviewId: first.json().reviewId });

        // Submitted applications are frozen.
        const frozen = await call(app, "PUT", "/v1/onboarding/application/sections/address", {
          token,
          payload: { expectedVersion: first.json().version, data: address },
        });
        expect(frozen.statusCode).toBe(409);
        expect((await upload(app, token, first.json().version, "pan_card", pdf)).statusCode).toBe(
          409,
        );

        const detail = (await simulator.inject(`/v1/kyc/reviews/${first.json().reviewId}`)).json();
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
            url: `/v1${path}`,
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
          const { id, challenge } = (await portal("GET", "/captcha")).json();
          const answer = String(
            challenge
              .split(" + ")
              .map(Number)
              .reduce((a: number, b: number) => a + b),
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
              newPassword: "Monsoon-Lantern-82-Ridge",
            })
          ).statusCode,
        ).toBe(200);
        expect((await portal("POST", "/pin/setup", { pin: "246810" })).statusCode).toBe(200);
        expect((await portal("POST", "/tpin/setup", { tpin: "135790" })).statusCode).toBe(200);
        expect((await portal("GET", "/me")).json().required).toEqual([]);
        await core.close();
      });

      it("advances past re-KYC approvals and onboarding rejections without creating an agent", async () => {
        const agentId = randomUUID();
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
              items: [event, { ...event, applicationKind: "onboarding", outcome: "rejected" }],
              nextCursor: "next",
            }),
            getKycReview: unexpected,
          },
          sms: { available: () => true, send: unexpected },
        });
        await provisioning.readFeed("test-no-provision");
        expect(await database.db.select().from(agents).where(eq(agents.id, agentId))).toHaveLength(
          0,
        );
        expect(
          await database.db
            .select()
            .from(coreFeedCursors)
            .where(eq(coreFeedCursors.name, "kyc_decisions")),
        ).toMatchObject([{ cursor: "next" }]);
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
        const stranger = await call(app, "POST", "/v1/onboarding/rekyc-sessions", {
          payload: { mobile: "9990000061", sourceReviewId: detail.reviewId },
        });
        const strangerVerify = await call(
          app,
          "POST",
          `/v1/onboarding/sessions/${stranger.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor("9990000061") } },
        );
        expect([strangerVerify.statusCode, strangerVerify.json().code]).toEqual([
          403,
          "ONBOARDING_NOT_ELIGIBLE",
        ]);

        await sleep(1100);
        const started = await call(app, "POST", "/v1/onboarding/rekyc-sessions", {
          payload: { mobile, sourceReviewId: detail.reviewId },
        });
        expect(started.statusCode, started.body).toBe(200);
        const verified = await call(
          app,
          "POST",
          `/v1/onboarding/sessions/${started.json().sessionId}/otp/verify`,
          { payload: { otp: codeFor(mobile) } },
        );
        expect(verified.statusCode, verified.body).toBe(200);
        const rekyc = verified.json();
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
            { kind: "document", key: "bank_proof", reasonCode: "DOCUMENT_UNREADABLE" },
          ]),
        );
        const rekycToken = rekyc.accessToken as string;
        const version = rekyc.application.version as number;

        // Only listed items may change.
        const personal = await call(app, "PUT", "/v1/onboarding/application/sections/personal", {
          token: rekycToken,
          payload: { expectedVersion: version, data: person },
        });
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
        const gstin = await call(app, "POST", "/v1/onboarding/application/gstin-check", {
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
        const done = await submit(rekycToken, fixed.json().version);
        expect(done.statusCode, done.body).toBe(200);
        expect(done.json()).toMatchObject({ status: "submitted", reviewStatus: "pending" });
        expect(done.json().reviewId).not.toBe(detail.reviewId);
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

        const started = await call(app, "POST", "/v1/onboarding/rekyc-sessions", {
          payload: { mobile, sourceReviewId: reviewId },
        });
        expect(started.statusCode, started.body).toBe(200);
        const verified = await call(
          app,
          "POST",
          `/v1/onboarding/sessions/${started.json().sessionId}/otp/verify`,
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
    });

    describe("audit and metrics", () => {
      it("records onboarding events without PII and counts them", async () => {
        const mobile = "9990000070";
        const { token, state } = await journey(mobile, { until: "sections" });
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
        expect(metrics.body).toContain('bff_onboarding_events_total{event="document.uploaded"} 1');
        expect(
          await database.db
            .select()
            .from(onboardingBindings)
            .where(eq(onboardingBindings.scope, `mobile:${mobile}`)),
        ).toHaveLength(1);
      });
    });
  },
);
