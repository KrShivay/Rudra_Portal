import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { CoreOutcomeUnknownError, CoreProblemError } from "../src/core/contract/client.js";
import { registerCmsRoutes } from "../src/modules/cms/routes.js";
import { auditLog, idempotencyKeys } from "../src/platform/db-schema.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";

const agentId = randomUUID();
const id = randomUUID();
const fetchRef = randomUUID();
const key = randomUUID();
const tpin = "246810";
const lookup = { billerId: "loan", fields: { loan_ref: "LOAN1000", mobile: "9000000000" } };
const payload = { fetchRef, amount: 125000, expectedTotal: 125500, tpin };
const employeeCode = "1234567";
const pickup = { employeeCode, rupees: 1250, expectedTotal: 125000, tpin };
const challengeId = randomUUID();
const now = "2026-11-21T09:00:00.000Z";
const reference = {
  billerId: "loan",
  billerName: "Example Finance",
  reference: "LOAN1000",
  fetchRef,
  customerName: "Example Customer",
  dueDate: "2026-11-28",
  amountRule: { kind: "fixed", amount: 125000 },
  expiresAt: "2026-11-21T09:05:00.000Z",
};
const payment = {
  id,
  status: "success",
  billerId: reference.billerId,
  billerName: reference.billerName,
  reference: reference.reference,
  amount: 125000,
  fee: 500,
  total: 125500,
  providerRef: "CMS-TEST",
  reason: null,
  createdAt: now,
  completedAt: now,
};

const deposition = {
  ...payment,
  kind: "cash_pickup",
  status: "pending",
  reference: employeeCode,
  fee: 0,
  total: 125000,
  completedAt: null,
  providerRef: null,
  challenge: {
    challengeId,
    attemptsLeft: 3,
    resendsLeft: 2,
    resendAt: now,
    expiresAt: now,
  },
};

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(enabled = true) {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(
      error,
      request.id,
      request.headers["accept-language"] === "hi" ? "hi" : "en",
    );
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
    fetchCmsReference: vi.fn().mockResolvedValue(reference),
    payCms: vi.fn().mockResolvedValue({ payment, replayed: false }),
    getCmsPayment: vi.fn().mockResolvedValue(payment),
    lookupCmsEmployee: vi.fn().mockResolvedValue({
      code: employeeCode,
      name: "Example employee",
      branch: "Central",
      hub: "Mumbai",
      state: "Maharashtra",
      maskedMobile: "******4321",
    }),
    quoteCmsDeposition: vi.fn(),
    initiateCmsDeposition: vi.fn().mockResolvedValue({ deposition, replayed: false }),
    getCmsDeposition: vi.fn().mockResolvedValue(deposition),
    verifyCmsDeposition: vi.fn(),
    resendCmsDepositionOtp: vi.fn(),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: { required: [], entitlements: [{ serviceCode: "cms", enabled }] },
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
      registerCmsRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: testConfig(),
      } as unknown as Parameters<typeof registerCmsRoutes>[1]),
    { prefix: "/portal/cms/v1" },
  );
  return { core, factors, audit, saved, redis };
}

const create = (body: unknown = payload, idempotencyKey: string = key) =>
  app.inject({
    method: "POST",
    url: "/portal/cms/v1/payments",
    headers: { "idempotency-key": idempotencyKey },
    payload: body as object,
  });

const fetchReference = (body: object = lookup) =>
  app.inject({
    method: "POST",
    url: "/portal/cms/v1/fetch",
    payload: body,
  });

it("requires the CMS entitlement for reads and money writes", async () => {
  const { factors, core } = await setup(false);
  expect((await fetchReference()).statusCode).toBe(403);
  expect((await create()).statusCode).toBe(403);
  expect(factors.verifyTpin).not.toHaveBeenCalled();
  expect(core.payCms).not.toHaveBeenCalled();
});

it("validates lookup details in the body and rate-limits customer lookups", async () => {
  const { core, redis, audit } = await setup();
  expect((await fetchReference({ ...lookup, fields: { loan_ref: 123 } })).statusCode).toBe(422);
  expect((await fetchReference()).json()).toEqual(reference);
  expect(core.fetchCmsReference).toHaveBeenCalledExactlyOnceWith(
    agentId,
    lookup,
    expect.anything(),
  );
  expect(audit).toHaveLength(0);
  redis.eval.mockResolvedValueOnce(21);
  const limited = await fetchReference();
  expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, "30"]);
});

