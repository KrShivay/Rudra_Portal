import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import {
  PERMISSION_CATALOGUE,
  permissionCodeSchema,
  portalSchema,
} from "@rd/server-kit/permissions";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { RolesRepository } from "./repository.js";

const date = z.iso.datetime({ offset: true });
const statusSchema = z.enum(["active", "disabled"]);
const userRoleStatusSchema = z.enum(["active", "revoked"]);
const scopeItemSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9._-]+$/);

const respPermissionSchema = z.object({
  permission: permissionCodeSchema,
  scopes: z.array(scopeItemSchema).max(100).nullable(),
});

const responsibilitySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  isSystem: z.boolean(),
  status: statusSchema,
  permissions: z.array(respPermissionSchema),
  createdAt: date,
  updatedAt: date,
});

const roleSchema = z.object({
  id: z.uuid(),
  portal: portalSchema,
  name: z.string(),
  description: z.string(),
  isSystem: z.boolean(),
  status: statusSchema,
  responsibilities: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      status: statusSchema,
    }),
  ),
  createdAt: date,
  updatedAt: date,
});

const catalogueItemSchema = z.object({
  code: z.string(),
  portal: portalSchema,
  labelKey: z.string(),
  label: z.string(),
  description: z.string(),
  scopeType: z.enum(["option_list", "journey", "locale"]).nullable(),
});

const writeErrors = { ...targetErrors, 409: problemSchema };

function actor(request: FastifyRequest) {
  const user = request.staff!.user;
  return { ...auditContext(request, user), actor: user };
}

