import { MaxRetriesPerRequestError } from "ioredis/built/errors/index.js";
import { paiseBound } from "@rd/server-kit/validation-fields";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app.js";
import { CoreProblemError } from "../src/core/contract/client.js";
import { OtpRetryError } from "../src/modules/auth/otp.js";
import { validateSectionWithConfig } from "../src/modules/onboarding/config-validation.js";
import { defaultOnboardingConfig } from "../src/modules/onboarding/default-config.js";
import { callCore } from "../src/modules/onboarding/core.js";
import { ApplicationError, mapError, problemSchema } from "../src/platform/errors.js";
import { createRedis } from "../src/platform/redis.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";
import { userMessage } from "../src/platform/messages/index.js";

const logs = vi.hoisted(() => [] as string[]);
vi.mock("../src/platform/logger.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/platform/logger.js")>();
  return {
    ...original,
    createLogger: (config: Parameters<typeof original.createLogger>[0]) =>
      original.createLogger({ ...config, LOG_LEVEL: "info" }, { write: (line) => logs.push(line) }),
  };
});

it("maps zod errors to a stable 422 problem", () => {
  const result = z.string().safeParse(42);
  const problem = mapError(result.error, "req-1");
  expect(problemSchema.parse(problem)).toMatchObject({
    type: "about:blank",
    status: 422,
    code: "VALIDATION_ERROR",
    reason: "SCHEMA_VALIDATION",
    requestId: "req-1",
    fieldErrors: { $: "FIELD_TEXT" },
  });
});

it("returns stable schema codes without echoing submitted values or schema internals", () => {
  const result = z
    .object({
      body: z.object({
        alternatives: z.union([z.literal("private-union-a"), z.literal("private-union-b")]),
        items: z.array(z.object({ qty: z.int().positive() })),
        payer: z.object({ mobile: z.string().regex(/^private-pattern$/) }),
        missing: z.string(),
        short: z
          .string()
          .min(10)
          .regex(/^ignored-second-issue$/),
        long: z.string().max(4),
        exact: z.string().length(6),
        email: z.email(),
        date: z.iso.date(),
        count: z.number().min(5),
        amount: z.number().max(2_500_000, { error: paiseBound }),
        option: z.enum(["private-option"]),
        type: z.number(),
      }),
    })
    .safeParse({
      body: {
        alternatives: "private-union-value",
        items: [{ qty: 0 }],
        payer: { mobile: "private-value" },
        short: "a",
        long: "too long",
        exact: "a",
        email: "not-an-email",
        date: "not-a-date",
        count: 1,
        amount: 2_500_001,
        option: "wrong",
        type: "wrong",
      },
    });
  const expected = {
    "body.alternatives": "FIELD_INVALID",
    "body.items[0].qty": "FIELD_OUT_OF_RANGE",
    "body.payer.mobile": "FIELD_PATTERN",
    "body.missing": "FIELD_REQUIRED",
    "body.short": "FIELD_TOO_SHORT",
    "body.long": "FIELD_TOO_LONG",
    "body.exact": "FIELD_LENGTH",
    "body.email": "FIELD_EMAIL_FORMAT",
    "body.date": "FIELD_DATE_FORMAT",
    "body.count": "FIELD_OUT_OF_RANGE",
    "body.amount": "FIELD_OUT_OF_RANGE",
    "body.option": "FIELD_OPTION",
    "body.type": "FIELD_NUMBER",
  };
  for (const language of ["en", "hi"] as const) {
    const problem = mapError(result.error, "r", language);
    expect(problem.fieldErrors).toEqual(expected);
    expect(JSON.stringify(problem)).not.toContain("private-");
  }
  expect(userMessage(expected["body.payer.mobile"], "hi")).toBe(
    "बताए गए फ़ॉर्मैट में जानकारी डालें",
  );
});

it("keeps deliberate field messages when a validation error is attached as the cause", () => {
  const { error: cause } = z
    .object({ email: z.email(), limit: z.number().lt(10) })
    .safeParse({ email: "invalid", limit: 10 });
  const error = new ApplicationError(422, "VALIDATION_ERROR", "Invalid", {
    reason: "TEST_VALIDATION_ERROR",
    fieldErrors: { email: "FIELD_LATIN_SCRIPT", another: "FIELD_REQUIRED" },
  });
  error.cause = cause;
  expect(mapError(error, "r", "hi").fieldErrors).toEqual({
    email: "अंग्रेज़ी अक्षरों में लिखें",
    limit: "FIELD_OUT_OF_RANGE",
    another: "यह फ़ील्ड भरें",
  });
});

