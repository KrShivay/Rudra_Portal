import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { Redis } from "ioredis";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";
import { createOnboardingConfigStore } from "../src/modules/onboarding/config-store.js";
import { migrateOnboardingConfigToV2 } from "../src/modules/onboarding/config-schema.js";
import { defaultOnboardingConfig } from "../src/modules/onboarding/default-config.js";
import { createDatabase } from "../src/platform/db.js";
import { auditLog, onboardingBindings, onboardingConfigs } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

const execFileAsync = promisify(execFile);

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP onboarding config integration: container runtime unavailable.");
}

const pan = "ABCDE0123A";

describe.skipIf(!available)(
  "Onboarding config storage, ETag, pinning, validation, CLI, and grants",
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
    const sms: { mobile: string; code: string }[] = [];
    const emails: { email: string; code: string }[] = [];

    const makeCore = () =>
      createHttpCoreClient(config, {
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
            headers: { "content-type": "application/json" },
          });
        },
      });

    beforeAll(async () => {
      pg = await new PostgreSqlContainer("postgres:16").start();
      cache = await new GenericContainer("redis:7-alpine").withExposedPorts(6379).start();
      const dbUrl = pg.getConnectionUri();
      const redisUrl = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
      config.DATABASE_URL = dbUrl;
      config.REDIS_URL = redisUrl;
      database = createDatabase(config);
      await migrate(database.db, { migrationsFolder: "./drizzle" });
      await database.db.execute(sql`CREATE DATABASE onboarding_config_sim`);
      const simUrl = new URL(dbUrl);
      simUrl.pathname = "/onboarding_config_sim";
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
      raw = new Redis(redisUrl);
      app = await buildApp(config, {
        database,
        redis,
        core: makeCore(),
        smsSender: {
          available: () => true,
          async send(mobile, code) {
            sms.push({ mobile, code });
          },
        },
        emailSender: {
          available: () => true,
          async send(email, code) {
            emails.push({ email, code });
          },
        },
      });
    }, 120_000);

    afterAll(async () => {
      await app?.close();
      await simulator?.close();
      await store?.close();
      await raw?.quit();
      await redis?.quit();
      await database?.close();
      await cache?.stop();
      await pg?.stop();
    });

    beforeEach(async () => {
      sms.length = 0;
      emails.length = 0;
      await raw.flushdb();
      await database.db.delete(onboardingBindings);
      // Reset onboarding_configs to just v1 published for clean test isolation.
      await database.db.execute(sql`DELETE FROM onboarding_configs WHERE version > 1`);
      await database.db
        .update(onboardingConfigs)
        .set({ status: "published" })
        .where(eq(onboardingConfigs.version, 1));
    });

    async function createApplicantAtPersonal(mobile: string, email: string, panValue: string) {
      const start = await app.inject({
        method: "POST",
        url: "/sdk/onboarding/v1/sessions",
        payload: { mobile, pan: panValue, locale: "en" },
      });
      expect(start.statusCode).toBe(200);
      const { sessionId } = start.json();
      const otpCode = sms.at(-1)!.code;

      const verify = await app.inject({
        method: "POST",
        url: `/sdk/onboarding/v1/sessions/${sessionId}/otp/verify`,
        payload: { otp: otpCode },
      });
      expect(verify.statusCode).toBe(200);
      const entryToken = verify.json().accessToken as string;

      const created = await app.inject({
        method: "POST",
        url: "/sdk/onboarding/v1/application",
        headers: { authorization: `Bearer ${entryToken}` },
        payload: { agentType: "agent" },
      });
      expect(created.statusCode).toBe(200);
      const { accessToken: token, application } = created.json();

      // Verify email
      const emailStart = await app.inject({
        method: "POST",
        url: "/sdk/onboarding/v1/application/email-otp",
        headers: { authorization: `Bearer ${token}` },
        payload: { email },
      });
      expect(emailStart.statusCode).toBe(200);
      const emailVerify = await app.inject({
        method: "POST",
        url: "/sdk/onboarding/v1/application/email-otp/verify",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          challengeId: emailStart.json().challengeId,
          otp: emails.at(-1)!.code,
        },
      });
      expect(emailVerify.statusCode).toBe(200);

      // PAN check
      const panCheck = await app.inject({
        method: "POST",
        url: "/sdk/onboarding/v1/application/pan-check",
        headers: {
          authorization: `Bearer ${token}`,
          "idempotency-key": crypto.randomUUID(),
        },
        payload: {
          expectedVersion: emailVerify.json().version,
          name: "Ravi Fictional",
        },
      });
      expect(panCheck.statusCode).toBe(200);

      return {
        token: token as string,
        applicationId: application.applicationId as string,
        version: panCheck.json().version as number,
      };
    }

    it("serves published config with ETag/304 and supports idempotent seeding", async () => {
      const storeSvc = createOnboardingConfigStore({
        db: database.db,
        redis,
        deployEnv: config.DEPLOY_ENV,
      });
      await Promise.all([storeSvc.ensureSeeded(), storeSvc.ensureSeeded()]);

      const res1 = await app.inject({ method: "GET", url: "/sdk/onboarding/v1/config" });
      expect(res1.statusCode).toBe(200);
      expect(res1.headers["cache-control"]).toBe("no-cache");
      const etag = res1.headers.etag as string;
      expect(etag).toMatch(/^"[0-9a-f]{64}"$/);
      expect(res1.json().version).toBe(1);
      expect(res1.json().config).toEqual(defaultOnboardingConfig);

      const res304 = await app.inject({
        method: "GET",
        url: "/sdk/onboarding/v1/config",
        headers: { "if-none-match": etag },
      });
      expect(res304.statusCode).toBe(304);
    });

    it("pins config version per application and validates sections against pinned version", async () => {
      // 1. Create applicant A under v1 (minAgeYears = 18).
      const appA = await createApplicantAtPersonal("9990000101", "a@example.test", pan);

      // 2. Publish v2 with minAgeYears = 21 via CLI script!
      const v2Body = structuredClone(defaultOnboardingConfig);
      v2Body.fields["personal.dob"].minAgeYears = 21;
      const tmpFile = join(tmpdir(), `onboarding-v2-${Date.now()}.json`);
      await writeFile(tmpFile, JSON.stringify(v2Body), "utf8");

      const { stdout } = await execFileAsync(
        "pnpm",
        ["exec", "tsx", "scripts/onboarding-config-publish.ts", tmpFile],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            DATABASE_URL: config.DATABASE_URL,
            REDIS_URL: config.REDIS_URL,
            DEPLOY_ENV: config.DEPLOY_ENV,
          },
        },
      );
      const cliResult = JSON.parse(stdout) as { version: number; status: string };
      expect(cliResult.version).toBe(2);
      expect(cliResult.status).toBe("published");

      // Verify v1 was retired (not deleted) and audit_log recorded the publish.
      const rows = await database.db
        .select()
        .from(onboardingConfigs)
        .orderBy(onboardingConfigs.version);
      expect(rows.map((r) => [r.version, r.status])).toEqual([
        [1, "retired"],
        [2, "published"],
      ]);
      const [auditEntry] = await database.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "onboarding.config.published"));
      expect(auditEntry?.target).toBe("2");

      // Public GET /config now returns v2 (Redis pub/sub invalidated the in-process cache).
      const publicConfig = await app.inject({ method: "GET", url: "/sdk/onboarding/v1/config" });
      expect(publicConfig.statusCode).toBe(200);
      expect(publicConfig.json().version).toBe(2);

      // Applicant A's bearer token still returns pinned v1.
      const pinnedAConfig = await app.inject({
        method: "GET",
        url: "/sdk/onboarding/v1/config",
        headers: { authorization: `Bearer ${appA.token}` },
      });
      expect(pinnedAConfig.statusCode).toBe(200);
      expect(pinnedAConfig.json().version).toBe(1);

      // 3. Create applicant B under v2.
      const appB = await createApplicantAtPersonal("9990000102", "b@example.test", "ABCDE0123B");
      const pinnedBConfig = await app.inject({
        method: "GET",
        url: "/sdk/onboarding/v1/config",
        headers: { authorization: `Bearer ${appB.token}` },
      });
      expect(pinnedBConfig.statusCode).toBe(200);
      expect(pinnedBConfig.json().version).toBe(2);

      // 20-year-old DOB (2006-01-01 in 2026): accepted for A (v1), rejected for B (v2)!
      const twentyYearOld = {
        name: "Ravi Fictional",
        dob: "2006-01-01",
        email: "a@example.test",
        education: "Graduate",
      };
      const saveA = await app.inject({
        method: "PUT",
        url: "/sdk/onboarding/v1/application/sections/personal",
        headers: {
          authorization: `Bearer ${appA.token}`,
          "idempotency-key": crypto.randomUUID(),
        },
        payload: { expectedVersion: appA.version, data: twentyYearOld },
      });
      expect(saveA.statusCode).toBe(200);

      const saveB = await app.inject({
        method: "PUT",
        url: "/sdk/onboarding/v1/application/sections/personal",
        headers: {
          authorization: `Bearer ${appB.token}`,
          "idempotency-key": crypto.randomUUID(),
        },
        payload: {
          expectedVersion: appB.version,
          data: { ...twentyYearOld, email: "b@example.test" },
        },
      });
      expect(saveB.statusCode).toBe(422);
      expect(saveB.json().code).toBe("VALIDATION_ERROR");
      expect(saveB.json().fieldErrors).toEqual({
        "data.dob": "You must be at least 21 years old",
      });

      // Verify null config_version on existing onboarding_bindings row is treated as v1.
      await database.db
        .update(onboardingBindings)
        .set({ configVersion: null })
        .where(eq(onboardingBindings.applicationId, appB.applicationId));
      const fallbackConfig = await app.inject({
        method: "GET",
        url: "/sdk/onboarding/v1/config",
        headers: { authorization: `Bearer ${appB.token}` },
      });
      expect(fallbackConfig.statusCode).toBe(200);
      expect(fallbackConfig.json().version).toBe(1);
    });

    it("enforces partial unique index and runtime-grants.sql for app role", async () => {
      const setup = postgres(config.DATABASE_URL, { max: 1 });
      try {
        await setup`DO $$ BEGIN CREATE ROLE app LOGIN PASSWORD 'fixture-config-app'; EXCEPTION WHEN duplicate_object THEN NULL; END $$`;
        await setup
          .unsafe(
            await readFile(new URL("../../deploy/sql/runtime-grants.sql", import.meta.url), "utf8"),
          )
          .simple();

        const appDbUrl = new URL(config.DATABASE_URL);
        appDbUrl.username = "app";
        appDbUrl.password = "fixture-config-app";
        const appSql = postgres(appDbUrl.toString(), { max: 1 });
        try {
          const rows = await appSql`SELECT version, status FROM onboarding_configs`;
          expect(rows.length).toBeGreaterThanOrEqual(1);
          await expect(appSql`DELETE FROM onboarding_configs`).rejects.toThrow(/permission denied/);
          await expect(appSql`UPDATE onboarding_configs SET status = 'retired'`).rejects.toThrow(
            /permission denied/,
          );
        } finally {
          await appSql.end();
        }

        // Partial unique index prevents two published rows.
        await expect(
          setup`INSERT INTO onboarding_configs (version, status, body, checksum, created_by)
                VALUES (99, 'published', '{}'::jsonb, 'abc', 'test')`,
        ).rejects.toThrow(/onboarding_configs_single_published_idx/);
      } finally {
        await setup.end();
      }
    });

    it("serves old and new shapes via schemaVersion and keeps legacy fields alongside formSteps", async () => {
      const store = createOnboardingConfigStore({
        db: database.db,
        redis,
        deployEnv: config.DEPLOY_ENV,
      });
      const v2Config = migrateOnboardingConfigToV2(defaultOnboardingConfig);
      const published = await store.publish(v2Config, "admin:wp11b");
      // Allow Redis pub/sub invalidation to reach app's configStore subscriber.
      await new Promise((resolve) => setTimeout(resolve, 50));

      const resDefault = await app.inject({ method: "GET", url: "/sdk/onboarding/v1/config" });
      expect(resDefault.statusCode).toBe(200);
      expect(resDefault.json().version).toBe(published.version);
      expect(resDefault.json().config.schemaVersion).toBe(2);
      expect(Object.keys(resDefault.json().config.formSteps).sort()).toEqual([
        "address",
        "bank",
        "business",
        "personal",
      ]);
      expect(resDefault.json().config.fields).toEqual(defaultOnboardingConfig.fields);

      const resV1 = await app.inject({
        method: "GET",
        url: "/sdk/onboarding/v1/config?schemaVersion=1",
      });
      expect(resV1.statusCode).toBe(200);
      expect(resV1.json().config.schemaVersion).toBeUndefined();
      expect(resV1.json().config.formSteps).toBeUndefined();
      expect(resV1.json().config.fields).toEqual(defaultOnboardingConfig.fields);
    });
  },
);
