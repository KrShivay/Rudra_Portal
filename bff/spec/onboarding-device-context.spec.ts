import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { expect, it, vi } from "vitest";
import {
  mergeOnboardingContext,
  parseContextHeaders,
  toCaptureContext,
} from "../src/modules/onboarding/device-context.js";
import {
  registerOnboardingRoutes,
  type OnboardingDependencies,
} from "../src/modules/onboarding/routes.js";
import { mapError } from "../src/platform/errors.js";
import { createLogger } from "../src/platform/logger.js";
import { testConfig } from "./helpers.js";
import { contextHeaders, deviceContext } from "./onboarding-context-fixture.js";

it("decodes permitted header parts, compares the request sources and builds the Core snapshot", () => {
  const headers = parseContextHeaders(contextHeaders);
  expect(headers).toMatchObject({
    androidId: deviceContext.device.androidId,
    installId: deviceContext.device.installId,
    model: "Galaxy; A53",
    carrier: "Fictional Mobile",
    geo: deviceContext.geo,
    geocode: { line: deviceContext.geocode.line, district: null },
  });
  expect(parseContextHeaders({ "x-network": "wifi;" })).toEqual({
    networkType: "wifi",
    carrier: null,
  });
  expect(toCaptureContext(mergeOnboardingContext(headers, deviceContext), "2001:db8::1")).toEqual({
    device: {
      manufacturer: "Samsung",
      model: "Galaxy; A53",
      installId: deviceContext.device.installId,
      os: "android;14;34",
      appVersion: "1.0.0+1",
    },
    geo: deviceContext.geo,
    geocode: deviceContext.geocode,
    serverIp: "2001:db8::1",
  });
});

it.each([
  ["x-device-id", "invalid device"],
  ["x-install-id", "not-a-uuid"],
  ["x-app", "dev.rd.demo@1.0;sdk=0.1.0"],
  ["x-device", "a;b;c"],
  ["x-os", "android;14;-1"],
  ["x-network", "bluetooth;"],
  ["x-geo", "91;0;0;0;0;precise", "x-geo.latitude"],
  ["x-geo", "0;180.00001;0;0;0;precise", "x-geo.longitude"],
  ["x-geo", "0;0;1.5;0;0;precise"],
  ["x-geo", "0;0;1;0;2;precise"],
  ["x-geo", "0;0;1;0;0;unknown"],
  ["x-geo", "0.1234567;0;1;0;0;precise"],
  ["x-geo-address", "broken%F0%28"],
  ["x-device", "bad%GG;model"],
  ["x-device", "bad space;model"],
  ["x-network", "wifi;%00"],
  ["x-geo-address", "a".repeat(501)],
  ["x-device-id", "x".repeat(65)],
  ["x-app", `dev.rd.demo@${"a".repeat(200)}+1;sdk=1`],
  ["x-device", `Maker;${"m".repeat(200)}`],
  ["x-os", "x".repeat(201)],
  ["x-network", `wifi;${"x".repeat(201)}`],
  ["x-geo", "9".repeat(101)],
])("rejects malformed or oversized %s", (name, value, field = name) => {
  expect(() => {
    try {
      parseContextHeaders({ [name]: value });
    } catch (error) {
      throw mapError(error, "r");
    }
  }).toThrow(
    expect.objectContaining({
      code: "VALIDATION_ERROR",
      reason: expect.stringMatching(/^ONBOARDING_/),
      fieldErrors: { [field]: expect.any(String) },
    }),
  );
});

it.each([
  { device: { ...deviceContext.device, androidId: "different" } },
  { device: { ...deviceContext.device, installId: "eadae16c-46c5-4bfb-9204-b358bb5e5193" } },
  { geo: { ...deviceContext.geo, latitude: 28.61394 } },
  { geo: { ...deviceContext.geo, longitude: 77.209024 } },
  { geo: { ...deviceContext.geo, mock: true } },
  { geo: { ...deviceContext.geo, precision: "approximate" } },
  { geo: null },
  { geocode: { ...deviceContext.geocode, locality: "दिल्ली" } },
  { unexpected: true },
])("rejects a mismatched or invalid context %#", (value) => {
  expect(() => mergeOnboardingContext(parseContextHeaders(contextHeaders), value)).toThrow(
    expect.objectContaining({ status: 422, code: "VALIDATION_ERROR" }),
  );
});

it("redacts explicit header and body context fields from structured logs", () => {
  const lines: string[] = [];
  const logger = createLogger(
    { ...testConfig(), LOG_LEVEL: "info" },
    {
      write: (line) => lines.push(line),
    },
  );
  logger.info({
    headers: contextHeaders,
    event: { headers: contextHeaders, body: { context: deviceContext } },
    body: { context: deviceContext },
    context: deviceContext,
    captureContext: { geo: deviceContext.geo },
  });
  const log = lines.join("");
  expect(log).toContain("[REDACTED]");
  for (const value of Object.values(contextHeaders)) expect(log).not.toContain(value);
  expect(log).not.toContain(String(deviceContext.geo.latitude));
  expect(log).not.toContain(deviceContext.device.installId);
});

