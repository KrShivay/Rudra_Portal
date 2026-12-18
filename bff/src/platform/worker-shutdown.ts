import type { Logger } from "pino";

type Closeable = { close(): Promise<void> };
type Disconnectable = { disconnect(): void };

export async function closeWorker({
  metrics,
  workers,
  events,
  core,
  database,
  redis,
  connection,
  tracing,
  sentry,
  logger,
}: {
  metrics: Closeable;
  workers: Closeable[];
  events: Closeable;
  core: Closeable;
  database: Closeable;
  redis: Disconnectable;
  connection: Disconnectable;
  tracing?: { shutdown(): Promise<void> };
  sentry?: { close(): Promise<unknown> };
  logger: Pick<Logger, "info"> & { closeLogFile(): Promise<void> };
}) {
  const failures: unknown[] = [];

  async function stage(name: string, ...close: (() => Promise<unknown> | void)[]) {
    logger.info({ stage: name }, "Worker shutdown");
    const results = await Promise.allSettled(close.map(async (run) => run()));
    for (const result of results) {
      if (result.status === "rejected") failures.push(result.reason);
    }
  }

  // Stop every consumer before waiting for active jobs to drain.
  await Promise.all([
    stage("metrics", () => metrics.close()),
    stage("queues", ...workers.map((worker) => () => worker.close())),
  ]);
  await stage(
    "services",
    () => events.close(),
    () => core.close(),
    () => database.close(),
  );
  await stage(
    "redis",
    () => redis.disconnect(),
    () => connection.disconnect(),
  );
  await stage("tracing", () => tracing?.shutdown());
  await stage("sentry", () => sentry?.close());
  await stage("log-file", () => logger.closeLogFile());

  if (failures.length) throw new AggregateError(failures, "Worker shutdown failed");
}
