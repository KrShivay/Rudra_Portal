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
  createUpiCollectionSchema,
  upiCollectionPageSchema,
  upiCollectionParamsSchema,
  upiCollectionQuerySchema,
  upiCollectionSchema,
  upiLimitsSchema,
  upiQuoteRequestSchema,
  upiQuoteSchema,
} from "../../core/contract/upi.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, mapError, problemSchema } from "../../platform/errors.js";
import { createIdempotencyStore, requestHash } from "../../platform/idempotency.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
// Core business outcomes the agent can act on; anything else is a generic rejection.
const coreMessages = new Map([
  ["UPI_SERVICE_DISABLED", "UPI cash withdrawal is not enabled for your account"],
  ["UPI_LIMIT_EXCEEDED", "The daily UPI cash withdrawal limit is reached"],
  ["UPI_MOBILE_INVALID", "Enter a valid customer mobile number"],
  ["UPI_QR_EXPIRED", "The QR has expired"],
  ["UPI_DUPLICATE_COLLECTION", "A QR for this customer and amount is already waiting for payment"],
  ["UPI_COLLECTION_NOT_FOUND", "Collection not found"],
  ["UPI_STATE_INVALID", "The collection can no longer be cancelled"],
  ["AMOUNT_OUT_OF_RANGE", "The amount is outside the allowed limits"],
  ["QUOTE_INVALID", "The fee changed. Check the amount and try again"],
  ["IDEMPOTENCY_CONFLICT", "Idempotency conflict"],
]);
const createOperation = "upi.collection.created";
const cancelOperation = "upi.collection.cancelled";
const rate = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;

export async function coreUpiCall<T>(load: () => Promise<T>): Promise<T> {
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

export async function registerUpiRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "getUpiLimits"
      | "quoteUpi"
      | "createUpiCollection"
      | "listUpiCollections"
      | "getUpiCollection"
      | "cancelUpiCollection"
    >;
    database: Database;
    redis: Redis;
    config: Config;
    factors: Pick<ReturnType<typeof createFactorService>, "current">;
  },
) {
  const { core, redis, config } = deps;
  const idem = createIdempotencyStore(deps.database, redis, config.IDEMPOTENCY_LOCK_MS);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const access = new WeakMap<FastifyRequest, string>();
  const context = (r: FastifyRequest) => ({
    requestId: r.id,
    ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
  });
  api.addHook("preValidation", async (request, reply) => {
    const write = request.method === "POST";
    const { session, profile } = await deps.factors.current(request.cookies[sessionCookie], true);
    if (!profile.entitlements.some(({ serviceCode, enabled }) => enabled && serviceCode === "upi"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    // Money comes in, so no TPIN is needed (as for wallet top-up); the other setup steps are.
    const required = profile.required.filter((item) => item !== "tpin_setup");
    if (write && required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", { required });
    const bucket = write ? "write" : "read";
    const key = `rl:upi:${bucket}:${session.agentId}`;
    const count = Number(await redis.eval(rate, 1, key, 60));
    if (count > (write ? config.MONEY_AGENT_LIMIT : 240)) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    access.set(request, session.agentId);
  });

  api.get(
    "/limits",
    {
      schema: { operationId: "getUpiLimits", response: { 200: upiLimitsSchema, ...errors } },
    },
    (r) => coreUpiCall(() => core.getUpiLimits(access.get(r)!, context(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "quoteUpi",
        body: upiQuoteRequestSchema,
        response: { 200: upiQuoteSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.quoteUpi(access.get(r)!, r.body, context(r))),
  );

  api.get(
    "/collections",
    {
      schema: {
        operationId: "listUpiCollections",
        querystring: upiCollectionQuerySchema,
        response: { 200: upiCollectionPageSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.listUpiCollections(access.get(r)!, r.query, context(r))),
  );

  api.get(
    "/collections/:id",
    {
      schema: {
        operationId: "getUpiCollection",
        params: upiCollectionParamsSchema,
        response: { 200: upiCollectionSchema, ...errors },
      },
    },
    (r) => coreUpiCall(() => core.getUpiCollection(access.get(r)!, r.params.id, context(r))),
  );

  api.post(
    "/collections/:id/cancel",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "cancelUpiCollection",
        params: upiCollectionParamsSchema,
        response: { 200: upiCollectionSchema, ...errors },
      },
    },
    async (r) => {
      const agentId = access.get(r)!;
      const collection = await coreUpiCall(() =>
        core.cancelUpiCollection(agentId, r.params.id, context(r)),
      );
      await deps.database.db.insert(auditLog).values({
        actorId: agentId,
        action: cancelOperation,
        ip: r.ip,
        requestId: r.id,
        target: collection.id,
      });
      return collection;
    },
  );

  api.post(
    "/collections",
    {
      bodyLimit: 4 * 1024,
      schema: {
        operationId: "createUpiCollection",
        headers: z
          .object({ "idempotency-key": z.uuid(), traceparent: z.string().optional() })
          .passthrough(),
        body: createUpiCollectionSchema.omit({ clientRef: true }),
        response: { 200: upiCollectionSchema, 201: upiCollectionSchema, ...errors },
      },
    },
    async (r, reply) => {
      const agentId = access.get(r)!;
      const key = r.headers["idempotency-key"];
      const input = r.body;
      const hash = requestHash(input);
      const token = await idem.acquire(agentId, key);
      if (!token) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }
      try {
        let clientRef: string;
        let replayed = false;
        const existing = await idem.find(agentId, key);
        if (existing) {
          if (
            existing.operation !== createOperation ||
            existing.requestHash !== hash ||
            !existing.resourceId
          )
            throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Idempotency conflict");
          clientRef = existing.resourceId;
          replayed = true;
        } else {
          clientRef = randomUUID();
          const at = new Date();
          await deps.database.db.transaction(async (tx) => {
            await idem.insert(tx, {
              agentId,
              key,
              operation: createOperation,
              requestHash: hash,
              resourceId: clientRef,
              responseStatus: 201,
              createdAt: at,
              expiresAt: new Date(at.getTime() + config.IDEMPOTENCY_TTL_SECONDS * 1000),
            });
            // No customer mobile number in the audit trail.
            await tx.insert(auditLog).values({
              actorId: agentId,
              action: createOperation,
              ip: r.ip,
              requestId: r.id,
              meta: { clientRef, amount: input.amount, payable: input.payable },
            });
          });
        }
        try {
          const result = await coreUpiCall(() =>
            core.createUpiCollection(agentId, { ...input, clientRef }, context(r)),
          );
          return await reply.code(replayed || result.replayed ? 200 : 201).send(result.collection);
        } catch (error) {
          // A Core rejection means nothing was created: free the key. A 503 keeps it, so a retry
          // re-sends the same clientRef and Core replays instead of creating a second QR.
          if (!replayed && error instanceof ApplicationError && error.status !== 503)
            await idem.delete(agentId, key);
          if (error instanceof ApplicationError && error.status === 503)
            return await reply
              .header("Retry-After", "1")
              .code(503)
              .type("application/problem+json")
              .send(mapError(error, r.id));
          throw error;
        }
      } finally {
        await idem.release(agentId, key, token);
      }
    },
  );
}
