import {
  matchesIfNoneMatch,
  parseSdkConfig,
  toPortalBrandConfig,
  type BrandConfig,
} from "@rd/server-kit/sdk-config";
import {
  parseSdkInvalidation,
  sdkInvalidationChannel,
} from "@rd/server-kit/sdk-config-invalidation";
import { and, eq, sql } from "drizzle-orm";
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { ZodError } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";

const CONFIG_CACHE_TTL_SECONDS = 300;
const BRAND_CACHE_KEY = (tenant: string) => `sdk:config:pub:brand:${tenant}`;

const sdkConfigs = pgTable(
  "sdk_configs",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text({ enum: ["brand", "journey"] }).notNull(),
    key: text().notNull(),
    version: integer().notNull(),
    status: text({ enum: ["draft", "published", "retired"] })
      .notNull()
      .default("draft"),
    body: jsonb().notNull(),
    checksum: text().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    check("sdk_configs_kind_check", sql`${t.kind} in ('brand','journey')`),
    check("sdk_configs_status_check", sql`${t.status} in ('draft','published','retired')`),
    uniqueIndex("sdk_configs_kind_key_version_idx").on(t.kind, t.key, t.version),
    uniqueIndex("sdk_configs_one_published_idx")
      .on(t.kind, t.key)
      .where(sql`${t.status} = 'published'`),
  ],
);

interface CachedBrandSnapshot {
  kind: "brand";
  key: string;
  version: number;
  status: "draft" | "published" | "retired";
  config: BrandConfig;
  checksum: string;
  publishedAt: string | null;
}

const adminBrandResponseSchema = z.object({
  palette: z.string(),
  overrides: z
    .object({
      light: z.record(z.string(), z.string()).optional(),
      dark: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
  colors: z
    .object({
      light: z.record(z.string(), z.string()),
      dark: z.record(z.string(), z.string()),
    })
    .optional(),
  chrome: z.object({
    surfaces: z.enum(["neutral", "tinted"]),
    navigation: z.enum(["neutral", "brand"]),
  }),
  typography: z.object({
    font: z.unknown(),
  }),
});

export async function registerPublicBrandRoute(
  app: FastifyInstance,
  deps: { db: Database["db"]; redis: Redis; tenant: string; deployEnv?: string },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const channel = sdkInvalidationChannel(deps.deployEnv ?? "development");

  if (typeof deps.redis.duplicate === "function") {
    const subscriber = deps.redis.duplicate();
    subscriber.on("error", () => {});
    subscriber.on("message", (msgChannel, raw) => {
      if (msgChannel !== channel) return;
      const event = parseSdkInvalidation(raw);
      if (event?.kind === "brand" && event.key === deps.tenant) {
        void deps.redis.del(BRAND_CACHE_KEY(deps.tenant)).catch(() => {});
      }
    });
    if (subscriber.status === "wait") {
      await subscriber.connect();
    }
    await subscriber.subscribe(channel);
    app.addHook("onClose", async () => {
      await subscriber.unsubscribe(channel).catch(() => {});
      await subscriber.quit().catch(() => {
        subscriber.disconnect();
      });
    });
  }

  function parseBrandBody(body: unknown, version: number): BrandConfig {
    try {
      const parsed = parseSdkConfig(body);
      if (parsed.kind !== "brand") {
        throw new Error(`Expected kind brand, got ${parsed.kind}`);
      }
      return parsed;
    } catch (error) {
      const issues =
        error instanceof ZodError
          ? error.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code }))
          : [];
      app.log.error({ tenant: deps.tenant, version, issues }, "Corrupt published brand config row");
      throw new ApplicationError(
        503,
        "BRAND_CONFIG_CORRUPT",
        "Brand configuration is invalid",
        undefined,
        { reason: "ADMIN_BRAND_CONFIG_CORRUPT" },
      );
    }
  }

  async function getPublishedBrand(): Promise<{ config: BrandConfig; checksum: string }> {
    const cacheKey = BRAND_CACHE_KEY(deps.tenant);
    const cachedRaw = await deps.redis.get(cacheKey);
    if (cachedRaw) {
      try {
        const cached = JSON.parse(cachedRaw) as CachedBrandSnapshot;
        if (cached.kind === "brand" && cached.checksum && cached.config) {
          return {
            config: parseBrandBody(cached.config, cached.version ?? 1),
            checksum: cached.checksum,
          };
        }
      } catch {
        await deps.redis.del(cacheKey);
      }
    }

    const [row] = await deps.db
      .select({
        kind: sdkConfigs.kind,
        key: sdkConfigs.key,
        version: sdkConfigs.version,
        status: sdkConfigs.status,
        body: sdkConfigs.body,
        checksum: sdkConfigs.checksum,
        publishedAt: sdkConfigs.publishedAt,
      })
      .from(sdkConfigs)
      .where(
        and(
          eq(sdkConfigs.kind, "brand"),
          eq(sdkConfigs.key, deps.tenant),
          eq(sdkConfigs.status, "published"),
        ),
      )
      .limit(1);

    if (!row) {
      throw new ApplicationError(
        404,
        "BRAND_NOT_FOUND",
        "Brand configuration not found",
        undefined,
        {
          reason: "ADMIN_BRAND_NOT_FOUND",
        },
      );
    }

    const config = parseBrandBody(row.body, row.version);
    const snapshot: CachedBrandSnapshot = {
      kind: "brand",
      key: row.key,
      version: row.version,
      status: row.status,
      config,
      checksum: row.checksum,
      publishedAt:
        row.publishedAt instanceof Date ? row.publishedAt.toISOString() : (row.publishedAt ?? null),
    };
    await deps.redis.set(cacheKey, JSON.stringify(snapshot), "EX", CONFIG_CACHE_TTL_SECONDS);
    return { config, checksum: row.checksum };
  }

  api.get(
    "/brand",
    {
      config: { rateLimit: { max: 120, timeWindow: 60_000 } },
      schema: {
        operationId: "getPublicBrandConfig",
        description: "Public published tenant brand configuration for admin and KYC web portals.",
        security: [],
        response: {
          200: adminBrandResponseSchema,
          304: z.undefined(),
          404: problemSchema,
          429: problemSchema,
          503: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const snapshot = await getPublishedBrand();
      const strongEtag = `"${snapshot.checksum}"`;
      reply.header("ETag", strongEtag);
      reply.header("Cache-Control", "no-cache");
      if (matchesIfNoneMatch(request.headers["if-none-match"], snapshot.checksum)) {
        return reply.code(304).send();
      }
      return reply.code(200).send(toPortalBrandConfig(snapshot.config));
    },
  );
}
