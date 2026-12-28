import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoreProblemError, CoreUnavailableError } from "../src/core/contract/client.js";
import { dynamicQrSchema } from "../src/core/contract/upi.js";
import { registerUpiRoutes } from "../src/modules/upi/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { auditLog, idempotencyKeys } from "../src/platform/db-schema.js";
import { requestHash } from "../src/platform/idempotency.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const key = "00000000-0000-4000-8000-0000000000aa";
const now = "2026-11-21T09:00:00.000Z";
const tpin = "135790";
const input = { amount: 100_000, payable: 100_500, customerMobile: "9876543210", consent: true };
const collection = {
  id,
  clientRef: "00000000-0000-4000-8000-0000000000bb",
  customerMobile: "9876543210",
  amount: 100_000,
  fee: 500,
  payable: 100_500,
  commission: 300,
  status: "pending",
  reason: null,
  qrPayload: "upi://pay?pa=sim@simbank&am=1005.00",
  expiresAt: "2026-11-21T09:02:00.000Z",
  utr: null,
  walletCredit: null,
  createdAt: now,
  updatedAt: now,
  paidAt: null,
  completedAt: null,
};
const entitlements = [{ serviceCode: "upi", enabled: true }];

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(
  options: { entitlements?: unknown[]; required?: string[]; stored?: unknown } = {},
) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  const inserted: Array<[unknown, unknown]> = [];
  const tx = {
    insert: (table: unknown) => ({ values: async (v: unknown) => void inserted.push([table, v]) }),
  };
  const deleteKey = vi.fn().mockResolvedValue(undefined);
  const database = {
    db: {
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => (options.stored ? [options.stored] : []) }),
        }),
      }),
      insert: tx.insert,
      update: () => ({ set: () => ({ where: async () => undefined }) }),
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
      delete: () => ({ where: deleteKey }),
    },
  };
  const merchant = dynamicQrSchema.parse(collection);
  const core = {
    getDynamicQr: vi.fn().mockResolvedValue({ ...merchant, status: "success" }),
    createDynamicQr: vi.fn().mockResolvedValue({ collection: merchant, replayed: false }),
    getUpiLimits: vi.fn().mockResolvedValue({
      minAmount: 10_000,
      maxAmount: 500_000,
      step: 10_000,
      dailyMax: 5_000_000,
      dailyUsed: 0,
      quickAmounts: [10_000],
      qrValiditySeconds: 120,
    }),
    quoteUpi: vi.fn().mockResolvedValue({
      amount: 100_000,
      fee: 500,
      payable: 100_500,
      commission: 300,
      walletCredit: 100_800,
      qrValiditySeconds: 120,
    }),
    createUpiCollection: vi.fn().mockResolvedValue({ collection, replayed: false }),
    listUpiCollections: vi.fn().mockResolvedValue({ items: [collection], nextCursor: null }),
    getUpiCollection: vi.fn().mockResolvedValue(collection),
    cancelUpiCollection: vi.fn().mockResolvedValue({ ...collection, status: "cancelled" }),
  };
  const factors = {
    verifyTpin: vi.fn(async (_session, candidate: string | undefined) => {
      if (candidate !== tpin)
        throw new ApplicationError(
          422,
          candidate ? "TPIN_INVALID" : "TPIN_REQUIRED",
          "Enter a valid TPIN",
          { reason: "TEST_ERROR" },
        );
    }),
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: {
        entitlements: options.entitlements ?? entitlements,
        required: options.required ?? [],
      },
    }),
  };
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    ttl: vi.fn().mockResolvedValue(30),
    set: vi.fn().mockResolvedValue("OK"),
  };
  await app.register(
    async (api) =>
      registerUpiRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: testConfig(),
      } as unknown as Parameters<typeof registerUpiRoutes>[1]),
    { prefix: "/portal/upi/v1" },
  );
  return { core, factors, redis, inserted, deleteKey };
}
const headers = { "idempotency-key": key };
const post = (payload: unknown = { ...input, tpin }, h: Record<string, string> = headers) =>
  app.inject({
    method: "POST",
    url: "/portal/upi/v1/collections",
    headers: h,
    payload: payload as object,
  });

