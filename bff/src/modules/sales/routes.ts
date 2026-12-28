import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import { mapError, problemSchema } from "../../platform/errors.js";
import { salesSessionCookieSettings } from "./auth.js";
import type { createSalesAuthService } from "./service.js";

type Service = ReturnType<typeof createSalesAuthService>;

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
const otpCode = z.string().regex(/^\d{6}$/);
const ttl = z.number().int().positive();
const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[\x20-\x7e]+$/);

const otpIssueSchema = z.object({
  expiresIn: ttl,
  resendIn: ttl.nullable(),
  sendsLeft: z.number().int().nonnegative(),
});

const fieldPairSchema = z.object({
  accessToken: z.string().regex(/^slfa_[A-Za-z0-9_-]{43}$/),
  refreshToken: z.string().regex(/^slfr_[A-Za-z0-9_-]{43}$/),
  expiresIn: ttl,
  employeeCode: z.string(),
});

const fieldBindResponseSchema = fieldPairSchema.extend({
  deviceId: uuid,
});

export function registerSalesAuthRoutes(
  app: FastifyInstance,
  service: Service,
  guard: preHandlerHookHandler,
  config: Config,
  fieldSurface: boolean,
) {
  const surface = fieldSurface ? "field" : "sales";
  const op = (name: string) => (fieldSurface ? `field${name}` : `sales${name}`);
  const security = fieldSurface ? [{ fieldBearer: [] }] : [];
  const cookieSettings = salesSessionCookieSettings(config);

  app.addHook("onError", async (request, _reply, error) => {
    const { operationId } = request.routeOptions.schema ?? {};
    if (typeof operationId === "string") {
      await service.auditRejected(context(request), operationId, mapError(error, request.id).code);
    }
  });

  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get(
    "/captcha",
    {
      schema: {
        operationId: op("AuthCaptcha"),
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
    (request) => service.issueCaptcha(context(request)),
  );

  api.post(
    "/login",
    {
      schema: {
        operationId: op("AuthLogin"),
        body: z.strictObject({
          mobile: z.string().regex(/^[6-9]\d{9}$/),
          captcha: z.strictObject({ id: uuid, answer: z.string().min(1).max(64) }),
        }),
        response: response(
          otpIssueSchema.extend({
            challengeId: uuid,
            maskedMobile: z.string(),
          }),
        ),
      },
    },
    (request) => service.login(request.body, context(request), surface),
  );

  api.post(
    "/challenge/:challengeId/otp/resend",
    {
      schema: {
        operationId: op("AuthOtpResend"),
        params: z.object({ challengeId: uuid }),
        response: response(otpIssueSchema),
      },
    },
    (request) => service.resend(request.params.challengeId, context(request), surface),
  );

  api.post(
    "/challenge/:challengeId/otp/verify",
    {
      schema: {
        operationId: op("AuthOtpVerify"),
        params: z.object({ challengeId: uuid }),
        body: z.strictObject({ code: otpCode }),
        response: response(
          fieldSurface
            ? z.object({ status: z.literal("verified") })
            : z.object({ status: z.literal("ok") }),
        ),
      },
    },
    async (request, reply) => {
      const result = await service.verifyOtp(
        request.params.challengeId,
        request.body.code,
        context(request),
        surface,
      );
      if (result.status === "ok") {
        reply.setCookie(cookieSettings.name, result.cookieValue, cookieSettings.options);
        return { status: "ok" as const };
      }
      return result;
    },
  );

  if (fieldSurface) {
    api.post(
      "/device",
      {
        schema: {
          operationId: "fieldAuthBindDevice",
          body: z.strictObject({
            challengeId: uuid,
            installId: text(200),
            publicKey: z.string().min(1).max(512),
            model: text(200),
            appVersion: text(64),
          }),
          response: response(fieldBindResponseSchema),
        },
      },
      (request) => service.bindDevice(request.body, context(request)),
    );

    api.post(
      "/nonce",
      {
        schema: {
          operationId: "fieldAuthNonce",
          body: z.strictObject({
            deviceId: uuid,
            purpose: z.literal("refresh"),
          }),
          response: response(z.object({ nonceId: uuid, nonce: z.string(), expiresIn: ttl })),
        },
      },
      (request) => service.nonce(request.body.deviceId, request.body.purpose, context(request)),
    );

    api.post(
      "/refresh",
      {
        schema: {
          operationId: "fieldAuthRefresh",
          body: z.strictObject({
            nonceId: uuid,
            signature: z.string().min(1).max(256),
            refreshToken: fieldPairSchema.shape.refreshToken,
          }),
          response: response(fieldPairSchema),
        },
      },
      (request) => service.refresh(request.body, context(request)),
    );
  }

  api.post(
    "/logout",
    {
      preHandler: guard,
      schema: {
        operationId: op("AuthLogout"),
        security,
        response: response(ok),
      },
    },
    async (request, reply) => {
      const credential = fieldSurface
        ? request.headers.authorization?.replace(/^Bearer\s+/i, "")
        : request.cookies?.[cookieSettings.name];
      const result = await service.logout(request.salesActor!, credential, context(request));
      if (!fieldSurface) {
        reply.clearCookie(cookieSettings.name, cookieSettings.options);
      }
      return result;
    },
  );
}

export function registerSalesMeRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  fieldSurface: boolean,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        operationId: fieldSurface ? "fieldMe" : "salesMe",
        security: fieldSurface ? [{ fieldBearer: [] }] : [],
        response: response(
          z.object({
            employeeId: uuid,
            employeeCode: z.string(),
            name: z.string(),
            levelLabel: z.string(),
            permissions: z.array(z.string()),
            maskedMobile: z.string(),
          }),
        ),
      },
    },
    async (request) => {
      const actor = request.salesActor!;
      return {
        employeeId: actor.employeeId,
        employeeCode: actor.employeeCode,
        name: actor.name,
        levelLabel: actor.levelLabel,
        permissions: actor.permissions,
        maskedMobile: `******${actor.mobile.slice(-4)}`,
      };
    },
  );
}
