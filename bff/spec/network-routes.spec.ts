import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { CoreOutcomeUnknownError, CoreProblemError } from "../src/core/contract/client.js";
import { registerNetworkRoutes } from "../src/modules/network/routes.js";
import { auditLog, idempotencyKeys } from "../src/platform/db-schema.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";

const agentId = randomUUID();
const id = randomUUID();
const quoteId = randomUUID();
const recipientId = randomUUID();
const key = randomUUID();
const tpin = "246810";
const now = "2026-11-21T09:00:00.000Z";
const reversalTerms = {
  accepted: false,
  termsVersion: "reversal-1",
  terms: "Reversal terms",
  updatedAt: null,
};
const payload = { quoteId, expectedTotal: 25000, remarks: "Float", tpin };
const transfer = {
  id,
  kind: "credit",
  direction: "sent",
  counterparty: { id: recipientId, name: "Asha Fictional", mobile: "9000000010" },
  amount: 25000,
  fee: 0,
  total: 25000,
  remarks: "Float",
  status: "success",
  reason: null,
  createdAt: now,
  completedAt: now,
};

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup({ enabled = true, role = "distributor" } = {}) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  const saved: Array<Record<string, unknown>> = [];
  const audit: Array<Record<string, unknown>> = [];
  const tx = {
    insert: (table: unknown) => ({
      values: async (value: Record<string, unknown>) => {
        if (table === idempotencyKeys) saved.push(value);
        if (table === auditLog) audit.push(value);
      },
    }),
  };
  const database = {
    db: {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => saved }) }) }),
      insert: tx.insert,
      delete: () => ({ where: async () => undefined }),
      update: () => ({
        set: (value: Record<string, unknown>) => ({
          where: async () => Object.assign(saved[0]!, value),
        }),
      }),
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
    },
  };
  const core = {
    listNetworkMembers: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    lookupNetworkRecipient: vi.fn(),
    quoteNetworkTransfer: vi.fn(),
    createNetworkTransfer: vi.fn().mockResolvedValue({ transfer, replayed: false }),
    createNetworkReversal: vi.fn().mockResolvedValue({
      transfer: { ...transfer, kind: "reversal", direction: "received" },
      replayed: false,
    }),
    findNetworkTransfer: vi.fn(),
    listNetworkTransfers: vi.fn().mockResolvedValue({ items: [transfer], nextCursor: null }),
    getNetworkTransfer: vi.fn().mockResolvedValue(transfer),
    getNetworkConsent: vi.fn(),
    setNetworkConsent: vi.fn(),
    setNetworkReversalConsent: vi.fn(),
  };
  const smsSender = { available: () => true, send: vi.fn() };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      identity: { mobile: "9000000010" },
      profile: { role, required: [], entitlements: [{ serviceCode: "network", enabled }] },
    }),
    verifyTpin: vi.fn(async (_session: unknown, supplied: string | undefined) => {
      if (!supplied)
        throw new ApplicationError(422, "TPIN_REQUIRED", "TPIN required", {
          reason: "TEST_TPIN_REQUIRED",
        });
    }),
  };
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    ttl: vi.fn().mockResolvedValue(30),
    set: vi.fn().mockResolvedValue("OK"),
  };
  await app.register(
    async (api) =>
      registerNetworkRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: testConfig(),
        smsSender,
      } as unknown as Parameters<typeof registerNetworkRoutes>[1]),
    { prefix: "/portal/network/v1" },
  );
  return { core, factors, audit, saved, redis, smsSender };
}

const create = (body: unknown = payload, idempotencyKey: string = key, path = "transfers") =>
  app.inject({
    method: "POST",
    url: `/portal/network/v1/${path}`,
    headers: { "idempotency-key": idempotencyKey },
    payload: body as object,
  });

it("requires the network entitlement for new-business reads and money writes, while keeping history readable", async () => {
  const { factors, core } = await setup({ enabled: false });
  expect((await app.inject("/portal/network/v1/consent")).statusCode).toBe(403);
  expect((await create()).statusCode).toBe(403);
  expect(
    (await app.inject("/portal/network/v1/transfers?from=2026-11-21&to=2026-11-21")).statusCode,
  ).toBe(200);
  expect(factors.verifyTpin).not.toHaveBeenCalled();
  expect(core.createNetworkTransfer).not.toHaveBeenCalled();
});

