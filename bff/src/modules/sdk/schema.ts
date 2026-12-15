import type { SdkConfig } from "@rd/server-kit/sdk-config";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const sdkClients = pgTable(
  "sdk_clients",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenant: text().notNull(),
    name: text().notNull(),
    clientId: text("client_id").notNull().unique(),
    secretHash: text("secret_hash").notNull(),
    allowedJourneys: text("allowed_journeys").array().notNull().default([]),
    allowedOrigins: text("allowed_origins").array().notNull().default([]),
    status: text({ enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("sdk_clients_status_check", sql`${t.status} in ('active','disabled')`)],
);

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
    body: jsonb().$type<SdkConfig>().notNull(),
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

export const sdkOptionLists = pgTable(
  "sdk_option_lists",
  {
    id: uuid().primaryKey().defaultRandom(),
    key: text().notNull().unique(),
    titleKey: text("title_key").notNull(),
    ownerRoleIds: text("owner_role_ids").array().notNull().default([]),
    status: text({ enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("sdk_option_lists_status_check", sql`${t.status} in ('active','disabled')`)],
);

export const sdkOptionItems = pgTable(
  "sdk_option_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    listKey: text("list_key")
      .notNull()
      .references(() => sdkOptionLists.key),
    value: text().notNull(),
    labelKey: text("label_key").notNull(),
    labelEn: text("label_en").notNull(),
    parentValue: text("parent_value"),
    sort: integer().notNull().default(0),
    status: text({ enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("sdk_option_items_status_check", sql`${t.status} in ('active','disabled')`),
    uniqueIndex("sdk_option_items_list_value_idx").on(t.listKey, t.value),
    index("sdk_option_items_list_sort_idx").on(t.listKey, t.status, t.sort),
  ],
);

export const sdkFiles = pgTable(
  "sdk_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => sdkClients.id),
    subject: text().notNull(),
    sha256: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    storageRef: text("storage_ref").notNull(),
    dataEnc: text("data_enc"),
    status: text({ enum: ["uploaded", "attached", "expired"] })
      .notNull()
      .default("uploaded"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("sdk_files_status_check", sql`${t.status} in ('uploaded','attached','expired')`),
    index("sdk_files_client_subject_idx").on(t.clientId, t.subject, t.status),
  ],
);

export const sdkSubmissions = pgTable(
  "sdk_submissions",
  {
    id: uuid().primaryKey().defaultRandom(),
    journeyId: text("journey_id").notNull(),
    journeyVersion: integer("journey_version").notNull(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => sdkClients.id),
    subject: text().notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: text({ enum: ["accepted", "rejected"] })
      .notNull()
      .default("accepted"),
    reference: text().notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("sdk_submissions_status_check", sql`${t.status} in ('accepted','rejected')`),
    uniqueIndex("sdk_submissions_client_idem_idx").on(t.clientId, t.idempotencyKey),
  ],
);

export const sdkLocationPoints = pgTable(
  "sdk_location_points",
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => sdkClients.id),
    subject: text().notNull(),
    deviceId: text("device_id").notNull(),
    seq: integer().notNull(),
    lat: doublePrecision().notNull(),
    lon: doublePrecision().notNull(),
    accuracy: doublePrecision().notNull(),
    fixTime: timestamp("fix_time", { withTimezone: true }).notNull(),
    provider: text().notNull(),
    isMock: boolean("is_mock").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sdk_location_points_client_device_seq_idx").on(t.clientId, t.deviceId, t.seq),
  ],
);

export const attendanceEvents = pgTable(
  "attendance_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => sdkClients.id),
    subject: text().notNull(),
    eventType: text("event_type", { enum: ["check_in", "check_out"] }).notNull(),
    eventDate: text("event_date").notNull(),
    selfieFileId: uuid("selfie_file_id").references(() => sdkFiles.id),
    livenessPassed: boolean("liveness_passed").notNull().default(false),
    lat: doublePrecision().notNull(),
    lon: doublePrecision().notNull(),
    accuracy: doublePrecision().notNull(),
    isMock: boolean("is_mock").notNull().default(false),
    geofenceStatus: text("geofence_status", {
      enum: ["not_checked", "inside", "outside_flagged", "outside_rejected"],
    })
      .notNull()
      .default("not_checked"),
    status: text({ enum: ["recorded", "corrected", "voided"] })
      .notNull()
      .default("recorded"),
    correctedBy: text("corrected_by"),
    correctionReason: text("correction_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("attendance_events_type_check", sql`${t.eventType} in ('check_in','check_out')`),
    check(
      "attendance_events_geofence_check",
      sql`${t.geofenceStatus} in ('not_checked','inside','outside_flagged','outside_rejected')`,
    ),
    check("attendance_events_status_check", sql`${t.status} in ('recorded','corrected','voided')`),
    uniqueIndex("attendance_events_daily_idx")
      .on(t.clientId, t.subject, t.eventType, t.eventDate)
      .where(sql`${t.status} = 'recorded'`),
  ],
);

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
