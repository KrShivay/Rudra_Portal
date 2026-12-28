import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { registerSupportRoutes } from "../src/modules/support/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { sessionCookie } from "../src/platform/session.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

const route = "/portal/support/v1/tickets";
const reference = "4cd458d0-f353-4d26-914c-33fdd4054a6d";
const body = { subject: "Settlement", description: "Bank credit has not arrived." };
const ticket = {
  ...body,
  reference,
  status: "open" as const,
  serviceCode: null,
  transactionRef: null,
  createdAt: "2026-11-21T10:00:00Z",
  updatedAt: "2026-11-21T10:00:00Z",
};
const headers = { cookie: `${sessionCookie}=fixture-agent` };
let app: FastifyInstance;

async function fixture() {
  const repository = {
    create: vi.fn(async () => ticket),
    list: vi.fn(async () => ({ items: [], hasMore: false })),
    get: vi.fn(async () => ({ ...ticket, remarks: [], transaction: null })),
    addRemark: vi.fn(async () => ({ ...ticket, remarks: [], transaction: null })),
  };
  const transactions = {
    get: vi.fn<import("../src/modules/transactions/types.js").TransactionService["get"]>(
      async () => null,
    ),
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
        transactions,
        access: async (request) => {
          const id = request.cookies[sessionCookie];
          if (!id)
            throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
              reason: "TEST_SESSION_EXPIRED",
            });
          return { agentId: id, pastServices: ["settlement", "recharge"] };
        },
      }),
    { prefix: "/portal/support/v1" },
  );
  return { repository, redis, transactions };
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
    serviceCode: null,
    transactionRef: null,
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

it("looks up only the selected service and stores a server-read snapshot", async () => {
  const { repository, transactions } = await fixture();
  const lookupUrl = `/portal/support/v1/transactions/settlement/${reference}`;
  const get = (url = lookupUrl) => app.inject({ url, headers });
  const post = (payload: object) => app.inject({ url: route, method: "POST", headers, payload });
  const stored = {
    id: reference,
    service: "settlement" as const,
    amount: 12345,
    state: "success" as const,
    reason: null,
    partnerRef: null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    completedAt: ticket.updatedAt,
    reversedAt: null,
  };
  const absent = await get();
  expect(absent.statusCode).toBe(422);
  expect(absent.json().fieldErrors.transactionRef).toBeTruthy();
  expect(transactions.get).toHaveBeenCalledWith("fixture-agent", reference);
  transactions.get.mockResolvedValue(stored);
  expect((await get(lookupUrl.replace("settlement", "recharge"))).statusCode).toBe(422);
  expect(
    (await get(lookupUrl.replace("settlement", "aeps"))).json().fieldErrors.serviceCode,
  ).toBeTruthy();
  expect(
    (await post({ ...body, transactionRef: reference })).json().fieldErrors.serviceCode,
  ).toBeTruthy();
  expect(
    (await post({ ...body, serviceCode: "settlement" })).json().fieldErrors.transactionRef,
  ).toBeTruthy();
  const snapshot = {
    serviceCode: "settlement",
    transactionRef: reference,
    amount: 12345,
    status: "success",
    createdAt: ticket.createdAt,
  };
  expect((await get()).json()).toEqual(snapshot);
  expect(
    (await post({ ...body, serviceCode: "settlement", transactionRef: reference })).statusCode,
  ).toBe(201);
  expect(repository.create).toHaveBeenCalledWith(
    "fixture-agent",
    body,
    expect.any(Object),
    snapshot,
  );
});

it("scopes detail and remark writes, trims text and uses a separate remark quota", async () => {
  const { repository, redis } = await fixture();
  const url = `${route}/${reference}`;
  expect((await app.inject({ url, headers })).statusCode).toBe(200);
  expect(repository.get).toHaveBeenCalledWith("fixture-agent", reference);
  const post = (text: string) =>
    app.inject({ url: `${url}/remarks`, method: "POST", headers, payload: { text } });
  expect((await post("  x  ")).statusCode).toBe(422);
  expect((await post("  Still waiting  ")).statusCode).toBe(201);
  expect(redis.eval).toHaveBeenCalledWith(
    expect.any(String),
    1,
    "rl:support:remark:fixture-agent",
    3600,
  );
  expect(repository.addRemark).toHaveBeenCalledWith(
    "fixture-agent",
    reference,
    "Still waiting",
    expect.any(Object),
  );
  redis.eval.mockResolvedValueOnce(6);
  expect((await post("Follow up")).statusCode).toBe(429);
  expect(repository.addRemark).toHaveBeenCalledTimes(1);
});
