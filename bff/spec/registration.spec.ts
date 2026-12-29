import { randomUUID } from "node:crypto";
import fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import type postgres from "postgres";
import { describe, expect, it, vi } from "vitest";
import { CoreOutcomeUnknownError, CoreUnavailableError } from "../src/core/contract/client.js";
import { registrationStepSchema, redirectSchema } from "../src/core/contract/registration.js";
import { submitRegistrationStep } from "../src/core/simulator/registration.js";
import { registerAppAuthRoutes } from "../src/modules/app-auth/routes.js";
import { registerAuthRoutes } from "../src/modules/auth/routes.js";
import {
  createRegistrationBootstrap,
  registerRegistrationRoutes,
} from "../src/modules/registration/routes.js";
import { mapError } from "../src/platform/errors.js";
import { createLogger } from "../src/platform/logger.js";

const agentId = randomUUID();
const step = registrationStepSchema.parse({
  kind: "form",
  stepId: "step-0",
  fieldSchemaVersion: 1,
  hi: {},
  fields: [
    {
      key: "aadhaar",
      type: "aadhaar",
      label: { key: "registration.aadhaar", en: "Aadhaar number" },
      required: true,
      rules: [
        {
          type: "aadhaar",
          message: { key: "registration.field.aadhaar", en: "Enter a valid Aadhaar number." },
        },
      ],
    },
    {
      key: "retail",
      type: "toggle",
      label: { key: "registration.retail", en: "Retail" },
      required: true,
    },
  ],
});

