import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { Config } from "../../platform/config.js";
import { redisPrefix } from "../../platform/redis.js";
import type { ReportExports } from "./report-files.js";

const maxPerRun = 20;

/**
 * Looks for waiting report files every few seconds. The table is the queue, so a request
 * cannot be lost between the database and Redis.
 */
export async function createReportFilesWorker(
  connection: Redis,
  config: Config,
  files: Pick<ReportExports, "processNext" | "expire">,
  logger: Pick<Logger, "error">,
  observe: (worker: Worker) => void,
) {
  const options = { connection, prefix: `${redisPrefix(config)}queue` };
  const queue = new Queue("sales-report-files", {
    ...options,
    defaultJobOptions: { removeOnComplete: 100, removeOnFail: 100 },
  });
  const worker = new Worker(
    queue.name,
    async () => {
      await files.expire();
      for (let done = 0; done < maxPerRun && (await files.processNext()); done++);
    },
    { ...options, concurrency: 1, autorun: false },
  );
  worker.on("error", () => logger.error("Report files worker failed"));
  worker.on("failed", () => logger.error("Report file job failed"));
  observe(worker);
  try {
    await queue.setGlobalConcurrency(1);
    await queue.upsertJobScheduler("prepare", { every: 10_000 }, { name: "prepare" });
  } catch (error) {
    await worker.close();
    await queue.close();
    throw error;
  }
  void worker.run().catch(() => worker.emit("error", new Error("Report files worker failed")));
  return {
    worker,
    async close() {
      await worker.close();
      await queue.close();
    },
  };
}
