import { eq } from "drizzle-orm";
import type { Redis } from "ioredis";
import type { Database } from "../db.js";
import { securitySettings } from "../db-schema.js";
import { defaultSecuritySettings, type SecuritySettings } from "./types.js";

const CACHE_TTL_MS = 30_000;
const REDIS_KEY = "cache:security-settings:v1";

function securitySettingsInvalidationChannel(deployEnv = "local"): string {
  return `rd:${deployEnv}:security-settings:invalidated`;
}

export interface SecuritySettingsStore {
  get(): Promise<SecuritySettings>;
  invalidate(): Promise<void>;
  startInvalidationListener(): Promise<() => Promise<void>>;
}

export function createSecuritySettingsStore(
  db: Database["db"] | undefined,
  redis: Pick<Redis, "get" | "set" | "del"> & { duplicate?: () => Redis },
  deployEnv: string,
  now: () => number = Date.now,
): SecuritySettingsStore {
  let memoryCache: { value: SecuritySettings; expiresAt: number } | undefined;
  let generation = 0;

  async function loadFromDb(): Promise<SecuritySettings> {
    if (!db) return { ...defaultSecuritySettings };
    const [row] = await db.select().from(securitySettings).where(eq(securitySettings.id, 1));
    if (!row) return { ...defaultSecuritySettings };
    return {
      integrityEnforcement: row.integrityEnforcement,
      integrityOnUnavailable: row.integrityOnUnavailable,
      integrityRequireLicensed: row.integrityRequireLicensed,
      locationMoneyMaxAccuracyM: row.locationMoneyMaxAccuracyM,
      locationMoneyMaxAgeS: row.locationMoneyMaxAgeS,
      locationMoneyMaxSpeedKmh: row.locationMoneyMaxSpeedKmh,
      locationMoneyMinTravelKm: row.locationMoneyMinTravelKm,
      locationMoneyBaselineResetH: row.locationMoneyBaselineResetH,
      locationMoneyAllowApproximate: row.locationMoneyAllowApproximate,
      locationMoneyIndiaBounds: row.locationMoneyIndiaBounds,
      singleSession: row.singleSession,
    };
  }

  async function get(): Promise<SecuritySettings> {
    const current = now();
    if (memoryCache && memoryCache.expiresAt > current) {
      return memoryCache.value;
    }
    const startGen = generation;
    const raw = await redis.get(REDIS_KEY).catch(() => null);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as SecuritySettings;
        if (generation === startGen) {
          memoryCache = { value: parsed, expiresAt: current + CACHE_TTL_MS };
        }
        return parsed;
      } catch {
        // Ignore corrupt cache entry and reload from DB.
      }
    }
    const value = await loadFromDb();
    if (generation === startGen) {
      memoryCache = { value, expiresAt: current + CACHE_TTL_MS };
      await redis.set(REDIS_KEY, JSON.stringify(value), "EX", 60).catch(() => {});
    }
    return value;
  }

  async function invalidate(): Promise<void> {
    generation += 1;
    memoryCache = undefined;
    await redis.del(REDIS_KEY).catch(() => {});
  }

  async function startInvalidationListener(): Promise<() => Promise<void>> {
    if (typeof redis.duplicate !== "function") return async () => {};
    const sub = redis.duplicate();
    sub.on("error", () => {});
    const channel = securitySettingsInvalidationChannel(deployEnv);
    sub.on("message", (msgChannel) => {
      if (msgChannel === channel) void invalidate();
    });

    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const scheduleRetry = () => {
      if (stopped || retryTimer) return;
      const delayMs = Math.min(1000 * 2 ** attempt, 30_000);
      attempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        void connectAndSubscribe();
      }, delayMs);
      retryTimer.unref?.();
    };

    const connectAndSubscribe = async () => {
      if (stopped) return;
      try {
        if (sub.status === "wait" || sub.status === "close" || sub.status === "end") {
          await sub.connect();
        }
        await sub.subscribe(channel);
        attempt = 0;
      } catch {
        scheduleRetry();
      }
    };

    sub.on("ready", () => {
      if (!stopped) {
        void sub.subscribe(channel).catch(() => scheduleRetry());
      }
    });

    await connectAndSubscribe();
    return async () => {
      stopped = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      await sub.unsubscribe(channel).catch(() => {});
      sub.disconnect();
    };
  }

  return { get, invalidate, startInvalidationListener };
}
