import { MaxRetriesPerRequestError } from "ioredis/built/errors/index.js";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { buildApp } from "../src/app.js";
import { ApplicationError, mapError, problemSchema } from "../src/platform/errors.js";
import { createRedis } from "../src/platform/redis.js";
import { testConfig } from "./helpers.js";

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
    requestId: "req-1",
  });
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
        detail: "Service Unavailable",
      });
    }
  } finally {
    await app.close();
    redis.disconnect();
  }
});
it("keeps deliberate application errors and stable overload codes", () => {
  expect(
    mapError(new ApplicationError(503, "NOT_READY", "Dependencies are unavailable"), "req-3"),
  ).toMatchObject({ status: 503, code: "NOT_READY" });
  expect(mapError({ statusCode: 429, message: "private" }, "req-3")).toMatchObject({
    status: 429,
    code: "RATE_LIMITED",
    detail: "Too Many Requests",
  });
});
it("emits attemptsLeft and required only when set", () => {
  expect(
    mapError(new ApplicationError(422, "TPIN_INVALID", "Invalid TPIN", { attemptsLeft: 0 }), "r"),
  ).toMatchObject({ attemptsLeft: 0 });
  const setup = mapError(
    new ApplicationError(403, "SETUP_REQUIRED", "Setup", { required: ["pin_setup"] }),
    "r",
  );
  expect(setup).toMatchObject({ required: ["pin_setup"] });
  expect("attemptsLeft" in setup).toBe(false);
  expect("required" in mapError(new ApplicationError(403, "X", "x"), "r")).toBe(false);
});

it("logs unexpected errors with the route template and preserves application error logging", async () => {
  logs.length = 0;
  const config = testConfig();
  const redis = createRedis(config);
  const app = await buildApp(config, { database: { ping: async () => {} }, redis });
  try {
    app.get("/test-errors/:id", { config: { rateLimit: false } }, async () => {
      throw Object.assign(new Error("fake failure"), { code: "FAKE_CODE" });
    });
    app.get("/test-expected", { config: { rateLimit: false } }, async () => {
      throw new ApplicationError(503, "NOT_READY", "Expected failure");
    });
    const response = await app.inject({
      url: "/test-errors/private-id?token=private-query",
      headers: { cookie: "session=private-cookie" },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({
      code: "INTERNAL_ERROR",
      detail: "An unexpected error occurred.",
    });
    expect(response.body).not.toContain("fake failure");
    const expected = await app.inject("/test-expected");
    expect(expected.statusCode).toBe(503);
    const failures = logs
      .map((line) => JSON.parse(line))
      .filter((line) => line.msg === "Request failed");
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatchObject({
      code: "INTERNAL_ERROR",
      route: "/test-errors/:id",
      err: {
        type: "Error",
        message: "fake failure",
        code: "FAKE_CODE",
        stack: expect.stringContaining("Error: fake failure"),
      },
    });
    expect(JSON.stringify(failures[0])).not.toMatch(/private-id|private-query|private-cookie/);
    expect(failures[1]).toMatchObject({ code: "NOT_READY" });
    expect(failures[1]).not.toHaveProperty("err");
    expect(failures[1]).not.toHaveProperty("route");
  } finally {
    await app.close();
    redis.disconnect();
  }
});
