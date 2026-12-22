import { paiseBound } from "@rd/server-kit/validation-fields";
import { expect, it } from "vitest";
import { z } from "zod";
import { ApplicationError, mapError, problemSchema } from "../src/platform/errors.js";

it("maps Zod issues to stable field codes and keeps the legacy field identifiers", () => {
  const { error } = z
    .object({
      querystring: z.object({
        missing: z.string(),
        name: z
          .string()
          .min(2)
          .regex(/^private-pattern$/),
        description: z.string().max(4),
        location: z.object({ lat: z.number().min(-90), lng: z.number().max(180) }),
        fee: z.number().min(10_000, { error: paiseBound }),
        email: z.email(),
        reference: z.string().regex(/^private-reference$/),
        option: z.enum(["private-option"]),
        enabled: z.boolean(),
      }),
    })
    .safeParse({
      querystring: {
        name: "x",
        description: "long text",
        location: { lat: -91, lng: 181 },
        fee: 1,
        email: "invalid",
        reference: "invalid",
        option: "wrong",
        enabled: 20,
      },
    });
  expect(problemSchema.parse(mapError(error, "r"))).toMatchObject({
    status: 422,
    code: "VALIDATION_ERROR",
    reason: "SCHEMA_VALIDATION",
    detail: "Check the entered fields and try again.",
    invalidFields: ["querystring"],
  });
  const expected = {
    "querystring.missing": "FIELD_REQUIRED",
    "querystring.name": "FIELD_TOO_SHORT",
    "querystring.description": "FIELD_TOO_LONG",
    "querystring.location.lat": "FIELD_OUT_OF_RANGE",
    "querystring.location.lng": "FIELD_OUT_OF_RANGE",
    "querystring.fee": "FIELD_OUT_OF_RANGE",
    "querystring.email": "FIELD_EMAIL_FORMAT",
    "querystring.reference": "FIELD_PATTERN",
    "querystring.option": "FIELD_OPTION",
    "querystring.enabled": "FIELD_WRONG_TYPE",
  };
  expect(mapError(error, "r").fieldErrors).toEqual(expected);
  const hindi = mapError(error, "r", "hi");
  expect(hindi.fieldErrors).toEqual(expected);
  expect(hindi.detail).toBe("भरी गई जानकारी जाँचें और दोबारा कोशिश करें।");
  expect(JSON.stringify(hindi)).not.toContain("private-");
});

it("keeps deliberate field messages when a validation error is attached as the cause", () => {
  const { error: cause } = z
    .object({ email: z.email(), limit: z.number().int() })
    .safeParse({ email: "invalid", limit: 2.5 });
  const error = new ApplicationError(422, "VALIDATION_ERROR", "Invalid", ["email"], {
    reason: "TEST_STAFF_EMAIL_VALIDATION_FAILED",
    fieldErrors: { email: "Use your work email" },
  });
  error.cause = cause;
  expect(mapError(error, "r")).toMatchObject({
    invalidFields: ["email"],
    fieldErrors: { email: "Use your work email", limit: "FIELD_WHOLE_NUMBER" },
  });
});

it("keeps the precise credentials reason on the error and a generic reason in the response", () => {
  const error = new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", undefined, {
    reason: "TEST_STAFF_PASSWORD_MISMATCH",
  });
  expect(error.reason).toBe("TEST_STAFF_PASSWORD_MISMATCH");
  expect(problemSchema.parse(mapError(error, "login-test"))).toMatchObject({
    status: 401,
    code: "INVALID_CREDENTIALS",
    reason: "INVALID_CREDENTIALS",
  });
});
