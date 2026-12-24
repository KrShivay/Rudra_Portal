import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { buildApp } from "../src/app.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";
import { ApplicationError } from "../src/platform/errors.js";

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

async function fixture() {
  const config = testConfig();
  const redis = createRedis(config);
  vi.spyOn(redis, "ping").mockResolvedValue("PONG");
  const database = { ping: vi.fn().mockResolvedValue(undefined) };
  const app = await buildApp(config, { database, redis });
  cleanup.push(async () => {
    await app.close();
    redis.disconnect();
  });
  return { app, config, redis, database };
}

it("reports liveness, readiness, request IDs and failed dependencies", async () => {
  const { app, redis, database } = await fixture();
  expect((await app.inject("/healthz")).statusCode).toBe(200);
  const ready = await app.inject({ url: "/readyz", headers: { "x-request-id": "test-request" } });
  expect(ready.statusCode).toBe(200);
  expect(ready.headers["x-request-id"]).toBe("test-request");
  vi.mocked(redis.ping).mockRejectedValue(new Error("private Redis failure"));
  const failed = await app.inject("/readyz");
  expect(failed.statusCode).toBe(503);
  expect(failed.headers["retry-after"]).toBe("1");
  expect(failed.headers["content-type"]).toContain("application/problem+json");
  expect(failed.json()).toMatchObject({ code: "NOT_READY" });
  vi.mocked(redis.ping).mockResolvedValue("PONG");
  database.ping.mockRejectedValue(new Error("private Postgres failure"));
  expect((await app.inject("/readyz")).statusCode).toBe(503);
  expect((await app.inject("/healthz")).statusCode).toBe(200);
});

it("returns problem+json on actual route validation and masks unknown errors", async () => {
  const { app, config } = await fixture();
  app.withTypeProvider<ZodTypeProvider>().post(
    "/portal/test-validation",
    {
      config: { rateLimit: false },
      schema: { body: z.object({ count: z.number().int() }) },
    },
    async () => ({ ok: true }),
  );
  app.get("/test-failure", { config: { rateLimit: false } }, async () => {
    throw new Error("secret driver failure");
  });
  const invalid = await app.inject({
    method: "POST",
    url: "/portal/test-validation",
    headers: {
      origin: config.PORTAL_ORIGIN,
      "x-requested-with": "portal",
      "x-geo": `28.6139,77.209,10,${Date.now()},precise,real`,
    },
    payload: { count: "wrong" },
  });
  expect(invalid.statusCode).toBe(422);
  expect(invalid.headers["content-type"]).toContain("application/problem+json");
  expect(invalid.json()).toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
  const failed = await app.inject("/test-failure");
  expect(failed.statusCode).toBe(500);
  expect(failed.body).not.toContain("secret");
});

it("allows credentials only for the exact portal origin", async () => {
  const { app } = await fixture();
  const allowed = await app.inject({
    url: "/healthz",
    headers: { origin: "http://localhost:3000" },
  });
  expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
  expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
  const denied = await app.inject({
    url: "/healthz",
    headers: { origin: "https://other.invalid" },
  });
  expect(denied.headers["access-control-allow-origin"]).not.toBe("https://other.invalid");
});

it("exposes retry and request ID headers on cross-origin 429 and 503 responses", async () => {
  const { app, redis } = await fixture();
  app.get("/test-retry", { config: { rateLimit: false } }, async () => {
    throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
      reason: "TEST_RATE_LIMITED",
    });
  });
  vi.mocked(redis.ping).mockRejectedValue(new Error("unavailable"));
  for (const [url, status] of [
    ["/test-retry", 429],
    ["/readyz", 503],
  ] as const) {
    const response = await app.inject({
      url,
      headers: { origin: "http://localhost:3000", "x-request-id": "cors-retry" },
    });
    expect(response.statusCode).toBe(status);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    const exposed = String(response.headers["access-control-expose-headers"])
      .toLowerCase()
      .split(/,\s*/);
    expect(exposed).toEqual(expect.arrayContaining(["retry-after", "x-request-id"]));
    expect(response.headers["retry-after"]).toBeTruthy();
    expect(response.headers["x-request-id"]).toBe("cors-retry");
  }
});
it.each([true, 1, 2, false, 0])(
  "uses forwarded rate-limit buckets with TRUST_PROXY=%s",
  async (trustProxy) => {
    const config = { ...testConfig(), TRUST_PROXY: trustProxy, RATE_LIMIT_MAX: 1 };
    const redis = createRedis(config);
    const counts = new Map<string, number>();
    // Exercise the actual Redis-backed limiter; replace only the Redis script transport.
    Object.assign(redis, {
      rateLimit: (
        key: string,
        timeWindow: number,
        _max: number,
        _continueExceeding: boolean,
        _exponentialBackoff: boolean,
        done: (error: null, result: [number, number]) => void,
      ) => {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        done(null, [count, timeWindow]);
      },
    });
    const app = await buildApp(config, { database: { ping: async () => {} }, redis });
    cleanup.push(async () => {
      await app.close();
      redis.disconnect();
    });
    app.get("/test-limit", async () => ({ ok: true }));
    const request = (ip: string) =>
      app.inject({
        url: "/test-limit",
        remoteAddress: "127.0.0.1",
        headers: { "x-forwarded-for": ip },
      });
    expect((await request("203.0.113.1")).statusCode).toBe(200);
    expect((await request("203.0.113.1")).statusCode).toBe(429);
    expect((await request("203.0.113.2")).statusCode).toBe(trustProxy ? 200 : 429);
    if (trustProxy) expect((await request("203.0.113.2")).statusCode).toBe(429);
  },
);

it("sets secure response headers on every response and no-store unless overridden", async () => {
  const { app } = await fixture();
  app.get("/test-default-cache", { config: { rateLimit: false } }, async () => ({ ok: true }));
  app.get("/test-custom-cache", { config: { rateLimit: false } }, async (_request, reply) => {
    reply.header("Cache-Control", "private, max-age=60");
    return { ok: true };
  });

  const v1Default = await app.inject("/test-default-cache");
  expect(v1Default.statusCode).toBe(200);
  expect(v1Default.headers["cache-control"]).toBe("no-store");
  expect(v1Default.headers["x-content-type-options"]).toBe("nosniff");
  expect(v1Default.headers["referrer-policy"]).toBe("no-referrer");
  expect(v1Default.headers["cross-origin-resource-policy"]).toBe("same-site");

  const v1Custom = await app.inject("/test-custom-cache");
  expect(v1Custom.statusCode).toBe(200);
  expect(v1Custom.headers["cache-control"]).toBe("private, max-age=60");
  expect(v1Custom.headers["x-content-type-options"]).toBe("nosniff");
  expect(v1Custom.headers["referrer-policy"]).toBe("no-referrer");
  expect(v1Custom.headers["cross-origin-resource-policy"]).toBe("same-site");

  for (const probe of ["/healthz", "/readyz", "/metrics"]) {
    const res = await app.inject(probe);
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["cross-origin-resource-policy"]).toBe("same-site");
  }
});
