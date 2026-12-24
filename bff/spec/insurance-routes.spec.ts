import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { CoreOutcomeUnknownError } from "../src/core/contract/client.js";
import { registerInsuranceRoutes } from "../src/modules/insurance/routes.js";
import { auditLog, idempotencyKeys } from "../src/platform/db-schema.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";

const agentId = randomUUID();
const id = randomUUID();
const fetchRef = randomUUID();
const key = randomUUID();
const tpin = "246810";
const lookup = {
  policyNumber: "0123456789",
  email: "customer@example.test",
  dateOfBirth: "1980-01-01",
};
const payload = { fetchRef, expectedTotal: 125500, tpin };
const now = "2026-11-21T09:00:00.000Z";
const policy = {
  fetchRef,
  policyNumber: lookup.policyNumber,
  holderName: "Example Customer",
  dueDate: "2026-11-28",
  amount: 125000,
  expiresAt: "2026-11-21T09:05:00.000Z",
};
const payment = {
  id,
  status: "success",
  policyNumber: policy.policyNumber,
  amount: 125000,
  fee: 500,
  total: 125500,
  providerRef: "LIC-TEST",
  reason: null,
  createdAt: now,
  completedAt: now,
};

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(enabled = true) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  const saved: Array<Record<string, unknown>> = [];
  const audit: unknown[] = [];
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
      update: () => ({ set: () => ({ where: async () => undefined }) }),
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
    },
  };
  const core = {
    fetchLicPolicy: vi.fn().mockResolvedValue(policy),
    payLicPremium: vi.fn().mockResolvedValue({ payment, replayed: false }),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: { required: [], entitlements: [{ serviceCode: "insurance", enabled }] },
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
      registerInsuranceRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: testConfig(),
      } as unknown as Parameters<typeof registerInsuranceRoutes>[1]),
    { prefix: "/portal/insurance/v1" },
  );
  return { core, factors, audit, saved, redis };
}

const create = (body: unknown = payload, idempotencyKey: string = key) =>
  app.inject({
    method: "POST",
    url: "/portal/insurance/v1/lic/payments",
    headers: { "idempotency-key": idempotencyKey },
    payload: body as object,
  });

const fetchPremium = (body: object = lookup) =>
  app.inject({
    method: "POST",
    url: "/portal/insurance/v1/lic/fetch",
    payload: body,
  });

it("requires the insurance entitlement for reads and money writes", async () => {
  const { factors, core } = await setup(false);
  expect((await fetchPremium()).statusCode).toBe(403);
  expect((await create()).statusCode).toBe(403);
  expect(factors.verifyTpin).not.toHaveBeenCalled();
  expect(core.payLicPremium).not.toHaveBeenCalled();
});

it("validates lookup details in the body and rate-limits policy lookups", async () => {
  const { core, redis, audit } = await setup();
  expect((await fetchPremium({ ...lookup, dateOfBirth: "1980-02-30" })).statusCode).toBe(422);
  expect((await fetchPremium()).json()).toEqual(policy);
  expect(core.fetchLicPolicy).toHaveBeenCalledExactlyOnceWith(agentId, lookup, expect.anything());
  expect(audit).toHaveLength(0);
  redis.eval.mockResolvedValueOnce(21);
  const limited = await fetchPremium();
  expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, "30"]);
});

it("uses the same Core reference after a timeout and requires fresh TPIN on retry", async () => {
  const { core, factors, saved, audit } = await setup();
  core.payLicPremium.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect(await create()).toMatchObject({ statusCode: 500 });
  expect(saved).toHaveLength(1);
  expect((await create({ ...payload, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  expect((await create(payload, key.toUpperCase())).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  expect(factors.verifyTpin).toHaveBeenLastCalledWith({ agentId }, tpin, expect.anything(), key);
  const first = core.payLicPremium.mock.calls[0]![1];
  expect(first).toEqual(core.payLicPremium.mock.calls[1]![1]);
  expect(first).toEqual({ fetchRef, expectedTotal: 125500, clientRef: expect.any(String) });
  expect(audit).toEqual([
    expect.objectContaining({ target: first.clientRef, meta: { total: 125500 } }),
  ]);
  expect(JSON.stringify(audit)).not.toContain(fetchRef);
  expect((await create({ ...payload, expectedTotal: 125600 })).json().code).toBe(
    "IDEMPOTENCY_CONFLICT",
  );
});
