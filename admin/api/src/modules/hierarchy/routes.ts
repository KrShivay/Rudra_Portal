import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createHierarchyRepository } from "./repository.js";

const reasonSchema = z.string().trim().min(3).max(500);
const versionSchema = z.number().int().min(1);
const isoDateTime = z.iso.datetime({ offset: true });

const levelSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  rank: z.number().int().min(1),
  requiresZone: z.boolean(),
  requiresState: z.boolean(),
  status: z.enum(["active", "retired"]),
  version: z.number().int().min(1),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

const treeNodeSchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  fullName: z.string(),
  mobileMasked: z.string(),
  levelId: z.uuid(),
  levelLabel: z.string(),
  levelRank: z.number().int(),
  managerId: z.uuid().nullable(),
  zone: z.string().nullable(),
  state: z.string().nullable(),
  status: z.enum(["active", "inactive"]),
  directReportCount: z.number().int().min(0),
  totalSubtreeCount: z.number().int().min(0),
});

const pathNodeSchema = z.object({
  id: z.uuid(),
  employeeCode: z.string(),
  fullName: z.string(),
  mobileMasked: z.string(),
  levelId: z.uuid(),
  levelLabel: z.string(),
  levelRank: z.number().int(),
  managerId: z.uuid().nullable(),
  status: z.enum(["active", "inactive"]),
});

const tailMappingViewSchema = z.object({
  id: z.uuid(),
  viewerEmployeeId: z.uuid(),
  targetEmployeeId: z.uuid(),
  status: z.enum(["active", "removed"]),
  reason: z.string().nullable(),
  createdAt: isoDateTime,
  removedAt: isoDateTime.nullable(),
  peerCode: z.string(),
  peerName: z.string(),
  peerMobileMasked: z.string(),
  peerStatus: z.enum(["active", "inactive"]),
});

const tailMappingMutationSchema = z.object({
  id: z.uuid(),
  viewerEmployeeId: z.uuid(),
  targetEmployeeId: z.uuid(),
  status: z.enum(["active", "removed"]),
  reason: z.string().nullable(),
  createdAt: isoDateTime,
  removedAt: isoDateTime.nullable(),
});

const writeErrors = { ...targetErrors, 409: problemSchema };

function serializeLevel(row: {
  id: string;
  label: string;
  rank: number;
  requiresZone: boolean;
  requiresState: boolean;
  status: "active" | "retired";
  version: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}) {
  return {
    id: row.id,
    label: row.label,
    rank: row.rank,
    requiresZone: row.requiresZone,
    requiresState: row.requiresState,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
  };
}