describe("Registration", () => {
  it("aggregates form errors in a 400 problem and audits without collecting field values", async () => {
    const app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    const submit = vi.fn();
    const audit = vi.fn();
    await app.register(
      (api) =>
        registerRegistrationRoutes(
          api,
          {
            listRegistrations: vi.fn(),
            getRegistrationStep: vi.fn(async () => step),
            submitRegistrationStep: submit,
          },
          { currentFor: vi.fn(async () => ({ session: { agentId } })) as never },
          audit,
          false,
        ),
      { prefix: "/portal/registration/v1" },
    );
    try {
      const response = await app.inject({
        method: "POST",
        url: "/portal/registration/v1/example_bank",
        headers: { "idempotency-key": randomUUID() },
        payload: { stepId: step.stepId, payload: { aadhaar: "bad-fixture-value", retail: "yes" } },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        code: "REGISTRATION_FORM_INVALID",
        fieldErrors: {
          aadhaar: "registration.field.aadhaar",
          retail: "REGISTRATION_FIELD_VALUE_INVALID",
        },
      });
      expect(response.body).not.toContain("bad-fixture-value");
      expect(submit).not.toHaveBeenCalled();
      expect(audit).toHaveBeenCalledOnce();
      expect(audit.mock.calls[0]?.[0]).toEqual({
        actorId: agentId,
        action: "registration.step.submit",
        ip: expect.any(String),
        requestId: expect.any(String),
      });
    } finally {
      await app.close();
    }
  });

  it("allows only exact in-app registration redirect targets", () => {
    for (const target of [
      "/registration",
      "/registration/example_bank",
      "rd://registration",
      "rd://registration/example_bank",
    ]) {
      expect(redirectSchema.safeParse({ target, reason: "REGISTRATION_REQUIRED" }).success).toBe(
        true,
      );
    }
    for (const target of [
      "https://example.test",
      "//registration",
      "/registration/..",
      "/registration/%2f",
      "/registration/bank?next=other",
      "rd://registration/bank#fragment",
      "/registration/bank\n",
      "rd://user@registration/bank",
    ]) {
      const result = registrationStepSchema.parse({
        ...step,
        redirect: { target, reason: "REGISTRATION_REQUIRED" },
      });
      expect(result.redirect).toBeUndefined();
    }
  });

  it("redacts the complete submission payload at common logger nesting levels", () => {
    let output = "";
    const logger = createLogger(
      { LOG_LEVEL: "info", LOG_FILE_MAX_BYTES: 1024, LOG_FILE_KEEP: 1 },
      {
        write: (line) => {
          output += line;
        },
      },
    );
    const payload = {
      aadhaar: "fixture-aadhaar",
      pidData: "fixture-pid",
      arbitraryField: "fixture-secret",
    };
    logger.info({ payload, body: { payload }, request: { body: { payload } }, input: { payload } });
    expect(output).toContain("[REDACTED]");
    expect(output).not.toMatch(/fixture-(aadhaar|pid|secret)/);
  });

  it("returns a saved result before applying the stale step check", async () => {
    const key = randomUUID();
    const result = { kind: "done", stepId: "step-1", status: "pending_review" };
    const call = vi
      .fn<(parts: TemplateStringsArray) => Promise<unknown[]>>()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ result }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { option: "business_details", fields: [], state: { stage: "pending_review", revision: 1 } },
      ]);
    const sql = {
      begin: (fn: (tx: typeof call) => unknown) => fn(call),
    } as unknown as postgres.Sql;
    const input = { clientRef: key, stepId: "step-0", payload: {} };
    await expect(
      submitRegistrationStep(sql, agentId, "business_details", input, key),
    ).resolves.toEqual(result);
    await expect(
      submitRegistrationStep(
        sql,
        agentId,
        "business_details",
        { ...input, clientRef: randomUUID() },
        "bad-key",
      ),
    ).rejects.toMatchObject({ code: "REGISTRATION_INPUT_INVALID" });
    const differentKey = randomUUID();
    await expect(
      submitRegistrationStep(
        sql,
        agentId,
        "business_details",
        { ...input, clientRef: differentKey },
        differentKey,
      ),
    ).rejects.toMatchObject({ status: 409, code: "REGISTRATION_STEP_STALE" });
    expect(call).toHaveBeenCalledTimes(5);
  });

  it("replays a committed submit even when getRegistrationStep fails (#8)", async () => {
    const app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    const saved = { kind: "done", stepId: "step-1", status: "pending_review" } as const;
    const submit = vi.fn(async () => saved);
    await app.register(
      (api) =>
        registerRegistrationRoutes(
          api,
          {
            listRegistrations: vi.fn(),
            getRegistrationStep: vi
              .fn()
              .mockRejectedValueOnce(new CoreUnavailableError("connect_failed"))
              .mockRejectedValueOnce(new CoreOutcomeUnknownError("timeout")),
            submitRegistrationStep: submit,
          },
          { currentFor: vi.fn(async () => ({ session: { agentId } })) as never },
          vi.fn(),
          false,
        ),
      { prefix: "/portal/registration/v1" },
    );
    try {
      const key = randomUUID();
      for (const attempt of [1, 2]) {
        expect(attempt).toBeGreaterThan(0);
        const res = await app.inject({
          method: "POST",
          url: "/portal/registration/v1/example_bank",
          headers: { "idempotency-key": key },
          payload: { stepId: "step-0", payload: { aadhaar: "234567890124", retail: true } },
        });
        expect(res.statusCode).toBe(200);
        expect(res.json()).toEqual(saved);
      }
      expect(submit).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it("enforces a short deadline on bootstrap redirect lookup for /portal/auth/v1/me and /app/auth/v1/session (#9)", async () => {
    let mode: "slow" | "down" | "ok" = "slow";
    const listRegistrations = vi.fn(async (_agentId: string, ctx?: { signal?: AbortSignal }) => {
      if (mode === "down") throw new CoreUnavailableError("connect_failed");
      if (mode === "slow") {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 1000);
          ctx?.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            resolve(undefined);
          });
        });
        return { items: [] };
      }
      return {
        items: [],
        redirect: { target: "/registration/example_bank", reason: "REGISTRATION_REQUIRED" },
      };
    });
    const bootstrap = createRegistrationBootstrap({ listRegistrations }, 40);
    const app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.addHook("onRequest", (req, _reply, done) => {
      (req as { cookies: Record<string, string> }).cookies ??= {};
      done();
    });
    await app.register(
      (api) =>
        registerAuthRoutes(
          api,
          {
            me: vi.fn(async () => ({
              id: agentId,
              agentCode: "10000001",
              mobile: "9000000001",
              name: "Agent",
              role: "agent",
              entitlements: [],
              required: [],
              moneyBlockedUntil: null,
              termsAccepted: true,
            })),
          } as never,
          3600,
          bootstrap,
        ),
      { prefix: "/portal/auth/v1" },
    );
    await app.register(
      (api) =>
        registerAppAuthRoutes(
          api,
          {
            auditRejected: vi.fn(),
            session: vi.fn(async () => ({
              agentCode: "10000001",
              name: "Agent",
              maskedMobile: "******0001",
              deviceId: randomUUID(),
              required: [],
              biometricEnabled: false,
              entitlements: [],
              moneyBlockedUntil: null,
              termsAccepted: true,
            })),
          } as never,
          async (request) => {
            request.appSession = { agentId } as never;
          },
          {} as never,
          bootstrap,
        ),
      { prefix: "/app/auth/v1" },
    );
    try {
      const started = Date.now();
      const slowWeb = await app.inject({ url: "/portal/auth/v1/me" });
      const slowApp = await app.inject({ url: "/app/auth/v1/session" });
      expect(Date.now() - started).toBeLessThan(500);
      expect(slowWeb.statusCode).toBe(200);
      expect(slowWeb.json().redirect).toBeUndefined();
      expect(slowApp.statusCode).toBe(200);
      expect(slowApp.json().redirect).toBeUndefined();

      mode = "down";
      expect((await app.inject({ url: "/portal/auth/v1/me" })).json().redirect).toBeUndefined();
      expect((await app.inject({ url: "/app/auth/v1/session" })).json().redirect).toBeUndefined();

      mode = "ok";
      expect((await app.inject({ url: "/portal/auth/v1/me" })).json().redirect).toEqual({
        target: "/registration/example_bank",
        reason: "REGISTRATION_REQUIRED",
      });
      expect((await app.inject({ url: "/app/auth/v1/session" })).json().redirect).toEqual({
        target: "rd://registration/example_bank",
        reason: "REGISTRATION_REQUIRED",
      });
    } finally {
      await app.close();
    }
  });

  it("rejects options with unsupported field types such as locationStamp in BFF (#11)", async () => {
    const app = fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    const badStep = {
      kind: "form",
      stepId: "step-0",
      fieldSchemaVersion: 1,
      hi: {},
      fields: [
        {
          key: "loc",
          type: "locationStamp",
          label: { key: "registration.loc", en: "Location" },
          required: true,
        },
      ],
    };
    await app.register(
      (api) =>
        registerRegistrationRoutes(
          api,
          {
            listRegistrations: vi.fn(async () => ({
              items: [
                {
                  option: "bad_loc",
                  titleCode: "REG_BAD",
                  title: { en: "Bad", hi: "खराब" },
                  status: "not_started" as const,
                  retryAllowed: false,
                },
              ],
            })),
            getRegistrationStep: vi.fn(async () => badStep as never),
            submitRegistrationStep: vi.fn(),
          },
          { currentFor: vi.fn(async () => ({ session: { agentId } })) as never },
          vi.fn(),
          false,
        ),
      { prefix: "/portal/registration/v1" },
    );
    try {
      const res = await app.inject({ url: "/portal/registration/v1/bad_loc" });
      expect(res.statusCode).toBe(404);
      expect(res.json().code).toBe("REGISTRATION_NOT_FOUND");
      const list = await app.inject({ url: "/portal/registration/v1" });
      expect(list.statusCode).toBe(200);
      expect(list.json().items).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