it("returns stable field codes and localized problem details for an invalid login body", async () => {
  const config = testConfig();
  const { redis } = memoryRedis(config);
  const app = await buildApp(config, { database: { ping: async () => {} }, redis });
  app.get(
    "/test-schema/:id",
    {
      schema: {
        params: z.object({ id: z.uuid() }),
        querystring: z.object({ limit: z.coerce.number().max(10) }),
      },
    },
    async () => ({}),
  );
  try {
    const response = await app.inject({
      method: "POST",
      url: "/portal/auth/v1/login",
      headers: {
        origin: config.PORTAL_ORIGIN,
        "x-requested-with": "portal",
        "accept-language": "hi-IN",
      },
      payload: { mobile: 123, captcha: { id: "bad", answer: {} } },
    });
    expect(response.statusCode).toBe(422);
    expect(response.headers["content-language"]).toBe("hi");
    expect(response.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: {
        mobile: "FIELD_TEXT",
        password: "FIELD_REQUIRED",
        "captcha.id": "FIELD_FORMAT",
        "captcha.answer": "FIELD_TEXT",
      },
    });
    const badParam = await app.inject("/test-schema/fictional-id?limit=5");
    expect(badParam.statusCode).toBe(422);
    expect(badParam.json().fieldErrors).toEqual({ id: "FIELD_FORMAT" });
    const badQuery = await app.inject("/test-schema/1c8ef131-b6c7-4c40-aa21-5b2035bd0ee2?limit=15");
    expect(badQuery.statusCode).toBe(422);
    expect(badQuery.json().fieldErrors).toEqual({ limit: "FIELD_OUT_OF_RANGE" });
  } finally {
    await app.close();
    redis.disconnect();
  }
});
it("hides unknown error details", () => {
  const problem = mapError(new Error("secret database details"), "req-2");
  expect(problem).toMatchObject({ status: 500, code: "INTERNAL_ERROR" });
  expect(JSON.stringify(problem)).not.toContain("secret");
});
it("returns the 503 problem and retry header for ioredis unavailability", async () => {
  const config = testConfig();
  const redis = createRedis(config);
  const app = await buildApp(config, { database: { ping: async () => {} }, redis });
  const fail = vi.fn();
  app.get("/test-redis-unavailable", { config: { rateLimit: false } }, async () => fail());
  try {
    for (const error of [
      new Error("Command timed out"),
      new MaxRetriesPerRequestError(1),
      new Error("Connection is closed."),
      new Error("Stream isn't writeable and enableOfflineQueue options is false"),
    ]) {
      fail.mockRejectedValueOnce(error);
      const response = await app.inject("/test-redis-unavailable");
      expect(response.statusCode).toBe(503);
      expect(response.headers["retry-after"]).toBe("1");
      expect(response.headers["content-type"]).toContain("application/problem+json");
      expect(response.json()).toMatchObject({
        status: 503,
        code: "SERVICE_UNAVAILABLE",
      });
    }
  } finally {
    await app.close();
    redis.disconnect();
  }
});
it("keeps deliberate application errors and stable overload codes", () => {
  expect(
    mapError(
      new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
        reason: "TEST_NOT_READY",
      }),
      "req-3",
    ),
  ).toMatchObject({ status: 503, code: "NOT_READY" });
  expect(mapError({ statusCode: 429, message: "private" }, "req-3")).toMatchObject({
    status: 429,
    code: "RATE_LIMITED",
  });
  expect(mapError({ statusCode: "415" }, "req-3")).toMatchObject({
    status: 415,
    code: "UNSUPPORTED_MEDIA_TYPE",
  });
});
it("emits attemptsLeft and required only when set", () => {
  expect(
    mapError(
      new ApplicationError(422, "TPIN_INVALID", "Invalid TPIN", {
        reason: "TEST_TPIN_INVALID",
        attemptsLeft: 0,
      }),
      "r",
    ),
  ).toMatchObject({ attemptsLeft: 0 });
  const setup = mapError(
    new ApplicationError(403, "SETUP_REQUIRED", "Setup", {
      reason: "TEST_SETUP_REQUIRED",
      required: ["pin_setup"],
    }),
    "r",
  );
  expect(setup).toMatchObject({ required: ["pin_setup"] });
  expect("attemptsLeft" in setup).toBe(false);
  expect(
    "required" in mapError(new ApplicationError(403, "X", "x", { reason: "TEST_X" }), "r"),
  ).toBe(false);
});

