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
        if (!sid)
          throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
            reason: "TEST_SESSION_EXPIRED",
          });
        return { session: { agentId: randomUUID() }, profile: { required: [] }, identity: {} };
      }),
    },
    service: { depositBanks, depositBranches, isPasswordLocked: vi.fn().mockResolvedValue(false) },
  } as unknown as Parameters<typeof registerCreditRoutes>[1];
  try {
    await app.register(async (credit) => registerCreditRoutes(credit, deps), {
      prefix: "/portal/credit/v1",
    });
    const banks = "/portal/credit/v1/deposit-banks";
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

it("requires credit setup and verifies TPIN for creates and edits, including retries", async () => {
  const app = Fastify();
  await app.register(cookie);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).send(problem);
  });
  const agentId = randomUUID();
  const id = randomUUID();
  const slipId = randomUUID();
  const key = randomUUID();
  const tpin = "482619";
  const date = "2026-12-14";
  const view = {
    id,
    slipId,
    amount: 12000,
    account: { bankName: "Fixture Bank", accountLast4: "1234" },
    mode: "neft",
    utr: "FIXTURE1234",
    utrLast4: "1234",
    depositDate: date,
    branch: "Main",
    branchName: "Main",
    branchCode: "B123",
    remarks: "Deposit",
    hasSlip: true,
    state: "pending",
    reason: null,
    createdAt: `${date}T00:00:00Z`,
    updatedAt: `${date}T00:00:00Z`,
    decidedAt: null,
  };
  const required: string[] = ["tpin_setup"];
  const create = vi
    .fn()
    .mockResolvedValueOnce({ view, replayed: false })
    .mockResolvedValue({ view, replayed: true });
  const edit = vi.fn().mockResolvedValue(view);
  const cancel = vi
    .fn()
    .mockResolvedValue({ ...view, state: "failed", reason: { code: "CANCELLED" } });
  const verifyTpin = vi.fn(async (_session, supplied) => {
    if (supplied !== tpin)
      throw new ApplicationError(422, "TPIN_INVALID", "Invalid TPIN", {
        reason: "TEST_TPIN_INVALID",
      });
  });
  const deps = {
    config: testConfig(),
    redis: { eval: vi.fn().mockResolvedValue(1) },
    factors: {
      current: async () => ({ session: { agentId }, profile: { required }, identity: {} }),
      verifyTpin,
    },
    service: {
      create,
      edit,
      cancel,
      isPasswordLocked: async () => false,
      accounts: async () => ({
        accounts: [],
        limits: { minAmount: 100, maxAmount: 10000, depositDateWindowDays: 0 },
      }),
    },
  } as unknown as Parameters<typeof registerCreditRoutes>[1];
  await app.register((credit) => registerCreditRoutes(credit, deps), { prefix: "/credit" });
  const post = (payload: object) =>
    app.inject({
      method: "POST",
      url: "/credit/requests",
      headers: { "idempotency-key": key },
      payload,
    });
  const patch = (payload: object) =>
    app.inject({
      method: "PATCH",
      url: `/credit/requests/${id}`,
      headers: { "idempotency-key": key },
      payload,
    });
  const remove = (payload?: object) =>
    app.inject({ method: "POST", url: `/credit/requests/${id}/cancel`, payload });
  try {
    expect((await app.inject("/credit/accounts")).json()).toMatchObject({
      code: "SETUP_REQUIRED",
      required,
    });
    required.length = 0;
    expect((await app.inject("/credit/accounts")).json().limits.depositDateWindowDays).toBe(0);
    const input = {
      accountId: randomUUID(),
      mode: "neft",
      amount: 12000,
      depositDate: date,
      utr: "fixture1234",
      branchName: "Main",
      branchCode: "B123",
      remarks: "Deposit",
      slipId,
    };
    expect(
      (
        await post({ accountId: input.accountId, mode: "neft", amount: 12000, depositDate: date })
      ).json(),
    ).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: {
        utr: expect.any(String),
        branchName: expect.any(String),
        branchCode: expect.any(String),
        remarks: expect.any(String),
        slipId: expect.any(String),
        tpin: "FIELD_ENTER_TPIN",
      },
    });
    const invalidAmount = await post({ ...input, amount: -1, tpin: "9876543" });
    expect(invalidAmount.statusCode).toBe(422);
    expect(invalidAmount.json().fieldErrors).toMatchObject({
      amount: "FIELD_OUT_OF_RANGE",
      tpin: "FIELD_ENTER_TPIN",
    });
    expect(invalidAmount.body).not.toContain("9876543");
    expect((await post({ ...input, tpin: "111111" })).json().code).toBe("TPIN_INVALID");
    expect(create).not.toHaveBeenCalled();
    expect((await post({ ...input, tpin })).statusCode).toBe(201);
    expect((await post({ ...input, tpin })).statusCode).toBe(200);
    expect(create).toHaveBeenCalledWith(
      { ...input, utr: "FIXTURE1234" },
      expect.objectContaining({ agentId, idempotencyKey: key }),
    );
    expect((await patch({ remarks: "Updated" })).json().fieldErrors.tpin).toBeTruthy();
    expect((await patch({ remarks: "Updated", tpin: "111111" })).json().code).toBe("TPIN_INVALID");
    expect((await patch({ remarks: "Updated", amount: 100, tpin })).statusCode).toBe(422);
    expect((await patch({ tpin })).json().code).toBe("CREDIT_EDIT_EMPTY");
    expect(edit).not.toHaveBeenCalled();
    expect((await patch({ remarks: "Updated", tpin })).statusCode).toBe(200);
    expect(edit).toHaveBeenCalledWith(
      id,
      { remarks: "Updated" },
      expect.objectContaining({ agentId, idempotencyKey: key }),
    );
    edit.mockRejectedValueOnce(
      new ApplicationError(409, "CREDIT_EDIT_NOT_PENDING", "Not pending", {
        reason: "TEST_CREDIT_EDIT_NOT_PENDING",
      }),
    );
    expect((await patch({ remarks: "Updated", tpin })).json().code).toBe("CREDIT_EDIT_NOT_PENDING");
    expect(verifyTpin.mock.calls.map((call) => call[1])).toEqual([
      "111111",
      tpin,
      tpin,
      "111111",
      tpin,
      tpin,
    ]);
    expect((await remove()).json().fieldErrors.remarks).toBeTruthy();
    expect((await remove({ remarks: "  " })).json().fieldErrors.remarks).toBeTruthy();
    expect((await remove({ remarks: "Cancel request" })).json().reason.code).toBe("CANCELLED");
    expect(cancel).toHaveBeenCalledWith(agentId, id, "Cancel request", expect.any(Object));
  } finally {
    await app.close();
  }
});
