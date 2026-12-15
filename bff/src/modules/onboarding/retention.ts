import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { Config } from "../../platform/config.js";
import { redisPrefix } from "../../platform/redis.js";
import type { OnboardingRepository } from "./repository.js";

type RetentionRepository = Pick<OnboardingRepository, "markExpiredRequestContext">;
const batchSize = 1000;
const maxBatches = 50;

export function requestContextCutoff(now: Date): Date {
  const cutoff = new Date(now);
  const day = cutoff.getUTCDate();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 1);
  // Clamp overflow to the last day of the target month.
  if (cutoff.getUTCDate() !== day) cutoff.setUTCDate(0);
  return cutoff;
}

export async function retainOnboardingRequestContext(
  repository: RetentionRepository,
  now = new Date(),
): Promise<number> {
  const cutoff = requestContextCutoff(now);
  let total = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const marked = await repository.markExpiredRequestContext(cutoff, batchSize);
    total += marked;
    if (marked < batchSize) break;
  }
  return total;
}

export async function createOnboardingRetentionWorker(
  connection: Redis,
  config: Config,
  repository: RetentionRepository,
  logger: Pick<Logger, "info" | "error">,
  observe: (worker: Worker) => void,
) {
  const options = { connection, prefix: `${redisPrefix(config)}queue` };
  const queue = new Queue("onboarding-retention", {
    ...options,
    defaultJobOptions: { removeOnComplete: 100, removeOnFail: 100 },
  });
  const worker = new Worker(
    queue.name,
    async () => {
      const marked = await retainOnboardingRequestContext(repository);
      logger.info({ marked }, "Onboarding request context retention completed");
    },
    { ...options, concurrency: 1, autorun: false },
  );
  worker.on("error", () => logger.error("Onboarding retention worker failed"));
  worker.on("failed", () => logger.error("Onboarding retention job failed"));
  observe(worker);
  try {
    await queue.setGlobalConcurrency(1);
    await queue.upsertJobScheduler("mark-expired", { every: 3_600_000 }, { name: "mark-expired" });
  } catch (error) {
    await worker.close();
    await queue.close();
    throw error;
  }
  void worker
    .run()
    .catch(() => worker.emit("error", new Error("Onboarding retention worker failed")));
  return {
    worker,
    async close() {
      await worker.close();
      await queue.close();
    },
  };
}
