import { createHash, randomUUID } from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import type { Redis } from "ioredis";
import { aepsIdempotencyDetails } from "../core/contract/schemas.js";
import type { Database } from "./db.js";
import {
  recordLockContention,
  recordRedisSideEffectFailure,
  type RedisEffectLogger,
} from "./redis-metrics.js";
import { idempotencyKeys } from "./db-schema.js";

function canonical(value: unknown): string | undefined {
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v) ?? "null").join(",")}]`;
  if (value && typeof value === "object") {
    if ("toJSON" in value && typeof value.toJSON === "function") return canonical(value.toJSON());
    return `{${Object.keys(value)
      .sort()
      .flatMap((key) => {
        const item = canonical((value as Record<string, unknown>)[key]);
        return item === undefined ? [] : [`${JSON.stringify(key)}:${item}`];
      })
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function normalizeIdempotencyKey(key: string): string {
  return key.trim().toLowerCase();
}

export function requestHash(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "service" in value &&
    value.service === "aeps" &&
    "details" in value &&
    typeof value.details === "object" &&
    value.details !== null
  ) {
    value = { ...value, details: aepsIdempotencyDetails(value.details as Record<string, unknown>) };
  }
  const encoded = canonical(value);
  if (encoded === undefined) throw new TypeError("Value is not JSON serializable");
  return createHash("sha256").update(encoded).digest("hex");
}

type DbTransaction = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
export function createIdempotencyStore(
  database: Database,
  redis: Redis,
  lockMs: number,
  logger?: RedisEffectLogger,
) {
  const keyFor = (agentId: string, key: string) => `idem:${agentId}:${key}`;
  return {
    async acquire(agentId: string, key: string) {
      const token = randomUUID();
      if ((await redis.set(keyFor(agentId, key), token, "PX", lockMs, "NX")) === "OK") return token;
      recordLockContention(redis);
      return null;
    },
    async release(agentId: string, key: string, token: string) {
      try {
        await redis.eval(
          "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
          1,
          keyFor(agentId, key),
          token,
        );
      } catch {
        // The token expires on its own. Cleanup must preserve the result or original error.
        recordRedisSideEffectFailure(redis, "idempotency_release", logger);
      }
    },
    async find(agentId: string, key: string, db: Database["db"] | DbTransaction = database.db) {
      return (
        (
          await db
            .select()
            .from(idempotencyKeys)
            .where(and(eq(idempotencyKeys.agentId, agentId), eq(idempotencyKeys.key, key)))
            .limit(1)
        )[0] ?? null
      );
    },
    async insert(tx: DbTransaction, record: typeof idempotencyKeys.$inferInsert) {
      await tx.insert(idempotencyKeys).values(record);
    },
    async complete(agentId: string, key: string, resourceId: string, responseEnc: string) {
      await database.db
        .update(idempotencyKeys)
        .set({ responseEnc })
        .where(
          and(
            eq(idempotencyKeys.agentId, agentId),
            eq(idempotencyKeys.key, key),
            eq(idempotencyKeys.resourceId, resourceId),
          ),
        );
    },
    async delete(agentId: string, key: string) {
      await database.db
        .delete(idempotencyKeys)
        .where(and(eq(idempotencyKeys.agentId, agentId), eq(idempotencyKeys.key, key)));
    },
    async purgeExpired(now: Date) {
      return (
        await database.db
          .delete(idempotencyKeys)
          .where(lte(idempotencyKeys.expiresAt, now))
          .returning({ key: idempotencyKeys.key })
      ).length;
    },
  };
}
