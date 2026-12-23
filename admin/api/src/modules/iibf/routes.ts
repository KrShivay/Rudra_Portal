import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { problemSchema } from "../../platform/errors.js";
import { auditContext } from "../../platform/audit.js";
import { authenticatedErrors, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createIibfRepository } from "./repository.js";
import {
  agentParams,
  certificateFile,
  certificateFilters,
  certificatePage,
  certificateSummary,
  decisionInput,
} from "./schemas.js";

export function registerIibfRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createIibfRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.iibf.read");
  const review = auth.requirePermission("admin.iibf.review");

  api.get(
    "/iibf/certificates",
    {
      preHandler: read,
      schema: {
        querystring: certificateFilters,
        response: { 200: certificatePage, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request) => repository.list(request.query),
  );
  api.get(
    "/iibf/certificates/:agentId",
    {
      preHandler: read,
      schema: { params: agentParams, response: { 200: certificateFile, ...targetErrors } },
    },
    async (request) => repository.getFile(request.params.agentId),
  );
  api.post(
    "/iibf/certificates/:agentId/decision",
    {
      preHandler: review,
      schema: {
        params: agentParams,
        body: decisionInput,
        response: { 200: certificateSummary, ...targetErrors, 409: problemSchema },
      },
    },
    async (request) =>
      repository.decide(
        auditContext(request, request.staff!.user),
        request.params.agentId,
        request.body,
      ),
  );
}