it("logs reasons and request IDs at the response severity without error text", async () => {
  logs.length = 0;
  const config = testConfig();
  const redis = createRedis(config);
  const app = await buildApp(config, { database: { ping: async () => {} }, redis });
  try {
    app.get("/test-errors/:id", { config: { rateLimit: false } }, async () => {
      throw Object.assign(new Error("fake failure"), { code: "FAKE_CODE" });
    });
    app.get("/test-expected", { config: { rateLimit: false } }, async () => {
      throw new ApplicationError(503, "NOT_READY", "Expected failure", {
        reason: "TEST_DEPENDENCY_MISSING",
      });
    });
    app.get("/test-login", { config: { rateLimit: false } }, async () => {
      throw new ApplicationError(401, "INVALID_CREDENTIALS", "private-login", {
        reason: "TEST_CREDENTIAL_MISMATCH",
      });
    });
    app.get("/test-device", { config: { rateLimit: false } }, async () => {
      throw new ApplicationError(401, "SESSION_EXPIRED", "Expired", {
        reason: "DEVICE_REVOKED",
        session: { agentId: "agent-id", deviceId: "device-id", revokedReason: "admin" },
      });
    });
    const response = await app.inject({
      url: "/test-errors/private-id?token=private-query",
      headers: { cookie: "session=private-cookie" },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({
      code: "INTERNAL_ERROR",
    });
    expect(response.body).not.toContain("fake failure");
    const expected = await app.inject("/test-expected");
    expect(expected.statusCode).toBe(503);
    const login = await app.inject({
      url: "/test-login",
      headers: { "x-request-id": "login-test" },
    });
    expect(login.json()).toMatchObject({
      code: "INVALID_CREDENTIALS",
      reason: "INVALID_CREDENTIALS",
    });
    const device = await app.inject({
      url: "/test-device",
      headers: { "x-request-id": "device-test" },
    });
    expect(device.json()).toMatchObject({ reason: "DEVICE_REVOKED" });
    expect(device.json()).not.toHaveProperty("revokedReason");
    const failures = logs
      .map((line) => JSON.parse(line))
      .filter((line) => line.msg === "Request failed");
    expect(failures).toHaveLength(4);
    expect(failures[0]).toMatchObject({
      level: 50,
      code: "INTERNAL_ERROR",
      reason: "UNHANDLED_EXCEPTION",
      requestId: response.headers["x-request-id"],
      route: "/test-errors/:id",
      errorName: "Error",
      errorCode: "FAKE_CODE",
    });
    expect(failures[1]).toMatchObject({
      level: 50,
      code: "NOT_READY",
      reason: "TEST_DEPENDENCY_MISSING",
    });
    expect(failures[2]).toMatchObject({
      level: 40,
      code: "INVALID_CREDENTIALS",
      reason: "TEST_CREDENTIAL_MISMATCH",
      requestId: "login-test",
    });
    expect(failures[3]).toMatchObject({
      level: 40,
      reason: "DEVICE_REVOKED",
      requestId: "device-test",
      agentId: "agent-id",
      deviceId: "device-id",
      revokedReason: "admin",
    });
    expect(JSON.stringify(failures)).not.toMatch(
      /fake failure|Expected failure|private-id|private-query|private-cookie|private-login/,
    );
  } finally {
    await app.close();
    redis.disconnect();
  }
});

it("negotiates problem details and preserves headers and codes for Core errors", async () => {
  const config = testConfig();
  const redis = createRedis(config);
  const app = await buildApp(config, { database: { ping: async () => {} }, redis });
  app.get("/test-core-problem", { config: { rateLimit: false } }, async (_request, reply) => {
    reply.header("Vary", "Origin");
    return callCore(reply, async () => {
      throw new CoreProblemError(422, "KYC_OTP_EXPIRED");
    });
  });
  try {
    for (const [header, language] of [
      [undefined, "en"],
      ["hi", "hi"],
      ["hi-IN", "hi"],
      ["fr, en-GB;q=0.1, hi;q=1", "en"],
      ["fr, HI-in;q=0.1, en;q=1", "hi"],
      ["fr, es", "en"],
    ] as const) {
      const response = await app.inject({
        url: "/test-core-problem",
        headers: header ? { "Accept-Language": header } : {},
      });
      expect(response.statusCode).toBe(422);
      expect(response.headers["content-language"]).toBe(language);
      expect(response.headers.vary).toBe("Origin, Accept-Language");
      expect(response.json()).toMatchObject({
        title: "Unprocessable Content",
        code: "KYC_OTP_EXPIRED",
        detail:
          language === "hi"
            ? "Aadhaar OTP की समय सीमा खत्म हो गई है। नया OTP मँगाएँ।"
            : "The Aadhaar OTP has expired. Request a new one.",
      });
    }
  } finally {
    await app.close();
    redis.disconnect();
  }
});

it("formats Hindi field errors and cooldowns using catalogue parameters", async () => {
  const config = testConfig();
  const redis = createRedis(config);
  const app = await buildApp(config, { database: { ping: async () => {} }, redis });
  app.get("/test-fields", { config: { rateLimit: false } }, async () =>
    validateSectionWithConfig(
      "personal",
      { name: "Sample Agent", dob: "2020-01-01", email: "agent@example.test" },
      defaultOnboardingConfig,
      new Date("2026-12-04T00:00:00Z"),
    ),
  );
  app.get("/test-cooldown", { config: { rateLimit: false } }, async () => {
    throw new OtpRetryError("OTP_RESEND_COOLDOWN", 17, "TEST_ERROR");
  });
  try {
    const headers = { "Accept-Language": "hi" };
    const fields = await app.inject({ url: "/test-fields", headers });
    expect(fields.statusCode).toBe(422);
    expect(fields.headers["content-language"]).toBe("hi");
    expect(fields.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: {
        "data.dob": "आपकी उम्र कम से कम 18 साल होनी चाहिए",
        "data.education": "यह फ़ील्ड भरें",
      },
    });
    const cooldown = await app.inject({ url: "/test-cooldown", headers });
    expect(cooldown.statusCode).toBe(429);
    expect(cooldown.headers["retry-after"]).toBe("17");
    expect(cooldown.json()).toMatchObject({
      code: "OTP_RESEND_COOLDOWN",
      detail: "आप 17 सेकंड बाद नया OTP मँगा सकते हैं।",
    });
  } finally {
    await app.close();
    redis.disconnect();
  }
});

it("logs the simulator's original 500 stack frames without the exception messages", async () => {
  const { buildSimulator } = await import("../src/core/simulator/app.js");
  const { simulatorConfigSchema } = await import("../src/core/simulator/config.js");
  const simulator = await buildSimulator(
    simulatorConfigSchema.parse({
      DEPLOY_ENV: "test",
      SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    }),
  );
  try {
    const cause = new TypeError("private simulator cause");
    simulator.get("/test-simulator-error", async () => {
      throw new Error("private simulator data", { cause });
    });
    const response = await simulator.inject({
      url: "/test-simulator-error",
      headers: { "x-request-id": "sim-test-id" },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({
      code: "INTERNAL_ERROR",
      reason: "UNHANDLED_EXCEPTION",
    });
    const failure = logs
      .map((line) => JSON.parse(line))
      .find((line) => line.requestId === "sim-test-id");
    expect(failure).toMatchObject({
      level: 50,
      code: "INTERNAL_ERROR",
      reason: "UNHANDLED_EXCEPTION",
      requestId: "sim-test-id",
      stack: expect.arrayContaining([expect.stringContaining("errors.spec.ts")]),
      causeStack: expect.arrayContaining([expect.stringContaining("errors.spec.ts")]),
    });
    expect(JSON.stringify(failure)).not.toContain("private simulator");
  } finally {
    await simulator.close();
  }
});

it("returns the same recovery cooldown end time in EN and HI", () => {
  const moneyBlockedUntil = "2026-12-22T04:30:00.000Z";
  const error = new ApplicationError(403, "PASSWORD_RESET_COOL_OFF", "Payment blocked", {
    reason: "AUTH_PASSWORD_RESET_COOL_OFF_ACTIVE",
    moneyBlockedUntil,
  });
  const en = mapError(error, "request-id", "en");
  const hi = mapError(error, "request-id", "hi");
  expect(en).toMatchObject({ code: "PASSWORD_RESET_COOL_OFF", moneyBlockedUntil });
  expect(hi).toMatchObject({ code: en.code, moneyBlockedUntil });
  expect(en.detail).toMatch(/Payments are blocked until .*10:00.*IST/);
  expect(hi.detail).toMatch(/पासवर्ड रीसेट के बाद .*10:00.*IST/);
});
