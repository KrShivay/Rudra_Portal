import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import {
  decodeCursor,
  encodeCursor,
  requestHash,
  selectScenario,
} from "../src/core/simulator/helpers.js";
import { aadhaarValid, bcTransferFee, maskAadhaar } from "../src/core/contract/bc.js";
import {
  bbpsFetchSchema,
  bbpsQuoteSchema,
  createTransactionSchema,
  transactionSchema,
  type CreateTransaction,
} from "../src/core/contract/schemas.js";

describe("simulator helpers", () => {
  it("parses the example and rejects production without exposing credentials", () => {
    const env = parseEnv(readFileSync(".env.simulator.example", "utf8"));
    expect(loadSimulatorConfig(env).SIM_AUTO_WALLETS).toBe(true);
    expect(() => loadSimulatorConfig({ ...env, DEPLOY_ENV: "production" })).toThrow("DEPLOY_ENV");
    expect(() => loadSimulatorConfig({ ...env, SIM_DATABASE_URL: "secret" })).toThrow(
      "SIM_DATABASE_URL",
    );
  });
  it("matches the newest rule before amount triggers", () => {
    expect(
      selectScenario(
        [{ scenario: "failure", pendingMs: 0, latencyMs: 0 }],
        "agent",
        "recharge",
        111,
      ).scenario,
    ).toBe("failure");
    expect(selectScenario([], "agent", "recharge", 116)).toMatchObject({
      scenario: "timeout",
      latencyMs: 15000,
    });
    expect(selectScenario([], "agent", "recharge", 100).scenario).toBe("success");
  });
  it("round trips and validates statement cursors", () => {
    const value: [string, string] = ["2026-01-01T00:00:00.000Z", "123"];
    expect(decodeCursor(encodeCursor(...value))).toEqual(value);
    expect(() => decodeCursor("bad")).toThrow("Invalid cursor");
  });
  it("hashes nested keys canonically and ignores deadlines", () => {
    const input: Extract<CreateTransaction, { service: "settlement" }> = {
      clientRef: "00000000-0000-4000-8000-000000000001",
      agentId: "00000000-0000-4000-8000-000000000002",
      service: "settlement",
      amount: 354,
      deadline: "2026-01-01T00:00:00.000Z",
      details: { kind: "verify", account: { accountNumber: "123456789042", ifsc: "FICT0000001" } },
    };
    expect(requestHash(input)).toBe(
      requestHash({
        ...input,
        deadline: "2027-01-01T00:00:00.000Z",
        details: {
          account: { ifsc: "FICT0000001", accountNumber: "123456789042" },
          kind: "verify",
        },
      }),
    );
    expect(requestHash(input)).not.toBe(requestHash({ ...input, amount: 355 }));
  });
});

