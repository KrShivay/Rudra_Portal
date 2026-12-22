import type { Redis } from "ioredis";
import { expect, it, vi } from "vitest";
import { createSessionStore, sessionCookie } from "../src/platform/session.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

it("peeks without touching the session and rejects idle and absolute expiry", async () => {
  let now = 1000;
  const config = testConfig();
  const record = {
    agentId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    state: "active",
    generation: 0,
    createdAt: 0,
    lastSeen: 1000,
    expiresAt: 1000 + config.SESSION_IDLE_SECONDS * 2000,
  };
  const get = vi.fn(async () => JSON.stringify(record));
  const evalScript = vi.fn();
  const store = createSessionStore(
    { get, eval: evalScript } as unknown as Redis,
    config,
    () => now,
  );
  const id = "x".repeat(43);
  expect(await store.peek(id)).toMatchObject({ lastSeen: 1000 });
  expect(evalScript).not.toHaveBeenCalled();
  now += config.SESSION_IDLE_SECONDS * 1000;
  expect(await store.peek(id)).toBeNull();
  now = record.expiresAt;
  expect(await store.peek(id)).toBeNull();
});

it("returns 401 for an expired SSE session and 503 for Redis failures before streaming", async () => {
  const config = testConfig();
  const { redis } = memoryRedis(config);
  let rateLimitError: Error | null = null;
  Object.assign(redis, {
    rateLimit: (
      _key: string,
      window: number,
      _max: number,
      _continue: boolean,
      _backoff: boolean,
      done: (error: Error | null, result?: [number, number]) => void,
    ) => (rateLimitError ? done(rateLimitError) : done(null, [1, window])),
  });
  const { buildApp } = await vi.importActual<typeof import("../src/app.js")>("../src/app.js");
  const app = await buildApp(config, {
    database: { ping: async () => {} },
    redis,
    authAudit: async () => {},
  });
  try {
    const beforeExpiry = Date.now() - 2000;
    const { id } = await createSessionStore(redis, config, () => beforeExpiry).create(
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "active",
      beforeExpiry + 1000,
    );
    const stream = "/v1/transactions/events";
    const geo = (epoch: number) => encodeURIComponent(`19.076,72.8777,10,${epoch},precise`);
    const freshQuery = `?geo=${geo(Date.now())}`;
    const missing = await app.inject(stream);
    expect(missing.statusCode).toBe(428);
    expect(missing.json().code).toBe("LOCATION_REQUIRED");
    const stale = await app.inject(
      `${stream}?geo=${geo(Date.now() - (config.LOCATION_MAX_AGE_SECONDS + 1) * 1000)}`,
    );
    expect(stale.statusCode).toBe(428);
    expect(stale.json().code).toBe("LOCATION_STALE");
    const headerWins = await app.inject({
      url: stream + freshQuery,
      headers: { "x-geo": "invalid" },
    });
    expect(headerWins.statusCode).toBe(428);
    expect(headerWins.json().code).toBe("LOCATION_REQUIRED");
    const otherRoute = await app.inject("/v1/me" + freshQuery);
    expect(otherRoute.statusCode).toBe(428);
    expect(otherRoute.json().code).toBe("LOCATION_REQUIRED");

    const request = () =>
      app.inject({ url: stream + freshQuery, headers: { cookie: `${sessionCookie}=${id}` } });
    const expired = await request();
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toMatchObject({ code: "SESSION_EXPIRED" });

    vi.mocked(redis.eval).mockRejectedValueOnce(new Error("Command timed out"));
    const authFailure = await request();
    expect(authFailure.statusCode).toBe(503);
    expect(authFailure.headers["retry-after"]).toBe("1");
    expect(authFailure.json()).toMatchObject({ code: "SERVICE_UNAVAILABLE" });

    rateLimitError = new Error("Connection is closed.");
    const limiterFailure = await request();
    expect(limiterFailure.statusCode).toBe(503);
    expect(limiterFailure.headers["retry-after"]).toBe("1");
    expect(limiterFailure.json()).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  } finally {
    await app.close();
    redis.disconnect();
  }
});
