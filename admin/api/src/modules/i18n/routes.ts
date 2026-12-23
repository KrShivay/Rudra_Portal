import {
  sdkInvalidationChannel,
  serializeSdkInvalidation,
  type SdkInvalidationEvent,
} from "@rd/server-kit/sdk-config-invalidation";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { I18nRepository } from "./repository.js";
import { diffPack, validatePackAgainstEnglish } from "./validate.js";

const date = z.iso.datetime({ offset: true });
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const localeTag = z
  .string()
  .trim()
  .min(2)
  .max(35)
  .regex(/^[A-Za-z0-9-]+$/);
const namespaceSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9_.-]*$/);

const localeSchema = z.object({
  tag: localeTag,
  englishName: z.string(),
  nativeName: z.string(),
  script: z.string(),
  direction: z.enum(["ltr", "rtl"]),
  fallbackChain: z.array(z.string()),
  minCompleteness: z.number().int().min(0).max(100),
  status: z.enum(["draft", "enabled", "disabled"]),
  completenessPercent: z.number().int().min(0).max(100).optional(),
  createdAt: date,
  updatedAt: date,
});

const packSummarySchema = z.object({
  id: z.uuid(),
  namespace: z.string(),
  locale: z.string(),
  version: z.int32().positive(),
  status: z.enum(["draft", "published", "retired"]),
  checksum,
  createdAt: date,
  createdBy: z.string(),
  updatedAt: date,
  publishedAt: date.nullable(),
  publishedBy: z.string().nullable(),
});

const packDetailSchema = packSummarySchema.extend({
  body: z.record(z.string(), z.string()),
});

const validationResultSchema = z.object({
  valid: z.boolean(),
  issues: z.array(
    z.object({
      key: z.string(),
      code: z.enum(["INVALID_VALUE", "INVALID_ICU", "PLACEHOLDER_MISMATCH"]),
      message: z.string(),
    }),
  ),
  completenessPercent: z.number().int().min(0).max(100),
  missingKeys: z.array(z.string()),
});

const completenessSchema = z.object({
  locale: z.string(),
  completenessPercent: z.number().int().min(0).max(100),
  totalKeys: z.number().int().nonnegative(),
  translatedKeys: z.number().int().nonnegative(),
  namespaces: z.array(
    z.object({
      namespace: z.string(),
      totalKeys: z.number().int().nonnegative(),
      translatedKeys: z.number().int().nonnegative(),
      completenessPercent: z.number().int().min(0).max(100),
      missingKeys: z.array(z.string()),
    }),
  ),
});

const exportSchema = z.object({
  locale: z.string(),
  namespaces: z.array(
    z.object({
      namespace: z.string(),
      entries: z.array(
        z.object({
          key: z.string(),
          en: z.string(),
          value: z.string().nullable(),
          missing: z.boolean(),
        }),
      ),
    }),
  ),
});

const writeErrors = { ...targetErrors, 409: problemSchema, 422: problemSchema };

function actor(request: FastifyRequest) {
  const user = request.staff!.user;
  return { ...auditContext(request, user), actor: user };
}

