import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  agentReportDatesSchema,
  agentReportWindow,
  agentReportWindowMessage,
  commissionEarningsSchema,
  commissionPlanSchema,
} from "../../core/contract/schemas.js";
import {
  readCoreReport,
  reportErrors,
  reportUnavailable,
  requireReportAccess,
  type ReportFactors,
} from "../refunds/access.js";

export async function registerCommissionRoutes(
  app: FastifyInstance,
  deps: {
    factors: ReportFactors;
    core: Pick<CoreClient, "getCommissionPlan" | "getCommissionEarnings">;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.get(
    "/commission/plan",
    {
      schema: {
        operationId: "getCommissionPlan",
        response: { 200: commissionPlanSchema, ...reportErrors },
      },
    },
    async (request) => {
      const { agentId, services, context } = await requireReportAccess(request, deps.factors);
      if (!services.length) return { items: [] };
      const { items } = await readCoreReport(() => deps.core.getCommissionPlan(agentId, context));
      return { items: items.filter(({ service }) => services.includes(service)) };
    },
  );
  api.get(
    "/commission/earnings",
    {
      schema: {
        operationId: "getCommissionEarnings",
        querystring: agentReportDatesSchema.refine(agentReportWindow, agentReportWindowMessage),
        response: { 200: commissionEarningsSchema, ...reportErrors },
      },
    },
    async (request) => {
      const { agentId, pastServices, context } = await requireReportAccess(request, deps.factors);
      const { from, to } = request.query;
      if (!pastServices.length) return { from, to, earned: 0, items: [] };
      const result = await readCoreReport(() =>
        deps.core.getCommissionEarnings(
          agentId,
          { from, to, services: pastServices.join(",") },
          context,
        ),
      );
      if (
        result.from !== from ||
        result.to !== to ||
        result.items.some(({ service }) => !pastServices.includes(service)) ||
        result.earned !== result.items.reduce((total, item) => total + item.earned, 0)
      )
        throw reportUnavailable("COMMISSION_EARNINGS_RESPONSE_MISMATCH");
      return result;
    },
  );
}
