import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hash } from "@node-rs/argon2";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { CoreUnavailableError, type CoreClient } from "../src/core/contract/client.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import { istDay } from "../src/modules/auth/factor-repository.js";
import { createRechargeCatalogue } from "../src/modules/recharge/catalogue.js";
import { createTransactionService } from "../src/modules/transactions/service.js";
import { readTransactionFeed } from "../src/modules/transactions/worker.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  entitlements,
  rechargeReceipts,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP recharge integration: container runtime unavailable.");
}

describe.skipIf(!available)("Recharge with Redis, PostgreSQL and the Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let simulatorStore: ReturnType<typeof createSimulatorStore>;
  let core: CoreClient;
  let worker: ReturnType<typeof createTransactionService>;
  const changed = vi.fn();
  const agentId = randomUUID();
  const otherId = randomUUID();
  const config = testConfig();
  const tpin = "135790";
  let cookie: string;
  let otherCookie: string;
  const prepaid = {
    kind: "prepaid",
    operatorCode: "EXAMPLE",
    circleCode: "KA",
    number: "9876543210",
  };
  const postpaid = { kind: "postpaid", operatorCode: "FICTIONAL", number: "9999000000" };
  const dth = { kind: "dth", operatorCode: "DEMO_DTH", number: "ABC12345" };

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    config.MONEY_AGENT_LIMIT = 100;
    owner = createDatabase(config);
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE DATABASE recharge_simulator`;
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-recharge-app'`;
      await setup
        .unsafe(
          await readFile(new URL("../../deploy/sql/runtime-grants.sql", import.meta.url), "utf8"),
        )
        .simple();
    } finally {
      await setup.end();
    }
    const bffUrl = new URL(config.DATABASE_URL);
    bffUrl.username = "app";
    bffUrl.password = "fixture-recharge-app";
    database = createDatabase({ ...config, DATABASE_URL: bffUrl.href });
    const simulatorUrl = new URL(config.DATABASE_URL);
    simulatorUrl.pathname = "/recharge_simulator";
    await migrateSimulator(simulatorUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simulatorUrl.href,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_RESOLVE_INTERVAL_MS: 3_600_000,
    });
    simulatorStore = createSimulatorStore(simConfig);
    simulator = await buildSimulator(simConfig, { store: simulatorStore });
    core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          method: init?.method === "POST" ? "POST" : "GET",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(result.body, {
          status: result.statusCode,
          headers: { "content-type": "application/json" },
        });
      },
    });
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000010", name: "Recharge agent", status: "active" },
      { id: otherId, mobile: "9999000011", name: "Other agent", status: "active" },
    ]);
    const tpinHash = await hash(tpin);
    await owner.db.insert(agentCredentials).values(
      [agentId, otherId].map((id) => ({
        agentId: id,
        passwordHash: "fixture-password",
        pinHash: "fixture-pin",
        tpinHash,
        mustChange: false,
      })),
    );
    await owner.db.insert(entitlements).values({ agentId, serviceCode: "recharge", enabled: true });
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `__Host-sid=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `__Host-sid=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis, core });
    worker = createTransactionService({
      database,
      redis,
      config,
      core,
      audit: vi.fn(),
      events: { changed, scheduleCheck: vi.fn() },
    });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const get = (url: string, session = cookie) =>
    app.inject({
      url: url.startsWith("/transactions")
        ? `/portal/transactions/v1${url}`
        : `/portal/recharge/v1${url.replace(/^\/recharge/, "")}`,
      headers: { cookie: session },
    });
  function post(
    details: object,
    amount: number,
    overrides: { tpin?: string | null; key?: string } = {},
  ) {
    return app.inject({
      method: "POST",
      url: "/portal/transactions/v1/transactions",
      headers: {
        cookie,
        origin: config.PORTAL_ORIGIN,
        "x-requested-with": "portal",
        "idempotency-key": overrides.key ?? randomUUID(),
      },
      payload: {
        service: "recharge",
        details,
        amount,
        tpin: overrides.tpin === null ? undefined : (overrides.tpin ?? tpin),
      },
    });
  }

  it("enforces session and entitlement and proxies lookup without caching it", async () => {
    expect((await get("/recharge/operators?kind=prepaid", otherCookie)).json().code).toBe(
      "SERVICE_NOT_ENABLED",
    );
    expect((await get("/recharge/operators?kind=prepaid", "")).statusCode).toBe(401);
    const response = await app.inject({
      method: "POST",
      url: "/portal/recharge/v1/lookup",
      headers: { cookie, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { number: "9876543210" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ operatorCode: "EXAMPLE", circleCode: "KA" });
    expect(await redis.get("cache:recharge:lookup:9876543210")).toBeNull();
  });

  it("stores a cache miss in prefixed Redis, hits it while fresh and serves stale on Core failure", async () => {
    let now = Date.now();
    const key = "cache:recharge:operators:dth";
    await redis.del(key);
    const fetchOperators = vi.fn(core.listRechargeOperators);
    const catalogue = createRechargeCatalogue(
      redis,
      { ...core, listRechargeOperators: fetchOperators },
      () => now,
    );
    const load = () => catalogue.operators({ kind: "dth" }, { requestId: "recharge-test" });
    const value = await load();
    expect(value.items).toHaveLength(3);
    expect(await redis.get(key)).toBeTruthy();
    expect(await load()).toEqual(value);
    expect(fetchOperators).toHaveBeenCalledTimes(1);
    now += 24 * 60 * 60_000 + 1;
    fetchOperators.mockRejectedValueOnce(new CoreUnavailableError("connect_failed"));
    expect(await load()).toEqual(value);
    expect(fetchOperators).toHaveBeenCalledTimes(2);
  });

  it("returns field errors and requires TPIN before starting a recharge", async () => {
    const invalid = await post({ ...prepaid, circleCode: undefined, number: "123" }, 100);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: {
        "details.circleCode": expect.any(String),
        "details.number": expect.any(String),
      },
    });
    const missingTpin = await post(prepaid, 100, { tpin: null });
    expect(missingTpin.statusCode).toBe(422);
    expect(missingTpin.json().code).toBe("TPIN_REQUIRED");
  });

  it.each([
    [prepaid, "Example Wireless", "••••3210"],
    [postpaid, "Fictional Mobile", "••••0000"],
    [dth, "Demo DTH", "••••2345"],
  ])(
    "creates a successful payment and a private receipt with the full number for $kind",
    async (details, operatorName, masked) => {
      const key = randomUUID();
      const response = await post(details, 20_000, { key });
      expect(response.statusCode).toBe(201);
      const transaction = response.json();
      expect(transaction.state).toBe("success");
      const replay = await post(details, 20_000, { key });
      expect(replay.statusCode).toBe(200);
      expect(replay.json().id).toBe(transaction.id);
      const receipt = await get(`/transactions/${transaction.id}`);
      expect(receipt.json().receipt).toMatchObject({
        kind: details.kind,
        operatorName,
        number: details.number,
        amount: 20_000,
        operatorRef: transaction.partnerRef,
        completedAt: transaction.completedAt,
        ...(details.kind === "prepaid" && { circleName: "Karnataka" }),
      });
      expect((await get(`/transactions/${transaction.id}`, otherCookie)).statusCode).toBe(404);
      expect(JSON.stringify(await database.db.select().from(rechargeReceipts))).not.toContain(
        details.number,
      );
      // Rows from before the sealed column fall back to the stored last four digits.
      await owner.db
        .update(rechargeReceipts)
        .set({ numberEnc: null })
        .where(eq(rechargeReceipts.transactionId, transaction.id));
      expect((await get(`/transactions/${transaction.id}`)).json().receipt.number).toBe(masked);
    },
  );

  it("tracks pending success and reversal through the change feed and filters history", async () => {
    const pending = (await post(prepaid, 10_011)).json();
    const reversal = (await post(postpaid, 10_014)).json();
    const failed = (await post(dth, 10_013)).json();
    expect(pending.state).toBe("pending");
    expect(reversal.state).toBe("success");
    expect(failed).toMatchObject({ state: "failed", reason: { code: "PARTNER_DECLINED" } });
    expect((await get(`/transactions/${pending.id}`)).json().receipt).toBeUndefined();
    await simulatorStore.resolveDue(new Date(Date.now() + 10_000));
    await readTransactionFeed(worker, core, "recharge-test", async () => {});
    const settled = (await get(`/transactions/${pending.id}`)).json();
    expect(settled).toMatchObject({ state: "success", receipt: { number: prepaid.number } });
    expect(changed).toHaveBeenCalledWith(
      agentId,
      expect.objectContaining({ id: pending.id, state: "success" }),
    );
    const reversed = (await get(`/transactions/${reversal.id}`)).json();
    expect(reversed).toMatchObject({ state: "reversed", reason: { code: "PARTNER_REVERSED" } });
    expect(reversed.receipt).toBeUndefined();
    const today = istDay(new Date());
    const history = await get(`/transactions?service=recharge&from=${today}&to=${today}`);
    expect(history.statusCode).toBe(200);
    expect(history.json().items).toContainEqual(expect.objectContaining({ id: pending.id }));
    expect(history.json().items).not.toContainEqual(expect.objectContaining({ id: reversal.id }));
    expect(
      (await get(`/transactions?service=recharge&from=${today}&to=${today}`, otherCookie)).json()
        .items,
    ).toEqual([]);
  });

  it("records a selected plan amount mismatch as a partner decline", async () => {
    const plans = await get("/recharge/plans?operatorCode=EXAMPLE&circleCode=KA");
    expect(plans.statusCode).toBe(200);
    const plan = plans.json().items[0];
    const response = await post({ ...prepaid, planId: plan.id }, plan.amount + 100);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      state: "failed",
      reason: { code: "PARTNER_DECLINED" },
    });
  });

  it("supports OTT operators, plans, payment + receipt, and DTH customer info", async () => {
    const ottOps = await get("/recharge/operators?kind=ott");
    expect(ottOps.statusCode).toBe(200);
    expect(ottOps.json().items[0]).toMatchObject({
      code: "STREAM_PLUS",
      kind: "ott",
      minAmountPaise: expect.any(Number),
      maxAmountPaise: expect.any(Number),
    });
    const ottPlans = await get("/recharge/ott/plans?operatorCode=STREAM_PLUS");
    expect(ottPlans.statusCode).toBe(200);
    const ottPlan = ottPlans.json().items[0];
    const ottPaid = await post(
      {
        kind: "ott",
        operatorCode: "STREAM_PLUS",
        number: "9876543210",
        email: "viewer@example.com",
        planId: ottPlan.id,
      },
      ottPlan.amount,
    );
    expect(ottPaid.statusCode).toBe(201);
    expect(ottPaid.json().state).toBe("success");
    const ottReceipt = await get(`/transactions/${ottPaid.json().id}`);
    expect(ottReceipt.json().receipt).toMatchObject({
      kind: "ott",
      operatorName: "StreamPlus",
      number: "9876543210",
      amount: ottPlan.amount,
    });

    const dthInfo = await app.inject({
      method: "POST",
      url: "/portal/recharge/v1/dth/customer-info",
      headers: { cookie, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { operatorCode: "DEMO_DTH", number: "VC123456" },
    });
    expect(dthInfo.statusCode).toBe(200);
    expect(dthInfo.json()).toMatchObject({
      operatorCode: "DEMO_DTH",
      number: "VC123456",
      customerName: "Asha Rao",
    });
  });
});
