import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import postgres from "postgres";
import type { z } from "zod";
import { verhoeffValid } from "../src/core/contract/bc.js";
import {
  aepsAuthenticatedSchema,
  aepsAuthenticationSchema,
  aepsBanksSchema,
  aepsDetailsSchema,
  aepsResultSchema,
  bbpsCategoriesSchema,
  bbpsBillersSchema,
  bbpsFetchSchema,
  bcResultSchema,
  changesPageSchema,
  coreProblemSchema,
  createTransactionSchema,
  dmtBeneficiariesSchema,
  dmtBeneficiarySchema,
  dmtIfscInfoSchema,
  dmtKycRefSchema,
  dmtOtpRefSchema,
  dmtQuoteSchema,
  dmtSenderSchema,
  rechargeCirclesSchema,
  rechargeLookupSchema,
  rechargeOperatorsSchema,
  rechargePlansSchema,
  settlementAccountSchema,
  settlementAccountsSchema,
  settlementQuoteSchema,
  settlementResultSchema,
  statementPageSchema,
  transactionListPageSchema,
  transactionSchema,
  transitions,
  walletSchema,
  type CreateTransaction,
  type SettlementAddAccount,
  type SettlementDetails,
  type SettlementQuote,
  type Transaction,
} from "../src/core/contract/schemas.js";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { createContractHttp } from "./core-contract-http.js";
import { compareCoreOpenApi } from "./compare-core-openapi.js";

const externalUrl = process.env.CORE_CONTRACT_BASE_URL;
const openApiUrl = process.env.CORE_CONTRACT_OPENAPI_URL;
const http = createContractHttp(externalUrl ? process.env : undefined);
afterAll(() => http.close());

describe.skipIf(!externalUrl || !openApiUrl)("Served Core OpenAPI", () => {
  it("matches the published operations and compatible request and response schemas", async () => {
    const url = URL.parse(openApiUrl!);
    if (!url || !["http:", "https:"].includes(url.protocol)) {
      throw new Error("CORE_CONTRACT_OPENAPI_URL must be a full HTTP(S) URL.");
    }
    const response = await http.fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      throw new Error(`Core OpenAPI request returned HTTP ${response.status}.`);
    }

    const published = JSON.parse(
      readFileSync(new URL("../../contracts/core-api/openapi.json", import.meta.url), "utf8"),
    );
    const { missing, extra, changed } = compareCoreOpenApi(published, await response.json());
    const report = [
      ...missing.map((operation) => `Missing operation: ${operation}`),
      ...extra.map((operation) => `Extra operation: ${operation}`),
      ...changed.map(
        ({ operation, part, compatible }) =>
          `Changed ${part}: ${operation} (${compatible ? "compatible" : "incompatible"})`,
      ),
    ].join("\n");
    if (missing.length || changed.some(({ compatible }) => !compatible)) throw new Error(report);
    if (report) console.info(report);
  });
});

let runtimeAvailable = true;
if (!externalUrl) {
  try {
    await getContainerRuntimeClient();
  } catch {
    runtimeAvailable = false;
    console.warn(
      "SKIP Core contract: container runtime is unavailable and no base URL was supplied.",
    );
  }
}

const aepsCapture = {
  pidData: "<Resp qScore='40'/>",
  deviceInfo: { dpId: "d", rdsId: "r", mi: "m", dc: "c" },
};
const aepsAadhaar = "234567890124";
const aepsDetails = {
  ...aepsCapture,
  aadhaar: aepsAadhaar,
  iin: "900001",
  customerMobile: "9876543210",
  consent: true,
} as const;

describe("AePS Core schemas", () => {
  const input = {
    clientRef: randomUUID(),
    agentId: randomUUID(),
    deadline: new Date().toISOString(),
    service: "aeps",
  };
  it.each([
    ["withdrawal", 100, 0],
    ["aadhaar_pay", 100, 0],
    ["balance", 0, 100],
    ["mini_statement", 0, 100],
  ])("accepts the required amount for %s", (kind, valid, invalid) => {
    const body = { ...input, details: { ...aepsDetails, kind } };
    expect(createTransactionSchema.safeParse({ ...body, amount: valid }).success).toBe(true);
    expect(createTransactionSchema.safeParse({ ...body, amount: invalid }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...body, amount: -1 }).success).toBe(false);
  });
  it("rejects strict-detail violations and preserves the positive amount rule elsewhere", () => {
    const balance = { ...aepsDetails, kind: "balance" };
    for (const invalid of [
      { consent: false },
      { aadhaar: "234567890125" },
      { iin: "12345" },
      { pidData: "x".repeat(20_001) },
      { customerMobile: "123" },
      { unsupported: true },
      { deviceInfo: { ...aepsCapture.deviceInfo, extra: "unsupported" } },
    ])
      expect(aepsDetailsSchema.safeParse({ ...balance, ...invalid }).success).toBe(false);
    for (const service of ["recharge", "bbps", "bc", "settlement", "credit"]) {
      expect(
        createTransactionSchema.safeParse({ ...input, service, amount: 0, details: {} }).success,
      ).toBe(false);
    }
    expect(
      aepsResultSchema.safeParse({ rrn: "1", bankName: "Demo", aadhaarMasked: aepsAadhaar })
        .success,
    ).toBe(false);
  });
});

describe("Settlement Core schemas", () => {
  it("requires strict verification and payout details and retains the other-service cap", () => {
    const base = {
      clientRef: randomUUID(),
      agentId: randomUUID(),
      deadline: new Date().toISOString(),
      service: "settlement",
    };
    const verify = {
      ...base,
      amount: 354,
      details: { kind: "verify", account: { accountNumber: "123456789042", ifsc: "FICT0000001" } },
    };
    const payout = {
      ...base,
      amount: 100_000_354,
      details: { kind: "payout", accountId: randomUUID(), mode: "neft", quoteRef: "quote" },
    };
    expect(createTransactionSchema.safeParse(verify).success).toBe(true);
    expect(createTransactionSchema.safeParse(payout).success).toBe(true);
    for (const details of [
      { ...verify.details, quoteRef: "quote" },
      { ...verify.details, account: { ...verify.details.account, name: "Entered" } },
      { ...verify.details, account: { ...verify.details.account, accountNumber: "12345678" } },
      { ...verify.details, account: { ...verify.details.account, accountNumber: "1".repeat(19) } },
      { ...verify.details, account: { ...verify.details.account, ifsc: "FICT1000001" } },
      { ...payout.details, mode: "rtgs" },
      { ...payout.details, quoteRef: undefined },
    ])
      expect(createTransactionSchema.safeParse({ ...verify, details }).success).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        ...payout,
        service: "recharge",
        details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
      }).success,
    ).toBe(false);
  });
});

