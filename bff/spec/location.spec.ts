import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/platform/config.js";
import {
  enforceLocation,
  parseGeoHeader,
  parseGeoHeaderWithMeta,
  requiresLocation,
  requiresRealLocation,
} from "../src/platform/location.js";
import { createRedis } from "../src/platform/redis.js";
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
    expect(parseGeoHeaderWithMeta(header(now) + ",real", now)).toEqual({
      geo: {
        latitude: 19.076,
        longitude: 72.8777,
        accuracyM: 10,
        fixAt: new Date(now).toISOString(),
        precision: "precise",
        mock: false,
      },
      flagPresent: true,
    });
    expect(parseGeoHeaderWithMeta(header(now), now)?.flagPresent).toBe(false);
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
    ["GET", "/config.json", true],
    ["GET", "/assets/runtime.js", true],
    ["GET", "/portal/legal/privacy", false],
    ["GET", "/portal/auth/v1/captcha", false],
    ["GET", "/app/auth/v1/captcha", false],
    ["GET", "/sdk/onboarding/v1/config", false],
    ["POST", "/sdk/onboarding/v1/application", false],
    ["GET", "/_sim/app/sms", false],
    ["OPTIONS", "/portal/auth/v1/me", false],
    ["GET", undefined, true],
    ["POST", "/portal/auth/v1/login", true],
    ["POST", "/portal/auth/v1/2fa/otp/verify", true],
    ["POST", "/portal/auth/v1/recovery/password", true],
    ["GET", "/portal/kyc/v1/record", true],
    ["HEAD", "/portal/auth/v1/me", true],
    ["GET", "/portal/transactions/v1/transactions/events", false],
    ["POST", "/app/auth/v1/login", true],
    ["POST", "/app/auth/v1/unlock", true],
    ["GET", "/app/transactions/v1/transactions", true],
    ["GET", "/sales/auth/v1/captcha", false],
    ["GET", "/field/auth/v1/captcha", false],
    ["GET", "/sales/legal/privacy", false],
    ["GET", "/field/legal/privacy", false],
    ["POST", "/sales/auth/v1/login", true],
    ["POST", "/field/auth/v1/login", true],
    ["GET", "/sales/me/v1", true],
    ["GET", "/field/me/v1", true],
    ["POST", "/field/auth/v1/device", true],
  ] as const)("classifies %s %s", (method, route, required) => {
    expect(requiresLocation(method, route)).toBe(required);
  });

  it("accepts a late fix only for a lead or visit saved offline", async () => {
    const app = Fastify();
    app.setValidatorCompiler(() => () => true);
    app.addHook("onRequest", enforceLocation(300));
    app.setErrorHandler((error, request, reply) =>
      reply.code(mapError(error, request.id).status).send(),
    );
    for (const [url, operationId] of [
      ["/field/leads/v1/", "fieldLeadsCreate"],
      ["/sales/leads/v1/", "salesLeadsCreate"],
      ["/field/visits/v1/", "fieldVisitsCreate"],
    ] as const)
      app.post(url, { schema: { operationId } }, async () => ({ fixAt: getRequestGeo()?.fixAt }));
    const day = 24 * 60 * 60 * 1000;
    const send = (url: string, fixAt: number) =>
      app.inject({ method: "POST", url, headers: { "x-geo": header(fixAt) } });
    try {
      const fixAt = Date.now() - 6 * day;
      const lateLead = await send("/field/leads/v1/", fixAt);
      expect(lateLead.json()).toEqual({ fixAt: new Date(fixAt).toISOString() });
      const lateVisit = await send("/field/visits/v1/", fixAt);
      expect(lateVisit.json()).toEqual({ fixAt: new Date(fixAt).toISOString() });
      expect((await send("/field/leads/v1/", Date.now() - 8 * day)).statusCode).toBe(428);
      expect((await send("/field/visits/v1/", Date.now() - 8 * day)).statusCode).toBe(428);
      expect((await send("/sales/leads/v1/", Date.now() - 6 * day)).statusCode).toBe(428);
    } finally {
      await app.close();
    }
  });

  it("isolates concurrent fixes and rejects missing, malformed, stale and mocked writes", async () => {
    const app = Fastify();
    app.setValidatorCompiler(() => () => true);
    app.addHook("onRequest", enforceLocation(300));
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    app.get("/portal/auth/v1/me", async () => ({ mock: getRequestGeo()?.mock }));
    app.post(
      "/portal/transactions/v1/transactions",
      { schema: { operationId: "payCms", headers: z.object({ "idempotency-key": z.string() }) } },
      async () => ({ ok: true }),
    );
    try {
      const fix = header(Date.now());
      const results = await Promise.all([
        app.inject("/portal/auth/v1/me"),
        app.inject({ url: "/portal/auth/v1/me", headers: { "x-geo": "invalid" } }),
        app.inject({
          url: "/portal/auth/v1/me",
          headers: { "x-geo": header(Date.now() - 301_000) },
        }),
        app.inject({
          method: "POST",
          url: "/portal/transactions/v1/transactions",
          headers: { "x-geo": fix + ",mock" },
        }),
        app.inject({ url: "/portal/auth/v1/me", headers: { "x-geo": fix + ",mock" } }),
        app.inject({ url: "/portal/auth/v1/me", headers: { "x-geo": fix } }),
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

  it("allows /v1/transactions/events without geo and ignores ?geo=", async () => {
    const app = Fastify();
    app.setValidatorCompiler(() => () => true);
    app.addHook("onRequest", enforceLocation(300));
    app.get("/portal/transactions/v1/transactions/events", async () => ({
      geo: getRequestGeo() ?? null,
    }));
    try {
      const noGeo = await app.inject("/portal/transactions/v1/transactions/events");
      expect(noGeo.statusCode).toBe(200);
      expect(noGeo.json()).toEqual({ geo: null });
      const withQuery = await app.inject(
        "/portal/transactions/v1/transactions/events?geo=" + encodeURIComponent(header(Date.now())),
      );
      expect(withQuery.statusCode).toBe(200);
      expect(withQuery.json()).toEqual({ geo: null });
    } finally {
      await app.close();
    }
  });

  it("matches OpenAPI X-Geo, 428 and 403 responses to runtime location policy", async () => {
    const config = loadConfig(
      parseEnv(await readFile(new URL("../.env.example", import.meta.url), "utf8")),
    );
    const redis = createRedis(config);
    const app = await buildApp(config, { database: { ping: async () => {} }, redis });
    try {
      await app.ready();
      const spec = app.swagger();
      if (!("openapi" in spec)) throw new Error("Expected OpenAPI 3 document");
      const methods = ["get", "post", "put", "patch", "delete", "options", "head"] as const;
      for (const [path, item] of Object.entries(spec.paths ?? {})) {
        for (const method of methods) {
          const op = item?.[method];
          if (!op) continue;
          const required = requiresLocation(method.toUpperCase(), path);
          const hasXGeo = (op.parameters ?? []).some(
            (param) => "$ref" in param && param.$ref === "#/components/parameters/XGeo",
          );
          expect(hasXGeo, `${method.toUpperCase()} ${path} X-Geo`).toBe(required);
          expect(Boolean(op.responses?.["428"]), `${method.toUpperCase()} ${path} 428`).toBe(
            required,
          );
          if (required && requiresRealLocation(op.operationId)) {
            expect(Boolean(op.responses?.["403"]), `${method.toUpperCase()} ${path} 403`).toBe(
              true,
            );
          }
        }
      }
      const sse = spec.paths?.["/portal/transactions/v1/transactions/events"]?.get;
      expect(sse).toBeDefined();
      expect(sse?.parameters?.some((p) => "name" in p && p.name === "geo")).toBe(false);
    } finally {
      await app.close();
      redis.disconnect();
    }
  });
});
