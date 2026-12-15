import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import type { Transaction } from "../../core/contract/schemas.js";
import type { Config } from "../../platform/config.js";
import { redisPrefix } from "../../platform/redis.js";
import type { StandaloneReconcileService } from "../bill-collect/reconcile.js";
import type { TransactionService } from "./types.js";
import { txnStatusQueue } from "./types.js";

const jobSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["transaction", "standalone"]).default("transaction"),
});
export function createTxnStatusWorker(
  connection: Redis,
  config: Config,
  service: TransactionService,
  poll?: (outcome: "missing" | "pending" | "final" | "error") => void,
  standalone?: StandaloneReconcileService,
) {
  return new Worker(
    txnStatusQueue,
    async (job) => {
      try {
        const { id, kind } = jobSchema.parse(job.data);
        const result =
          kind === "standalone"
            ? standalone
              ? await standalone.refresh(id, { requestId: String(job.id) })
              : null
            : await service.refresh(id, { requestId: String(job.id) });
        poll?.(result === null ? "missing" : result.final ? "final" : "pending");
      } catch (error) {
        poll?.("error");
        throw error;
      }
    },
    { connection, prefix: `${redisPrefix(config)}queue`, concurrency: 10 },
  );
}

type CreditFeedHandler = (item: Transaction) => Promise<void>;
interface CreditMaintenance {
  applyCoreTransaction: CreditFeedHandler;
  processDecisions(requestId: string): Promise<void>;
  reconcileUnconfirmed(requestId: string): Promise<void>;
  purgeSlips(): Promise<void>;
}

export async function readTransactionFeed(
  service: TransactionService,
  core: CoreClient,
  requestId: string,
  applyCredit: CreditFeedHandler,
  warn: () => void = () => {},
) {
  try {
    let cursor = await service.readFeedCursor();
    for (let page = 0; page < 10; page++) {
      const result = await core.listTransactionChanges(
        { ...(cursor === null ? {} : { after: cursor }), limit: 100 },
        { requestId },
      );
      for (const item of result.items) {
        if (item.service === "credit") await applyCredit(item);
        else await service.applyCoreTransaction(item);
      }
      await service.writeFeedCursor(result.nextCursor);
      cursor = result.nextCursor;
      if (result.items.length < 100) break;
    }
  } catch {
    warn();
  }
}

export async function createTxnMaintenance(
  connection: Redis,
  config: Config,
  service: TransactionService,
  core: CoreClient,
  events: {
    scheduleSweep(id: string): Promise<void>;
    scheduleStandaloneSweep?(id: string): Promise<void>;
  },
  credit: CreditMaintenance,
  warn: () => void = () => {},
  standalone?: StandaloneReconcileService,
) {
  const options = { connection, prefix: `${redisPrefix(config)}queue` };
  const queue = new Queue("txn-maintenance", {
    ...options,
    defaultJobOptions: { removeOnComplete: 100, removeOnFail: 100 },
  });
  const worker = new Worker(
    "txn-maintenance",
    async (job) => {
      if (job.name === "feed")
        await readTransactionFeed(service, core, String(job.id), credit.applyCoreTransaction, warn);
      else if (job.name === "credit") await credit.processDecisions(String(job.id));
      else if (job.name === "sweep") {
        for (const id of await service.duePending(new Date(), 100)) await events.scheduleSweep(id);
        if (standalone && events.scheduleStandaloneSweep) {
          for (const id of await standalone.duePending(new Date(), 100))
            await events.scheduleStandaloneSweep(id);
        }
        await credit.reconcileUnconfirmed(String(job.id));
      } else if (job.name === "purge") {
        await service.purgeExpiredIdempotency(new Date());
        await credit.purgeSlips();
      }
    },
    { ...options, concurrency: 1 },
  );
  try {
    await queue.setGlobalConcurrency(1);
    await queue.upsertJobScheduler(
      "feed",
      { every: config.TXN_FEED_INTERVAL_MS },
      { name: "feed" },
    );
    await queue.upsertJobScheduler(
      "credit",
      { every: config.TXN_FEED_INTERVAL_MS },
      { name: "credit" },
    );
    await queue.upsertJobScheduler("sweep", { every: 30_000 }, { name: "sweep" });
    await queue.upsertJobScheduler("purge", { every: 3_600_000 }, { name: "purge" });
  } catch (error) {
    await worker.close();
    await queue.close();
    throw error;
  }
  return {
    worker,
    queue,
    async close() {
      await worker.close();
      await queue.close();
    },
  };
}
