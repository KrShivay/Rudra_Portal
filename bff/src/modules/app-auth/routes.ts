import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import { ApplicationError, mapError, problemSchema } from "../../platform/errors.js";
import { verifyWebhook } from "./crypto.js";
import { registerPasswordRecoveryRoutes } from "../auth/factor-routes.js";
import type { createFactorService } from "../auth/factors.js";
import type { createAppAuthService } from "./service.js";

import { redirectSchema } from "../../core/contract/registration.js";
import type { createRegistrationBootstrap } from "../registration/routes.js";

type Service = ReturnType<typeof createAppAuthService>;
const context = (request: FastifyRequest) => ({ requestId: request.id, ip: request.ip });
const errors = {
  400: problemSchema,
  401: problemSchema,
  415: problemSchema,
  422: problemSchema,
  423: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const response = <T extends z.ZodType>(schema: T) => ({ ...errors, 200: schema });
const ok = z.object({ status: z.literal("ok") });
const uuid = z.uuid();
const pin = z.string().regex(/^\d{6}$/);
const challengeParams = z.object({ challengeId: uuid });
const publicKey = z.string().min(1).max(512);
const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[\x20-\x7e]+$/);
const signed = { nonceId: uuid, signature: z.string().min(1).max(256) };
const deviceProof = { ...signed, deviceId: uuid };
const phone = z.string().regex(/^\+?\d{10,15}$/);
const ttl = z.number().int().positive();
const otpIssueSchema = z.object({
  expiresIn: ttl,
  resendIn: ttl.nullable(),
  sendsLeft: z.number().int().nonnegative(),
});
const pair = z.object({
  accessToken: z.string().regex(/^app_[A-Za-z0-9_-]{43}$/),
  refreshToken: z.string().regex(/^apr_[A-Za-z0-9_-]{43}$/),
  expiresIn: ttl,
  agentCode: z.string(),
  biometricOffer: z.boolean(),
});
const security = [{ appBearer: [] }];

function auditErrors(app: FastifyInstance, service: Service) {
  app.addHook("onError", async (request, _reply, error) => {
    const { operationId } = request.routeOptions.schema ?? {};
    if (typeof operationId === "string")
      await service.auditRejected(context(request), operationId, mapError(error, request.id).code);
  });
}

function enforceMinAppVersion(minVersionCode: number): preHandlerHookHandler {
  return (request, _reply, done) => {
    if (minVersionCode <= 0) return done();
    const raw = request.headers["x-app-version-code"];
    if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) {
      return done(
        new ApplicationError(426, "APP_UPDATE_REQUIRED", "Update the app to continue.", {
          reason: "APP_VERSION_MISSING_OR_INVALID",
        }),
      );
    }
    const version = Number(raw);
    if (!Number.isSafeInteger(version) || version < minVersionCode) {
      return done(
        new ApplicationError(426, "APP_UPDATE_REQUIRED", "Update the app to continue.", {
          reason: "APP_VERSION_TOO_OLD",
        }),
      );
    }
    done();
  };
}

