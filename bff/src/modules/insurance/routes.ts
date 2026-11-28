import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { CoreClient } from "../../core/contract/client.js";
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

const coreMessages = new Map([
  ["LIC_POLICY_NOT_FOUND", "No LIC policy matches these details"],
  ["LIC_ALREADY_PAID", "This LIC premium has already been paid"],
  ["LIC_PAYMENT_IN_PROGRESS", "A payment is pending for this LIC premium"],
  ["LIC_PAYMENT_NOT_FOUND", "Payment not found"],
  ["QUOTE_INVALID", "Fetch the premium again and review the new quote"],
  ["IDEMPOTENCY_CONFLICT", "Payment details changed"],
  ["VALIDATION_ERROR", "Request rejected"],
]);

const coreInsuranceCall = createCoreCaller(coreMessages);

export async function registerInsuranceRoutes(
  app: FastifyInstance,
  deps: ServiceRouteDeps & {
    core: Pick<
      CoreClient,
      | "listInsuranceRenewals"
      | "fetchLicPolicy"
      | "quoteLicPremium"
      | "payLicPremium"
      | "listLicPayments"
      | "getLicPayment"
    >;
  },
) {
  const { core, config } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const { agentId, executeIdempotent } = createServiceContext(api, "insurance", deps);

  api.post(
    "/renewals/search",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "listInsuranceRenewals",
        body: insuranceRenewalQuerySchema,
        response: { 200: insuranceRenewalsSchema, ...routeErrors },
      },
    },
    (r) =>
      coreInsuranceCall(() => core.listInsuranceRenewals(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/lic/fetch",
    {
      bodyLimit: 1024,
      config: { bucket: "fetch", limit: 20 } satisfies RouteLimitConfig,
      schema: {
        operationId: "fetchLicPolicy",
        body: licFetchRequestSchema,
        response: { 200: licPolicySchema, ...routeErrors },
      },
    },
    (r) => coreInsuranceCall(() => core.fetchLicPolicy(agentId(r), r.body, requestContext(r))),
  );

  api.post(
    "/lic/quote",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "quoteLicPremium",
        body: licQuoteRequestSchema,
        response: { 200: licQuoteSchema, ...routeErrors },
      },
    },
    (r) => coreInsuranceCall(() => core.quoteLicPremium(agentId(r), r.body, requestContext(r))),
  );

  api.get(
    "/lic/payments",
    {
      schema: {
        operationId: "listLicPayments",
        querystring: licHistoryQuerySchema,
        response: { 200: licHistorySchema, ...routeErrors },
      },
    },
    (r) => coreInsuranceCall(() => core.listLicPayments(agentId(r), r.query, requestContext(r))),
  );

  api.get(
    "/lic/payments/:id",
    {
      schema: {
        operationId: "getLicPayment",
        params: licPaymentIdSchema,
        response: { 200: licPaymentSchema, ...routeErrors },
      },
    },
    (r) => coreInsuranceCall(() => core.getLicPayment(agentId(r), r.params.id, requestContext(r))),
  );

  api.post(
    "/lic/payments",
    {
      config: { bucket: "create", limit: config.MONEY_AGENT_LIMIT } satisfies RouteLimitConfig,
      bodyLimit: 4096,
      schema: {
        operationId: "payLicPremium",
        headers: idempotencyHeadersSchema,
        body: licPayRequestSchema.extend({ tpin: tpinSchema }),
        response: { 200: licPaymentSchema, 201: licPaymentSchema, ...routeErrors },
      },
    },
    (request, reply) =>
      executeIdempotent({
        request,
        reply,
        operation: "insurance.lic.payment.requested",
        normalizeKey: true,
        auditMeta: (payment) => ({ total: payment.expectedTotal }),
        submit: async ({ agentId: id, payload, clientRef }) => {
          const result = await coreInsuranceCall(() =>
            core.payLicPremium(id, { ...payload, clientRef }, requestContext(request)),
          );
          return { resource: result.payment, replayed: result.replayed };
        },
      }),
  );
}
