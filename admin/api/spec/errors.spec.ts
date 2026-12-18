import { paiseBound } from "@rd/server-kit/validation-fields";
import { expect, it } from "vitest";
import { z } from "zod";
import { ApplicationError, mapError, problemSchema } from "../src/platform/errors.js";

it("maps Zod issues to localized field messages and keeps the legacy field identifiers", () => {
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
  expect(mapError(error, "r").fieldErrors).toEqual({
    missing: "Fill in this field",
    name: "Enter at least 2 characters",
    description: "Enter up to 4 characters",
    "location.lat": "Enter -90 or more",
    "location.lng": "Enter 180 or less",
    fee: "Enter ₹100 or more",
    email: "Enter a valid email address",
    reference: "Check the format and try again",
    option: "Select a valid option",
    enabled: "Enter a value of the correct type",
  });
  expect(mapError(error, "r", "hi").fieldErrors).toEqual({
    missing: "यह फ़ील्ड भरें",
    name: "कम से कम 2 अक्षर डालें",
    description: "अधिकतम 4 अक्षर डालें",
    "location.lat": "-90 या उससे ज़्यादा डालें",
    "location.lng": "180 या उससे कम डालें",
    fee: "₹100 या उससे ज़्यादा डालें",
    email: "सही ईमेल पता डालें",
    reference: "फ़ॉर्मैट जाँचें और फिर कोशिश करें",
    option: "सही विकल्प चुनें",
    enabled: "सही प्रकार की जानकारी डालें",
  });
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
    fieldErrors: { email: "Use your work email", limit: "Enter a whole number" },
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