export function registerI18nRoutes(
  app: FastifyInstance,
  repository: I18nRepository,
  auth: AuthService,
  redis?: Pick<Redis, "publish">,
  deployEnv = "development",
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const view = auth.requirePermission("admin.i18n.read");
  const viewByTag = auth.requirePermission(
    "admin.i18n.read",
    (req) => (req.params as { tag?: string }).tag,
  );
  const viewByQueryLocale = auth.requirePermission(
    "admin.i18n.read",
    (req) => (req.query as { locale?: string } | undefined)?.locale,
  );
  const viewByBodyLocale = auth.requirePermission(
    "admin.i18n.read",
    (req) => (req.body as { locale?: string } | undefined)?.locale,
  );
  const viewById = auth.requirePermission(
    "admin.i18n.read",
    (req) => (req.params as { id?: string }).id,
  );
  const translateByBodyLocale = auth.requirePermission(
    "admin.i18n.translate",
    (req) => (req.body as { locale?: string } | undefined)?.locale,
  );
  const translateById = auth.requirePermission(
    "admin.i18n.translate",
    (req) => (req.params as { id?: string }).id,
  );
  const publishByBodyTag = auth.requirePermission(
    "admin.i18n.publish",
    (req) => (req.body as { tag?: string } | undefined)?.tag,
  );
  const publishByTag = auth.requirePermission(
    "admin.i18n.publish",
    (req) => (req.params as { tag?: string }).tag,
  );
  const publishById = auth.requirePermission(
    "admin.i18n.publish",
    (req) => (req.params as { id?: string }).id,
  );

  async function notify(request: FastifyRequest, event: SdkInvalidationEvent) {
    if (!redis) return;
    try {
      await redis.publish(sdkInvalidationChannel(deployEnv), serializeSdkInvalidation(event));
    } catch {
      request.log.warn({ event }, "SDK i18n invalidation failed");
    }
  }

  // ---- Locales ----

  api.get(
    "/locales",
    {
      preHandler: view,
      schema: {
        operationId: "listAdminI18nLocales",
        response: { 200: z.array(localeSchema), ...authenticatedErrors },
      },
    },
    async () => repository.listLocales(),
  );

  api.get(
    "/locales/:tag",
    {
      preHandler: viewByTag,
      schema: {
        operationId: "getAdminI18nLocale",
        params: z.object({ tag: localeTag }),
        response: { 200: localeSchema, ...targetErrors },
      },
    },
    async (request) => repository.getLocale(request.params.tag),
  );

  api.post(
    "/locales",
    {
      preHandler: publishByBodyTag,
      schema: {
        operationId: "createAdminI18nLocale",
        body: z.strictObject({
          tag: localeTag,
          englishName: z.string().trim().min(1).max(80),
          nativeName: z.string().trim().min(1).max(80),
          script: z.string().trim().min(2).max(16),
          direction: z.enum(["ltr", "rtl"]).default("ltr"),
          fallbackChain: z.array(localeTag).max(5).default(["en"]),
          minCompleteness: z.number().int().min(0).max(100).default(80),
        }),
        response: { 201: localeSchema, ...writeErrors },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await repository.createLocale(actor(request), request.body)),
  );

  api.patch(
    "/locales/:tag",
    {
      preHandler: publishByTag,
      schema: {
        operationId: "updateAdminI18nLocale",
        params: z.object({ tag: localeTag }),
        body: z.strictObject({
          englishName: z.string().trim().min(1).max(80).optional(),
          nativeName: z.string().trim().min(1).max(80).optional(),
          script: z.string().trim().min(2).max(16).optional(),
          direction: z.enum(["ltr", "rtl"]).optional(),
          fallbackChain: z.array(localeTag).max(5).optional(),
          minCompleteness: z.number().int().min(0).max(100).optional(),
          status: z.enum(["draft", "enabled", "disabled"]).optional(),
        }),
        response: { 200: localeSchema, ...writeErrors },
      },
    },
    async (request) => {
      const updated = await repository.updateLocale(
        actor(request),
        request.params.tag,
        request.body,
      );
      await notify(request, { kind: "i18n-locale", locale: updated.tag });
      return updated;
    },
  );

  api.get(
    "/locales/:tag/completeness",
    {
      preHandler: viewByTag,
      schema: {
        operationId: "getAdminI18nLocaleCompleteness",
        params: z.object({ tag: localeTag }),
        response: { 200: completenessSchema, ...targetErrors },
      },
    },
    async (request) => repository.completeness(request.params.tag),
  );

  api.get(
    "/locales/:tag/export",
    {
      preHandler: viewByTag,
      schema: {
        operationId: "exportAdminI18nLocaleSideBySide",
        params: z.object({ tag: localeTag }),
        querystring: z.object({ ns: namespaceSchema.optional() }),
        response: { 200: exportSchema, ...targetErrors },
      },
    },
    async (request) => repository.sideBySideExport(request.params.tag, request.query.ns),
  );

  // ---- Packs ----

  api.get(
    "/packs",
    {
      preHandler: viewByQueryLocale,
      schema: {
        operationId: "listAdminI18nPacks",
        querystring: z.object({
          namespace: namespaceSchema.optional(),
          locale: localeTag.optional(),
          status: z.enum(["draft", "published", "retired"]).optional(),
        }),
        response: { 200: z.array(packSummarySchema), ...authenticatedErrors },
      },
    },
    async (request) => repository.listPacks(request.query),
  );

  api.get(
    "/packs/diff",
    {
      preHandler: view,
      schema: {
        operationId: "diffAdminI18nPacks",
        querystring: z.object({
          fromId: z.uuid().optional(),
          toId: z.uuid(),
        }),
        response: {
          200: z.object({
            fromVersion: z.int32().positive().nullable(),
            toVersion: z.int32().positive(),
            toChecksum: checksum,
            changes: z.array(
              z.object({
                key: z.string(),
                before: z.string().optional(),
                after: z.string().optional(),
              }),
            ),
          }),
          ...targetErrors,
        },
      },
    },
    async (request) => {
      const { from, to } = await repository.comparePacks(request.query.fromId, request.query.toId);
      return {
        fromVersion: from?.version ?? null,
        toVersion: to.version,
        toChecksum: to.checksum,
        changes: diffPack(from?.body, to.body),
      };
    },
  );

  api.get(
    "/packs/:id",
    {
      preHandler: viewById,
      schema: {
        operationId: "getAdminI18nPack",
        params: idParams,
        response: { 200: packDetailSchema, ...targetErrors },
      },
    },
    async (request) => repository.getPack(request.params.id),
  );

  api.post(
    "/packs",
    {
      preHandler: translateByBodyLocale,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        operationId: "createAdminI18nPack",
        body: z.strictObject({
          namespace: namespaceSchema,
          locale: localeTag,
          sourceId: z.uuid().optional(),
          body: z.record(z.string(), z.string()).optional(),
        }),
        response: { 201: packDetailSchema, ...writeErrors },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await repository.createPack(actor(request), request.body)),
  );

  api.patch(
    "/packs/:id",
    {
      preHandler: translateById,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        operationId: "updateAdminI18nPack",
        params: idParams,
        body: z.strictObject({
          body: z.record(z.string(), z.string()),
          expectedChecksum: checksum.optional(),
        }),
        response: { 200: packSummarySchema, ...writeErrors, 413: problemSchema },
      },
    },
    async (request) =>
      repository.updatePack(
        actor(request),
        request.params.id,
        request.body.body,
        request.body.expectedChecksum,
      ),
  );

  api.post(
    "/packs/:id/validate",
    {
      preHandler: viewById,
      schema: {
        operationId: "validateAdminI18nPack",
        params: idParams,
        response: { 200: validationResultSchema, ...targetErrors },
      },
    },
    async (request) => repository.validatePack(request.params.id),
  );

  api.post(
    "/packs/validate-preview",
    {
      preHandler: viewByBodyLocale,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        operationId: "validateAdminI18nPreview",
        body: z.strictObject({
          locale: localeTag,
          body: z.record(z.string(), z.string()),
          englishBody: z.record(z.string(), z.string()).nullable().default(null),
        }),
        response: { 200: validationResultSchema, ...authenticatedErrors },
      },
    },
    async (request) =>
      validatePackAgainstEnglish(request.body.body, request.body.englishBody, request.body.locale),
  );

  api.post(
    "/packs/:id/publish",
    {
      preHandler: publishById,
      schema: {
        operationId: "publishAdminI18nPack",
        params: idParams,
        body: z.strictObject({
          expectedCurrentVersion: z.int32().positive().nullable().optional(),
        }),
        response: { 200: packSummarySchema, ...writeErrors },
      },
    },
    async (request) => {
      const published = await repository.publishPack(
        actor(request),
        request.params.id,
        request.body.expectedCurrentVersion,
      );
      await notify(request, {
        kind: "i18n-pack",
        locale: published.locale,
        namespace: published.namespace,
        version: published.version,
      });
      return published;
    },
  );

  api.post(
    "/packs/:id/retire",
    {
      preHandler: publishById,
      schema: {
        operationId: "retireAdminI18nPack",
        params: idParams,
        response: { 200: packSummarySchema, ...writeErrors },
      },
    },
    async (request) => {
      const retired = await repository.retirePack(actor(request), request.params.id);
      await notify(request, {
        kind: "i18n-pack",
        locale: retired.locale,
        namespace: retired.namespace,
        version: retired.version,
      });
      return retired;
    },
  );
}
