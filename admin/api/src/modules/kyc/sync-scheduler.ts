import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { Redis } from "ioredis";
import { ApplicationError } from "../../platform/errors.js";

const lockKey = "kyc:sync:lock";
const recentKey = "kyc:sync:recent";
const releaseLockScript =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

export type SyncResult = { syncPending: boolean; pages: number };

/**
 * Runs periodic KYC review syncs across admin-api replicas, using a Redis mutex lock and
 * per-interval gate so only one instance syncs per tick.
 */
export function startKycSyncScheduler({
  intervalMs,
  redis,
  logger,
  sync,
}: {
  intervalMs: number;
  redis: Redis;
  logger: FastifyBaseLogger;
  sync: (requestId: string) => Promise<SyncResult>;
}) {
  if (intervalMs <= 0) {
    return {
      tick: async () => false,
      stop: async () => {},
    };
  }

  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<boolean> | undefined;

  async function runTick(): Promise<boolean> {
    if (stopped) return false;
    const token = randomUUID();
    const lockTtlMs = Math.max(30_000, intervalMs);
    const recentTtlMs = Math.max(1, Math.floor(intervalMs * 0.75));
    let lockAcquired = false;
    let synced = false;
    try {
      const acquired = await redis.set(lockKey, token, "PX", lockTtlMs, "NX");
      if (acquired !== "OK") {
        logger.debug("KYC background sync skipped; lock held");
        return false;
      }
      lockAcquired = true;
      const claimedTick = await redis.set(recentKey, "1", "PX", recentTtlMs, "NX");
      if (claimedTick !== "OK") {
        logger.debug("KYC background sync skipped; recent tick completed");
        return false;
      }
      const result = await sync(`kyc-sync-${randomUUID()}`);
      synced = true;
      logger.info(
        { pages: result.pages, syncPending: result.syncPending },
        "KYC background sync completed",
      );
      return true;
    } catch (error) {
      if (lockAcquired && !synced) {
        await redis.del(recentKey).catch(() => {});
      }
      const code = error instanceof ApplicationError ? error.code : "KYC_SYNC_FAILED";
      logger.warn({ code }, "KYC background sync failed");
      return false;
    } finally {
      if (lockAcquired) {
        await redis.eval(releaseLockScript, 1, lockKey, token).catch(() => {});
      }
    }
  }

  function scheduleNext() {
    if (stopped) return;
    timer = setTimeout(() => {
      if (stopped) return;
      inFlight = runTick().finally(() => {
        inFlight = undefined;
        scheduleNext();
      });
    }, intervalMs);
    timer.unref();
  }

  scheduleNext();

  return {
    tick: () => {
      inFlight ??= runTick().finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
    stop: async () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      await inFlight;
    },
  };
}
