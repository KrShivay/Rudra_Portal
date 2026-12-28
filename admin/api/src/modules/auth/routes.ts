import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { newPasswordSchema } from "@rd/server-kit/password-policy";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import {
  emailSchema,
  okSchema,
  presentedPassword,
  staffProfile,
  authenticatedErrors,
} from "../../platform/schemas.js";
import { limitLoginEmail, loginIpLimit } from "../../platform/security.js";
import { sessionCookie, sessionCookieOptions } from "../../platform/session.js";
import type { createAuthService } from "./service.js";

export type AuthService = ReturnType<typeof createAuthService>;

export function registerAuthRoutes(app: FastifyInstance, service: AuthService, redis: Redis) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const passwordErrors = { ...authenticatedErrors, 422: problemSchema, 423: problemSchema };

  api.post(
    "/login",
    {
      config: { rateLimit: loginIpLimit },
      schema: {
        body: z.object({ email: emailSchema, password: presentedPassword }),
        response: {
          200: staffProfile,
          ...passwordErrors,
          401: problemSchema.describe(
            "INVALID_CREDENTIALS, or TEMPORARY_PASSWORD_EXPIRED after a correct temporary password.",
          ),
          429: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const retryAfter = await limitLoginEmail(redis, email);
      if (retryAfter) {
        reply.header("Retry-After", retryAfter);
        throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", undefined, {
          reason: "STAFF_LOGIN_ATTEMPT_RATE_EXCEEDED",
        });
      }
      const { id, user } = await service.login(request, email, password);
      reply.setCookie(sessionCookie, id, sessionCookieOptions);
      return user;
    },
  );

  api.get(
    "/me",
    {
      preHandler: service.requireStaff,
      schema: { response: { 200: staffProfile, ...authenticatedErrors } },
    },
    async (request) => request.staff!.user,
  );

  api.post(
    "/logout",
    {
      preHandler: service.requireStaff,
      schema: { response: { 200: okSchema, ...authenticatedErrors } },
    },
    async (request, reply) => {
      await service.logout(request);
      reply.clearCookie(sessionCookie, sessionCookieOptions);
      return { ok: true } as const;
    },
  );

  api.post(
    "/password/change",
    {
      preHandler: service.requireStaff,
      schema: {
        body: z.object({
          currentPassword: presentedPassword,
          newPassword: newPasswordSchema,
        }),
        response: {
          200: staffProfile,
          ...passwordErrors,
          422: problemSchema.describe(
            "Invalid request or a replacement password rejected as WEAK_PASSWORD.",
          ),
        },
      },
    },
    async (request, reply) => {
      const { id, user } = await service.changePassword(
        request,
        request.body.currentPassword,
        request.body.newPassword,
      );
      reply.setCookie(sessionCookie, id, sessionCookieOptions);
      return user;
    },
  );
}
