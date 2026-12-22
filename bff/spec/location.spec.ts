import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { enforceLocation, parseGeoHeader, requiresLocation } from "../src/platform/location.js";
import { getRequestGeo } from "../src/platform/request-geo.js";
import { mapError } from "../src/platform/errors.js";

const now = 1_800_000_000_000;
const header = (epoch: number) => "19.076,72.8777,10," + epoch + ",precise";

describe("X-Geo", () => {
  it("maps CaptureGeo and bounds future clock skew", () => {
    expect(parseGeoHeader(header(now), now)).toEqual({
      latitude: 19.076,
      longitude: 72.8777,
      accuracyM: 10,
      fixAt: new Date(now).toISOString(),
      precision: "precise",
      mock: false,
    });
    expect(parseGeoHeader(header(now) + ",mock", now)?.mock).toBe(true);
    expect(parseGeoHeader(header(now + 60_000), now)).toBeDefined();
    expect(parseGeoHeader(header(now + 60_001), now)).toBeUndefined();
  });
  it.each(
    [
      undefined,
      "",
      [header(now)],
      header(now) + ",",
      header(now) + ",false",
      header(now) + ",mock,mock",
      header(now).replace("19.076", "91"),
      header(now).replace("72.8777", "-181"),
      header(now).replace(",10,", ",10.5,"),
      header(now).replace(",10,", ",-1,"),
      header(now).replace("19.076", "0x19"),
      header(now).replace("19.076", " "),
      header(now).replace("precise", "exact"),
      header(now).replace(String(now), "1e12"),
    ].map((raw) => ({ raw })),
  )("rejects malformed input %j", ({ raw }) => {
    expect(parseGeoHeader(raw, now)).toBeUndefined();
  });
  it.each([
    ["GET", "/healthz", false],
    ["GET", "/readyz", false],
    ["GET", "/config.json", false],
    ["GET", "/assets/runtime.js", false],
    ["GET", "/v1/legal/privacy", false],
    ["GET", "/v1/captcha", false],
    ["GET", "/app/auth/v1/captcha", false],
    ["GET", "/v1/onboarding/config", false],
    ["POST", "/v1/onboarding/application", false],
    ["GET", "/_sim/app/sms", false],
    ["OPTIONS", "/v1/me", false],
    ["GET", undefined, false],
    ["POST", "/v1/login", true],
    ["POST", "/v1/2fa/otp/verify", true],
    ["POST", "/v1/recovery/password", true],
    ["GET", "/v1/kyc/status", true],
    ["HEAD", "/v1/me", true],
    ["GET", "/v1/transactions/events", true],
    ["POST", "/app/auth/v1/login", true],
    ["POST", "/app/auth/v1/unlock", true],
    ["GET", "/app/transactions/v1/transactions", true],
  ] as const)("classifies %s %s", (method, route, required) => {
    expect(requiresLocation(method, route)).toBe(required);
  });

  it("isolates concurrent fixes and rejects missing, malformed, stale and mocked writes", async () => {
    const app = Fastify();
    app.setValidatorCompiler(() => () => true);
    app.addHook("onRequest", enforceLocation(300));
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    app.get("/v1/me", async () => ({ mock: getRequestGeo()?.mock }));
    app.post(
      "/v1/transactions",
      { schema: { operationId: "payCms", headers: z.object({ "idempotency-key": z.string() }) } },
      async () => ({ ok: true }),
    );
    try {
      const fix = header(Date.now());
      const results = await Promise.all([
        app.inject("/v1/me"),
        app.inject({ url: "/v1/me", headers: { "x-geo": "invalid" } }),
        app.inject({ url: "/v1/me", headers: { "x-geo": header(Date.now() - 301_000) } }),
        app.inject({
          method: "POST",
          url: "/v1/transactions",
          headers: { "x-geo": fix + ",mock" },
        }),
        app.inject({ url: "/v1/me", headers: { "x-geo": fix + ",mock" } }),
        app.inject({ url: "/v1/me", headers: { "x-geo": fix } }),
      ]);
      expect(results.map((result) => result.statusCode)).toEqual([428, 428, 428, 403, 200, 200]);
      expect(results.slice(0, 4).map((result) => result.json().code)).toEqual([
        "LOCATION_REQUIRED",
        "LOCATION_REQUIRED",
        "LOCATION_STALE",
        "LOCATION_MOCKED",
      ]);
      for (const result of results.slice(0, 4)) {
        expect(result.body).not.toContain("19.076");
        expect(result.json()).not.toHaveProperty("fieldErrors");
      }
      expect(results[4]?.json()).toEqual({ mock: true });
      expect(results[5]?.json()).toEqual({ mock: false });
    } finally {
      await app.close();
    }
  });
});