export function registerAppAuthRoutes(
  app: FastifyInstance,
  service: Service,
  guard: preHandlerHookHandler,
  factors: ReturnType<typeof createFactorService>,
  registrationBootstrap?: ReturnType<typeof createRegistrationBootstrap>,
  minVersionCode = 0,
) {
  auditErrors(app, service);
  registerPasswordRecoveryRoutes(app, factors, true);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const minVersionGuard = enforceMinAppVersion(minVersionCode);
  api.get(
    "/captcha",
    {
      schema: {
        operationId: "appCaptcha",
        response: response(
          z.object({
            id: uuid,
            image: z.string(),
            length: z.number().int().positive(),
            expiresIn: ttl,
          }),
        ),
      },
    },
    (request) => service.captcha(context(request)),
  );
  api.post(
    "/login",
    {
      preValidation: minVersionGuard,
      schema: {
        operationId: "appLogin",
        body: z.strictObject({
          mobile: z.string().regex(/^[6-9]\d{9}$/),
          password: z.string().min(1).max(1024),
          captcha: z.strictObject({ id: uuid, answer: z.string().min(1).max(64) }),
          installId: text(200),
        }),
        response: {
          ...response(
            z.object({
              challengeId: uuid,
              method: z.enum(["sms_otp", "sim_binding"]),
              expiresIn: ttl,
              maskedMobile: z.string(),
              simBinding: z.object({ destination: phone, payload: z.string() }).optional(),
            }),
          ),
          426: problemSchema,
        },
      },
    },
    (request) => service.login(request.body, context(request)),
  );
  api.post(
    "/challenge/:challengeId/otp/resend",
    {
      schema: {
        operationId: "appOtpResend",
        params: challengeParams,
        response: response(otpIssueSchema),
      },
    },
    (request) => service.resend(request.params.challengeId, context(request)),
  );
  api.post(
    "/challenge/:challengeId/otp/fallback",
    {
      schema: {
        operationId: "appOtpFallback",
        params: challengeParams,
        response: response(otpIssueSchema),
      },
    },
    (request) => service.fallbackToOtp(request.params.challengeId, context(request)),
  );
  api.post(
    "/challenge/:challengeId/otp/verify",
    {
      schema: {
        operationId: "appOtpVerify",
        params: challengeParams,
        body: z.strictObject({ code: pin }),
        response: response(z.object({ status: z.literal("verified") })),
      },
    },
    (request) => service.verifyOtp(request.params.challengeId, request.body.code, context(request)),
  );
  api.get(
    "/challenge/:challengeId",
    {
      schema: {
        operationId: "appChallenge",
        params: challengeParams,
        response: response(
          z.object({ status: z.enum(["pending", "verified", "mismatch", "expired"]) }),
        ),
      },
    },
    (request) => service.challenge(request.params.challengeId, context(request)),
  );
  api.post(
    "/device",
    {
      schema: {
        operationId: "appBindDevice",
        body: z.strictObject({
          challengeId: uuid,
          installId: text(200),
          publicKey,
          model: text(200),
          appVersion: text(64),
        }),
        response: response(
          z.object({
            deviceId: uuid,
            pin: z.enum(["setup", "verify"]),
            tpinSetupRequired: z.boolean(),
          }),
        ),
      },
    },
    (request) => service.bind(request.body, context(request)),
  );
  api.post(
    "/pin/setup",
    {
      schema: {
        operationId: "appSetupPin",
        body: z.strictObject({ challengeId: uuid, deviceId: uuid, pin }),
        response: response(pair),
      },
    },
    (request) => service.setupPin(request.body, context(request)),
  );
  api.post(
    "/nonce",
    {
      schema: {
        operationId: "appNonce",
        body: z.strictObject({
          deviceId: uuid,
          purpose: z.enum(["unlock", "refresh", "biometric"]),
        }),
        response: response(z.object({ nonceId: uuid, nonce: z.string(), expiresIn: ttl })),
      },
    },
    (request) => service.nonce(request.body.deviceId, request.body.purpose, context(request)),
  );
  api.post(
    "/unlock",
    {
      preValidation: minVersionGuard,
      schema: {
        operationId: "appUnlock",
        body: z.strictObject({ ...deviceProof, pin }),
        response: { ...response(pair), 426: problemSchema },
      },
    },
    (request) => service.unlock(request.body, context(request)),
  );
  api.post(
    "/unlock/biometric",
    {
      preValidation: minVersionGuard,
      schema: {
        operationId: "appBiometricUnlock",
        body: z.strictObject(deviceProof),
        response: { ...response(pair), 426: problemSchema },
      },
    },
    (request) => service.unlock(request.body, context(request)),
  );
  api.post(
    "/refresh",
    {
      schema: {
        operationId: "appRefresh",
        body: z.strictObject({ ...signed, refreshToken: pair.shape.refreshToken }),
        response: response(pair),
      },
    },
    (request) => service.refresh(request.body, context(request)),
  );
  api.post(
    "/biometric",
    {
      preHandler: guard,
      schema: {
        operationId: "appRegisterBiometric",
        security,
        body: z.strictObject({ ...signed, publicKey }),
        response: response(ok),
      },
    },
    (request) => service.biometric(request.appSession!, request.body, context(request)),
  );
  api.post(
    "/biometric/disable",
    {
      preHandler: guard,
      schema: { operationId: "appDisableBiometric", security, response: response(ok) },
    },
    (request) => service.biometric(request.appSession!, null, context(request)),
  );
  api.post(
    "/logout",
    {
      preHandler: guard,
      schema: { operationId: "appLogout", security, response: response(ok) },
    },
    (request) => service.logout(request.appSession!, context(request)),
  );
  api.get(
    "/session",
    {
      preHandler: guard,
      schema: {
        operationId: "appSession",
        security,
        response: response(
          z.object({
            agentCode: z.string(),
            name: z.string(),
            maskedMobile: z.string(),
            deviceId: uuid,
            required: z.array(z.literal("tpin_setup")),
            biometricEnabled: z.boolean(),
            entitlements: z.array(z.object({ serviceCode: z.string(), enabled: z.boolean() })),
            moneyBlockedUntil: z.iso.datetime().nullable(),
            termsAccepted: z.boolean(),
            redirect: redirectSchema.optional(),
          }),
        ),
      },
    },
    async (request) => {
      const profile = await service.session(request.appSession!, context(request));
      return {
        ...profile,
        redirect: await registrationBootstrap?.(request, request.appSession!.agentId, true),
      };
    },
  );
}

