import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { describe, expect, it, vi } from "vitest";
import { registerTransactionRoutes } from "../src/modules/transactions/routes.js";
import { idempotencyKeys } from "../src/platform/db-schema.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";
import { memoryRedis } from "./auth-fixture.js";
import { registerResponseSecurityHeaders, registerSecurity } from "../src/platform/security.js";
import { TransactionUnavailableError } from "../src/modules/transactions/service.js";

const agent = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const view = {
  id: agent,
  service: "recharge",
  amount: 1,
  state: "pending",
  reason: null,
  partnerRef: null,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  completedAt: null,
  reversedAt: null,
};
async function setup(security = false) {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, req, reply) => {
    const problem = mapError(error, req.id);
    void reply.code(problem.status).type("application/problem+json").send(problem);
  });
  if (security) await registerSecurity(app, testConfig(), memoryRedis(testConfig()).redis);
  else await app.register(cookie);
  registerResponseSecurityHeaders(app);
  const ready = {
    session: { agentId: agent, state: "active", generation: 0 },
    profile: { required: [], moneyBlockedUntil: null },
  };
  const current = vi.fn().mockResolvedValue(ready);
  const verifyTpin = vi.fn().mockResolvedValue(undefined);
  const limit = vi.fn().mockResolvedValue(1);
  const entitlement = vi.fn().mockResolvedValue([{ enabled: true }]);
  const create = vi.fn().mockResolvedValue({ transaction: view, replayed: false });
  const get = vi.fn().mockResolvedValue(view);
  const getRefund = vi.fn().mockResolvedValue({ refundReference: "SIM-RF-42" });
  const deps = {
    config: testConfig(),
    factors: { current, verifyTpin },
    redis: { eval: limit, ttl: vi.fn().mockResolvedValue(4) },
    database: {
      db: {
        select: () => ({
          from: (table: unknown) => ({
            where: () => ({
              limit: table === idempotencyKeys ? async () => [] : entitlement,
            }),
          }),
        }),
      },
    },
    sessions: { peek: vi.fn() },
    service: { create, get },
    hub: { close: vi.fn(), open: vi.fn() },
    core: { getRefund },
  };
  await app.register(
    async (api) =>
      registerTransactionRoutes(
        api,
        deps as unknown as Parameters<typeof registerTransactionRoutes>[1],
      ),
    { prefix: "/v1" },
  );
  return { app, deps, current, limit, entitlement, create, get, getRefund, verifyTpin, ready };
}
const headers = { "idempotency-key": agent };
const tpin = "135790";
const payload = {
  service: "recharge",
  amount: 1,
  details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
  tpin,
};
describe("transaction routes", () => {
  it("rejects writes without CSRF headers before reaching the service", async () => {
    const { app, create, current, limit } = await setup(true);
    const response = await app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers,
      payload,
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe("CSRF_INVALID");
    expect(create).not.toHaveBeenCalled();
    // The money quota and session are not touched by a rejected cross-site write.
    expect(current).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
    await app.close();
  });
  it("validates the key and returns new and replay status", async () => {
    const { app, create, limit } = await setup();
    const invalid = await app.inject({ method: "POST", url: "/v1/transactions", payload });
    expect(invalid.statusCode).toBe(422);
    expect(limit).toHaveBeenCalledTimes(1);
    const tooLarge = await app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers,
      payload: { ...payload, details: { value: "x".repeat(17000) } },
    });
    expect(tooLarge.statusCode).toBe(413);
    // Oversized bodies are rejected while parsing, before the money quota is charged.
    expect(limit).toHaveBeenCalledTimes(1);
    const first = await app.inject({ method: "POST", url: "/v1/transactions", headers, payload });
    expect(first.statusCode).toBe(201);
    expect(first.headers["cache-control"]).toBe("no-store");
    create.mockResolvedValueOnce({ transaction: view, replayed: true });
    expect(
      (await app.inject({ method: "POST", url: "/v1/transactions", headers, payload })).statusCode,
    ).toBe(200);
    await app.close();
  });
  it("returns field errors for invalid service details", async () => {
    const { app, create, verifyTpin } = await setup();
    const post = (service: string, details: unknown) =>
      app.inject({
        method: "POST",
        url: "/v1/transactions",
        headers,
        payload: { ...payload, service, details },
      });
    const missing = await post("recharge", undefined);
    expect(missing.statusCode).toBe(422);
    expect(missing.json().fieldErrors).toHaveProperty("details");
    const invalid = await post("recharge", { ...payload.details, kind: "prepaid", number: "123" });
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: {
        "details.number": expect.any(String),
        "details.circleCode": expect.any(String),
      },
    });
    expect(create).not.toHaveBeenCalled();
    expect(verifyTpin).not.toHaveBeenCalled();
    expect((await post("bbps", { anything: 123 })).statusCode).toBe(422);
    expect((await post("bc", { anything: 123 })).statusCode).toBe(422);
    expect((await post("settlement", { anything: 123 })).statusCode).toBe(422);
    expect(create).not.toHaveBeenCalled();
    await app.close();
  });
  it("allows the quoted settlement payout total above the usual cap", async () => {
    const { app, create } = await setup();
    const amount = 100_000_354;
    const post = (body: object) =>
      app.inject({
        method: "POST",
        url: "/v1/transactions",
        headers,
        payload: { ...payload, amount, ...body },
      });
    expect((await post({})).statusCode).toBe(422);
    expect(
      (
        await post({
          service: "settlement",
          details: {
            kind: "verify",
            account: { accountNumber: "123456789012", ifsc: "FICT0000001" },
          },
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await post({
          service: "settlement",
          details: { kind: "payout", accountId: agent, quoteRef: "quote", mode: "neft" },
        })
      ).statusCode,
    ).toBe(201);
    expect(create).toHaveBeenCalledOnce();
    await app.close();
  });
  it("rejects credit requests through the generic create route", async () => {
    const { app, create } = await setup();
    const response = await app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers,
      payload: {
        ...payload,
        service: "credit",
        details: {
          accountRef: "bank-1",
          mode: "neft",
          utr: "EXAMPLE123",
          depositDate: "2026-01-01",
        },
      },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe("VALIDATION_ERROR");
    expect(create).not.toHaveBeenCalled();
    await app.close();
  });
  it("accepts AePS enquiries at zero, keeps TPIN, and maps authentication rejections", async () => {
    const { app, create, entitlement, verifyTpin } = await setup();
    const details = {
      kind: "balance",
      aadhaar: "234567890124",
      iin: "900001",
      customerMobile: "9876543210",
      consent: true,
      pidData: "x".repeat(20_000),
      deviceInfo: { dpId: "d", rdsId: "r", mi: "m", dc: "c" },
    };
    const post = (amount: number, fields = details) =>
      app.inject({
        method: "POST",
        url: "/v1/transactions",
        headers,
        payload: { service: "aeps", details: fields, amount, tpin },
      });
    const badAadhaar = await post(0, { ...details, aadhaar: "234567890125" });
    expect(badAadhaar.statusCode).toBe(422);
    expect(badAadhaar.json().fieldErrors).toHaveProperty(["details.aadhaar"]);
    expect((await post(1)).statusCode).toBe(422);
    expect((await post(0, { ...details, kind: "withdrawal" })).statusCode).toBe(422);
    expect(verifyTpin).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();

    const enquiry = { ...view, service: "aeps", amount: 0 };
    create.mockResolvedValueOnce({ transaction: enquiry, replayed: false });
    expect((await post(0)).statusCode).toBe(201);
    expect(verifyTpin).toHaveBeenCalledWith(expect.anything(), tpin, expect.anything(), agent);
    create.mockResolvedValueOnce({
      transaction: { ...enquiry, state: "failed", reason: { code: "CORE_REJECTED" } },
      replayed: false,
    });
    entitlement
      .mockResolvedValueOnce([{ enabled: true }])
      .mockResolvedValueOnce([{ required: true }]);
    const denied = await post(0);
    expect(denied.statusCode).toBe(409);
    expect(denied.json().code).toBe("AGENT_AUTH_REQUIRED");
    await app.close();
  });
  it("checks session, rate limit, setup, entitlement, cooldown and TPIN in order", async () => {
    const { app, current, limit, entitlement, create, verifyTpin, ready } = await setup();
    const post = () => app.inject({ method: "POST", url: "/v1/transactions", headers, payload });
    current.mockRejectedValueOnce(
      new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "TEST_SESSION_EXPIRED",
      }),
    );
    expect((await post()).statusCode).toBe(401);
    expect(limit).not.toHaveBeenCalled();
    limit.mockResolvedValueOnce(100);
    const rate = await post();
    expect(rate.statusCode).toBe(429);
    expect(rate.headers["retry-after"]).toBe("4");
    for (const [required, code] of [
      [["pin_setup", "tpin_setup"], "SETUP_REQUIRED"],
      [["password_change"], "SETUP_REQUIRED"],
      [["tpin_setup"], "TPIN_SETUP_REQUIRED"],
    ] as const) {
      current.mockResolvedValueOnce({ ...ready, profile: { ...ready.profile, required } });
      const setupError = await post();
      expect(setupError.statusCode).toBe(403);
      expect(setupError.json()).toMatchObject({ code, required });
    }
    expect(entitlement).not.toHaveBeenCalled();
    entitlement.mockResolvedValueOnce([{ enabled: false }]);
    expect((await post()).json().code).toBe("SERVICE_NOT_ENABLED");
    expect(verifyTpin).not.toHaveBeenCalled();
    current.mockResolvedValueOnce({
      ...ready,
      profile: { required: [], moneyBlockedUntil: new Date(Date.now() + 90_000) },
    });
    const cooldown = await post();
    expect(cooldown.statusCode).toBe(403);
    expect(cooldown.json().code).toBe("MONEY_COOLDOWN");
    expect(Number(cooldown.headers["retry-after"])).toBeGreaterThan(85);
    expect(verifyTpin).not.toHaveBeenCalled();
    verifyTpin.mockRejectedValueOnce(
      new ApplicationError(422, "TPIN_INVALID", "Invalid TPIN", {
        reason: "TEST_TPIN_INVALID",
        attemptsLeft: 2,
      }),
    );
    const wrong = await post();
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json()).toMatchObject({ code: "TPIN_INVALID", attemptsLeft: 2 });
    expect(create).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledWith(undefined, true, true);
    await app.close();
  });
  it("verifies the TPIN on every request and keeps it out of the service input", async () => {
    const { app, create, verifyTpin } = await setup();
    create.mockResolvedValueOnce({ transaction: view, replayed: true });
    const replay = await app.inject({ method: "POST", url: "/v1/transactions", headers, payload });
    expect(replay.statusCode).toBe(200);
    expect(verifyTpin).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: agent }),
      tpin,
      expect.objectContaining({ requestId: expect.any(String) }),
      agent,
    );
    expect(JSON.stringify(create.mock.calls)).not.toContain(tpin);
    // A missing TPIN reaches the verifier as undefined (TPIN_REQUIRED); a malformed one is invalid.
    const withoutTpin = {
      service: payload.service,
      amount: payload.amount,
      details: payload.details,
    };
    await app.inject({ method: "POST", url: "/v1/transactions", headers, payload: withoutTpin });
    expect(verifyTpin).toHaveBeenLastCalledWith(
      expect.anything(),
      undefined,
      expect.anything(),
      agent,
    );
    const malformed = await app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers,
      payload: { ...payload, tpin: "12" },
    });
    expect(malformed.json().code).toBe("VALIDATION_ERROR");
    await app.close();
  });
  it("returns retry headers and scopes lookups to the session agent", async () => {
    const { app, create, get } = await setup();
    create.mockRejectedValueOnce(
      new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
        reason: "TEST_REQUEST_IN_PROGRESS",
      }),
    );
    const response = await app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers,
      payload,
    });
    expect(response.headers["retry-after"]).toBe("1");
    create.mockRejectedValueOnce(new TransactionUnavailableError(9));
    const unavailable = await app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers,
      payload,
    });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.headers["retry-after"]).toBe("9");
    get.mockResolvedValueOnce(null);
    const missing = await app.inject(`/v1/transactions/${agent}`);
    expect(missing.statusCode).toBe(404);
    expect(get).toHaveBeenCalledWith(agent, agent);
    await app.close();
  });
  it("returns relatedRefundReference for reversed transactions when available and null otherwise", async () => {
    const { app, get, entitlement, getRefund } = await setup();
    entitlement.mockResolvedValueOnce([{ coreId: "core-rev-1" }]);
    get.mockResolvedValueOnce({ ...view, state: "reversed", reversedAt: "2026-01-01T00:05:00Z" });
    const reversed = await app.inject(`/v1/transactions/${agent}`);
    expect(reversed.statusCode).toBe(200);
    expect(reversed.json().relatedRefundId).toBe("core-rev-1");
    expect(reversed.json().relatedRefundReference).toBe("SIM-RF-42");
    expect(getRefund).toHaveBeenCalledWith(
      agent,
      "core-rev-1",
      expect.objectContaining({ requestId: expect.any(String) }),
    );

    const pending = await app.inject(`/v1/transactions/${agent}`);
    expect(pending.statusCode).toBe(200);
    expect(pending.json().relatedRefundId).toBeNull();
    expect(pending.json().relatedRefundReference).toBeNull();
    await app.close();
  });
});
