import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { expect, it, vi } from "vitest";
import { registerCreditRoutes } from "../src/modules/credit/routes.js";
import { CREDIT_SLIP_MAX_BYTES } from "../src/modules/credit/types.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

it("uses a route-scoped raw parser and returns the credit upload errors", async () => {
  const app = Fastify();
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).type("application/problem+json").send(problem);
  });
  app.post("/json", async (r) => r.body);
  const agentId = randomUUID();
  const slipId = randomUUID();
  const uploadSlip = vi.fn().mockResolvedValue({ slipId });
  const deps = {
    config: testConfig(),
    redis: { eval: vi.fn().mockResolvedValue(1) },
    factors: {
      current: vi
        .fn()
        .mockResolvedValue({ session: { agentId }, profile: { required: [] }, identity: {} }),
    },
    service: { uploadSlip, isPasswordLocked: vi.fn().mockResolvedValue(false) },
  } as unknown as Parameters<typeof registerCreditRoutes>[1];
  try {
    await app.register(async (credit) => registerCreditRoutes(credit, deps), { prefix: "/credit" });
    const post = (type: string, payload: Buffer) =>
      app.inject({
        method: "POST",
        url: "/credit/slips",
        headers: { "content-type": type },
        payload,
      });
    const pdf = Buffer.from("%PDF-1.7\n%%EOF\n");
    const json = Buffer.from("{}");
    expect((await post("application/pdf", pdf)).json()).toEqual({ slipId });
    expect(uploadSlip).toHaveBeenCalledWith(agentId, "application/pdf", pdf);
    const withAction = Buffer.from("%PDF-1.7\n<</J#61vaScript (active)>>\n%%EOF\n");
    expect((await post("application/pdf", withAction)).json()).toMatchObject({
      status: 422,
      code: "UNSUPPORTED_FILE",
    });
    expect((await post("application/pdf", json)).json()).toMatchObject({
      status: 422,
      code: "UNSUPPORTED_FILE",
    });
    expect((await post("application/json", json)).json()).toMatchObject({
      status: 415,
      code: "UNSUPPORTED_FILE",
    });
    expect(
      (await post("application/pdf", Buffer.alloc(CREDIT_SLIP_MAX_BYTES + 1))).json(),
    ).toMatchObject({ status: 413, code: "FILE_TOO_LARGE" });
    expect(
      (await app.inject({ method: "POST", url: "/json", payload: { ok: true } })).json(),
    ).toEqual({ ok: true });
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/json",
          headers: { "content-type": "application/pdf" },
          payload: pdf,
        })
      ).statusCode,
    ).toBe(415);
    expect(uploadSlip).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});

it("guards the deposit directory and validates and serializes branch lookups", async () => {
  const app = Fastify();
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).type("application/problem+json").send(problem);
  });
  const accountId = randomUUID();
  const branch = {
    name: "Central",
    city: "Pune",
    state: "Maharashtra",
    address: "Test Road",
    pinCode: "411001",
  };
  const depositBranches = vi
    .fn()
    .mockResolvedValue({ items: [{ ...branch, internalRef: "internal" }], nextOffset: null });
  const depositBanks = vi.fn().mockResolvedValue({ banks: [] });
  const deps = {
    config: testConfig(),
    factors: {
      current: vi.fn(async (sid?: string) => {
        if (!sid) throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired");
        return { session: { agentId: randomUUID() }, profile: { required: [] }, identity: {} };
      }),
    },
    service: { depositBanks, depositBranches, isPasswordLocked: vi.fn().mockResolvedValue(false) },
  } as unknown as Parameters<typeof registerCreditRoutes>[1];
  try {
    await app.register(async (credit) => registerCreditRoutes(credit, deps), {
      prefix: "/v1/credit",
    });
    const banks = "/v1/credit/deposit-banks";
    const path = `${banks}/${accountId}/branches`;
    const get = (url: string) => app.inject({ url, headers: { cookie: "__Host-sid=fictional" } });
    expect((await app.inject({ url: banks })).statusCode).toBe(401);
    expect((await app.inject({ url: path })).statusCode).toBe(401);
    expect(depositBanks).not.toHaveBeenCalled();
    expect((await get(banks)).json()).toEqual({ banks: [] });
    expect((await get(`${banks}/invalid/branches`)).statusCode).toBe(422);
    expect((await get(`${path}?offset=1000`)).statusCode).toBe(422);
    expect(depositBranches).not.toHaveBeenCalled();
    const response = await get(`${path}?search=%20Pune%20&offset=25`);
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({ items: [branch], nextOffset: null });
    expect(depositBranches).toHaveBeenCalledWith(accountId, { search: "Pune", offset: 25 });
  } finally {
    await app.close();
  }
});
