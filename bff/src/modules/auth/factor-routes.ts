import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { newPasswordSchema as newPassword } from "@rd/server-kit/password-policy";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { sessionCookie, sessionCookieOptions } from "../../platform/session.js";
import type { AppSession } from "../app-auth/repository.js";
import { dobValue, panValue } from "./proofs.js";
import type { createFactorService } from "./factors.js";
import { summarizeDevice } from "./login-activity.js";

type AppFactorTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  agentCode: string;
};

export type FactorRouteOptions = {
  appSurface?: boolean;
  rotateAppSession?: (session: AppSession, generation: number) => Promise<AppFactorTokens>;
};

const errors = {
  401: problemSchema,
  403: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const code = z.string().regex(/^\d{6}$/);
const context = (r: { id: string; ip: string }) => ({ requestId: r.id, ip: r.ip });
const ok = z.object({ status: z.literal("ok") });
const challenge = z.object({
  id: z.uuid(),
  expiresIn: z.number().int(),
  resendIn: z.number().int().nullable(),
  sendsLeft: z.number().int().min(0),
});
const passwordProblemResponse = problemSchema.describe(
  "Invalid request or a replacement password rejected as WEAK_PASSWORD.",
);
const otpAnswer = { id: z.uuid(), code };
const resetToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const panProof = z.strictObject({ type: z.literal("pan"), value: panValue });
const dobProof = z.strictObject({ type: z.literal("dob"), value: dobValue });
const token = z.object({ resetToken: z.string(), expiresIn: z.number().int() });

export async function registerFactorRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createFactorService>,
  options: FactorRouteOptions = {},
) {
  const appSurface = options.appSurface ?? false;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const appRotated = z.object({
    status: z.literal("ok"),
    accessToken: z.string(),
    refreshToken: z.string(),
    expiresIn: z.number().int().positive(),
    agentCode: z.string(),
  });
  const active = z.object({ state: z.literal("active") });
  const sessionMaxAge = (expiresAt: number) =>
    Math.max(1, Math.floor((expiresAt - Date.now()) / 1000));
  if (appSurface) {
    const appRotatedRoute = <T extends z.ZodType>(
      path: string,
      operationId: string,
      body: T,
      run: (
        request: FastifyRequest,
        input: z.output<T>,
        ctx: ReturnType<typeof context>,
      ) => Promise<{ kind: "app"; generation: number } | { kind: "web"; rotated: unknown }>,
      validation = problemSchema,
    ) =>
      api.post(
        path,
        {
          schema: { operationId, body, response: { 200: appRotated, ...errors, 422: validation } },
        },
        async (r) => {
          const res = await run(r, r.body as z.output<T>, context(r));
          if (res.kind !== "app")
            throw new ApplicationError(500, "INTERNAL_ERROR", "Unexpected session kind", {
              reason: "APP_FACTOR_UNEXPECTED_SESSION_KIND",
            });
          const tokens = await options.rotateAppSession!(r.appSession!, res.generation);
          return {
            status: "ok" as const,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            expiresIn: tokens.expiresIn,
            agentCode: tokens.agentCode,
          };
        },
      );
    appRotatedRoute("/tpin/setup", "setupTpin", z.strictObject({ tpin: code }), (r, body, ctx) =>
      service.setupFor("tpin", r, body.tpin, ctx),
    );
    appRotatedRoute(
      "/password/change",
      "changePassword",
      z.strictObject({ currentPassword: z.string().min(1).max(1024), newPassword }),
      (r, body, ctx) => service.changePasswordFor(r, body.currentPassword, body.newPassword, ctx),
      passwordProblemResponse,
    );
    api.post(
      "/tpin/change/otp",
      { schema: { operationId: "issueTpinChangeOtp", response: { 200: challenge, ...errors } } },
      async (r) => service.issueTpinChangeFor(r, context(r)),
    );
    appRotatedRoute(
      "/tpin/change",
      "changeTpin",
      z.strictObject({ ...otpAnswer, newTpin: code }),
      (r, body, ctx) => service.changeTpinFor(r, body.id, body.code, body.newTpin, ctx),
    );
    return;
  }
  // An exhausted OTP flow revokes the pending login: drop the cookie so the agent restarts.
  const clearOnLimit =
    (reply: { clearCookie: (name: string, options: object) => unknown }) =>
    (error: unknown): never => {
      if (error instanceof ApplicationError && error.code === "OTP_LIMIT_REACHED")
        reply.clearCookie(sessionCookie, sessionCookieOptions);
      throw error;
    };
  api.get(
    "/2fa",
    {
      schema: {
        operationId: "getPendingFactor",
        response: {
          200: z.object({ methods: z.array(z.enum(["otp", "pin"])) }),
          ...errors,
        },
      },
    },
    async (r) => {
      const { session, identity } = await service.current(r.cookies[sessionCookie]);
      if (session.state !== "pending_2fa")
        throw new ApplicationError(409, "ALREADY_ACTIVE", "Session already active", {
          reason: "AUTH_FACTOR_SESSION_ALREADY_ACTIVE",
        });
      return {
        methods: [
          "otp" as const,
          ...(identity.hasPin && !identity.pinLocked ? (["pin"] as const) : []),
        ],
      };
    },
  );
  api.post(
    "/2fa/otp",
    { schema: { operationId: "issueFactorOtp", response: { 200: challenge, ...errors } } },
    async (r, reply) =>
      service.issueOtp(r.cookies[sessionCookie], context(r)).catch(clearOnLimit(reply)),
  );
  api.post(
    "/2fa/otp/verify",
    {
      schema: {
        operationId: "verifyFactorOtp",
        body: z.strictObject({ code, id: z.uuid() }),
        response: { 200: active, ...errors },
      },
    },
    async (r, reply) => {
      const result = await service
        .verify(
          r.cookies[sessionCookie],
          "otp",
          r.body.code,
          r.body.id,
          context(r),
          summarizeDevice(r.headers["user-agent"]),
        )
        .catch(clearOnLimit(reply));
      reply.setCookie(sessionCookie, result.id, {
        ...sessionCookieOptions,
        maxAge: sessionMaxAge(result.session.expiresAt),
      });
      return { state: "active" as const };
    },
  );
  api.post(
    "/2fa/pin/verify",
    {
      schema: {
        operationId: "verifyFactorPin",
        body: z.strictObject({ code }),
        response: { 200: active, ...errors },
      },
    },
    async (r, reply) => {
      const result = await service.verify(
        r.cookies[sessionCookie],
        "pin",
        r.body.code,
        undefined,
        context(r),
        summarizeDevice(r.headers["user-agent"]),
      );
      reply.setCookie(sessionCookie, result.id, {
        ...sessionCookieOptions,
        maxAge: sessionMaxAge(result.session.expiresAt),
      });
      return { state: "active" as const };
    },
  );
  const setupRoute = <T extends z.ZodType<Record<string, string>>>(
    kind: "pin" | "tpin",
    operationId: string,
    body: T,
  ) =>
    api.post(
      `/${kind}/setup`,
      { schema: { operationId, body, response: { 200: ok, ...errors } } },
      async (r, reply) => {
        const value = (r.body as Record<string, string>)[kind]!;
        const result = await service.setup(kind, r.cookies[sessionCookie], value, context(r));
        reply.setCookie(sessionCookie, result.id, {
          ...sessionCookieOptions,
          maxAge: sessionMaxAge(result.session.expiresAt),
        });
        return { status: "ok" as const };
      },
    );
  setupRoute("pin", "setupPin", z.strictObject({ pin: code }));
  setupRoute("tpin", "setupTpin", z.strictObject({ tpin: code }));
  const tpinProof = z.strictObject({ type: z.literal("tpin"), value: code });
  const rotated = <T extends z.ZodType>(
    path: string,
    operationId: string,
    body: T,
    change: (
      id: string | undefined,
      input: z.output<T>,
      ctx: ReturnType<typeof context>,
    ) => ReturnType<typeof service.changePassword>,
    validation = problemSchema,
  ) =>
    api.post(
      path,
      { schema: { operationId, body, response: { 200: ok, ...errors, 422: validation } } },
      async (r, reply) => {
        const result = await change(r.cookies[sessionCookie], r.body as z.output<T>, context(r));
        reply.setCookie(sessionCookie, result.id, {
          ...sessionCookieOptions,
          maxAge: sessionMaxAge(result.session.expiresAt),
        });
        return { status: "ok" as const };
      },
    );
  rotated(
    "/password/change",
    "changePassword",
    z.strictObject({ currentPassword: z.string().min(1).max(1024), newPassword }),
    (id, body, ctx) => service.changePassword(id, body.currentPassword, body.newPassword, ctx),
    passwordProblemResponse,
  );
  rotated(
    "/pin/change",
    "changePin",
    z.strictObject({ currentPin: code, newPin: code }),
    (id, body, ctx) => service.changePin(id, body.currentPin, body.newPin, ctx),
  );
  api.post(
    "/tpin/change/otp",
    { schema: { operationId: "issueTpinChangeOtp", response: { 200: challenge, ...errors } } },
    async (r) => service.issueTpinChange(r.cookies[sessionCookie], context(r)),
  );
  rotated(
    "/tpin/change",
    "changeTpin",
    z.strictObject({ ...otpAnswer, newTpin: code }),
    (id, body, ctx) => service.changeTpin(id, body.id, body.code, body.newTpin, ctx),
  );

  registerPasswordRecoveryRoutes(app, service);

  api.post(
    "/recovery/pin",
    {
      preValidation: async (r) => {
        if (r.body !== undefined && !z.strictObject({}).safeParse(r.body).success)
          throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid request", {
            reason: "AUTH_PIN_RECOVERY_BODY_INVALID",
          });
      },
      schema: {
        operationId: "recoverPin",
        response: { 200: challenge, ...errors },
      },
    },
    async (r) => service.recoverPin(r.cookies[sessionCookie], context(r)),
  );
  api.post(
    "/recovery/pin/verify",
    {
      schema: {
        operationId: "verifyRecoveryPin",
        body: z.strictObject(otpAnswer),
        response: { 200: token, ...errors },
      },
    },
    async (r) =>
      service.verifyRecoveryPin(r.cookies[sessionCookie], r.body.id, r.body.code, context(r)),
  );
  api.post(
    "/recovery/pin/reset",
    {
      schema: {
        operationId: "resetPin",
        body: z.strictObject({
          resetToken,
          proof: z.discriminatedUnion("type", [tpinProof, panProof, dobProof]),
          newPin: code,
        }),
        response: { 200: ok, ...errors },
      },
    },
    async (r, reply) => {
      const result = await service.resetPin(
        r.cookies[sessionCookie],
        r.body.resetToken,
        r.body.proof,
        r.body.newPin,
        context(r),
      );
      reply.clearCookie(sessionCookie, sessionCookieOptions);
      return result;
    },
  );
}

