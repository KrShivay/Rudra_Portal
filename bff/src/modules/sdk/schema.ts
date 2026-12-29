import { SALES_CLIENT_ID } from "@rd/server-kit/sales-visibility";
import type { SdkConfig } from "@rd/server-kit/sdk-config";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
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
    labelHi: text("label_hi").notNull().default(""),
    parentValue: text("parent_value"),
    requiresNextDate: boolean("requires_next_date").notNull().default(false),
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

export const sdkOptionHistory = pgTable(
  "sdk_option_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    listKey: text("list_key")
      .notNull()
      .references(() => sdkOptionLists.key),
    itemId: uuid("item_id").references(() => sdkOptionItems.id),
    kind: text({
      enum: ["list_created", "item_added", "item_updated", "item_reordered", "item_status_changed"],
    }).notNull(),
    changes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    actorId: uuid("actor_id"),
    reason: text(),
    requestId: text("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "sdk_option_history_kind_check",
      sql`${t.kind} in ('list_created', 'item_added', 'item_updated', 'item_reordered', 'item_status_changed')`,
    ),
    index("sdk_option_history_list_time_idx").on(t.listKey, t.createdAt.desc(), t.id.desc()),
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
    address: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sdk_location_points_client_device_seq_idx").on(t.clientId, t.deviceId, t.seq),
    index("sdk_location_points_client_subject_fix_idx").on(t.clientId, t.subject, t.fixTime),
  ],
);

export const attendanceGeofenceSettings = pgTable(
  "attendance_geofence_settings",
  {
    id: smallint().primaryKey(),
    enabled: boolean().notNull().default(false),
    outsideAction: text("outside_action", { enum: ["flag", "reject"] })
      .notNull()
      .default("flag"),
    defaultRadiusM: integer("default_radius_m").notNull().default(200),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("attendance_geofence_settings_single_row_check", sql`${t.id} = 1`),
    check(
      "attendance_geofence_settings_action_check",
      sql`${t.outsideAction} in ('flag','reject')`,
    ),
  ],
);

export const attendanceTrackingSettings = pgTable(
  "attendance_tracking_settings",
  {
    effectiveFrom: date("effective_from").primaryKey(),
    trackingIntervalMinutes: integer("tracking_interval_minutes").notNull().default(5),
    trackingEndTime: text("tracking_end_time").notNull().default("20:00"),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "attendance_tracking_settings_interval_check",
      sql`${t.trackingIntervalMinutes} between 1 and 60`,
    ),
    check(
      "attendance_tracking_settings_end_time_check",
      sql`${t.trackingEndTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
  ],
);

export const attendanceGeofencePoints = pgTable(
  "attendance_geofence_points",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    pointType: text("point_type", { enum: ["office", "beat"] })
      .notNull()
      .default("office"),
    scopeType: text("scope_type", { enum: ["global", "team", "user"] })
      .notNull()
      .default("global"),
    scopeValue: text("scope_value"),
    lat: doublePrecision().notNull(),
    lon: doublePrecision().notNull(),
    radiusM: integer("radius_m").notNull(),
    status: text({ enum: ["active", "inactive"] })
      .notNull()
      .default("active"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("attendance_geofence_points_type_check", sql`${t.pointType} in ('office','beat')`),
    check(
      "attendance_geofence_points_scope_check",
      sql`${t.scopeType} in ('global','team','user')`,
    ),
    check("attendance_geofence_points_status_check", sql`${t.status} in ('active','inactive')`),
    index("attendance_geofence_points_lookup_idx").on(t.status, t.scopeType, t.scopeValue),
  ],
);

// Reserved by migration 0067. Partner credentials cannot mint sessions for this client.
export { SALES_CLIENT_ID };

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
    idempotencyKey: uuid("idempotency_key"),
    requestHash: text("request_hash"),
    team: text(),
    selfieFileId: uuid("selfie_file_id").references(() => sdkFiles.id),
    livenessPassed: boolean("liveness_passed").notNull().default(false),
    livenessDetails: jsonb("liveness_details").$type<Record<string, unknown>>(),
    lat: doublePrecision().notNull(),
    lon: doublePrecision().notNull(),
    accuracy: doublePrecision().notNull(),
    isMock: boolean("is_mock").notNull().default(false),
    geofenceStatus: text("geofence_status", {
      enum: ["not_checked", "inside", "outside_flagged", "outside_rejected"],
    })
      .notNull()
      .default("not_checked"),
    geofencePointId: uuid("geofence_point_id").references(() => attendanceGeofencePoints.id),
    geofenceDistanceM: integer("geofence_distance_m"),
    status: text({ enum: ["recorded", "corrected", "voided"] })
      .notNull()
      .default("recorded"),
    correctedBy: text("corrected_by"),
    correctionReason: text("correction_reason"),
    correctedAt: timestamp("corrected_at", { withTimezone: true }),
    deviceInfo: jsonb("device_info").$type<Record<string, unknown>>(),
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
    uniqueIndex("attendance_events_partner_daily_idx")
      .on(t.clientId, t.subject, t.eventType, t.eventDate)
      .where(sql`${t.status} = 'recorded' and ${t.clientId} <> ${SALES_CLIENT_ID}`),
    uniqueIndex("attendance_events_partner_idem_idx")
      .on(t.clientId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null and ${t.clientId} <> ${SALES_CLIENT_ID}`),
    uniqueIndex("attendance_events_employee_idem_idx")
      .on(t.subject, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null and ${t.clientId} = ${SALES_CLIENT_ID}`),
    index("attendance_events_date_subject_idx").on(t.eventDate, t.subject, t.status),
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
