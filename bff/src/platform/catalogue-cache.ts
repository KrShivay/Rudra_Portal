import type { Redis } from "ioredis";
import type { z } from "zod";

const staleSeconds = 7 * 24 * 3600;

export function createCatalogueCache(redis: Redis, namespace: string, now = Date.now) {
  const inFlight = new Map<string, Promise<unknown>>();

  async function cached<T>(
    key: string,
    schema: z.ZodType<T>,
    ttl: number,
    load: () => Promise<T>,
  ): Promise<T> {
    const cacheKey = `cache:${namespace}:${key}`;
    const raw = await redis.get(cacheKey).catch(() => null);
    let entry: { value: T; freshUntil: number } | undefined;
    if (raw) {
      try {
        const stored = JSON.parse(raw) as { value?: unknown; freshUntil?: unknown };
        const parsed = schema.safeParse(stored.value);
        const { freshUntil } = stored;
        if (parsed.success && typeof freshUntil === "number")
          entry = { value: parsed.data, freshUntil };
      } catch {
        // Treat corrupt cache entries as a miss.
      }
    }
    if (entry && entry.freshUntil > now()) return entry.value;
    let refresh = inFlight.get(cacheKey) as Promise<T> | undefined;
    if (!refresh) {
      refresh = load()
        .then(async (value) => {
          await redis
            .set(
              cacheKey,
              JSON.stringify({ value, freshUntil: now() + ttl * 1000 }),
              "EX",
              ttl + staleSeconds,
            )
            .catch(() => {});
          return value;
        })
        .finally(() => inFlight.delete(cacheKey));
      inFlight.set(cacheKey, refresh);
    }
    try {
      return await refresh;
    } catch (error) {
      if (entry) return entry.value;
      throw error;
    }
  }

  return cached;
}
