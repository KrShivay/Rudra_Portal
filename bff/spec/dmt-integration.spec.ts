import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hash } from "@node-rs/argon2";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { sql } from "drizzle-orm";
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
import { aadhaarValid } from "../src/core/contract/bc.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";
import { withDmtVerificationResults } from "../src/modules/dmt/receipts.js";
import { createTransactionService } from "../src/modules/transactions/service.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { agentCredentials, agents, entitlements } from "../src/platform/db-schema.js";
import { createRedis } from "../src/platform/redis.js";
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
  console.warn("SKIP DMT integration: container runtime unavailable.");
}

// A fictional Aadhaar number with a valid check digit.
const aadhaar = [..."0123456789"]
  .map((digit) => `23456789012${digit}`)
  .find((candidate) => aadhaarValid(candidate))!;
const pidMarker = "PID-PAYLOAD-MARKER";
const wrongOtp = "654321";

describe.skipIf(!available)("DMT with Redis, PostgreSQL and the Core simulator", () => {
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
  const coreIfsc = vi.fn();
  const agentId = randomUUID();
  const otherId = randomUUID();
  const config = testConfig();
  const tpin = "135790";
  const senderFields = {
    address: "1 Fictional Road",
    dateOfBirth: "1990-01-01",
    pincode: "110001",
  };
  const senderA = "9000011111";
  const senderB = "9000022222";
  const account = "123456789012";
  let cookie: string;
  let otherCookie: string;
  let beneficiaryId: string;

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
      await setup`CREATE DATABASE dmt_simulator`;
      await setup`CREATE ROLE app LOGIN PASSWORD 'fixture-dmt-app'`;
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
    bffUrl.password = "fixture-dmt-app";
    database = createDatabase({ ...config, DATABASE_URL: bffUrl.href });
    const simulatorUrl = new URL(config.DATABASE_URL);
    simulatorUrl.pathname = "/dmt_simulator";
    await migrateSimulator(simulatorUrl.href);
    const simConfig = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: simulatorUrl.href,
      SIM_DMT_CONFIG: {
        splitEnabled: true,
        chunkAmount: 500_000,
        requiredSenderFields: ["address", "dateOfBirth", "pincode"],
      },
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
    coreIfsc.mockImplementation(core.lookupDmtIfsc);
    core = { ...core, createTransaction: coreCreate, lookupDmtIfsc: coreIfsc };
    await owner.db.insert(agents).values([
      { id: agentId, mobile: "9999000020", name: "DMT agent", status: "active" },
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
    await owner.db.insert(entitlements).values({ agentId, serviceCode: "bc", enabled: true });
    redis = createRedis(config);
    await redis.connect();
    const sessions = createSessionStore(redis, config);
    cookie = `__Host-sid=${(await sessions.create(agentId, "active")).id}`;
    otherCookie = `__Host-sid=${(await sessions.create(otherId, "active")).id}`;
    app = await buildApp(config, { database, redis, core });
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

  const headers = (session: string) => ({
    cookie: session,
    origin: config.PORTAL_ORIGIN,
    "x-requested-with": "portal",
  });
  const get = (url: string, session = cookie) =>
    app.inject({ url: `/portal/dmt/v1${url}`, headers: { cookie: session } });
  const send = (
    method: "POST" | "DELETE",
    url: string,
    payload?: object | string,
    session = cookie,
  ) =>
    app.inject({
      method,
      url: `/portal/dmt/v1${url}`,
      headers:
        typeof payload === "string"
          ? { ...headers(session), "content-type": "application/json" }
          : headers(session),
      ...(payload === undefined ? {} : { payload }),
    });
  const post = (url: string, payload: object, session = cookie) =>
    send("POST", url, payload, session);
  function pay(
    details: object,
    amount: number,
    overrides: { key?: string; session?: string } = {},
  ) {
    return app.inject({
      method: "POST",
      url: "/portal/transactions/v1/transactions",
      headers: {
        ...headers(overrides.session ?? cookie),
        "idempotency-key": overrides.key ?? randomUUID(),
      },
      payload: { service: "bc", details, amount, tpin },
    });
  }
  async function activeSender(mobile: string, name: string) {
    const { otpRef } = (await post("/senders", { mobile, name, ...senderFields })).json();
    expect((await post("/senders/verify", { mobile, otpRef, otp: "123456" })).statusCode).toBe(200);
  }
  const quote = (body: object, session = cookie) => post("/quote", body, session);

  it("requires a session and the bc entitlement on every route", async () => {
    expect((await post("/senders/lookup", { mobile: senderA }, "")).statusCode).toBe(401);
    for (const response of [
      await post("/senders/lookup", { mobile: senderA }, otherCookie),
      await post("/senders/beneficiaries/lookup", { mobile: senderA }, otherCookie),
      await get("/ifsc/FICT0000001", otherCookie),
      await post("/senders", { mobile: senderA, name: "Asha" }, otherCookie),
      await post("/quote", { kind: "verify", senderMobile: senderA }, otherCookie),
      await send("DELETE", `/beneficiaries/${randomUUID()}`, undefined, otherCookie),
    ]) {
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe("SERVICE_NOT_ENABLED");
    }
  });

  it("looks up, registers and verifies a sender with the customer OTP", async () => {
    const unknown = await post("/senders/lookup", { mobile: senderA });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().code).toBe("SENDER_NOT_FOUND");
    expect((await post("/senders", { mobile: "1234567890", name: "Asha" })).statusCode).toBe(422);
    expect((await get("/config")).json()).toEqual({
      splitEnabled: true,
      chunkAmount: 500_000,
      requiredSenderFields: ["address", "dateOfBirth", "pincode"],
    });
    const missing = await post("/senders", { mobile: senderA, name: "Asha Rao" });
    expect(missing.statusCode).toBe(422);
    expect(Object.keys(missing.json().fieldErrors).sort()).toEqual([
      "address",
      "dateOfBirth",
      "pincode",
    ]);
    await redis.set(`rl:dmt:otp-send:${agentId}`, "1", "EX", 600);
    expect((await get("/banks")).json().items).toContainEqual({
      ifscPrefix: "FICT",
      name: "Fictional Bank",
    });
    const registered = await post("/senders", {
      mobile: senderA,
      name: "Asha Rao",
      ...senderFields,
    });
    expect(registered.statusCode).toBe(201);
    const { otpRef } = registered.json();
    const pending = await post("/senders/lookup", { mobile: senderA });
    expect(pending.json()).toMatchObject({ status: "otp_pending", kyc: "none" });
    const wrong = await post("/senders/verify", { mobile: senderA, otpRef, otp: wrongOtp });
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json().code).toBe("OTP_INVALID");
    const verified = await post("/senders/verify", { mobile: senderA, otpRef, otp: "123456" });
    expect(verified.statusCode).toBe(200);
    expect(verified.json()).toMatchObject({ mobile: senderA, name: "Asha Rao", status: "active" });
    expect(
      (await post("/senders", { mobile: senderA, name: "Asha Rao", ...senderFields })).json().code,
    ).toBe("SENDER_EXISTS");
  });

  it("runs Aadhaar e-KYC by OTP and by biometric, with consent, never echoing the number", async () => {
    const noConsent = await post("/senders/kyc/otp", { mobile: senderA, aadhaar, consent: false });
    expect(noConsent.statusCode).toBe(422);
    expect(noConsent.json().code).toBe("VALIDATION_ERROR");
    expect((await post("/senders/kyc/otp", { mobile: senderA, aadhaar })).statusCode).toBe(422);
    expect(
      (await post("/senders/kyc/otp", { mobile: senderA, aadhaar: "123456789012", consent: true }))
        .statusCode,
    ).toBe(422);

    const started = await post("/senders/kyc/otp", { mobile: senderA, aadhaar, consent: true });
    expect(started.statusCode).toBe(200);
    const { kycRef } = started.json();
    const wrong = await post("/senders/kyc/otp/verify", { mobile: senderA, kycRef, otp: wrongOtp });
    expect(wrong.json().code).toBe("OTP_INVALID");
    const done = await post("/senders/kyc/otp/verify", { mobile: senderA, kycRef, otp: "123456" });
    expect(done.statusCode).toBe(200);
    expect(done.json()).toMatchObject({
      kyc: "verified",
      aadhaarMasked: `XXXXXXXX${aadhaar.slice(-4)}`,
    });
    expect(done.body).not.toContain(aadhaar);

    await redis.del(`rl:dmt:kyc:${agentId}`);
    await activeSender(senderB, "Binu Nair");
    const deviceInfo = { dpId: "DP.FICT", rdsId: "RDS.FICT", mi: "MODEL-1", dc: "DEVICE-1" };
    const pid = (score: number) => `<PidData>${pidMarker}<Resp qScore="${score}"/></PidData>`;
    const rejected = await post("/senders/kyc/biometric", {
      mobile: senderB,
      aadhaar,
      consent: true,
      pidData: pid(10),
      deviceInfo,
    });
    expect(rejected.statusCode).toBe(422);
    expect(rejected.json().code).toBe("KYC_FAILED");
    expect(
      (
        await post("/senders/kyc/biometric", {
          mobile: senderB,
          aadhaar,
          consent: false,
          pidData: pid(90),
          deviceInfo,
        })
      ).statusCode,
    ).toBe(422);
    const accepted = await post("/senders/kyc/biometric", {
      mobile: senderB,
      aadhaar,
      consent: true,
      pidData: pid(90),
      deviceInfo,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toMatchObject({ kyc: "verified" });
    expect(accepted.body).not.toContain(aadhaar);
    // Only the biometric route takes a large body (PID XML); the others stay small.
    const large = await send(
      "POST",
      "/senders/kyc/biometric",
      JSON.stringify({
        mobile: senderB,
        aadhaar,
        consent: true,
        pidData: "x".repeat(70_000),
        deviceInfo,
      }),
    ).then((response) => response.statusCode);
    expect(large).toBe(413);
    const bigOther = await send(
      "POST",
      "/senders/kyc/otp",
      JSON.stringify({ mobile: senderB, aadhaar, consent: true, padding: "x".repeat(8000) }),
    );
    expect(bigOther.statusCode).toBe(413);
    expect(
      (
        await post("/senders/kyc/biometric", {
          mobile: senderB,
          aadhaar,
          consent: true,
          pidData: "x".repeat(20_000),
          deviceInfo,
        })
      ).statusCode,
    ).toBe(422);
  });

  it("adds, lists and deletes beneficiaries and keeps the full account sealed", async () => {
    const added = await post("/senders/beneficiaries", {
      mobile: senderA,
      name: "Ravi Kumar",
      accountNumber: account,
      ifsc: "FICT0000001",
    });
    expect(added.statusCode).toBe(201);
    expect(added.json()).toMatchObject({
      name: "Ravi Kumar",
      bankName: "Fictional Bank",
      accountMasked: "XXXXXXXX9012",
      verified: false,
    });
    expect(added.body).not.toContain(account);
    beneficiaryId = added.json().id;
    const duplicate = await post("/senders/beneficiaries", {
      mobile: senderA,
      name: "Ravi Kumar",
      accountNumber: account,
      ifsc: "FICT0000001",
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().code).toBe("BENEFICIARY_EXISTS");
    expect(
      (
        await post("/senders/beneficiaries", {
          mobile: senderA,
          name: "Ravi Kumar",
          accountNumber: account,
          ifsc: "ABCD0123456",
        })
      ).statusCode,
    ).toBe(422);
    expect((await post("/senders/beneficiaries/lookup", { mobile: senderA })).json().items).toEqual(
      [{ ...added.json(), accountNumber: account }],
    );

    const stored = await owner.db.execute(sql`select * from dmt_beneficiary_accounts`);
    expect(stored).toHaveLength(1);
    expect(JSON.stringify([...stored])).not.toContain(account);

    const second = await post("/senders/beneficiaries", {
      mobile: senderA,
      name: "Sunita Devi",
      accountNumber: "998877665544",
      ifsc: "SAMP0000001",
    });
    expect((await send("DELETE", `/beneficiaries/${second.json().id}`)).statusCode).toBe(204);
    const gone = await send("DELETE", `/beneficiaries/${second.json().id}`);
    expect(gone.statusCode).toBe(404);
    expect(gone.json().code).toBe("BENEFICIARY_NOT_FOUND");
    expect(
      (await post("/senders/beneficiaries/lookup", { mobile: senderA })).json().items,
    ).toHaveLength(1);
    // The row stays, marked removed.
    expect(
      await owner.db.execute(sql`select count(*)::int as total, count(removed_at)::int as removed
        from dmt_beneficiary_accounts`),
    ).toEqual([{ total: 2, removed: 1 }]);
  });

  it("caches IFSC lookups for 24 hours", async () => {
    await redis.del("cache:dmt:ifsc:SAMP0000001");
    coreIfsc.mockClear();
    const first = await get("/ifsc/SAMP0000001");
    expect(first.json()).toMatchObject({ ifsc: "SAMP0000001", bank: "Sample Co-operative Bank" });
    expect(await get("/ifsc/SAMP0000001")).toMatchObject({ statusCode: 200, body: first.body });
    expect(coreIfsc).toHaveBeenCalledOnce();
    expect(await redis.ttl("cache:dmt:ifsc:SAMP0000001")).toBeGreaterThan(24 * 3600);
    const unknown = await get("/ifsc/ABCD0123456");
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json().code).toBe("NOT_FOUND");
    expect((await get("/ifsc/not-an-ifsc")).statusCode).toBe(422);
  });

  it("verifies a beneficiary with a penny drop and shows a receipt with the full account", async () => {
    const verifyQuote = await quote({ kind: "verify", senderMobile: senderA });
    expect(verifyQuote.statusCode).toBe(200);
    expect(verifyQuote.json()).toMatchObject({ amount: 0, fee: 300, total: 300 });
    const response = await pay({ kind: "verify", senderMobile: senderA, beneficiaryId }, 300);
    expect(response.statusCode).toBe(201);
    expect(response.json().state).toBe("success");
    expect(
      (await post("/senders/beneficiaries/lookup", { mobile: senderA })).json().items[0],
    ).toMatchObject({
      verified: true,
      verifiedName: "RAVI KUMAR",
    });
    const view = (
      await app.inject({
        url: `/portal/transactions/v1/transactions/${response.json().id}`,
        headers: { cookie },
      })
    ).json();
    expect(view.dmtReceipt).toEqual({
      kind: "verify",
      senderMobile: senderA,
      beneficiaryName: "Ravi Kumar",
      bankName: "Fictional Bank",
      accountNumber: account,
      ifsc: "FICT0000001",
      amount: 0,
      fee: 300,
      bankRef: view.partnerRef,
      completedAt: expect.any(String),
    });
  });

  it("debits the quote total for a transfer and projects the receipt to its owner only", async () => {
    const before = await core.getWallet(agentId, { requestId: "before" });
    const transfer = await quote({
      kind: "transfer",
      senderMobile: senderA,
      amount: 100_000,
      mode: "imps",
    });
    expect(transfer.json()).toMatchObject({ amount: 100_000, fee: 2000, total: 102_000 });
    const { quoteRef } = transfer.json();
    const details = {
      kind: "transfer",
      senderMobile: senderA,
      beneficiaryId,
      mode: "imps",
      quoteRef,
    };
    const response = await pay(details, 102_000);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ state: "success", amount: 102_000 });
    const after = await core.getWallet(agentId, { requestId: "after" });
    expect(before.balance - after.balance).toBe(102_000);

    const { id, partnerRef } = response.json();
    const receipt = (
      await app.inject({ url: `/portal/transactions/v1/transactions/${id}`, headers: { cookie } })
    ).json().dmtReceipt;
    expect(receipt).toEqual({
      kind: "transfer",
      senderMobile: senderA,
      beneficiaryName: "Ravi Kumar",
      bankName: "Fictional Bank",
      accountNumber: account,
      ifsc: "FICT0000001",
      mode: "imps",
      amount: 100_000,
      fee: 2000,
      bankRef: partnerRef,
      utr: expect.stringMatching(/^UTR/),
      completedAt: expect.any(String),
    });
    const others = await app.inject({
      url: `/portal/transactions/v1/transactions/${id}`,
      headers: { cookie: otherCookie },
    });
    expect(others.statusCode).toBe(404);
    expect(others.body).not.toContain(account);

    // Full values are encrypted at rest, never plaintext.
    const rows = await owner.db.execute(sql`select * from dmt_receipts`);
    expect(rows.length).toBeGreaterThan(0);
    const dump = JSON.stringify([...rows]);
    expect(dump).not.toContain(account);
    expect(dump).not.toContain(senderA);
    for (const row of rows) {
      expect(String(row.sender_mobile_enc)).toMatch(/^[12]\.[A-Za-z0-9+/=]+$/);
      expect(String(row.account_number_enc)).toMatch(/^[12]\.[A-Za-z0-9+/=]+$/);
    }
    // The same quote cannot be spent twice: Core rejects it and the BFF records the failure.
    const reused = await pay(details, 102_000);
    expect(reused.json()).toMatchObject({ state: "failed", reason: { code: "CORE_REJECTED" } });
  });

  it.each([
    ["123456789070", ["success", "success", "success"]],
    ["123456789073", ["success", "pending", "failed"]],
  ])("quotes and atomically submits three stable chunks for %s", async (accountNumber, states) => {
    const mobile = accountNumber.endsWith("73") ? "9000026673" : "9000026670";
    const context = { requestId: "money1-split" };
    const { otpRef } = await core.registerDmtSender(
      { mobile, name: "Split Fixture", agentId, ...senderFields },
      context,
    );
    await core.verifyDmtSender(mobile, { otpRef, otp: "123456" }, context);
    const added = await post("/senders/beneficiaries", {
      mobile,
      name: "Fictional Beneficiary",
      accountNumber,
      ifsc: "FICT0000001",
    });
    expect(added.statusCode, added.body).toBe(201);
    const quoteResponse = await quote({
      senderMobile: mobile,
      amount: 1_200_000,
      mode: "imps",
      kind: "transfer",
    });
    expect(quoteResponse.statusCode, quoteResponse.body).toBe(200);
    const { quoteRef, total, split } = quoteResponse.json();
    expect(split).toEqual({
      chunkCount: 3,
      chunks: [
        { amount: 500_000, fee: 5_000 },
        { amount: 500_000, fee: 5_000 },
        { amount: 200_000, fee: 3_000 },
      ],
    });
    expect(total).toBe(1_213_000);
    const key = randomUUID();
    const input = {
      kind: "transfer",
      mode: "imps",
      senderMobile: mobile,
      beneficiaryId: added.json().id,
      quoteRef,
    };
    const before = await core.getWallet(agentId, { requestId: key });
    const result = await pay(input, total, { key });
    expect(result.statusCode, result.body).toBe(201);
    const { id, dmtChunks } = result.json();
    expect(dmtChunks.map((chunk: { state: string }) => chunk.state)).toEqual(states);
    const replay = await pay(input, total, { key });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().dmtChunks).toEqual(dmtChunks);
    const partial = states.includes("pending");
    expect(await core.getWallet(agentId, { requestId: key })).toMatchObject({
      balance: before.balance - (partial ? 505_000 : total),
      held: before.held + (partial ? 505_000 : 0),
    });
    if (partial) await simStore.resolveDue(new Date(Date.now() + 4000));
    for (const [index, chunk] of dmtChunks.entries()) {
      const detail = await get(`/transfers/${id}/chunks/${chunk.id}`);
      expect(detail.statusCode, detail.body).toBe(200);
      expect(detail.json()).toMatchObject({
        id: chunk.id,
        reference: chunk.reference,
        state: index === 2 && partial ? "failed" : "success",
      });
      if (index !== 2 || !partial) expect(detail.json().receipt.accountNumber).toBe(accountNumber);
      else expect(detail.json()).not.toHaveProperty("receipt");
    }
    expect(await core.getWallet(agentId, { requestId: key })).toMatchObject({
      balance: before.balance - (partial ? 1_010_000 : total),
      held: before.held,
    });
  });

  it("rejects unknown, foreign, expired and mismatched quotes before Core", async () => {
    coreCreate.mockClear();
    const fresh = await quote({
      kind: "transfer",
      senderMobile: senderA,
      amount: 50_000,
      mode: "neft",
    });
    const { quoteRef, total } = fresh.json();
    const details = {
      kind: "transfer",
      senderMobile: senderA,
      beneficiaryId,
      mode: "neft",
      quoteRef,
    };
    const mismatch = await pay(details, total + 1);
    expect(mismatch.statusCode).toBe(422);
    expect(mismatch.json().code).toBe("QUOTE_INVALID");
    expect((await pay({ ...details, mode: "imps" }, total)).json().code).toBe("QUOTE_INVALID");
    expect((await pay({ ...details, senderMobile: senderB }, total)).json().code).toBe(
      "QUOTE_INVALID",
    );
    expect((await pay({ ...details, quoteRef: randomUUID() }, total)).json().code).toBe(
      "QUOTE_INVALID",
    );
    expect((await pay(details, total, { session: otherCookie })).statusCode).toBe(403);
    const expired = JSON.parse((await redis.get(`dmt:quote:${agentId}:${quoteRef}`))!);
    expired.quote.expiresAt = new Date(Date.now() - 1000).toISOString();
    await redis.set(`dmt:quote:${agentId}:${quoteRef}`, JSON.stringify(expired));
    expect((await pay(details, total)).json().code).toBe("QUOTE_INVALID");
    expect(coreCreate).not.toHaveBeenCalled();
    expect(await redis.get(`dmt:quote:${agentId}:${quoteRef}`)).not.toContain(senderA);
  });

  it("records a business failure when the sender's monthly limit is exceeded", async () => {
    // Without e-KYC the monthly limit is Rs 25,000.
    const senderC = "9000044444";
    await activeSender(senderC, "Chitra Menon");
    const added = await post("/senders/beneficiaries", {
      mobile: senderC,
      name: "Dev Menon",
      accountNumber: "555566667777",
      ifsc: "DEMO0000001",
    });
    const big = await quote({
      kind: "transfer",
      senderMobile: senderC,
      amount: 2_600_000,
      mode: "neft",
    });
    const { quoteRef, total } = big.json();
    const response = await pay(
      {
        kind: "transfer",
        senderMobile: senderC,
        beneficiaryId: added.json().id,
        mode: "neft",
        quoteRef,
      },
      total,
    );
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ state: "failed", reason: { code: "LIMIT_EXCEEDED" } });
    const view = await app.inject({
      url: `/portal/transactions/v1/transactions/${response.json().id}`,
      headers: { cookie },
    });
    expect(view.json().dmtReceipt).toBeUndefined();
  });

  const verificationAccount = {
    accountNumber: "123456789042",
    ifsc: "FICT0000001",
    name: "Entered name",
  };
  const verifyAccount = (account: typeof verificationAccount) =>
    pay({ kind: "verify", senderMobile: senderB, account }, 300);
  const transaction = (id: string) =>
    app.inject({ url: `/portal/transactions/v1/transactions/${id}`, headers: { cookie } });
  async function verifiedAccount(account: typeof verificationAccount) {
    const verified = await verifyAccount(account);
    expect(verified.statusCode).toBe(201);
    const { id, state, partnerRef } = verified.json();
    expect(state).toBe("success");
    const { dmtReceipt } = (await transaction(id)).json();
    expect(dmtReceipt).toMatchObject({
      kind: "verify",
      accountNumber: account.accountNumber,
      ifsc: account.ifsc,
      bankName: "Fictional Bank",
      fee: 300,
      bankRef: partnerRef,
      verificationRef: expect.any(String),
    });
    return { id, dmtReceipt };
  }

  it("verifies before add, projects the bank name to the receipt and report, and consumes the reference once", async () => {
    const before = await core.getWallet(agentId, { requestId: "verify-account" });
    const { id, dmtReceipt } = await verifiedAccount(verificationAccount);
    expect(dmtReceipt.beneficiaryName).toBe("ASHA FICTIONAL");
    expect((await post("/senders/beneficiaries/lookup", { mobile: senderB })).json().items).toEqual(
      [],
    );
    expect((await core.getWallet(agentId, { requestId: "verified" })).balance).toBe(
      before.balance - 300,
    );
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(dmtReceipt.completedAt));
    const report = await app.inject({
      url: "/portal/reports/v1/reports",
      query: { service: "bc", from: date, to: date },
      headers: { cookie },
    });
    expect(report.statusCode).toBe(200);
    expect(report.json().items).toContainEqual(
      expect.objectContaining({
        id,
        kind: "verify",
        state: "success",
        beneficiaryName: "ASHA FICTIONAL",
        accountNumber: verificationAccount.accountNumber,
        fee: 300,
      }),
    );
    expect(report.body).not.toContain(dmtReceipt.verificationRef);

    const body = { ...verificationAccount, verificationRef: dmtReceipt.verificationRef };
    for (const wrong of [
      await post("/senders/beneficiaries", {
        mobile: senderB,
        ...body,
        accountNumber: "123456789043",
      }),
      await post("/senders/beneficiaries", { mobile: senderB, ...body, ifsc: "FICT0000002" }),
      await post("/senders/beneficiaries", { mobile: senderA, ...body }),
    ]) {
      expect(wrong.statusCode).toBe(422);
      expect(wrong.json().code).toBe("VERIFICATION_INVALID");
    }
    const added = await post("/senders/beneficiaries", { mobile: senderB, ...body });
    expect(added.statusCode).toBe(201);
    expect(added.json()).toMatchObject({
      name: "ASHA FICTIONAL",
      verified: true,
      verifiedName: "ASHA FICTIONAL",
    });
    const reused = await post("/senders/beneficiaries", { mobile: senderB, ...body });
    expect(reused.statusCode).toBe(422);
    expect(reused.json().code).toBe("VERIFICATION_INVALID");
    const fresh = await verifiedAccount(verificationAccount);
    const duplicate = await post("/senders/beneficiaries", {
      mobile: senderB,
      ...body,
      verificationRef: fresh.dmtReceipt.verificationRef,
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().code).toBe("BENEFICIARY_EXISTS");
  });

  it("upgrades a plain add in place and rejects an expired reference", async () => {
    const account = { ...verificationAccount, accountNumber: "123456789044" };
    const added = await post("/senders/beneficiaries", { mobile: senderB, ...account });
    expect(added.statusCode).toBe(201);
    expect(added.json()).toMatchObject({ name: account.name, verified: false, verifiedName: null });
    const expired = await verifiedAccount(account);
    await simStore.sql`update transactions set completed_at=now() - interval '31 minutes'
      where id=${expired.dmtReceipt.verificationRef}`;
    const rejected = await post("/senders/beneficiaries", {
      mobile: senderB,
      ...account,
      verificationRef: expired.dmtReceipt.verificationRef,
    });
    expect(rejected.statusCode).toBe(422);
    expect(rejected.json().code).toBe("VERIFICATION_INVALID");
    const { dmtReceipt } = await verifiedAccount(account);
    const upgraded = await post("/senders/beneficiaries", {
      mobile: senderB,
      ...account,
      verificationRef: dmtReceipt.verificationRef,
    });
    expect(upgraded.statusCode).toBe(201);
    expect(upgraded.json()).toMatchObject({
      id: added.json().id,
      name: "RAVI FICTIONAL",
      verifiedName: "RAVI FICTIONAL",
      verified: true,
    });
    expect(
      (await post("/senders/beneficiaries/lookup", { mobile: senderB })).json().items,
    ).toContainEqual({
      ...upgraded.json(),
      accountNumber: account.accountNumber,
    });
    const sealed = await owner.db
      .execute(sql`select account_number_enc from dmt_beneficiary_accounts
      where beneficiary_id=${added.json().id}`);
    expect(sealed).toHaveLength(1);
    expect(JSON.stringify(sealed)).not.toContain(account.accountNumber);
  });

  it("adds nothing on failure or while pending and projects the eventual success", async () => {
    const before = (await post("/senders/beneficiaries/lookup", { mobile: senderB })).json().items;
    const failed = await verifyAccount({ ...verificationAccount, accountNumber: "123456789013" });
    expect(failed.json()).toMatchObject({ state: "failed", reason: { code: "PARTNER_DECLINED" } });
    expect((await transaction(failed.json().id)).json().dmtReceipt).toBeUndefined();
    const pendingAccount = { ...verificationAccount, accountNumber: "123456789011" };
    const pending = await verifyAccount(pendingAccount);
    expect(pending.json().state).toBe("pending");
    const { id } = pending.json();
    expect((await transaction(id)).json().dmtReceipt).toBeUndefined();
    expect((await post("/senders/beneficiaries/lookup", { mobile: senderB })).json().items).toEqual(
      before,
    );

    await simStore.resolveDue(new Date(Date.now() + 4000));
    const service = createTransactionService({
      config,
      database,
      redis,
      core: withDmtVerificationResults(core, database, createKeyring(config)),
      events: { changed: async () => {}, scheduleCheck: async () => {} },
      audit: async () => {},
    });
    await service.refresh(id, { requestId: "resolve-verify" });
    expect((await transaction(id)).json().dmtReceipt).toMatchObject({
      beneficiaryName: "RAVI FICTIONAL",
      accountNumber: pendingAccount.accountNumber,
      verificationRef: expect.any(String),
    });
    expect((await post("/senders/beneficiaries/lookup", { mobile: senderB })).json().items).toEqual(
      before,
    );
  });

  it("rate-limits OTP sends, OTP verifies, KYC and quotes per agent", async () => {
    await owner.db
      .insert(entitlements)
      .values({ agentId: otherId, serviceCode: "bc", enabled: true });
    const cases: [string, number, () => Promise<{ statusCode: number; headers: object }>][] = [
      [
        "otp-send",
        5,
        () => post("/senders", { mobile: "9000033333", name: "Chitra", ...senderFields }),
      ],
      [
        "otp-verify",
        10,
        () => post("/senders/verify", { mobile: senderA, otpRef: "missing", otp: wrongOtp }),
      ],
      ["kyc", 5, () => post("/senders/kyc/otp", { mobile: senderA, aadhaar, consent: true })],
      ["quote", 30, () => quote({ kind: "verify", senderMobile: senderA })],
    ];
    for (const [bucket, max, call] of cases) {
      await redis.set(`rl:dmt:${bucket}:${agentId}`, String(max), "EX", 60);
      const limited = await call();
      expect(limited.statusCode, bucket).toBe(429);
      expect(limited.headers).toHaveProperty("retry-after");
    }
    // Another agent has its own budget.
    expect((await quote({ kind: "verify", senderMobile: senderA }, otherCookie)).statusCode).toBe(
      200,
    );
  });

  it("never logs Aadhaar numbers, PID data or OTPs", () => {
    const output = logs.join("\n");
    expect(output.length).toBeGreaterThan(0);
    for (const secret of [aadhaar, pidMarker, wrongOtp, "qScore"])
      expect(output).not.toContain(secret);
  });
});
