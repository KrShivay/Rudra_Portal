import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import { getRequestGeo } from "../../platform/request-geo.js";
import type { createSalesOverdueService } from "./overdue.js";

const uuid = z.uuid();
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
const params = z.object({ id: uuid });
const page = {
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const dpd = z.coerce.number().int().nonnegative().max(2147483647);
const filters = z.strictObject({
  ...page,
  ownerId: uuid.optional(),
  minDpd: dpd.optional(),
  maxDpd: dpd.optional(),
  disbursalMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  notContactedSince: z.iso.date().optional(),
});
const text = z.string().nullable();
const amount = z.number().int();
const coordinates = { latitude: z.number().nullable(), longitude: z.number().nullable() };
const figures = {
  asOfDate: z.iso.date(),
  overdueAmountPaise: amount,
  dpd: z.number().int(),
  listed: z.boolean(),
};
const summary = z.object({
  ...figures,
  id: uuid,
  loanId: z.string(),
  customerName: z.string(),
  customerMobileMasked: z.string(),
  customerType: z.enum(["agent", "merchant"]),
  shopName: text,
  ownerEmployeeId: uuid,
  ownerName: z.string(),
  ownerEmployeeCode: z.string(),
  ediPaise: amount.nullable(),
  disbursalDate: z.iso.date().nullable(),
});
const detail = summary.extend({
  ...coordinates,
  canRecordVisit: z.boolean(),
  customerMobile: text,
  alternateMobile: text,
  shopAddress: z.string(),
  pincode: z.string(),
  agentCode: text,
  lender: text,
  loanAmountPaise: amount.nullable(),
  lastPaymentDate: z.iso.date().nullable(),
});
const paging = { limit: z.number().int(), nextCursor: text };
const results = z.object({ ...paging, items: z.array(summary) });
const option = z.object({
  label: z.string(),
  value: z.string(),
  sort: z.number().int(),
  requiresNextDate: z.boolean(),
});
const interaction = z.object({
  id: uuid,
  interactionType: z.enum(["visit", "call"]),
  employeeName: z.string(),
  employeeCode: z.string(),
  outcome: z.string(),
  outcomeLabel: z.string(),
  remarks: text,
  nextVisitAt: z.iso.datetime().nullable(),
  paymentMade: z.boolean().nullable(),
  paymentAmountPaise: amount.nullable(),
  nonPaymentReason: text,
  nonPaymentReasonLabel: text,
  hasPaymentProof: z.boolean(),
  hasShopPhoto: z.boolean(),
  shopAddress: text,
  pincode: text,
  alternateMobile: text,
  ...coordinates,
  accuracyM: z.number().nullable(),
  locationFixAt: z.iso.datetime().nullable(),
  distanceM: z.number().nullable(),
  createdAt: z.iso.datetime(),
});
const call = z.strictObject({
  ownerId: uuid,
  outcome: z.string().trim().min(1).max(64),
  paymentMade: z.boolean(),
  paymentAmountPaise: amount.nullish(),
  paymentProofFileId: uuid.nullish(),
  nonPaymentReason: z.string().trim().max(64).nullish(),
  remarks: z.string().trim().max(500).nullish(),
  nextVisitAt: z.iso.datetime().nullish(),
});
const visit = call.extend({
  shopPhotoFileId: uuid,
  shopAddress: z.string().trim().min(1).max(500).nullish(),
  pincode: z
    .string()
    .regex(/^\d{6}$/)
    .nullish(),
  alternateMobile: z
    .string()
    .regex(/^[6-9]\d{9}$/)
    .nullish(),
});
const language = (r: FastifyRequest) => selectMessageLanguage(r.headers["accept-language"]);
const context = (r: FastifyRequest) => ({ requestId: r.id, ip: r.ip });
function actor(r: FastifyRequest, capture = false) {
  const user = r.salesActor;
  if (!user || !user.permissions.includes(capture ? "sales.overdue.capture" : "sales.overdue.read"))
    throw new ApplicationError(403, "SALES_OVERDUE_FORBIDDEN", "Permission denied", {
      reason: "SALES_OVERDUE_PERMISSION_DENIED",
    });
  return user;
}

export function registerSalesOverdueRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  field: boolean,
  service: ReturnType<typeof createSalesOverdueService>,
) {
  app.addHook("onRequest", async (_, reply) => {
    reply.header("Cache-Control", "no-store");
    assertRealRequestLocation();
  });
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = field ? [{ fieldBearer: [] }] : [];
  const op = (name: string) => (field ? "field" : "sales") + "Overdue" + name;
  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op("List"),
        querystring: filters,
        response: { 200: results, ...errors },
      },
    },
    async (r) => service.list(actor(r), r.query, context(r)),
  );
  api.post(
    "/search",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op("Search"),
        body: filters.extend({ query: z.string().trim().min(1).max(100) }),
        response: { 200: results, ...errors },
      },
    },
    async (r) => service.list(actor(r), r.body, context(r)),
  );
  api.get(
    "/options",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op("Options"),
        response: {
          200: z.object({ outcomes: z.array(option), nonPaymentReasons: z.array(option) }),
          ...errors,
        },
      },
    },
    async (r) => {
      actor(r, !r.salesActor?.permissions.includes("sales.overdue.read"));
      return service.options(language(r));
    },
  );
  api.get(
    "/:id",
    {
      preHandler: guard,
      schema: { security, operationId: op("Detail"), params, response: { 200: detail, ...errors } },
    },
    async (r) => service.detail(actor(r), r.params.id, context(r)),
  );
  api.get(
    "/:id/history",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op("History"),
        params,
        querystring: z.strictObject(page),
        response: {
          200: z.object({
            ...paging,
            items: z.array(interaction),
            figureHistory: z.array(z.object(figures)),
          }),
          ...errors,
        },
      },
    },
    async (r) => service.history(actor(r), r.params.id, r.query, language(r), context(r)),
  );
  api.get(
    "/interactions/:id/photo/:kind",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op("Photo"),
        params: params.extend({ kind: z.enum(["proof", "shop"]) }),
        response: { 200: z.unknown(), ...errors },
      },
    },
    async (r, reply) => {
      const photo = await service.photo(actor(r), r.params.id, r.params.kind, context(r));
      return reply.header("X-Content-Type-Options", "nosniff").type(photo.mime).send(photo.buffer);
    },
  );
  if (field)
    for (const kind of ["call", "visit"] as const) {
      api.post(
        "/:id/" + kind,
        {
          preHandler: guard,
          schema: {
            security,
            operationId: kind === "call" ? "fieldOverdueCaptureCall" : "fieldOverdueCaptureVisit",
            params,
            headers: z.object({ "idempotency-key": uuid }),
            body: kind === "call" ? call : visit,
            response: { 200: interaction, 201: interaction, ...errors },
          },
        },
        async (r, reply) => {
          const user = actor(r, true);
          const geo = getRequestGeo();
          if (!geo)
            throw new ApplicationError(428, "LOCATION_REQUIRED", "Device location required", {
              reason: "SALES_OVERDUE_LOCATION_MISSING",
            });
          const result = await service.capture(
            user,
            r.params.id,
            kind,
            r.body,
            r.headers["idempotency-key"],
            geo,
            language(r),
            context(r),
          );
          return reply.code(result.replayed ? 200 : 201).send(result.capture);
        },
      );
    }
}
