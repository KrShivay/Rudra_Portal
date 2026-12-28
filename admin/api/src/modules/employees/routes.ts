import { hasPermission } from "@rd/server-kit/permissions";
import { formatCsvRow } from "@rd/server-kit/csv";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import { contentResponse } from "../kyc/content.js";
import { EMPLOYEE_IMPORT_BODY_LIMIT, EMPLOYEE_IMPORT_HEADERS } from "./import.js";
import { maskMobile, type createEmployeesRepository } from "./repository.js";
import { EMPLOYEE_MAX_LENGTHS, VALID_ZONES } from "./validation.js";

const zoneSchema = z.enum(VALID_ZONES);
const statusSchema = z.enum(["active", "inactive"]);
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reasonSchema = z.string().trim().min(3).max(500);
const versionSchema = z.number().int().min(1);
const isoDateTime = z.iso.datetime({ offset: true });

const employeeSummarySchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  fullName: z.string(),
  mobileMasked: z.string(),
  email: z.string(),
  levelId: z.uuid(),
  levelLabel: z.string(),
  levelRank: z.number().int(),
  roleId: z.uuid(),
  managerId: z.uuid().nullable(),
  zone: zoneSchema.nullable(),
  state: z.string().nullable(),
  status: statusSchema,
  version: z.number().int(),
  createdAt: isoDateTime,
});

const employeeDetailSchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  fullName: z.string(),
  mobileMasked: z.string(),
  mobile: z.string().nullable(),
  alternateMobile: z.string().nullable(),
  email: z.string(),
  levelId: z.uuid(),
  roleId: z.uuid(),
  managerId: z.uuid().nullable(),
  zone: zoneSchema.nullable(),
  state: z.string().nullable(),
  dateOfJoining: dateStringSchema,
  workAddress: z.string(),
  workCity: z.string(),
  workPincode: z.string(),
  district: z.string().nullable(),
  territory: z.string().nullable(),
  status: statusSchema,
  lastWorkingDate: dateStringSchema.nullable(),
  deactivationReason: z.string().nullable(),
  lastSignInAt: isoDateTime.nullable(),
  generation: z.number().int(),
  version: z.number().int(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

const employeeMutationResultSchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  fullName: z.string(),
  mobileMasked: z.string(),
  email: z.string(),
  levelId: z.uuid(),
  roleId: z.uuid(),
  managerId: z.uuid().nullable(),
  zone: zoneSchema.nullable(),
  state: z.string().nullable(),
  status: statusSchema,
  generation: z.number().int(),
  version: z.number().int(),
  updatedAt: isoDateTime,
});

const historyItemSchema = z.object({
  id: z.uuid(),
  employeeId: z.uuid(),
  kind: z.string(),
  changes: z.record(z.string(), z.unknown()),
  actorId: z.uuid().nullable(),
  reason: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: isoDateTime,
});

