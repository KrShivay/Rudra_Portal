import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  agentReportWindow,
  agentReportWindowMessage,
  paymentServiceCodeSchema,
  refundDetailSchema,
  refundPageSchema,
  refundQueryFields,
  transactionParamsSchema,
} from "../../core/contract/schemas.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import {
  readCoreReport,
  reportErrors,
  reportUnavailable,
  requireReportAccess,
  type ReportFactors,
} from "./access.js";

const refundFilters = refundQueryFields
  .extend({ service: paymentServiceCodeSchema.optional() })
  .refine(agentReportWindow, agentReportWindowMessage);

export async function registerRefundRoutes(
  app: FastifyInstance,
  deps: { factors: ReportFactors; core: Pick<CoreClient, "listRefunds" | "getRefund"> },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.get(
    "/refunds",
    {
      schema: {
        operationId: "listRefunds",
        description: "Refunds for entitled services in an inclusive IST date range.",
        querystring: refundFilters,
        response: { 200: refundPageSchema, ...reportErrors },
      },
    },
    async (request) => {
      const { agentId, services, context } = await requireReportAccess(request, deps.factors);
      const { service, ...filters } = request.query;
      if (service && !services.includes(service))
        throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
          reason: "REFUNDS_SERVICE_DISABLED",
        });
      if (!services.length) return { items: [], nextCursor: null };
      const scope = service ? [service] : services;
      const page = await readCoreReport(() =>
        deps.core.listRefunds(agentId, { ...filters, services: scope.join(",") }, context),
      );
      if (page.items.some((item) => !scope.includes(item.service)))
        throw reportUnavailable("REFUND_REPORT_RETURNED_OUT_OF_SCOPE_SERVICE");
      return page;
    },
  );
  api.get(
    "/refunds/:id",
    {
      schema: {
        operationId: "getRefund",
        params: transactionParamsSchema,
        response: { 200: refundDetailSchema, 404: problemSchema, ...reportErrors },
      },
    },
    async (request) => {
      const { agentId, services, context } = await requireReportAccess(request, deps.factors);
      const notFound = (reason: string) =>
        new ApplicationError(404, "NOT_FOUND", "Refund not found", { reason });
      if (!services.length) throw notFound("REFUNDS_DETAIL_NO_ALLOWED_SERVICES");
      const detail = await readCoreReport(
        () => deps.core.getRefund(agentId, request.params.id, context),
        "Refund not found",
      );
      if (!services.includes(detail.service)) throw notFound("REFUNDS_DETAIL_SERVICE_OUT_OF_SCOPE");
      return detail;
    },
  );
}
