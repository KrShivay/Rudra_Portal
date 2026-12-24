import { createHash } from "node:crypto";
import { matchesIfNoneMatch, parseSdkConfig } from "@rd/server-kit/sdk-config";
import {
  parseSdkInvalidation,
  sdkInvalidationChannel,
} from "@rd/server-kit/sdk-config-invalidation";
import { and, eq } from "drizzle-orm";
import { jsonb, pgTable, text } from "drizzle-orm/pg-core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { i18nLocales, i18nPacks } from "./schema.js";

const CACHE_TTL_SECONDS = 300;
const ENABLED_LOCALES_CACHE_KEY = "admin:i18n:pub:locales:enabled";
const PACK_CACHE_KEY = (namespace: string, locale: string) =>
  `admin:i18n:pub:pack:${namespace}:${locale}`;

const sdkConfigs = pgTable("sdk_configs", {
  kind: text().notNull(),
  key: text().notNull(),
  status: text().notNull(),
  body: jsonb().notNull(),
});

const publicI18nErrors = {
  400: problemSchema,
  404: problemSchema,
  429: problemSchema,
  503: problemSchema,
} as const;

const publicLocaleDescriptorSchema = z.object({
  tag: z.string(),
  englishName: z.string(),
  nativeName: z.string(),
  script: z.string(),
  direction: z.enum(["ltr", "rtl"]),
  fallbackChain: z.array(z.string()),
  status: z.literal("enabled"),
});

const publicMessagePackResponseSchema = z.object({
  namespace: z.string(),
  locale: z.string(),
  version: z.number().int().positive(),
  messages: z.record(z.string(), z.string()),
});

const packParamsSchema = z.object({
  locale: z
    .string()
    .trim()
    .min(2)
    .max(35)
    .regex(/^[A-Za-z0-9-]+$/),
});

const packQuerySchema = z.object({
  ns: z.string().trim().max(200).optional(),
});

type PublicLocaleDescriptor = z.infer<typeof publicLocaleDescriptorSchema>;

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function sendWithEtag(
  request: FastifyRequest,
  reply: FastifyReply,
  etagValue: string,
  body: unknown,
) {
  reply.header("ETag", `"${etagValue}"`);
  reply.header("Cache-Control", "no-cache");
  if (matchesIfNoneMatch(request.headers["if-none-match"], etagValue)) {
    return reply.code(304).send();
  }
  return reply.code(200).send(body);
}

