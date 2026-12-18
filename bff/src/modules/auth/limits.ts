import { createHash } from "node:crypto";
import type { Redis } from "ioredis";
import { ApplicationError } from "../../platform/errors.js";

type Scope = { name: string; value: string; max: number };

export function createFailureLimiter(redis: Redis, seconds: number) {
  const key = (scope: Scope) =>
    `rl:failure:${scope.name}:${createHash("sha256").update(scope.value).digest("hex")}`;
  return {
    async check(scopes: Scope[]) {
      for (const scope of scopes)
        if (Number(await redis.get(key(scope))) >= scope.max)
          throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
            reason: "AUTH_FAILURE_QUOTA_EXCEEDED",
          });
    },
    async record(scopes: Scope[]) {
      for (const scope of scopes)
        await redis.eval(
          `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`,
          1,
          key(scope),
          seconds,
        );
    },
  };
}