describe.skipIf(!runtimeAvailable)("Core HTTP contract", () => {
  let baseUrl = externalUrl ?? "";
  let container: StartedPostgreSqlContainer | undefined;
  let simulator: { url: string; close(): Promise<void> } | undefined;

  beforeAll(async () => {
    if (externalUrl) return;
    container = await new PostgreSqlContainer("postgres:16").start();
    const { migrateSimulator } = await import("../src/core/simulator/migrate.js");
    const { startSimulator } = await import("../src/core/simulator/app.js");
    const databaseUrl = container.getConnectionUri();
    await migrateSimulator(databaseUrl);
    simulator = await startSimulator(
      loadSimulatorConfig({
        NODE_ENV: "test",
        DEPLOY_ENV: "test",
        LOG_LEVEL: "silent",
        SIM_DATABASE_URL: databaseUrl,
      }),
      { port: 0 },
    );
    baseUrl = simulator.url;
  });

  afterAll(async () => {
    try {
      await simulator?.close();
    } finally {
      await container?.stop();
    }
  });

  async function call<T>(path: string, status: number, schema: z.ZodType<T>, init?: RequestInit) {
    const response = await http.fetch(new URL(path, baseUrl), {
      ...init,
      headers: { "x-request-id": randomUUID(), ...init?.headers },
      signal: init?.signal ?? AbortSignal.timeout(15_000),
    });
    expect(response.status).toBe(status);
    if (status >= 400)
      expect(response.headers.get("content-type")).toContain("application/problem+json");
    return { body: schema.parse(await response.json()), response };
  }

  function input(agentId: string, amount: number): CreateTransaction {
    return {
      clientRef: randomUUID(),
      agentId,
      service: "recharge",
      amount,
      deadline: new Date(Date.now() + 60_000).toISOString(),
      details: {
        kind: "postpaid" as const,
        operatorCode: process.env.CORE_CONTRACT_RECHARGE_OPERATOR ?? "FICTIONAL",
        number: process.env.CORE_CONTRACT_RECHARGE_NUMBER ?? "9876543210",
      },
    };
  }

  function post(
    body: Omit<CreateTransaction, "details"> & { details: unknown },
    key = body.clientRef,
  ): RequestInit {
    return {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(body),
    };
  }

  async function eventually<T>(
    read: (signal: AbortSignal) => Promise<T>,
    done: (value: T) => boolean,
  ): Promise<T> {
    const deadline = Date.now() + 15_000;
    const signal = AbortSignal.timeout(15_000);
    while (Date.now() < deadline) {
      const value = await read(signal);
      if (done(value)) return value;
      await delay(Math.min(100, Math.max(0, deadline - Date.now())));
    }
    throw new Error("Core did not reach the expected state within 15 seconds");
  }

  async function find(ref: string, signal: AbortSignal): Promise<Transaction> {
    return (await call(`/v1/transactions/by-client-ref/${ref}`, 200, transactionSchema, { signal }))
      .body;
  }

  const creditAgent = () => process.env.CORE_CONTRACT_AGENT_ID ?? randomUUID();
  const creditInput = (agentId: string, amount = 117) => ({
    ...input(agentId, amount),
    service: "credit" as const,
    details: {
      accountRef: randomUUID(),
      mode: "neft" as const,
      utr: randomUUID().replaceAll("-", "").slice(0, 16),
      depositDate: new Date().toISOString().slice(0, 10),
    },
  });
  async function createCredit(body: ReturnType<typeof creditInput>) {
    return (await call("/v1/transactions", 201, transactionSchema, post(body))).body;
  }
  function decide<T>(id: string, body: object, status: number, schema: z.ZodType<T>) {
    return call(`/v1/transactions/${encodeURIComponent(id)}/decision`, status, schema, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("requires daily AePS authentication before create and supports amount-zero results", async () => {
    const agent = creditAgent();
    const authPath = `/v1/aeps/agents/${agent}`;
    const { body: banks } = await call("/v1/aeps/banks", 200, aepsBanksSchema);
    expect(banks.items.length).toBeGreaterThanOrEqual(externalUrl ? 1 : 8);
    const details = {
      ...aepsDetails,
      iin: banks.items[0]!.iin,
      aadhaar: process.env.CORE_CONTRACT_AEPS_AADHAAR ?? aepsAadhaar,
      pidData: process.env.CORE_CONTRACT_AEPS_PID ?? aepsCapture.pidData,
    };
    const transaction = {
      ...input(agent, 0),
      service: "aeps" as const,
      details: { ...details, kind: "balance" as const },
    };
    expect((await call(authPath + "/authentication", 200, aepsAuthenticationSchema)).body).toEqual({
      authenticated: false,
      validUntil: null,
    });
    expect(
      (await call("/v1/transactions", 409, coreProblemSchema, post(transaction))).body.code,
    ).toBe("AGENT_AUTH_REQUIRED");
    expect(
      (
        await call(
          `/v1/transactions/by-client-ref/${transaction.clientRef}`,
          404,
          coreProblemSchema,
        )
      ).body.code,
    ).toBe("TRANSACTION_NOT_FOUND");
    const { body: authentication } = await call(
      authPath + "/authenticate",
      200,
      aepsAuthenticatedSchema,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pidData: details.pidData, deviceInfo: details.deviceInfo }),
      },
    );
    expect(
      new Date(Date.parse(authentication.validUntil) + 330 * 60_000).toISOString().slice(11, 19),
    ).toBe("00:00:00");
    const { body: result } = await call(
      "/v1/transactions",
      201,
      transactionSchema,
      post(transaction),
    );
    expect(result).toMatchObject({
      service: "aeps",
      amount: 0,
      state: "success",
      result: {
        aadhaarMasked: `XXXXXXXX${details.aadhaar.slice(-4)}`,
        rrn: result.partnerRef,
        balance: expect.any(Number),
      },
    });
    expect(JSON.stringify(result)).not.toContain(details.aadhaar);
    expect(JSON.stringify(result)).not.toContain(details.pidData);
  });

  it("provides recharge operators, circles, lookup and prepaid plans", async () => {
    const operators = (
      await call("/v1/recharge/operators?kind=prepaid", 200, rechargeOperatorsSchema)
    ).body.items;
    expect(operators.length).toBeGreaterThan(0);
    expect(operators.every(({ kind }) => kind === "prepaid")).toBe(true);
    const circles = (await call("/v1/recharge/circles", 200, rechargeCirclesSchema)).body.items;
    expect(circles.length).toBeGreaterThan(0);
    const number = process.env.CORE_CONTRACT_RECHARGE_NUMBER ?? "9876543210";
    const lookup = (await call(`/v1/recharge/lookup?number=${number}`, 200, rechargeLookupSchema))
      .body;
    expect(operators.map(({ code }) => code)).toContain(lookup.operatorCode);
    expect(circles.map(({ code }) => code)).toContain(lookup.circleCode);
    const plans = (
      await call(`/v1/recharge/plans?${new URLSearchParams(lookup)}`, 200, rechargePlansSchema)
    ).body;
    expect(plans.items.length).toBeGreaterThan(0);
    expect((await call("/v1/recharge/lookup?number=123", 422, coreProblemSchema)).body.code).toBe(
      "VALIDATION_ERROR",
    );
  });

  it("provides the BBPS catalogue and enforces fetched-bill payment rules", async () => {
    const { body: categories } = await call("/v1/bbps/categories", 200, bbpsCategoriesSchema);
    expect(categories.items.length).toBeGreaterThan(0);
    const { body: billers } = await call(
      `/v1/bbps/billers?${new URLSearchParams({ category: categories.items[0]!.code })}`,
      200,
      bbpsBillersSchema,
    );
    expect(billers.items.length).toBeGreaterThan(0);
    const billerId = process.env.CORE_CONTRACT_BBPS_BILLER ?? "cedar-power";
    const params: Record<string, string> = process.env.CORE_CONTRACT_BBPS_PARAMS
      ? (JSON.parse(process.env.CORE_CONTRACT_BBPS_PARAMS) as Record<string, string>)
      : { accountNumber: "1234567890" };
    const fetch = <T>(body: object, status: number, schema: z.ZodType<T>) =>
      call("/v1/bbps/bills/fetch", status, schema, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const { body: bill } = await fetch({ billerId, params }, 200, bbpsFetchSchema);
    expect(Date.parse(bill.expiresAt)).toBeGreaterThan(Date.now());
    const agent = creditAgent();
    const payment = {
      ...input(agent, bill.amount),
      service: "bbps" as const,
      details: { billerId, params, fetchRef: bill.fetchRef },
    };
    const declined = await call(
      "/v1/transactions",
      201,
      transactionSchema,
      post({
        ...payment,
        amount: bill.amount + 100,
        clientRef: randomUUID(),
      }),
    );
    expect(declined.body).toMatchObject({ state: "failed", reason: { code: "PARTNER_DECLINED" } });
    const { body: paid } = await call("/v1/transactions", 201, transactionSchema, post(payment));
    // The sandbox contract uses an exact-amount test biller with an immediate success response.
    expect(paid).toMatchObject({ state: "success", result: { bbpsRef: paid.partnerRef } });
    expect(paid.partnerRef).toBeTruthy();
    const { body: replayed } = await call(
      "/v1/transactions",
      200,
      transactionSchema,
      post(payment),
    );
    expect(replayed.id).toBe(paid.id);
    if (!externalUrl) {
      const missing = await fetch(
        { billerId, params: { accountNumber: "1234560000" } },
        404,
        coreProblemSchema,
      );
      expect(missing.body.code).toBe("BILL_NOT_FOUND");
      const expired = await fetch(
        { billerId, params: { accountNumber: "1234569999" } },
        200,
        bbpsFetchSchema,
      );
      expect(Date.parse(expired.body.expiresAt)).toBeLessThan(Date.now());
      const response = await call(
        "/v1/transactions",
        201,
        transactionSchema,
        post({
          ...payment,
          clientRef: randomUUID(),
          details: {
            billerId,
            params: { accountNumber: "1234569999" },
            fetchRef: expired.body.fetchRef,
          },
        }),
      );
      expect(response.body).toMatchObject({
        state: "failed",
        reason: { code: "PARTNER_DECLINED" },
      });
    }
  });

  it("covers ledger, idempotency, outcomes, recovery and the change feed", async () => {
    const agent = process.env.CORE_CONTRACT_AGENT_ID ?? randomUUID();
    const wallet = (await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body;
    expect(wallet.agentId).toBe(agent);
    expect(wallet.available).toBe(wallet.balance - wallet.held);
    // A seeded sandbox wallet must allow these small debits and an insufficient-balance request.
    expect(wallet.available).toBeGreaterThan(1_000);
    expect(wallet.available).toBeLessThan(99_999_900);

    const from = new Date(Date.now() - 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();
    const badWindow = new URLSearchParams({ from: "2020-01-01T00:00:00.000Z", to, limit: "1" });
    const invalid = await call(
      `/v1/agents/${agent}/statement?${badWindow}`,
      422,
      coreProblemSchema,
    );
    expect(invalid.body.code).toBe("VALIDATION_ERROR");

    const successInput = input(agent, 100);
    const success = (await call("/v1/transactions", 201, transactionSchema, post(successInput)))
      .body;
    expect(success).toMatchObject({
      clientRef: successInput.clientRef,
      agentId: agent,
      state: "success",
      amount: 100,
      result: { operatorRef: success.partnerRef },
    });
    const replay = (await call("/v1/transactions", 200, transactionSchema, post(successInput)))
      .body;
    expect(replay.id).toBe(success.id);
    expect(replay.clientRef).toBe(success.clientRef);
    const byId = (
      await call(`/v1/transactions/${encodeURIComponent(success.id)}`, 200, transactionSchema)
    ).body;
    expect(byId.id).toBe(success.id);
    const conflict = await call(
      "/v1/transactions",
      409,
      coreProblemSchema,
      post({ ...successInput, amount: 200 }),
    );
    expect(conflict.body.code).toBe("IDEMPOTENCY_CONFLICT");
    const mismatch = await call(
      "/v1/transactions",
      422,
      coreProblemSchema,
      post(input(agent, 100), randomUUID()),
    );
    expect(mismatch.body.code).toBe("VALIDATION_ERROR");

    const insufficientAmount = Math.ceil((wallet.available + 1) / 100) * 100;
    const insufficient = (
      await call("/v1/transactions", 201, transactionSchema, post(input(agent, insufficientAmount)))
    ).body;
    expect(insufficient).toMatchObject({
      state: "failed",
      reason: { code: "INSUFFICIENT_BALANCE" },
    });
    const expired = { ...input(agent, 100), deadline: new Date(Date.now() - 60_000).toISOString() };
    const deadlineFailure = (await call("/v1/transactions", 201, transactionSchema, post(expired)))
      .body;
    expect(deadlineFailure).toMatchObject({
      state: "failed",
      reason: { code: "DEADLINE_EXCEEDED" },
    });

    const observed = new Map<string, Transaction["state"]>();
    function observe(tx: Transaction) {
      const previous = observed.get(tx.id);
      if (previous && previous !== tx.state) expect(transitions[previous]).toContain(tx.state);
      observed.set(tx.id, tx.state);
    }
    for (const [amount, state, reason] of [
      [111, "success", null],
      [112, "failed", "PARTNER_DECLINED"],
    ] as const) {
      const created = (
        await call("/v1/transactions", 201, transactionSchema, post(input(agent, amount)))
      ).body;
      expect(created.state).toBe("pending");
      observe(created);
      const final = await eventually(
        async (signal) => {
          const tx = await find(created.clientRef, signal);
          observe(tx);
          return tx;
        },
        (tx) => tx.state === state,
      );
      expect(final.reason?.code ?? null).toBe(reason);
    }

    const reversal = (
      await call("/v1/transactions", 201, transactionSchema, post(input(agent, 114)))
    ).body;
    expect(reversal.state).toBe("success");
    observe(reversal);
    const reversed = await eventually(
      async (signal) => {
        const tx = await find(reversal.clientRef, signal);
        observe(tx);
        return tx;
      },
      (tx) => tx.state === "reversed",
    );
    expect(reversed.reason?.code).toBe("PARTNER_REVERSED");

    const unavailableInput = input(agent, 117);
    const unavailable = await call(
      "/v1/transactions",
      503,
      coreProblemSchema,
      post(unavailableInput),
    );
    expect(unavailable.body.code).toBe("SERVICE_UNAVAILABLE");
    expect(Number(unavailable.response.headers.get("retry-after"))).toBeGreaterThan(0);
    const missing = await call(
      `/v1/transactions/by-client-ref/${unavailableInput.clientRef}`,
      404,
      coreProblemSchema,
    );
    expect(missing.body.code).toBe("TRANSACTION_NOT_FOUND");

    const timeoutInput = input(agent, 116);
    await expect(
      http.fetch(new URL("/v1/transactions", baseUrl), {
        ...post(timeoutInput),
        headers: {
          "x-request-id": randomUUID(),
          "content-type": "application/json",
          "idempotency-key": timeoutInput.clientRef,
        },
        signal: AbortSignal.timeout(500),
      }),
    ).rejects.toThrow();
    await eventually(
      async (signal) => {
        const response = await http.fetch(
          new URL(`/v1/transactions/by-client-ref/${timeoutInput.clientRef}`, baseUrl),
          {
            headers: { "x-request-id": randomUUID() },
            signal,
          },
        );
        if (response.status === 404) {
          expect(coreProblemSchema.parse(await response.json()).code).toBe("TRANSACTION_NOT_FOUND");
          return null;
        }
        expect(response.status).toBe(200);
        return transactionSchema.parse(await response.json());
      },
      (tx) => tx?.clientRef === timeoutInput.clientRef,
    );

    let feedCursor: string | undefined;
    let foundReversal = false;
    await eventually(async (signal) => {
      const query = new URLSearchParams({ limit: "100" });
      if (feedCursor !== undefined) query.set("after", feedCursor);
      const page = (
        await call(`/v1/transactions/changes?${query}`, 200, changesPageSchema, { signal })
      ).body;
      feedCursor = page.nextCursor;
      foundReversal ||= page.items.some((tx) => tx.id === reversal.id && tx.state === "reversed");
      return foundReversal;
    }, Boolean);

    const entries = [];
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      const query = new URLSearchParams({ from, to, limit: "1" });
      if (cursor !== null) query.set("cursor", cursor);
      const page = (await call(`/v1/agents/${agent}/statement?${query}`, 200, statementPageSchema))
        .body;
      expect(page.items.length).toBeLessThanOrEqual(1);
      entries.push(...page.items);
      cursor = page.nextCursor;
      if (cursor !== null) {
        expect(seen.has(cursor)).toBe(false);
        seen.add(cursor);
        expect(seen.size).toBeLessThan(500);
      }
    } while (cursor !== null);
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ transactionId: success.id, direction: "debit", amount: 100 }),
        expect.objectContaining({ transactionId: reversal.id, direction: "debit", amount: 114 }),
        expect.objectContaining({ transactionId: reversal.id, direction: "credit", amount: 114 }),
      ]),
    );
    expect(seen.size).toBeGreaterThan(0);
  }, 120_000);

  it("creates a credit without a hold and posts only one ledger entry under concurrent approvals", async () => {
    const agent = creditAgent();
    const walletPath = `/v1/agents/${agent}/wallet`;
    const before = (await call(walletPath, 200, walletSchema)).body;
    const request = creditInput(agent);
    const pending = await createCredit(request);
    expect(pending).toMatchObject({ service: "credit", state: "pending", completedAt: null });
    expect((await call(walletPath, 200, walletSchema)).body).toMatchObject({
      held: before.held,
      balance: before.balance,
    });
    expect((await call("/v1/transactions", 200, transactionSchema, post(request))).body).toEqual(
      pending,
    );
    expect(
      (await call("/v1/transactions", 409, coreProblemSchema, post({ ...request, amount: 200 })))
        .body.code,
    ).toBe("IDEMPOTENCY_CONFLICT");
    expect(await find(request.clientRef, AbortSignal.timeout(15_000))).toEqual(pending);

    let feedCursor: string | undefined;
    const observe = (state: Transaction["state"]) =>
      eventually(async (signal) => {
        const query = new URLSearchParams();
        if (feedCursor !== undefined) query.set("after", feedCursor);
        const page = (
          await call(`/v1/transactions/changes?${query}`, 200, changesPageSchema, { signal })
        ).body;
        feedCursor = page.nextCursor;
        return page.items.some((tx) => tx.id === pending.id && tx.state === state);
      }, Boolean);
    await observe("pending");

    const approval = { decision: "approve", decidedBy: randomUUID(), note: "Verified" };
    const approvals = await Promise.all(
      Array.from({ length: 5 }, () => decide(pending.id, approval, 200, transactionSchema)),
    );
    const approved = approvals[0]!.body;
    expect(approved).toMatchObject({
      id: pending.id,
      state: "success",
      partnerRef: request.details.utr,
      completedAt: expect.any(String),
      reversedAt: null,
    });
    expect(approvals.map(({ body }) => body)).toEqual(Array(5).fill(approved));
    expect((await decide(pending.id, approval, 200, transactionSchema)).body).toEqual(approved);
    expect((await call("/v1/transactions", 200, transactionSchema, post(request))).body).toEqual(
      approved,
    );
    expect((await call(walletPath, 200, walletSchema)).body).toMatchObject({
      balance: before.balance + request.amount,
      held: before.held,
    });
    const window = new URLSearchParams({
      from: pending.createdAt,
      to: approved.completedAt!,
      limit: "100",
    });
    const statement = (
      await call(`/v1/agents/${agent}/statement?${window}`, 200, statementPageSchema)
    ).body;
    expect(statement.items.filter((entry) => entry.transactionId === pending.id)).toEqual([
      expect.objectContaining({
        direction: "credit",
        amount: request.amount,
        narration: "Wallet credit request",
      }),
    ]);
    const rejected = await decide(
      pending.id,
      { decision: "reject", reasonCode: "UTR_NOT_FOUND", decidedBy: approval.decidedBy },
      409,
      coreProblemSchema,
    );
    expect(rejected.body.code).toBe("ALREADY_DECIDED");
    expect(await createCredit({ ...request, clientRef: randomUUID() })).toMatchObject({
      state: "failed",
      reason: { code: "DUPLICATE_UTR" },
    });
    await observe("success");
  }, 60_000);

  it("validates credit details and decisions and releases rejected UTRs for reuse", async () => {
    const agent = creditAgent();
    const request = creditInput(agent);
    for (const details of [
      { ...request.details, utr: undefined },
      { ...request.details, depositDate: "2026-02-30" },
      { ...request.details, extra: true },
    ]) {
      const result = await call(
        "/v1/transactions",
        422,
        coreProblemSchema,
        post({ ...request, details }),
      );
      expect(result.body.code).toBe("VALIDATION_ERROR");
    }
    const pending = await createCredit(request);
    const retry = { ...request, clientRef: randomUUID() };
    expect(await createCredit(retry)).toMatchObject({
      state: "failed",
      reason: { code: "DUPLICATE_UTR" },
    });
    const decidedBy = randomUUID();
    for (const body of [
      { decision: "reject", decidedBy },
      { decision: "cancel", decidedBy, reasonCode: "AMOUNT_MISMATCH" },
    ]) {
      expect((await decide(pending.id, body, 422, coreProblemSchema)).body.code).toBe(
        "VALIDATION_ERROR",
      );
    }
    const rejection = { decision: "reject", reasonCode: "AMOUNT_MISMATCH", decidedBy };
    const rejected = (await decide(pending.id, rejection, 200, transactionSchema)).body;
    expect(rejected).toMatchObject({
      state: "failed",
      reason: { code: "AMOUNT_MISMATCH" },
      completedAt: expect.any(String),
    });
    expect((await decide(pending.id, rejection, 200, transactionSchema)).body).toEqual(rejected);
    const reused = await createCredit({ ...request, clientRef: randomUUID() });
    expect(reused.state).toBe("pending");
    expect(reused.partnerRef).toBeNull();
    const cancellation = { decision: "cancel", decidedBy: agent };
    const cancelled = (await decide(reused.id, cancellation, 200, transactionSchema)).body;
    expect(cancelled).toMatchObject({ state: "failed", reason: { code: "CANCELLED" } });
    expect((await decide(reused.id, cancellation, 200, transactionSchema)).body).toEqual(cancelled);

    const expired = await createCredit({
      ...request,
      clientRef: randomUUID(),
      deadline: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(expired).toMatchObject({ state: "failed", reason: { code: "DEADLINE_EXCEEDED" } });
    const recharge = (
      await call("/v1/transactions", 201, transactionSchema, post(input(agent, 100)))
    ).body;
    const approval = { decision: "approve", decidedBy };
    expect((await decide(recharge.id, approval, 422, coreProblemSchema)).body.code).toBe(
      "VALIDATION_ERROR",
    );
    expect((await decide(randomUUID(), approval, 404, coreProblemSchema)).body.code).toBe(
      "TRANSACTION_NOT_FOUND",
    );
  }, 60_000);

  it("lists credit requests in update order with cursor pagination and validates the window", async () => {
    const agent = creditAgent();
    const first = await createCredit(creditInput(agent));
    const second = await createCredit(creditInput(agent));
    const cancel = { decision: "cancel", decidedBy: agent };
    const updatedSecond = (await decide(second.id, cancel, 200, transactionSchema)).body;
    const updatedFirst = (await decide(first.id, cancel, 200, transactionSchema)).body;
    const query = new URLSearchParams({
      service: "credit",
      updatedFrom: updatedSecond.updatedAt,
      updatedTo: updatedFirst.updatedAt,
      limit: "1",
    });
    for (const field of ["updatedFrom", "updatedTo"]) {
      const badQuery = new URLSearchParams(query);
      badQuery.set(field, "2000-01-01T00:00:00Z");
      expect((await call(`/v1/transactions?${badQuery}`, 422, coreProblemSchema)).body.code).toBe(
        "VALIDATION_ERROR",
      );
    }
    const items: Transaction[] = [];
    const seen = new Set<string>();
    for (;;) {
      const page = (await call(`/v1/transactions?${query}`, 200, transactionListPageSchema)).body;
      expect(page.items).toHaveLength(1);
      items.push(...page.items);
      if (page.nextCursor === null) break;
      expect(seen.has(page.nextCursor)).toBe(false);
      seen.add(page.nextCursor);
      expect(seen.size).toBeLessThan(100);
      query.set("cursor", page.nextCursor);
    }
    expect(items.every((item) => item.service === "credit")).toBe(true);
    const expected = [updatedSecond, updatedFirst].sort(
      (a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || a.id.localeCompare(b.id),
    );
    expect(items.filter((item) => item.id === first.id || item.id === second.id)).toEqual(expected);
  }, 60_000);
  describe.skipIf(Boolean(externalUrl))("Settlement (simulator fixtures)", () => {
    const accounts = "/v1/settlement/accounts";
    const quotePath = "/v1/settlement/quote";
    const transactions = "/v1/transactions";
    const account = { accountNumber: "123456789042", ifsc: "FICT0000001" };
    const json = (body: object): RequestInit => ({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const problemCode = async (path: string, status: number, init: RequestInit = {}) =>
      (await call(path, status, coreProblemSchema, init)).body.code;
    const settlementInput = (agentId: string, amount: number, details: SettlementDetails) => ({
      ...input(agentId, amount),
      service: "settlement" as const,
      details,
    });
    const create = async (body: ReturnType<typeof settlementInput>, status = 201) =>
      (await call(transactions, status, transactionSchema, post(body))).body;
    const add = async (body: SettlementAddAccount) =>
      (await call(accounts, 201, settlementAccountSchema, json(body))).body;
    const list = async (agent: string) =>
      (await call(`${accounts}?agentId=${agent}`, 200, settlementAccountsSchema)).body.items;
    const wallet = async (agent: string) =>
      (await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body;
    const verify = (agent: string, bankAccount = account) =>
      create(settlementInput(agent, 354, { kind: "verify", account: bankAccount }));
    const verified = async (
      agent: string,
      bankAccount = account,
    ): Promise<SettlementAddAccount> => {
      const result = await verify(agent, bankAccount);
      expect(result).toMatchObject({
        state: "success",
        result: {
          bankRef: result.partnerRef,
          verifiedName: expect.any(String),
          verificationRef: expect.any(String),
        },
      });
      return {
        ...bankAccount,
        agentId: agent,
        verificationRef: settlementResultSchema.parse(result.result).verificationRef!,
      };
    };
    const payoutQuote = (
      agentId: string,
      accountId: string,
      amount: number,
      mode: "imps" | "neft" = "neft",
    ) => ({ kind: "payout" as const, agentId, accountId, amount, mode });
    const quote = async (payload: object) =>
      (await call(quotePath, 200, settlementQuoteSchema, json(payload))).body;
    const payout = (
      agent: string,
      accountId: string,
      q: SettlementQuote,
      mode: "imps" | "neft" = "neft",
    ) => settlementInput(agent, q.total, { kind: "payout", accountId, mode, quoteRef: q.quoteRef });
    async function control(path: string, agentIds: string[]) {
      const response = await http.fetch(new URL(path, baseUrl), json({ agentIds }));
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
    async function ready(agent: string, bankAccount = account) {
      const added = await add(await verified(agent, bankAccount));
      await control(simulatorControlPaths.settlementAccountsBackdate, [agent]);
      return added.id;
    }
    async function editDatabase(edit: (sql: ReturnType<typeof postgres>) => PromiseLike<unknown>) {
      const sql = postgres(container!.getConnectionUri(), { max: 1 });
      try {
        await edit(sql);
      } finally {
        await sql.end();
      }
    }

    it("quotes and debits penny drop, replays it, and issues a bound, single-use reference", async () => {
      const agent = randomUUID();
      expect(await list(agent)).toEqual([]);
      const ifsc = (await call(`/v1/dmt/ifsc/${account.ifsc}`, 200, dmtIfscInfoSchema)).body;
      const at = Date.now();
      const fee = await quote({ agentId: agent, kind: "verify" });
      expect(fee).toMatchObject({ amount: 0, fee: 300, gst: 54, total: 354 });
      expect(Date.parse(fee.expiresAt) - at).toBeGreaterThanOrEqual(299_000);
      expect(Date.parse(fee.expiresAt) - Date.now()).toBeLessThanOrEqual(300_000);
      expect(
        await problemCode(quotePath, 422, json({ agentId: agent, kind: "verify", amount: 0 })),
      ).toBe("VALIDATION_ERROR");
      expect(await problemCode(accounts, 422, json({ ...account, agentId: agent }))).toBe(
        "VALIDATION_ERROR",
      );

      const before = await wallet(agent);
      const request = settlementInput(agent.toUpperCase(), fee.total, { kind: "verify", account });
      expect(await problemCode(transactions, 422, post({ ...request, amount: 355 }))).toBe(
        "QUOTE_INVALID",
      );
      expect(await problemCode(`${transactions}/by-client-ref/${request.clientRef}`, 404)).toBe(
        "TRANSACTION_NOT_FOUND",
      );
      const paid = await create(request);
      expect(paid).toMatchObject({
        state: "success",
        amount: 354,
        result: {
          bankRef: paid.partnerRef,
          verificationRef: expect.any(String),
          verifiedName: expect.any(String),
        },
      });
      expect(await create(request, 200)).toEqual(paid);
      expect(await wallet(agent)).toMatchObject({ balance: before.balance - 354, held: 0 });
      const verifiedAccount = settlementResultSchema.parse(paid.result);
      const addBody = {
        ...account,
        agentId: agent,
        verificationRef: verifiedAccount.verificationRef!,
      };
      for (const override of [
        { agentId: randomUUID() },
        { accountNumber: "123456789043" },
        { ifsc: "FICT0000002" },
        { verificationRef: randomUUID() },
      ])
        expect(await problemCode(accounts, 422, json({ ...addBody, ...override }))).toBe(
          "VERIFICATION_INVALID",
        );

      const added = await add(addBody);
      expect(added).toMatchObject({
        bankName: ifsc.bank,
        ifsc: account.ifsc,
        accountMasked: "XXXXXX9042",
        holderName: verifiedAccount.verifiedName,
        status: "active",
        deletedAt: null,
      });
      expect(JSON.stringify(added)).not.toContain(account.accountNumber);
      expect(Date.parse(added.payoutAllowedAt) - Date.parse(added.addedAt)).toBe(86_400_000);
      expect(await problemCode(accounts, 422, json(addBody))).toBe("VERIFICATION_INVALID");

      const duplicate = await verified(agent);
      expect(await problemCode(accounts, 409, json(duplicate))).toBe("ACCOUNT_EXISTS");
      await editDatabase(
        (sql) =>
          sql`update transactions set completed_at=now()-interval '31 minutes' where id=${duplicate.verificationRef}`,
      );
      expect(await problemCode(accounts, 422, json(duplicate))).toBe("VERIFICATION_INVALID");
      expect(await verify(agent, { ...account, accountNumber: "123456780000" })).toMatchObject({
        state: "failed",
        result: null,
        reason: { code: "PARTNER_DECLINED" },
      });
      expect(await wallet(agent)).toMatchObject({ balance: before.balance - 2 * 354, held: 0 });
    });

    it("enforces the three-active-account limit under concurrent adds and scopes deletion and history", async () => {
      const agent = randomUUID();
      const other = randomUUID();
      const bodies = await Promise.all(
        [1, 2, 3, 4].map((i) => verified(agent, { ...account, accountNumber: `12345678904${i}` })),
      );
      const attempted = await Promise.all(
        bodies.map(async (body, i) => {
          const response = await http.fetch(
            new URL(accounts, baseUrl),
            json({
              ...body,
              agentId: i % 2 ? agent.toUpperCase() : agent,
            }),
          );
          return { status: response.status, body: await response.json() };
        }),
      );
      expect(attempted.map((r) => r.status).sort()).toEqual([201, 201, 201, 409]);
      expect(attempted.find((r) => r.status === 409)?.body).toMatchObject({
        code: "ACCOUNT_LIMIT",
      });
      const active = await list(agent);
      expect(active.map((item) => item.status)).toEqual(["active", "active", "active"]);
      expect(active.map((item) => item.addedAt)).toEqual(
        active
          .map((item) => item.addedAt)
          .sort()
          .reverse(),
      );
      expect(await list(other)).toEqual([]);

      const old = active[0]!;
      const path = (id: string, owner: string) => `${accounts}/${id}?agentId=${owner}`;
      const remove = { method: "DELETE" };
      expect(await problemCode(path(randomUUID(), agent), 404, remove)).toBe("ACCOUNT_NOT_FOUND");
      expect(await problemCode(path(old.id, other), 404, remove)).toBe("ACCOUNT_NOT_FOUND");
      for (let i = 0; i < 2; i++) {
        const deleted = await http.fetch(new URL(path(old.id, agent), baseUrl), remove);
        expect(deleted.status).toBe(204);
        expect(await deleted.text()).toBe("");
      }
      await add(bodies[attempted.findIndex((r) => r.status === 409)]!);
      expect((await list(agent)).map((item) => item.status)).toEqual([
        "active",
        "active",
        "active",
        "deleted",
      ]);
      expect((await list(agent)).at(-1)).toMatchObject({
        id: old.id,
        deletedAt: expect.any(String),
      });
      await editDatabase(
        (sql) =>
          sql`update settlement_accounts set deleted_at=now()-interval '91 days' where id=${old.id}`,
      );
      expect(await list(agent)).toHaveLength(3);
    });

    it("enforces account readiness and payout bounds, and accepts the NEFT maximum plus charges", async () => {
      const agent = randomUUID();
      const other = randomUUID();
      await call(
        "/_sim/wallets",
        200,
        walletSchema,
        json({ agentId: agent, balance: 150_000_000 }),
      );
      const { id } = await add(await verified(agent));
      const unknown = payoutQuote(agent, randomUUID(), 10_000);
      for (const q of [unknown, payoutQuote(other, id, 10_000)]) {
        expect(await problemCode(quotePath, 404, json(q))).toBe("ACCOUNT_NOT_FOUND");
        const request = settlementInput(q.agentId, 10_354, {
          kind: "payout",
          accountId: q.accountId,
          mode: q.mode,
          quoteRef: randomUUID(),
        });
        expect(await problemCode(transactions, 404, post(request))).toBe("ACCOUNT_NOT_FOUND");
      }
      const q = payoutQuote(agent, id, 100_000_000);
      expect(await problemCode(quotePath, 409, json(q))).toBe("ACCOUNT_NOT_READY");
      const early = settlementInput(agent, 10_354, {
        kind: "payout",
        accountId: id,
        mode: "neft",
        quoteRef: randomUUID(),
      });
      expect(await problemCode(transactions, 409, post(early))).toBe("ACCOUNT_NOT_READY");
      expect(await problemCode(`${transactions}/by-client-ref/${early.clientRef}`, 404)).toBe(
        "TRANSACTION_NOT_FOUND",
      );
      await control(simulatorControlPaths.settlementAccountsBackdate, [agent]);
      expect(Date.parse((await list(agent))[0]!.payoutAllowedAt)).toBeLessThan(Date.now());
      for (const [mode, amount] of [
        ["imps", 0],
        ["neft", 9_999],
        ["imps", 50_000_001],
        ["neft", 100_000_001],
      ] as const)
        expect(await problemCode(quotePath, 422, json(payoutQuote(agent, id, amount, mode)))).toBe(
          "AMOUNT_OUT_OF_RANGE",
        );
      for (const [amount, fee, gst] of [
        [10_000, 600, 108],
        [2_500_000, 600, 108],
        [2_500_001, 1000, 180],
        [50_000_000, 1000, 180],
      ] as const)
        expect(await quote(payoutQuote(agent, id, amount, "imps"))).toMatchObject({
          amount,
          fee,
          gst,
          total: amount + fee + gst,
        });
      const maximum = await quote(q);
      expect(maximum).toMatchObject({ amount: 100_000_000, fee: 300, gst: 54, total: 100_000_354 });
      expect(await problemCode(transactions, 422, post(input(agent, maximum.total)))).toBe(
        "VALIDATION_ERROR",
      );
      const before = await wallet(agent);
      const request = payout(agent, id, maximum);
      const paid = await create(request);
      expect(paid).toMatchObject({
        amount: maximum.total,
        state: "success",
        result: { bankRef: paid.partnerRef, utr: expect.any(String) },
      });
      expect(await wallet(agent)).toMatchObject({
        balance: before.balance - maximum.total,
        held: 0,
      });

      const next = await quote(payoutQuote(agent, id, 10_000));
      const removed = await http.fetch(new URL(`${accounts}/${id}?agentId=${agent}`, baseUrl), {
        method: "DELETE",
      });
      expect(removed.status).toBe(204);
      expect(await problemCode(quotePath, 409, json(q))).toBe("ACCOUNT_NOT_READY");
      expect(await problemCode(transactions, 409, post(payout(agent, id, next)))).toBe(
        "ACCOUNT_NOT_READY",
      );
      expect(await create(request, 200)).toEqual(paid);
    });

    it("rejects wrong, expired or used payout quotes and allows idempotent replay", async () => {
      const agent = randomUUID();
      const id = await ready(agent);
      const otherId = await ready(agent, { ...account, accountNumber: "123456789043" });
      const other = randomUUID();
      const otherAgentId = await ready(other);
      const q = await quote(payoutQuote(agent, id, 10_100));
      for (const body of [
        payout(agent, id, q, "imps"),
        payout(agent, otherId, q),
        payout(other, otherAgentId, q),
        payout(agent, id, { ...q, quoteRef: randomUUID() }),
        payout(agent, id, { ...q, total: q.total + 1 }),
        payout(agent, id, await quote({ agentId: agent, kind: "verify" })),
      ]) {
        expect(await problemCode(transactions, 422, post(body))).toBe("QUOTE_INVALID");
        expect(await problemCode(`${transactions}/by-client-ref/${body.clientRef}`, 404)).toBe(
          "TRANSACTION_NOT_FOUND",
        );
      }
      const expired = await quote(payoutQuote(agent, id, 10_200));
      await editDatabase(
        (sql) =>
          sql`update settlement_quotes set expires_at=now()-interval '1 second' where ref=${expired.quoteRef}`,
      );
      expect(await problemCode(transactions, 422, post(payout(agent, id, expired)))).toBe(
        "QUOTE_INVALID",
      );
      const request = payout(agent, id, q);
      const paid = await create(request);
      expect(paid.state).toBe("success");
      expect(await create(request, 200)).toEqual(paid);
      expect(await problemCode(transactions, 422, post(payout(agent, id, q)))).toBe(
        "QUOTE_INVALID",
      );
    });

    it("counts pending and successful transfer amounts in the IST day, releasing failed and reversed amounts", async () => {
      const agent = randomUUID();
      await call(
        "/_sim/wallets",
        200,
        walletSchema,
        json({ agentId: agent, balance: 250_000_000 }),
      );
      const id = await ready(agent);
      const send = async (amount: number) =>
        create(payout(agent, id, await quote(payoutQuote(agent, id, amount))));
      const outcome = (tx: Transaction, state: Transaction["state"]) =>
        eventually(
          (signal) => find(tx.clientRef, signal),
          (current) => current.state === state,
        );
      const before = await wallet(agent);

      expect(await send(99_990_013)).toMatchObject({
        state: "failed",
        reason: { code: "PARTNER_DECLINED" },
      });
      const pendingFailure = await send(40_000_012);
      const reversible = await send(30_000_014);
      expect(pendingFailure).toMatchObject({ state: "pending", result: null });
      expect(reversible.state).toBe("success");
      const [failed, reversed] = await Promise.all([
        outcome(pendingFailure, "failed"),
        outcome(reversible, "reversed"),
      ]);
      expect(failed).toMatchObject({ result: null, reason: { code: "PARTNER_DECLINED" } });
      expect(reversed).toMatchObject({
        reason: { code: "PARTNER_REVERSED" },
        result: { bankRef: reversible.partnerRef },
      });
      expect(await wallet(agent)).toMatchObject({ balance: before.balance, held: 0 });

      const pending = await send(70_000_011);
      expect(pending).toMatchObject({ state: "pending", result: null });
      expect(await wallet(agent)).toMatchObject({ balance: before.balance, held: pending.amount });
      expect(await send(30_000_000)).toMatchObject({
        state: "failed",
        reason: { code: "LIMIT_EXCEEDED" },
      });
      const exact = await send(29_999_989);
      expect(exact.state).toBe("success");
      const settled = await outcome(pending, "success");
      expect(settled.result).toMatchObject({ bankRef: settled.partnerRef });
      expect(await send(10_000)).toMatchObject({
        state: "failed",
        reason: { code: "LIMIT_EXCEEDED" },
      });
      expect(await wallet(agent)).toMatchObject({
        balance: before.balance - pending.amount - exact.amount,
        held: 0,
      });

      await editDatabase(
        (
          sql,
        ) => sql`update transactions set created_at=date_trunc('day', now() at time zone 'Asia/Kolkata')
        at time zone 'Asia/Kolkata' - interval '1 second' where id in (${pending.id}, ${exact.id})`,
      );
      expect((await send(100_000_000)).state).toBe("success");
    }, 60_000);
  });

  describe.skipIf(Boolean(externalUrl))("BC / money transfer (simulator fixtures)", () => {
    const otp = "123456";
    const json = (method: string, body?: object): RequestInit => ({
      method,
      headers: { "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const mobile = () => `9${Math.floor(Math.random() * 1e9)}`.padEnd(10, "0").slice(0, 10);
    function aadhaar() {
      const base = String(Math.floor(2e10 + Math.random() * 7e10)).padStart(11, "2");
      return base + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((digit) => verhoeffValid(base + digit))!;
    }
    async function activeSender() {
      const number = mobile();
      const { body } = await call(
        "/v1/dmt/senders",
        201,
        dmtOtpRefSchema,
        json("POST", { agentId: randomUUID(), mobile: number, name: "Asha Rao" }),
      );
      await call(
        `/v1/dmt/senders/${number}/verify`,
        200,
        dmtSenderSchema,
        json("POST", { otpRef: body.otpRef, otp }),
      );
      return number;
    }
    const addBeneficiary = async (number: string, name = "Ravi Kumar", ifsc = "FICT0000001") =>
      (
        await call(
          `/v1/dmt/senders/${number}/beneficiaries`,
          201,
          dmtBeneficiarySchema,
          json("POST", { name, accountNumber: "123456789012", ifsc }),
        )
      ).body;
    const quote = async (body: object) =>
      (await call("/v1/dmt/quote", 200, dmtQuoteSchema, json("POST", body))).body;
    async function seedWallet(agentId: string, balance = 10_000_000) {
      await call("/_sim/wallets", 200, walletSchema, json("POST", { agentId, balance }));
    }
    const bcInput = (agentId: string, amount: number, details: object) => ({
      ...input(agentId, amount),
      service: "bc" as const,
      details,
    });
    const create = (body: ReturnType<typeof bcInput>, status = 201) =>
      call("/v1/transactions", status, transactionSchema, post(body));
    const problemCode = async (path: string, status: number, init: RequestInit) =>
      (await call(path, status, coreProblemSchema, init)).body.code;

    it("registers and activates a sender with the customer OTP", async () => {
      const number = mobile();
      expect(await problemCode(`/v1/dmt/senders/${number}`, 404, {})).toBe("SENDER_NOT_FOUND");
      const body = { agentId: randomUUID(), mobile: number, name: "Asha Rao" };
      const { otpRef } = (await call("/v1/dmt/senders", 201, dmtOtpRefSchema, json("POST", body)))
        .body;
      expect((await call(`/v1/dmt/senders/${number}`, 200, dmtSenderSchema)).body).toMatchObject({
        status: "otp_pending",
        kyc: "none",
        aadhaarMasked: null,
        limits: { monthly: 2_500_000, used: 0, available: 2_500_000 },
      });
      expect(
        await problemCode(
          `/v1/dmt/senders/${number}/beneficiaries`,
          409,
          json("POST", { name: "Ravi", accountNumber: "123456789012", ifsc: "FICT0000001" }),
        ),
      ).toBe("SENDER_NOT_ACTIVE");
      expect(
        await problemCode(
          `/v1/dmt/senders/${number}/verify`,
          422,
          json("POST", { otpRef, otp: "000000" }),
        ),
      ).toBe("OTP_INVALID");
      expect(
        await problemCode(
          `/v1/dmt/senders/${number}/verify`,
          422,
          json("POST", { otpRef: randomUUID(), otp }),
        ),
      ).toBe("OTP_INVALID");
      const active = (
        await call(
          `/v1/dmt/senders/${number}/verify`,
          200,
          dmtSenderSchema,
          json("POST", { otpRef, otp }),
        )
      ).body;
      expect(active).toMatchObject({ mobile: number, name: "Asha Rao", status: "active" });
      expect(await problemCode("/v1/dmt/senders", 409, json("POST", body))).toBe("SENDER_EXISTS");
      expect(
        await problemCode("/v1/dmt/senders", 422, json("POST", { ...body, mobile: "12345" })),
      ).toBe("VALIDATION_ERROR");
      expect(
        await problemCode(`/v1/dmt/senders/${mobile()}/verify`, 404, json("POST", { otpRef, otp })),
      ).toBe("SENDER_NOT_FOUND");
    });

    it("verifies Aadhaar by OTP and by biometric, keeping only a masked number", async () => {
      const number = await activeSender();
      const id = aadhaar();
      const path = `/v1/dmt/senders/${number}/kyc`;
      for (const body of [
        { aadhaar: id, consent: false },
        { aadhaar: id.slice(0, 11) + ((Number(id[11]) + 1) % 10), consent: true },
        { aadhaar: "12345", consent: true },
        { aadhaar: id, consent: true, extra: 1 },
      ])
        expect(await problemCode(`${path}/otp`, 422, json("POST", body))).toBe("VALIDATION_ERROR");
      const { kycRef } = (
        await call(
          `${path}/otp`,
          200,
          dmtKycRefSchema,
          json("POST", { aadhaar: id, consent: true }),
        )
      ).body;
      expect(
        await problemCode(`${path}/otp/verify`, 422, json("POST", { kycRef, otp: "654321" })),
      ).toBe("OTP_INVALID");
      const response = await call(
        `${path}/otp/verify`,
        200,
        dmtSenderSchema,
        json("POST", { kycRef, otp }),
      );
      expect(response.body).toMatchObject({
        kyc: "verified",
        aadhaarMasked: `XXXXXXXX${id.slice(-4)}`,
        limits: { monthly: 20_000_000 },
      });
      expect(JSON.stringify(response.body)).not.toContain(id);
      expect(await problemCode(`${path}/otp/verify`, 422, json("POST", { kycRef, otp }))).toBe(
        "OTP_INVALID",
      );

      const other = await activeSender();
      const biometric = (
        pidData: string,
        device: object = { dpId: "D", rdsId: "R", mi: "M", dc: "C" },
      ) => json("POST", { aadhaar: id, consent: true, pidData, deviceInfo: device });
      const otherPath = `/v1/dmt/senders/${other}/kyc/biometric`;
      expect(
        await problemCode(otherPath, 422, biometric('<PidData><Resp qScore="39"/></PidData>')),
      ).toBe("KYC_FAILED");
      expect(await problemCode(otherPath, 422, biometric("<PidData/>"))).toBe("KYC_FAILED");
      expect(await problemCode(otherPath, 422, biometric("x".repeat(20_001)))).toBe(
        "VALIDATION_ERROR",
      );
      expect(
        await problemCode(otherPath, 422, biometric('<Resp qScore="90"/>', { dpId: "D" })),
      ).toBe("VALIDATION_ERROR");
      expect(
        (
          await call(
            otherPath,
            200,
            dmtSenderSchema,
            biometric('<PidData><Resp errCode="0" qScore="85"/></PidData>'),
          )
        ).body,
      ).toMatchObject({ kyc: "verified", aadhaarMasked: `XXXXXXXX${id.slice(-4)}` });
      expect(
        await problemCode(
          `/v1/dmt/senders/${mobile()}/kyc/biometric`,
          404,
          biometric('<Resp qScore="85"/>'),
        ),
      ).toBe("SENDER_NOT_FOUND");
    });

    it("looks up IFSC codes and manages beneficiaries", async () => {
      expect((await call("/v1/dmt/ifsc/FICT0000001", 200, dmtIfscInfoSchema)).body).toEqual({
        ifsc: "FICT0000001",
        bank: "Fictional Bank",
        branch: expect.any(String),
      });
      expect(await problemCode("/v1/dmt/ifsc/FICT0009999", 404, {})).toBe("NOT_FOUND");
      expect(await problemCode("/v1/dmt/ifsc/bad", 422, {})).toBe("VALIDATION_ERROR");

      const number = await activeSender();
      const path = `/v1/dmt/senders/${number}/beneficiaries`;
      expect((await call(path, 200, dmtBeneficiariesSchema)).body.items).toEqual([]);
      const added = await addBeneficiary(number);
      expect(added).toMatchObject({
        name: "Ravi Kumar",
        bankName: "Fictional Bank",
        ifsc: "FICT0000001",
        accountMasked: "XXXXXXXX9012",
        verified: false,
        verifiedName: null,
      });
      const add = (body: object) => json("POST", body);
      expect(
        await problemCode(
          path,
          409,
          add({ name: "Ravi", accountNumber: "123456789012", ifsc: "FICT0000001" }),
        ),
      ).toBe("BENEFICIARY_EXISTS");
      expect(
        await problemCode(
          path,
          422,
          add({ name: "Ravi", accountNumber: "12345", ifsc: "FICT0000001" }),
        ),
      ).toBe("VALIDATION_ERROR");
      expect(
        await problemCode(
          path,
          422,
          add({ name: "Ravi", accountNumber: "123456789012", ifsc: "FICT0009999" }),
        ),
      ).toBe("VALIDATION_ERROR");
      expect((await call(path, 200, dmtBeneficiariesSchema)).body.items).toEqual([added]);
      expect(await problemCode(`/v1/dmt/senders/${mobile()}/beneficiaries`, 404, {})).toBe(
        "SENDER_NOT_FOUND",
      );
      const removed = await http.fetch(new URL(`/v1/dmt/beneficiaries/${added.id}`, baseUrl), {
        method: "DELETE",
        headers: { "x-request-id": randomUUID() },
      });
      expect(removed.status).toBe(204);
      expect(await removed.text()).toBe("");
      expect(
        await problemCode(`/v1/dmt/beneficiaries/${added.id}`, 404, { method: "DELETE" }),
      ).toBe("BENEFICIARY_NOT_FOUND");
      expect((await call(path, 200, dmtBeneficiariesSchema)).body.items).toEqual([]);
    });

    it("verifies an account for the quoted fee and marks the beneficiary verified", async () => {
      const number = await activeSender();
      const beneficiary = await addBeneficiary(number, "Ravi Kumar");
      const agent = randomUUID();
      await seedWallet(agent, 100_000);
      expect(
        await problemCode(
          "/v1/dmt/quote",
          404,
          json("POST", { senderMobile: mobile(), kind: "verify" }),
        ),
      ).toBe("SENDER_NOT_FOUND");
      expect(
        await problemCode(
          "/v1/dmt/quote",
          422,
          json("POST", { senderMobile: number, kind: "verify", amount: 100 }),
        ),
      ).toBe("VALIDATION_ERROR");
      const fee = await quote({ senderMobile: number, kind: "verify" });
      expect(fee).toMatchObject({ amount: 0, fee: 300, total: 300 });
      expect(Date.parse(fee.expiresAt) - Date.now()).toBeGreaterThan(4 * 60_000);
      const details = { kind: "verify", senderMobile: number, beneficiaryId: beneficiary.id };
      expect(await problemCode("/v1/transactions", 422, post(bcInput(agent, 400, details)))).toBe(
        "QUOTE_INVALID",
      );
      const request = bcInput(agent, fee.total, details);
      const paid = (await create(request)).body;
      expect(paid).toMatchObject({
        service: "bc",
        state: "success",
        amount: 300,
        result: { verifiedName: "RAVI KUMAR", bankRef: paid.partnerRef },
      });
      expect((await create(request, 200)).body).toEqual(paid);
      const [item] = (
        await call(`/v1/dmt/senders/${number}/beneficiaries`, 200, dmtBeneficiariesSchema)
      ).body.items;
      expect(item).toMatchObject({ verified: true, verifiedName: "RAVI KUMAR" });
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body.balance).toBe(
        99_700,
      );
      expect(
        await problemCode(
          "/v1/transactions",
          404,
          post(bcInput(agent, 300, { ...details, beneficiaryId: randomUUID() })),
        ),
      ).toBe("BENEFICIARY_NOT_FOUND");
      expect(
        await problemCode(
          "/v1/transactions",
          404,
          post(bcInput(agent, 300, { ...details, senderMobile: mobile() })),
        ),
      ).toBe("SENDER_NOT_FOUND");
      expect(
        await problemCode(
          "/v1/transactions",
          422,
          post(bcInput(agent, 300, { ...details, extra: true })),
        ),
      ).toBe("VALIDATION_ERROR");
    });

    it("issues a single-use reference for verification before adding an account", async () => {
      const number = await activeSender();
      const agent = randomUUID();
      await seedWallet(agent, 100_000);
      const account = { accountNumber: "123456789042", ifsc: "FICT0000001", name: "Entered" };
      const details = { kind: "verify", senderMobile: number, account };
      const request = bcInput(agent, 300, details);
      const paid = (await create(request)).body;
      expect(paid).toMatchObject({
        state: "success",
        result: {
          bankRef: paid.partnerRef,
          verifiedName: "ASHA FICTIONAL",
          verificationRef: expect.any(String),
        },
      });
      expect((await create(request, 200)).body).toEqual(paid);
      const path = `/v1/dmt/senders/${number}/beneficiaries`;
      expect((await call(path, 200, dmtBeneficiariesSchema)).body.items).toEqual([]);
      const { verificationRef } = bcResultSchema.parse(paid.result);
      const verified = json("POST", { ...account, verificationRef });
      const added = await call(path, 201, dmtBeneficiarySchema, verified);
      expect(added.body).toMatchObject({
        name: "ASHA FICTIONAL",
        verifiedName: "ASHA FICTIONAL",
        verified: true,
      });
      expect(await problemCode(path, 422, verified)).toBe("VERIFICATION_INVALID");
    });

    it("debits the quoted total for a transfer and rejects quotes that do not match", async () => {
      const number = await activeSender();
      const beneficiary = await addBeneficiary(number);
      const agent = randomUUID();
      await seedWallet(agent);
      const transferQuote = await quote({
        senderMobile: number,
        kind: "transfer",
        amount: 100_000,
        mode: "imps",
      });
      // Rs 10 + 1% of Rs 1,000.
      expect(transferQuote).toMatchObject({ amount: 100_000, fee: 2000, total: 102_000 });
      const details = {
        kind: "transfer",
        senderMobile: number,
        beneficiaryId: beneficiary.id,
        mode: "imps",
        quoteRef: transferQuote.quoteRef,
      };
      const bad = async (overrides: object, amount = transferQuote.total) =>
        expect(
          await problemCode(
            "/v1/transactions",
            422,
            post(bcInput(agent, amount, { ...details, ...overrides })),
          ),
        ).toBe("QUOTE_INVALID");
      await bad({ quoteRef: randomUUID() });
      await bad({ mode: "neft" });
      await bad({}, transferQuote.total + 100);
      const otherNumber = await activeSender();
      const otherBeneficiary = await addBeneficiary(otherNumber);
      await bad({ senderMobile: otherNumber, beneficiaryId: otherBeneficiary.id });
      expect(
        await quote({ senderMobile: number, kind: "transfer", amount: 100, mode: "neft" }),
      ).toMatchObject({
        fee: 1001,
      });
      expect(
        await quote({ senderMobile: number, kind: "transfer", amount: 9_000_000, mode: "neft" }),
      ).toMatchObject({
        fee: 5000,
      });

      const before = (await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body;
      const request = bcInput(agent, transferQuote.total, details);
      const sent = (await create(request)).body;
      expect(sent).toMatchObject({
        service: "bc",
        state: "success",
        amount: 102_000,
        result: { bankRef: sent.partnerRef, utr: expect.any(String) },
      });
      const after = (await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body;
      expect(before.balance - after.balance).toBe(102_000);
      expect((await call(`/v1/dmt/senders/${number}`, 200, dmtSenderSchema)).body.limits).toEqual({
        monthly: 2_500_000,
        used: 100_000,
        available: 2_400_000,
      });
      // A quote is single use.
      await bad({ quoteRef: transferQuote.quoteRef }, transferQuote.total);
      expect((await create(request, 200)).body).toEqual(sent);
    });

    it("rejects expired quotes and fails transfers beyond the sender's limit", async () => {
      const number = await activeSender();
      const beneficiary = await addBeneficiary(number);
      const agent = randomUUID();
      await seedWallet(agent);
      const transfer = (q: Awaited<ReturnType<typeof quote>>, extra = {}) =>
        bcInput(agent, q.total, {
          kind: "transfer",
          senderMobile: number,
          beneficiaryId: beneficiary.id,
          mode: "neft",
          quoteRef: q.quoteRef,
          ...extra,
        });
      const expiring = await quote({
        senderMobile: number,
        kind: "transfer",
        amount: 5000,
        mode: "neft",
      });
      const sql = postgres(container!.getConnectionUri(), { max: 1 });
      try {
        await sql`update dmt_quotes set expires_at = now() - interval '1 minute' where ref = ${expiring.quoteRef}`;
      } finally {
        await sql.end();
      }
      expect(await problemCode("/v1/transactions", 422, post(transfer(expiring)))).toBe(
        "QUOTE_INVALID",
      );

      const large = await quote({
        senderMobile: number,
        kind: "transfer",
        amount: 2_600_000,
        mode: "neft",
      });
      const limited = (await create(transfer(large))).body;
      expect(limited).toMatchObject({ state: "failed", reason: { code: "LIMIT_EXCEEDED" } });
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body.balance).toBe(
        10_000_000,
      );
      expect((await call(`/v1/dmt/senders/${number}`, 200, dmtSenderSchema)).body.limits.used).toBe(
        0,
      );

      // Amount triggers follow the transfer amount: ...13 fails, ...11 is pending then succeeds.
      const declined = await quote({
        senderMobile: number,
        kind: "transfer",
        amount: 10_013,
        mode: "neft",
      });
      expect((await create(transfer(declined))).body).toMatchObject({
        state: "failed",
        reason: { code: "PARTNER_DECLINED" },
      });
      const slow = await quote({
        senderMobile: number,
        kind: "transfer",
        amount: 10_011,
        mode: "neft",
      });
      const pending = (await create(transfer(slow))).body;
      expect(pending).toMatchObject({ state: "pending", amount: slow.total });
      const final = await eventually(
        (signal) => find(pending.clientRef, signal),
        (tx) => tx.state === "success",
      );
      expect(final.result).toMatchObject({ bankRef: final.partnerRef });
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body).toMatchObject({
        balance: 10_000_000 - slow.total,
        held: 0,
      });
      expect((await call(`/v1/dmt/senders/${number}`, 200, dmtSenderSchema)).body.limits.used).toBe(
        10_011,
      );

      const late = await quote({
        senderMobile: number,
        kind: "transfer",
        amount: 5000,
        mode: "neft",
      });
      expect(
        (
          await create({
            ...transfer(late),
            deadline: new Date(Date.now() - 60_000).toISOString(),
          })
        ).body,
      ).toMatchObject({ state: "failed", reason: { code: "DEADLINE_EXCEEDED" } });
    }, 60_000);
  });
});
