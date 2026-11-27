import { Redis } from "ioredis";
import type { Config } from "./config.js";

export const redisPrefix = "admin:";

export function createRedis(config: Config) {
  const redis = new Redis(config.REDIS_URL, {
    keyPrefix: redisPrefix,
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 1000,
    commandTimeout: 1000,
  });
  // ioredis otherwise prints connection errors with infrastructure details.
  redis.on("error", () => {});
  return redis;
}
