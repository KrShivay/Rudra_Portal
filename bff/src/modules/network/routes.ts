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
import { ApplicationError, moneyProblemSchema, problemSchema } from "../../platform/errors.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import { callMoneySubmit, createMoneySubmitter } from "../../platform/money-create.js";
import type { Session } from "../../platform/session.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";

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
const networkTransferResponseSchema = networkTransferSchema.extend({
  message: z.string().optional(),
});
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
      if (message && error.code === "IDEMPOTENCY_CONFLICT")
        throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
          reason: "CORE_NETWORK_IDEMPOTENCY_CONFLICT",
        });
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "NETWORK_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "NETWORK_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_NETWORK_CALL_UNAVAILABLE",
      });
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
    factors: Pick<ReturnType<typeof createFactorService>, "current" | "verifyTpin"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    events?: { scheduleStandaloneCheck?(id: string, attempt: number): Promise<void> };
  },
) {
  const { core, database, redis, config, factors } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(factors.current, factors.currentFor);
  const sessions = new WeakMap<FastifyRequest, Session>();
  const submitMoney = createMoneySubmitter(database, redis, config, app.log);
  const session = (r: FastifyRequest) => sessions.get(r)!;
  const agentId = (r: FastifyRequest) => session(r).agentId;
  const audit = (r: FastifyRequest, action: string, target?: string) => ({
    actorId: agentId(r),
    action,
    requestId: r.id,
    target,
  });

  api.addHook("preValidation", async (r, reply) => {
    const { session, profile } = await currentFor(r, true);
    if (!profile.entitlements.some((item) => item.enabled && item.serviceCode === "network"))
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
        reason: "NETWORK_SERVICE_DISABLED",
      });
    const { networkBucket = "read", networkSender } = r.routeOptions.config as {
      networkBucket?: "lookup" | "quote" | "create" | "consent";
      networkSender?: boolean;
    };
    if (networkSender && profile.role !== "distributor")
      throw new ApplicationError(
        403,
        "NETWORK_NOT_SENDER",
        "This account cannot send network transfers",
        { reason: "NETWORK_SENDER_ROLE_REQUIRED" },
      );
    if ((networkBucket === "create" || networkBucket === "consent") && profile.required.length)
      throw new ApplicationError(403, "SETUP_REQUIRED", "Account setup required", {
        reason: "NETWORK_ACCOUNT_SETUP_INCOMPLETE",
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
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "NETWORK_ROUTE_QUOTA_EXCEEDED",
      });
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
        response: { 200: networkTransferResponseSchema, ...errors },
      },
    },
    async (r) => {
      const transfer = await coreNetworkCall(() =>
        core.getNetworkTransfer(agentId(r), r.params.id, context(r)),
      );
      return {
        ...transfer,
        message: outcomeMessage(
          "network",
          transfer.status,
          r.headers["accept-language"],
          transfer.reason,
        ),
      };
    },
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
        response: {
          200: networkTransferResponseSchema,
          201: networkTransferResponseSchema,
          ...errors,
          500: moneyProblemSchema,
        },
      },
    },
    async (r, reply) => {
      const id = agentId(r);
      const key = normalizeIdempotencyKey(r.headers["idempotency-key"]);
      const { tpin, ...transfer } = r.body;
      await factors.verifyTpin(session(r), tpin, { requestId: r.id, ip: r.ip }, key);
      const operation = "network.transfer.requested";
      return submitMoney({
        agentId: id,
        key,
        operation,
        input: transfer,
        audit: (clientRef) => ({
          ...audit(r, operation, clientRef),
          meta: { total: transfer.expectedTotal },
        }),
        reply,
        schema: networkTransferResponseSchema,
        present: (resource) => ({
          ...resource,
          message: outcomeMessage(
            "network",
            resource.status,
            r.headers["accept-language"],
            resource.reason,
          ),
        }),
        conflictMessage: "Transfer details changed",
        reconcile: {
          service: "network",
          scheduleCheck: deps.events?.scheduleStandaloneCheck,
        },
        submit: async (clientRef) => {
          const result = await coreNetworkCall(() =>
            callMoneySubmit(() =>
              core.createNetworkTransfer(id, { ...transfer, clientRef }, context(r)),
            ),
          );
          return { resource: result.transfer, replayed: result.replayed };
        },
      });
    },
  );
}
