import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { expect, it, vi } from "vitest";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { registerFactorRoutes } from "../src/modules/auth/factor-routes.js";
import type { createFactorService } from "../src/modules/auth/factors.js";

it.each([
  [{ hasPin: true, pinLocked: false }, ["otp", "pin"]],
  [{ hasPin: false, pinLocked: false }, ["otp"]],
  [{ hasPin: true, pinLocked: true }, ["otp"]],
] as const)("offers methods for %j as %j", async (identity, expected) => {
  const current = vi.fn().mockResolvedValue({ session: { state: "pending_2fa" }, identity });
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(cookie);
  await registerFactorRoutes(app, { current } as unknown as ReturnType<typeof createFactorService>);
  const response = await app.inject({
    url: "/2fa",
    headers: { cookie: "portal_session=fictional" },
  });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ methods: expected });
  await app.close();
});

it.each([
  ["active", 409, "ALREADY_ACTIVE"],
  ["expired", 401, "SESSION_EXPIRED"],
] as const)("rejects %s sessions", async (state, status, code) => {
  const current =
    state === "active"
      ? vi
          .fn()
          .mockResolvedValue({ session: { state }, identity: { hasPin: true, pinLocked: false } })
      : vi.fn().mockRejectedValue(
          new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
            reason: "TEST_SESSION_EXPIRED",
          }),
        );
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const result = mapError(error, request.id);
    void reply.code(result.status).send(result);
  });
  await app.register(cookie);
  await registerFactorRoutes(app, { current } as unknown as ReturnType<typeof createFactorService>);
  const response = await app.inject("/2fa");
  expect(response.statusCode).toBe(status);
  expect(response.json().code).toBe(code);
  await app.close();
});
