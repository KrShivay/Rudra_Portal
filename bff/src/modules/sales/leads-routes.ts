import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import { getRequestGeo } from "../../platform/request-geo.js";
import type { createSalesLeadsService } from "./leads.js";

type LeadsService = ReturnType<typeof createSalesLeadsService>;

const uuid = z.uuid();
const rmnSchema = z.string().regex(/^[6-9]\d{9}$/);
const pincodeSchema = z.string().regex(/^\d{6}$/);
const leadStatusSchema = z.enum([
  "new",
  "onboarding_in_progress",
  "kyc_submitted",
  "approved",
  "rejected",
  "not_interested",
]);
const customerTypeSchema = z.enum(["agent", "merchant"]);
const outcomeSchema = z.enum(["prospect", "onboarding", "not_interested"]);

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

const leadSummarySchema = z.object({
  id: uuid,
  customerType: customerTypeSchema,
  outcome: outcomeSchema,
  status: leadStatusSchema,
  customerName: z.string(),
  shopName: z.string(),
  rmnMasked: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  businessType: z.string(),
  businessPotential: z.string(),
  ownerEmployeeId: uuid,
  ownerName: z.string(),
  ownerEmployeeCode: z.string(),
  nextVisitAt: z.iso.datetime().nullable(),
  formSubmittedAt: z.iso.datetime(),
  kycSubmittedAt: z.iso.datetime().nullable(),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const leadDetailBaseSchema = leadSummarySchema.extend({
  rmn: z.string(),
  shopPhotoFileId: uuid,
  latitude: z.number(),
  longitude: z.number(),
  accuracyM: z.number(),
  locationFixAt: z.iso.datetime(),
  shopAddress: z.string(),
  district: z.string(),
  remarks: z.string().nullable(),
  email: z.string().nullable(),
  alternateMobile: z.string().nullable(),
  alternateMobileMasked: z.string().nullable(),
  productsInterested: z.array(z.string()),
  competitor: z.string().nullable(),
  createdByEmployeeId: uuid,
  applicationId: uuid.nullable(),
  agentId: uuid.nullable(),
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

const leadDetailWithHistorySchema = leadDetailBaseSchema.extend({
  businessTypeLabel: z.string(),
  businessPotentialLabel: z.string(),
  productsInterestedLabels: z.array(z.string()),
  canRecordVisit: z.boolean(),
  events: z.array(leadEventSchema),
});

const optionItemSchema = z.object({
  value: z.string(),
  label: z.string(),
  sort: z.number().int(),
});

const context = (request: FastifyRequest) => ({ requestId: request.id, ip: request.ip });

export function registerSalesLeadsRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  fieldSurface: boolean,
  service: LeadsService,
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
        operationId: op("LeadsOptions"),
        security,
        response: {
          200: z.object({
            businessTypes: z.array(optionItemSchema),
            businessPotentials: z.array(optionItemSchema),
            productsInterested: z.array(optionItemSchema),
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
        (!actor.permissions.includes("sales.leads.read") &&
          !actor.permissions.includes("sales.leads.create"))
      ) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_OPTIONS_FORBIDDEN",
        });
      }
      const lang = selectMessageLanguage(request.headers["accept-language"]);
      return service.getLeadOptions(lang);
    },
  );

  api.post(
    "/",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsCreate"),
        security,
        headers: z.object({
          "idempotency-key": uuid,
        }),
        body: z.strictObject({
          customerType: customerTypeSchema,
          outcome: outcomeSchema,
          customerName: z.string().min(1).max(120),
          shopName: z.string().min(1).max(160),
          rmn: rmnSchema,
          shopPhotoFileId: uuid,
          shopAddress: z.string().min(1).max(300),
          pincode: pincodeSchema,
          city: z.string().min(1).max(80),
          district: z.string().min(1).max(80),
          state: z.string().min(1).max(80),
          businessType: z.string().min(1).max(64),
          businessPotential: z.string().min(1).max(64),
          remarks: z.string().max(500).nullable().optional(),
          nextVisitAt: z.iso.datetime().nullable().optional(),
          email: z.string().max(254).nullable().optional(),
          alternateMobile: rmnSchema.nullable().optional(),
          productsInterested: z.array(z.string().min(1).max(64)).max(20).optional(),
          competitor: z.string().max(120).nullable().optional(),
        }),
        response: {
          200: leadDetailBaseSchema,
          201: leadDetailBaseSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.create")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_CREATE_FORBIDDEN",
        });
      }
      const geo = getRequestGeo();
      if (!geo) {
        throw new ApplicationError(428, "LOCATION_REQUIRED", "A device location is required.", {
          reason: "SALES_LEAD_CREATE_LOCATION_MISSING",
        });
      }
      const result = await service.createLead(
        actor,
        request.body,
        request.headers["idempotency-key"],
        geo,
        context(request),
      );
      return reply.code(result.replayed ? 200 : 201).send(result.lead);
    },
  );

  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsList"),
        security,
        querystring: z.strictObject({
          status: leadStatusSchema.optional(),
          fromDate: z.iso.date().optional(),
          toDate: z.iso.date().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(20),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            total: z.number().int().nonnegative(),
            limit: z.number().int().positive(),
            offset: z.number().int().nonnegative(),
            items: z.array(leadSummarySchema),
          }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.read")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_LIST_FORBIDDEN",
        });
      }
      return service.listLeads(actor.employeeId, request.query);
    },
  );

  // POST so a mobile number never appears in a URL.
  api.post(
    "/search",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsSearch"),
        security,
        body: z.strictObject({
          rmn: rmnSchema.optional(),
          submittedDate: z.iso.date().optional(),
          limit: z.number().int().min(1).max(100).default(20),
          offset: z.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            total: z.number().int().nonnegative(),
            limit: z.number().int().positive(),
            offset: z.number().int().nonnegative(),
            items: z.array(leadSummarySchema),
          }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.read")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_SEARCH_FORBIDDEN",
        });
      }
      return service.searchLeads(actor.employeeId, request.body);
    },
  );

  api.post(
    "/remap",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsRemapBulk"),
        security,
        body: z.strictObject({
          leadIds: z.array(uuid).min(1).max(100),
          newOwnerId: uuid,
          remark: z.string().min(1).max(500),
        }),
        response: {
          200: z.object({
            remappedCount: z.number().int().positive(),
            items: z.array(leadSummarySchema),
          }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.remap")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_REMAP_BULK_FORBIDDEN",
        });
      }
      return service.remapLeads(actor, request.body, context(request));
    },
  );

  api.get(
    "/:id",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsDetail"),
        security,
        params: z.object({ id: uuid }),
        response: {
          // Older web fixtures omit this additive flag. Field clients depend on it.
          200: fieldSurface
            ? leadDetailWithHistorySchema
            : leadDetailWithHistorySchema.partial({ canRecordVisit: true }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.read")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_DETAIL_FORBIDDEN",
        });
      }
      const lang = selectMessageLanguage(request.headers["accept-language"]);
      return service.getLeadDetail(actor, request.params.id, lang);
    },
  );

  api.get(
    "/:id/photo",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsPhoto"),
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
      if (!actor || !actor.permissions.includes("sales.leads.read")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_PHOTO_FORBIDDEN",
        });
      }
      const photo = await service.getLeadPhoto(actor.employeeId, request.params.id);
      return reply.header("X-Content-Type-Options", "nosniff").type(photo.mime).send(photo.buffer);
    },
  );

  api.patch(
    "/:id",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsEdit"),
        security,
        params: z.object({ id: uuid }),
        body: z.strictObject({
          expectedVersion: z.number().int().positive(),
          customerType: customerTypeSchema.optional(),
          outcome: outcomeSchema.optional(),
          customerName: z.string().min(1).max(120).optional(),
          shopName: z.string().min(1).max(160).optional(),
          rmn: rmnSchema.optional(),
          shopPhotoFileId: uuid.optional(),
          shopAddress: z.string().min(1).max(300).optional(),
          pincode: pincodeSchema.optional(),
          city: z.string().min(1).max(80).optional(),
          district: z.string().min(1).max(80).optional(),
          state: z.string().min(1).max(80).optional(),
          businessType: z.string().min(1).max(64).optional(),
          businessPotential: z.string().min(1).max(64).optional(),
          remarks: z.string().max(500).nullable().optional(),
          nextVisitAt: z.iso.datetime().nullable().optional(),
          email: z.string().max(254).nullable().optional(),
          alternateMobile: rmnSchema.nullable().optional(),
          productsInterested: z.array(z.string().min(1).max(64)).max(20).optional(),
          competitor: z.string().max(120).nullable().optional(),
        }),
        response: {
          200: leadDetailBaseSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.create")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_EDIT_FORBIDDEN",
        });
      }
      return service.editLead(actor, request.params.id, request.body, context(request));
    },
  );

  api.post(
    "/:id/not-interested",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsMarkNotInterested"),
        security,
        params: z.object({ id: uuid }),
        body: z.strictObject({
          remark: z.string().min(1).max(500),
        }),
        response: {
          200: leadDetailBaseSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.create")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_NOT_INTERESTED_FORBIDDEN",
        });
      }
      return service.markNotInterested(
        actor,
        request.params.id,
        request.body.remark,
        context(request),
      );
    },
  );

  api.post(
    "/:id/reopen",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsReopen"),
        security,
        params: z.object({ id: uuid }),
        body: z.strictObject({
          outcome: z.enum(["prospect", "onboarding"]),
          nextVisitAt: z.iso.datetime().nullable().optional(),
          remark: z.string().max(500).optional(),
        }),
        response: {
          200: leadDetailBaseSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.create")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_REOPEN_FORBIDDEN",
        });
      }
      return service.reopenLead(actor, request.params.id, request.body, context(request));
    },
  );

  api.post(
    "/:id/remap",
    {
      preHandler: guard,
      schema: {
        operationId: op("LeadsRemapOne"),
        security,
        params: z.object({ id: uuid }),
        body: z.strictObject({
          newOwnerId: uuid,
          remark: z.string().min(1).max(500),
        }),
        response: {
          200: leadSummarySchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.remap")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_LEAD_REMAP_ONE_FORBIDDEN",
        });
      }
      const res = await service.remapLeads(
        actor,
        {
          leadIds: [request.params.id],
          newOwnerId: request.body.newOwnerId,
          remark: request.body.remark,
        },
        context(request),
      );
      return res.items[0]!;
    },
  );
}