export function registerRolesRoutes(
  app: FastifyInstance,
  repository: RolesRepository,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = auth.requirePermission("admin.roles.manage");

  api.get(
    "/permissions",
    {
      preHandler: manage,
      schema: {
        operationId: "getAdminRolesV1Permissions",
        response: {
          200: z.object({ permissions: z.array(catalogueItemSchema) }),
          ...authenticatedErrors,
        },
      },
    },
    async () => ({ permissions: [...PERMISSION_CATALOGUE] }),
  );

  api.get(
    "/responsibilities",
    {
      preHandler: manage,
      schema: {
        operationId: "getAdminRolesV1Responsibilities",
        response: {
          200: z.object({ responsibilities: z.array(responsibilitySchema) }),
          ...authenticatedErrors,
        },
      },
    },
    async () => ({ responsibilities: await repository.listResponsibilities() }),
  );

  api.post(
    "/responsibilities",
    {
      preHandler: manage,
      schema: {
        operationId: "postAdminRolesV1Responsibilities",
        body: z.strictObject({
          name: z.string().trim().min(2).max(80),
          description: z.string().trim().max(240).default(""),
          permissions: z.array(respPermissionSchema).min(1).max(100),
        }),
        response: {
          201: responsibilitySchema,
          ...writeErrors,
        },
      },
    },
    async (request, reply) => {
      const created = await repository.createResponsibility(
        actor(request),
        request.staff!.user.permissions,
        request.body,
      );
      return reply.code(201).send(created);
    },
  );

  api.patch(
    "/responsibilities/:id",
    {
      preHandler: manage,
      schema: {
        operationId: "patchAdminRolesV1ResponsibilitiesById",
        params: z.object({ id: z.uuid() }),
        body: z.strictObject({
          name: z.string().trim().min(2).max(80).optional(),
          description: z.string().trim().max(240).optional(),
          status: statusSchema.optional(),
          permissions: z.array(respPermissionSchema).max(100).optional(),
        }),
        response: {
          200: responsibilitySchema,
          ...writeErrors,
        },
      },
    },
    async (request) =>
      repository.updateResponsibility(
        actor(request),
        request.staff!.user.permissions,
        request.params.id,
        request.body,
      ),
  );

  api.get(
    "/roles",
    {
      preHandler: manage,
      schema: {
        operationId: "getAdminRolesV1Roles",
        querystring: z.object({ portal: portalSchema.optional() }),
        response: {
          200: z.object({ roles: z.array(roleSchema) }),
          ...authenticatedErrors,
          422: problemSchema,
        },
      },
    },
    async (request) => ({ roles: await repository.listRoles(request.query.portal) }),
  );

  api.post(
    "/roles",
    {
      preHandler: manage,
      schema: {
        operationId: "postAdminRolesV1Roles",
        body: z.strictObject({
          portal: portalSchema,
          name: z.string().trim().min(2).max(80),
          description: z.string().trim().max(240).default(""),
          responsibilityIds: z.array(z.uuid()).min(1).max(100),
        }),
        response: {
          201: roleSchema,
          ...writeErrors,
        },
      },
    },
    async (request, reply) => {
      const created = await repository.createRole(
        actor(request),
        request.staff!.user.permissions,
        request.body,
      );
      return reply.code(201).send(created);
    },
  );

  api.patch(
    "/roles/:id",
    {
      preHandler: manage,
      schema: {
        operationId: "patchAdminRolesV1RolesById",
        params: z.object({ id: z.uuid() }),
        body: z.strictObject({
          name: z.string().trim().min(2).max(80).optional(),
          description: z.string().trim().max(240).optional(),
          status: statusSchema.optional(),
          responsibilityIds: z.array(z.uuid()).max(100).optional(),
        }),
        response: {
          200: roleSchema,
          ...writeErrors,
        },
      },
    },
    async (request) =>
      repository.updateRole(
        actor(request),
        request.staff!.user.permissions,
        request.params.id,
        request.body,
      ),
  );

  api.get(
    "/roles/:id/employees",
    {
      preHandler: manage,
      schema: {
        operationId: "getAdminRolesV1RolesByIdEmployees",
        params: z.object({ id: z.uuid() }),
        response: {
          200: z.object({
            employees: z.array(
              z.object({
                userId: z.uuid(),
                email: z.email(),
                name: z.string(),
                status: userRoleStatusSchema,
                grantedBy: z.uuid().nullable(),
                grantedAt: date,
                revokedAt: date.nullable(),
              }),
            ),
          }),
          ...targetErrors,
        },
      },
    },
    async (request) => ({ employees: await repository.listRoleEmployees(request.params.id) }),
  );

  api.get(
    "/users",
    {
      preHandler: manage,
      schema: {
        operationId: "getAdminRolesV1Users",
        response: {
          200: z.object({
            users: z.array(
              z.object({
                id: z.uuid(),
                email: z.email(),
                name: z.string(),
                role: z.string(),
                disabled: z.boolean(),
                roles: z.array(
                  z.object({
                    roleId: z.uuid(),
                    roleName: z.string(),
                    portal: portalSchema,
                    status: userRoleStatusSchema,
                    grantedAt: date,
                  }),
                ),
              }),
            ),
          }),
          ...authenticatedErrors,
        },
      },
    },
    async () => ({ users: await repository.listUsersWithRoles() }),
  );

  api.post(
    "/users/:userId/roles",
    {
      preHandler: manage,
      schema: {
        operationId: "postAdminRolesV1UsersByUserIdRoles",
        params: z.object({ userId: z.uuid() }),
        body: z.strictObject({ roleId: z.uuid() }),
        response: {
          200: z.object({
            userId: z.uuid(),
            roleId: z.uuid(),
            status: userRoleStatusSchema,
          }),
          ...writeErrors,
        },
      },
    },
    async (request) =>
      repository.assignUserRole(
        actor(request),
        request.staff!.user.permissions,
        request.params.userId,
        request.body.roleId,
      ),
  );

  api.post(
    "/users/:userId/roles/:roleId/revoke",
    {
      preHandler: manage,
      schema: {
        operationId: "postAdminRolesV1UsersByUserIdRolesByRoleIdRevoke",
        params: z.object({ userId: z.uuid(), roleId: z.uuid() }),
        response: {
          200: z.object({
            userId: z.uuid(),
            roleId: z.uuid(),
            status: userRoleStatusSchema,
          }),
          ...targetErrors,
        },
      },
    },
    async (request) =>
      repository.revokeUserRole(actor(request), request.params.userId, request.params.roleId),
  );

  api.get(
    "/who-can",
    {
      preHandler: manage,
      schema: {
        operationId: "getAdminRolesV1WhoCan",
        querystring: z.object({
          permission: permissionCodeSchema,
          scope: scopeItemSchema.optional(),
        }),
        response: {
          200: z.object({
            users: z.array(
              z.object({
                userId: z.uuid(),
                email: z.email(),
                name: z.string(),
                grants: z.array(
                  z.object({
                    roleId: z.uuid(),
                    roleName: z.string(),
                    portal: portalSchema,
                    responsibilityName: z.string(),
                    scopes: z.array(z.string()).nullable(),
                  }),
                ),
              }),
            ),
          }),
          ...authenticatedErrors,
          422: problemSchema,
        },
      },
    },
    async (request) => ({
      users: await repository.whoCan(request.query.permission, request.query.scope),
    }),
  );
}
