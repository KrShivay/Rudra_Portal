import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../../core/contract/client.js";
import { coreOperations } from "../../core/contract/paths.js";
import type { Database } from "../../platform/db.js";
import { entitlements } from "../../platform/db-schema.js";
import { ApplicationError, mapError, problemSchema } from "../../platform/errors.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";
import type { BbpsCatalogue } from "./catalogue.js";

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

export async function registerBbpsRoutes(
  app: FastifyInstance,
  deps: {
    catalogue: BbpsCatalogue;
    database: Database;
    redis: Redis;
    factors: Pick<ReturnType<typeof createFactorService>, "current">;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const agentIds = new WeakMap<FastifyRequest, string>();
  api.addHook("preValidation", async (request, reply) => {
    const { session } = await deps.factors.current(request.cookies[sessionCookie], true);
    const [row] = await deps.database.db
      .select({ enabled: entitlements.enabled })
      .from(entitlements)
      .where(and(eq(entitlements.agentId, session.agentId), eq(entitlements.serviceCode, "bbps")))
      .limit(1);
    if (!row?.enabled)
      throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled");
    agentIds.set(request, session.agentId);
    const fetchingBill = request.routeOptions.url?.endsWith("/bills/fetch");
    const key = `rl:bbps:${fetchingBill ? "fetch" : "catalogue"}:${session.agentId}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        60,
      ),
    );
    if (count > (fetchingBill ? 30 : 120)) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests");
    }
  });

  async function read<T>(load: () => Promise<T>, request: FastifyRequest, reply: FastifyReply) {
    try {
      return await load();
    } catch (error) {
      if (error instanceof CoreProblemError && error.status === 404)
        throw new ApplicationError(404, "BILL_NOT_FOUND", "Bill not found");
      if (error instanceof CoreProblemError && error.status === 422)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Unprocessable Content");
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        (error instanceof CoreProblemError && error.status >= 500)
      ) {
        const retry = "retryAfterSeconds" in error ? (error.retryAfterSeconds ?? 1) : 1;
        const problem = mapError(
          new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable"),
          request.id,
        );
        void reply
          .header("Retry-After", String(retry))
          .code(503)
          .type("application/problem+json")
          .send(problem);
        return;
      }
      throw error;
    }
  }

  const categories = coreOperations.listBbpsCategories;
  api.get(
    "/categories",
    {
      schema: {
        operationId: "listBbpsCategories",
        response: { ...errors, 200: categories.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.categories(context(r)), r, reply),
  );
  const billers = coreOperations.listBbpsBillers;
  api.get(
    "/billers",
    {
      schema: {
        operationId: "listBbpsBillers",
        querystring: billers.query,
        response: { ...errors, 200: billers.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.listBillers(r.query, context(r)), r, reply),
  );
  const fetch = coreOperations.fetchBbpsBill;
  api.post(
    "/bills/fetch",
    {
      bodyLimit: 16 * 1024,
      schema: {
        operationId: "fetchBbpsBill",
        body: fetch.body,
        response: { 200: fetch.responses[200], ...errors, 413: problemSchema },
      },
    },
    (r, reply) =>
      read(() => deps.catalogue.fetchBill(agentIds.get(r)!, r.body, context(r)), r, reply),
  );
}
