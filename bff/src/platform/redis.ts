import { Redis } from "ioredis";
import type { Config } from "./config.js";

export const redisPrefix = (config: Config) => `bff:${config.DEPLOY_ENV}:`;

export function createRedis(config: Config) {
  const redis = new Redis(config.REDIS_URL, {
    keyPrefix: redisPrefix(config),
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: config.REDIS_COMMAND_TIMEOUT_MS,
    commandTimeout: config.REDIS_COMMAND_TIMEOUT_MS,
  });
  // ioredis otherwise prints connection errors with infrastructure details.
  redis.on("error", () => {});
  return redis;
}
