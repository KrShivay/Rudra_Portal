import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import type { createSalesJoinersService } from "./joiners.js";

type JoinersService = ReturnType<typeof createSalesJoinersService>;

const uuid = z.uuid();

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  422: problemSchema,
  428: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

const joinerRowSchema = z.object({
  agentId: uuid,
  agentCode: z.string().nullable(),
  leadId: uuid,
  customerName: z.string(),
  shopName: z.string(),
  rmnMasked: z.string(),
  ownerEmployeeId: uuid,
  ownerName: z.string(),
  ownerEmployeeCode: z.string(),
  approvedAt: z.iso.datetime(),
  agentStatus: z.enum(["active", "blocked"]),
  lastVisitAt: z.iso.datetime().nullable(),
});

const joinerPageSchema = z.object({
  limit: z.number().int().positive(),
  nextCursor: z.string().nullable(),
  items: z.array(joinerRowSchema),
});

const leadEventSchema = z.object({
  id: uuid,
  eventType: z.string(),
  actorType: z.string(),
  actorEmployeeId: uuid.nullable(),
  actorAdminId: uuid.nullable(),
  fromStatus: z.string().nullable(),
  toStatus: z.string().nullable(),
  fromOwnerId: uuid.nullable(),
  toOwnerId: uuid.nullable(),
  changes: z.record(z.string(), z.unknown()),
  remark: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

const joinerDetailSchema = joinerRowSchema.extend({
  customerType: z.enum(["agent", "merchant"]),
  outcome: z.enum(["prospect", "onboarding", "not_interested"]),
  status: z.enum([
    "new",
    "onboarding_in_progress",
    "kyc_submitted",
    "approved",
    "rejected",
    "not_interested",
  ]),
  rmn: z.string(),
  shopPhotoFileId: uuid,
  latitude: z.number(),
  longitude: z.number(),
  accuracyM: z.number(),
  locationFixAt: z.iso.datetime(),
  shopAddress: z.string(),
  pincode: z.string(),
  city: z.string(),
  district: z.string(),
  state: z.string(),
  businessType: z.string(),
  businessTypeLabel: z.string(),
  businessPotential: z.string(),
  businessPotentialLabel: z.string(),
  remarks: z.string().nullable(),
  nextVisitAt: z.iso.datetime().nullable(),
  email: z.string().nullable(),
  alternateMobile: z.string().nullable(),
  alternateMobileMasked: z.string().nullable(),
  productsInterested: z.array(z.string()),
  productsInterestedLabels: z.array(z.string()),
  competitor: z.string().nullable(),
  createdByEmployeeId: uuid,
  applicationId: uuid.nullable(),
  formSubmittedAt: z.iso.datetime(),
  kycSubmittedAt: z.iso.datetime().nullable(),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  canRecordVisit: z.boolean(),
  events: z.array(leadEventSchema),
});

const context = (request: FastifyRequest) => ({ requestId: request.id, ip: request.ip });

export function registerSalesJoinersRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  fieldSurface: boolean,
  service: JoinersService,
) {
  app.addHook("onRequest", async () => assertRealRequestLocation());
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = fieldSurface ? [{ fieldBearer: [] }] : [];
  const op = (name: string) => (fieldSurface ? `field${name}` : `sales${name}`);

  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        operationId: op("JoinersList"),
        security,
        querystring: z.strictObject({
          ownerId: uuid.optional(),
          fromDate: z.iso.date().optional(),
          toDate: z.iso.date().optional(),
          cursor: z.string().min(1).max(200).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        }),
        response: {
          200: joinerPageSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.joiners.read")) {
        throw new ApplicationError(403, "SALES_JOINER_FORBIDDEN", "Permission denied", {
          reason: "SALES_JOINER_LIST_FORBIDDEN",
        });
      }
      return service.queryJoiners(actor.employeeId, request.query, {
        ...context(request),
        action: "sales.joiner.list",
      });
    },
  );

  // POST so mobile numbers and names never appear in a URL.
  api.post(
    "/search",
    {
      preHandler: guard,
      schema: {
        operationId: op("JoinersSearch"),
        security,
        body: z.strictObject({
          query: z.string().trim().min(1).max(100).optional(),
          ownerId: uuid.optional(),
          fromDate: z.iso.date().optional(),
          toDate: z.iso.date().optional(),
          cursor: z.string().min(1).max(200).optional(),
          limit: z.number().int().min(1).max(100).default(20),
        }),
        response: {
          200: joinerPageSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.joiners.read")) {
        throw new ApplicationError(403, "SALES_JOINER_FORBIDDEN", "Permission denied", {
          reason: "SALES_JOINER_SEARCH_FORBIDDEN",
        });
      }
      return service.queryJoiners(actor.employeeId, request.body, {
        ...context(request),
        action: "sales.joiner.search",
      });
    },
  );

  api.get(
    "/:agentId",
    {
      preHandler: guard,
      schema: {
        operationId: op("JoinersDetail"),
        security,
        params: z.object({ agentId: uuid }),
        response: {
          200: fieldSurface
            ? joinerDetailSchema
            : joinerDetailSchema.partial({ canRecordVisit: true }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.joiners.read")) {
        throw new ApplicationError(403, "SALES_JOINER_FORBIDDEN", "Permission denied", {
          reason: "SALES_JOINER_DETAIL_FORBIDDEN",
        });
      }
      const lang = selectMessageLanguage(request.headers["accept-language"]);
      return service.getJoinerDetail(actor, request.params.agentId, lang, context(request));
    },
  );
}
