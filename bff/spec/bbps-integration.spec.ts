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
import { createBbpsCatalogue } from "../src/modules/bbps/catalogue.js";
import { createTransactionService } from "../src/modules/transactions/service.js";
import { readTransactionFeed } from "../src/modules/transactions/worker.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { agentCredentials, agents, entitlements, bbpsReceipts } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP BBPS integration: container runtime unavailable.");
}

describe.skipIf(!available)("BBPS with Redis, PostgreSQL and the Core simulator", () => {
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
  const coreCreate = vi.fn();
  const agentId = randomUUID();
  const otherId = randomUUID();
  const config = testConfig();
  const tpin = "135790";
  let cookie: string;
  let otherCookie: string;
  const exact = { billerId: "cedar-power", params: { accountNumber: "1234567890" } };
  const partial = {
    billerId: "harbour-electric",
    params: { accountNumber: "1234567890", division: "DIV123" },
  };
  const quickPay = { billerId: "spruce-fibre", params: { accountNumber: "1234567890" } };
  const payer = {
    name: "Asha Rao",
    mobile: "9876543210",
    gender: "female",
    dob: "1990-01-01",
    address: { line1: "3 Park Road", pinCode: "110001", postOffice: "New Delhi GPO" },
    documentType: "pan",
    documentNumber: "AAAAA1234A",
  };
  const any = { billerId: "ridge-broadband", params: { accountNumber: "1234567890" } };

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
      await setup`CREATE DATABASE bbps_simulator`;
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-bbps-app'`;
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
    bffUrl.password = "fixture-bbps-app";
    database = createDatabase({ ...config, DATABASE_URL: bffUrl.href });
    const simulatorUrl = new URL(config.DATABASE_URL);
    simulatorUrl.pathname = "/bbps_simulator";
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
    coreCreate.mockImplementation(core.createTransaction);
    core = { ...core, createTransaction: coreCreate };
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000010", name: "BBPS agent", status: "active" },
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
    await owner.db.insert(entitlements).values({ agentId, serviceCode: "bbps", enabled: true });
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
        : url.startsWith("/reports")
          ? `/portal/reports/v1${url}`
          : `/portal/bbps/v1${url.replace(/^\/bbps/, "")}`,
      headers: { cookie: session },
    });
  function post(
    details: object,
    amount: number,
    overrides: { tpin?: string | null; key?: string; session?: string } = {},
  ) {
    return app.inject({
      method: "POST",
      url: "/portal/transactions/v1/transactions",
      headers: {
        cookie: overrides.session ?? cookie,
        origin: config.PORTAL_ORIGIN,
        "x-requested-with": "portal",
        "idempotency-key": overrides.key ?? randomUUID(),
      },
      payload: {
        service: "bbps",
        details,
        amount,
        tpin: overrides.tpin === null ? undefined : (overrides.tpin ?? tpin),
      },
    });
  }

  function fetchBill(details: object, session = cookie) {
    return app.inject({
      method: "POST",
      url: "/portal/bbps/v1/bills/fetch",
      headers: { cookie: session, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: details,
    });
  }

  function quote(details: object, billAmount: number, session = cookie) {
    return app.inject({
      method: "POST",
      url: "/portal/bbps/v1/payments/quote",
      headers: { cookie: session, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { ...details, billAmount },
    });
  }

  async function pay(details: object, billAmount: number, extra?: object) {
    const quoted = await quote(details, billAmount);
    expect(quoted.statusCode).toBe(200);
    const { quoteRef, total } = quoted.json();
    return post({ ...details, quoteRef, ...extra }, total);
  }

  it("blocks bill fetch, quote and payment until BBPS consent is accepted", async () => {
    const statusBefore = await get("/bbps/consent");
    expect(statusBefore.statusCode).toBe(200);
    expect(statusBefore.json()).toMatchObject({ status: "pending", acceptedAt: null });
    expect((await fetchBill(exact)).json().code).toBe("BBPS_CONSENT_REQUIRED");
    expect((await quote(quickPay, 15_000)).json().code).toBe("BBPS_CONSENT_REQUIRED");
    expect((await post(quickPay, 15_000)).json().code).toBe("BBPS_CONSENT_REQUIRED");

    const accepted = await app.inject({
      method: "POST",
      url: "/portal/bbps/v1/consent",
      headers: { cookie, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { accepted: true },
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toMatchObject({ status: "accepted", acceptedAt: expect.any(String) });
    expect((await get("/bbps/consent")).json().status).toBe("accepted");
  });

  it("guards the catalogue and fetch and keeps bill quotes private", async () => {
    expect((await get("/bbps/categories", "")).statusCode).toBe(401);
    expect((await get("/bbps/categories", otherCookie)).json().code).toBe("SERVICE_NOT_ENABLED");
    expect((await fetchBill(exact, otherCookie)).statusCode).toBe(403);
    expect((await get("/bbps/categories")).json().items).toContainEqual({
      code: "electricity",
      name: "Electricity",
    });
    const page = (await get("/bbps/billers?category=electricity")).json();
    expect(page.items).toHaveLength(4);
    expect(
      (await get(`/bbps/billers?category=electricity&cursor=${page.nextCursor}`)).json().items,
    ).toHaveLength(1);
    const searched = (await get("/bbps/billers?category=electricity&q=cedar")).json();
    expect(searched.items).toMatchObject([{ id: exact.billerId, amountRule: "exact" }]);

    const first = await fetchBill(exact);
    expect(first.statusCode).toBe(200);
    const { fetchRef } = first.json();
    const stored = await redis.get(`bbps:fetch:${agentId}:${fetchRef}`);
    expect(stored).toBeTruthy();
    expect(stored).not.toContain(exact.params.accountNumber);
    expect(await redis.pttl(`bbps:fetch:${agentId}:${fetchRef}`)).toBeGreaterThan(0);
    expect((await fetchBill(exact)).json().fetchRef).not.toBe(fetchRef);
    expect(
      (await fetchBill({ ...exact, params: { accountNumber: "1234560000" } })).json().code,
    ).toBe("BILL_NOT_FOUND");
  });

  it("serves fresh and stale catalogue data with query-specific cache keys", async () => {
    let now = Date.now();
    await redis.del("cache:bbps:categories");
    const categories = vi.fn(core.listBbpsCategories);
    const billers = vi.fn(core.listBbpsBillers);
    const service = createBbpsCatalogue(
      redis,
      { ...core, listBbpsCategories: categories, listBbpsBillers: billers },
      () => now,
    );
    const ctx = { requestId: "bbps-test" };
    const value = await service.categories(ctx);
    expect(await service.categories(ctx)).toEqual(value);
    expect(categories).toHaveBeenCalledOnce();
    now += 24 * 3600_000 + 1;
    categories.mockRejectedValueOnce(new CoreUnavailableError("connect_failed"));
    expect(await service.categories(ctx)).toEqual(value);
    expect(categories).toHaveBeenCalledTimes(2);
    const query = { category: "gas", q: "ORCHARD" };
    const first = await service.listBillers(query, ctx);
    expect(await service.listBillers({ ...query, q: "orchard" }, ctx)).toEqual(first);
    const next = await service.listBillers({ ...query, category: "water" }, ctx);
    expect(next.items).toHaveLength(0);
    expect(billers).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid params, missing TPIN, expired or cross-agent quotes and disallowed amounts before Core", async () => {
    coreCreate.mockClear();
    await owner.db
      .insert(entitlements)
      .values({ agentId: otherId, serviceCode: "bbps", enabled: true });
    await app.inject({
      method: "POST",
      url: "/portal/bbps/v1/consent",
      headers: { cookie: otherCookie, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { accepted: true },
    });
    const { fetchRef } = (await fetchBill(exact)).json();
    const fetched = { ...exact, fetchRef };
    const { quoteRef, total } = (await quote(fetched, 48_600)).json();
    const details = { ...fetched, quoteRef };
    expect((await post(details, total, { tpin: null })).json().code).toBe("TPIN_REQUIRED");
    expect(
      (await quote({ ...quickPay, params: { ...quickPay.params, undeclared: "x" } }, 15_000)).json()
        .code,
    ).toBe("VALIDATION_ERROR");
    expect((await post(exact, 48_600)).json().code).toBe("VALIDATION_ERROR");
    expect((await post(details, 48_500)).json().code).toBe("AMOUNT_NOT_ALLOWED");
    expect(
      (await post(details, total, { session: otherCookie })).json().fieldErrors,
    ).toHaveProperty(["details.quoteRef"]);
    expect(
      (await post({ ...details, params: { accountNumber: "1234567891" } }, total)).json().code,
    ).toBe("VALIDATION_ERROR");
    const expired = { ...exact, params: { accountNumber: "1234569999" } };
    const expiredBill = (await fetchBill(expired)).json();
    expect((await quote({ ...expired, fetchRef: expiredBill.fetchRef }, 48_600)).json().code).toBe(
      "VALIDATION_ERROR",
    );
    const partialBill = (await fetchBill(partial)).json();
    expect((await quote({ ...partial, fetchRef: partialBill.fetchRef }, 48_601)).json().code).toBe(
      "AMOUNT_NOT_ALLOWED",
    );
    const anyBill = (await fetchBill(any)).json();
    expect((await quote({ ...any, fetchRef: anyBill.fetchRef }, 100_001)).json().code).toBe(
      "AMOUNT_NOT_ALLOWED",
    );
    expect(coreCreate).not.toHaveBeenCalled();
  });

  it("creates an exact payment and replays it after quote expiry, projecting a receipt with the full account", async () => {
    const { fetchRef } = (await fetchBill(exact)).json();
    const key = randomUUID();
    const fetched = { ...exact, fetchRef };
    const quoted = (await quote(fetched, 48_600)).json();
    expect(quoted).toMatchObject({
      billAmount: 48_600,
      fee: 500,
      total: 49_100,
      payerRequired: false,
    });
    const { quoteRef, total } = quoted;
    const details = { ...fetched, quoteRef };
    const ctx = { requestId: "bbps-fee-test" };
    const before = await core.getWallet(agentId, ctx);
    const paid = await post(details, total, { key });
    expect(paid.statusCode).toBe(201);
    expect(paid.json().state).toBe("success");
    const { id, partnerRef } = paid.json();
    await redis.del(`bbps:fetch:${agentId}:${fetchRef}`);
    await redis.del(`bbps:quote:${agentId}:${quoteRef}`);
    const replay = await post(details, total, { key });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().id).toBe(id);
    expect((await post(details, total + 1, { key })).json().code).toBe("IDEMPOTENCY_CONFLICT");
    expect((await core.getWallet(agentId, ctx)).balance).toBe(before.balance - total);
    const today = istDay(new Date());
    const report = await get(`/reports?service=bbps&from=${today}&to=${today}&sort=amount`);
    expect(report.json().items).toContainEqual(
      expect.objectContaining({
        id,
        amount: 48_600,
        fee: 500,
        total,
      }),
    );
    const view = await get(`/transactions/${id}`);
    expect(view.json().bbpsReceipt).toEqual({
      billerName: "Cedar Power",
      category: "electricity",
      params: { accountNumber: exact.params.accountNumber },
      customerName: "Asha Rao",
      billNumber: "BILL-7890",
      amount: total,
      billAmount: 48_600,
      fee: 500,
      bbpsRef: partnerRef,
      approvalRef: expect.stringMatching(/^APP-/),
      completedAt: expect.any(String),
    });
    expect(JSON.stringify(await database.db.select().from(bbpsReceipts))).not.toContain(
      exact.params.accountNumber,
    );
    expect((await get(`/transactions/${id}`, otherCookie)).statusCode).toBe(404);
    // Rows from before the sealed column fall back to the stored masked values.
    await owner.db
      .update(bbpsReceipts)
      .set({ paramsEnc: null })
      .where(eq(bbpsReceipts.transactionId, id));
    expect((await get(`/transactions/${id}`)).json().bbpsReceipt.params).toEqual({
      accountNumber: "••••7890",
    });
  });

  it("accepts partial and bounded any payments and resolves quick pay through the feed", async () => {
    for (const [details, amount] of [
      [partial, 12_000],
      [any, 60_000],
    ] as const) {
      const { fetchRef } = (await fetchBill(details)).json();
      const response = await pay(
        { ...details, fetchRef },
        amount,
        amount >= 50_000 ? { payer } : undefined,
      );
      expect(response.statusCode).toBe(201);
      expect(response.json().state).toBe("success");
    }
    const success = await pay(quickPay, 15_000);
    expect(success.json().state).toBe("success");
    const pending = await pay(quickPay, 15_012);
    expect(pending.statusCode).toBe(201);
    expect(pending.json().state).toBe("pending");
    await simulatorStore.resolveDue(new Date(Date.now() + 4000));
    await readTransactionFeed(worker, core, "bbps-test", async () => {});
    const { id } = pending.json();
    expect((await get(`/transactions/${id}`)).json()).toMatchObject({
      state: "failed",
      reason: { code: "PARTNER_DECLINED" },
    });
    expect((await get(`/transactions/${id}`)).json().bbpsReceipt).toBeUndefined();
    expect(changed).toHaveBeenCalledWith(agentId, expect.objectContaining({ id, state: "failed" }));
    const today = istDay(new Date());
    const history = await get(`/transactions?service=bbps&from=${today}&to=${today}`);
    expect(history.json().items).not.toContainEqual(expect.objectContaining({ id }));
  });

  it("requires valid payer details before Core and stores only a masked document on the receipt", async () => {
    coreCreate.mockClear();
    const quoted = (await quote(quickPay, 50_000)).json();
    expect(quoted).toMatchObject({ payerRequired: true, fee: 0, total: 50_000 });
    const details = { ...quickPay, quoteRef: quoted.quoteRef };
    expect((await post(details, quoted.total)).json().fieldErrors).toHaveProperty([
      "details.payer",
    ]);
    expect(
      (await post({ ...details, payer: { ...payer, documentNumber: "BAD" } }, quoted.total))
        .statusCode,
    ).toBe(422);
    expect(coreCreate).not.toHaveBeenCalled();
    const response = await post({ ...details, payer }, quoted.total);
    expect(response.statusCode).toBe(201);
    const receipt = (await get(`/transactions/${response.json().id}`)).json().bbpsReceipt;
    expect(receipt.payerDocumentMasked).toBe("••••234A");
    expect(JSON.stringify(receipt)).not.toContain(payer.documentNumber);
    expect(JSON.stringify(await owner.db.select().from(bbpsReceipts))).not.toContain(
      payer.documentNumber,
    );
  });

  it("raises and tracks BBPS complaints for successful transactions", async () => {
    const reasons = await get("/bbps/complaints/reasons");
    expect(reasons.statusCode).toBe(200);
    expect(reasons.json().items.length).toBeGreaterThan(0);
    const paid = await pay(quickPay, 15_000);
    expect(paid.statusCode).toBe(201);
    const txnId = paid.json().id;
    const disposition = reasons.json().items[0].code;

    const raised = await app.inject({
      method: "POST",
      url: "/portal/bbps/v1/complaints",
      headers: { cookie, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { transactionId: txnId, disposition, description: "Bill not updated by biller" },
    });
    expect(raised.statusCode).toBe(201);
    expect(raised.json()).toMatchObject({
      transactionId: txnId,
      disposition,
      status: "open",
      complaintRef: expect.stringMatching(/^CMP-/),
    });

    const dup = await app.inject({
      method: "POST",
      url: "/portal/bbps/v1/complaints",
      headers: { cookie, origin: config.PORTAL_ORIGIN, "x-requested-with": "portal" },
      payload: { transactionId: txnId, disposition, description: "Duplicate complaint" },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe("COMPLAINT_ALREADY_EXISTS");

    const list = await get(`/bbps/complaints?status=open&search=${raised.json().complaintRef}`);
    expect(list.statusCode).toBe(200);
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0].id).toBe(raised.json().id);
  });

  it("rate-limits bill fetches independently for each agent", async () => {
    await redis.set(`rl:bbps:fetch:${agentId}`, "30", "EX", 60);
    const response = await fetchBill(exact);
    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBeTruthy();
    expect((await fetchBill(exact, otherCookie)).statusCode).toBe(200);
  });
});
