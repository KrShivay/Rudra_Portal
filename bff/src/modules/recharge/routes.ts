import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import {
  type CoreCallContext,
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../../core/contract/client.js";
import { coreOperations } from "../../core/contract/paths.js";
import type { Database } from "../../platform/db.js";
import { entitlements } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import type { createKeyring } from "../../platform/keyring.js";
import type { RechargeCatalogue } from "./catalogue.js";
import {
  createRechargeSuggestionsReader,
  rechargeSuggestionsQuerySchema,
  rechargeSuggestionsResponseSchema,
  type RechargeSuggestionsQuery,
  type RechargeSuggestionsResponse,
} from "./suggestions.js";

type Keyring = Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
type SuggestionsReader = (
  agentId: string,
  query: RechargeSuggestionsQuery,
  context: CoreCallContext,
) => Promise<RechargeSuggestionsResponse>;

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

export async function registerRechargeRoutes(
  app: FastifyInstance,
  deps: {
    catalogue: RechargeCatalogue;
    database: Database;
    redis: Redis;
    factors: Pick<ReturnType<typeof createFactorService>, "current"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    keyring?: Keyring;
    suggestions?: SuggestionsReader;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  api.addHook("preValidation", async (request, reply) => {
    const { session } = await currentFor(request, true);
    const [row] = await deps.database.db
      .select({ enabled: entitlements.enabled })
      .from(entitlements)
      .where(
        and(eq(entitlements.agentId, session.agentId), eq(entitlements.serviceCode, "recharge")),
      )
      .limit(1);
    if (!row?.enabled)
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
        reason: "RECHARGE_SERVICE_DISABLED",
      });
    const lookup =
      request.routeOptions.url?.endsWith("/lookup") ||
      request.routeOptions.url?.endsWith("/dth/customer-info");
    const key = `rl:recharge:${lookup ? "lookup" : "catalogue"}:${session.agentId}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        60,
      ),
    );
    if (count > (lookup ? 30 : 120)) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "RECHARGE_ROUTE_QUOTA_EXCEEDED",
      });
    }
  });

  async function read<T>(load: () => Promise<T>, request: FastifyRequest, reply: FastifyReply) {
    try {
      return await load();
    } catch (error) {
      if (error instanceof CoreProblemError && error.status === 404)
        throw new ApplicationError(
          404,
          error.code === "CUSTOMER_NOT_FOUND" ? "CUSTOMER_NOT_FOUND" : "NOT_FOUND",
          error.code === "CUSTOMER_NOT_FOUND"
            ? "Subscriber details not found"
            : "Operator not found",
          { reason: "RECHARGE_CORE_SUBSCRIBER_OR_OPERATOR_MISSING" },
        );
      if (error instanceof CoreProblemError && error.status === 422)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Unprocessable Content", {
          reason: "RECHARGE_CORE_REQUEST_VALIDATION_REJECTED",
        });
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
          reason: "CORE_RECHARGE_READ_UNAVAILABLE",
        });
      }
      throw error;
    }
  }

  const operators = coreOperations.listRechargeOperators;
  api.get(
    "/operators",
    {
      schema: {
        operationId: "listRechargeOperators",
        querystring: operators.query,
        response: { ...errors, 200: operators.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.operators(r.query, context(r)), r, reply),
  );
  const circles = coreOperations.listRechargeCircles;
  api.get(
    "/circles",
    {
      schema: {
        operationId: "listRechargeCircles",
        response: { ...errors, 200: circles.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.circles(context(r)), r, reply),
  );
  const lookup = coreOperations.lookupRechargeNumber;
  api.post(
    "/lookup",
    {
      schema: {
        operationId: "lookupRechargeNumber",
        body: lookup.query,
        response: { ...errors, 200: lookup.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.lookup(r.body, context(r)), r, reply),
  );
  const suggestionsReader =
    deps.suggestions ??
    (deps.keyring
      ? createRechargeSuggestionsReader(deps.database, deps.catalogue, deps.keyring)
      : undefined);

  api.get(
    "/suggestions",
    {
      schema: {
        operationId: "getRechargeSuggestions",
        querystring: rechargeSuggestionsQuerySchema,
        response: { ...errors, 200: rechargeSuggestionsResponseSchema },
      },
    },
    async (r) => {
      if (!suggestionsReader) {
        throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
          reason: "RECHARGE_SUGGESTIONS_UNAVAILABLE",
        });
      }
      const { session } = await currentFor(r, true);
      return suggestionsReader(session.agentId, r.query, context(r));
    },
  );
  const plans = coreOperations.listRechargePlans;
  api.get(
    "/plans",
    {
      schema: {
        operationId: "listRechargePlans",
        querystring: plans.query,
        response: { ...errors, 200: plans.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.plans(r.query, context(r)), r, reply),
  );
  const ottPlans = coreOperations.listOttPlans;
  api.get(
    "/ott/plans",
    {
      schema: {
        operationId: "listOttPlans",
        querystring: ottPlans.query,
        response: { ...errors, 200: ottPlans.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.ottPlans(r.query, context(r)), r, reply),
  );
  const dthInfo = coreOperations.getDthCustomerInfo;
  api.post(
    "/dth/customer-info",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "getDthCustomerInfo",
        body: dthInfo.body,
        response: { ...errors, 200: dthInfo.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.dthCustomerInfo(r.body, context(r)), r, reply),
  );
}