export function registerHierarchyRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createHierarchyRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.hierarchy.read");
  const manage = auth.requirePermission("admin.hierarchy.manage");

  api.get(
    "/levels",
    {
      preHandler: read,
      schema: {
        operationId: "listHierarchyLevels",
        response: { 200: z.object({ items: z.array(levelSchema) }), ...authenticatedErrors },
      },
    },
    async () => ({ items: await repository.listLevels() }),
  );

  api.post(
    "/levels",
    {
      preHandler: manage,
      schema: {
        operationId: "createHierarchyLevel",
        body: z.strictObject({
          label: z.string().trim().min(2).max(80),
          requiresZone: z.boolean().default(true),
          requiresState: z.boolean().default(false),
          reason: reasonSchema,
        }),
        response: { 201: levelSchema, ...writeErrors },
      },
    },
    async (request, reply) => {
      const created = await repository.createLevel(
        auditContext(request, request.staff!.user),
        request.body,
      );
      return reply.code(201).send(serializeLevel(created));
    },
  );

  api.patch(
    "/levels/:id",
    {
      preHandler: manage,
      schema: {
        operationId: "updateHierarchyLevel",
        params: idParams,
        body: z.strictObject({
          label: z.string().trim().min(2).max(80).optional(),
          requiresZone: z.boolean().optional(),
          requiresState: z.boolean().optional(),
          expectedVersion: versionSchema,
          reason: reasonSchema,
        }),
        response: { 200: levelSchema, ...writeErrors },
      },
    },
    async (request) =>
      serializeLevel(
        await repository.updateLevel(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );

  api.post(
    "/levels/reorder",
    {
      preHandler: manage,
      schema: {
        operationId: "reorderHierarchyLevels",
        body: z.strictObject({
          items: z
            .array(
              z.strictObject({
                id: z.uuid(),
                expectedVersion: versionSchema,
              }),
            )
            .min(1)
            .max(50),
          reason: reasonSchema,
        }),
        response: { 200: z.object({ items: z.array(levelSchema) }), ...writeErrors },
      },
    },
    async (request) => ({
      items: (
        await repository.reorderLevels(auditContext(request, request.staff!.user), request.body)
      ).map(serializeLevel),
    }),
  );

  api.post(
    "/levels/:id/retire",
    {
      preHandler: manage,
      schema: {
        operationId: "retireHierarchyLevel",
        params: idParams,
        body: z.strictObject({
          expectedVersion: versionSchema,
          reason: reasonSchema,
        }),
        response: { 200: levelSchema, ...writeErrors },
      },
    },
    async (request) =>
      serializeLevel(
        await repository.retireLevel(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );

  api.get(
    "/tree",
    {
      preHandler: read,
      schema: {
        operationId: "getHierarchyTree",
        querystring: z.object({
          parentId: z.uuid().optional(),
        }),
        response: {
          200: z.object({ items: z.array(treeNodeSchema) }),
          ...authenticatedErrors,
          404: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request) => ({ items: await repository.tree(request.query.parentId) }),
  );

  api.get(
    "/path/:employeeId",
    {
      preHandler: read,
      schema: {
        operationId: "getHierarchyPath",
        params: z.object({ employeeId: z.uuid() }),
        response: {
          200: z.object({ items: z.array(pathNodeSchema) }),
          ...targetErrors,
        },
      },
    },
    async (request) => ({ items: await repository.pathToTop(request.params.employeeId) }),
  );

  api.get(
    "/tail-mappings/:employeeId",
    {
      preHandler: read,
      schema: {
        operationId: "listHierarchyTailMappings",
        params: z.object({ employeeId: z.uuid() }),
        querystring: z.object({
          includeRemoved: z.enum(["true", "false"]).optional(),
        }),
        response: {
          200: z.object({
            asViewer: z.array(tailMappingViewSchema),
            asTarget: z.array(tailMappingViewSchema),
          }),
          ...targetErrors,
        },
      },
    },
    async (request) =>
      repository.listTailMappings(
        request.params.employeeId,
        request.query.includeRemoved === "true",
      ),
  );

  api.post(
    "/tail-mappings",
    {
      preHandler: manage,
      schema: {
        operationId: "addHierarchyTailMapping",
        body: z.strictObject({
          viewerEmployeeId: z.uuid(),
          targetEmployeeId: z.uuid(),
          reason: reasonSchema,
        }),
        response: { 201: tailMappingMutationSchema, ...writeErrors },
      },
    },
    async (request, reply) => {
      const created = await repository.addTailMapping(
        auditContext(request, request.staff!.user),
        request.body,
      );
      return reply.code(201).send({
        id: created.id,
        viewerEmployeeId: created.viewerEmployeeId,
        targetEmployeeId: created.targetEmployeeId,
        status: created.status,
        reason: created.reason,
        createdAt: created.createdAt.toISOString(),
        removedAt: created.removedAt?.toISOString() ?? null,
      });
    },
  );

  api.post(
    "/tail-mappings/:id/remove",
    {
      preHandler: manage,
      schema: {
        operationId: "removeHierarchyTailMapping",
        params: idParams,
        body: z.strictObject({
          reason: reasonSchema,
        }),
        response: { 200: tailMappingMutationSchema, ...writeErrors },
      },
    },
    async (request) => {
      const updated = await repository.removeTailMapping(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body,
      );
      return {
        id: updated.id,
        viewerEmployeeId: updated.viewerEmployeeId,
        targetEmployeeId: updated.targetEmployeeId,
        status: updated.status,
        reason: updated.reason,
        createdAt: updated.createdAt.toISOString(),
        removedAt: updated.removedAt?.toISOString() ?? null,
      };
    },
  );
}
