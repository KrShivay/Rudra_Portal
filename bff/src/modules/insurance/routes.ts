import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  insurancePartnersSchema,
  insuranceRenewalIdSchema,
  insuranceRenewalQuerySchema,
  insuranceRenewalRedirectSchema,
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

import { moneyProblemSchema } from "../../platform/errors.js";
import { outcomeMessage } from "../../platform/messages/index.js";
import { callMoneySubmit } from "../../platform/money-create.js";

const coreMessages = new Map([
  ["LIC_POLICY_NOT_FOUND", "No LIC policy matches these details"],
  ["LIC_ALREADY_PAID", "This LIC premium has already been paid"],
  ["LIC_PAYMENT_IN_PROGRESS", "A payment is pending for this LIC premium"],
  ["LIC_PAYMENT_NOT_FOUND", "Payment not found"],
  ["RENEWAL_NOT_FOUND", "Insurance renewal not found"],
  ["QUOTE_INVALID", "Fetch the premium again and review the new quote"],
  ["IDEMPOTENCY_CONFLICT", "Payment details changed"],
  ["VALIDATION_ERROR", "Request rejected"],
]);

const licPaymentResponseSchema = licPaymentSchema.extend({ message: z.string().optional() });

const coreInsuranceCall = createCoreCaller(coreMessages);

export async function registerInsuranceRoutes(
  app: FastifyInstance,
  deps: ServiceRouteDeps & {
    core: Pick<
      CoreClient,
      | "listInsuranceRenewals"
      | "listInsurancePartners"
      | "getInsuranceRenewalRedirect"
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

  api.get(
    "/renewals/partners",
    {
      schema: {
        operationId: "listInsurancePartners",
        response: { 200: insurancePartnersSchema, ...routeErrors },
      },
    },
    (r) => coreInsuranceCall(() => core.listInsurancePartners(requestContext(r))),
  );

  api.post(
    "/renewals/:id/redirect",
    {
      bodyLimit: 256,
      schema: {
        operationId: "getInsuranceRenewalRedirect",
        params: insuranceRenewalIdSchema,
        response: { 200: insuranceRenewalRedirectSchema, ...routeErrors },
      },
    },
    (r) =>
      coreInsuranceCall(() =>
        core.getInsuranceRenewalRedirect(agentId(r), r.params.id, requestContext(r)),
      ),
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
        response: { 200: licPaymentResponseSchema, ...routeErrors },
      },
    },
    async (r) => {
      const payment = await coreInsuranceCall(() =>
        core.getLicPayment(agentId(r), r.params.id, requestContext(r)),
      );
      return {
        ...payment,
        message: outcomeMessage(
          "insurance",
          payment.status,
          r.headers["accept-language"],
          payment.reason,
        ),
      };
    },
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
        response: {
          200: licPaymentResponseSchema,
          201: licPaymentResponseSchema,
          ...routeErrors,
          500: moneyProblemSchema,
        },
      },
    },
    (request, reply) =>
      executeIdempotent({
        request,
        reply,
        operation: "insurance.lic.payment.requested",
        normalizeKey: true,
        schema: licPaymentResponseSchema,
        present: (payment) => ({
          ...payment,
          message: outcomeMessage(
            "insurance",
            payment.status,
            request.headers["accept-language"],
            payment.reason,
          ),
        }),
        auditMeta: (payment) => ({ total: payment.expectedTotal }),
        submit: async ({ agentId: id, payload, clientRef }) => {
          const result = await coreInsuranceCall(() =>
            callMoneySubmit(() =>
              core.payLicPremium(id, { ...payload, clientRef }, requestContext(request)),
            ),
          );
          return { resource: result.payment, replayed: result.replayed };
        },
      }),
  );
}
