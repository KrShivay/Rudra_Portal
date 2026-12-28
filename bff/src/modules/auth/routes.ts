import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { sessionCookie, sessionCookieOptions } from "../../platform/session.js";
import type { createAuthService } from "./service.js";
import { summarizeDevice } from "./login-activity.js";

import { redirectSchema } from "../../core/contract/registration.js";
import type { createRegistrationBootstrap } from "../registration/routes.js";

export async function registerAuthRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createAuthService>,
  absoluteSeconds: number,
  registrationBootstrap?: ReturnType<typeof createRegistrationBootstrap>,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const errors = {
    401: problemSchema,
    403: problemSchema,
    422: problemSchema,
    429: problemSchema,
    503: problemSchema,
  };
  const context = (request: { id: string; ip: string }) => ({
    requestId: request.id,
    ip: request.ip,
  });
  api.get(
    "/captcha",
    {
      schema: {
        operationId: "issueCaptcha",
        response: {
          200: z.object({
            id: z.uuid(),
            image: z.string(),
            length: z.number().int(),
            expiresIn: z.number().int(),
          }),
          ...errors,
        },
      },
    },
    async (request) => service.issue(context(request)),
  );
  api.post(
    "/login",
    {
      schema: {
        operationId: "login",
        body: z.strictObject({
          mobile: z.string().regex(/^[6-9]\d{9}$/),
          password: z.string().min(1).max(1024),
          captcha: z.strictObject({ id: z.uuid(), answer: z.string().min(1).max(64) }),
          deviceId: z.uuid().optional(),
        }),
        response: {
          200: z.object({ state: z.literal("active") }),
          ...errors,
          401: problemSchema.describe(
            "INVALID_CREDENTIALS, or TEMPORARY_PASSWORD_EXPIRED after a correct temporary password.",
          ),
        },
      },
    },
    async (request, reply) => {
      const result = await service.login(
        request.body,
        context(request),
        request.cookies[sessionCookie],
        summarizeDevice(request.headers["user-agent"]),
      );
      reply.setCookie(sessionCookie, result.id, {
        ...sessionCookieOptions,
        maxAge: absoluteSeconds,
      });
      if (result.session.state === "pending_2fa")
        throw new ApplicationError(
          403,
          "TWO_FACTOR_REQUIRED",
          "Two factor authentication required",
          { reason: "AUTH_LOGIN_FINISH_SECOND_FACTOR_PENDING" },
        );
      return { state: "active" as const };
    },
  );
  api.get(
    "/me",
    {
      schema: {
        operationId: "getMe",
        response: {
          200: z.object({
            id: z.uuid(),
            agentCode: z.string().regex(/^\d{8,}$/),
            mobile: z.string(),
            name: z.string(),
            role: z.string(),
            entitlements: z.array(z.object({ serviceCode: z.string(), enabled: z.boolean() })),
            required: z.array(z.enum(["password_change", "pin_setup", "tpin_setup"])),
            moneyBlockedUntil: z.iso.datetime().nullable(),
            termsAccepted: z.boolean(),
            redirect: redirectSchema.optional(),
          }),
          ...errors,
        },
      },
    },
    async (request) => {
      const profile = await service.me(request.cookies[sessionCookie], context(request));
      return { ...profile, redirect: await registrationBootstrap?.(request, profile.id, false) };
    },
  );
  api.post(
    "/logout",
    {
      schema: {
        operationId: "logout",
        body: z.strictObject({ deviceId: z.uuid().optional() }).nullish(),
        response: { 200: z.object({ status: z.literal("ok") }), ...errors },
      },
    },
    async (request, reply) => {
      const result = await service.logout(
        request.cookies[sessionCookie],
        context(request),
        request.body?.deviceId,
        summarizeDevice(request.headers["user-agent"]),
      );
      reply.clearCookie(sessionCookie, sessionCookieOptions);
      return result;
    },
  );
}
