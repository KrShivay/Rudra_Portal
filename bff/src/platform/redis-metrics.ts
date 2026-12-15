import type { Redis } from "ioredis";
import { Counter, Gauge, type Registry } from "prom-client";

const contention = new WeakMap<Redis, Counter>();
const sideEffects = new WeakMap<Redis, Counter<"operation">>();

type SideEffect =
  | "idempotency_release"
  | "transaction_publish"
  | "transaction_schedule"
  | "credit_publish"
  | "receipt_prepare";
export type RedisEffectLogger = { warn(obj: object, msg: string): void };

export function recordRedisSideEffectFailure(
  redis: Redis,
  operation: SideEffect,
  logger?: RedisEffectLogger,
) {
  sideEffects.get(redis)?.inc({ operation });
  logger?.warn({ operation }, "Redis side effect failed");
}

export function recordLockContention(redis: Redis) {
  contention.get(redis)?.inc();
}

export function createRedisMetrics(registry: Registry) {
  const registers = [registry];
  let appRedis: Redis | undefined;
  let memorySample: Promise<string | null> | undefined;
  const sampleMemory = () => {
    if (!memorySample) {
      memorySample = (
        appRedis?.status === "ready"
          ? appRedis.info("memory").catch(() => null)
          : Promise.resolve(null)
      ).finally(() => {
        memorySample = undefined;
      });
    }
    return memorySample;
  };
  for (const field of ["used_memory", "maxmemory"] as const) {
    new Gauge({
      name: `bff_redis_${field}_bytes`,
      help: `Redis ${field} in bytes from INFO memory`,
      registers,
      async collect() {
        const info = await sampleMemory();
        const value = info?.match(new RegExp(`^${field}:(\\d+)\\r?$`, "m"))?.[1];
        this.set(value === undefined ? NaN : Number(value));
      },
    });
  }
  const errors = new Counter({
    name: "bff_redis_command_errors_total",
    help: "Rejected Redis commands by connection role",
    labelNames: ["role"] as const,
    registers,
  });
  const locks = new Counter({
    name: "bff_idempotency_lock_contention_total",
    help: "Idempotency lock attempts rejected because a lock already exists",
    registers,
  });
  const effects = new Counter({
    name: "bff_redis_side_effect_failures_total",
    help: "Redis failures handled without discarding a money outcome",
    labelNames: ["operation"] as const,
    registers,
  });
  function observe(redis: Redis, role: "app" | "subscriber" | "queue" | "queue_metrics") {
    errors.inc({ role }, 0);
    const commands = new WeakSet<object>();
    const send = redis.sendCommand.bind(redis);
    redis.sendCommand = (command, stream) => {
      if (!commands.has(command)) {
        commands.add(command);
        void command.promise.catch(() => errors.inc({ role }));
      }
      return send(command, stream);
    };
    const duplicate = redis.duplicate.bind(redis);
    redis.duplicate = (options) => observe(duplicate(options), role);
    if (role === "app") {
      contention.set(redis, locks);
      sideEffects.set(redis, effects);
      appRedis = redis;
    }
    return redis;
  }
  return observe;
}
