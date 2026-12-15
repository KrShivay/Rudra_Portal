import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { problemSchema } from "../../../platform/errors.js";
import type { createSdkAuth } from "../auth.js";
import type { SdkConfigStore } from "../config-store.js";
import { SDK_PATHS } from "../paths.js";
import type { SdkI18nStore } from "./store.js";

const sdkSecurity = { security: [{ sdkBearer: [] }] } as const;

const sdkErrors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
} as const;

const localeDescriptorSchema = z.object({
  tag: z.string(),
  englishName: z.string(),
  nativeName: z.string(),
  script: z.string(),
  direction: z.enum(["ltr", "rtl"]),
  fallbackChain: z.array(z.string()),
  status: z.literal("enabled"),
});

const messagePackResponseSchema = z.object({
  namespace: z.string(),
  locale: z.string(),
  version: z.number().int().positive(),
  messages: z.record(z.string(), z.string()),
});

const packParamsSchema = z.object({
  locale: z
    .string()
    .trim()
    .min(2)
    .max(35)
    .regex(/^[A-Za-z0-9-]+$/),
});

const packQuerySchema = z.object({
  ns: z.string().trim().max(200).optional(),
});

export function registerSdkI18nRoutes(
  app: FastifyInstance,
  deps: {
    auth: ReturnType<typeof createSdkAuth>;
    configStore: SdkConfigStore;
    i18nStore: SdkI18nStore;
    sendWithEtag: (
      request: FastifyRequest,
      reply: FastifyReply,
      etagValue: string,
      body: unknown,
    ) => FastifyReply;
  },
) {
  const { auth, configStore, i18nStore, sendWithEtag } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();

  const authorize = async (request: FastifyRequest) => {
    await auth.authorize(request);
  };

  api.get(
    SDK_PATHS.i18nLocales,
    {
      preValidation: authorize,
      schema: {
        operationId: "listSdkI18nLocales",
        ...sdkSecurity,
        response: {
          200: z.array(localeDescriptorSchema),
          304: z.undefined(),
          ...sdkErrors,
        },
      },
    },
    async (request, reply) => {
      const session = auth.session(request);
      const brand = await configStore.getPublishedBrand(session.tenant);
      const { locales, etag } = await i18nStore.getEnabledLocales(brand.config.locales.enabled);
      return sendWithEtag(request, reply, etag, locales);
    },
  );

  api.get(
    SDK_PATHS.i18nPackByLocale,
    {
      preValidation: authorize,
      schema: {
        operationId: "getSdkI18nPack",
        ...sdkSecurity,
        params: packParamsSchema,
        querystring: packQuerySchema,
        response: {
          200: messagePackResponseSchema,
          304: z.undefined(),
          ...sdkErrors,
        },
      },
    },
    async (request, reply) => {
      const namespaces = request.query.ns
        ? request.query.ns
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
        : undefined;
      const pack = await i18nStore.getPublishedPack(request.params.locale, namespaces);
      return sendWithEtag(request, reply, pack.checksum, {
        namespace: pack.namespace,
        locale: pack.locale,
        version: pack.version,
        messages: pack.messages,
      });
    },
  );
}
