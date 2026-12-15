import { sql } from "drizzle-orm";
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

export const i18nLocales = pgTable(
  "i18n_locales",
  {
    tag: text().primaryKey(),
    englishName: text("english_name").notNull(),
    nativeName: text("native_name").notNull(),
    script: text().notNull(),
    direction: text({ enum: ["ltr", "rtl"] })
      .notNull()
      .default("ltr"),
    fallbackChain: text("fallback_chain")
      .array()
      .notNull()
      .default(sql`array['en']::text[]`),
    minCompleteness: integer("min_completeness").notNull().default(80),
    status: text({ enum: ["draft", "enabled", "disabled"] })
      .notNull()
      .default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("i18n_locales_direction_check", sql`${t.direction} in ('ltr','rtl')`),
    check("i18n_locales_status_check", sql`${t.status} in ('draft','enabled','disabled')`),
  ],
);

export const i18nPacks = pgTable(
  "i18n_packs",
  {
    id: uuid().primaryKey().defaultRandom(),
    namespace: text().notNull(),
    locale: text()
      .notNull()
      .references(() => i18nLocales.tag),
    version: integer().notNull(),
    status: text({ enum: ["draft", "published", "retired"] })
      .notNull()
      .default("draft"),
    body: jsonb().$type<Record<string, string>>().notNull(),
    checksum: text().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: text("published_by"),
  },
  (t) => [
    check("i18n_packs_status_check", sql`${t.status} in ('draft','published','retired')`),
    uniqueIndex("i18n_packs_ns_locale_version_idx").on(t.namespace, t.locale, t.version),
    uniqueIndex("i18n_packs_one_published_idx")
      .on(t.namespace, t.locale)
      .where(sql`${t.status} = 'published'`),
  ],
);