it("uses the same Core reference after a timeout and requires fresh TPIN on retry", async () => {
  const { core, factors, saved, audit } = await setup();
  core.payCms.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect(await create()).toMatchObject({ statusCode: 500 });
  expect(saved).toHaveLength(1);
  expect((await create({ ...payload, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  expect((await create(payload, key.toUpperCase())).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  expect(factors.verifyTpin).toHaveBeenLastCalledWith({ agentId }, tpin, expect.anything(), key);
  const first = core.payCms.mock.calls[0]![1];
  expect(first).toEqual(core.payCms.mock.calls[1]![1]);
  expect(first).toEqual({
    fetchRef,
    amount: 125000,
    expectedTotal: 125500,
    clientRef: expect.any(String),
  });
  expect(audit).toEqual([
    expect.objectContaining({ target: first.clientRef, meta: { total: 125500 } }),
  ]);
  expect(JSON.stringify(audit)).not.toContain(fetchRef);
  expect(JSON.stringify(audit)).not.toContain(lookup.fields.mobile);
  expect(JSON.stringify(audit)).not.toContain(lookup.fields.loan_ref);
  expect((await create({ ...payload, expectedTotal: 125600 })).json().code).toBe(
    "IDEMPOTENCY_CONFLICT",
  );
});

it("uses generic Core lookup errors without echoing the submitted reference", async () => {
  const { core } = await setup();
  core.fetchCmsReference.mockRejectedValueOnce(
    new CoreProblemError(404, "CMS_REFERENCE_NOT_FOUND"),
  );
  const response = await fetchReference();
  expect(response.statusCode).toBe(404);
  expect(response.json().code).toBe("CMS_REFERENCE_NOT_FOUND");
  expect(response.body).not.toContain(lookup.fields.loan_ref);
});

const pickupPath = "/portal/cms/v1/depositions";
const startPickup = (body: object = pickup) =>
  app.inject({
    method: "POST",
    url: pickupPath,
    headers: { "idempotency-key": key },
    payload: body,
  });

it("validates employee codes and returns a masked lookup with Hindi errors", async () => {
  const { core } = await setup();
  const invalid = await app.inject({
    url: "/portal/cms/v1/employees/1234",
    headers: { "accept-language": "hi" },
  });
  expect(invalid.statusCode).toBe(422);
  expect(core.lookupCmsEmployee).not.toHaveBeenCalled();
  expect((await app.inject(`/portal/cms/v1/employees/${employeeCode}`)).json().maskedMobile).toBe(
    "******4321",
  );
  core.lookupCmsEmployee.mockRejectedValueOnce(new CoreProblemError(404, "CMS_EMPLOYEE_INACTIVE"));
  const inactive = await app.inject({
    url: `/portal/cms/v1/employees/${employeeCode}`,
    headers: { "accept-language": "hi" },
  });
  expect(inactive.json().detail).toBe("यह कर्मचारी सक्रिय नहीं है।");
});

it("keeps the authorized details and key on an unknown pickup initiation", async () => {
  const { core, factors, audit } = await setup();
  core.initiateCmsDeposition.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect((await startPickup()).json()).toMatchObject({
    status: "pending",
    requestId: expect.any(String),
  });
  expect((await app.inject(`${pickupPath}/by-key/${key}`)).json().deposition).toMatchObject({
    challenge: { challengeId },
  });
  expect((await startPickup({ ...pickup, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  expect((await startPickup()).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  const [first, second] = core.initiateCmsDeposition.mock.calls;
  expect(first?.[1]).toEqual(second?.[1]);
  expect(first?.[1]).toEqual({
    employeeCode,
    rupees: 1250,
    expectedTotal: 125000,
    clientRef: expect.any(String),
  });
  expect(audit).toEqual([
    expect.objectContaining({ action: "cms.deposition.requested", meta: { total: 125000 } }),
  ]);
  expect((await startPickup({ ...pickup, rupees: 1300 })).json().code).toBe("IDEMPOTENCY_CONFLICT");
});

it("routes OTP verification as a continuation and turns ambiguous delivery into a pending response", async () => {
  const { core, factors } = await setup();
  const answer = { challengeId, attemptsLeft: 3, otp: "123456" };
  const verify = (payload = answer) =>
    app.inject({
      method: "POST",
      url: `${pickupPath}/${id}/verify`,
      payload,
    });
  expect((await verify({ ...answer, otp: "12345" })).statusCode).toBe(422);
  core.verifyCmsDeposition.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect((await verify()).statusCode).toBe(202);
  expect(core.verifyCmsDeposition).toHaveBeenCalledExactlyOnceWith(
    agentId,
    id,
    answer,
    expect.anything(),
  );
  expect(factors.verifyTpin).not.toHaveBeenCalled();
});

it("presents a localized cash pickup result through the shared CMS payment read", async () => {
  const { core } = await setup();
  core.getCmsPayment.mockResolvedValueOnce({
    ...deposition,
    status: "failed",
    reason: "CMS_DEPOSITION_RESTART",
    completedAt: now,
  });
  const response = await app.inject({
    url: `/portal/cms/v1/payments/${id}`,
    headers: { "accept-language": "hi" },
  });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({
    kind: "cash_pickup",
    status: "failed",
    message: expect.stringContaining("नया नकद पिकअप शुरू करें।"),
  });
});
