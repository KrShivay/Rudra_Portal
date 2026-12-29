import { jsonSchemaTransform } from "fastify-type-provider-zod";
import type { ReportFilterValue } from "@rd/server-kit/sales-reports";
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import type { AuditWriter } from "../auth/service.js";
import { downloadReport, type ReportExports } from "./report-files.js";
import {
  listReports,
  reportDetail,
  reportLookup,
  type ReportViewer,
  runReport,
} from "./reports.js";

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  428: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const params = z.object({ id: z.uuid() });
const reportName = { id: z.uuid(), versionId: z.uuid(), name: z.string(), group: z.string() };
const filterKey = z.string().regex(/^[a-z][a-z_]{0,39}$/);
const date = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});
const amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional();
const definition = z.object({
  ...reportName,
  levels: z.array(
    z.object({
      columns: z.array(
        z.object({
          label: z.string(),
          type: z.enum(["text", "number", "money", "date", "datetime"]),
        }),
      ),
    }),
  ),
  filters: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      kind: z.enum(["select", "lookup", "text", "number"]),
      valueType: z.enum(["text", "number", "money", "date", "datetime"]),
      required: z.boolean(),
      options: z.array(z.object({ value: z.string(), label: z.string() })),
    }),
  ),
  date: z
    .object({
      label: z.string(),
      mode: z.enum(["range", "month"]),
      required: z.boolean(),
      maxDays: z.number().int(),
      start: date.nullable(),
    })
    .nullable(),
  output: z.object({ table: z.boolean(), download: z.boolean(), background: z.boolean() }),
});
const fileRequest = {
  versionId: z.uuid(),
  filters: z
    .array(
      z.strictObject({
        key: filterKey,
        values: z.array(z.string().min(1).max(100)).min(1).max(50).optional(),
        text: z.string().trim().min(1).max(100).optional(),
        min: amount,
        max: amount,
      }),
    )
    .max(10)
    .default([]),
  date: date.optional(),
  /** The `key` of each opened row, outermost first. */
  path: z.array(z.string().min(2).max(4000)).max(2).default([]),
};
const runBody = z.strictObject({
  ...fileRequest,
  limit: z.number().int().min(1).max(100).default(20),
  cursor: z.number().int().min(0).max(10_000).optional(),
});

