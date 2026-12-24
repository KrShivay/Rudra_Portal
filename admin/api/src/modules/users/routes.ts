import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { deliverySchema } from "../../platform/outbox.js";
import {
  authenticatedErrors,
  emailSchema,
  grantsSchema,
  idParams,
  nameSchema,
  roleSchema,
  staffProfile,
  targetErrors,
} from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createUserService } from "./service.js";

export function registerUserRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createUserService>,
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.users.read");
  const manage = auth.requirePermission("admin.users.manage");
  const date = z.iso.datetime().nullable();
  const user = staffProfile.extend({ disabledAt: date, temporaryExpiresAt: date });
  const serialize = (row: Awaited<ReturnType<typeof service.list>>[number]) => ({
    ...row,
    disabledAt: row.disabledAt?.toISOString() ?? null,
    temporaryExpiresAt: row.temporaryExpiresAt?.toISOString() ?? null,
  });
  const fields = z.object({ name: nameSchema, role: roleSchema, grants: grantsSchema.optional() });

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: read,
      schema: { response: { 200: z.array(user), ...authenticatedErrors } },
    },
    async () => (await service.list()).map(serialize),
  );

  api.post(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: manage,
      schema: {
        body: fields.extend({ email: emailSchema }),
        response: {
          201: z.object({ user, delivery: deliverySchema }),
          ...authenticatedErrors,
          409: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.create(auditContext(request, request.staff!.user), request.body);
      return reply.code(201).send({ ...result, user: serialize(result.user) });
    },
  );

  api.post(
    "/:id/password/reset",
    {
      preHandler: manage,
      schema: {
        params: idParams,
        response: { 200: z.object({ delivery: deliverySchema }), ...targetErrors },
      },
    },
    async (request) =>
      service.resetPassword(auditContext(request, request.staff!.user), request.params.id),
  );

  api.patch(
    "/:id",
    {
      preHandler: manage,
      schema: {
        params: idParams,
        body: fields
          .extend({ disabled: z.boolean() })
          .partial()
          .refine((value) => Object.keys(value).length > 0),
        response: { 200: user, ...targetErrors },
      },
    },
    async (request) =>
      serialize(
        await service.update(
          auditContext(request, request.staff!.user),
          request.params.id,
          request.body,
        ),
      ),
  );
}
