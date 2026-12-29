import { formatCsvRow } from "@rd/server-kit/csv";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import { contentResponse } from "../kyc/content.js";
import { OVERDUE_IMPORT_BODY_LIMIT, OVERDUE_IMPORT_HEADERS } from "./import.js";
import type { createOverdueRepository } from "./repository.js";

const reasonSchema = z.string().trim().min(3).max(500);
const digestSchema = z.string().regex(/^[0-9a-f]{64}$/);
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoDateTime = z.iso.datetime({ offset: true });

const csvIssueSchema = z.object({
  row: z.number().int().min(2),
  column: z.string(),
  code: z.string(),
});

const overduePreviewSchema = z.object({
  digest: digestSchema,
  asOfDate: dateStringSchema.nullable(),
  isCorrection: z.boolean(),
  olderAsOfDate: z.boolean(),
  requiresConfirm: z.boolean(),
  totalRows: z.number().int().min(1),
  validRows: z.number().int().min(0),
  errorRows: z.number().int().min(0),
  addedCount: z.number().int().min(0),
  updatedCount: z.number().int().min(0),
  unchangedCount: z.number().int().min(0),
  removedCount: z.number().int().min(0),
  valid: z.boolean(),
  totalErrors: z.number().int().min(0),
  errorsTruncated: z.boolean(),
  errors: z.array(csvIssueSchema),
  totalWarnings: z.number().int().min(0),
  warningsTruncated: z.boolean(),
  warnings: z.array(csvIssueSchema),
});

const overdueBatchSchema = z.object({
  id: z.uuid(),
  digest: digestSchema,
  asOfDate: dateStringSchema,
  isCorrection: z.boolean(),
  reason: z.string(),
  totalRows: z.number().int().min(1),
  addedCount: z.number().int().min(0),
  updatedCount: z.number().int().min(0),
  unchangedCount: z.number().int().min(0),
  removedCount: z.number().int().min(0),
  warningCount: z.number().int().min(0),
  uploadedBy: z.uuid().nullable(),
  createdAt: isoDateTime,
});

export function registerOverdueRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createOverdueRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.overdue.read");
  const manage = auth.requirePermission("admin.overdue.manage");

  api.get(
    "/import/template",
    {
      preHandler: manage,
      config: { swaggerTransform: contentResponse(["text/csv"]) },
      schema: {
        operationId: "downloadAdminOverdueImportTemplate",
        response: {
          200: z.string(),
          ...authenticatedErrors,
        },
      },
    },
    async (_request, reply) => {
      const csv = `${formatCsvRow(OVERDUE_IMPORT_HEADERS)}\n`;
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", 'attachment; filename="overdue-template.csv"')
        .header("X-Content-Type-Options", "nosniff")
        .send(csv);
    },
  );

  api.post(
    "/import/preview",
    {
      preHandler: manage,
      bodyLimit: OVERDUE_IMPORT_BODY_LIMIT,
      schema: {
        operationId: "previewAdminOverdueImport",
        body: z.strictObject({
          csv: z.string().min(1),
        }),
        response: {
          200: overduePreviewSchema,
          ...authenticatedErrors,
          413: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request) => repository.previewImport(request.body.csv),
  );

  api.post(
    "/import/commit",
    {
      preHandler: manage,
      bodyLimit: OVERDUE_IMPORT_BODY_LIMIT,
      schema: {
        operationId: "commitAdminOverdueImport",
        body: z.strictObject({
          csv: z.string().min(1),
          digest: digestSchema,
          reason: reasonSchema,
          confirm: z.boolean().optional(),
        }),
        response: {
          200: overdueBatchSchema,
          ...authenticatedErrors,
          409: problemSchema,
          413: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request) =>
      repository.commitImport(auditContext(request, request.staff!.user), request.body),
  );

  api.get(
    "/batches",
    {
      preHandler: read,
      schema: {
        operationId: "listAdminOverdueBatches",
        querystring: z.object({
          cursor: z.string().max(256).optional(),
          limit: z.coerce.number().int().min(1).max(100).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(overdueBatchSchema),
            nextCursor: z.string().nullable(),
          }),
          ...authenticatedErrors,
          422: problemSchema,
        },
      },
    },
    async (request) => repository.listBatches(request.query),
  );

  api.get(
    "/batches/:id",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminOverdueBatch",
        params: idParams,
        response: {
          200: overdueBatchSchema,
          ...targetErrors,
        },
      },
    },
    async (request) => repository.getBatch(request.params.id),
  );
}
