import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import type { AuthService } from "../auth/routes.js";
import type { createLeadOptionsRepository } from "./repository.js";

type Repository = ReturnType<typeof createLeadOptionsRepository>;

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
};

const uuid = z.uuid();

const optionItemSchema = z.object({
  id: uuid,
  listKey: z.string(),
  value: z.string(),
  labelKey: z.string(),
  labelEn: z.string(),
  labelHi: z.string(),
  requiresNextDate: z.boolean(),
  sort: z.number().int(),
  status: z.enum(["active", "disabled"]),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const optionListSchema = z.object({
  key: z.string(),
  titleKey: z.string(),
  labelEn: z.string(),
  labelHi: z.string(),
  status: z.enum(["active", "disabled"]),
  items: z.array(optionItemSchema),
});

const historyItemSchema = z.object({
  id: uuid,
  listKey: z.string(),
  itemId: uuid.nullable(),
  kind: z.string(),
  changes: z.record(z.string(), z.unknown()),
  actorId: uuid.nullable(),
  reason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

const ctx = (request: FastifyRequest) => auditContext(request, request.staff?.user);

export function registerLeadOptionsRoutes(
  app: FastifyInstance,
  repository: Repository,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = auth.requirePermission("admin.sdk-options.edit");

  api.get(
    "/",
    {
      preHandler: manage,
      schema: {
        operationId: "listAdminLeadOptions",
        response: {
          200: z.object({ lists: z.array(optionListSchema) }),
          ...errors,
        },
      },
    },
    async () => ({ lists: await repository.listAll() }),
  );

  api.post(
    "/:listKey/items",
    {
      preHandler: manage,
      schema: {
        operationId: "addAdminLeadOptionItem",
        params: z.object({ listKey: z.string().min(1).max(64) }),
        body: z.strictObject({
          value: z.string().min(1).max(64),
          labelEn: z.string().min(1).max(120),
          labelHi: z.string().max(120).default(""),
          requiresNextDate: z.boolean().optional(),
          sort: z.number().int().min(0).optional(),
          reason: z.string().min(1).max(500),
        }),
        response: {
          201: optionItemSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      const created = await repository.addItem(request.params.listKey, request.body, ctx(request));
      return reply.code(201).send(created);
    },
  );

  api.patch(
    "/:listKey/items/:itemId",
    {
      preHandler: manage,
      schema: {
        operationId: "updateAdminLeadOptionItem",
        params: z.object({ listKey: z.string().min(1).max(64), itemId: uuid }),
        body: z.strictObject({
          labelEn: z.string().min(1).max(120).optional(),
          labelHi: z.string().max(120).optional(),
          requiresNextDate: z.boolean().optional(),
          sort: z.number().int().min(0).optional(),
          status: z.enum(["active", "disabled"]).optional(),
          reason: z.string().min(1).max(500),
        }),
        response: {
          200: optionItemSchema,
          ...errors,
        },
      },
    },
    (request) =>
      repository.updateItem(
        request.params.listKey,
        request.params.itemId,
        request.body,
        ctx(request),
      ),
  );

  api.post(
    "/:listKey/reorder",
    {
      preHandler: manage,
      schema: {
        operationId: "reorderAdminLeadOptionItems",
        params: z.object({ listKey: z.string().min(1).max(64) }),
        body: z.strictObject({
          orderedIds: z.array(uuid).min(1).max(200),
          reason: z.string().min(1).max(500),
        }),
        response: {
          200: z.object({ status: z.literal("ok") }),
          ...errors,
        },
      },
    },
    (request) => repository.reorderItems(request.params.listKey, request.body, ctx(request)),
  );

  api.get(
    "/:listKey/history",
    {
      preHandler: manage,
      schema: {
        operationId: "listAdminLeadOptionHistory",
        params: z.object({ listKey: z.string().min(1).max(64) }),
        response: {
          200: z.object({
            listKey: z.string(),
            items: z.array(historyItemSchema),
          }),
          ...errors,
        },
      },
    },
    (request) => repository.listHistory(request.params.listKey),
  );
}
