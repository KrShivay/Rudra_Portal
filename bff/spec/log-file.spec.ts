import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";
import { memoryRedis } from "./auth-fixture.js";
import { testConfig } from "./helpers.js";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "rudra-log-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("flushes redacted Pino records when Fastify closes and uses restricted permissions", async () => {
  const path = join(root, "logs", "app.log");
  const config = { ...testConfig(), LOG_LEVEL: "info", LOG_FILE: path } as const;
  const { redis } = memoryRedis(config);
  try {
    const app = await buildApp(config, { database: { ping: async () => {} }, redis });
    app.log.info({
      password: "private-value",
      req: { id: "req-1", method: "GET", url: "/private" },
    });
    await app.close();
  } finally {
    redis.disconnect();
  }
  const line = await readFile(path, "utf8");
  expect(line).not.toContain("private");
  expect(JSON.parse(line)).toMatchObject({
    password: "[REDACTED]",
    req: { id: "req-1", method: "GET" },
  });
  expect((await stat(dirname(path))).mode & 0o777).toBe(0o750 & ~process.umask());
  expect((await stat(path)).mode & 0o777).toBe(0o640);
});

it("answers 503 and logs once which load limit was hit", async () => {
  const path = join(root, "pressure.log");
  const config = {
    ...testConfig(),
    LOG_LEVEL: "warn",
    LOG_FILE: path,
    MAX_HEAP_USED_BYTES: 1,
  } as const;
  const { redis } = memoryRedis(config);
  try {
    const app = await buildApp(config, { database: { ping: async () => {} }, redis });
    await app.ready();
    await expect
      .poll(async () => (await app.inject("/healthz")).statusCode, { timeout: 5_000 })
      .toBe(503);
    const refused = await app.inject("/healthz");
    expect(refused.headers["retry-after"]).toBe("1");
    expect(refused.json()).toMatchObject({ reason: "FRAMEWORK_UNAVAILABLE" });
    await app.close();
  } finally {
    redis.disconnect();
  }
  const lines = (await readFile(path, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const pressure = lines.filter((line) => line.limit);
  expect(pressure).toHaveLength(1);
  expect(pressure[0]).toMatchObject({ limit: "heapUsedBytes", value: expect.any(Number) });
});

it("flushes the simulator's configured file when Fastify closes", async () => {
  const path = join(root, "simulator.log");
  const config = loadSimulatorConfig({
    NODE_ENV: "test",
    LOG_FILE: path,
    SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
  });
  const app = await buildSimulator(config);
  app.log.info("Simulator log record");
  await app.close();
  expect(JSON.parse(await readFile(path, "utf8"))).toMatchObject({ msg: "Simulator log record" });
});
