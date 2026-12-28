import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  agentReportWindow,
  agentReportWindowMessage,
  paymentServiceCodeSchema,
  paymentServiceCodes,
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
      const { agentId, context } = await requireReportAccess(request, deps.factors);
      const { service, ...filters } = request.query;
      const scope = service ? [service] : paymentServiceCodes;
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
      const { agentId, context } = await requireReportAccess(request, deps.factors);
      const detail = await readCoreReport(
        () => deps.core.getRefund(agentId, request.params.id, context),
        "Refund not found",
      );
      if (!paymentServiceCodes.includes(detail.service))
        throw new ApplicationError(404, "NOT_FOUND", "Refund not found", {
          reason: "REFUNDS_DETAIL_SERVICE_OUT_OF_SCOPE",
        });
      return detail;
    },
  );
}
