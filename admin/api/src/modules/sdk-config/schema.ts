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

export const sdkConfigs = pgTable(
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
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: text("published_by"),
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
