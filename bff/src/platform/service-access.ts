import { and, eq } from "drizzle-orm";
import type { Redis } from "ioredis";
import type { Database } from "./db.js";
import { entitlements, serviceCatalogue } from "./db-schema.js";
import { ApplicationError } from "./errors.js";
import { createIdempotencyStore, normalizeIdempotencyKey } from "./idempotency.js";

export type ServiceCode =
  | "recharge"
  | "bbps"
  | "bc"
  | "settlement"
  | "aeps"
  | "upi"
  | "pg"
  | "insurance"
  | "cms"
  | "network";

// Longest a switched-off service stays open if an invalidation message is lost.
const CACHE_TTL_MS = 30_000;

function serviceAccessInvalidationChannel(deployEnv = "local"): string {
  return `rd:${deployEnv}:service-access:invalidated`;
}

export interface ServiceCatalogueStore {
  isEnabled(serviceCode: ServiceCode): Promise<boolean>;
  startInvalidationListener(): Promise<() => Promise<void>>;
}

export function createServiceCatalogueStore(
  db: Database["db"] | undefined,
  redis: { duplicate?: () => Redis },
  deployEnv: string,
  now: () => number = Date.now,
): ServiceCatalogueStore {
  let memoryCache: { value: Record<string, boolean>; expiresAt: number } | undefined;
  let generation = 0;

  async function loadFromDb(): Promise<Record<string, boolean>> {
    if (!db) return {};
    const rows = await db
      .select({ code: serviceCatalogue.code, enabled: serviceCatalogue.enabled })
      .from(serviceCatalogue);
    const map: Record<string, boolean> = {};
    for (const row of rows) map[row.code] = row.enabled;
    return map;
  }

  async function getAll(): Promise<Record<string, boolean> | undefined> {
    if (!db) return undefined;
    const current = now();
    if (memoryCache && memoryCache.expiresAt > current) {
      return memoryCache.value;
    }
    const startGen = generation;
    const value = await loadFromDb();
    if (generation === startGen) {
      memoryCache = { value, expiresAt: current + CACHE_TTL_MS };
    }
    return value;
  }

  async function isEnabled(serviceCode: ServiceCode): Promise<boolean> {
    const all = await getAll();
    if (!all) return true;
    return all[serviceCode] === true;
  }

  function invalidate(): void {
    generation += 1;
    memoryCache = undefined;
  }

  async function startInvalidationListener(): Promise<() => Promise<void>> {
    if (typeof redis.duplicate !== "function") return async () => {};
    const sub = redis.duplicate();
    sub.on("error", () => {});
    const channel = serviceAccessInvalidationChannel(deployEnv);
    sub.on("message", (msgChannel) => {
      if (msgChannel === channel) invalidate();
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
    sub.on("close", () => {
      if (!stopped) scheduleRetry();
    });

    void connectAndSubscribe();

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

  return { isEnabled, startInvalidationListener };
}

export async function assertServiceEnabled(
  reason: string,
  options: {
    serviceCode: ServiceCode;
    agentId: string;
    catalogue?: ServiceCatalogueStore;
    entitlements?: readonly { serviceCode: string; enabled: boolean }[];
    db?: Database["db"];
    idempotency?: { idem: ReturnType<typeof createIdempotencyStore>; key: string | undefined };
  },
): Promise<void> {
  if (options.idempotency?.key) {
    const existing = await options.idempotency.idem.find(
      options.agentId,
      normalizeIdempotencyKey(options.idempotency.key),
    );
    if (existing) return;
  }

  let entitled = true;
  if (options.catalogue) {
    entitled = await options.catalogue.isEnabled(options.serviceCode);
  }

  if (entitled) {
    if (options.entitlements) {
      entitled = options.entitlements.some(
        (item) => item.enabled && item.serviceCode === options.serviceCode,
      );
    } else if (options.db) {
      const [row] = await options.db
        .select({ enabled: entitlements.enabled })
        .from(entitlements)
        .where(
          and(
            eq(entitlements.agentId, options.agentId),
            eq(entitlements.serviceCode, options.serviceCode),
          ),
        )
        .limit(1);
      entitled = Boolean(row?.enabled);
    }
  }

  if (!entitled) {
    throw new ApplicationError(403, "SERVICE_NOT_ENABLED", "Service not enabled", { reason });
  }
}
