import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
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
  const database = createDatabase(config);
  const redis = createRedis(config);
  try {
    const app = await buildApp(config, { database, redis });
    app.log.info({
      password: "private-value",
      req: { id: "req-1", method: "GET", url: "/private" },
    });
    await app.close();
  } finally {
    redis.disconnect();
    await database.close();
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
