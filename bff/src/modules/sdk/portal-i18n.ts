import { matchesIfNoneMatch } from "@rd/server-kit/sdk-config";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import type { SdkConfigStore } from "./config-store.js";
import type { SdkI18nStore } from "./i18n/store.js";

const PORTAL_I18N_NAMESPACE = "portal";

const portalI18nErrors = {
  400: problemSchema,
  404: problemSchema,
  429: problemSchema,
  503: problemSchema,
} as const;

const portalLocaleDescriptorSchema = z.object({
  tag: z.string(),
  englishName: z.string(),
  nativeName: z.string(),
  script: z.string(),
  direction: z.enum(["ltr", "rtl"]),
  fallbackChain: z.array(z.string()),
  status: z.literal("enabled"),
});

const portalMessagePackResponseSchema = z.object({
  namespace: z.string(),
  locale: z.string(),
  version: z.number().int().positive(),
  messages: z.record(z.string(), z.string()),
});

const portalPackParamsSchema = z.object({
  locale: z
    .string()
    .trim()
    .min(2)
    .max(35)
    .regex(/^[A-Za-z0-9-]+$/),
});

const portalPackQuerySchema = z.object({
  ns: z.string().trim().max(200).optional(),
});

function sendPortalWithEtag(
  request: FastifyRequest,
  reply: FastifyReply,
  etagValue: string,
  body: unknown,
) {
  reply.header("ETag", `"${etagValue}"`);
  reply.header("Cache-Control", "no-cache");
  if (matchesIfNoneMatch(request.headers["if-none-match"], etagValue)) {
    return reply.code(304).send();
  }
  return reply.code(200).send(body);
}

export function registerPortalI18nRoutes(
  app: FastifyInstance,
  deps: {
    configStore: SdkConfigStore;
    i18nStore: SdkI18nStore;
    tenant: string;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get(
    "/portal/i18n/v1/locales",
    {
      schema: {
        operationId: "listPortalI18nLocales",
        description: "Public, location-exempt list of enabled portal locales for the tenant.",
        security: [],
        response: {
          200: z.array(portalLocaleDescriptorSchema),
          304: z.undefined(),
          ...portalI18nErrors,
        },
      },
    },
    async (request, reply) => {
      const brand = await deps.configStore.getPublishedBrand(deps.tenant);
      const { locales, etag } = await deps.i18nStore.getEnabledLocales(
        brand.config.locales.enabled,
      );
      return sendPortalWithEtag(request, reply, etag, locales);
    },
  );

  api.get(
    "/portal/i18n/v1/packs/:locale",
    {
      schema: {
        operationId: "getPortalI18nPack",
        description:
          "Public, location-exempt published portal language pack for a locale (portal namespace only).",
        security: [],
        params: portalPackParamsSchema,
        querystring: portalPackQuerySchema,
        response: {
          200: portalMessagePackResponseSchema,
          304: z.undefined(),
          ...portalI18nErrors,
        },
      },
    },
    async (request, reply) => {
      if (request.query.ns !== undefined && request.query.ns !== PORTAL_I18N_NAMESPACE) {
        throw new ApplicationError(404, "NOT_FOUND", "Language pack namespace is not available", {
          reason: "PORTAL_I18N_NAMESPACE_NOT_FOUND",
        });
      }
      const pack = await deps.i18nStore.getPublishedPack(request.params.locale, [
        PORTAL_I18N_NAMESPACE,
      ]);
      return sendPortalWithEtag(request, reply, pack.checksum, {
        namespace: pack.namespace,
        locale: pack.locale,
        version: pack.version,
        messages: pack.messages,
      });
    },
  );
}
