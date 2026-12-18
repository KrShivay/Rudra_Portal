import {
  ONBOARDING_CONFIG_WRITE_LOCK,
  onboardingConfigChannel,
} from "@rd/server-kit/onboarding-config-server";
import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import type { Redis } from "ioredis";
import type { Database } from "../../platform/db.js";
import { auditLog, onboardingConfigs } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { onboardingConfigSchema, type OnboardingConfig } from "./config-schema.js";
import {
  defaultOnboardingConfig,
  defaultOnboardingConfigChecksum,
  onboardingConfigChecksum,
  SEED_ONBOARDING_CONFIG_VERSION,
} from "./default-config.js";

const ONBOARDING_CONFIG_CACHE_TTL_MS = 10_000;

export interface OnboardingConfigSnapshot {
  version: number;
  status: "draft" | "published" | "retired";
  config: OnboardingConfig;
  checksum: string;
  createdAt: Date;
  createdBy: string;
  publishedAt: Date | null;
}

function toSnapshot(row: typeof onboardingConfigs.$inferSelect): OnboardingConfigSnapshot {
  return {
    version: row.version,
    status: row.status as OnboardingConfigSnapshot["status"],
    config: row.body,
    checksum: row.checksum,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    publishedAt: row.publishedAt,
  };
}

