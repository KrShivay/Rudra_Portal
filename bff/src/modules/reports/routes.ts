import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { sessionCookie } from "../../platform/session.js";
import type { createFactorService } from "../auth/factors.js";
import { reportCsv } from "./csv.js";
import { exportReport, listReport } from "./repository.js";
import {
  reportExportQuerySchema,
  reportExportRowCap,
  reportPageSchema,
  reportQuerySchema,
} from "./types.js";

export async function registerReportRoutes(
  app: FastifyInstance,
  deps: {
    db: Database["db"] | undefined;
    factors: Pick<ReturnType<typeof createFactorService>, "current">;
    keyring: Parameters<typeof listReport>[1];
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.get(
    "/reports",
    {
      schema: {
        operationId: "listReport",
        description:
          "Page of an agent's own rows. Status counts cover all rows matching the filters. Default sort is date descending.",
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
      const { session } = await deps.factors.current(request.cookies[sessionCookie], true);
      if (!deps.db) throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable");
      return listReport(deps.db, deps.keyring, session.agentId, request.query);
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
      const { session } = await deps.factors.current(request.cookies[sessionCookie], true);
      if (!deps.db) throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable");
      const rows = await exportReport(deps.db, deps.keyring, session.agentId, request.query);
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", `attachment; filename="${request.query.service}-report.csv"`)
        .send(reportCsv(rows));
    },
  );
}
