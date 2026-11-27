import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { createIncidentService } from "./service.js";

const date = z.iso.datetime({ offset: true });
const incidentStatus = z.enum(["degraded", "down"]);
const serviceCodeParams = z.object({ serviceCode: z.string().min(1).max(40) });

const incidentBody = z.object({
  status: incidentStatus,
  message: z.string().trim().min(1).max(120).nullable().optional(),
  startsAt: date.optional(),
  endsAt: date.nullable().optional(),
});

const incidentFields = z.object({
  status: incidentStatus,
  message: z.string().nullable(),
  startsAt: date,
  endsAt: date.nullable(),
  updatedBy: z.uuid(),
  updatedAt: date,
});

const incidentRowSchema = incidentFields.extend({
  serviceCode: z.string(),
});

const serviceIncidentEntrySchema = z.object({
  serviceCode: z.string(),
  titleKey: z.string(),
  incident: incidentFields.nullable(),
});

export function registerIncidentRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createIncidentService>,
  auth: Pick<AuthService, "requireRole">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  // Matches content routes: requireRole checks exact role membership without implicitly including "admin".
  const preHandler = auth.requireRole("manager", "support");

  api.get(
    "/incidents",
    {
      preHandler,
      schema: {
        response: { 200: z.array(serviceIncidentEntrySchema), ...authenticatedErrors },
      },
    },
    async () => service.list(),
  );

  api.put(
    "/incidents/:serviceCode",
    {
      preHandler,
      schema: {
        params: serviceCodeParams,
        body: incidentBody,
        response: { 200: incidentRowSchema, ...targetErrors },
      },
    },
    async (request) =>
      service.upsert(
        auditContext(request, request.staff!.user),
        request.params.serviceCode,
        request.body,
      ),
  );

  api.delete(
    "/incidents/:serviceCode",
    {
      preHandler,
      schema: {
        params: serviceCodeParams,
        response: { 204: z.undefined(), ...authenticatedErrors, 404: problemSchema },
      },
    },
    async (request, reply) => {
      await service.remove(auditContext(request, request.staff!.user), request.params.serviceCode);
      return reply.code(204).send();
    },
  );
}