export function createOnboardingConfigStore(options: {
  db?: Database["db"];
  redis?: Redis;
  deployEnv?: string;
  ttlMs?: number;
}) {
  const { db, redis, deployEnv = "development", ttlMs = ONBOARDING_CONFIG_CACHE_TTL_MS } = options;
  let publishedCache: { snapshot: OnboardingConfigSnapshot; expiresAt: number } | null = null;
  const byVersionCache = new Map<number, OnboardingConfigSnapshot>();
  let subscriber: Redis | null = null;

  const seedSnapshot = (): OnboardingConfigSnapshot => ({
    version: SEED_ONBOARDING_CONFIG_VERSION,
    status: "published",
    config: defaultOnboardingConfig,
    checksum: defaultOnboardingConfigChecksum,
    createdAt: new Date(0),
    createdBy: "system:seed",
    publishedAt: new Date(0),
  });

  const invalidate = () => {
    publishedCache = null;
  };

  async function ensureSeeded(): Promise<void> {
    if (!db) return;
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${ONBOARDING_CONFIG_WRITE_LOCK}, 0))`,
      );
      const existing = await tx
        .select({ id: onboardingConfigs.id })
        .from(onboardingConfigs)
        .limit(1);
      if (existing.length > 0) return;
      await tx
        .insert(onboardingConfigs)
        .values({
          version: SEED_ONBOARDING_CONFIG_VERSION,
          status: "published",
          body: defaultOnboardingConfig,
          checksum: defaultOnboardingConfigChecksum,
          createdBy: "system:seed",
          publishedAt: new Date(),
        })
        .onConflictDoNothing();
    });
  }

  async function getPublished(): Promise<OnboardingConfigSnapshot> {
    if (publishedCache && Date.now() < publishedCache.expiresAt) {
      return publishedCache.snapshot;
    }
    if (!db) {
      return seedSnapshot();
    }
    let [row] = await db
      .select()
      .from(onboardingConfigs)
      .where(eq(onboardingConfigs.status, "published"))
      .limit(1);
    if (!row) {
      await ensureSeeded();
      [row] = await db
        .select()
        .from(onboardingConfigs)
        .where(eq(onboardingConfigs.status, "published"))
        .limit(1);
    }
    if (!row) {
      throw new ApplicationError(503, "NOT_READY", "Onboarding configuration unavailable", {
        reason: "ONBOARDING_PUBLISHED_CONFIG_MISSING",
      });
    }
    const snapshot = toSnapshot(row);
    byVersionCache.set(snapshot.version, snapshot);
    publishedCache = { snapshot, expiresAt: Date.now() + ttlMs };
    return snapshot;
  }

  async function getByVersion(
    version: number | null | undefined,
  ): Promise<OnboardingConfigSnapshot> {
    const targetVersion = version ?? SEED_ONBOARDING_CONFIG_VERSION;
    const cached = byVersionCache.get(targetVersion);
    if (cached && (cached.status === "published" || cached.status === "retired")) {
      return cached;
    }
    if (!db) {
      if (targetVersion === SEED_ONBOARDING_CONFIG_VERSION) return seedSnapshot();
      throw new ApplicationError(503, "NOT_READY", "Onboarding database unavailable", {
        reason: "ONBOARDING_CONFIG_VERSION_DATABASE_MISSING",
      });
    }
    let [row] = await db
      .select()
      .from(onboardingConfigs)
      .where(eq(onboardingConfigs.version, targetVersion))
      .limit(1);
    if (!row && targetVersion === SEED_ONBOARDING_CONFIG_VERSION) {
      await ensureSeeded();
      [row] = await db
        .select()
        .from(onboardingConfigs)
        .where(eq(onboardingConfigs.version, targetVersion))
        .limit(1);
    }
    if (!row) {
      throw new ApplicationError(
        500,
        "ONBOARDING_CONFIG_MISSING",
        `Onboarding config version ${targetVersion} not found`,
        { reason: "ONBOARDING_CONFIG_VERSION_MISSING" },
      );
    }
    const snapshot = toSnapshot(row);
    if (snapshot.status === "published" || snapshot.status === "retired") {
      byVersionCache.set(snapshot.version, snapshot);
    }
    return snapshot;
  }

  async function publish(
    rawConfig: unknown,
    createdBy: string,
    requestId = `cli:${randomUUID()}`,
  ): Promise<OnboardingConfigSnapshot> {
    if (!db) {
      throw new ApplicationError(503, "NOT_READY", "Onboarding database unavailable", {
        reason: "ONBOARDING_CONFIG_PUBLISH_DATABASE_MISSING",
      });
    }
    const parsed = onboardingConfigSchema.parse(rawConfig);
    const checksum = onboardingConfigChecksum(parsed);

    const inserted = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${ONBOARDING_CONFIG_WRITE_LOCK}, 0))`,
      );
      const [previous] = await tx
        .select({ id: onboardingConfigs.id, version: onboardingConfigs.version })
        .from(onboardingConfigs)
        .where(eq(onboardingConfigs.status, "published"))
        .for("update");

      const [maxRow] = await tx
        .select({ maxVersion: sql<number>`coalesce(max(${onboardingConfigs.version}), 0)::int` })
        .from(onboardingConfigs);
      const nextVersion = Math.max(maxRow?.maxVersion ?? 0, previous?.version ?? 0) + 1;

      if (previous) {
        await tx
          .update(onboardingConfigs)
          .set({ status: "retired" })
          .where(eq(onboardingConfigs.id, previous.id));
      }

      const [row] = await tx
        .insert(onboardingConfigs)
        .values({
          version: nextVersion,
          status: "published",
          body: parsed,
          checksum,
          createdBy,
          publishedAt: new Date(),
        })
        .returning();

      await tx.insert(auditLog).values({
        action: "onboarding.config.published",
        target: String(nextVersion),
        requestId,
        meta: {
          version: nextVersion,
          previousVersion: previous?.version ?? null,
          checksum,
          createdBy,
        },
      });

      return row!;
    });

    const snapshot = toSnapshot(inserted);
    invalidate();
    byVersionCache.clear();
    byVersionCache.set(snapshot.version, snapshot);

    if (redis) {
      await redis
        .publish(onboardingConfigChannel(deployEnv), String(snapshot.version))
        .catch(() => {});
    }
    return snapshot;
  }

  async function listVersions(limit = 10): Promise<OnboardingConfigSnapshot[]> {
    if (!db) return [seedSnapshot()];
    const rows = await db
      .select()
      .from(onboardingConfigs)
      .orderBy(desc(onboardingConfigs.version))
      .limit(limit);
    return rows.map(toSnapshot);
  }

  async function startSubscriber(): Promise<void> {
    if (!redis || subscriber) return;
    const channel = onboardingConfigChannel(deployEnv);
    subscriber = redis.duplicate();
    subscriber.on("error", () => {});
    subscriber.on("message", (msgChannel) => {
      if (msgChannel === channel) invalidate();
    });
    if (subscriber.status === "wait") {
      await subscriber.connect();
    }
    await subscriber.subscribe(channel);
  }

  async function stopSubscriber(): Promise<void> {
    if (!subscriber) return;
    const sub = subscriber;
    subscriber = null;
    await sub.quit().catch(() => sub.disconnect());
  }

  return {
    ensureSeeded,
    getPublished,
    getByVersion,
    publish,
    listVersions,
    invalidate,
    startSubscriber,
    stopSubscriber,
  };
}

export type OnboardingConfigStore = ReturnType<typeof createOnboardingConfigStore>;
