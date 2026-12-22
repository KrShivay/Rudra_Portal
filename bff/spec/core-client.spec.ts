import { Registry } from "prom-client";
import { describe, expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { createCoreMetrics } from "../src/core/metrics.js";
import { testConfig } from "./helpers.js";

const agent = "00000000-0000-4000-8000-000000000001";
const context = { requestId: "request-1", traceparent: "trace-1" };
const timestamp = "2026-01-01T00:00:00Z";
const wallet = {
  agentId: agent,
  currency: "INR",
  balance: 100,
  held: 0,
  available: 100,
  asOf: timestamp,
};
const input = {
  clientRef: agent,
  agentId: agent,
  service: "recharge" as const,
  amount: 100,
  deadline: timestamp,
  details: {},
};
const transaction = {
  id: "core-id",
  ...input,
  state: "pending",
  reason: null,
  partnerRef: null,
  result: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: null,
  reversedAt: null,
};
const problem = (status: number, code = "INTERNAL_ERROR") => ({
  type: "about:blank",
  title: "Error",
  status,
  code,
  detail: "error",
  requestId: "request-1",
});
const response = (data: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), { status, headers });
const client = (fetcher: typeof fetch, overrides = {}) =>
  createHttpCoreClient(
    { ...testConfig(), CORE_BREAKER_VOLUME: 100, ...overrides },
    { fetch: fetcher },
  );