describe("UPI routes", () => {
  it("serves limits, quote, list and read without caching", async () => {
    const { core } = await setup();
    const limits = await app.inject("/portal/upi/v1/limits");
    expect([limits.statusCode, limits.headers["cache-control"]]).toEqual([200, "no-store"]);
    expect(core.getUpiLimits).toHaveBeenCalledWith(agentId, expect.anything());
    const quote = await app.inject({
      method: "POST",
      url: "/portal/upi/v1/quote",
      payload: { amount: 100_000, customerMobile: "9876543210" },
    });
    expect([quote.statusCode, quote.json().walletCredit]).toEqual([200, 100_800]);
    const list = await app.inject("/portal/upi/v1/collections?from=2026-11-21&to=2026-11-21");
    expect(list.statusCode).toBe(200);
    expect(core.listUpiCollections).toHaveBeenCalledWith(
      agentId,
      { from: "2026-11-21", to: "2026-11-21", limit: 25 },
      expect.anything(),
    );
    expect((await app.inject(`/portal/upi/v1/collections/${id}`)).json().id).toBe(id);
    expect((await app.inject("/portal/upi/v1/collections/bad-id")).statusCode).toBe(422);
    expect((await app.inject("/portal/upi/v1/collections?from=2026-11-21")).statusCode).toBe(422);
    const badQuote = await app.inject({
      method: "POST",
      url: "/portal/upi/v1/quote",
      payload: { amount: 100_000, customerMobile: "5123456789" },
    });
    expect(badQuote.statusCode).toBe(422);
  });

  it("refuses new-business routes without the upi entitlement before Core, while keeping history readable", async () => {
    const { core } = await setup({ entitlements: [{ serviceCode: "upi", enabled: false }] });
    for (const response of [await app.inject("/portal/upi/v1/limits"), await post()])
      expect([response.statusCode, response.json().code]).toEqual([403, "SERVICE_NOT_ENABLED"]);
    expect(core.getUpiLimits).not.toHaveBeenCalled();
    expect(core.createUpiCollection).not.toHaveBeenCalled();
    const status = await app.inject(`/portal/upi/v1/collections/${id}`);
    expect(status.statusCode).toBe(200);
  });

  it("verifies TPIN, creates, stores the key and audits without the mobile number", async () => {
    const { core, inserted } = await setup();
    const response = await post();
    expect(response.statusCode).toBe(201);
    const [calledAgent, sent] = core.createUpiCollection.mock.calls[0]!;
    expect(calledAgent).toBe(agentId);
    expect(sent).toMatchObject(input);
    expect(sent).not.toHaveProperty("tpin");
    expect(sent.clientRef).toMatch(/^[0-9a-f-]{36}$/);
    expect(inserted[0]![0]).toBe(idempotencyKeys);
    expect(inserted[1]![0]).toBe(auditLog);
    const text = JSON.stringify(inserted.map(([, value]) => value));
    expect(text).not.toContain("9876543210");
    expect(text).toContain("upi.collection.created");
    expect(text).toContain("100500");
  });

  it("requires the consent and a valid body, and does not call Core otherwise", async () => {
    const { core } = await setup();
    expect((await post({ ...input, consent: false })).statusCode).toBe(422);
    expect((await post({ ...input, customerMobile: "12345" })).statusCode).toBe(422);
    expect((await post({ ...input, extra: 1 })).statusCode).toBe(422);
    expect((await post(input, {})).statusCode).toBe(422);
    expect(core.createUpiCollection).not.toHaveBeenCalled();
  });

  it("requires a fresh TPIN for cash withdrawal and merchant QR, before contacting Core", async () => {
    const { core, factors, inserted } = await setup();
    expect((await post(input)).json().code).toBe("TPIN_REQUIRED");
    const merchant = (candidate?: string) =>
      app.inject({
        url: "/portal/upi/v1/dynamic-qr",
        method: "POST",
        headers,
        payload: { amount: input.amount, payable: input.payable, tpin: candidate },
      });
    expect((await merchant()).json().code).toBe("TPIN_REQUIRED");
    expect((await merchant("123456")).json().code).toBe("TPIN_INVALID");
    expect(core.createUpiCollection).not.toHaveBeenCalled();
    expect(core.createDynamicQr).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(0);
    const created = await merchant(tpin);
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).not.toHaveProperty("customerMobile");
    expect(core.createDynamicQr.mock.calls[0]![1]).not.toHaveProperty("tpin");
    expect((await app.inject(`/portal/upi/v1/dynamic-qr/${id}`)).json()).toMatchObject({
      status: "success",
    });
    expect(factors.verifyTpin).toHaveBeenCalledTimes(4);
  });

  it("cancels with a PII-free audit", async () => {
    const { core, inserted } = await setup();
    const response = await app.inject({
      method: "POST",
      url: `/portal/upi/v1/collections/${id}/cancel`,
    });
    expect([response.statusCode, response.json().status]).toEqual([200, "cancelled"]);
    expect(core.cancelUpiCollection).toHaveBeenCalledWith(agentId, id, expect.anything());
    const text = JSON.stringify(inserted.map(([, value]) => value));
    expect(text).toContain("upi.collection.cancelled");
    expect(text).toContain(id);
  });

  it("blocks writes during setup but not reads, and rate limits per agent", async () => {
    const held = await setup({ required: ["pin_setup"] });
    expect((await post()).json().code).toBe("SETUP_REQUIRED");
    expect((await app.inject("/portal/upi/v1/limits")).statusCode).toBe(200);
    expect(held.core.createUpiCollection).not.toHaveBeenCalled();
    await app.close();
    const noTpin = await setup({ required: ["tpin_setup"] });
    expect((await post()).statusCode).toBe(403);
    expect(noTpin.core.createUpiCollection).not.toHaveBeenCalled();
    await app.close();
    const limited = await setup();
    limited.redis.eval.mockResolvedValue(10_000);
    const response = await app.inject("/portal/upi/v1/limits");
    expect([response.statusCode, response.headers["retry-after"]]).toEqual([429, "30"]);
    expect((await post()).statusCode).toBe(429);
    expect(limited.core.createUpiCollection).not.toHaveBeenCalled();
  });

  it("maps Core rejections, frees the key, and keeps the key on 503", async () => {
    const { core, deleteKey } = await setup();
    for (const [code, status] of [
      ["UPI_DUPLICATE_COLLECTION", 409],
      ["UPI_LIMIT_EXCEEDED", 409],
      ["UPI_MOBILE_INVALID", 422],
      ["QUOTE_INVALID", 422],
    ] as const) {
      core.createUpiCollection.mockRejectedValueOnce(new CoreProblemError(status, code));
      const rejected = await post();
      expect([rejected.statusCode, rejected.json().code]).toEqual([status, code]);
    }
    expect(deleteKey).toHaveBeenCalledTimes(4);
    core.createUpiCollection.mockRejectedValueOnce(new CoreUnavailableError("upstream_503", 3));
    const down = await post();
    expect([down.statusCode, down.json().code, down.headers["retry-after"]]).toEqual([
      503,
      "SERVICE_UNAVAILABLE",
      "1",
    ]);
    expect(deleteKey).toHaveBeenCalledTimes(4);
    core.getUpiCollection.mockRejectedValueOnce(
      new CoreProblemError(404, "UPI_COLLECTION_NOT_FOUND"),
    );
    expect((await app.inject(`/portal/upi/v1/collections/${id}`)).statusCode).toBe(404);
    core.cancelUpiCollection.mockRejectedValueOnce(new CoreProblemError(409, "UPI_QR_EXPIRED"));
    const expired = await app.inject({
      method: "POST",
      url: `/portal/upi/v1/collections/${id}/cancel`,
    });
    expect([expired.statusCode, expired.json().code]).toEqual([409, "UPI_QR_EXPIRED"]);
    core.getUpiLimits.mockRejectedValueOnce(new CoreProblemError(403, "UPI_SERVICE_DISABLED"));
    expect((await app.inject("/portal/upi/v1/limits")).json().code).toBe("UPI_SERVICE_DISABLED");
    core.getUpiCollection.mockRejectedValueOnce(new CoreProblemError(500, "INTERNAL_ERROR"));
    expect((await app.inject(`/portal/upi/v1/collections/${id}`)).statusCode).toBe(503);
  });

  it("replays a create with the stored client reference and rejects a changed body", async () => {
    const stored = {
      operation: "upi.collection.created",
      requestHash: requestHash(input),
      resourceId: "00000000-0000-4000-8000-0000000000cc",
    };
    const { core, inserted } = await setup({ stored });
    const replay = await post();
    expect(replay.statusCode).toBe(200);
    expect(core.createUpiCollection.mock.calls[0]![1].clientRef).toBe(stored.resourceId);
    expect(inserted).toHaveLength(0);
    const changed = await post({ ...input, tpin, amount: 200_000, payable: 201_000 });
    expect([changed.statusCode, changed.json().code]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
  });

  it("allows one create per key at a time", async () => {
    const { core, redis } = await setup();
    redis.set.mockResolvedValue(null);
    const response = await post();
    expect([response.statusCode, response.json().code, response.headers["retry-after"]]).toEqual([
      409,
      "REQUEST_IN_PROGRESS",
      "1",
    ]);
    expect(core.createUpiCollection).not.toHaveBeenCalled();
  });
});
