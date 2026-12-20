import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  cmsBillersSchema,
  cmsFetchRequestSchema,
  cmsHistoryQuerySchema,
  cmsHistorySchema,
  cmsPaymentIdSchema,
  cmsPaymentSchema,
  cmsPayRequestSchema,
  cmsQuoteRequestSchema,
  cmsQuoteSchema,
  cmsReferenceSchema,
} from "../../core/contract/cms.js";
import {
  createCoreCaller,
  createServiceContext,
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
  tpinSchema,
  type RouteLimitConfig,
  type ServiceRouteDeps,
} from "../bill-collect/routes.js";

import { moneyProblemSchema } from "../../platform/errors.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import { callMoneySubmit } from "../../platform/money-create.js";

import {
  cmsDepositionMessage,
  registerCmsDepositionRoutes,
  type CmsDepositionCore,
} from "./deposition-routes.js";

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

const cmsPaymentResponseSchema = cmsPaymentSchema.extend({ message: z.string().optional() });

const coreCmsCall = createCoreCaller(coreMessages);

export async function registerCmsRoutes(
  app: FastifyInstance,
  deps: ServiceRouteDeps & {
    core: Pick<
      CoreClient,
      | "listCmsBillers"
      | "fetchCmsReference"
      | "quoteCmsPayment"
      | "payCms"
      | "listCmsPayments"
      | "getCmsPayment"
    > &
      CmsDepositionCore;
  },
) {
  const { core, config } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const context = createServiceContext(api, "cms", deps);
  const { agentId, executeIdempotent } = context;
  registerCmsDepositionRoutes(api, deps, context);

  api.get(
    "/billers",
    {
      schema: {
        operationId: "listCmsBillers",
        response: { 200: cmsBillersSchema, ...routeErrors },
      },
    },
    (r) => coreCmsCall(() => core.listCmsBillers(agentId(r), requestContext(r))),
  );

  api.post(
    "/fetch",
    {
      bodyLimit: 8192,
      config: { bucket: "fetch", limit: 20 } satisfies RouteLimitConfig,
      schema: {
        operationId: "fetchCmsReference",
        body: cmsFetchRequestSchema,
        response: { 200: cmsReferenceSchema, ...routeErrors },
      },
    },
    (r) => coreCmsCall(() => core.fetchCmsReference(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/quote",
    {
      bodyLimit: 1024,
      config: { bucket: "quote", limit: 30 } satisfies RouteLimitConfig,
      schema: {
        operationId: "quoteCmsPayment",
        body: cmsQuoteRequestSchema,
        response: { 200: cmsQuoteSchema, ...routeErrors },
      },
    },
    (r) => coreCmsCall(() => core.quoteCmsPayment(agentId(r), r.body, requestContext(r))),
  );

  api.get(
    "/payments",
    {
      schema: {
        operationId: "listCmsPayments",
        querystring: cmsHistoryQuerySchema,
        response: { 200: cmsHistorySchema, ...routeErrors },
      },
    },
    (r) => coreCmsCall(() => core.listCmsPayments(agentId(r), r.query, requestContext(r))),
  );

  api.get(
    "/payments/:id",
    {
      schema: {
        operationId: "getCmsPayment",
        params: cmsPaymentIdSchema,
        response: { 200: cmsPaymentResponseSchema, ...routeErrors },
      },
    },
    async (r) => {
      const payment = await coreCmsCall(() =>
        core.getCmsPayment(agentId(r), r.params.id, requestContext(r)),
      );
      return {
        ...payment,
        message:
          payment.kind === "cash_pickup"
            ? cmsDepositionMessage(payment, r.headers["accept-language"])
            : outcomeMessage("cms", payment.status, r.headers["accept-language"], payment.reason),
      };
    },
  );

  api.post(
    "/payments",
    {
      config: { bucket: "create", limit: config.MONEY_AGENT_LIMIT } satisfies RouteLimitConfig,
      bodyLimit: 4096,
      schema: {
        operationId: "payCms",
        headers: idempotencyHeadersSchema,
        body: cmsPayRequestSchema.extend({ tpin: tpinSchema }),
        response: {
          200: cmsPaymentResponseSchema,
          201: cmsPaymentResponseSchema,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    (request, reply) =>
      executeIdempotent({
        request,
        reply,
        operation: "cms.payment.requested",
        normalizeKey: true,
        schema: cmsPaymentResponseSchema,
        present: (payment) => ({
          ...payment,
          message: outcomeMessage(
            "cms",
            payment.status,
            request.headers["accept-language"],
            payment.reason,
          ),
        }),
        auditMeta: (payment) => ({ total: payment.expectedTotal }),
        submit: async ({ agentId: id, payload, clientRef }) => {
          const result = await coreCmsCall(() =>
            callMoneySubmit(() =>
              core.payCms(id, { ...payload, clientRef }, requestContext(request)),
            ),
          );
          return { resource: result.payment, replayed: result.replayed };
        },
      }),
  );
}
