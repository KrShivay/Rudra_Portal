import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hash } from "@node-rs/argon2";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { count, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import type { CoreClient } from "../src/core/contract/client.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import { withSettlementResults } from "../src/modules/settlement/receipts.js";
import { transactionChannel } from "../src/modules/transactions/types.js";
import { readTransactionFeed } from "../src/modules/transactions/worker.js";
import { createTransactionService } from "../src/modules/transactions/service.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agents,
  auditLog,
  entitlements,
  settlementAccounts,
  transactions,
} from "../src/platform/db-schema.js";
import { createRedis, redisPrefix } from "../src/platform/redis.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createSessionStore } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

// Capture what the application logs, at the most verbose level.
const logs = vi.hoisted(() => [] as string[]);
vi.mock("../src/platform/logger.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/platform/logger.js")>();
  return {
    ...original,
    createLogger: (config: Parameters<typeof original.createLogger>[0]) =>
      original.createLogger(
        { ...config, LOG_LEVEL: "debug" },
        {
          write: (line: string) => {
            logs.push(line);
          },
        },
      ),
  };
});

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP settlement integration: container runtime unavailable.");
}

describe.skipIf(!available)("Settlement with Redis, PostgreSQL and the Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let simStore: ReturnType<typeof createSimulatorStore>;
  let core: CoreClient;
  const coreCreate = vi.fn();
  const coreQuote = vi.fn();
  const coreDelete = vi.fn();
  const agentId = randomUUID();
  const otherId = randomUUID();
  const config = testConfig();
  const tpin = "135790";
  const account = "123456789012";
  let cookie: string;
  let otherCookie: string;
  let accountId: string;

  beforeAll(async () => {
    await Promise.all([
      new PostgreSqlContainer("postgres:16").start().then((c) => {
        pg = c;
      }),
      new GenericContainer("redis:7")
        .withExposedPorts(6379)
        .start()
        .then((c) => {
          cache = c;
        }),
    ]);
    config.DATABASE_URL = pg.getConnectionUri();
    config.REDIS_URL = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    config.MONEY_AGENT_LIMIT = 100;
    owner = createDatabase(config);
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE DATABASE settlement_simulator`;
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-settlement-app'`;
      await migrate(owner.db, { migrationsFolder: "./drizzle" });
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
    bffUrl.password = "fixture-settlement-app";
    database = createDatabase({ ...config, DATABASE_URL: bffUrl.href });
    const simulatorUrl = new URL(config.DATABASE_URL);
    simulatorUrl.pathname = "/settlement_simulator";
    await migrateSimulator(simulatorUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simulatorUrl.href,
      SIM_OPENING_BALANCE: 1_000_000_000,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_RESOLVE_INTERVAL_MS: 3_600_000,
    });
    simStore = createSimulatorStore(simConfig);
    simulator = await buildSimulator(simConfig, { store: simStore });
    core = createHttpCoreClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const result = await simulator.inject({
          url: url.pathname + url.search,
          method: (init?.method ?? "GET") as "GET" | "POST" | "DELETE",
          headers: Object.fromEntries(new Headers(init?.headers)),
          payload: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(result.statusCode === 204 ? null : result.body, {
          status: result.statusCode,
          headers: { "content-type": "application/json" },
        });
      },
    });
    coreCreate.mockImplementation(core.createTransaction);
    coreQuote.mockImplementation(core.quoteSettlement);
    coreDelete.mockImplementation(core.deleteSettlementAccount);
    core = {
      ...core,
      createTransaction: coreCreate,
      quoteSettlement: coreQuote,
      deleteSettlementAccount: coreDelete,
    };
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000020", name: "Settlement agent", status: "active" },
      { id: otherId, mobile: "9999000021", name: "Other agent", status: "active" },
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
    await owner.db
      .insert(entitlements)
      .values({ agentId, serviceCode: "settlement", enabled: true });
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `__Host-sid=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `__Host-sid=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis, core });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await simulator?.close();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const ifsc = "FICT0000001";
  const headers = (session: string) => ({
    cookie: session,
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "portal",
  });
  const get = (path: string, session = cookie) =>
    app.inject({ url: path, headers: { cookie: session } });
  const post = (path: string, payload: object, session = cookie) =>
    app.inject({
      url: `/portal/settlement/v1${path}`,
      method: "POST",
      headers: headers(session),
      payload,
    });
  const read = (id: string, session = cookie) =>
    get(`/portal/transactions/v1/transactions/${id}`, session);
  const list = (session = cookie) => get("/portal/settlement/v1/accounts", session);
  const pay = (details: object, amount: number, session = cookie, key = randomUUID()) =>
    app.inject({
      url: "/portal/transactions/v1/transactions",
      method: "POST",
      headers: { ...headers(session), "idempotency-key": key },
      payload: { service: "settlement", details, amount, tpin },
    });
  const remove = (id: string, key: string, supplied = tpin, session = cookie) =>
    app.inject({
      url: `/portal/settlement/v1/accounts/${id}`,
      method: "DELETE",
      headers: { ...headers(session), "idempotency-key": key },
      payload: { tpin: supplied },
    });
  async function verified(number: string, session = cookie) {
    const quote = await post("/quote", { kind: "verify" }, session);
    expect(quote.statusCode).toBe(200);
    expect(quote.json()).toMatchObject({ amount: 0, fee: 300, gst: 54, total: 354 });
    const response = await pay(
      { kind: "verify", account: { accountNumber: number, ifsc } },
      quote.json().total,
      session,
    );
    expect(response.statusCode).toBe(201);
    expect(response.json().state).toBe("success");
    const detail = await read(response.json().id, session);
    expect(detail.statusCode).toBe(200);
    expect(detail.json().settlementReceipt).toMatchObject({
      kind: "verify",
      accountNumber: number,
      ifsc,
      bankName: "Fictional Bank",
      amount: 0,
      fee: 300,
      gst: 54,
      total: 354,
      verifiedName: expect.any(String),
      verificationRef: expect.any(String),
      bankRef: response.json().partnerRef,
    });
    return {
      accountNumber: number,
      ifsc,
      verificationRef: detail.json().settlementReceipt.verificationRef as string,
      holderName: detail.json().settlementReceipt.verifiedName as string,
    };
  }
  const add = async (number: string, session = cookie) =>
    post("/accounts", await verified(number, session), session);
  const payoutQuote = (amount: number, id = accountId, mode = "imps", session = cookie) =>
    post("/quote", { kind: "payout", accountId: id, amount, mode }, session);
  async function payoutIntent(amount: number, id = accountId, mode = "imps", session = cookie) {
    const quote = await payoutQuote(amount, id, mode, session);
    expect(quote.statusCode).toBe(200);
    const { quoteRef, total } = quote.json();
    return {
      details: { kind: "payout", accountId: id, mode, quoteRef: quoteRef as string },
      total: total as number,
    };
  }
  async function backdate(id = agentId) {
    const result = await simulator.inject({
      method: "POST",
      url: simulatorControlPaths.settlementAccountsBackdate,
      payload: { agentIds: [id] },
    });
    expect(result.statusCode).toBe(204);
  }
  const rowCount = async () =>
    Number(
      (
        await owner.db
          .select({ value: count() })
          .from(transactions)
          .where(eq(transactions.agentId, agentId))
      )[0]?.value,
    );

  it("requires a session and entitlement and returns Core IFSC details and limits", async () => {
    expect((await list("")).statusCode).toBe(401);
    expect((await list(otherCookie)).json().code).toBe("SERVICE_NOT_ENABLED");
    expect((await payoutQuote(10000, randomUUID(), "imps", otherCookie)).statusCode).toBe(403);
    expect(
      (await pay({ kind: "verify", account: { accountNumber: account, ifsc } }, 354, otherCookie))
        .statusCode,
    ).toBe(403);
    const listed = await list();
    expect(listed.statusCode).toBe(200);
    expect(listed.json()).toEqual({
      items: [],
      limits: {
        minPaise: 10_000,
        impsMaxPaise: 50_000_000,
        neftMaxPaise: 100_000_000,
        dailyMaxPaise: 100_000_000,
        dailyUsedPaise: 0,
        maxAccounts: 3,
        payoutWaitHours: 24,
      },
    });
    expect((await get(`/portal/settlement/v1/ifsc/${ifsc}`)).json()).toMatchObject({
      ifsc,
      bank: "Fictional Bank",
    });
    expect((await get("/portal/settlement/v1/ifsc/ZZZZ0000001")).statusCode).toBe(404);
  });

  it("verifies before add, round-trips the sealed number and passes through account errors", async () => {
    const payload = await verified(account);
    expect(
      (await post("/accounts", { ...payload, accountNumber: "123456789222" })).json().code,
    ).toBe("VERIFICATION_INVALID");
    const added = await post("/accounts", payload);
    expect(added.statusCode).toBe(201);
    expect(added.json()).toMatchObject({
      accountNumber: account,
      accountMasked: "XXXXXX9012",
      status: "active",
    });
    accountId = added.json().id;
    const addedAccount: Record<string, unknown> = { ...added.json() };
    delete addedAccount.otpFlag;
    expect((await list()).json().items).toEqual([addedAccount]);
    const stored = await owner.db
      .select()
      .from(settlementAccounts)
      .where(eq(settlementAccounts.accountId, accountId));
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(account);
    // Replaying the same verified add returns the same account (retry-safe), not a second one.
    const replay = await post("/accounts", payload);
    expect(replay.json().id).toBe(accountId);
    expect((await add(account)).json().code).toBe("ACCOUNT_EXISTS");
    for (const number of ["123456789023", "123456789034"])
      expect((await add(number)).statusCode).toBe(201);
    const fourth = await add("123456789045");
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().code).toBe("ACCOUNT_LIMIT");
    const failed = await pay(
      { kind: "verify", account: { accountNumber: "123456780000", ifsc } },
      354,
    );
    expect(failed.json()).toMatchObject({ state: "failed", reason: { code: "PARTNER_DECLINED" } });
    expect((await read(failed.json().id)).json().settlementReceipt).toBeUndefined();
  });

  it("pre-checks cooldown and amount, then backdates and rejects wrong, expired or reused quotes", async () => {
    const baselineQuotes = coreQuote.mock.calls.length;
    const before = await rowCount();
    const cooled = await payoutQuote(10_000);
    expect(cooled.statusCode).toBe(409);
    expect(cooled.json()).toMatchObject({
      code: "ACCOUNT_NOT_READY",
      availableAt: expect.any(String),
    });
    expect((await payoutQuote(9_999)).json().code).toBe("AMOUNT_OUT_OF_RANGE");
    expect((await payoutQuote(50_000_001)).json().code).toBe("AMOUNT_OUT_OF_RANGE");
    expect((await payoutQuote(100_000_001, accountId, "neft")).json().code).toBe(
      "AMOUNT_OUT_OF_RANGE",
    );
    expect(coreQuote).toHaveBeenCalledTimes(baselineQuotes);
    await backdate();
    const { details, total } = await payoutIntent(10_000);
    const baselineCreates = coreCreate.mock.calls.length;
    for (const response of [
      await pay({ ...details, quoteRef: randomUUID() }, total),
      await pay({ ...details, accountId: randomUUID() }, total),
      await pay({ ...details, mode: "neft" }, total),
      await pay(details, total + 1),
    ]) {
      expect(response.statusCode).toBe(422);
      expect(response.json().code).toBe("QUOTE_INVALID");
    }
    const expired = await payoutIntent(10_001);
    const redisKey = `settlement:quote:${agentId}:${expired.details.quoteRef}`;
    const snapshot = JSON.parse((await redis.get(redisKey))!);
    snapshot.quote.expiresAt = new Date(Date.now() - 1000).toISOString();
    await redis.set(redisKey, JSON.stringify(snapshot), "EX", 60);
    expect((await pay(expired.details, expired.total)).json().code).toBe("QUOTE_INVALID");
    expect(coreCreate).toHaveBeenCalledTimes(baselineCreates);
    expect(await rowCount()).toBe(before);

    const key = randomUUID();
    const accepted = await pay(details, total, cookie, key);
    expect(accepted.statusCode).toBe(201);
    expect((await pay(details, total)).json().code).toBe("QUOTE_INVALID");
    await redis.del(`settlement:quote:${agentId}:${details.quoteRef}`);
    expect((await pay(details, total, cookie, key)).statusCode).toBe(200);
    expect(coreCreate).toHaveBeenCalledTimes(baselineCreates + 1);
    expect(await rowCount()).toBe(before + 1);
    const concurrent = await payoutIntent(10_002);
    const responses = await Promise.all([
      pay(concurrent.details, concurrent.total),
      pay(concurrent.details, concurrent.total),
    ]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([201, 422]);
    expect(await rowCount()).toBe(before + 2);

    // A once-ready account can still be blocked before the debit is sent.
    const blocked = await payoutIntent(10_004);
    await simStore.sql`update settlement_accounts set payout_allowed_at=now() + interval '1 hour' where id=${accountId}`;
    const blockedCreate = await pay(blocked.details, blocked.total);
    expect(blockedCreate.statusCode).toBe(409);
    expect(blockedCreate.json()).toMatchObject({
      code: "ACCOUNT_NOT_READY",
      availableAt: expect.any(String),
    });
    expect(await rowCount()).toBe(before + 2);
    await backdate();
  });

  it("settles pending payouts, publishes updates, and reports full receipt details only to the owner", async () => {
    const before = (await list()).json().limits.dailyUsedPaise;
    const payAmount = async (amount: number) => {
      const { details, total } = await payoutIntent(amount);
      const response = await pay(details, total);
      expect(response.statusCode).toBe(201);
      return response.json();
    };
    const pending = await payAmount(20_011);
    const pendingFailure = await payAmount(20_012);
    const failed = await payAmount(20_013);
    const reversible = await payAmount(20_014);
    expect(pending.state).toBe("pending");
    expect(pendingFailure.state).toBe("pending");
    expect(failed).toMatchObject({ state: "failed", reason: { code: "PARTNER_DECLINED" } });
    expect(reversible.state).toBe("success");
    expect((await list()).json().limits.dailyUsedPaise).toBe(before + 20_011 + 20_012 + 20_014);
    expect((await read(pending.id)).json().settlementReceipt).toBeUndefined();
    expect((await read(failed.id)).json().settlementReceipt).toBeUndefined();

    const txCore = withSettlementResults(core, database, createKeyring(config));
    const channel = transactionChannel(redisPrefix(config), agentId);
    const subscriber = createRedis(config);
    const published = vi.fn();
    try {
      await subscriber.connect();
      subscriber.on("message", published);
      await subscriber.subscribe(channel);
      const service = createTransactionService({
        config,
        database,
        redis,
        core: txCore,
        audit: async () => {},
        events: {
          changed: async (agent, view) => {
            await redis.publish(
              transactionChannel(redisPrefix(config), agent),
              JSON.stringify(view),
            );
          },
          scheduleCheck: async () => {},
        },
      });
      await simStore.resolveDue(new Date(Date.now() + 4000));
      await service.refresh(pending.id, { requestId: "settle-pending" });
      await readTransactionFeed(service, txCore, "settle-feed", async () => {});
      await vi.waitFor(() => {
        expect(published.mock.calls.map(([, data]) => JSON.parse(data))).toContainEqual(
          expect.objectContaining({ id: pending.id, service: "settlement", state: "success" }),
        );
        expect(published.mock.calls.map(([, data]) => JSON.parse(data))).toContainEqual(
          expect.objectContaining({ id: reversible.id, state: "reversed" }),
        );
      });
    } finally {
      subscriber.disconnect();
    }

    const detail = (await read(pending.id)).json();
    expect(detail.settlementReceipt).toMatchObject({
      kind: "payout",
      accountId,
      accountNumber: account,
      ifsc,
      bankName: "Fictional Bank",
      amount: 20_011,
      fee: 600,
      gst: 108,
      total: 20_719,
      mode: "imps",
      utr: expect.any(String),
      bankRef: detail.partnerRef,
      completedAt: detail.completedAt,
    });
    expect((await read(pending.id, otherCookie)).statusCode).toBe(404);
    expect((await read(pendingFailure.id)).json().state).toBe("failed");
    expect((await read(reversible.id)).json().state).toBe("reversed");
    expect((await list()).json().limits.dailyUsedPaise).toBe(before + 20_011);

    const day = new Date(Date.parse(pending.createdAt) + 330 * 60_000).toISOString().slice(0, 10);
    const report = await get(`/portal/reports/v1/reports?service=settlement&from=${day}&to=${day}`);
    expect(report.statusCode).toBe(200);
    expect(report.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: pending.id,
          kind: "payout",
          amount: 20_011,
          accountNumber: account,
          bankName: "Fictional Bank",
          fee: 600,
          gst: 108,
          utr: detail.settlementReceipt.utr,
          state: "success",
          mode: "imps",
        }),
      ]),
    );
    // Reports are success-only: reversed and failed payouts stay out.
    expect(report.json().items).not.toContainEqual(expect.objectContaining({ id: reversible.id }));
    expect(
      (
        await get(
          `/portal/reports/v1/reports?service=settlement&from=${day}&to=${day}`,
          otherCookie,
        )
      ).json(),
    ).toMatchObject({ code: "SERVICE_NOT_ENABLED" });
    await owner.db
      .insert(entitlements)
      .values({ agentId: otherId, serviceCode: "settlement", enabled: true });
    expect(
      (
        await get(
          `/portal/reports/v1/reports?service=settlement&from=${day}&to=${day}`,
          otherCookie,
        )
      ).json().items,
    ).toEqual([]);
    const stored = await owner.db.execute(
      sql`select account_number_enc from settlement_receipts where transaction_id=${pending.id}`,
    );
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(account);
  });

  it("allows a max-size NEFT plus charges and leaves the daily cap to Core", async () => {
    await owner.db
      .insert(entitlements)
      .values({ agentId: otherId, serviceCode: "settlement", enabled: true })
      .onConflictDoNothing();
    const added = await add("223456789012", otherCookie);
    expect(added.statusCode).toBe(201);
    await backdate(otherId);
    const id = added.json().id;
    const max = await payoutIntent(100_000_000, id, "neft", otherCookie);
    expect(max.total).toBe(100_000_354);
    const accepted = await pay(max.details, max.total, otherCookie);
    expect(accepted.statusCode).toBe(201);
    expect(accepted.json().state).toBe("success");
    const extra = await payoutIntent(10_000, id, "neft", otherCookie);
    const limited = await pay(extra.details, extra.total, otherCookie);
    expect(limited.statusCode).toBe(201);
    expect(limited.json()).toMatchObject({ state: "failed", reason: { code: "LIMIT_EXCEEDED" } });
    expect((await list(otherCookie)).json().limits.dailyUsedPaise).toBe(100_000_000);
  });

  it("requires fresh TPIN and audits idempotent deletes once", async () => {
    const key = randomUUID();
    const baseline = coreDelete.mock.calls.length;
    expect((await remove(accountId, key, "654321")).json().code).toBe("TPIN_INVALID");
    expect(coreDelete).toHaveBeenCalledTimes(baseline);
    const intent = await payoutIntent(10_000);
    expect((await remove(accountId, key)).statusCode).toBe(204);
    expect((await remove(accountId, key, "654321")).json().code).toBe("TPIN_INVALID");
    expect((await remove(accountId, key)).statusCode).toBe(204);
    expect(coreDelete).toHaveBeenCalledTimes(baseline + 1);
    expect((await list()).json().items).toContainEqual(
      expect.objectContaining({ id: accountId, status: "deleted", accountNumber: account }),
    );
    const deleted = await pay(intent.details, intent.total);
    expect(deleted.statusCode).toBe(409);
    expect(deleted.json().code).toBe("ACCOUNT_NOT_READY");
    const audit = await owner.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "settlement.account.deleted"));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actorId: agentId, target: accountId });
    await remove(accountId, key, "654321");
    expect((await remove(accountId, key)).json().code).toBe("TPIN_LOCKED");
  });

  it("rate-limits per agent without logging account numbers", async () => {
    await redis.set(`rl:settlement:quote:${agentId}`, "30", "EX", 60);
    const limited = await post("/quote", { kind: "verify" });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
    expect((await post("/quote", { kind: "verify" }, otherCookie)).statusCode).toBe(200);
    expect(logs.length).toBeGreaterThan(0);
    for (const number of [account, "123456789023", "123456789034", "223456789012"])
      expect(logs.join("\n")).not.toContain(number);
  });
});