export async function registerSurfaceI18nRoutes(
  app: FastifyInstance,
  deps: { db: Database["db"]; redis: Redis; tenant: string; deployEnv?: string },
  options: {
    namespace: "admin" | "kyc";
    operationPrefix: string;
    descriptionLabel: string;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const channel = sdkInvalidationChannel(deps.deployEnv ?? "development");

  if (typeof deps.redis.duplicate === "function") {
    const subscriber = deps.redis.duplicate();
    subscriber.on("error", () => {});
    subscriber.on("message", (msgChannel, raw) => {
      if (msgChannel !== channel) return;
      const event = parseSdkInvalidation(raw);
      if (!event) return;
      if (event.kind === "i18n-locale") {
        void deps.redis.del(ENABLED_LOCALES_CACHE_KEY).catch(() => {});
        void deps.redis.del(PACK_CACHE_KEY(options.namespace, event.locale)).catch(() => {});
      } else if (event.kind === "i18n-pack" && event.namespace === options.namespace) {
        void deps.redis.del(PACK_CACHE_KEY(options.namespace, event.locale)).catch(() => {});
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

  async function listEnabledLocales(): Promise<PublicLocaleDescriptor[]> {
    const cached = await deps.redis.get(ENABLED_LOCALES_CACHE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as PublicLocaleDescriptor[];
        if (Array.isArray(parsed)) return parsed;
      } catch {
        await deps.redis.del(ENABLED_LOCALES_CACHE_KEY);
      }
    }

    const rows = await deps.db
      .select({
        tag: i18nLocales.tag,
        englishName: i18nLocales.englishName,
        nativeName: i18nLocales.nativeName,
        script: i18nLocales.script,
        direction: i18nLocales.direction,
        fallbackChain: i18nLocales.fallbackChain,
      })
      .from(i18nLocales)
      .where(eq(i18nLocales.status, "enabled"));

    const locales: PublicLocaleDescriptor[] = rows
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

    await deps.redis.set(
      ENABLED_LOCALES_CACHE_KEY,
      JSON.stringify(locales),
      "EX",
      CACHE_TTL_SECONDS,
    );
    return locales;
  }

  async function getBrandEnabledTags(): Promise<string[] | null> {
    const [row] = await deps.db
      .select({ body: sdkConfigs.body })
      .from(sdkConfigs)
      .where(
        and(
          eq(sdkConfigs.kind, "brand"),
          eq(sdkConfigs.key, deps.tenant),
          eq(sdkConfigs.status, "published"),
        ),
      )
      .limit(1);
    if (!row) return null;
    try {
      const parsed = parseSdkConfig(row.body);
      return parsed.kind === "brand" ? parsed.locales.enabled : null;
    } catch {
      return null;
    }
  }

  async function getPublishedPack(locale: string) {
    const key = PACK_CACHE_KEY(options.namespace, locale);
    const cached = await deps.redis.get(key);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as {
          namespace: string;
          locale: string;
          version: number;
          messages: Record<string, string>;
          checksum: string;
        };
        if (parsed && typeof parsed.checksum === "string" && parsed.messages) {
          return parsed;
        }
      } catch {
        await deps.redis.del(key);
      }
    }

    const [localeRow] = await deps.db
      .select({ tag: i18nLocales.tag, status: i18nLocales.status })
      .from(i18nLocales)
      .where(eq(i18nLocales.tag, locale))
      .limit(1);

    if (!localeRow || localeRow.status !== "enabled") {
      if (options.namespace === "admin") {
        throw new ApplicationError(404, "NOT_FOUND", "Locale is not available", undefined, {
          reason: "ADMIN_PUBLIC_I18N_LOCALE_UNAVAILABLE",
        });
      }
      throw new ApplicationError(404, "NOT_FOUND", "Locale is not available", undefined, {
        reason: "KYC_I18N_LOCALE_UNAVAILABLE",
      });
    }

    const [packRow] = await deps.db
      .select({
        namespace: i18nPacks.namespace,
        locale: i18nPacks.locale,
        version: i18nPacks.version,
        body: i18nPacks.body,
        checksum: i18nPacks.checksum,
      })
      .from(i18nPacks)
      .where(
        and(
          eq(i18nPacks.namespace, options.namespace),
          eq(i18nPacks.locale, locale),
          eq(i18nPacks.status, "published"),
        ),
      )
      .limit(1);

    if (!packRow) {
      if (options.namespace === "admin") {
        throw new ApplicationError(
          404,
          "NOT_FOUND",
          "Published language pack not found",
          undefined,
          { reason: "ADMIN_PUBLIC_I18N_PACK_NOT_FOUND" },
        );
      }
      throw new ApplicationError(404, "NOT_FOUND", "Published language pack not found", undefined, {
        reason: "KYC_I18N_PACK_NOT_FOUND",
      });
    }

    const result = {
      namespace: packRow.namespace,
      locale: packRow.locale,
      version: packRow.version,
      messages: packRow.body ?? {},
      checksum: packRow.checksum,
    };
    await deps.redis.set(key, JSON.stringify(result), "EX", CACHE_TTL_SECONDS);
    return result;
  }

  api.get(
    "/locales",
    {
      schema: {
        operationId: `list${options.operationPrefix}Locales`,
        description: `Public list of enabled ${options.descriptionLabel} locales.`,
        security: [],
        response: {
          200: z.array(publicLocaleDescriptorSchema),
          304: z.undefined(),
          ...publicI18nErrors,
        },
      },
    },
    async (request, reply) => {
      const [enabled, brandTags] = await Promise.all([
        listEnabledLocales(),
        getBrandEnabledTags(),
      ]);
      const filtered = brandTags
        ? enabled.filter((item) => new Set(brandTags).has(item.tag))
        : enabled;
      const etag = sha256Hex(JSON.stringify(filtered));
      return sendWithEtag(request, reply, etag, filtered);
    },
  );

  api.get(
    "/packs/:locale",
    {
      schema: {
        operationId: `get${options.operationPrefix}Pack`,
        description: `Public published ${options.descriptionLabel} language pack (${options.namespace} namespace only).`,
        security: [],
        params: packParamsSchema,
        querystring: packQuerySchema,
        response: {
          200: publicMessagePackResponseSchema,
          304: z.undefined(),
          ...publicI18nErrors,
        },
      },
    },
    async (request, reply) => {
      if (request.query.ns !== undefined && request.query.ns !== options.namespace) {
        if (options.namespace === "admin") {
          throw new ApplicationError(
            404,
            "NOT_FOUND",
            "Language pack namespace is not available",
            undefined,
            { reason: "ADMIN_PUBLIC_I18N_NAMESPACE_NOT_FOUND" },
          );
        }
        throw new ApplicationError(
          404,
          "NOT_FOUND",
          "Language pack namespace is not available",
          undefined,
          { reason: "KYC_I18N_NAMESPACE_NOT_FOUND" },
        );
      }
      const pack = await getPublishedPack(request.params.locale);
      return sendWithEtag(request, reply, pack.checksum, {
        namespace: pack.namespace,
        locale: pack.locale,
        version: pack.version,
        messages: pack.messages,
      });
    },
  );
}
