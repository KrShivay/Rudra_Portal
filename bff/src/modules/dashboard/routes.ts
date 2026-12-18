import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { paymentServiceCodes } from "../../core/contract/schemas.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import { transactionViewSchema } from "../transactions/types.js";
import { dashboardProfile, type createDashboardService } from "./service.js";
import { dashboardSummarySchema } from "./summary.js";

type DashboardService = ReturnType<typeof createDashboardService>;

// Home tiles cover the Core payment services plus money-in services such as UPI cash withdrawal.
const tileCodeSchema = z.enum([...paymentServiceCodes, "upi", "pg", "insurance", "cms", "network"]);
const incidentSchema = z.object({
  status: z.enum(["operational", "degraded", "down"]),
  message: z.string().nullable(),
});
const contentSchema = z.object({ id: z.uuid(), title: z.string(), body: z.string() });
const homeSchema = z.object({
  tiles: z.array(
    z.object({
      code: tileCodeSchema,
      titleKey: z.string(),
      icon: z.string(),
      route: z.string(),
      remote: z.string(),
      available: z.boolean(),
      incident: incidentSchema.nullable(),
    }),
  ),
  banners: z.array(contentSchema.extend({ linkRoute: z.string().nullable() })),
  notices: z.array(
    contentSchema.extend({
      severity: z.enum(["critical", "warning", "info"]),
      publishedAt: z.iso.datetime().optional(),
    }),
  ),
  recentTransactions: z.array(
    transactionViewSchema.pick({
      id: true,
      service: true,
      amount: true,
      state: true,
      createdAt: true,
    }),
  ),
});
const profileSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  mobile: z.string(),
  status: z.string(),
  role: z.string(),
  createdAt: z.iso.datetime(),
  entitlements: z.array(z.string()),
  factors: z.object({
    pinSet: z.boolean(),
    tpinSet: z.boolean(),
    tpinChangedAt: z.iso.datetime().nullable(),
  }),
  moneyBlockedUntil: z.iso.datetime().nullable(),
});

export async function registerDashboardRoutes(
  app: FastifyInstance,
  factors: Pick<ReturnType<typeof createFactorService>, "current"> &
    Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>,
  service: Pick<DashboardService, "home"> & Partial<Pick<DashboardService, "summary">>,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(factors.current, factors.currentFor);
  const errors = { 401: problemSchema, 403: problemSchema, 503: problemSchema };
  api.get(
    "/home",
    { schema: { operationId: "getHome", response: { 200: homeSchema, ...errors } } },
    async (request) => {
      const { profile } = await currentFor(request, true);
      return service.home(profile, (section) =>
        request.log.warn({ section }, "Dashboard content unavailable"),
      );
    },
  );
  api.get(
    "/dashboard/summary",
    {
      schema: {
        operationId: "getDashboardSummary",
        response: { 200: dashboardSummarySchema, ...errors },
      },
    },
    async (request) => {
      const { profile } = await currentFor(request, true);
      if (!service.summary)
        throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
          reason: "DASHBOARD_SUMMARY_DEPENDENCY_MISSING",
        });
      return service.summary(profile.id);
    },
  );
  api.get(
    "/profile",
    { schema: { operationId: "getProfile", response: { 200: profileSchema, ...errors } } },
    async (request) => {
      const { profile } = await currentFor(request, true);
      return dashboardProfile(profile);
    },
  );
}
