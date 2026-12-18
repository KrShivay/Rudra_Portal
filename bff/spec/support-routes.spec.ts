import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { registerSupportRoutes } from "../src/modules/support/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { sessionCookie } from "../src/platform/session.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

const route = "/v1/support/tickets";
const reference = "4cd458d0-f353-4d26-914c-33fdd4054a6d";
const body = { subject: "Settlement", description: "Bank credit has not arrived." };
const ticket = {
  ...body,
  reference,
  status: "open" as const,
  reply: null,
  createdAt: "2026-11-21T10:00:00Z",
  updatedAt: "2026-11-21T10:00:00Z",
};
const headers = { cookie: `${sessionCookie}=fixture-agent` };
let app: FastifyInstance;

async function fixture() {
  const repository = {
    create: vi.fn(async () => ticket),
    list: vi.fn(async () => ({ items: [], hasMore: false })),
  };
  const redis = { eval: vi.fn(async () => 1), ttl: vi.fn(async () => 3400) };
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  await app.register(
    (api) =>
      registerSupportRoutes(api, {
        redis,
        repository,
        current: async (id) => {
          if (!id)
            throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
              reason: "TEST_SESSION_EXPIRED",
            });
          return { session: { agentId: id } };
        },
      }),
    { prefix: "/v1/support" },
  );
  return { repository, redis };
}

afterEach(() => app.close());

it("requires a session to list or create tickets", async () => {
  const { repository } = await fixture();
  expect((await app.inject({ url: route })).statusCode).toBe(401);
  expect((await app.inject({ url: route, method: "POST", payload: body })).statusCode).toBe(401);
  expect(repository.list).not.toHaveBeenCalled();
  expect(repository.create).not.toHaveBeenCalled();
});

it("scopes queries to the session agent and validates the page", async () => {
  const { repository } = await fixture();
  const result = await app.inject({ url: `${route}?page=2`, headers });
  expect(result.statusCode).toBe(200);
  expect(result.headers["cache-control"]).toBe("no-store");
  expect(repository.list).toHaveBeenCalledWith("fixture-agent", 2);
  expect((await app.inject({ url: `${route}?page=0`, headers })).statusCode).toBe(422);
});

it("trims and validates a complaint, keeps its description out of the response and captures audit context", async () => {
  const { repository, redis } = await fixture();
  const post = (payload: object) => app.inject({ url: route, method: "POST", headers, payload });
  expect((await post({ ...body, agentId: "another-agent" })).statusCode).toBe(422);
  expect((await post({ ...body, description: "    " })).statusCode).toBe(422);
  expect(redis.eval).not.toHaveBeenCalled();
  const result = await post({ ...body, subject: `  ${body.subject}  ` });
  expect(result.statusCode).toBe(201);
  expect(result.json()).toEqual({
    subject: body.subject,
    reference,
    status: "open",
    reply: null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  });
  expect(repository.create).toHaveBeenCalledWith("fixture-agent", body, {
    requestId: expect.any(String),
    ip: expect.any(String),
  });
});

it("returns Retry-After without writing a sixth complaint in an hour", async () => {
  const { repository, redis } = await fixture();
  redis.eval.mockResolvedValueOnce(6);
  const result = await app.inject({ url: route, method: "POST", headers, payload: body });
  expect(result.statusCode).toBe(429);
  expect(result.headers["retry-after"]).toBe("3400");
  expect(redis.eval).toHaveBeenCalledWith(
    expect.any(String),
    1,
    "rl:support:create:fixture-agent",
    3600,
  );
  expect(repository.create).not.toHaveBeenCalled();
});
