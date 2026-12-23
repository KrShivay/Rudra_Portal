import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { problemSchema } from "../../platform/errors.js";
import { auditContext } from "../../platform/audit.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createSupportRepository } from "./repository.js";
import {
  remarkInput,
  requestIdParams,
  requestLookupResponse,
  statusInput,
  ticketFilters,
  ticketPage,
  ticketView,
} from "./schemas.js";

export function registerSupportRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createSupportRepository>,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("support.tickets.read");
  const act = auth.requirePermission("support.tickets.reply");

  api.get(
    "/support/tickets",
    {
      preHandler: read,
      schema: {
        querystring: ticketFilters,
        response: { 200: ticketPage, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request) => repository.list(request.query),
  );
  api.get(
    "/support/tickets/:id",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: ticketView, ...targetErrors } },
    },
    async (request) => repository.get(request.params.id),
  );
  api.get(
    "/support/requests/:requestId",
    {
      preHandler: read,
      schema: {
        params: requestIdParams,
        response: { 200: requestLookupResponse, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request) =>
      repository.lookupRequest(
        auditContext(request, request.staff!.user),
        request.params.requestId,
      ),
  );
  api.post(
    "/support/tickets/:id/status",
    {
      preHandler: act,
      schema: {
        params: idParams,
        body: statusInput,
        response: { 200: ticketView, ...targetErrors, 409: problemSchema },
      },
    },
    async (request) =>
      repository.update(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body,
        request.staff!.user.name,
      ),
  );
  api.post(
    "/support/tickets/:id/remarks",
    {
      preHandler: act,
      bodyLimit: 16 * 1024,
      schema: {
        params: idParams,
        body: remarkInput,
        response: { 200: ticketView, ...targetErrors, 413: problemSchema },
      },
    },
    (request) =>
      repository.update(
        auditContext(request, request.staff!.user),
        request.params.id,
        { remark: request.body.text },
        request.staff!.user.name,
      ),
  );
}