it("lets only distributors send and look up, while any entitled agent reads history and consent", async () => {
  const { core, factors } = await setup({ role: "agent" });
  for (const response of [
    await create(),
    await app.inject({ method: "POST", url: "/portal/network/v1/members/search", payload: {} }),
    await app.inject({
      method: "POST",
      url: "/portal/network/v1/lookup",
      payload: { identifier: "9000000070" },
    }),
    await app.inject({
      method: "POST",
      url: "/portal/network/v1/quote",
      payload: { kind: "credit", recipientId, amount: 10000 },
    }),
  ])
    expect([response.statusCode, response.json().code]).toEqual([403, "NETWORK_NOT_SENDER"]);
  expect(factors.verifyTpin).not.toHaveBeenCalled();
  expect(
    (await app.inject("/portal/network/v1/transfers?from=2026-11-21&to=2026-11-21")).statusCode,
  ).toBe(200);
  expect((await app.inject(`/portal/network/v1/transfers/${id}`)).json()).toEqual({
    ...transfer,
    message: "Network transfer completed.",
  });
  expect(core.getNetworkTransfer).toHaveBeenCalledWith(agentId, id, expect.anything());
});

it("audits consent changes without personal data and maps Core errors", async () => {
  const { core, audit } = await setup({ role: "agent" });
  const managerId = randomUUID();
  const body = { accepted: true, termsVersion: "1", managerId };
  core.setNetworkConsent.mockResolvedValueOnce({
    ...body,
    terms: "Terms",
    updatedAt: now,
    reversal: reversalTerms,
  });
  const saved = await app.inject({
    method: "PUT",
    url: "/portal/network/v1/consent",
    payload: body,
  });
  expect(saved.statusCode).toBe(200);
  expect(audit).toEqual([
    expect.objectContaining({
      action: "network.consent.requested",
      target: managerId,
      meta: { accepted: true, termsVersion: "1" },
    }),
  ]);
  core.setNetworkConsent.mockRejectedValueOnce(
    new CoreProblemError(409, "NETWORK_CONSENT_CHANGED"),
  );
  const changed = await app.inject({
    method: "PUT",
    url: "/portal/network/v1/consent",
    payload: body,
  });
  expect([changed.statusCode, changed.json().code]).toEqual([409, "NETWORK_CONSENT_CHANGED"]);
});

it("rate-limits recipient lookups", async () => {
  const { redis, core } = await setup();
  core.lookupNetworkRecipient.mockResolvedValue({
    id: recipientId,
    name: "Gita Otherline",
    mobile: "9000000070",
    status: "active",
    consented: false,
  });
  const lookup = () =>
    app.inject({
      method: "POST",
      url: "/portal/network/v1/lookup",
      payload: { identifier: "9000000070" },
    });
  expect((await lookup()).statusCode).toBe(200);
  redis.eval.mockResolvedValueOnce(16);
  const limited = await lookup();
  expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, "30"]);
});

