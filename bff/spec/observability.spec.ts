import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import { Command, Redis } from "ioredis";
import { Registry, Gauge } from "prom-client";
import { expect, it, vi } from "vitest";
import { createSseHub } from "../src/modules/transactions/events.js";
import { createDatabase } from "../src/platform/db.js";
import { createIdempotencyStore } from "../src/platform/idempotency.js";
import { createRedisMetrics } from "../src/platform/redis-metrics.js";
import { createWorkerMetrics } from "../src/platform/worker-metrics.js";
import { testConfig } from "./helpers.js";

it("counts open event streams until close, even when close is signaled twice", async () => {
  const registry = new Registry();
  const connections = new Gauge({
    name: "connections",
    help: "Open streams",
    registers: [registry],
  });
  const subscriber = Object.assign(new EventEmitter(), {
    subscribe: vi.fn(async () => {}),
    unsubscribe: vi.fn(async () => {}),
    quit: vi.fn(async () => {}),
  });
  const hub = createSseHub(testConfig(), () => subscriber, connections);
  const stream = new EventEmitter();
  await hub.open("agent", "session", stream as ServerResponse, async () => null);
  try {
    expect(await registry.metrics()).toContain("connections 1");
  } finally {
    stream.emit("close");
    stream.emit("close");
    await hub.close();
  }
  expect(await registry.metrics()).toContain("connections 0");
});

it("counts Redis errors and lock contention without retaining keys or double-counting retries", async () => {
  const redis = new Redis({ lazyConnect: true });
  const registry = new Registry();
  const database = createDatabase(testConfig());
  try {
    const commandError = new Error("private-redis-key");
    const command = new Command("get", ["private-redis-key"]);
    redis.sendCommand = () => command.promise;
    redis.set = vi.fn(async () => null) as unknown as typeof redis.set;
    redis.eval = vi.fn().mockRejectedValue(commandError);
    createRedisMetrics(registry)(redis, "app");
    expect(redis.sendCommand(command)).toBe(command.promise);
    expect(redis.sendCommand(command)).toBe(command.promise);
    command.reject(commandError);
    await expect(command.promise).rejects.toBe(commandError);
    const logger = { warn: vi.fn() };
    const locks = createIdempotencyStore(database, redis, 1000, logger);
    await expect(locks.acquire("agent", "private-idempotency-key")).resolves.toBeNull();
    await expect(
      locks.release("agent", "private-idempotency-key", "private-token"),
    ).resolves.toBeUndefined();
    const body = await registry.metrics();
    expect(body).toContain('bff_redis_command_errors_total{role="app"} 1');
    expect(body).toContain("bff_idempotency_lock_contention_total 1");
    expect(body).toContain(
      'bff_redis_side_effect_failures_total{operation="idempotency_release"} 1',
    );
    expect(logger.warn).toHaveBeenCalledWith(
      { operation: "idempotency_release" },
      "Redis side effect failed",
    );
    expect(body).not.toContain("private-");
  } finally {
    await database.close();
    redis.disconnect();
  }
});

it("samples Redis memory from INFO and drops stale samples on failure", async () => {
  const redis = new Redis({ lazyConnect: true });
  const registry = new Registry();
  const info = vi
    .fn()
    .mockResolvedValueOnce("# Memory\r\nused_memory:1234\r\nmaxmemory:5000\r\n")
    .mockRejectedValueOnce(new Error("unavailable"));
  Object.defineProperty(redis, "status", { value: "ready", configurable: true });
  redis.info = info as unknown as typeof redis.info;
  createRedisMetrics(registry)(redis, "app");
  const body = await registry.metrics();
  expect(body).toContain("bff_redis_used_memory_bytes 1234");
  expect(body).toContain("bff_redis_maxmemory_bytes 5000");
  expect(info).toHaveBeenCalledTimes(1);
  const failed = await registry.metrics();
  expect(failed).not.toMatch(/^bff_redis_(used_memory|maxmemory)_bytes \d/m);
  redis.disconnect();
});

it("registers worker scrape metrics without opening a listener", async () => {
  const config = testConfig();
  const redis = new Redis({ lazyConnect: true });
  const database = createDatabase(config);
  database.poolStats = async () => ({ total: 2, idle: 1, waiting: 0 });
  database.countPendingOutbox = async () => 3;
  const metrics = createWorkerMetrics(config, database, redis);
  try {
    metrics.poll("pending");
    metrics.poll("final");
    const body = await metrics.registry.metrics();
    expect(body).toContain("# TYPE bff_worker_queue_jobs gauge");
    expect(body).toContain("# TYPE bff_worker_job_duration_seconds histogram");
    expect(body).toContain('bff_worker_txn_status_polls_total{outcome="pending"} 1');
    expect(body).toContain('bff_worker_txn_status_polls_total{outcome="final"} 1');
    expect(body).toContain("bff_worker_outbox_backlog 3");
    for (const name of [
      "process_resident_memory_bytes",
      "nodejs_heap_size_used_bytes",
      "nodejs_eventloop_lag_seconds",
    ]) {
      expect(body.match(new RegExp(`^# TYPE ${name} `, "gm"))).toHaveLength(1);
    }
  } finally {
    await metrics.close();
    await database.close();
  }
});