export function registerPasswordRecoveryRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createFactorService>,
  appSurface = false,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const path = appSurface ? "/recover/password" : "/recovery/password";
  const mobile = z.string().regex(/^[6-9]\d{9}$/);
  api.post(
    path,
    {
      schema: {
        operationId: appSurface ? "appRecoverPassword" : "recoverPassword",
        body: z.strictObject({
          mobile,
          captcha: z.strictObject({ id: z.uuid(), answer: z.string().min(1).max(64) }),
        }),
        response: { 200: challenge, ...errors },
      },
    },
    async (r) => service.recoverPassword(r.body.mobile, r.body.captcha, context(r)),
  );
  api.post(
    `${path}/verify`,
    {
      schema: {
        operationId: appSurface ? "appVerifyRecoveryPassword" : "verifyRecoveryPassword",
        body: z.strictObject({ mobile, ...otpAnswer }),
        response: { 200: token, ...errors },
      },
    },
    async (r) => service.verifyRecoveryPassword(r.body.mobile, r.body.id, r.body.code, context(r)),
  );
  api.post(
    `${path}/reset`,
    {
      schema: {
        operationId: appSurface ? "appResetPassword" : "resetPassword",
        body: z.strictObject({
          resetToken,
          secret: z.strictObject({ type: z.enum(["pin", "tpin"]), value: code }),
          proof: z.discriminatedUnion("type", [panProof, dobProof]),
          newPassword,
        }),
        response: { 200: ok, ...errors, 422: passwordProblemResponse },
      },
    },
    async (r) =>
      service.resetPassword(
        r.body.resetToken,
        r.body.secret,
        r.body.proof,
        r.body.newPassword,
        context(r),
      ),
  );
}
