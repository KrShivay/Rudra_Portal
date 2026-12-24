import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hash } from "@node-rs/argon2";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, eq, sql } from "drizzle-orm";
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
import { simulatorControlPaths, type Scenario } from "../src/core/contract/simulator-control.js";
import { aadhaarValid } from "../src/core/contract/bc.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  aepsReceipts,
  agentCredentials,
  agents,
  entitlements,
  idempotencyKeys,
  transactions,
} from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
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
  console.warn("SKIP AePS integration: container runtime unavailable.");
}

const aadhaar = [..."0123456789"].map((digit) => `23456789012${digit}`).find(aadhaarValid)!;
const pidMarker = "AEPS-PID-FIXTURE";
const capture = (score = 40) => ({
  pidData: `<PidData><Resp qScore="${score}"/><Data>${pidMarker}</Data></PidData>`,
  deviceInfo: { dpId: "fixture", rdsId: "fixture", mi: "fixture", dc: "fixture" },
});

describe.skipIf(!available)("AePS with Redis, PostgreSQL and the Core simulator", () => {
  let pg: StartedPostgreSqlContainer;
  let cache: StartedTestContainer;
  let owner: Database;
  let database: Database;
  let simulatorOwner: ReturnType<typeof postgres>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let simulator: Awaited<ReturnType<typeof buildSimulator>>;
  let core: CoreClient;
  const listBanks = vi.fn<CoreClient["listAepsBanks"]>();
  const agentId = randomUUID();
  const otherId = randomUUID();
  const config = testConfig();
  const tpin = "135790";
  const customerMobile = "9876543210";
  let cookie: string;
  let otherCookie: string;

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
    await migrate(owner.db, { migrationsFolder: "./drizzle" });
    const grants = (file: string) =>
      readFile(new URL(`../../deploy/sql/${file}-grants.sql`, import.meta.url), "utf8");
    const setup = postgres(config.DATABASE_URL, { max: 1 });
    try {
      await setup`CREATE DATABASE aeps_simulator`;
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-aeps-app'`;
      await setup`CREATE ROLE coresim_app LOGIN PASSWORD 'fixture-aeps-core'`;
      await setup.unsafe(await grants("runtime")).simple();
    } finally {
      await setup.end();
    }
    const bffUrl = new URL(config.DATABASE_URL);
    bffUrl.username = "app";
    bffUrl.password = "fixture-aeps-app";
    database = createDatabase({ ...config, DATABASE_URL: bffUrl.href });
    const simulatorUrl = new URL(config.DATABASE_URL);
    simulatorUrl.pathname = "/aeps_simulator";
    await migrateSimulator(simulatorUrl.href);
    simulatorOwner = postgres(simulatorUrl.href, { max: 1 });
    await simulatorOwner.unsafe(await grants("sim")).simple();
    simulatorUrl.username = "coresim_app";
    simulatorUrl.password = "fixture-aeps-core";
    simulator = await buildSimulator(
      simulatorConfigSchema.parse({
        SIM_DATABASE_URL: simulatorUrl.href,
        SIM_OPENING_BALANCE: 0,
        NODE_ENV: "test",
        DEPLOY_ENV: "test",
        LOG_LEVEL: "silent",
      }),
    );
    core = createHttpCoreClient(config, {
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
          headers: result.headers as HeadersInit,
        });
      },
    });
    listBanks.mockImplementation(core.listAepsBanks);
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000022", name: "AePS agent", status: "active" },
      { id: otherId, mobile: "9999000023", name: "Other agent", status: "active" },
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
    await owner.db.insert(entitlements).values({ agentId, serviceCode: "aeps", enabled: true });
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `__Host-sid=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `__Host-sid=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis, core: { ...core, listAepsBanks: listBanks } });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await core?.close();
    await simulator?.close();
    await simulatorOwner?.end();
    redis?.disconnect();
    await database?.close();
    await owner?.close();
    await cache?.stop();
    await pg?.stop();
  });

  const headers = (session: string) => ({
    cookie: session,
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "portal",
  });
  const get = (url: string, session = cookie) => app.inject({ url, headers: { cookie: session } });
  const authenticate = (payload: object, session = cookie) =>
    app.inject({
      method: "POST",
      url: "/portal/aeps/v1/authenticate",
      headers: headers(session),
      payload,
    });
  const details = (kind: string, iin = "900001") => ({
    ...capture(),
    kind,
    iin,
    customerMobile,
    aadhaar,
    consent: true,
  });
  const pay = (data: object, amount: number, key = randomUUID(), session = cookie) =>
    app.inject({
      method: "POST",
      url: "/portal/transactions/v1/transactions",
      headers: { ...headers(session), "idempotency-key": key },
      payload: { service: "aeps", details: data, amount, tpin },
    });
  const context = { requestId: "aeps-spec" };
  const wallet = () => core.getWallet(agentId, context);
  const post = (url: string, payload: object) =>
    app.inject({ method: "POST", url, headers: headers(cookie), payload });
  async function scenario(value: Scenario) {
    const reply = await simulator.inject({
      method: "POST",
      url: simulatorControlPaths.scenarios,
      payload: { agentId, service: "aeps", scenario: value, pendingMs: 2000, remaining: 1 },
    });
    expect(reply.statusCode, reply.body).toBe(201);
  }

  it("requires a session and AePS entitlement on all routes", async () => {
    expect((await get("/portal/aeps/v1/banks", "")).statusCode).toBe(401);
    for (const result of await Promise.all([
      get("/portal/aeps/v1/banks", otherCookie),
      get("/portal/aeps/v1/authentication", otherCookie),
      authenticate(capture(), otherCookie),
      pay(details("withdrawal"), 900, randomUUID(), otherCookie),
    ])) {
      expect(result.statusCode).toBe(403);
      expect(result.json().code).toBe("SERVICE_NOT_ENABLED");
    }
  });

  it("caches the catalogue for 24 hours and falls back to stale data", async () => {
    const first = await get("/portal/aeps/v1/banks");
    expect(first.statusCode).toBe(200);
    const { items, recent } = first.json();
    expect(items).toHaveLength(8);
    expect(recent).toEqual([]);
    expect((await get("/portal/aeps/v1/banks")).json()).toEqual(first.json());
    expect(listBanks).toHaveBeenCalledTimes(1);
    const key = "cache:aeps:banks";
    const entry = JSON.parse((await redis.get(key))!);
    expect(entry.freshUntil - Date.now()).toBeGreaterThan(86_000_000);
    await redis.set(key, JSON.stringify({ ...entry, freshUntil: Date.now() - 1 }), "EX", 300);
    listBanks.mockRejectedValueOnce(new CoreUnavailableError("connect_failed"));
    expect((await get("/portal/aeps/v1/banks")).json()).toEqual(first.json());
    expect(listBanks).toHaveBeenCalledTimes(2);
  });

  it("returns 409 before agent authentication and finalizes the local rejection", async () => {
    expect((await get("/portal/aeps/v1/authentication")).json()).toEqual({
      authenticated: false,
      validUntil: null,
    });
    const key = randomUUID();
    const data = details("withdrawal");
    for (const response of [await pay(data, 900, key), await pay(data, 900, key)]) {
      expect(response.statusCode).toBe(409);
      expect(response.json().code).toBe("AGENT_AUTH_REQUIRED");
    }
    const [row] = await owner.db
      .select({
        id: transactions.id,
        state: transactions.state,
        nextCheckAt: transactions.nextCheckAt,
      })
      .from(transactions)
      .innerJoin(idempotencyKeys, eq(idempotencyKeys.resourceId, transactions.id))
      .where(and(eq(idempotencyKeys.agentId, agentId), eq(idempotencyKeys.key, key)));
    expect(row).toMatchObject({ state: "failed", nextCheckAt: null });
    expect(await core.findTransaction(row!.id, context)).toBeNull();
  });

  it("rejects poor agent capture and authenticates until the next IST midnight", async () => {
    const failed = await authenticate(capture(39));
    expect(failed.statusCode).toBe(422);
    expect(failed.json().code).toBe("AGENT_AUTH_FAILED");
    expect((await get("/portal/aeps/v1/authentication")).json()).toEqual({
      authenticated: false,
      validUntil: null,
    });
    const accepted = await authenticate(capture());
    expect(accepted.statusCode).toBe(200);
    const { validUntil } = accepted.json();
    const until = Date.parse(validUntil);
    expect(until).toBeGreaterThan(Date.now());
    expect(until - Date.now()).toBeLessThanOrEqual(86_400_000);
    expect(new Date(until + 330 * 60_000).toISOString().slice(11, 19)).toBe("00:00:00");
    expect((await get("/portal/aeps/v1/authentication")).json()).toEqual({
      authenticated: true,
      validUntil,
    });
  });

  it("validates consent, Verhoeff and the amount for each kind", async () => {
    for (const [data, amount] of [
      [{ ...details("balance"), consent: false }, 0],
      [
        {
          ...details("balance"),
          aadhaar: aadhaar.slice(0, -1) + ((Number(aadhaar.at(-1)) + 1) % 10),
        },
        0,
      ],
      [details("balance"), 100],
      [details("mini_statement"), 100],
      [details("withdrawal"), 0],
      [details("aadhaar_pay"), 0],
    ] as const) {
      const result = await pay(data, amount);
      expect(result.statusCode).toBe(422);
      expect(result.json().code).toBe("VALIDATION_ERROR");
    }
  });

  it("credits withdrawals and Aadhaar Pay, and projects the owning agent's sealed receipt", async () => {
    const before = await wallet();
    const withdrawal = await pay(details("withdrawal"), 15_000);
    expect(withdrawal.statusCode).toBe(201);
    const txn = withdrawal.json();
    expect(txn).toMatchObject({ service: "aeps", amount: 15_000, state: "success" });
    const paid = await pay(details("aadhaar_pay"), 10_000);
    expect(paid.statusCode).toBe(201);
    expect(paid.json().state).toBe("success");
    expect(await wallet()).toMatchObject({ balance: before.balance + 25_000, held: before.held });
    const receipt = (await get(`/portal/transactions/v1/transactions/${txn.id}`)).json()
      .aepsReceipt;
    expect(receipt).toEqual({
      kind: "withdrawal",
      bankName: "Acorn Bank",
      customerMobile,
      rrn: txn.partnerRef,
      aadhaarMasked: `XXXXXXXX${aadhaar.slice(-4)}`,
      amount: 15_000,
      balance: expect.any(Number),
      completedAt: txn.completedAt,
    });
    const [saved] = await owner.db
      .select()
      .from(aepsReceipts)
      .where(eq(aepsReceipts.transactionId, txn.id));
    expect(saved).toMatchObject({ iin: "900001", bankName: "Acorn Bank" });
    expect(saved?.customerMobileEnc).not.toContain(customerMobile);
    expect(
      (await get(`/portal/transactions/v1/transactions/${txn.id}`, otherCookie)).statusCode,
    ).toBe(404);
    const snapshot = JSON.stringify(
      await simulatorOwner`select * from transactions where client_ref=${txn.id}`,
    );
    expect(snapshot).not.toContain(aadhaar);
    expect(snapshot).not.toContain(pidMarker);
  });

  it("projects zero-amount balance and mini statement results without wallet or ledger movement", async () => {
    const before = await wallet();
    const entriesBefore = await simulatorOwner`select count(*)::int as count from ledger_entries`;
    const balance = await pay(
      { ...details("balance", "900004"), pidData: capture().pidData.padEnd(20_000, "X") },
      0,
    );
    const mini = await pay(details("mini_statement", "900005"), 0);
    for (const response of [balance, mini]) {
      expect(response.statusCode).toBe(201);
      expect(response.json()).toMatchObject({ state: "success", amount: 0 });
    }
    const detail = async (id: string) =>
      (await get(`/portal/transactions/v1/transactions/${id}`)).json().aepsReceipt;
    expect(await detail(balance.json().id)).toMatchObject({
      kind: "balance",
      amount: 0,
      balance: expect.any(Number),
    });
    expect(await detail(mini.json().id)).toMatchObject({
      kind: "mini_statement",
      amount: 0,
      miniStatement: expect.arrayContaining([
        expect.objectContaining({
          date: expect.any(String),
          narration: expect.any(String),
          direction: "debit",
          amount: expect.any(Number),
        }),
      ]),
    });
    expect(await wallet()).toMatchObject({ balance: before.balance, held: before.held });
    expect(await simulatorOwner`select count(*)::int as count from ledger_entries`).toEqual(
      entriesBefore,
    );
  });

  it("ranks the last five distinct banks per agent ahead of the remaining catalogue", async () => {
    for (const iin of ["900006", "900007", "900002"]) {
      expect((await pay(details("balance", iin), 0)).statusCode).toBe(201);
      // Transaction timestamps have millisecond precision.
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    const expected = ["900002", "900007", "900006", "900005", "900004"];
    const banks = (await get("/portal/aeps/v1/banks")).json();
    expect(banks.recent.map(({ iin }: { iin: string }) => iin)).toEqual(expected);
    expect(banks.items.slice(0, 5)).toEqual(banks.recent);
    await owner.db
      .insert(entitlements)
      .values({ agentId: otherId, serviceCode: "aeps", enabled: true });
    expect((await get("/portal/aeps/v1/banks", otherCookie)).json().recent).toEqual([]);
    expect((await get("/portal/aeps/v1/authentication", otherCookie)).json()).toEqual({
      authenticated: false,
      validUntil: null,
    });
  });

  it("settles and reverses AePS credits without placing holds", async () => {
    const before = await wallet();
    const start = async (value: Scenario) => {
      await scenario(value);
      return (
        await core.createTransaction(
          {
            service: "aeps",
            agentId,
            amount: 10_000,
            clientRef: randomUUID(),
            deadline: new Date(Date.now() + 60_000).toISOString(),
            details: details("withdrawal"),
          },
          context,
        )
      ).transaction;
    };
    const success = await start("pending_success");
    const failure = await start("pending_failure");
    const reversal = await start("reversal");
    expect(success).toMatchObject({ state: "pending", result: null });
    expect(failure).toMatchObject({ state: "pending", result: null });
    expect(reversal).toMatchObject({ state: "success" });
    expect(await wallet()).toMatchObject({ balance: before.balance + 10_000, held: before.held });

    const finalState = (clientRef: string) =>
      expect.poll(() => core.findTransaction(clientRef, context), { timeout: 10_000 });
    await finalState(success.clientRef).toMatchObject({
      state: "success",
      result: { aadhaarMasked: `XXXXXXXX${aadhaar.slice(-4)}` },
    });
    await finalState(failure.clientRef).toMatchObject({ state: "failed", result: null });
    await finalState(reversal.clientRef).toMatchObject({ state: "reversed" });
    expect(await wallet()).toMatchObject({ balance: before.balance + 10_000, held: before.held });
  });

  it("validates bank limits and posts Cash Deposit as an agent wallet debit", async () => {
    expect((await get("/portal/aeps/v1/limits")).json()).toMatchObject({
      minAmount: 10_000,
      maxAmount: 1_000_000,
      step: 5_000,
      bankSteps: { "900002": 10_000 },
    });
    const invalid = await pay(details("cash_deposit", "900002"), 15_000);
    expect(invalid.statusCode, invalid.body).toBe(422);
    expect(invalid.json()).toMatchObject({
      code: "AMOUNT_OUT_OF_RANGE",
      fieldErrors: { amount: expect.any(String) },
    });
    const before = await wallet();
    const deposit = await pay(details("cash_deposit"), 10_000);
    expect(deposit.statusCode, deposit.body).toBe(201);
    expect(deposit.json().state).toBe("success");
    expect(await wallet()).toMatchObject({ balance: before.balance - 10_000, held: before.held });
    expect(
      (await get(`/portal/transactions/v1/transactions/${deposit.json().id}`)).json().aepsReceipt
        .kind,
    ).toBe("cash_deposit");
  });

  it("binds OTP and per-transaction agent capture to an intent, with agent eKYC on first use", async () => {
    const intentResponse = await post("/portal/aeps/v1/intents", {
      kind: "aadhaar_pay",
      iin: "900004",
      amount: 15_000,
      customerMobile,
    });
    expect(intentResponse.statusCode, intentResponse.body).toBe(200);
    const intent = intentResponse.json();
    expect(intent).toMatchObject({
      customerOtpRequired: true,
      perTxn2faRequired: true,
      ekycRequired: true,
    });
    const proof = (body: object) => post(`/portal/aeps/v1/intents/${intent.intentId}/proofs`, body);
    const mantra = { ...capture(), deviceInfo: { ...capture().deviceInfo, profile: "mantra-l1" } };
    const startek = {
      ...capture(),
      deviceInfo: { ...capture().deviceInfo, profile: "startek-l1" },
    };
    const payment = { ...details("aadhaar_pay", "900004"), ...mantra, intentId: intent.intentId };
    expect((await pay(payment, 15_000)).json().code).toBe("AEPS_EKYC_REQUIRED");
    expect((await proof({ action: "ekyc", ...startek })).statusCode).toBe(200);
    expect((await pay(payment, 15_000)).json().code).toBe("AEPS_OTP_REQUIRED");
    expect((await proof({ action: "verify_otp", otp: "123456" })).json().code).toBe("OTP_INVALID");
    expect((await proof({ action: "send_otp" })).statusCode).toBe(200);
    expect((await proof({ action: "verify_otp", otp: "654321" })).json().code).toBe("OTP_INVALID");
    expect((await proof({ action: "verify_otp", otp: "123456" })).statusCode).toBe(200);
    expect((await pay(payment, 20_000)).json().code).toBe("AEPS_INTENT_REQUIRED");
    expect((await pay(payment, 15_000)).json().code).toBe("AEPS_AGENT_CAPTURE_REQUIRED");
    const key = randomUUID();
    const response = await pay({ ...payment, agentCapture: startek }, 15_000, key);
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json().state).toBe("success");
    expect((await pay(payment, 15_000, key)).statusCode).toBe(200);
    expect((await pay({ ...payment, agentCapture: startek }, 15_000)).json().code).toBe(
      "AEPS_INTENT_REQUIRED",
    );
    const next = await post("/portal/aeps/v1/intents", {
      kind: "withdrawal",
      iin: "900004",
      amount: 15_000,
      customerMobile,
    });
    expect(next.json()).toMatchObject({
      customerOtpRequired: true,
      perTxn2faRequired: true,
      ekycRequired: false,
    });
  });

  it("returns the UPI cash-withdrawal handoff on a provider decline", async () => {
    await scenario("failure");
    const failed = await pay(details("withdrawal"), 10_000);
    expect(failed.statusCode, failed.body).toBe(201);
    expect(failed.json()).toMatchObject({
      state: "failed",
      handoff: { service: "upi_cash_withdrawal", amount: 10_000 },
    });
    expect(
      (await get(`/portal/transactions/v1/transactions/${failed.json().id}`)).json().handoff,
    ).toEqual(failed.json().handoff);
  });

  it("rejects expired authentication and enforces the authentication upload and attempt limits", async () => {
    await simulatorOwner`update aeps_agent_auth set valid_until=now() - interval '1 second' where agent_id=${agentId}`;
    expect((await get("/portal/aeps/v1/authentication")).json()).toEqual({
      authenticated: false,
      validUntil: null,
    });
    expect((await pay(details("balance"), 0)).json().code).toBe("AGENT_AUTH_REQUIRED");
    expect((await authenticate({ ...capture(), pidData: "x".repeat(65_536) })).statusCode).toBe(
      413,
    );
    for (let attempt = 0; attempt < 3; attempt++)
      expect((await authenticate(capture(39))).statusCode).toBe(422);
    const throttled = await authenticate(capture());
    expect(throttled.statusCode).toBe(429);
    expect(Number(throttled.headers["retry-after"])).toBeGreaterThan(0);
    expect((await authenticate(capture(), otherCookie)).statusCode).toBe(200);
  });

  it("keeps Aadhaar and PID out of BFF logs and audit records", async () => {
    const audit = await owner.db.execute(sql`select meta from audit_log`);
    expect(logs.length).toBeGreaterThan(0);
    for (const output of [logs.join("\n"), JSON.stringify(audit)]) {
      for (const secret of [aadhaar, pidMarker, "qScore"]) expect(output).not.toContain(secret);
    }
  });
});
