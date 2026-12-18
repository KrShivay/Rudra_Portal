import { and, eq } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import type { Redis } from "ioredis";
import type { Database } from "../../../platform/db.js";
import { ApplicationError } from "../../../platform/errors.js";
import { sha256Hex } from "../auth.js";
import { i18nLocales, i18nPacks } from "../schema.js";

const I18N_CACHE_TTL_SECONDS = 300;
const ENABLED_LOCALES_CACHE_KEY = "sdk:i18n:locales:enabled";

export interface SdkLocaleDescriptor {
  tag: string;
  englishName: string;
  nativeName: string;
  script: string;
  direction: "ltr" | "rtl";
  fallbackChain: string[];
  status: "enabled";
}

interface SdkMessagePackResult {
  namespace: string;
  locale: string;
  version: number;
  messages: Record<string, string>;
  checksum: string;
}

export interface SdkI18nStore {
  getEnabledLocales(brandEnabledTags: readonly string[]): Promise<{
    locales: SdkLocaleDescriptor[];
    etag: string;
  }>;
  getPublishedPack(locale: string, namespaces?: readonly string[]): Promise<SdkMessagePackResult>;
  invalidateLocales(): Promise<void>;
  invalidatePack(locale: string): Promise<void>;
}

interface CachedPackRow {
  namespace: string;
  locale: string;
  version: number;
  body: Record<string, string>;
  checksum: string;
}

export function createSdkI18nStore(options: {
  db?: Database["db"];
  redis: Redis;
  logger: FastifyBaseLogger;
  ttlSeconds?: number;
}): SdkI18nStore {
  const { db, redis, logger, ttlSeconds = I18N_CACHE_TTL_SECONDS } = options;

  const packCacheKey = (locale: string) => `sdk:i18n:packs:pub:${locale}`;

  async function listAllEnabledLocales(): Promise<SdkLocaleDescriptor[]> {
    const cached = await redis.get(ENABLED_LOCALES_CACHE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as SdkLocaleDescriptor[];
        if (Array.isArray(parsed)) return parsed;
      } catch {
        await redis.del(ENABLED_LOCALES_CACHE_KEY);
      }
    }

    if (!db) {
      throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
        reason: "SDK_I18N_LOCALES_DATABASE_MISSING",
      });
    }

    const rows = await db
      .select({
        tag: i18nLocales.tag,
        englishName: i18nLocales.englishName,
        nativeName: i18nLocales.nativeName,
        script: i18nLocales.script,
        direction: i18nLocales.direction,
        fallbackChain: i18nLocales.fallbackChain,
        status: i18nLocales.status,
      })
      .from(i18nLocales)
      .where(eq(i18nLocales.status, "enabled"));

    const locales: SdkLocaleDescriptor[] = rows
      .map((r) => ({
        tag: r.tag,
        englishName: r.englishName,
        nativeName: r.nativeName,
        script: r.script,
        direction: r.direction,
        fallbackChain: r.fallbackChain,
        status: "enabled" as const,
      }))
      .sort((a, b) => a.tag.localeCompare(b.tag));

    await redis.set(ENABLED_LOCALES_CACHE_KEY, JSON.stringify(locales), "EX", ttlSeconds);
    return locales;
  }

  async function listPublishedPacksForLocale(locale: string): Promise<CachedPackRow[]> {
    const key = packCacheKey(locale);
    const cached = await redis.get(key);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as CachedPackRow[];
        if (Array.isArray(parsed)) return parsed;
      } catch {
        await redis.del(key);
      }
    }

    if (!db) {
      throw new ApplicationError(503, "NOT_READY", "SDK database unavailable", {
        reason: "SDK_I18N_PACKS_DATABASE_MISSING",
      });
    }

    const [localeRow] = await db
      .select({ tag: i18nLocales.tag, status: i18nLocales.status })
      .from(i18nLocales)
      .where(eq(i18nLocales.tag, locale))
      .limit(1);

    if (!localeRow || localeRow.status !== "enabled") {
      throw new ApplicationError(404, "NOT_FOUND", "Locale is not available", {
        reason: "SDK_I18N_LOCALE_UNAVAILABLE",
      });
    }

    const rows = await db
      .select({
        namespace: i18nPacks.namespace,
        locale: i18nPacks.locale,
        version: i18nPacks.version,
        body: i18nPacks.body,
        checksum: i18nPacks.checksum,
      })
      .from(i18nPacks)
      .where(and(eq(i18nPacks.locale, locale), eq(i18nPacks.status, "published")));

    const normalized: CachedPackRow[] = rows
      .map((r) => ({
        namespace: r.namespace,
        locale: r.locale,
        version: r.version,
        body: r.body ?? {},
        checksum: r.checksum,
      }))
      .sort((a, b) => a.namespace.localeCompare(b.namespace));

    await redis.set(key, JSON.stringify(normalized), "EX", ttlSeconds);
    return normalized;
  }

  async function getEnabledLocales(brandEnabledTags: readonly string[]) {
    const enabled = await listAllEnabledLocales();
    const allowed = new Set(brandEnabledTags);
    const filtered = enabled.filter((item) => allowed.has(item.tag));
    const etag = sha256Hex(JSON.stringify(filtered));
    return { locales: filtered, etag };
  }

  async function getPublishedPack(
    locale: string,
    namespaces?: readonly string[],
  ): Promise<SdkMessagePackResult> {
    const allPacks = await listPublishedPacksForLocale(locale);
    const requested = namespaces?.map((ns) => ns.trim()).filter(Boolean) ?? [];
    const selected =
      requested.length > 0
        ? allPacks.filter((pack) => requested.includes(pack.namespace))
        : allPacks;

    if (selected.length === 0) {
      logger.debug({ locale, namespaces: requested }, "No published i18n packs found");
      throw new ApplicationError(404, "NOT_FOUND", "Published language pack not found", {
        reason: "SDK_I18N_PUBLISHED_PACK_MISSING",
      });
    }

    const merged: Record<string, string> = {};
    let maxVersion = 1;
    for (const pack of selected) {
      Object.assign(merged, pack.body);
      if (pack.version > maxVersion) maxVersion = pack.version;
    }

    const namespaceLabel =
      requested.length === 1
        ? requested[0]!
        : selected.length === 1
          ? selected[0]!.namespace
          : requested.length > 1
            ? requested.join(",")
            : "*";

    const checksum =
      selected.length === 1
        ? selected[0]!.checksum
        : sha256Hex(
            JSON.stringify(
              selected.map((p) => ({
                namespace: p.namespace,
                version: p.version,
                checksum: p.checksum,
              })),
            ),
          );

    return {
      namespace: namespaceLabel,
      locale,
      version: maxVersion,
      messages: merged,
      checksum,
    };
  }

  async function invalidateLocales() {
    await redis.del(ENABLED_LOCALES_CACHE_KEY);
  }

  async function invalidatePack(locale: string) {
    await redis.del(packCacheKey(locale));
  }

  return {
    getEnabledLocales,
    getPublishedPack,
    invalidateLocales,
    invalidatePack,
  };
}