describe("simulator HTTP without a database connection", () => {
  it("quotes category fees and payer requirements and returns only masked card details", async () => {
    const { buildSimulator } = await import("../src/core/simulator/app.js");
    const { createSimulatorStore } = await import("../src/core/simulator/store.js");
    const config = loadSimulatorConfig({
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
      SIM_RESOLVE_INTERVAL_MS: "600000",
    });
    const store = createSimulatorStore(config);
    const sql = Object.assign(
      vi.fn(async () => []),
      { json: (value: object) => value },
    );
    const app = await buildSimulator(config, {
      store: { ...store, sql: sql as unknown as typeof store.sql },
    });
    const params = { accountNumber: "1234567890" };
    try {
      for (const [billerId, billAmount, fee, payerRequired] of [
        ["meadow-energy", 49_999, 500, false],
        ["meadow-energy", 50_000, 700, true],
        ["spruce-fibre", 50_000, 0, true],
      ] as const) {
        const quoted = await app.inject({
          method: "POST",
          url: "/v1/bbps/payments/quote",
          payload: {
            agentId: "00000000-0000-4000-8000-000000000001",
            billerId,
            params,
            billAmount,
          },
        });
        expect(quoted.statusCode).toBe(200);
        expect(bbpsQuoteSchema.parse(quoted.json())).toMatchObject({
          billAmount,
          fee,
          total: billAmount + fee,
          payerRequired,
        });
      }
      const fetched = await app.inject({
        method: "POST",
        url: "/v1/bbps/bills/fetch",
        payload: { billerId: "cedar-card", params },
      });
      expect(fetched.statusCode).toBe(200);
      expect(bbpsFetchSchema.parse(fetched.json()).card).toEqual({
        last4: "7890",
        network: "visa",
      });
      expect(fetched.body).not.toContain(params.accountNumber);
      expect(JSON.stringify(sql.mock.calls)).not.toContain(params.accountNumber);
    } finally {
      await app.close();
    }
  });

  it("returns request IDs on credit and reconciliation validation errors", async () => {
    const { buildSimulator } = await import("../src/core/simulator/app.js");
    const app = await buildSimulator(
      loadSimulatorConfig({
        NODE_ENV: "test",
        DEPLOY_ENV: "test",
        LOG_LEVEL: "silent",
        SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
      }),
    );
    const id = "00000000-0000-4000-8000-000000000001";
    const headers = { "x-request-id": "credit-id", "idempotency-key": id };
    try {
      const requests = [
        app.inject({
          method: "POST",
          url: "/v1/transactions",
          headers,
          payload: {
            clientRef: id,
            agentId: id,
            service: "credit",
            amount: 100,
            deadline: "2026-01-01T00:00:00Z",
            details: { accountRef: "bank-1", mode: "neft", depositDate: "2026-01-01" },
          },
        }),
        app.inject({
          method: "POST",
          url: `/v1/transactions/${id}/decision`,
          headers,
          payload: { decision: "reject", decidedBy: id },
        }),
        app.inject({ method: "GET", url: "/v1/transactions?service=credit", headers }),
      ];
      for (const response of await Promise.all(requests)) {
        expect(response.statusCode).toBe(422);
        expect(response.headers["content-type"]).toContain("application/problem+json");
        expect(response.headers["x-request-id"]).toBe("credit-id");
        expect(response.json()).toMatchObject({ code: "VALIDATION_ERROR", requestId: "credit-id" });
      }
    } finally {
      await app.close();
    }
  });

  it.each([
    simulatorControlPaths.aepsAgentAuthReset,
    simulatorControlPaths.settlementAccountsBackdate,
    simulatorControlPaths.settlementAccountsReset,
  ])("validates agent IDs for %s", async (url) => {
    const { buildSimulator } = await import("../src/core/simulator/app.js");
    const app = await buildSimulator(
      loadSimulatorConfig({
        DEPLOY_ENV: "test",
        LOG_LEVEL: "silent",
        SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
        SIM_RESOLVE_INTERVAL_MS: "600000",
      }),
    );
    try {
      for (const agentIds of [[], ["not-a-uuid"]]) {
        const response = await app.inject({
          method: "POST",
          url,
          payload: { agentIds },
        });
        expect(response.statusCode).toBe(422);
      }
    } finally {
      await app.close();
    }
  });

  it.each([
    simulatorControlPaths.reset,
    simulatorControlPaths.aepsAgentAuthReset,
    simulatorControlPaths.settlementAccountsBackdate,
    simulatorControlPaths.settlementAccountsReset,
  ])("rejects production control route %s and echoes request IDs", async (url) => {
    const { buildSimulator } = await import("../src/core/simulator/app.js");
    const { simulatorConfigSchema } = await import("../src/core/simulator/config.js");
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
      DEPLOY_ENV: "production",
      LOG_LEVEL: "silent",
    });
    const app = await buildSimulator(config);
    try {
      const response = await app.inject({
        method: "POST",
        url,
        headers: { "x-request-id": "test-id" },
      });
      expect(response.statusCode).toBe(404);
      expect(response.headers["x-request-id"]).toBe("test-id");
      expect(response.json()).toMatchObject({ code: "NOT_FOUND", requestId: "test-id" });
      expect((await app.inject({ method: "GET", url: "/healthz" })).json()).toEqual({
        status: "ok",
      });
    } finally {
      await app.close();
    }
  });
});

