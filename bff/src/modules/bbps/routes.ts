import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../../core/contract/client.js";
import { bbpsQuoteRequestSchema } from "../../core/contract/schemas.js";
import { coreOperations } from "../../core/contract/paths.js";
import type { Database } from "../../platform/db.js";
import { assertServiceEnabled, type ServiceCatalogueStore } from "../../platform/service-access.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import { bbpsCategoryNames } from "../../platform/messages/catalogue.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import type { BbpsCatalogue } from "./catalogue.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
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
    factors: Pick<ReturnType<typeof createFactorService>, "current"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    serviceCatalogue?: ServiceCatalogueStore;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const agentIds = new WeakMap<FastifyRequest, string>();
  const complaintOperations = new Set([
    "listBbpsComplaintReasons",
    "raiseBbpsComplaint",
    "listBbpsComplaints",
  ]);
  api.addHook("preValidation", async (request, reply) => {
    const { session } = await currentFor(request, true);
    const operation = request.routeOptions.schema?.operationId;
    if (!operation || !complaintOperations.has(operation)) {
      await assertServiceEnabled("BBPS_SERVICE_DISABLED", {
        serviceCode: "bbps",
        agentId: session.agentId,
        catalogue: deps.serviceCatalogue,
        db: deps.database.db,
      });
    }
    agentIds.set(request, session.agentId);
    const limiter = request.routeOptions.url?.endsWith("/payments/quote")
      ? "quote"
      : request.method === "POST"
        ? "fetch"
        : "catalogue";
    const key = `rl:bbps:${limiter}:${session.agentId}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        60,
      ),
    );
    if (count > (limiter === "catalogue" ? 120 : 30)) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "BBPS_ROUTE_QUOTA_EXCEEDED",
      });
    }
  });

  async function read<T>(load: () => Promise<T>, request: FastifyRequest, reply: FastifyReply) {
    try {
      return await load();
    } catch (error) {
      if (error instanceof CoreProblemError && error.status === 404) {
        if (error.code === "TRANSACTION_NOT_FOUND")
          throw new ApplicationError(404, "TRANSACTION_NOT_FOUND", "BBPS transaction not found", {
            reason: "BBPS_CORE_TRANSACTION_MISSING",
          });
        throw new ApplicationError(404, "BILL_NOT_FOUND", "Bill not found", {
          reason: "BBPS_CORE_BILL_MISSING",
        });
      }
      if (error instanceof CoreProblemError && error.status === 409) {
        if (error.code === "COMPLAINT_ALREADY_EXISTS")
          throw new ApplicationError(
            409,
            "COMPLAINT_ALREADY_EXISTS",
            "A complaint has already been raised for this transaction",
            { reason: "BBPS_CORE_COMPLAINT_ALREADY_FILED" },
          );
        if (error.code === "COMPLAINT_NOT_ALLOWED")
          throw new ApplicationError(
            409,
            "COMPLAINT_NOT_ALLOWED",
            "Complaints can only be raised for successful BBPS transactions",
            { reason: "BBPS_CORE_COMPLAINT_TRANSACTION_INELIGIBLE" },
          );
      }
      if (error instanceof CoreProblemError && error.status === 422)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Unprocessable Content", {
          reason: "BBPS_CORE_REQUEST_VALIDATION_REJECTED",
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
          reason: "CORE_BBPS_READ_UNAVAILABLE",
        });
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
    (r, reply) =>
      read(
        async () => {
          const { items } = await deps.catalogue.categories(context(r));
          const language = selectMessageLanguage(r.headers["accept-language"]);
          const vary = reply.getHeader("Vary");
          reply.header("Vary", vary ? `${vary}, Accept-Language` : "Accept-Language");
          reply.header("Content-Language", language);
          return {
            items: items.map((item) => ({
              ...item,
              name: bbpsCategoryNames.get(item.code)?.[language] ?? item.name,
            })),
          };
        },
        r,
        reply,
      ),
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
  api.post(
    "/payments/quote",
    {
      bodyLimit: 16 * 1024,
      schema: {
        operationId: "quoteBbpsPayment",
        body: bbpsQuoteRequestSchema,
        response: {
          200: coreOperations.quoteBbpsPayment.responses[200],
          ...errors,
          413: problemSchema,
        },
      },
    },
    (r, reply) =>
      read(() => deps.catalogue.quotePayment(agentIds.get(r)!, r.body, context(r)), r, reply),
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
  const consentStatus = coreOperations.getBbpsConsent;
  api.get(
    "/consent",
    {
      schema: {
        operationId: "getBbpsConsent",
        response: { ...errors, 200: consentStatus.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.getConsent(agentIds.get(r)!, context(r)), r, reply),
  );
  const submitConsent = coreOperations.submitBbpsConsent;
  api.post(
    "/consent",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "submitBbpsConsent",
        body: submitConsent.body,
        response: { ...errors, 200: submitConsent.responses[200] },
      },
    },
    (r, reply) =>
      read(() => deps.catalogue.submitConsent(agentIds.get(r)!, r.body, context(r)), r, reply),
  );
  const complaintReasons = coreOperations.listBbpsComplaintReasons;
  api.get(
    "/complaints/reasons",
    {
      schema: {
        operationId: "listBbpsComplaintReasons",
        response: { ...errors, 200: complaintReasons.responses[200] },
      },
    },
    (r, reply) => read(() => deps.catalogue.complaintReasons(context(r)), r, reply),
  );
  const raiseComplaint = coreOperations.raiseBbpsComplaint;
  api.post(
    "/complaints",
    {
      bodyLimit: 4096,
      schema: {
        operationId: "raiseBbpsComplaint",
        body: raiseComplaint.body,
        response: { ...errors, 201: raiseComplaint.responses[201] },
      },
    },
    async (r, reply) => {
      const created = await read(
        () => deps.catalogue.raiseComplaint(agentIds.get(r)!, r.body, context(r)),
        r,
        reply,
      );
      if (created && !reply.sent) return reply.code(201).send(created);
    },
  );
  const listComplaints = coreOperations.listBbpsComplaints;
  api.get(
    "/complaints",
    {
      schema: {
        operationId: "listBbpsComplaints",
        querystring: listComplaints.query,
        response: { ...errors, 200: listComplaints.responses[200] },
      },
    },
    (r, reply) =>
      read(() => deps.catalogue.listComplaints(agentIds.get(r)!, r.query, context(r)), r, reply),
  );
}
