import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { Redis } from "ioredis";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../src/platform/db.js";
import { redisPrefix } from "../src/platform/redis.js";
import { fakeEnv, testConfig } from "./helpers.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

// The other specs build each queue worker on its own; only this one starts the real process.
describe.skipIf(!docker)("worker process", () => {
  let pg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let worker: ChildProcess;
  let redis: Redis;
  let output = "";

  beforeAll(async () => {
    [pg, redisContainer] = await Promise.all([
      new PostgreSqlContainer("postgres:16").start(),
      new GenericContainer("redis:7").withExposedPorts(6379).start(),
    ]);
    const urls = {
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    };
    const database = createDatabase({ ...testConfig(), ...urls });
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    await database.close();
    redis = new Redis(urls.REDIS_URL);
    worker = spawn(process.execPath, ["--import", "tsx", "src/worker.ts"], {
      env: {
        PATH: process.env.PATH,
        ...fakeEnv,
        ...urls,
        NODE_ENV: "test",
        LOG_LEVEL: "info",
        WORKER_METRICS_PORT: "19401",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    worker.stdout!.on("data", (chunk) => (output += String(chunk)));
    worker.stderr!.on("data", (chunk) => (output += String(chunk)));
  }, 120_000);

  afterAll(async () => {
    worker?.kill("SIGKILL");
    redis?.disconnect();
    await Promise.all([pg?.stop(), redisContainer?.stop()]);
  });

  it("starts and answers a temporary password request on the channels the admin API uses", async () => {
    await expect
      .poll(() => output, { timeout: 60_000, interval: 200 })
      .toMatch(/worker ready|startup failed/i);
    expect(output).toContain("Outbox worker ready");

    const prefix = redisPrefix(testConfig());
    const outboxId = randomUUID();
    const channel = `${prefix}outbox:result:${outboxId}`;
    const listener = redis.duplicate();
    try {
      await listener.subscribe(channel);
      const reply = new Promise<string>((resolve) =>
        listener.once("message", (from, message) => resolve(`${from} ${message}`)),
      );
      expect(await redis.publish(`${prefix}outbox:notify`, outboxId)).toBe(1);
      expect(await reply).toContain(channel);
    } finally {
      listener.disconnect();
    }
  }, 90_000);
});
