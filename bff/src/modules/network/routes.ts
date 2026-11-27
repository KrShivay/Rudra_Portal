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
  networkConsentInputSchema,
  networkConsentSchema,
  networkHistoryQuerySchema,
  networkHistorySchema,
  networkIdSchema,
  networkLookupSchema,
  networkMembersQuerySchema,
  networkMembersSchema,
  networkQuoteRequestSchema,
  networkQuoteSchema,
  networkRecipientSchema,
  networkTransferRequestSchema,
  networkTransferSchema,
} from "../../core/contract/network.js";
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
  ["NETWORK_NOT_SENDER", "This account cannot send network transfers"],
  ["NETWORK_RECIPIENT_NOT_FOUND", "Recipient not found"],
  ["NETWORK_RECIPIENT_INACTIVE", "This agent is inactive"],
  ["NETWORK_NOT_CONSENTED", "This agent has not accepted network credit consent"],
  ["NETWORK_LIMIT_EXCEEDED", "Enter an amount within your transfer limit"],
  ["NETWORK_TRANSFER_NOT_FOUND", "Transfer not found"],
  ["NETWORK_CONSENT_CHANGED", "Review the current network credit consent terms"],
  ["QUOTE_INVALID", "Review a fresh quote before sending"],
  ["IDEMPOTENCY_CONFLICT", "Transfer details changed"],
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

async function coreNetworkCall<T>(load: () => Promise<T>): Promise<T> {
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

export async function registerNetworkRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "listNetworkMembers"
      | "lookupNetworkRecipient"
      | "quoteNetworkTransfer"
      | "createNetworkTransfer"
      | "listNetworkTransfers"
      | "getNetworkTransfer"
      | "getNetworkConsent"
      | "setNetworkConsent"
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
    if (!profile.entitlements.some((item) => item.enabled && item.serviceCode === "network"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    const { networkBucket = "read", networkSender } = r.routeOptions.config as {
      networkBucket?: "lookup" | "quote" | "create" | "consent";
      networkSender?: boolean;
    };
    if (networkSender && profile.role !== "distributor")
      throw new ApplicationError(
        403,
        "NETWORK_NOT_SENDER",
        "This account cannot send network transfers",
      );
    if ((networkBucket === "create" || networkBucket === "consent") && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        required: profile.required,
      });
    const limit = {
      read: 120,
      lookup: 15,
      quote: 30,
      create: config.MONEY_AGENT_LIMIT,
      consent: 10,
    }[networkBucket];
    const key = `rl:network:${networkBucket}:${session.agentId}`;
    const count = Number(
      await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
        1,
        key,
      ),
    );
    if (count > limit) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
    sessions.set(r, session);
  });

  api.post(
    "/members/search",
    {
      bodyLimit: 1024,
      config: { networkSender: true },
      schema: {
        operationId: "listNetworkMembers",
        body: networkMembersQuerySchema,
        response: { 200: networkMembersSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.listNetworkMembers(agentId(r), r.body, context(r))),
  );

  api.post(
    "/lookup",
    {
      bodyLimit: 1024,
      config: { networkBucket: "lookup", networkSender: true },
      schema: {
        operationId: "lookupNetworkRecipient",
        body: networkLookupSchema,
        response: { 200: networkRecipientSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.lookupNetworkRecipient(agentId(r), r.body, context(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 1024,
      config: { networkBucket: "quote", networkSender: true },
      schema: {
        operationId: "quoteNetworkTransfer",
        body: networkQuoteRequestSchema,
        response: { 200: networkQuoteSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.quoteNetworkTransfer(agentId(r), r.body, context(r))),
  );

  api.get(
    "/transfers",
    {
      schema: {
        operationId: "listNetworkTransfers",
        querystring: networkHistoryQuerySchema,
        response: { 200: networkHistorySchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.listNetworkTransfers(agentId(r), r.query, context(r))),
  );

  api.get(
    "/transfers/:id",
    {
      schema: {
        operationId: "getNetworkTransfer",
        params: networkIdSchema,
        response: { 200: networkTransferSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.getNetworkTransfer(agentId(r), r.params.id, context(r))),
  );

  api.get(
    "/consent",
    {
      schema: {
        operationId: "getNetworkConsent",
        response: { 200: networkConsentSchema, ...errors },
      },
    },
    (r) => coreNetworkCall(() => core.getNetworkConsent(agentId(r), context(r))),
  );

  api.put(
    "/consent",
    {
      bodyLimit: 1024,
      config: { networkBucket: "consent" },
      schema: {
        operationId: "setNetworkConsent",
        body: networkConsentInputSchema,
        response: { 200: networkConsentSchema, ...errors },
      },
    },
    async (r) => {
      await database.db.insert(auditLog).values({
        ...audit(r, "network.consent.requested", r.body.managerId),
        meta: { accepted: r.body.accepted, termsVersion: r.body.termsVersion },
      });
      return coreNetworkCall(() => core.setNetworkConsent(agentId(r), r.body, context(r)));
    },
  );

  api.post(
    "/transfers",
    {
      config: { networkBucket: "create", networkSender: true },
      bodyLimit: 4096,
      schema: {
        operationId: "createNetworkTransfer",
        headers: idempotencyHeaders,
        body: networkTransferRequestSchema.extend({ tpin }),
        response: { 200: networkTransferSchema, 201: networkTransferSchema, ...errors },
      },
    },
    async (r, reply) => {
      const id = agentId(r);
      const key = r.headers["idempotency-key"].toLowerCase();
      const { tpin, ...transfer } = r.body;
      await factors.verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
      const hash = requestHash(transfer);
      const lock = await idem.acquire(id, key);
      if (!lock) {
        reply.header("Retry-After", "1");
        throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress");
      }
      try {
        const operation = "network.transfer.requested";
        const existing = await idem.find(id, key);
        if (
          existing &&
          (existing.operation !== operation ||
            existing.requestHash !== hash ||
            !existing.resourceId)
        )
          throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Transfer details changed");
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
              meta: { total: transfer.expectedTotal },
            });
          });
        }
        try {
          const result = await coreNetworkCall(() =>
            core.createNetworkTransfer(id, { ...transfer, clientRef }, context(r)),
          );
          return await reply.code(existing || result.replayed ? 200 : 201).send(result.transfer);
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