describe("HTTP Core client", () => {
  it("lists, adds, quotes and deletes settlement accounts for the requested agent", async () => {
    const id = "00000000-0000-4000-8000-000000000002";
    const add = {
      agentId: agent,
      accountNumber: "123456789042",
      ifsc: "FICT0000001",
      verificationRef: "verify-1",
      holderName: "Fictional Agent",
      otpVerified: false,
    };
    const account = {
      id,
      ifsc: add.ifsc,
      bankName: "Fictional Bank",
      accountMasked: "XXXXXX9042",
      holderName: "ASHA FICTIONAL",
      status: "active",
      addedAt: timestamp,
      payoutAllowedAt: "2026-01-02T00:00:00Z",
      deletedAt: null,
    };
    const payout = {
      agentId: agent,
      kind: "payout",
      accountId: id,
      amount: 10_000,
      mode: "neft",
    } as const;
    const quote = {
      quoteRef: "quote-1",
      amount: 10_000,
      fee: 300,
      gst: 54,
      total: 10_354,
      expiresAt: timestamp,
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ items: [account] }))
      .mockResolvedValueOnce(response(account, 201))
      .mockResolvedValueOnce(response(quote))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(response(problem(404, "ACCOUNT_NOT_FOUND"), 404));
    const api = client(fetcher);
    await expect(api.listSettlementAccounts(agent, context)).resolves.toEqual({ items: [account] });
    await expect(api.addSettlementAccount(add, context)).resolves.toEqual(account);
    await expect(api.quoteSettlement(payout, context)).resolves.toEqual(quote);
    await expect(api.deleteSettlementAccount(id, agent, context)).resolves.toBeUndefined();
    await expect(api.deleteSettlementAccount(id, agent, context)).rejects.toMatchObject({
      status: 404,
      code: "ACCOUNT_NOT_FOUND",
    });
    expect(
      fetcher.mock.calls.map(([url, init]) => {
        const { pathname, search } = new URL(String(url));
        return [init?.method, pathname + search, init?.body && JSON.parse(String(init.body))];
      }),
    ).toEqual([
      ["GET", `/v1/settlement/accounts?agentId=${agent}`, undefined],
      ["POST", "/v1/settlement/accounts", add],
      ["POST", "/v1/settlement/quote", payout],
      ["DELETE", `/v1/settlement/accounts/${id}?agentId=${agent}`, undefined],
      ["DELETE", `/v1/settlement/accounts/${id}?agentId=${agent}`, undefined],
    ]);
  });

  it("builds encoded URLs, query defaults and propagates headers", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ items: [], nextCursor: null }));
    const api = client(fetcher);
    await api.getStatement(
      agent,
      { from: timestamp, to: timestamp, cursor: "a/b +", limit: 20 },
      context,
    );
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain("cursor=a%2Fb+%2B");
    expect(init?.headers).toMatchObject({
      "x-request-id": "request-1",
      traceparent: "trace-1",
      accept: "application/json",
    });
    fetcher.mockResolvedValueOnce(response(transaction));
    await api.getTransaction("a/b ?", context);
    expect(String(fetcher.mock.calls[1]![0])).toContain("a%2Fb%20%3F");
  });
  it("sends the agent fix on writes only", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(transaction, 201))
      .mockResolvedValueOnce(response(wallet));
    const api = client(fetcher);
    const geo = {
      latitude: 19,
      longitude: 73,
      accuracyM: 10,
      fixAt: timestamp,
      precision: "precise" as const,
      mock: false,
    };
    await api.createTransaction(input, { ...context, geo });
    await api.getWallet(agent, { ...context, geo });
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("x-agent-geo")).toBe(
      JSON.stringify(geo),
    );
    expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).has("x-agent-geo")).toBe(false);
  });
  it("sends idempotent POST and interprets replay statuses", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(transaction, 201))
      .mockResolvedValueOnce(response(transaction, 200));
    const api = client(fetcher);
    expect((await api.createTransaction(input, context)).replayed).toBe(false);
    expect((await api.createTransaction(input, context)).replayed).toBe(true);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({
      method: "POST",
      headers: { "idempotency-key": agent, "content-type": "application/json" },
      body: JSON.stringify(input),
    });
  });
  it("posts a credit decision as JSON and maps decision conflicts", async () => {
    const decided = { ...transaction, service: "credit", state: "success", completedAt: timestamp };
    const body = { decision: "approve", decidedBy: agent, note: "Verified" } as const;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(decided))
      .mockResolvedValueOnce(response(problem(409, "ALREADY_DECIDED"), 409));
    const observe = vi.fn();
    const api = createHttpCoreClient(testConfig(), {
      fetch: fetcher,
      metrics: { observe, reject: vi.fn(), breaker: vi.fn() },
    });
    expect(await api.decideTransaction("a/b ?", body, context)).toMatchObject({
      service: "credit",
      state: "success",
    });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(new URL(String(url)).pathname).toBe("/v1/transactions/a%2Fb%20%3F/decision");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": context.requestId },
      body: JSON.stringify(body),
    });
    expect(init?.headers).not.toHaveProperty("idempotency-key");
    expect(observe).toHaveBeenCalledWith(
      "decideTransaction",
      "credit",
      "success",
      expect.any(Number),
    );
    await expect(api.decideTransaction("core-id", body, context)).rejects.toMatchObject({
      status: 409,
      code: "ALREADY_DECIDED",
    });
  });
  it("calls the AePS catalogue and agent authentication operations", async () => {
    const pid = {
      pidData: "<Resp qScore='40'/>",
      deviceInfo: { dpId: "d", rdsId: "r", mi: "m", dc: "c" },
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ items: [{ iin: "900001", name: "Acorn Bank" }] }))
      .mockResolvedValueOnce(response({ authenticated: false, validUntil: null }))
      .mockResolvedValueOnce(response({ validUntil: timestamp }))
      .mockResolvedValueOnce(response(problem(422, "AGENT_AUTH_FAILED"), 422))
      .mockResolvedValueOnce(response(problem(409, "AGENT_AUTH_REQUIRED"), 409));
    const observe = vi.fn();
    const api = createHttpCoreClient(testConfig(), {
      fetch: fetcher,
      metrics: { observe, reject: vi.fn(), breaker: vi.fn() },
    });
    await expect(api.listAepsBanks(context)).resolves.toEqual({
      items: [{ iin: "900001", name: "Acorn Bank" }],
    });
    await expect(api.getAepsAuthentication(agent, context)).resolves.toEqual({
      authenticated: false,
      validUntil: null,
    });
    await expect(api.authenticateAepsAgent(agent, pid, context)).resolves.toEqual({
      validUntil: timestamp,
    });
    await expect(api.authenticateAepsAgent(agent, pid, context)).rejects.toMatchObject({
      status: 422,
      code: "AGENT_AUTH_FAILED",
    });
    await expect(
      api.createTransaction(
        {
          ...input,
          service: "aeps",
          amount: 0,
          details: {
            ...pid,
            kind: "balance",
            aadhaar: "234567890124",
            iin: "900001",
            customerMobile: "9876543210",
            consent: true,
          },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 409, code: "AGENT_AUTH_REQUIRED" });
    expect(
      fetcher.mock.calls
        .slice(0, 3)
        .map(([url, init]) => [init?.method, new URL(String(url)).pathname]),
    ).toEqual([
      ["GET", "/v1/aeps/banks"],
      ["GET", `/v1/aeps/agents/${agent}/authentication`],
      ["POST", `/v1/aeps/agents/${agent}/authenticate`],
    ]);
    expect(fetcher.mock.calls[2]![1]?.body).toBe(JSON.stringify(pid));
    expect(observe).toHaveBeenCalledWith(
      "authenticateAepsAgent",
      "aeps",
      "success",
      expect.any(Number),
    );
  });
  it("calls the BC operations with encoded paths, JSON bodies and the bc metrics key", async () => {
    const sender = {
      mobile: "9876543210",
      name: "Asha Rao",
      status: "active",
      kyc: "verified",
      aadhaarMasked: "XXXXXXXX1234",
      limits: { monthly: 100, used: 10, available: 90 },
    };
    const beneficiary = {
      id: agent,
      name: "Ravi",
      bankName: "Fictional Bank",
      ifsc: "FICT0000001",
      accountMasked: "XXXXXXXX9012",
      verified: false,
      verifiedName: null,
    };
    const quote = { quoteRef: "q1", amount: 0, fee: 300, total: 300, expiresAt: timestamp };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(sender))
      .mockResolvedValueOnce(response({ otpRef: "o1" }, 201))
      .mockResolvedValueOnce(response(sender))
      .mockResolvedValueOnce(response({ kycRef: "k1" }))
      .mockResolvedValueOnce(response(sender))
      .mockResolvedValueOnce(response(sender))
      .mockResolvedValueOnce(response({ items: [beneficiary] }))
      .mockResolvedValueOnce(response(beneficiary, 201))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        response({ ifsc: "FICT0000001", bank: "Fictional Bank", branch: "Main" }),
      )
      .mockResolvedValueOnce(response(quote));
    const observe = vi.fn();
    const api = createHttpCoreClient(testConfig(), {
      fetch: fetcher,
      metrics: { observe, reject: vi.fn(), breaker: vi.fn() },
    });
    const mobile = "9876543210";
    const aadhaar = "234567890124";
    await api.getDmtSender(mobile, context);
    await api.registerDmtSender({ agentId: agent, mobile, name: "Asha Rao" }, context);
    await api.verifyDmtSender(mobile, { otpRef: "o1", otp: "123456" }, context);
    await api.startDmtKycOtp(mobile, { aadhaar, consent: true }, context);
    await api.verifyDmtKycOtp(mobile, { kycRef: "k1", otp: "123456" }, context);
    const pid = { aadhaar, consent: true, pidData: "<Resp qScore='80'/>" } as const;
    await api.submitDmtKycBiometric(
      mobile,
      { ...pid, deviceInfo: { dpId: "d", rdsId: "r", mi: "m", dc: "c" } },
      context,
    );
    expect(await api.listDmtBeneficiaries(mobile, context)).toEqual({ items: [beneficiary] });
    await api.addDmtBeneficiary(
      mobile,
      { name: "Ravi", accountNumber: "123456789012", ifsc: "FICT0000001" },
      context,
    );
    await expect(api.deleteDmtBeneficiary(agent, context)).resolves.toBeUndefined();
    expect((await api.lookupDmtIfsc("FICT0000001", context)).bank).toBe("Fictional Bank");
    expect(await api.quoteDmt({ senderMobile: mobile, kind: "verify" }, context)).toEqual(quote);
    const calls = fetcher.mock.calls.map(([url, init]) => [
      init?.method,
      new URL(String(url)).pathname,
    ]);
    expect(calls).toEqual([
      ["GET", "/v1/dmt/senders/9876543210"],
      ["POST", "/v1/dmt/senders"],
      ["POST", "/v1/dmt/senders/9876543210/verify"],
      ["POST", "/v1/dmt/senders/9876543210/kyc/otp"],
      ["POST", "/v1/dmt/senders/9876543210/kyc/otp/verify"],
      ["POST", "/v1/dmt/senders/9876543210/kyc/biometric"],
      ["GET", "/v1/dmt/senders/9876543210/beneficiaries"],
      ["POST", "/v1/dmt/senders/9876543210/beneficiaries"],
      ["DELETE", `/v1/dmt/beneficiaries/${agent}`],
      ["GET", "/v1/dmt/ifsc/FICT0000001"],
      ["POST", "/v1/dmt/quote"],
    ]);
    expect(fetcher.mock.calls[8]![1]?.body).toBeUndefined();
    expect(fetcher.mock.calls[1]![1]?.headers).not.toHaveProperty("idempotency-key");
    expect(observe).toHaveBeenCalledWith("quoteDmt", "bc", "success", expect.any(Number));
  });
  it("maps BC problems and rejects invalid BC bodies before sending", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(problem(404, "SENDER_NOT_FOUND"), 404))
      .mockResolvedValueOnce(response(problem(422, "OTP_INVALID"), 422))
      .mockResolvedValueOnce(response(problem(404, "BENEFICIARY_NOT_FOUND"), 404))
      .mockResolvedValueOnce(response({ invalid: true }));
    const api = client(fetcher);
    await expect(api.getDmtSender("9876543210", context)).rejects.toMatchObject({
      status: 404,
      code: "SENDER_NOT_FOUND",
    });
    await expect(
      api.verifyDmtSender("9876543210", { otpRef: "o1", otp: "000000" }, context),
    ).rejects.toMatchObject({ status: 422, code: "OTP_INVALID" });
    await expect(api.deleteDmtBeneficiary(agent, context)).rejects.toMatchObject({
      code: "BENEFICIARY_NOT_FOUND",
    });
    await expect(api.getDmtSender("9876543210", context)).rejects.toMatchObject({
      reason: "invalid_response",
    });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
  it("lists transactions with an encoded cursor and limit default and maps invalid windows", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ items: [], nextCursor: "next" }))
      .mockResolvedValueOnce(response(problem(422, "VALIDATION_ERROR"), 422));
    const api = client(fetcher);
    const query = {
      service: "credit",
      updatedFrom: timestamp,
      updatedTo: timestamp,
      cursor: "a/b +",
    } as const;
    expect(await api.listTransactions(query, context)).toEqual({ items: [], nextCursor: "next" });
    const [url, init] = fetcher.mock.calls[0]!;
    const parsed = new URL(String(url));
    expect(parsed.pathname).toBe("/v1/transactions");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({ ...query, limit: "100" });
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    await expect(api.listTransactions(query, context)).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
    });
  });
  it("maps missing lookup, problems, 503 and invalid bodies", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(problem(404, "TRANSACTION_NOT_FOUND"), 404))
      .mockResolvedValueOnce(response(problem(409, "IDEMPOTENCY_CONFLICT"), 409))
      .mockResolvedValueOnce(
        response(problem(503, "SERVICE_UNAVAILABLE"), 503, { "retry-after": "2" }),
      )
      .mockResolvedValueOnce(response({ invalid: true }));
    const api = client(fetcher);
    expect(await api.findTransaction(agent, context)).toBeNull();
    await expect(api.createTransaction(input, context)).rejects.toMatchObject({
      status: 409,
      code: "IDEMPOTENCY_CONFLICT",
    });
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({
      reason: "upstream_503",
      retryAfterSeconds: 2,
    });
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({
      reason: "invalid_response",
    });
  });
  it.each(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"])(
    "maps %s and retries GET once",
    async (code) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockRejectedValueOnce(new Error("failed", { cause: { code } }))
        .mockResolvedValueOnce(response(wallet));
      expect(await client(fetcher).getWallet(agent, context)).toEqual(wallet);
      expect(fetcher).toHaveBeenCalledTimes(2);
      const post = vi
        .fn<typeof fetch>()
        .mockRejectedValue(new Error("failed", { cause: { code } }));
      await expect(client(post).createTransaction(input, context)).rejects.toMatchObject({
        reason: "connect_failed",
      });
      expect(post).toHaveBeenCalledTimes(1);
    },
  );
  it("retries short 503 once, maps network errors, and never retries POST", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(problem(503), 503, { "retry-after": "1" }))
      .mockResolvedValueOnce(response(wallet));
    await expect(client(fetcher).getWallet(agent, context)).resolves.toEqual(wallet);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const failed = vi.fn<typeof fetch>().mockRejectedValue(new Error("reset"));
    await expect(client(failed).createTransaction(input, context)).rejects.toMatchObject({
      reason: "network",
    });
    expect(failed).toHaveBeenCalledTimes(1);
  });
  it("distinguishes timeout from caller cancellation", async () => {
    const fetcher: typeof fetch = async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      });
    const api = client(fetcher, { CORE_TIMEOUT_MS: 10 });
    await expect(api.createTransaction(input, context)).rejects.toMatchObject({
      reason: "timeout",
    });
    const controller = new AbortController();
    const pending = api.createTransaction(input, { ...context, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
  it("maps malformed JSON and valid server errors without retry", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("not json", { status: 502 }))
      .mockResolvedValueOnce(response(problem(500), 500));
    const api = client(fetcher);
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({
      reason: "invalid_response",
    });
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({
      status: 500,
      code: "INTERNAL_ERROR",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("opens the circuit after a failure and closes after one successful trial", async () => {
    let now = 0;
    const registry = new Registry();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("reset"))
      .mockResolvedValueOnce(response(wallet));
    const api = createHttpCoreClient(
      { ...testConfig(), CORE_BREAKER_VOLUME: 1, CORE_BREAKER_RESET_MS: 1000 },
      { fetch: fetcher, now: () => now, metrics: createCoreMetrics(registry) },
    );
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({ reason: "network" });
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({
      reason: "circuit_open",
      retryAfterSeconds: 1,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await registry.metrics()).toContain('bff_core_breaker_open{key="wallet"} 1');
    now = 1000;
    await expect(api.getWallet(agent, context)).resolves.toEqual(wallet);
    expect(await registry.metrics()).toContain('bff_core_breaker_open{key="wallet"} 0');
  });
  it("does not retry a POST on 503 or a GET when the circuit opens", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => response(problem(503), 503));
    const api = createHttpCoreClient(
      { ...testConfig(), CORE_BREAKER_VOLUME: 1 },
      { fetch: fetcher },
    );
    await expect(api.createTransaction(input, context)).rejects.toMatchObject({
      reason: "upstream_503",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({ reason: "circuit_open" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("enforces bulkhead and records bounded labels", async () => {
    const registry = new Registry();
    let resolve!: (response: Response) => void;
    const fetcher: typeof fetch = async () =>
      new Promise((done) => {
        resolve = done;
      });
    const api = createHttpCoreClient(
      { ...testConfig(), CORE_BULKHEAD_LIMIT: 1 },
      { fetch: fetcher, metrics: createCoreMetrics(registry) },
    );
    const pending = api.getWallet(agent, context);
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({ reason: "bulkhead_full" });
    resolve(response(wallet));
    await pending;
    const metrics = await registry.metrics();
    expect(metrics).toContain('operation="getWallet",key="wallet",outcome="success"');
    expect(metrics).toContain('key="wallet",reason="bulkhead_full"');
    expect(metrics).not.toContain(agent);
    await api.close();
    await expect(api.getWallet(agent, context)).rejects.toMatchObject({ reason: "connect_failed" });
  });
  it("logs one info line per Core call with retry count and warn with problem code on failure", async () => {
    const info = vi.fn();
    const warn = vi.fn();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ items: [], nextCursor: null }))
      .mockRejectedValueOnce(new Error("failed", { cause: { code: "ECONNREFUSED" } }))
      .mockResolvedValueOnce(response(wallet))
      .mockResolvedValueOnce(
        response(
          { ...problem(409, "IDEMPOTENCY_CONFLICT"), reason: "CORE_PAYMENT_REPLAY_MISMATCH" },
          409,
        ),
      );
    const api = createHttpCoreClient(testConfig(), {
      fetch: fetcher,
      logger: { info, warn },
    });

    await api.getStatement(
      agent,
      { from: timestamp, to: timestamp, cursor: "secret-cursor", limit: 20 },
      context,
    );
    await api.getWallet(agent, context);
    await expect(api.createTransaction(input, context)).rejects.toMatchObject({
      status: 409,
      code: "IDEMPOTENCY_CONFLICT",
      reason: "CORE_PAYMENT_REPLAY_MISMATCH",
    });

    expect(info).toHaveBeenCalledTimes(2);
    expect(info).toHaveBeenNthCalledWith(
      1,
      {
        method: "GET",
        route: "/v1/agents/:agentId/statement",
        status: 200,
        ms: expect.any(Number),
        requestId: context.requestId,
        retries: 0,
      },
      "Core call completed",
    );
    expect(info).toHaveBeenNthCalledWith(
      2,
      {
        method: "GET",
        route: "/v1/agents/:agentId/wallet",
        status: 200,
        ms: expect.any(Number),
        requestId: context.requestId,
        retries: 1,
      },
      "Core call completed",
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      {
        method: "POST",
        route: "/v1/transactions",
        status: 409,
        ms: expect.any(Number),
        requestId: context.requestId,
        retries: 0,
        code: "IDEMPOTENCY_CONFLICT",
        reason: "CORE_PAYMENT_REPLAY_MISMATCH",
      },
      "Core call failed",
    );
    const serialized = JSON.stringify([...info.mock.calls, ...warn.mock.calls]);
    expect(serialized).not.toContain(agent);
    expect(serialized).not.toContain("secret-cursor");
    expect(serialized).not.toContain("recharge");
  });

  it("normalizes explicit UTC/IST timestamp offsets to Z on 2xx and problem responses", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({
          ...wallet,
          asOf: "2026-01-01T05:30:00+05:30",
        }),
      )
      .mockResolvedValueOnce(
        response({
          ...transaction,
          createdAt: "2026-01-01T00:00:00+00:00",
          updatedAt: "2026-01-01T05:30:00.250+05:30",
        }),
      )
      .mockResolvedValueOnce(
        response(
          {
            ...problem(409, "ACCOUNT_NOT_READY"),
            availableAt: "2026-01-02T05:30:00+05:30",
          },
          409,
        ),
      );
    const api = client(fetcher);
    await expect(api.getWallet(agent, context)).resolves.toMatchObject({
      asOf: "2026-01-01T00:00:00.000Z",
    });
    await expect(api.getTransaction("core-id", context)).resolves.toMatchObject({
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.250Z",
    });
    await expect(
      api.quoteSettlement(
        {
          agentId: agent,
          kind: "payout",
          accountId: "00000000-0000-4000-8000-000000000002",
          amount: 10_000,
          mode: "neft",
        },
        context,
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "ACCOUNT_NOT_READY",
      availableAt: "2026-01-02T00:00:00.000Z",
    });
  });

  it("accepts documented and undocumented failure reasons on cms, insurance and network", async () => {
    const id = "00000000-0000-4000-8000-000000000002";
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({
          id,
          billerId: "biller_1",
          billerName: "Biller One",
          reference: "REF-1",
          amount: 10_000,
          fee: 0,
          total: 10_000,
          status: "failed",
          reason: "PARTNER_TIMEOUT",
          providerRef: null,
          createdAt: timestamp,
          completedAt: timestamp,
        }),
      )
      .mockResolvedValueOnce(
        response({
          id,
          policyNumber: "1234567890",
          amount: 10_000,
          fee: 0,
          total: 10_000,
          status: "failed",
          reason: "DEADLINE_EXCEEDED",
          providerRef: null,
          createdAt: timestamp,
          completedAt: timestamp,
        }),
      )
      .mockResolvedValueOnce(
        response({
          id,
          kind: "credit",
          direction: "sent",
          counterparty: { id, name: "Peer", mobile: "9000000001" },
          amount: 10_000,
          fee: 0,
          total: 10_000,
          remarks: null,
          status: "failed",
          reason: "UPSTREAM_CUSTOM_REASON",
          createdAt: timestamp,
          completedAt: timestamp,
        }),
      );
    const api = client(fetcher);
    await expect(api.getCmsPayment(agent, id, context)).resolves.toMatchObject({
      status: "failed",
      reason: "PARTNER_TIMEOUT",
    });
    await expect(api.getLicPayment(agent, id, context)).resolves.toMatchObject({
      status: "failed",
      reason: "DEADLINE_EXCEEDED",
    });
    await expect(api.getNetworkTransfer(agent, id, context)).resolves.toMatchObject({
      status: "failed",
      reason: "UPSTREAM_CUSTOM_REASON",
    });
  });
});
