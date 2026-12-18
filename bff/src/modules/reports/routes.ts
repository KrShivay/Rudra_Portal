import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import { reportCsv } from "./csv.js";
import { exportReport, listReport, type ReportCoreClient } from "./repository.js";
import {
  reportExportQuerySchema,
  reportExportRowCap,
  reportPageSchema,
  reportQuerySchema,
  type ReportService,
} from "./types.js";

const coreReportServices = new Set<ReportService>(["upi", "pg", "insurance", "cms", "network"]);

function ensureServiceEntitled(
  service: ReportService,
  entitlements: readonly { serviceCode: string; enabled: boolean }[],
) {
  if (service === "credit") return;
  if (!entitlements.some(({ serviceCode, enabled }) => enabled && serviceCode === service)) {
    throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", {
      reason: "REPORTS_SERVICE_DISABLED",
    });
  }
}

export async function registerReportRoutes(
  app: FastifyInstance,
  deps: {
    db: Database["db"] | undefined;
    core?: ReportCoreClient;
    factors: Pick<ReturnType<typeof createFactorService>, "current"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    keyring: Parameters<typeof listReport>[1];
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  api.get(
    "/reports",
    {
      schema: {
        operationId: "listReport",
        description: "Page of an agent's own successful rows. Default sort is date descending.",
        querystring: reportQuerySchema,
        response: {
          200: reportPageSchema,
          401: problemSchema,
          403: problemSchema,
          422: problemSchema,
          429: problemSchema,
          500: problemSchema,
          503: problemSchema,
        },
      },
    },
    async (request) => {
      const { session, profile } = await currentFor(request, true);
      ensureServiceEntitled(request.query.service, profile.entitlements);
      if (coreReportServices.has(request.query.service)) {
        if (!deps.core)
          throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
            reason: "REPORT_ROUTE_LIST_CORE_CLIENT_MISSING",
          });
      } else if (!deps.db) {
        throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
          reason: "REPORT_ROUTE_LIST_DEPENDENCY_MISSING",
        });
      }
      const traceparent = request.headers.traceparent;
      const context = {
        requestId: request.id,
        ...(typeof traceparent === "string" ? { traceparent } : {}),
      };
      return listReport(deps.db!, deps.keyring, session.agentId, request.query, deps.core, context);
    },
  );
  api.get(
    "/reports/export",
    {
      config: {
        swaggerTransform: (input) => {
          const result = jsonSchemaTransform(input as Parameters<typeof jsonSchemaTransform>[0]);
          return {
            ...result,
            schema: {
              ...result.schema,
              response: {
                ...(result.schema.response as object),
                200: { content: { "text/csv": { schema: { type: "string" } } } },
              },
            },
          };
        },
      },
      schema: {
        operationId: "exportReport",
        description: `CSV of all matching rows in the requested order, up to ${reportExportRowCap} rows and 31 inclusive IST days. Larger results return 422.`,
        querystring: reportExportQuerySchema,
        response: {
          200: z.string(),
          401: problemSchema,
          403: problemSchema,
          422: problemSchema,
          429: problemSchema,
          500: problemSchema,
          503: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const { session, profile } = await currentFor(request, true);
      ensureServiceEntitled(request.query.service, profile.entitlements);
      if (coreReportServices.has(request.query.service)) {
        if (!deps.core)
          throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
            reason: "REPORT_ROUTE_EXPORT_CORE_CLIENT_MISSING",
          });
      } else if (!deps.db) {
        throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
          reason: "REPORT_ROUTE_EXPORT_DEPENDENCY_MISSING",
        });
      }
      const traceparent = request.headers.traceparent;
      const context = {
        requestId: request.id,
        ...(typeof traceparent === "string" ? { traceparent } : {}),
      };
      const rows = await exportReport(
        deps.db!,
        deps.keyring,
        session.agentId,
        request.query,
        deps.core,
        context,
      );
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="${request.query.service}-report.csv"`)
        .send(reportCsv(request.query.service, rows));
    },
  );
}
