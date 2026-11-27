import { once } from "node:events";
import { createServer } from "node:http";
import { Queue, type Job, type Worker } from "bullmq";
import type { Redis } from "ioredis";
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from "prom-client";
import type { Config } from "./config.js";
import type { Database } from "./db.js";
import { registerPoolMetrics } from "./metrics.js";
import { createSecurityEventCounter } from "./security-events.js";
import { redisPrefix } from "./redis.js";

const states = ["waiting", "active", "failed", "delayed", "prioritized", "paused"] as const;

export function createWorkerMetrics(config: Config, database: Database, connection: Redis) {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const countSecurityEvent = createSecurityEventCounter(registry);
  const registers = [registry];
  const queues: Queue[] = [];

  new Gauge({
    name: "bff_worker_queue_jobs",
    help: "BullMQ jobs by queue and state",
    labelNames: ["queue", "state"] as const,
    registers,
    async collect() {
      const samples = await Promise.allSettled(
        connection.status === "ready"
          ? queues.map(async (queue) => ({
              name: queue.name,
              counts: await queue.getJobCounts(...states),
            }))
          : [],
      );
      this.reset();
      for (const sample of samples) {
        if (sample.status !== "fulfilled") continue;
        const { name, counts } = sample.value;
        for (const state of states) this.set({ queue: name, state }, counts[state] ?? 0);
        this.set(
          { queue: name, state: "depth" },
          states
            .filter((state) => state !== "failed")
            .reduce((sum, state) => sum + (counts[state] ?? 0), 0),
        );
      }
    },
  });
  const duration = new Histogram({
    name: "bff_worker_job_duration_seconds",
    help: "BullMQ job attempt duration",
    labelNames: ["queue", "outcome"] as const,
    registers,
  });
  const failures = new Counter({
    name: "bff_worker_job_failures_total",
    help: "Failed BullMQ job attempts",
    labelNames: ["queue"] as const,
    registers,
  });
  const polls = new Counter({
    name: "bff_worker_txn_status_polls_total",
    help: "Transaction status job outcomes",
    labelNames: ["outcome"] as const,
    registers,
  });
  new Gauge({
    name: "bff_worker_outbox_backlog",
    help: "Pending Postgres outbox rows",
    registers,
    async collect() {
      const count = await database.countPendingOutbox().catch(() => null);
      this.reset();
      if (count !== null) this.set(count);
    },
  });
  registerPoolMetrics(registry, database);

  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/metrics") {
      response.writeHead(404).end();
      return;
    }
    void registry.metrics().then(
      (body) => response.writeHead(200, { "Content-Type": registry.contentType }).end(body),
      () => response.writeHead(503).end(),
    );
  });

  return {
    registry,
    countSecurityEvent,
    poll: (outcome: "missing" | "pending" | "final" | "error") => polls.inc({ outcome }),
    observe(worker: Worker) {
      const queue = new Queue(worker.name, { connection, prefix: `${redisPrefix(config)}queue` });
      queue.on("error", () => {});
      queues.push(queue);
      failures.inc({ queue: worker.name }, 0);
      const measure = (job: Job | undefined, outcome: "completed" | "failed") => {
        if (job?.processedOn !== undefined)
          duration.observe(
            { queue: worker.name, outcome },
            Math.max(0, Date.now() - job.processedOn) / 1000,
          );
      };
      worker.on("completed", (job) => measure(job, "completed"));
      worker.on("failed", (job) => {
        failures.inc({ queue: worker.name });
        measure(job, "failed");
      });
    },
    async listen() {
      server.listen(config.WORKER_METRICS_PORT, "127.0.0.1");
      await once(server, "listening");
    },
    async close() {
      const stopped = new Promise<void>((resolve) => server.close(() => resolve()));
      connection.disconnect();
      await Promise.allSettled([stopped, ...queues.map((queue) => queue.close())]);
    },
  };
}
