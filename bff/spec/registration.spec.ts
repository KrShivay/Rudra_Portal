import { randomUUID } from "node:crypto";
import fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import type postgres from "postgres";
import { describe, expect, it, vi } from "vitest";
import { registrationStepSchema, redirectSchema } from "../src/core/contract/registration.js";
import { submitRegistrationStep } from "../src/core/simulator/registration.js";
import { registerRegistrationRoutes } from "../src/modules/registration/routes.js";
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
      { prefix: "/v1/registration" },
    );
    try {
      const response = await app.inject({
        method: "POST",
        url: "/v1/registration/example_bank",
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
        { option: "business_details", state: { stage: "pending_review", revision: 1 } },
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
});
