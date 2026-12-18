import {
  parseSdkConfig,
  type BrandConfig,
  type JourneyConfig,
  type SdkConfig,
} from "@rd/server-kit/sdk-config";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { Redis } from "ioredis";
import { ZodError } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { sdkConfigs } from "./schema.js";

const CONFIG_CACHE_TTL_SECONDS = 300;

export interface SdkConfigSnapshot<T extends SdkConfig = SdkConfig> {
  kind: "brand" | "journey";
  key: string;
  version: number;
  status: "draft" | "published" | "retired";
  config: T;
  checksum: string;
  publishedAt: string | null;
}

export interface SdkConfigStore {
  getPublishedBrand(tenant: string): Promise<SdkConfigSnapshot<BrandConfig>>;
  listPublishedJourneys(allowedIds: string[]): Promise<Array<SdkConfigSnapshot<JourneyConfig>>>;
  getPublishedJourney(id: string): Promise<SdkConfigSnapshot<JourneyConfig>>;
  invalidate(kind: "brand" | "journey", key: string): Promise<void>;
}

export function createSdkConfigStore(options: {
  db?: Database["db"];
  redis: Redis;
  logger: FastifyBaseLogger;
  ttlSeconds?: number;
}): SdkConfigStore {
  const { db, redis, logger, ttlSeconds = CONFIG_CACHE_TTL_SECONDS } = options;

  const cacheKey = (kind: "brand" | "journey", key: string) => `sdk:config:pub:${kind}:${key}`;

  function validateRow<T extends SdkConfig>(
    kind: "brand" | "journey",
    key: string,
    row: {
      kind: string;
      key: string;
      version: number;
      status: "draft" | "published" | "retired";
      body: unknown;
      checksum: string;
      publishedAt: Date | string | null;
    },
  ): SdkConfigSnapshot<T> {
    try {
      const parsed = parseSdkConfig(row.body);
      if (parsed.kind !== kind) {
        throw new Error(`Expected kind ${kind}, got ${parsed.kind}`);
      }
      return {
        kind,
        key: row.key,
        version: row.version,
        status: row.status,
        config: parsed as T,
        checksum: row.checksum,
        publishedAt:
          row.publishedAt instanceof Date
            ? row.publishedAt.toISOString()
            : (row.publishedAt ?? null),
      };
    } catch (error) {
      const issues =
        error instanceof ZodError
          ? error.issues.map((issue) => ({
              path: issue.path.join("."),
              code: issue.code,
            }))
          : [];
      logger.error({ kind, key, version: row.version, issues }, "Corrupt SDK config row");
      throw new ApplicationError(503, "SDK_CONFIG_CORRUPT", "SDK configuration is invalid", {
        reason: "SDK_CONFIG_ROW_INVALID",
      });
    }
  }

  async function readCached<T extends SdkConfig>(
    kind: "brand" | "journey",
    key: string,
  ): Promise<SdkConfigSnapshot<T> | null> {
    const raw = await redis.get(cacheKey(kind, key));
    if (!raw) return null;
    try {
      const cached = JSON.parse(raw) as SdkConfigSnapshot<T>;
      return validateRow<T>(kind, key, {
        kind: cached.kind,
        key: cached.key,
        version: cached.version,
        status: cached.status,
        body: cached.config,
        checksum: cached.checksum,
        publishedAt: cached.publishedAt,
      });
    } catch {
      await redis.del(cacheKey(kind, key));
      return null;
    }
  }

  async function writeCached(snapshot: SdkConfigSnapshot): Promise<void> {
    await redis.set(
      cacheKey(snapshot.kind, snapshot.key),
      JSON.stringify(snapshot),
      "EX",
      ttlSeconds,
    );
  }

  async function getPublishedBrand(tenant: string): Promise<SdkConfigSnapshot<BrandConfig>> {
    const hit = await readCached<BrandConfig>("brand", tenant);
    if (hit) return hit;

    if (!db) {
      throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
        reason: "SDK_BRAND_CONFIG_DATABASE_MISSING",
      });
    }

    const [row] = await db
      .select()
      .from(sdkConfigs)
      .where(
        and(
          eq(sdkConfigs.kind, "brand"),
          eq(sdkConfigs.key, tenant),
          eq(sdkConfigs.status, "published"),
        ),
      )
      .limit(1);

    if (!row) {
      throw new ApplicationError(404, "SDK_BRAND_NOT_FOUND", "Brand configuration not found", {
        reason: "SDK_CONFIG_BRAND_MISSING",
      });
    }

    const snapshot = validateRow<BrandConfig>("brand", tenant, row);
    await writeCached(snapshot);
    return snapshot;
  }

  async function getPublishedJourney(id: string): Promise<SdkConfigSnapshot<JourneyConfig>> {
    const hit = await readCached<JourneyConfig>("journey", id);
    if (hit) return hit;

    if (!db) {
      throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
        reason: "SDK_JOURNEY_CONFIG_DATABASE_MISSING",
      });
    }

    const [row] = await db
      .select()
      .from(sdkConfigs)
      .where(
        and(
          eq(sdkConfigs.kind, "journey"),
          eq(sdkConfigs.key, id),
          eq(sdkConfigs.status, "published"),
        ),
      )
      .limit(1);

    if (!row) {
      throw new ApplicationError(404, "SDK_JOURNEY_NOT_FOUND", "Journey configuration not found", {
        reason: "SDK_CONFIG_JOURNEY_MISSING",
      });
    }

    const snapshot = validateRow<JourneyConfig>("journey", id, row);
    await writeCached(snapshot);
    return snapshot;
  }

  async function listPublishedJourneys(
    allowedIds: string[],
  ): Promise<Array<SdkConfigSnapshot<JourneyConfig>>> {
    if (allowedIds.length === 0) return [];
    if (!db) {
      throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
        reason: "SDK_JOURNEYS_LIST_DATABASE_MISSING",
      });
    }

    const rows = await db
      .select()
      .from(sdkConfigs)
      .where(
        and(
          eq(sdkConfigs.kind, "journey"),
          eq(sdkConfigs.status, "published"),
          inArray(sdkConfigs.key, allowedIds),
        ),
      );

    const snapshots: Array<SdkConfigSnapshot<JourneyConfig>> = [];
    for (const row of rows) {
      const snapshot = validateRow<JourneyConfig>("journey", row.key, row);
      await writeCached(snapshot);
      snapshots.push(snapshot);
    }
    return snapshots;
  }

  async function invalidate(kind: "brand" | "journey", key: string) {
    await redis.del(cacheKey(kind, key));
  }

  return {
    getPublishedBrand,
    listPublishedJourneys,
    getPublishedJourney,
    invalidate,
  };
}
