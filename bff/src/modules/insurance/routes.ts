import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  insuranceRenewalQuerySchema,
  insuranceRenewalsSchema,
  licFetchRequestSchema,
  licHistoryQuerySchema,
  licHistorySchema,
  licPaymentIdSchema,
  licPaymentSchema,
  licPayRequestSchema,
  licPolicySchema,
  licQuoteRequestSchema,
  licQuoteSchema,
} from "../../core/contract/insurance.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { sessionCookie, type Session } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  413: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const coreMessages = new Map([
  ["LIC_POLICY_NOT_FOUND", "No LIC policy matches these details"],
  ["LIC_ALREADY_PAID", "This LIC premium has already been paid"],
  ["LIC_PAYMENT_IN_PROGRESS", "A payment is pending for this LIC premium"],
  ["LIC_PAYMENT_NOT_FOUND", "Payment not found"],
  ["QUOTE_INVALID", "Fetch the premium again and review the new quote"],
  ["IDEMPOTENCY_CONFLICT", "Payment details changed"],
  ["VALIDATION_ERROR", "Request rejected"],
]);
const tpin = z
  .string()
  .regex(/^\d{6}$/)
  .optional();
const idempotencyHeaders = z.object({ "idempotency-key": z.uuid() }).passthrough();
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

async function coreInsuranceCall<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message) throw new ApplicationError(error.status, error.code, message);
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected");
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable");
    throw error;
  }
}

export async function registerInsuranceRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "listInsuranceRenewals"
      | "fetchLicPolicy"
      | "quoteLicPremium"
      | "payLicPremium"
      | "listLicPayments"
      | "getLicPayment"
    >;
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin">;
  },
) {
  const { core, database, redis, config, factors } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const sessions = new WeakMap<FastifyRequest, Session>();
  const idem = createIdempotencyStore(database, redis, config.IDEMPOTENCY_LOCK_MS);
  const session = (r: FastifyRequest) => sessions.get(r)!;
  const agentId = (r: FastifyRequest) => session(r).agentId;
  const audit = (r: FastifyRequest, action: string, target?: string) => ({
    actorId: agentId(r),
    action,
    requestId: r.id,
    target,
  });

  api.addHook("preValidation", async (r, reply) => {
    const { session, profile } = await factors.current(r.cookies[sessionCookie], true);
    if (!profile.entitlements.some((item) => item.enabled && item.serviceCode === "insurance"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    const { insuranceBucket, insuranceLimit } = r.routeOptions.config as {
      insuranceBucket?: string;
      insuranceLimit?: number;
    };
    if (insuranceBucket && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        required: profile.required,
      });
    const key = `rl:insurance:${insuranceBucket ?? "read"}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        key,
      ),
    );
    if (count > (insuranceLimit ?? 240)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    sessions.set(r, session);
  });

  api.post(
    "/renewals/search",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "listInsuranceRenewals",
        body: insuranceRenewalQuerySchema,
        response: { 200: insuranceRenewalsSchema, ...errors },
      },
    },
    (r) => coreInsuranceCall(() => core.listInsuranceRenewals(agentId(r), r.body, context(r))),
  );

  api.post(
    "/lic/fetch",
    {
      bodyLimit: 1024,
      config: { insuranceBucket: "fetch", insuranceLimit: 20 },
      schema: {
        operationId: "fetchLicPolicy",
        body: licFetchRequestSchema,
        response: { 200: licPolicySchema, ...errors },
      },
    },
    (r) => coreInsuranceCall(() => core.fetchLicPolicy(agentId(r), r.body, context(r))),
  );

  api.post(
    "/lic/quote",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "quoteLicPremium",
        body: licQuoteRequestSchema,
        response: { 200: licQuoteSchema, ...errors },
      },
    },
    (r) => coreInsuranceCall(() => core.quoteLicPremium(agentId(r), r.body, context(r))),
  );

  api.get(
    "/lic/payments",
    {
      schema: {
        operationId: "listLicPayments",
        querystring: licHistoryQuerySchema,
        response: { 200: licHistorySchema, ...errors },
      },
    },
    (r) => coreInsuranceCall(() => core.listLicPayments(agentId(r), r.query, context(r))),
  );

  api.get(
    "/lic/payments/:id",
    {
      schema: {
        operationId: "getLicPayment",
        params: licPaymentIdSchema,
        response: { 200: licPaymentSchema, ...errors },
      },
    },
    (r) => coreInsuranceCall(() => core.getLicPayment(agentId(r), r.params.id, context(r))),
  );

  api.post(
    "/lic/payments",
    {
      config: { insuranceBucket: "create", insuranceLimit: config.MONEY_AGENT_LIMIT },
      bodyLimit: 4096,
      schema: {
        operationId: "payLicPremium",
        headers: idempotencyHeaders,
        body: licPayRequestSchema.extend({ tpin }),
        response: { 200: licPaymentSchema, 201: licPaymentSchema, ...errors },
      },
    },
    async (r, reply) => {
      const id = agentId(r);
      const key = r.headers["idempotency-key"].toLowerCase();
      const { tpin, ...payment } = r.body;
      await factors.verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
      const hash = requestHash(payment);
      const lock = await idem.acquire(id, key);
      if (!lock) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }
      try {
        const operation = "insurance.lic.payment.requested";
        const existing = await idem.find(id, key);
        if (
          existing &&
          (existing.operation !== operation ||
            existing.requestHash !== hash ||
            !existing.resourceId)
        )
          throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Payment details changed");
        const clientRef = existing?.resourceId ?? randomUUID();
        if (!existing) {
          const createdAt = new Date();
          await database.db.transaction(async (tx) => {
            await idem.insert(tx, {
              agentId: id,
              key,
              operation,
              requestHash: hash,
              resourceId: clientRef,
              responseStatus: 201,
              createdAt,
              expiresAt: new Date(createdAt.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
            });
            await tx.insert(auditLog).values({
              ...audit(r, operation, clientRef),
              meta: { total: payment.expectedTotal },
            });
          });
        }
        try {
          const result = await coreInsuranceCall(() =>
            core.payLicPremium(id, { ...payment, clientRef }, context(r)),
          );
          return await reply.code(existing || result.replayed ? 200 : 201).send(result.payment);
        } catch (error) {
          if (!existing && error instanceof ApplicationError && error.status < 500)
            await idem.delete(id, key);
          if (error instanceof ApplicationError && error.status === 503)
            reply.header("Retry-After", "1");
          throw error;
        }
      } finally {
        await idem.release(id, key, lock);
      }
    },
  );
}
