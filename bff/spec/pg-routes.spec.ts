import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { CoreOutcomeUnknownError } from "../src/core/contract/client.js";
import { isAllowedRedirect, registerPgRoutes } from "../src/modules/pg/routes.js";
import { auditLog, idempotencyKeys } from "../src/platform/db-schema.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { testConfig } from "./helpers.js";

const agentId = randomUUID();
const id = randomUUID();
const amount = 50_000;
const bin = "400000";
const tpin = "246810";
const key = randomUUID();
const payload = { method: "card", amount, bin, expectedFee: 250, accountId: null, tpin };
const now = "2026-11-21T09:00:00.000Z";
const hosted = {
  id,
  status: "pending",
  method: "card",
  amount,
  fee: 250,
  settlementAmount: 49750,
  card: { type: "debit", network: "Visa" },
  accountId: null,
  accountLast4: null,
  reason: null,
  providerRef: null,
  createdAt: now,
  expiresAt: "2026-11-21T09:03:00.000Z",
  completedAt: null,
  redirectUrl: "https://gateway.example.test/checkout",
};

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup(enabled = true, redirectOrigins: string[] = []) {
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
      transaction: async (run: (t: typeof tx) => Promise<void>) => run(tx),
    },
  };
  const core = {
    lookupPgBin: vi.fn().mockResolvedValue(hosted.card),
    createPgSession: vi.fn().mockResolvedValue({ session: hosted, replayed: false }),
  };
  const factors = {
    current: vi.fn().mockResolvedValue({
      session: { agentId },
      profile: { required: [], entitlements: [{ serviceCode: "pg", enabled }] },
    }),
    verifyTpin: vi.fn(async (_session: unknown, supplied: string | undefined) => {
      if (!supplied) throw new ApplicationError(422, "TPIN_REQUIRED", "TPIN required");
    }),
  };
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    ttl: vi.fn().mockResolvedValue(30),
    set: vi.fn().mockResolvedValue("OK"),
  };
  await app.register(
    async (api) =>
      registerPgRoutes(api, {
        core,
        factors,
        redis,
        database,
        config: { ...testConfig(), PG_REDIRECT_ORIGINS: redirectOrigins },
      } as unknown as Parameters<typeof registerPgRoutes>[1]),
    { prefix: "/v1/pg" },
  );
  return { core, factors, audit, saved, redis };
}

const create = (body: unknown = payload) =>
  app.inject({
    method: "POST",
    url: "/v1/pg/sessions",
    headers: { "idempotency-key": key },
    payload: body as object,
  });

it("gates the whole module by the PG entitlement", async () => {
  const { core, factors } = await setup(false);
  expect((await create()).statusCode).toBe(403);
  expect((await app.inject("/v1/pg/config")).statusCode).toBe(403);
  expect(factors.verifyTpin).not.toHaveBeenCalled();
  expect(core.createPgSession).not.toHaveBeenCalled();
});

it("keeps the BIN in the body, rejects a full PAN and rate-limits reads", async () => {
  const { core, redis } = await setup();
  const lookup = (bin: string) =>
    app.inject({
      method: "POST",
      url: "/v1/pg/bin",
      payload: { bin },
    });
  expect((await lookup("4111111111111111")).statusCode).toBe(422);
  expect((await lookup(bin)).json()).toEqual(hosted.card);
  expect(core.lookupPgBin).toHaveBeenCalledExactlyOnceWith(agentId, { bin }, expect.anything());
  redis.eval.mockResolvedValueOnce(241);
  const limited = await lookup(bin);
  expect([limited.statusCode, limited.headers["retry-after"]]).toEqual([429, "30"]);
});

it("checks a fresh TPIN on retry and keeps the Core reference after an unknown outcome", async () => {
  const { core, factors, saved, audit } = await setup();
  core.createPgSession.mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout"));
  expect((await create()).statusCode).toBe(503);
  expect(saved).toHaveLength(1);
  expect((await create({ ...payload, tpin: undefined })).json().code).toBe("TPIN_REQUIRED");
  expect((await create()).statusCode).toBe(200);
  expect(factors.verifyTpin).toHaveBeenCalledTimes(3);
  const first = core.createPgSession.mock.calls[0]![1];
  const second = core.createPgSession.mock.calls[1]![1];
  expect(first).toEqual(second);
  expect(first.returnUrl).toBe(new URL("/pg/return", testConfig().PORTAL_ORIGIN).href);
  expect(first).not.toHaveProperty("tpin");
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ meta: { amount, fee: 250, method: "card" } });
  expect(JSON.stringify(audit)).not.toContain(bin);
  expect((await create({ ...payload, amount: amount + 100 })).statusCode).toBe(409);
});

it("checks the hosted redirect origin against the allowlist", () => {
  const url = hosted.redirectUrl;
  expect(isAllowedRedirect(url, false, ["https://gateway.example.test"])).toBe(true);
  expect(isAllowedRedirect(url, false, ["https://other.example.test"])).toBe(false);
  expect(isAllowedRedirect(url, false, [])).toBe(true);
  expect(isAllowedRedirect(null, false, ["https://other.example.test"])).toBe(true);
  expect(isAllowedRedirect("http://gateway.example.test/x", true, [])).toBe(false);
});

it("answers 503 when Core returns a redirect outside the allowlist", async () => {
  await setup(true, ["https://other.example.test"]);
  expect((await create()).statusCode).toBe(503);
  await app.close();
  await setup(true, ["https://gateway.example.test"]);
  expect((await create()).statusCode).toBe(201);
});