it("enforces policy before applicant work and saves a row after both allowed and denied requests", async () => {
  const config = testConfig();
  const sessionId = "d126a76b-c5d3-4f10-a3a1-95523de2f5ef";
  const challengeId = "702403d8-c3b7-4b1e-9ae6-ff62ee2c3d94";
  const start = vi.fn(async () => ({
    sessionId,
    challengeId,
    expiresIn: 300,
    resendIn: null,
    sendsLeft: 2,
  }));
  const resend = vi.fn(start);
  const recordRequestContext = vi.fn(async () => {
    throw new Error("fictional insert error with private input");
  });
  const authorize = vi.fn();
  const count = vi.fn();
  const audit = vi.fn();
  const lines: string[] = [];
  const app = Fastify({
    loggerInstance: createLogger(
      { ...config, LOG_LEVEL: "warn" },
      { write: (line) => lines.push(line) },
    ),
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).send(problem);
  });
  const deps = {
    config,
    auth: { start, resend, authorize },
    repository: { recordRequestContext },
    audit,
    count,
  } as unknown as OnboardingDependencies;
  try {
    await app.register((api) => registerOnboardingRoutes(api, deps), {
      prefix: "/sdk/onboarding/v1",
    });
    const payload = { mobile: "9999000001", pan: "ABCDE0123A", agentType: "agent", locale: "en" };
    const allowed = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/sessions",
      payload: { ...payload, context: deviceContext },
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().policy).toEqual({ blockMockLocation: true });
    expect(start.mock.calls[0]).not.toHaveProperty("0.context");
    const invalid = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/sessions",
      payload: { ...payload, pan: "ABCDE01234", context: deviceContext },
    });
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: { pan: "FIELD_PATTERN" },
    });
    expect(invalid.body).not.toContain("ABCDE01234");
    expect(start).toHaveBeenCalledTimes(1);

    audit.mockRejectedValueOnce(new Error("fictional audit error with private input"));
    const denied = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/application/pan-check",
      payload: { context: { geo: { ...deviceContext.geo, mock: true } } },
    });
    expect(denied).toMatchObject({ statusCode: 403 });
    expect(denied.json().code).toBe("MOCK_LOCATION_BLOCKED");
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "onboarding.location.mock_blocked",
        meta: expect.objectContaining({ geoMock: true }),
      }),
    );
    expect(authorize).not.toHaveBeenCalled();
    const mismatch = await app.inject({
      method: "POST",
      url: "/sdk/onboarding/v1/sessions",
      headers: contextHeaders,
      payload: {
        ...payload,
        context: { device: { ...deviceContext.device, androidId: "different" } },
      },
    });
    expect(mismatch.statusCode).toBe(422);
    expect(mismatch.json()).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: { "context.device.androidId": expect.any(String) },
    });
    for (const [url, body, field] of [
      ["/application/pan-check", { name: "रवि" }, "body.name"],
      ["/application/sections/address", { data: { line1: "दिल्ली" } }, "body.data.line1"],
    ] as const) {
      const rejected = await app.inject({
        method: url.includes("sections") ? "PUT" : "POST",
        url: "/sdk/onboarding/v1" + url,
        payload: body,
      });
      expect(rejected.statusCode).toBe(422);
      expect(rejected.json()).toMatchObject({
        code: "VALIDATION_ERROR",
        fieldErrors: { [field]: expect.any(String) },
      });
    }
    const noBody = await app.inject({
      method: "POST",
      url: `/sdk/onboarding/v1/sessions/${sessionId}/otp/resend`,
    });
    expect(noBody.statusCode, noBody.body).toBe(200);
    expect(recordRequestContext).toHaveBeenCalledTimes(7);
    expect(recordRequestContext).toHaveBeenCalledWith(
      expect.objectContaining({
        route: "/sdk/onboarding/v1/sessions/:id/otp/resend",
        sessionId,
        androidId: undefined,
      }),
    );
    await vi.waitFor(() =>
      expect(count.mock.calls.filter(([event]) => event === "context.insert_failed")).toHaveLength(
        7,
      ),
    );
    expect(
      lines.filter((line) => line.includes("Onboarding request context insert failed")),
    ).toHaveLength(7);
    expect(lines.join("")).not.toContain("fictional insert error");
    expect(lines.join("")).not.toContain("fictional audit error");
    expect(lines.join("")).not.toContain(deviceContext.device.installId);
  } finally {
    await app.close();
  }
});
