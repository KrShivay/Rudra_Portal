import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, okSchema, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createDownloadRepository } from "./repository.js";
import {
  createDownloadBody,
  decodeDownloadFile,
  downloadView,
  updateDownloadBody,
  uploadBodyLimit,
} from "./schemas.js";

export function registerDownloadRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createDownloadRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = auth.requirePermission("admin.downloads.manage");

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: manage,
      schema: { response: { 200: z.array(downloadView), ...authenticatedErrors } },
    },
    async () => repository.list(),
  );

  api.post(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      onRequest: manage,
      bodyLimit: uploadBodyLimit,
      schema: {
        body: createDownloadBody,
        response: {
          201: downloadView,
          413: problemSchema,
          422: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request, reply) => {
      const { file, ...metadata } = request.body;
      const item = await repository.create(auditContext(request, request.staff!.user), {
        ...metadata,
        ...decodeDownloadFile(file),
      });
      return reply.code(201).send(item);
    },
  );

  api.patch(
    "/:id",
    {
      onRequest: manage,
      bodyLimit: uploadBodyLimit,
      schema: {
        params: idParams,
        body: updateDownloadBody,
        response: { 200: downloadView, 413: problemSchema, ...targetErrors },
      },
    },
    async (request) => {
      const { file, ...metadata } = request.body;
      return repository.update(auditContext(request, request.staff!.user), request.params.id, {
        ...metadata,
        ...(file && decodeDownloadFile(file)),
      });
    },
  );

  api.delete(
    "/:id",
    {
      preHandler: manage,
      schema: { params: idParams, response: { 200: okSchema, ...targetErrors } },
    },
    async (request) => {
      await repository.remove(auditContext(request, request.staff!.user), request.params.id);
      return { ok: true } as const;
    },
  );
}
