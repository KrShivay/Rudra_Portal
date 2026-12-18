import { coreOperations } from "../../core/contract/paths.js";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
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
  aepsAuthenticateSchema,
  aepsAuthenticatedSchema,
  aepsAuthenticationSchema,
  aepsBankSchema,
  aepsBanksSchema,
} from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { entitlements } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import type { AepsCatalogue } from "./catalogue.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

export async function registerAepsRoutes(
  app: FastifyInstance,
  deps: {
    catalogue: AepsCatalogue;
    core: CoreClient;
    database: Database;
    redis: Redis;
    factors: Pick<ReturnType<typeof createFactorService>, "current"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const agentIds = new WeakMap<FastifyRequest, string>();
  api.addHook("preValidation", async (request, reply) => {
    const { session } = await currentFor(request, true);
    const [row] = await deps.database.db
      .select({ enabled: entitlements.enabled })
      .from(entitlements)
      .where(and(eq(entitlements.agentId, session.agentId), eq(entitlements.serviceCode, "aeps")))
      .limit(1);
    if (!row?.enabled)
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
        reason: "AEPS_SERVICE_DISABLED",
      });

    agentIds.set(request, session.agentId);
    const authenticate = request.method === "POST";
    const operation = request.routeOptions.schema?.operationId;
    const key = `rl:aeps:${authenticate ? operation : "read"}:${session.agentId}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        authenticate ? 600 : 60,
      ),
    );
    if (count > (authenticate ? 5 : 120)) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "AEPS_ROUTE_QUOTA_EXCEEDED",
      });
    }
  });

  async function call<T>(load: () => Promise<T>, request: FastifyRequest, reply: FastifyReply) {
    try {
      return await load();
    } catch (error) {
      if (error instanceof CoreProblemError && error.status === 422) {
        if (error.code === "AMOUNT_OUT_OF_RANGE")
          throw new ApplicationError(422, error.code, "Amount is outside AePS bank limits", {
            reason: "AEPS_CORE_AMOUNT_OUTSIDE_LIMITS",
            fieldErrors: { amount: "FIELD_PG_AMOUNT_RANGE" },
          });
        if (error.code === "OTP_INVALID")
          throw new ApplicationError(422, error.code, "Invalid customer OTP", {
            reason: "AEPS_CORE_CUSTOMER_OTP_INVALID",
            fieldErrors: { otp: "FIELD_PG_OTP_INVALID" },
          });
        if (error.code === "AEPS_INTENT_REQUIRED" || error.code === "KYC_FAILED")
          throw new ApplicationError(422, error.code, error.code, {
            reason: "AEPS_CORE_INTENT_OR_KYC_REJECTED",
          });
        if (error.code === "AGENT_AUTH_FAILED")
          throw new ApplicationError(422, error.code, "Agent biometric authentication failed", {
            reason: "AEPS_CORE_AGENT_BIOMETRIC_REJECTED",
          });
        throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
          reason: "AEPS_CORE_UNMAPPED_PROBLEM",
        });
      }
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        (error instanceof CoreProblemError && error.status >= 500)
      ) {
        const retry = "retryAfterSeconds" in error ? (error.retryAfterSeconds ?? 1) : 1;
        // Throw rather than send here: a handler that sends and then resolves undefined is
        // replied to twice by Fastify while async onSend hooks run. The error handler keeps this header.
        reply.header("Retry-After", String(retry));
        throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
          reason: "CORE_AEPS_CALL_UNAVAILABLE",
        });
      }
      throw error;
    }
  }

  api.get(
    "/limits",
    {
      schema: {
        operationId: "getAepsLimits",
        response: { 200: coreOperations.getAepsLimits.responses[200], ...errors },
      },
    },
    (r, reply) => call(() => deps.core.getAepsLimits(context(r)), r, reply),
  );
  api.post(
    "/intents",
    {
      schema: {
        operationId: "startAepsIntent",
        body: coreOperations.startAepsIntent.body,
        response: { 200: coreOperations.startAepsIntent.responses[200], ...errors },
      },
    },
    (r, reply) =>
      call(() => deps.core.startAepsIntent(agentIds.get(r)!, r.body, context(r)), r, reply),
  );
  api.post(
    "/intents/:intentId/proofs",
    {
      bodyLimit: 64 * 1024,
      schema: {
        operationId: "proveAepsIntent",
        params: coreOperations.proveAepsIntent.params.omit({ agentId: true }),
        body: coreOperations.proveAepsIntent.body,
        response: { 200: coreOperations.proveAepsIntent.responses[200], ...errors },
      },
    },
    (r, reply) =>
      call(
        () => deps.core.proveAepsIntent(agentIds.get(r)!, r.params.intentId, r.body, context(r)),
        r,
        reply,
      ),
  );

  api.get(
    "/banks",
    {
      schema: {
        operationId: "listAepsBanks",
        response: {
          200: aepsBanksSchema.extend({ recent: z.array(aepsBankSchema).max(5) }),
          ...errors,
        },
      },
    },
    (r, reply) => call(() => deps.catalogue.forAgent(agentIds.get(r)!, context(r)), r, reply),
  );

  api.get(
    "/authentication",
    {
      schema: {
        operationId: "getAepsAuthentication",
        response: { 200: aepsAuthenticationSchema, ...errors },
      },
    },
    (r, reply) =>
      call(() => deps.core.getAepsAuthentication(agentIds.get(r)!, context(r)), r, reply),
  );

  api.post(
    "/authenticate",
    {
      bodyLimit: 64 * 1024,
      schema: {
        operationId: "authenticateAepsAgent",
        body: aepsAuthenticateSchema,
        response: {
          200: aepsAuthenticatedSchema,
          413: problemSchema,
          ...errors,
        },
      },
    },
    (r, reply) =>
      call(() => deps.core.authenticateAepsAgent(agentIds.get(r)!, r.body, context(r)), r, reply),
  );
}