const fileBody = z.strictObject(fileRequest);
const exportItem = z.object({
  id: z.uuid(),
  reportId: z.uuid(),
  name: z.string(),
  status: z.enum(["queued", "running", "ready", "failed", "expired"]),
  failure: z.enum(["too_large", "not_allowed", "error"]).nullable(),
  rowCount: z.number().int().nullable(),
  /** True when the file holds only the first rows. */
  capped: z.boolean(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
});
const csvConfig = {
  swaggerTransform: (input: unknown) => {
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
};

function sendCsv(reply: FastifyReply, csv: string) {
  return reply
    .type("text/csv; charset=utf-8")
    .header("Content-Disposition", 'attachment; filename="report.csv"')
    .header("X-Content-Type-Options", "nosniff")
    .send(csv);
}

function filterMap(filters: z.infer<typeof runBody>["filters"]) {
  const map: Record<string, ReportFilterValue> = {};
  for (const { key, ...value } of filters) map[key] = value;
  return map;
}

export function registerSalesReportsRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  field: boolean,
  db: Database["db"] | undefined,
  audit: AuditWriter,
  exports: ReportExports | undefined,
) {
  app.addHook("onRequest", async (_, reply) => {
    reply.header("Cache-Control", "no-store");
    assertRealRequestLocation();
  });
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = field ? [{ fieldBearer: [] }] : [];
  const op = field ? "fieldReports" : "salesReports";

  type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
  /** One snapshot per request, read-only unless asked otherwise; the audit names the report, never its filters. */
  async function read<T>(
    r: FastifyRequest,
    action: string,
    load: (tx: Tx, viewer: ReportViewer, language: MessageLanguage) => Promise<T>,
    meta?: Record<string, unknown>,
    accessMode: "read only" | "read write" = "read only",
  ) {
    if (!db)
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_REPORT_DATABASE_MISSING",
      });
    const actor = r.salesActor;
    if (!actor?.permissions.includes("sales.reports.read"))
      throw new ApplicationError(403, "SALES_REPORTS_FORBIDDEN", "Permission denied", {
        reason: "SALES_REPORT_READ_DENIED",
      });
    const language = selectMessageLanguage(r.headers["accept-language"]);
    const result = await db.transaction((tx) => load(tx, actor, language), {
      // A repeated click must find the open request, which a fixed snapshot would refuse.
      isolationLevel: accessMode === "read only" ? "repeatable read" : "read committed",
      accessMode,
    });
    // Open screens ask for the files list every few seconds; opening a file is audited.
    if (action === "export_list") return result;
    await audit({
      requestId: r.id,
      ip: r.ip,
      actorId: actor.employeeId,
      action: `sales.reports.${action}`,
      ...(meta && { meta }),
    });
    return result;
  }

  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "List",
        response: { 200: z.object({ items: z.array(z.object(reportName)) }), ...errors },
      },
    },
    async (r) =>
      read(r, "list", async (tx, viewer, language) => ({
        items: await listReports(tx, viewer, language),
      })),
  );

  api.get(
    "/:id",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "Detail",
        params,
        response: { 200: definition, ...errors },
      },
    },
    async (r) =>
      read(r, "open", (tx, viewer, language) => reportDetail(tx, viewer, r.params.id, language), {
        reportId: r.params.id,
      }),
  );

  api.post(
    "/:id/run",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "Run",
        params,
        body: runBody,
        response: {
          200: z.object({
            /** Cells follow the columns of the level. Money is in paise. */
            items: z.array(
              z.object({ cells: z.array(z.string().nullable()), key: z.string().nullable() }),
            ),
            nextCursor: z.number().int().nullable(),
            capped: z.boolean(),
          }),
          ...errors,
        },
      },
    },
    async (r) => {
      const { filters, ...body } = r.body;
      return read(
        r,
        "run",
        (tx, viewer, language) =>
          runReport(tx, viewer, r.params.id, { ...body, filters: filterMap(filters) }, language),
        { reportId: r.params.id, versionId: body.versionId, depth: body.path.length },
      );
    },
  );

  api.post(
    "/:id/lookup",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "Lookup",
        params,
        body: z.strictObject({
          versionId: z.uuid(),
          filter: filterKey,
          search: z.string().trim().max(100).optional(),
        }),
        response: {
          200: z.object({ items: z.array(z.object({ value: z.string(), label: z.string() })) }),
          ...errors,
        },
      },
    },
    async (r) =>
      read(r, "lookup", (tx, viewer) => reportLookup(tx, viewer, r.params.id, r.body), {
        reportId: r.params.id,
      }),
  );

  api.post(
    "/:id/download",
    {
      preHandler: guard,
      config: csvConfig,
      schema: {
        security,
        operationId: op + "Download",
        description:
          "CSV of one level, up to 10,000 rows, with the same filters as `run`. More rows return 409.",
        params,
        body: fileBody,
        response: { 200: z.string(), ...errors },
      },
    },
    async (r, reply) => {
      const { filters, ...body } = r.body;
      const input = { ...body, filters: filterMap(filters) };
      const csv = await read(
        r,
        "download",
        (tx, viewer, language) => downloadReport(tx, viewer, r.params.id, input, language),
        { reportId: r.params.id, versionId: body.versionId, depth: body.path.length },
      );
      return sendCsv(reply, csv);
    },
  );

  api.post(
    "/:id/exports",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "ExportCreate",
        description:
          "Prepares a CSV of up to 50,000 rows in the background. One at a time per employee.",
        params,
        body: fileBody,
        response: { 202: exportItem, ...errors },
      },
    },
    async (r, reply) => {
      const { filters, ...body } = r.body;
      const input = { ...body, filters: filterMap(filters) };
      const item = await read(
        r,
        "export_request",
        (tx, viewer, language) => exports!.request(tx, viewer, r.params.id, input, language),
        { reportId: r.params.id, versionId: body.versionId, depth: body.path.length },
        "read write",
      );
      return reply.code(202).send(item);
    },
  );

  api.get(
    "/exports",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "ExportList",
        description: "The caller's own last 20 background files, newest first.",
        response: { 200: z.object({ items: z.array(exportItem) }), ...errors },
      },
    },
    async (r) =>
      read(r, "export_list", async (tx, viewer, language) => ({
        items: await exports!.list(tx, viewer, language),
      })),
  );

  api.get(
    "/exports/:id/file",
    {
      preHandler: guard,
      config: csvConfig,
      schema: {
        security,
        operationId: op + "ExportFile",
        description: "The finished file, for the person who asked, during 24 hours.",
        params,
        response: { 200: z.string(), ...errors },
      },
    },
    async (r, reply) => {
      const csv = await read(
        r,
        "export_download",
        (tx, viewer) => exports!.file(tx, viewer, r.params.id),
        { exportId: r.params.id },
      );
      return sendCsv(reply, csv);
    },
  );
}
