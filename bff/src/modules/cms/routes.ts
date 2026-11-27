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
  cmsBillersSchema,
  cmsFetchRequestSchema,
  cmsHistoryQuerySchema,
  cmsHistorySchema,
  cmsPaymentIdSchema,
  cmsPaymentSchema,
  cmsPayRequestSchema,
  cmsReferenceSchema,
  cmsQuoteRequestSchema,
  cmsQuoteSchema,
} from "../../core/contract/cms.js";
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
  ["CMS_BILLER_NOT_FOUND", "Biller not found"],
  ["CMS_REFERENCE_NOT_FOUND", "No customer reference matches these details"],
  ["CMS_AMOUNT_MISMATCH", "The amount does not match the biller's payment rules"],
  ["CMS_ALREADY_PAID", "This collection has already been paid"],
  ["CMS_PAYMENT_IN_PROGRESS", "A payment is pending for this reference"],
  ["CMS_PAYMENT_NOT_FOUND", "Payment not found"],
  ["QUOTE_INVALID", "Fetch the reference again and review the new quote"],
  ["IDEMPOTENCY_CONFLICT", "Payment details changed"],
  ["VALIDATION_ERROR", "Check the biller's required fields"],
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

async function coreCmsCall<T>(load: () => Promise<T>): Promise<T> {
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

export async function registerCmsRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "listCmsBillers"
      | "fetchCmsReference"
      | "quoteCmsPayment"
      | "payCms"
      | "listCmsPayments"
      | "getCmsPayment"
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
    if (!profile.entitlements.some((item) => item.enabled && item.serviceCode === "cms"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    const { cmsBucket, cmsLimit } = r.routeOptions.config as {
      cmsBucket?: string;
      cmsLimit?: number;
    };
    if (cmsBucket && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        required: profile.required,
      });
    const key = `rl:cms:${cmsBucket ?? "read"}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        key,
      ),
    );
    if (count > (cmsLimit ?? 240)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    sessions.set(r, session);
  });

  api.get(
    "/billers",
    {
      schema: {
        operationId: "listCmsBillers",
        response: { 200: cmsBillersSchema, ...errors },
      },
    },
    (r) => coreCmsCall(() => core.listCmsBillers(agentId(r), context(r))),
  );

  api.post(
    "/fetch",
    {
      bodyLimit: 8192,
      config: { cmsBucket: "fetch", cmsLimit: 20 },
      schema: {
        operationId: "fetchCmsReference",
        body: cmsFetchRequestSchema,
        response: { 200: cmsReferenceSchema, ...errors },
      },
    },
    (r) => coreCmsCall(() => core.fetchCmsReference(agentId(r), r.body, context(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 1024,
      config: { cmsBucket: "quote", cmsLimit: 30 },
      schema: {
        operationId: "quoteCmsPayment",
        body: cmsQuoteRequestSchema,
        response: { 200: cmsQuoteSchema, ...errors },
      },
    },
    (r) => coreCmsCall(() => core.quoteCmsPayment(agentId(r), r.body, context(r))),
  );

  api.get(
    "/payments",
    {
      schema: {
        operationId: "listCmsPayments",
        querystring: cmsHistoryQuerySchema,
        response: { 200: cmsHistorySchema, ...errors },
      },
    },
    (r) => coreCmsCall(() => core.listCmsPayments(agentId(r), r.query, context(r))),
  );

  api.get(
    "/payments/:id",
    {
      schema: {
        operationId: "getCmsPayment",
        params: cmsPaymentIdSchema,
        response: { 200: cmsPaymentSchema, ...errors },
      },
    },
    (r) => coreCmsCall(() => core.getCmsPayment(agentId(r), r.params.id, context(r))),
  );

  api.post(
    "/payments",
    {
      config: { cmsBucket: "create", cmsLimit: config.MONEY_AGENT_LIMIT },
      bodyLimit: 4096,
      schema: {
        operationId: "payCms",
        headers: idempotencyHeaders,
        body: cmsPayRequestSchema.extend({ tpin }),
        response: { 200: cmsPaymentSchema, 201: cmsPaymentSchema, ...errors },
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
        const operation = "cms.payment.requested";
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
          const result = await coreCmsCall(() =>
            core.payCms(id, { ...payment, clientRef }, context(r)),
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
