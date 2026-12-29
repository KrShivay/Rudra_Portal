import {
  reportConfigSchema,
  type ReportFilterValue,
  reportFilterValueSchema,
} from "@rd/server-kit/sales-reports";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createReportConfigRepository } from "./repository.js";

const isoDateTime = z.iso.datetime({ offset: true });
const cellType = z.enum(["text", "number", "money", "date", "datetime"]);
const filterKind = z.enum(["select", "lookup", "text", "number"]);
const label = z.object({ en: z.string(), hi: z.string() });
const name = z.string().trim().min(1).max(80);
const reason = z.string().trim().min(3).max(500);
const status = z.enum(["active", "archived"]);
const change = { expectedVersion: z.number().int().min(1), reason };

const content = {
  nameEn: name,
  nameHi: name,
  groupEn: name,
  groupHi: name,
  sort: z.number().int().min(0).max(9999).default(0),
  /** May be empty while the report is a draft; publishing needs at least one. */
  roleIds: z.array(z.uuid()).max(50),
  config: reportConfigSchema,
};
const summary = z.object({
  id: z.uuid(),
  versionNo: z.number().int(),
  nameEn: z.string(),
  nameHi: z.string(),
  groupEn: z.string(),
  groupHi: z.string(),
  createdAt: isoDateTime,
});
const fullVersion = summary.extend({
  sort: z.number().int(),
  roleIds: z.array(z.uuid()),
  /** Null when the saved setup no longer follows the report rules. */
  config: reportConfigSchema.nullable(),
});
const definition = {
  id: z.uuid(),
  status,
  /** Send it back as `expectedVersion`. */
  version: z.number().int(),
  publishedVersionId: z.uuid().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
};
const detail = z.object({
  ...definition,
  latest: fullVersion,
  versions: z.array(summary.extend({ createdByName: z.string().nullable() })),
});
const reportOptions = z.object({
  datasets: z.array(
    z.object({
      key: z.string(),
      label,
      columns: z.array(
        z.object({
          key: z.string(),
          label,
          type: cellType,
          /** False when the column only works with an aggregate. */
          plain: z.boolean(),
          aggregates: z.array(z.string()),
          filter: filterKind.nullable(),
        }),
      ),
    }),
  ),
  /** `datasets` are the ones this role may read. */
  roles: z.array(z.object({ id: z.uuid(), name: z.string(), datasets: z.array(z.string()) })),
});

