import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import { getRequestGeo } from "../../platform/request-geo.js";
import type { createSalesVisitsService } from "./visits.js";

type VisitsService = ReturnType<typeof createSalesVisitsService>;

const uuid = z.uuid();
const subjectTypeSchema = z.enum(["lead", "joiner"]);

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  428: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

const optionItemSchema = z.object({
  value: z.string(),
  label: z.string(),
  sort: z.number().int(),
});

const visitSchema = z.object({
  id: uuid,
  subjectType: subjectTypeSchema,
  subjectId: uuid,
  interactionType: z.enum(["visit", "call"]),
  employeeId: uuid,
  employeeName: z.string(),
  employeeCode: z.string(),
  shopPhotoFileId: uuid,
  latitude: z.number(),
  longitude: z.number(),
  accuracyM: z.number(),
  locationFixAt: z.iso.datetime(),
  distanceM: z.number().nullable(),
  outcome: z.string(),
  outcomeLabel: z.string(),
  remarks: z.string().nullable(),
  nextVisitAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

const context = (request: FastifyRequest) => ({ requestId: request.id, ip: request.ip });

export function registerSalesVisitsRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  fieldSurface: boolean,
  service: VisitsService,
) {
  app.addHook("onRequest", async () => assertRealRequestLocation());
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = fieldSurface ? [{ fieldBearer: [] }] : [];
  const op = (name: string) => (fieldSurface ? `field${name}` : `sales${name}`);

  api.get(
    "/options",
    {
      preHandler: guard,
      schema: {
        operationId: op("VisitsOptions"),
        security,
        response: {
          200: z.object({
            outcomes: z.array(optionItemSchema),
          }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (
        !actor ||
        (!actor.permissions.includes("sales.visits.read") &&
          !actor.permissions.includes("sales.visits.create"))
      ) {
        throw new ApplicationError(403, "SALES_VISIT_FORBIDDEN", "Permission denied", {
          reason: "SALES_VISIT_OPTIONS_FORBIDDEN",
        });
      }
      const lang = selectMessageLanguage(request.headers["accept-language"]);
      return service.getVisitOptions(lang);
    },
  );

  if (fieldSurface) {
    api.post(
      "/",
      {
        preHandler: guard,
        schema: {
          operationId: "fieldVisitsCreate",
          security,
          headers: z.object({
            "idempotency-key": uuid,
          }),
          body: z.strictObject({
            subjectType: subjectTypeSchema,
            subjectId: uuid,
            shopPhotoFileId: uuid,
            outcome: z.string().min(1).max(64),
            remarks: z.string().max(500).nullable().optional(),
            nextVisitAt: z.iso.datetime().nullable().optional(),
          }),
          response: {
            200: visitSchema,
            201: visitSchema,
            ...errors,
          },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const actor = request.salesActor;
        if (!actor || !actor.permissions.includes("sales.visits.create")) {
          throw new ApplicationError(403, "SALES_VISIT_FORBIDDEN", "Permission denied", {
            reason: "SALES_VISIT_CREATE_FORBIDDEN",
          });
        }
        const geo = getRequestGeo();
        if (!geo) {
          throw new ApplicationError(428, "LOCATION_REQUIRED", "A device location is required.", {
            reason: "SALES_VISIT_CREATE_LOCATION_MISSING",
          });
        }
        const lang = selectMessageLanguage(request.headers["accept-language"]);
        const result = await service.createVisit(
          actor,
          request.body,
          request.headers["idempotency-key"],
          geo,
          lang,
          context(request),
        );
        return reply.code(result.replayed ? 200 : 201).send(result.visit);
      },
    );
  }

  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        operationId: op("VisitsList"),
        security,
        querystring: z.strictObject({
          subjectType: subjectTypeSchema,
          subjectId: uuid,
          cursor: z.string().min(1).max(200).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        }),
        response: {
          200: z.object({
            limit: z.number().int().positive(),
            nextCursor: z.string().nullable(),
            items: z.array(visitSchema),
          }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.visits.read")) {
        throw new ApplicationError(403, "SALES_VISIT_FORBIDDEN", "Permission denied", {
          reason: "SALES_VISIT_LIST_FORBIDDEN",
        });
      }
      const lang = selectMessageLanguage(request.headers["accept-language"]);
      return service.listVisits(actor.employeeId, request.query, lang, context(request));
    },
  );

  api.get(
    "/:id/photo",
    {
      preHandler: guard,
      schema: {
        operationId: op("VisitsPhoto"),
        security,
        params: z.object({ id: uuid }),
        response: {
          200: z.unknown(),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.visits.read")) {
        throw new ApplicationError(403, "SALES_VISIT_FORBIDDEN", "Permission denied", {
          reason: "SALES_VISIT_PHOTO_FORBIDDEN",
        });
      }
      const photo = await service.getVisitPhoto(actor.employeeId, request.params.id);
      return reply.header("X-Content-Type-Options", "nosniff").type(photo.mime).send(photo.buffer);
    },
  );
}
