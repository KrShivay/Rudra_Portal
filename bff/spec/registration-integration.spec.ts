import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import { accessKey } from "../src/modules/app-auth/auth.js";
import { createDatabase } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  appDevices,
  appRefreshTokens,
  auditLog,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP registration integration: container runtime unavailable.");
}

describe.skipIf(!available)("Registration portal and app through the Core simulator", () => {
  const config = testConfig();
  const agentId = "10000000-0000-4000-8000-000000000046";
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let database: ReturnType<typeof createDatabase>;
  let redis: ReturnType<typeof createRedis>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let simDb: ReturnType<typeof postgres>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let portalHeaders: Record<string, string>;
  let appHeaders: Record<string, string>;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await database.db.execute(sql`CREATE DATABASE registration_sim`);
    const simUrl = new URL(config.DATABASE_URL);
    simUrl.pathname = "/registration_sim";
    await migrateSimulator(simUrl.href);
    simDb = postgres(simUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simUrl.href,
      LOG_LEVEL: "silent",
      DEPLOY_ENV: "test",
    });
    simulator = await buildSimulator(simConfig, { store: createSimulatorStore(simConfig) });
    const core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          method: (init?.method ?? "GET") as "GET" | "POST",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(result.body, {
          status: result.statusCode,
          headers: {
            "content-type": String(result.headers["content-type"]),
          },
        });
      },
    });
    await database.db.insert(agents).values({
      id: agentId,
      mobile: "9999000046",
      name: "Registration fixture",
      status: "active",
    });
    await database.db.insert(agentCredentials).values({
      agentId,
      passwordHash: "fixture-password",
      pinHash: "fixture-pin",
      mustChange: false,
    });
    const [device] = await database.db
      .insert(appDevices)
      .values({
        agentId,
        installId: randomUUID(),
        model: "Integration",
        appVersion: "1.0",
        publicKey: "fixture-key",
      })
      .returning({ id: appDevices.id });
    const access = { agentId, deviceId: device!.id, generation: 0, familyId: randomUUID() };
    await database.db.insert(appRefreshTokens).values({
      ...access,
      tokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    redis = createRedis(config);
    await redis.connect();
    const token = "app_" + "r".repeat(43);
    await redis.set(accessKey(token), JSON.stringify(access));
    appHeaders = { authorization: `Bearer ${token}` };
    const session = await createSessionStore(redis, config).create(agentId, "active");
    portalHeaders = {
      cookie: `__Host-sid=${session.id}`,
      origin: config.PORTAL_ORIGIN,
      "x-requested-with": "portal",
    };
    app = await buildApp(config, { database, redis, core });
  });

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
    await simDb?.end();
    redis?.disconnect();
    await database?.close();
    await cache?.stop();
    await pg?.stop();
  });

  it("uses Core redirects at bootstrap and handles the same flow across surfaces", async () => {
    const portalRoot = "/portal/registration/v1";
    const appRoot = "/app/registration/v1";
    const option = "/example_bank";
    const portalSession = await app.inject({ url: "/portal/auth/v1/me", headers: portalHeaders });
    const appSession = await app.inject({ url: "/app/auth/v1/session", headers: appHeaders });
    expect(portalSession.json().redirect).toEqual({
      reason: "REGISTRATION_REQUIRED",
      target: "/registration/example_bank",
    });
    expect(appSession.json().redirect).toEqual({
      reason: "REGISTRATION_REQUIRED",
      target: "rd://registration/example_bank",
    });
    const form = await app.inject({ url: portalRoot + option, headers: portalHeaders });
    expect(form.json()).toMatchObject({ kind: "form", fieldSchemaVersion: 1 });
    const stepId = form.json().stepId;
    const submit = (
      root: string,
      headers: Record<string, string>,
      stepId: string,
      payload: object,
      key = randomUUID(),
    ) =>
      app.inject({
        method: "POST",
        url: root + option,
        headers: { ...headers, "idempotency-key": key },
        payload: { stepId, payload },
      });
    const invalid = await submit(portalRoot, portalHeaders, stepId, { aadhaar: "invalid" });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().fieldErrors).toEqual({ aadhaar: "registration.field.aadhaar" });
    const key = randomUUID();
    const formPayload = { aadhaar: "234567890124" };
    const otp = await submit(portalRoot, portalHeaders, stepId, formPayload, key);
    expect(otp.statusCode).toBe(200);
    expect(otp.json()).toMatchObject({
      kind: "otp",
      redirect: { target: "/registration/example_bank" },
    });
    const replay = await submit(appRoot, appHeaders, stepId, formPayload, key);
    expect(replay.json()).toEqual({
      ...otp.json(),
      redirect: { ...otp.json().redirect, target: "rd://registration/example_bank" },
    });
    const stale = await submit(appRoot, appHeaders, stepId, formPayload);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("REGISTRATION_STEP_STALE");
    const biometric = await submit(appRoot, appHeaders, otp.json().stepId, {
      action: "verify",
      challengeId: otp.json().challengeId,
      otp: "123456",
    });
    expect(biometric.json()).toMatchObject({ kind: "biometric" });
    const done = await submit(portalRoot, portalHeaders, biometric.json().stepId, {
      outcome: "captured",
      pidData: "fixture-private-pid",
    });
    expect(done.json()).toMatchObject({ kind: "done", status: "active" });
    expect(
      (await app.inject({ url: "/portal/auth/v1/me", headers: portalHeaders })).json().redirect,
    ).toBeUndefined();

    const audit = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "registration.step.submit"));
    expect(audit).toHaveLength(6);
    expect(audit.every(({ geo }) => geo !== null)).toBe(true);
    const state =
      await simDb`SELECT state, geo FROM registration_state WHERE agent_id = ${agentId}`;
    expect(state[0]?.geo).not.toBeNull();
    const writes = await simDb`SELECT result FROM registration_writes WHERE agent_id = ${agentId}`;
    expect(JSON.stringify({ audit, state, writes })).not.toMatch(
      /234567890124|fixture-private-pid|123456/,
    );
  });

  it("lists and runs an option added solely by simulator configuration", async () => {
    await simDb`
      INSERT INTO registration_options (option, title_code, title, flow, fields, hi)
      VALUES ('shop_profile', 'REGISTRATION_SHOP_PROFILE',
        ${simDb.json({ en: "Shop profile", hi: "दुकान की प्रोफ़ाइल" })}, 'form',
        ${simDb.json([
          {
            key: "shopName",
            type: "text",
            required: true,
            label: {
              key: "registration.shop_name",
              en: "Shop name",
            },
          },
        ])},
        ${simDb.json({ "registration.shop_name": "दुकान का नाम" })})
    `;
    const root = "/app/registration/v1";
    for (const [url, headers] of [
      ["/portal/registration/v1", portalHeaders],
      [root, appHeaders],
    ] as const) {
      const list = await app.inject({ url, headers });
      expect(list.json().items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ option: "business_details", status: "not_started" }),
          expect.objectContaining({
            option: "shop_profile",
            title: { en: "Shop profile", hi: "दुकान की प्रोफ़ाइल" },
          }),
        ]),
      );
    }
    const url = root + "/shop_profile";
    const form = await app.inject({ url, headers: appHeaders });
    expect(form.json()).toMatchObject({ kind: "form", fields: [{ key: "shopName" }] });
    const done = await app.inject({
      method: "POST",
      url,
      headers: { ...appHeaders, "idempotency-key": randomUUID() },
      payload: { stepId: form.json().stepId, payload: { shopName: "Sample shop" } },
    });
    expect(done.json()).toMatchObject({ kind: "done", status: "pending_review" });
    const businessUrl = "/portal/registration/v1/business_details";
    const business = await app.inject({ url: businessUrl, headers: portalHeaders });
    const submitted = await app.inject({
      method: "POST",
      url: businessUrl,
      headers: { ...portalHeaders, "idempotency-key": randomUUID() },
      payload: {
        stepId: business.json().stepId,
        payload: { businessName: "Sample shop", businessType: "retail", homeBased: false },
      },
    });
    expect(submitted.json()).toMatchObject({ kind: "done", status: "pending_review" });
  });

  it("hides and rejects configured options whose fields use unsupported types like locationStamp (#11)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await simDb`
      INSERT INTO registration_options (option, title_code, title, flow, fields, hi)
      VALUES (
        'loc_stamp_opt',
        'REGISTRATION_LOC_STAMP',
        ${simDb.json({ en: "Location Stamp", hi: "स्थान" })},
        'form',
        ${simDb.json([
          {
            key: "loc",
            type: "locationStamp",
            label: { key: "registration.loc", en: "Location" },
            required: true,
          },
        ])},
        ${simDb.json({})}
      )
      ON CONFLICT (option) DO NOTHING
    `;
    try {
      const list = await app.inject({ url: "/portal/registration/v1", headers: portalHeaders });
      expect(list.statusCode).toBe(200);
      expect(
        list
          .json<{ items: Array<{ option: string }> }>()
          .items.some((i) => i.option === "loc_stamp_opt"),
      ).toBe(false);

      const stepRes = await app.inject({
        url: "/portal/registration/v1/loc_stamp_opt",
        headers: portalHeaders,
      });
      expect(stepRes.statusCode).toBe(404);
      expect(stepRes.json().code).toBe("REGISTRATION_NOT_FOUND");
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      await simDb`DELETE FROM registration_options WHERE option = 'loc_stamp_opt'`;
    }
  });
});
