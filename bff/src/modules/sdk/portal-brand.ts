import { matchesIfNoneMatch, toPortalBrandConfig } from "@rd/server-kit/sdk-config";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import brandTokens from "../../../../packages/tokens/brand.json" with { type: "json" };
import { problemSchema } from "../../platform/errors.js";
import type { SdkConfigStore } from "./config-store.js";

const localizedTextSchema = z.object({
  en: z.string(),
  hi: z.string(),
});

const portalBrandAppSchema = z.object({
  name: z.string(),
  appName: localizedTextSchema,
  legalName: z.string(),
  address: localizedTextSchema,
  support: z.object({
    phone: z.string(),
    email: z.string(),
    hours: localizedTextSchema,
    paymentsEmail: z.string(),
    paymentsEscalationEmail: z.string(),
    walletEmail: z.string(),
    grievanceEmail: z.string(),
  }),
  urls: z.object({
    portalOrigin: z.string(),
    website: z.string(),
    faqUrl: z.string(),
    agentAppUrl: z.string(),
    privacyPolicyUrl: z.string(),
    cancellationRefundPolicyUrl: z.string(),
    aboutUsUrl: z.string(),
    contactUsUrl: z.string(),
  }),
});

const DEFAULT_HINDI_APP_CONSTANTS = {
  appNameHi: "रुद्रपे",
  addressHi:
    "रुद्रपे फिनटेक प्रा. लि., चौथी मंजिल, कैलाश टॉवर, सेक्टर-18, गुरुग्राम, हरियाणा, पिनकोड- 122015",
  supportHoursEn: "Mon-Sat, 9:00 AM - 7:00 PM IST",
  supportHoursHi: "सोम-शनि, सुबह 9:00 - शाम 7:00 IST",
};

function buildAppBrandConstants(appNameEn: string) {
  return {
    name: appNameEn || brandTokens.name,
    appName: {
      en: appNameEn || brandTokens.name,
      hi: DEFAULT_HINDI_APP_CONSTANTS.appNameHi,
    },
    legalName: brandTokens.legalName,
    address: {
      en: brandTokens.address,
      hi: DEFAULT_HINDI_APP_CONSTANTS.addressHi,
    },
    support: {
      phone: "+911244010100",
      email: brandTokens.email.support,
      hours: {
        en: DEFAULT_HINDI_APP_CONSTANTS.supportHoursEn,
        hi: DEFAULT_HINDI_APP_CONSTANTS.supportHoursHi,
      },
      paymentsEmail: brandTokens.email.care,
      paymentsEscalationEmail: brandTokens.email.serviceHead,
      walletEmail: brandTokens.email.queries,
      grievanceEmail: brandTokens.email.grievance,
    },
    urls: {
      portalOrigin: brandTokens.portalOrigin,
      website: brandTokens.website,
      faqUrl: brandTokens.faqUrl,
      agentAppUrl: brandTokens.urls.agentAppUrl,
      privacyPolicyUrl: brandTokens.urls.privacyPolicyUrl,
      cancellationRefundPolicyUrl: brandTokens.urls.cancellationRefundPolicyUrl,
      aboutUsUrl: brandTokens.urls.aboutUsUrl,
      contactUsUrl: brandTokens.urls.contactUsUrl,
    },
  };
}

const portalBrandResponseSchema = z.object({
  palette: z.string(),
  overrides: z
    .object({
      light: z.record(z.string(), z.string()).optional(),
      dark: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
  colors: z
    .object({
      light: z.record(z.string(), z.string()),
      dark: z.record(z.string(), z.string()),
    })
    .optional(),
  chrome: z.object({
    surfaces: z.enum(["neutral", "tinted"]),
    navigation: z.enum(["neutral", "brand"]),
  }),
  typography: z.object({
    font: z.unknown(),
  }),
  app: portalBrandAppSchema,
});

export function registerPortalBrandRoute(
  app: FastifyInstance,
  deps: { configStore: SdkConfigStore; tenant: string },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get(
    "/portal/config/v1/brand",
    {
      schema: {
        operationId: "getPortalBrandConfig",
        description:
          "Public, location-exempt published tenant brand configuration and app support constants.",
        security: [],
        response: {
          200: portalBrandResponseSchema,
          304: z.undefined(),
          404: problemSchema,
          429: problemSchema,
          503: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const snapshot = await deps.configStore.getPublishedBrand(deps.tenant);
      const strongEtag = `"${snapshot.checksum}"`;
      reply.header("ETag", strongEtag);
      reply.header("Cache-Control", "no-cache");
      if (matchesIfNoneMatch(request.headers["if-none-match"], snapshot.checksum)) {
        return reply.code(304).send();
      }
      return reply.code(200).send({
        ...toPortalBrandConfig(snapshot.config),
        app: buildAppBrandConstants(snapshot.config.appName.en),
      });
    },
  );
}
