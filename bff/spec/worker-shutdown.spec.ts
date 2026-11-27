import { expect, it, vi } from "vitest";
import { closeWorker } from "../src/platform/worker-shutdown.js";

it("drains metrics and queue workers before releasing services and flushes logs on failure", async () => {
  let finishMetrics!: () => void;
  let failWorker!: (error: Error) => void;
  const metricsDone = new Promise<void>((resolve) => {
    finishMetrics = resolve;
  });
  const workerDone = new Promise<void>((_, reject) => {
    failWorker = reject;
  });
  const metrics = { close: vi.fn(() => metricsDone) };
  const maintenance = { close: vi.fn(() => workerDone) };
  const status = { close: vi.fn(async () => {}) };
  const events = { close: vi.fn(async () => {}) };
  const core = { close: vi.fn(async () => {}) };
  const database = { close: vi.fn(async () => {}) };
  const redis = { disconnect: vi.fn() };
  const connection = { disconnect: vi.fn() };
  const tracing = { shutdown: vi.fn(async () => {}) };
  const logger = { info: vi.fn(), closeLogFile: vi.fn(async () => {}) };

  const shutdown = closeWorker({
    metrics,
    workers: [maintenance, status],
    events,
    core,
    database,
    redis,
    connection,
    tracing,
    logger,
  });
  expect(metrics.close).toHaveBeenCalledOnce();
  expect(maintenance.close).toHaveBeenCalledOnce();
  expect(status.close).toHaveBeenCalledOnce();
  finishMetrics();
  await metricsDone;
  expect(events.close).not.toHaveBeenCalled();
  expect(redis.disconnect).not.toHaveBeenCalled();

  failWorker(new Error("queue close failed"));
  await expect(shutdown).rejects.toThrow("Worker shutdown failed");
  expect(events.close).toHaveBeenCalledOnce();
  expect(core.close).toHaveBeenCalledBefore(redis.disconnect);
  expect(database.close).toHaveBeenCalledBefore(connection.disconnect);
  expect(redis.disconnect).toHaveBeenCalledBefore(tracing.shutdown);
  expect(tracing.shutdown).toHaveBeenCalledBefore(logger.closeLogFile);
});
