import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { registerRechargeRoutes } from "../src/modules/recharge/routes.js";
import { mapError } from "../src/platform/errors.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

const number = "9876543210";
const operator = { operatorCode: "EXAMPLE", circleCode: "KA" };
const lookup = vi.fn(async () => operator);
const count = vi.fn(async () => 1);
let app: FastifyInstance;

beforeEach(async () => {
  lookup.mockClear();
  count.mockClear();
  app = Fastify();
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).send(problem);
  });
  const deps = {
    catalogue: { lookup },
    database: {
      db: {
        select: () => ({
          from: () => ({ where: () => ({ limit: async () => [{ enabled: true }] }) }),
        }),
      },
    },
    factors: { current: async () => ({ session: { agentId: "fixture-agent" } }) },
    redis: { eval: count, ttl: async () => 42 },
  } as unknown as Parameters<typeof registerRechargeRoutes>[1];
  await app.register(async (api) => registerRechargeRoutes(api, deps), {
    prefix: "/v1/recharge",
  });
});

afterEach(() => app.close());

it("looks up the number from a POST body in the existing lookup bucket", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/v1/recharge/lookup",
    payload: { number },
  });
  expect(response.statusCode).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.json()).toEqual(operator);
  expect(lookup).toHaveBeenCalledWith({ number }, expect.any(Object));
  expect(count).toHaveBeenCalledWith(expect.any(String), 1, "rl:recharge:lookup:fixture-agent", 60);
});

it("rejects a lookup that supplies the number only in the query string", async () => {
  const response = await app.inject({
    method: "POST",
    url: `/v1/recharge/lookup?number=${number}`,
    payload: {},
  });
  expect(response.statusCode).toBe(422);
  expect(lookup).not.toHaveBeenCalled();
});

it("keeps the lookup limit at 30 requests per minute", async () => {
  count.mockResolvedValueOnce(31);
  const response = await app.inject({
    method: "POST",
    url: "/v1/recharge/lookup",
    payload: { number },
  });
  expect(response.statusCode).toBe(429);
  expect(response.headers["retry-after"]).toBe("42");
  expect(lookup).not.toHaveBeenCalled();
});
