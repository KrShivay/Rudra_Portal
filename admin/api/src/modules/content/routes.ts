import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, okSchema, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createContentService } from "./service.js";

const date = z.iso.datetime({ offset: true });
const common = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(500),
  startsAt: date,
  endsAt: date.nullable().optional(),
  active: z.boolean().optional(),
});
const output = common.extend({
  id: z.uuid(),
  active: z.boolean(),
  endsAt: date.nullable(),
  updatedBy: z.uuid(),
  updatedAt: date,
});
const linkRoute = z
  .string()
  .regex(/^\/(?!\/)[a-z0-9/_-]*$/)
  .nullable();
const sortOrder = z.int32();
const severity = z.enum(["info", "warning", "critical"]);
const bannerFields = common.extend({
  linkRoute: linkRoute.optional(),
  sortOrder: sortOrder.optional(),
});
const noticeFields = common.extend({ severity });
const schemas = {
  banners: {
    body: bannerFields,
    patch: bannerFields.partial().refine((fields) => Object.keys(fields).length > 0),
    response: output.extend({ linkRoute, sortOrder }),
  },
  notices: {
    body: noticeFields,
    patch: noticeFields.partial().refine((fields) => Object.keys(fields).length > 0),
    response: output.extend({ severity }),
  },
};

export function registerContentRoutes(
  app: FastifyInstance,
  resource: keyof typeof schemas,
  service: ReturnType<typeof createContentService>,
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const preHandler = auth.requirePermission("admin.content.manage");
  const { body, patch, response } = schemas[resource];
  const path = "/";

  api.get(
    path,
    {
      prefixTrailingSlash: "no-slash",
      preHandler,
      schema: { response: { 200: z.array(response), ...authenticatedErrors } },
    },
    async () => service.list(),
  );

  api.post(
    path,
    {
      prefixTrailingSlash: "no-slash",
      preHandler,
      schema: {
        body,
        response: { 201: response, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request, reply) => {
      const row = await service.create(auditContext(request, request.staff!.user), request.body);
      return reply.code(201).send(row);
    },
  );

  api.patch(
    "/:id",
    {
      preHandler,
      schema: {
        params: idParams,
        body: patch,
        response: { 200: response, ...targetErrors },
      },
    },
    async (request) =>
      service.update(auditContext(request, request.staff!.user), request.params.id, request.body),
  );

  api.delete(
    "/:id",
    {
      preHandler,
      schema: { params: idParams, response: { 200: okSchema, ...targetErrors } },
    },
    async (request) => {
      await service.remove(auditContext(request, request.staff!.user), request.params.id);
      return { ok: true } as const;
    },
  );
}