describe("recharge contract", () => {
  const input = {
    clientRef: "00000000-0000-4000-8000-000000000001",
    agentId: "00000000-0000-4000-8000-000000000002",
    service: "recharge",
    deadline: "2026-01-01T00:00:00Z",
    amount: 100,
  };
  it.each([
    [
      {
        kind: "prepaid",
        operatorCode: "FICTIONAL",
        circleCode: "DL",
        number: "9876543210",
        planId: "plan",
      },
      true,
    ],
    [{ kind: "prepaid", operatorCode: "FICTIONAL", number: "9876543210" }, false],
    [{ kind: "postpaid", operatorCode: "SAMPLE", number: "9876543210" }, true],
    [{ kind: "postpaid", operatorCode: "SAMPLE", number: "9876543210", planId: "plan" }, false],
    [{ kind: "dth", operatorCode: "DEMO_DTH", number: "ABC123" }, true],
    [{ kind: "dth", operatorCode: "demo", number: "ABC123" }, false],
    [{ kind: "dth", operatorCode: "DEMO_DTH", number: "123" }, false],
    [{ kind: "prepaid", operatorCode: "FICTIONAL", circleCode: "DL", number: "5876543210" }, false],
    [{ kind: "dth", operatorCode: "DEMO_DTH", number: "ABC123", extra: 1 }, false],
  ])("validates recharge details %j", (details, valid) => {
    expect(createTransactionSchema.safeParse({ ...input, details }).success).toBe(valid);
  });

  it("requires an operator reference on a successful recharge", () => {
    const view = {
      ...input,
      id: "core-recharge",
      state: "success",
      reason: null,
      partnerRef: "OP1234",
      createdAt: input.deadline,
      updatedAt: input.deadline,
      completedAt: input.deadline,
      reversedAt: null,
    };
    expect(transactionSchema.safeParse({ ...view, result: null }).success).toBe(false);
    expect(
      transactionSchema.safeParse({ ...view, result: { operatorRef: "OP1234" } }).success,
    ).toBe(true);
  });

  it("serves a consistent catalogue and deterministic lookup without a database", async () => {
    const { buildSimulator } = await import("../src/core/simulator/app.js");
    const app = await buildSimulator(
      loadSimulatorConfig({
        DEPLOY_ENV: "test",
        LOG_LEVEL: "silent",
        SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
      }),
    );
    try {
      const get = (path: string) => app.inject("/v1/recharge/" + path);
      const lookup = await get("lookup?number=9876543210");
      const { operatorCode, circleCode } = lookup.json();
      expect(lookup.statusCode).toBe(200);
      expect((await get("lookup?number=9876543210")).json()).toEqual(lookup.json());
      expect((await get("lookup?number=6000000000")).json()).toMatchObject({ code: "NOT_FOUND" });
      expect((await get("lookup?number=1")).statusCode).toBe(422);
      for (const kind of ["prepaid", "postpaid", "dth"]) {
        const response = await get(`operators?kind=${kind}`);
        expect(response.statusCode).toBe(200);
        expect(response.json().items).toHaveLength(3);
        if (kind !== "dth")
          expect(response.json().items).toContainEqual(
            expect.objectContaining({ code: operatorCode, kind }),
          );
      }
      expect((await get("circles")).json().items).toContainEqual(
        expect.objectContaining({ code: circleCode }),
      );
      const plans = await get(`plans?operatorCode=${operatorCode}&circleCode=${circleCode}`);
      expect(plans.statusCode).toBe(200);
      expect(plans.json().items).toHaveLength(10);
      expect(
        new Set(plans.json().items.map((plan: { category: string }) => plan.category)).size,
      ).toBe(4);
    } finally {
      await app.close();
    }
  });
});

describe("BC rules", () => {
  it("checks the Aadhaar Verhoeff digit and masks all but the last four digits", () => {
    expect(aadhaarValid("234567890124")).toBe(true);
    expect(aadhaarValid("234567890125")).toBe(false);
    expect(aadhaarValid("23456789012")).toBe(false);
    expect(maskAadhaar("234567890124")).toBe("XXXXXXXX0124");
  });
  it("charges Rs 10 plus 1% for a transfer, between Rs 10 and Rs 50", () => {
    expect(bcTransferFee(100)).toBe(1001);
    expect(bcTransferFee(100_000)).toBe(2000);
    expect(bcTransferFee(9_000_000)).toBe(5000);
  });
});