it("uses the same Core reference after a timeout and requires fresh TPIN on retry", async () => {
  const { core, factors, saved, audit } = await setup();
  core.createNetworkTransfer.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  const unknown = await create();
  expect([unknown.statusCode, unknown.json().code]).toEqual([500, "OUTCOME_UNKNOWN"]);
  expect(saved).toHaveLength(1);
  expect((await create({ ...payload, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  expect((await create(payload, key.toUpperCase())).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenLastCalledWith({ agentId }, tpin, expect.anything(), key);
  const first = core.createNetworkTransfer.mock.calls[0]![1];
  expect(first).toEqual(core.createNetworkTransfer.mock.calls[1]![1]);
  expect(first).toEqual({
    quoteId,
    expectedTotal: 25000,
    remarks: "Float",
    clientRef: expect.any(String),
  });
  expect(audit).toEqual([
    expect.objectContaining({ target: first.clientRef, meta: { total: 25000 } }),
  ]);
  expect(JSON.stringify(audit)).not.toContain("Float");
  expect(JSON.stringify(audit)).not.toContain(recipientId);
  expect((await create({ ...payload, expectedTotal: 26000 })).json().code).toBe(
    "IDEMPOTENCY_CONFLICT",
  );
});

it("returns 503 for a Redis lock failure before reserving or calling Core", async () => {
  const { redis, core, saved } = await setup();
  redis.set.mockRejectedValueOnce(new Error("Command timed out"));
  const response = await create();
  expect([response.statusCode, response.json().code]).toEqual([503, "SERVICE_UNAVAILABLE"]);
  expect(saved).toHaveLength(0);
  expect(core.createNetworkTransfer).not.toHaveBeenCalled();
});

it("returns and replays a confirmed transfer when Redis cannot release the lock", async () => {
  const { redis, core, factors, saved } = await setup();
  redis.eval.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("Command timed out"));
  const created = await create();
  const expected = { ...transfer, message: "Network transfer completed." };
  expect([created.statusCode, created.json()]).toEqual([201, expected]);
  expect(saved[0]?.responseEnc).toEqual(expect.any(String));
  expect(JSON.stringify(saved)).not.toContain(transfer.counterparty.name);

  redis.set.mockResolvedValueOnce(null);
  const replayed = await create();
  expect([replayed.statusCode, replayed.json()]).toEqual([200, expected]);
  redis.set.mockRejectedValueOnce(new Error("Connection is closed."));
  expect((await create()).json()).toEqual(expected);
  expect(core.createNetworkTransfer).toHaveBeenCalledTimes(1);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
});

it("maps Core business errors to stable codes", async () => {
  const { core } = await setup();
  core.createNetworkTransfer.mockRejectedValueOnce(
    new CoreProblemError(409, "NETWORK_NOT_CONSENTED"),
  );
  const response = await create();
  expect([response.statusCode, response.json().code]).toEqual([409, "NETWORK_NOT_CONSENTED"]);
});

it("requires fresh TPIN and reconciles an unconfirmed reversal through the original idempotency key", async () => {
  const { core, factors, saved } = await setup();
  const reverse = (body: object = payload) => create(body, key, "reversals");
  expect((await reverse({ ...payload, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  expect(core.createNetworkReversal).not.toHaveBeenCalled();
  core.createNetworkReversal.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect((await reverse()).statusCode).toBe(202);
  expect(saved[0]?.operation).toBe("network.reversal.requested");
  expect((await reverse({ ...payload, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  const reversal = { ...transfer, kind: "reversal", direction: "received" };
  core.findNetworkTransfer.mockResolvedValueOnce(reversal);
  const found = await app.inject(`/portal/network/v1/reversals/by-key/${key}`);
  expect(found.json().transfer).toMatchObject(reversal);
  expect(core.findNetworkTransfer).toHaveBeenCalledWith(
    agentId,
    saved[0]?.resourceId,
    expect.anything(),
  );
  expect((await reverse()).statusCode).toBe(200);
  expect(core.createNetworkReversal.mock.calls[1]?.[1]).toEqual(
    core.createNetworkReversal.mock.calls[0]?.[1],
  );
  expect(core.createNetworkTransfer).not.toHaveBeenCalled();
  expect(factors.verifyTpin).toHaveBeenCalledTimes(4);
  expect((await reverse({ ...payload, expectedTotal: 50_000 })).json().code).toBe(
    "IDEMPOTENCY_CONFLICT",
  );
});

it("requires SMS OTP to grant reversal consent and supports one-click withdrawal", async () => {
  const { core, redis, smsSender, audit } = await setup({ role: "agent" });
  const scope = { managerId: recipientId, termsVersion: reversalTerms.termsVersion };
  const current = {
    managerId: recipientId,
    terms: "Credit terms",
    termsVersion: "1",
    accepted: false,
    updatedAt: null,
    reversal: reversalTerms,
  };
  core.getNetworkConsent.mockResolvedValue(current);
  const post = (path: string, body: object) =>
    app.inject({
      method: "POST",
      url: `/portal/network/v1/consent${path}`,
      payload: body,
    });
  const missing = await post("", { ...scope, accepted: true });
  expect(missing.json()).toMatchObject({
    code: "NETWORK_REVERSAL_OTP_REQUIRED",
    fieldErrors: { "otp.code": expect.any(String) },
  });
  expect(core.setNetworkReversalConsent).not.toHaveBeenCalled();

  redis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(["ok", 1, 300]);
  const issued = await post("/otp", scope);
  const { challengeId } = issued.json();
  expect(issued.statusCode).toBe(200);
  expect(issued.json()).toEqual({
    challengeId,
    expiresIn: 300,
    resendIn: expect.any(Number),
    sendsLeft: 2,
  });
  expect(smsSender.send).toHaveBeenCalledWith(
    "9000000010",
    expect.stringMatching(/^\d{6}$/),
    challengeId,
  );
  const verify = () => post("", { ...scope, accepted: true, otp: { challengeId, code: "123456" } });
  redis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(["OTP_INVALID", 2]);
  expect((await verify()).json()).toMatchObject({ code: "OTP_INVALID", attemptsLeft: 2 });
  expect(core.setNetworkReversalConsent).not.toHaveBeenCalled();
  const issueCall = (redis.eval.mock.calls as unknown[][]).find(([script]) =>
    String(script).startsWith("-- otp-issue"),
  );
  const stored = JSON.parse(String(issueCall?.[8]));
  redis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(["OK", stored.payload]);
  core.setNetworkReversalConsent.mockResolvedValueOnce({
    ...current,
    reversal: { ...reversalTerms, accepted: true },
  });
  expect((await verify()).statusCode).toBe(200);
  expect(core.setNetworkReversalConsent).toHaveBeenLastCalledWith(
    agentId,
    { ...scope, accepted: true },
    expect.anything(),
  );
  core.setNetworkReversalConsent.mockResolvedValueOnce(current);
  expect((await post("", { ...scope, accepted: false })).statusCode).toBe(200);
  expect(audit.map((row) => row.meta)).toEqual([
    { accepted: true, termsVersion: reversalTerms.termsVersion },
    { accepted: false, termsVersion: reversalTerms.termsVersion },
  ]);
});