function toMutationView(
  row: Awaited<ReturnType<ReturnType<typeof createEmployeesRepository>["create"]>>,
) {
  return {
    id: row.id,
    employeeCode: row.employeeCode,
    fullName: row.fullName,
    mobileMasked: maskMobile(row.mobile),
    email: row.email,
    levelId: row.levelId,
    roleId: row.roleId,
    managerId: row.managerId,
    zone: row.zone as (typeof VALID_ZONES)[number] | null,
    state: row.state,
    status: row.status,
    generation: row.generation,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const writeErrors = { ...targetErrors, 409: problemSchema };

const importErrorSchema = z.object({
  row: z.number().int().min(2),
  column: z.string(),
  code: z.string(),
});

const importPreviewSchema = z.object({
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  totalRows: z.number().int().min(1),
  validRows: z.number().int().min(0),
  errorRows: z.number().int().min(0),
  tailMappingCount: z.number().int().min(0),
  valid: z.boolean(),
  totalErrors: z.number().int().min(0),
  errorsTruncated: z.boolean(),
  errors: z.array(importErrorSchema),
});

const importCommitSchema = z.object({
  createdCount: z.number().int().min(1),
  tailMappingCount: z.number().int().min(0),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});

export function registerEmployeeRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createEmployeesRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.employees.read");
  const manage = auth.requirePermission("admin.employees.manage");

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: read,
      schema: {
        operationId: "listAdminEmployees",
        querystring: z.object({
          search: z.string().trim().max(120).optional(),
          status: statusSchema.optional(),
          levelId: z.uuid().optional(),
          zone: zoneSchema.optional(),
          managerId: z.uuid().optional(),
          cursor: z.string().max(256).optional(),
          limit: z.coerce.number().int().min(1).max(100).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(employeeSummarySchema),
            nextCursor: z.string().nullable(),
          }),
          ...authenticatedErrors,
          422: problemSchema,
        },
      },
    },
    async (request) => repository.list(request.query),
  );

  api.get(
    "/import/template",
    {
      preHandler: manage,
      config: { swaggerTransform: contentResponse(["text/csv"]) },
      schema: {
        operationId: "downloadAdminEmployeeImportTemplate",
        response: {
          200: z.string(),
          ...authenticatedErrors,
        },
      },
    },
    async (_request, reply) => {
      const csv = `${formatCsvRow(EMPLOYEE_IMPORT_HEADERS)}\n`;
      return reply
        .type("text/csv; charset=utf-8")
        .header("Content-Disposition", 'attachment; filename="employees-template.csv"')
        .header("X-Content-Type-Options", "nosniff")
        .send(csv);
    },
  );

  api.post(
    "/import/preview",
    {
      preHandler: manage,
      bodyLimit: EMPLOYEE_IMPORT_BODY_LIMIT,
      schema: {
        operationId: "previewAdminEmployeeImport",
        body: z.strictObject({
          csv: z.string().min(1),
        }),
        response: {
          200: importPreviewSchema,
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
      bodyLimit: EMPLOYEE_IMPORT_BODY_LIMIT,
      schema: {
        operationId: "commitAdminEmployeeImport",
        body: z.strictObject({
          csv: z.string().min(1),
          digest: z.string().regex(/^[0-9a-f]{64}$/),
          reason: reasonSchema,
        }),
        response: {
          200: importCommitSchema,
          ...authenticatedErrors,
          413: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request) =>
      repository.commitImport(auditContext(request, request.staff!.user), request.body),
  );

  api.get(
    "/:id",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminEmployee",
        params: idParams,
        response: { 200: employeeDetailSchema, ...targetErrors },
      },
    },
    async (request) => {
      const canViewFullMobile = hasPermission(
        request.staff!.user.permissions,
        "admin.employees.manage",
      );
      return repository.detail(
        auditContext(request, request.staff!.user),
        request.params.id,
        canViewFullMobile,
      );
    },
  );

  api.get(
    "/:id/history",
    {
      preHandler: read,
      schema: {
        operationId: "listAdminEmployeeHistory",
        params: idParams,
        querystring: z.object({
          cursor: z.string().max(256).optional(),
          limit: z.coerce.number().int().min(1).max(100).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(historyItemSchema),
            nextCursor: z.string().nullable(),
          }),
          ...targetErrors,
        },
      },
    },
    async (request) => repository.history(request.params.id, request.query),
  );

  api.post(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: manage,
      schema: {
        operationId: "createAdminEmployee",
        body: z.strictObject({
          employeeCode: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.employeeCode),
          fullName: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.fullName),
          mobile: z.string().trim().min(1).max(20),
          email: z.string().trim().min(1).max(254),
          levelId: z.uuid(),
          roleId: z.uuid(),
          managerId: z.uuid().nullable(),
          zone: zoneSchema.nullable().optional(),
          state: z.string().trim().max(EMPLOYEE_MAX_LENGTHS.state).nullable().optional(),
          dateOfJoining: dateStringSchema,
          workAddress: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.workAddress),
          workCity: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.workCity),
          workPincode: z.string().trim().min(1).max(10),
          district: z.string().trim().max(EMPLOYEE_MAX_LENGTHS.district).nullable().optional(),
          territory: z.string().trim().max(EMPLOYEE_MAX_LENGTHS.territory).nullable().optional(),
          alternateMobile: z.string().trim().max(20).nullable().optional(),
          reason: reasonSchema,
        }),
        response: {
          201: employeeMutationResultSchema,
          ...writeErrors,
        },
      },
    },
    async (request, reply) => {
      const created = await repository.create(
        auditContext(request, request.staff!.user),
        request.body,
      );
      return reply.code(201).send(toMutationView(created));
    },
  );

  api.patch(
    "/:id",
    {
      preHandler: manage,
      schema: {
        operationId: "updateAdminEmployee",
        params: idParams,
        body: z.strictObject({
          employeeCode: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.employeeCode).optional(),
          fullName: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.fullName).optional(),
          mobile: z.string().trim().min(1).max(20).optional(),
          email: z.string().trim().min(1).max(254).optional(),
          levelId: z.uuid().optional(),
          roleId: z.uuid().optional(),
          managerId: z.uuid().nullable().optional(),
          zone: zoneSchema.nullable().optional(),
          state: z.string().trim().max(EMPLOYEE_MAX_LENGTHS.state).nullable().optional(),
          dateOfJoining: dateStringSchema.optional(),
          workAddress: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.workAddress).optional(),
          workCity: z.string().trim().min(1).max(EMPLOYEE_MAX_LENGTHS.workCity).optional(),
          workPincode: z.string().trim().min(1).max(10).optional(),
          district: z.string().trim().max(EMPLOYEE_MAX_LENGTHS.district).nullable().optional(),
          territory: z.string().trim().max(EMPLOYEE_MAX_LENGTHS.territory).nullable().optional(),
          alternateMobile: z.string().trim().max(20).nullable().optional(),
          expectedVersion: versionSchema,
          reason: reasonSchema,
        }),
        response: { 200: employeeMutationResultSchema, ...writeErrors },
      },
    },
    async (request) =>
      toMutationView(
        await repository.edit(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );

  api.post(
    "/:id/move",
    {
      preHandler: manage,
      schema: {
        operationId: "moveAdminEmployee",
        params: idParams,
        body: z.strictObject({
          managerId: z.uuid().nullable(),
          expectedVersion: versionSchema,
          reason: reasonSchema,
        }),
        response: { 200: employeeMutationResultSchema, ...writeErrors },
      },
    },
    async (request) =>
      toMutationView(
        await repository.move(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );

  api.post(
    "/:id/deactivate",
    {
      preHandler: manage,
      schema: {
        operationId: "deactivateAdminEmployee",
        params: idParams,
        body: z.strictObject({
          lastWorkingDate: dateStringSchema,
          newOwnerId: z.uuid(),
          expectedVersion: versionSchema,
          reason: reasonSchema,
        }),
        response: { 200: employeeMutationResultSchema, ...writeErrors },
      },
    },
    async (request) =>
      toMutationView(
        await repository.deactivate(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );

  api.post(
    "/:id/reactivate",
    {
      preHandler: manage,
      schema: {
        operationId: "reactivateAdminEmployee",
        params: idParams,
        body: z.strictObject({
          expectedVersion: versionSchema,
          reason: reasonSchema,
        }),
        response: { 200: employeeMutationResultSchema, ...writeErrors },
      },
    },
    async (request) =>
      toMutationView(
        await repository.reactivate(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );
}
