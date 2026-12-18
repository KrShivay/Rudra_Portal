import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { i18nLocales, i18nPacks } from "./schema.js";
import { packChecksum, validatePackAgainstEnglish } from "./validate.js";

type DB = Database["db"];
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type LocaleRow = typeof i18nLocales.$inferSelect;
type PackRow = typeof i18nPacks.$inferSelect;
type ActorContext = AuditContext & { actor: NonNullable<AuditContext["actor"]> };

const I18N_WRITE_LOCK = "admin:i18n:write";

function serializeLocale(row: LocaleRow, completenessPercent?: number) {
  return {
    tag: row.tag,
    englishName: row.englishName,
    nativeName: row.nativeName,
    script: row.script,
    direction: row.direction,
    fallbackChain: row.fallbackChain,
    minCompleteness: row.minCompleteness,
    status: row.status,
    ...(completenessPercent !== undefined ? { completenessPercent } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializePackSummary(row: PackRow) {
  return {
    id: row.id,
    namespace: row.namespace,
    locale: row.locale,
    version: row.version,
    status: row.status,
    checksum: row.checksum,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    publishedBy: row.publishedBy ?? null,
  };
}

function serializePackDetail(row: PackRow) {
  return {
    ...serializePackSummary(row),
    body: row.body,
  };
}

function notFound(reason: string, message: string): never {
  throw new ApplicationError(404, "NOT_FOUND", message, undefined, { reason });
}

function conflict(reason: string, message: string): never {
  throw new ApplicationError(409, "CONFLICT", message, undefined, { reason });
}

async function computeCompleteness(db: Pick<DB, "select">, locale: string) {
  const englishPacks = await db
    .select()
    .from(i18nPacks)
    .where(and(eq(i18nPacks.locale, "en"), eq(i18nPacks.status, "published")));

  const targetPacks =
    locale === "en"
      ? englishPacks
      : await db
          .select()
          .from(i18nPacks)
          .where(and(eq(i18nPacks.locale, locale), eq(i18nPacks.status, "published")));

  const targetByNs = new Map(targetPacks.map((p) => [p.namespace, p.body]));
  let totalEnglishKeys = 0;
  let totalTranslatedKeys = 0;

  const namespaces = englishPacks
    .slice()
    .sort((a, b) => a.namespace.localeCompare(b.namespace))
    .map((enPack) => {
      const enBody = enPack.body ?? {};
      const targetBody = targetByNs.get(enPack.namespace) ?? {};
      const enKeys = Object.keys(enBody).sort();
      const missingKeys = enKeys.filter(
        (k) => typeof targetBody[k] !== "string" || targetBody[k]!.trim().length === 0,
      );
      const translatedCount = enKeys.length - missingKeys.length;
      totalEnglishKeys += enKeys.length;
      totalTranslatedKeys += translatedCount;
      const completenessPercent =
        enKeys.length === 0 ? 100 : Math.floor((translatedCount / enKeys.length) * 100);
      return {
        namespace: enPack.namespace,
        totalKeys: enKeys.length,
        translatedKeys: translatedCount,
        completenessPercent,
        missingKeys,
      };
    });

  const overallCompletenessPercent =
    totalEnglishKeys === 0 ? 100 : Math.floor((totalTranslatedKeys / totalEnglishKeys) * 100);

  return {
    locale,
    completenessPercent: overallCompletenessPercent,
    totalKeys: totalEnglishKeys,
    translatedKeys: totalTranslatedKeys,
    namespaces,
  };
}

export function createI18nRepository(db: DB) {
  function write<T>(work: (tx: Tx) => Promise<T>) {
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${I18N_WRITE_LOCK}, 0))`);
      return work(tx);
    });
  }

  async function requireLocale(tx: Pick<DB, "select">, tag: string): Promise<LocaleRow> {
    const [row] = await tx.select().from(i18nLocales).where(eq(i18nLocales.tag, tag)).limit(1);
    if (!row) notFound("STAFF_I18N_LOCALE_TAG_UNKNOWN", `Locale "${tag}" not found`);
    return row;
  }

  async function requirePack(tx: Pick<DB, "select">, id: string): Promise<PackRow> {
    const [row] = await tx.select().from(i18nPacks).where(eq(i18nPacks.id, id)).limit(1);
    if (!row) notFound("STAFF_I18N_PACK_ID_UNKNOWN", "Language pack not found");
    return row;
  }

  async function getPublishedEnglishBody(
    tx: Pick<DB, "select">,
    namespace: string,
  ): Promise<Record<string, string> | null> {
    const [row] = await tx
      .select({ body: i18nPacks.body })
      .from(i18nPacks)
      .where(
        and(
          eq(i18nPacks.namespace, namespace),
          eq(i18nPacks.locale, "en"),
          eq(i18nPacks.status, "published"),
        ),
      )
      .limit(1);
    return row?.body ?? null;
  }

  return {
    async listLocales() {
      const rows = await db.select().from(i18nLocales).orderBy(i18nLocales.tag);
      const results = await Promise.all(
        rows.map(async (row) => {
          const stats = await computeCompleteness(db, row.tag);
          return serializeLocale(row, stats.completenessPercent);
        }),
      );
      return results;
    },

    async getLocale(tag: string) {
      const row = await requireLocale(db, tag);
      const stats = await computeCompleteness(db, tag);
      return serializeLocale(row, stats.completenessPercent);
    },

    createLocale(
      context: ActorContext,
      input: {
        tag: string;
        englishName: string;
        nativeName: string;
        script: string;
        direction: "ltr" | "rtl";
        fallbackChain: string[];
        minCompleteness: number;
      },
    ) {
      return write(async (tx) => {
        const [existing] = await tx
          .select({ tag: i18nLocales.tag })
          .from(i18nLocales)
          .where(eq(i18nLocales.tag, input.tag))
          .limit(1);
        if (existing)
          conflict("STAFF_I18N_LOCALE_TAG_ALREADY_EXISTS", `Locale "${input.tag}" already exists`);

        const [created] = await tx
          .insert(i18nLocales)
          .values({
            tag: input.tag,
            englishName: input.englishName,
            nativeName: input.nativeName,
            script: input.script,
            direction: input.direction,
            fallbackChain: input.fallbackChain,
            minCompleteness: input.minCompleteness,
            status: "draft",
          })
          .returning();

        await appendAudit(tx, context, "i18n.locale.create", input.tag);
        return serializeLocale(created!, 0);
      });
    },

    updateLocale(
      context: ActorContext,
      tag: string,
      patch: {
        englishName?: string;
        nativeName?: string;
        script?: string;
        direction?: "ltr" | "rtl";
        fallbackChain?: string[];
        minCompleteness?: number;
        status?: "draft" | "enabled" | "disabled";
      },
    ) {
      return write(async (tx) => {
        const current = await requireLocale(tx, tag);
        const nextMinCompleteness = patch.minCompleteness ?? current.minCompleteness;
        const stats = await computeCompleteness(tx, tag);

        if (patch.status === "enabled" && tag !== "en") {
          if (stats.completenessPercent < nextMinCompleteness) {
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              `Locale completeness (${stats.completenessPercent}%) is below minCompleteness (${nextMinCompleteness}%).`,
              undefined,
              { reason: "STAFF_I18N_LOCALE_COMPLETENESS_BELOW_THRESHOLD" },
            );
          }
        }

        const [updated] = await tx
          .update(i18nLocales)
          .set({
            ...(patch.englishName !== undefined ? { englishName: patch.englishName } : {}),
            ...(patch.nativeName !== undefined ? { nativeName: patch.nativeName } : {}),
            ...(patch.script !== undefined ? { script: patch.script } : {}),
            ...(patch.direction !== undefined ? { direction: patch.direction } : {}),
            ...(patch.fallbackChain !== undefined ? { fallbackChain: patch.fallbackChain } : {}),
            ...(patch.minCompleteness !== undefined
              ? { minCompleteness: patch.minCompleteness }
              : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            updatedAt: sql`now()`,
          })
          .where(eq(i18nLocales.tag, tag))
          .returning();

        const action =
          patch.status && patch.status !== current.status
            ? `i18n.locale.${patch.status}`
            : "i18n.locale.update";
        await appendAudit(tx, context, action, tag);
        return serializeLocale(updated!, stats.completenessPercent);
      });
    },

    async completeness(tag: string) {
      await requireLocale(db, tag);
      return computeCompleteness(db, tag);
    },

    async sideBySideExport(tag: string, namespace?: string) {
      await requireLocale(db, tag);
      const englishPacks = await db
        .select()
        .from(i18nPacks)
        .where(
          namespace
            ? and(
                eq(i18nPacks.locale, "en"),
                eq(i18nPacks.status, "published"),
                eq(i18nPacks.namespace, namespace),
              )
            : and(eq(i18nPacks.locale, "en"), eq(i18nPacks.status, "published")),
        );

      const targetPacks =
        tag === "en"
          ? englishPacks
          : await db
              .select()
              .from(i18nPacks)
              .where(
                namespace
                  ? and(
                      eq(i18nPacks.locale, tag),
                      eq(i18nPacks.status, "published"),
                      eq(i18nPacks.namespace, namespace),
                    )
                  : and(eq(i18nPacks.locale, tag), eq(i18nPacks.status, "published")),
              );

      const targetByNs = new Map(targetPacks.map((p) => [p.namespace, p.body]));
      const namespaces = englishPacks
        .slice()
        .sort((a, b) => a.namespace.localeCompare(b.namespace))
        .map((enPack) => {
          const enBody = enPack.body ?? {};
          const targetBody = targetByNs.get(enPack.namespace) ?? {};
          const entries = Object.keys(enBody)
            .sort()
            .map((key) => {
              const value = targetBody[key] ?? null;
              return {
                key,
                en: enBody[key]!,
                value,
                missing: !value || value.trim().length === 0,
              };
            });
          return { namespace: enPack.namespace, entries };
        });

      return { locale: tag, namespaces };
    },

    async listPacks(filters: {
      namespace?: string;
      locale?: string;
      status?: "draft" | "published" | "retired";
    }) {
      const conditions = [];
      if (filters.namespace) conditions.push(eq(i18nPacks.namespace, filters.namespace));
      if (filters.locale) conditions.push(eq(i18nPacks.locale, filters.locale));
      if (filters.status) conditions.push(eq(i18nPacks.status, filters.status));

      const rows = await db
        .select()
        .from(i18nPacks)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(i18nPacks.namespace, i18nPacks.locale, desc(i18nPacks.version));

      return rows.map(serializePackSummary);
    },

    async getPack(id: string) {
      const row = await requirePack(db, id);
      return serializePackDetail(row);
    },

    async validatePack(id: string) {
      const row = await requirePack(db, id);
      const englishBody =
        row.locale === "en" ? null : await getPublishedEnglishBody(db, row.namespace);
      return validatePackAgainstEnglish(row.body ?? {}, englishBody, row.locale);
    },

    async comparePacks(fromId: string | undefined, toId: string) {
      const to = await requirePack(db, toId);
      let from: PackRow | undefined;
      if (fromId) {
        const rows = await db
          .select()
          .from(i18nPacks)
          .where(inArray(i18nPacks.id, [fromId, toId]));
        from = rows.find((r) => r.id === fromId);
        if (!from)
          notFound("STAFF_I18N_COPY_SOURCE_PACK_MISSING", "Source language pack not found");
      } else {
        const [published] = await db
          .select()
          .from(i18nPacks)
          .where(
            and(
              eq(i18nPacks.namespace, to.namespace),
              eq(i18nPacks.locale, to.locale),
              or(eq(i18nPacks.status, "published")),
            ),
          )
          .limit(1);
        from = published;
      }
      return { from, to };
    },

    createPack(
      context: ActorContext,
      input: {
        namespace: string;
        locale: string;
        sourceId?: string;
        body?: Record<string, string>;
      },
    ) {
      return write(async (tx) => {
        await requireLocale(tx, input.locale);

        let body: Record<string, string> = {};
        if (input.body) {
          body = input.body;
        } else if (input.sourceId) {
          const source = await requirePack(tx, input.sourceId);
          body = source.body ?? {};
        } else {
          const [published] = await tx
            .select({ body: i18nPacks.body })
            .from(i18nPacks)
            .where(
              and(
                eq(i18nPacks.namespace, input.namespace),
                eq(i18nPacks.locale, input.locale),
                eq(i18nPacks.status, "published"),
              ),
            )
            .limit(1);
          if (published) body = published.body ?? {};
        }

        const [latest] = await tx
          .select({ version: i18nPacks.version })
          .from(i18nPacks)
          .where(and(eq(i18nPacks.namespace, input.namespace), eq(i18nPacks.locale, input.locale)))
          .orderBy(desc(i18nPacks.version))
          .limit(1);

        const [created] = await tx
          .insert(i18nPacks)
          .values({
            namespace: input.namespace,
            locale: input.locale,
            version: (latest?.version ?? 0) + 1,
            status: "draft",
            body,
            checksum: packChecksum(body),
            createdBy: context.actor.id,
          })
          .returning();

        await appendAudit(tx, context, "i18n.pack.create", created!.id);
        return serializePackDetail(created!);
      });
    },

    updatePack(
      context: ActorContext,
      id: string,
      body: Record<string, string>,
      expectedChecksum?: string,
    ) {
      return write(async (tx) => {
        const current = await requirePack(tx, id);
        if (current.status !== "draft") {
          conflict("STAFF_I18N_EDIT_PACK_NOT_DRAFT", "Only draft language packs can be edited.");
        }
        if (expectedChecksum && current.checksum !== expectedChecksum) {
          conflict(
            "STAFF_I18N_EDIT_DRAFT_VERSION_CHANGED",
            "The draft language pack was modified elsewhere. Refresh and try again.",
          );
        }
        const [updated] = await tx
          .update(i18nPacks)
          .set({
            body,
            checksum: packChecksum(body),
            updatedAt: sql`now()`,
          })
          .where(eq(i18nPacks.id, id))
          .returning();

        await appendAudit(tx, context, "i18n.pack.update", id);
        return serializePackSummary(updated!);
      });
    },

    publishPack(context: ActorContext, id: string, expectedCurrentVersion?: number | null) {
      return write(async (tx) => {
        const draft = await requirePack(tx, id);
        if (draft.status !== "draft") {
          conflict(
            "STAFF_I18N_PUBLISH_PACK_NOT_DRAFT",
            "Only draft language packs can be published.",
          );
        }

        const [previous] = await tx
          .select()
          .from(i18nPacks)
          .where(
            and(
              eq(i18nPacks.namespace, draft.namespace),
              eq(i18nPacks.locale, draft.locale),
              eq(i18nPacks.status, "published"),
            ),
          )
          .limit(1);

        if (
          expectedCurrentVersion !== undefined &&
          (previous?.version ?? null) !== expectedCurrentVersion
        ) {
          conflict(
            "STAFF_I18N_PUBLISH_BASE_VERSION_CHANGED",
            "The published pack version changed. Refresh and try again.",
          );
        }

        const englishBody =
          draft.locale === "en" ? null : await getPublishedEnglishBody(tx, draft.namespace);
        const validation = validatePackAgainstEnglish(draft.body ?? {}, englishBody, draft.locale);
        if (!validation.valid) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            validation.issues.map((i) => `${i.key}: ${i.message}`).join(" | "),
            undefined,
            { reason: "STAFF_I18N_PUBLISH_PACK_SCHEMA_CHECK_FAILED" },
          );
        }

        if (previous) {
          await tx
            .update(i18nPacks)
            .set({ status: "retired", updatedAt: sql`now()` })
            .where(eq(i18nPacks.id, previous.id));
        }

        const [published] = await tx
          .update(i18nPacks)
          .set({
            status: "published",
            publishedAt: sql`now()`,
            publishedBy: context.actor.id,
            updatedAt: sql`now()`,
          })
          .where(eq(i18nPacks.id, id))
          .returning();

        await appendAudit(tx, context, "i18n.pack.publish", id);
        return serializePackSummary(published!);
      });
    },

    retirePack(context: ActorContext, id: string) {
      return write(async (tx) => {
        const current = await requirePack(tx, id);
        if (current.status === "retired") {
          return serializePackSummary(current);
        }
        const [retired] = await tx
          .update(i18nPacks)
          .set({ status: "retired", updatedAt: sql`now()` })
          .where(eq(i18nPacks.id, id))
          .returning();

        await appendAudit(tx, context, "i18n.pack.retire", id);
        return serializePackSummary(retired!);
      });
    },
  };
}

export type I18nRepository = ReturnType<typeof createI18nRepository>;