export function registerAppSmsInbound(app: FastifyInstance, config: Config, service: Service) {
  auditErrors(app, service);
  app.removeContentTypeParser("application/json");
  const parseJson = app.getDefaultJsonParser("error", "error");
  app.addContentTypeParser<Buffer>(
    "application/json",
    { parseAs: "buffer", bodyLimit: 8192 },
    (request, body, done) => {
      const signature = request.headers["x-signature"];
      if (
        !verifyWebhook(
          config.APP_SMS_INBOUND_SECRET,
          body,
          typeof signature === "string" ? signature : undefined,
        )
      )
        return done(
          new ApplicationError(401, "APP_SMS_SIGNATURE_INVALID", "APP_SMS_SIGNATURE_INVALID", {
            reason: "APP_AUTH_INBOUND_SMS_SIGNATURE_INVALID",
          }),
        );
      parseJson(request, body.toString("utf8"), done);
    },
  );
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.post(
    "/inbound",
    {
      schema: {
        operationId: "appSmsInbound",
        headers: z.object({ "x-signature": z.string().regex(/^[0-9a-fA-F]{64}$/) }),
        body: z.strictObject({
          from: phone,
          to: phone,
          text: text(512),
          receivedAt: z.iso.datetime({ offset: true }),
        }),
        response: response(ok),
      },
    },
    async (request) => {
      await service.inbound(request.body, context(request));
      return { status: "ok" as const };
    },
  );
}

export function registerAppSmsSimulation(app: FastifyInstance, config: Config, service: Service) {
  if (config.NODE_ENV !== "production" && config.DEPLOY_ENV !== "production") {
    auditErrors(app, service);
    app.withTypeProvider<ZodTypeProvider>().post(
      "/inbound",
      {
        schema: {
          hide: true,
          operationId: "appSimulateSmsInbound",
          body: z.strictObject({ challengeId: uuid, from: phone }),
          response: response(ok),
        },
      },
      async (request) => {
        await service.simulate(request.body.challengeId, request.body.from, context(request));
        return { status: "ok" as const };
      },
    );
  }
}