const filterKey = z.string().regex(/^[a-z][a-z_]{0,39}$/);
const date = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});
const target = {
  employeeId: z.uuid(),
  config: reportConfigSchema,
};
const language = z.enum(["en", "hi"]).default("en");
const view = z.object({
  levels: z.array(z.object({ columns: z.array(z.object({ label: z.string(), type: cellType })) })),
  filters: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      kind: filterKind,
      valueType: cellType,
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

const changeErrors = { ...targetErrors, 409: problemSchema };
const previewErrors = { ...authenticatedErrors, 422: problemSchema, 503: problemSchema };
const ctx = (request: FastifyRequest) => auditContext(request, request.staff!.user);

export function registerReportConfigRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createReportConfigRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.report-config.read");
  const manage = auth.requirePermission("admin.report-config.manage");

  api.get(
    "/options",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminReportOptions",
        response: { 200: reportOptions, ...authenticatedErrors },
      },
    },
    () => repository.options(),
  );

  api.get(
    "/reports",
    {
      preHandler: read,
      schema: {
        operationId: "listAdminReports",
        response: {
          200: z.object({
            items: z.array(
              z.object({
                ...definition,
                publishedVersionNo: z.number().int().nullable(),
                latest: summary,
              }),
            ),
          }),
          ...authenticatedErrors,
        },
      },
    },
    () => repository.list(),
  );

  api.get(
    "/reports/:id",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminReport",
        params: idParams,
        response: { 200: detail, ...targetErrors },
      },
    },
    (request) => repository.detail(request.params.id),
  );

  api.get(
    "/reports/:id/versions/:versionId",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminReportVersion",
        params: idParams.extend({ versionId: z.uuid() }),
        response: { 200: fullVersion, ...targetErrors },
      },
    },
    (request) => repository.version(request.params.id, request.params.versionId),
  );

  api.post(
    "/reports",
    {
      preHandler: manage,
      schema: {
        operationId: "createAdminReport",
        body: z.strictObject({ ...content, reason }),
        response: { 201: detail, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request, reply) => {
      const { reason: why, ...body } = request.body;
      return reply.code(201).send(await repository.create(body, why, ctx(request)));
    },
  );

  api.post(
    "/reports/:id/versions",
    {
      preHandler: manage,
      schema: {
        operationId: "saveAdminReportVersion",
        params: idParams,
        body: z.strictObject({ ...content, ...change }),
        response: { 200: detail, ...changeErrors },
      },
    },
    (request) => {
      const { reason: why, expectedVersion, ...body } = request.body;
      return repository.save(
        request.params.id,
        body,
        { expectedVersion, reason: why },
        ctx(request),
      );
    },
  );

  api.post(
    "/reports/:id/publish",
    {
      preHandler: manage,
      schema: {
        operationId: "publishAdminReport",
        description: "Publishes a saved version. Publishing an older version is the rollback.",
        params: idParams,
        body: z.strictObject({ versionId: z.uuid(), ...change }),
        response: { 200: detail, ...changeErrors },
      },
    },
    (request) =>
      repository.publish(request.params.id, request.body.versionId, request.body, ctx(request)),
  );

  api.post(
    "/reports/:id/status",
    {
      preHandler: manage,
      schema: {
        operationId: "setAdminReportStatus",
        description: "Archives or restores a report. Both leave it unpublished.",
        params: idParams,
        body: z.strictObject({ status, ...change }),
        response: { 200: detail, ...changeErrors },
      },
    },
    (request) =>
      repository.setStatus(request.params.id, request.body.status, request.body, ctx(request)),
  );

  api.post(
    "/preview/definition",
    {
      preHandler: manage,
      schema: {
        operationId: "previewAdminReportDefinition",
        body: z.strictObject({ ...target, language }),
        response: { 200: view, ...previewErrors },
      },
    },
    (request) => repository.previewDefinition(request.body, request.body.language, ctx(request)),
  );

  api.post(
    "/preview/run",
    {
      preHandler: manage,
      schema: {
        operationId: "previewAdminReportRun",
        body: z.strictObject({
          ...target,
          language,
          filters: z
            .array(z.strictObject({ key: filterKey, value: reportFilterValueSchema }))
            .max(10)
            .default([]),
          date: date.optional(),
          path: z.array(z.string().min(2).max(4000)).max(2).default([]),
          limit: z.number().int().min(1).max(100).default(20),
          cursor: z.number().int().min(0).max(10_000).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(
              z.object({ cells: z.array(z.string().nullable()), key: z.string().nullable() }),
            ),
            nextCursor: z.number().int().nullable(),
            capped: z.boolean(),
          }),
          ...previewErrors,
        },
      },
    },
    (request) => {
      const { filters, ...body } = request.body;
      const map: Record<string, ReportFilterValue> = {};
      for (const { key, value } of filters) map[key] = value;
      return repository.previewRun(body, { ...body, filters: map }, body.language, ctx(request));
    },
  );

  api.post(
    "/preview/lookup",
    {
      preHandler: manage,
      schema: {
        operationId: "previewAdminReportLookup",
        body: z.strictObject({
          ...target,
          filter: filterKey,
          search: z.string().trim().max(100).optional(),
        }),
        response: {
          200: z.object({ items: z.array(z.object({ value: z.string(), label: z.string() })) }),
          ...previewErrors,
        },
      },
    },
    (request) => repository.previewLookup(request.body, request.body, ctx(request)),
  );
}
