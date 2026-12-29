import type { StoredGeo } from "./geo.js";
import type { OnboardingConfig } from "@rd/server-kit/onboarding-config";
import { sql } from "drizzle-orm";
import type { CashBranch, DepositDetails } from "../modules/credit/deposit-schemas.js";
import {
  pgTable,
  pgSchema,
  uuid,
  text,
  inet,
  jsonb,
  timestamp,
  integer,
  smallint,
  primaryKey,
  unique,
  uniqueIndex,
  boolean,
  check,
  date,
  doublePrecision,
  bigint,
  customType,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const auditLog = pgTable(
  "audit_log",
  {
    geo: jsonb().$type<StoredGeo>(),
    id: uuid().defaultRandom().notNull(),
    actorId: uuid("actor_id"),
    action: text().notNull(),
    target: text(),
    ip: inet(),
    requestId: text("request_id").notNull(),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.id, table.at] })],
);

export const authSettings = pgTable("auth_settings", {
  id: smallint().primaryKey(),
  passwordResetCoolOffMinutes: integer("password_reset_cool_off_minutes").notNull(),
});

export const agents = pgTable(
  "agents",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentCode: bigint("agent_code", { mode: "bigint" })
      .notNull()
      .unique()
      .default(sql`nextval('agent_code_seq')`),
    mobile: text().notNull().unique(),
    name: text().notNull(),
    role: text().notNull().default("agent"),
    status: text().notNull().default("applied"),
    parentId: uuid("parent_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("agents_mobile_check", sql`${table.mobile} ~ '^[6-9][0-9]{9}$'`),
    check(
      "agents_status_check",
      sql`${table.status} in ('applied','under_review','approved','active','suspended','closed')`,
    ),
  ],
);

export const outbox = pgTable(
  "outbox",
  {
    id: uuid().primaryKey().defaultRandom(),
    topic: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: text().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("outbox_pending_idx")
      .on(table.nextAt)
      .where(sql`${table.status} = 'pending'`),
  ],
);

export const agentProfiles = pgTable("agent_profiles", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => agents.id),
  businessName: text("business_name").notNull(),
  emailEnc: text("email_enc"),
  pinCode: text("pin_code").notNull(),
  postOffice: text("post_office").notNull(),
  district: text().notNull(),
  state: text().notNull(),
});

export const agentCredentials = pgTable(
  "agent_credentials",
  {
    agentId: uuid("agent_id")
      .primaryKey()
      .references(() => agents.id),
    generation: integer().notNull().default(0),
    passwordHash: text("password_hash").notNull(),
    pinHash: text("pin_hash"),
    failedCount: integer("failed_count").notNull().default(0),
    pinFailedCount: integer("pin_failed_count").notNull().default(0),
    pinFailedDay: date("pin_failed_day"),
    pinLockedAt: timestamp("pin_locked_at", { withTimezone: true }),
    tpinHash: text("tpin_hash"),
    tpinFailedCount: integer("tpin_failed_count").notNull().default(0),
    tpinFailedDay: date("tpin_failed_day"),
    tpinLockedAt: timestamp("tpin_locked_at", { withTimezone: true }),
    tpinEnabled: boolean("tpin_enabled").notNull().default(true),
    tpinChangedAt: timestamp("tpin_changed_at", { withTimezone: true }),
    moneyBlockedUntil: timestamp("money_blocked_until", { withTimezone: true }),
    mustChange: boolean("must_change").notNull().default(false),
    temporaryExpiresAt: timestamp("temporary_expires_at", { withTimezone: true }),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("credentials_failed_check", sql`${table.failedCount} >= 0`),
    check("credentials_pin_failed_check", sql`${table.pinFailedCount} >= 0`),
    check("credentials_tpin_failed_check", sql`${table.tpinFailedCount} >= 0`),
    check("credentials_tpin_enabled_check", sql`${table.tpinEnabled}`),
  ],
);

export const agentIdentityProofs = pgTable("agent_identity_proofs", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => agents.id),
  panHmac: text("pan_hmac"),
  dobHmac: text("dob_hmac"),
  pepperVersion: text("pepper_version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const entitlements = pgTable(
  "entitlements",
  {
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    serviceCode: text("service_code").notNull(),
    enabled: boolean().notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.serviceCode] })],
);

export const defaultServices = pgTable(
  "default_services",
  {
    agentType: text("agent_type", { enum: ["agent", "distributor"] }).notNull(),
    serviceCode: text("service_code", {
      enum: [
        "recharge",
        "bbps",
        "bc",
        "settlement",
        "aeps",
        "upi",
        "pg",
        "insurance",
        "cms",
        "network",
      ],
    }).notNull(),
    enabled: boolean().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.agentType, table.serviceCode] }),
    check("default_services_agent_type_check", sql`${table.agentType} in ('agent','distributor')`),
    check(
      "default_services_service_code_check",
      sql`${table.serviceCode} in ('recharge','bbps','bc','settlement','aeps','upi','pg','insurance','cms','network')`,
    ),
  ],
);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const creditAccounts = pgTable(
  "credit_accounts",
  {
    id: uuid().primaryKey().defaultRandom(),
    bankName: text("bank_name").notNull(),
    accountLast4: text("account_last4").notNull(),
    ifsc: text().notNull(),
    accountRef: text("account_ref").notNull().unique(),
    depositDetails: jsonb("deposit_details").$type<DepositDetails>(),
    cashBranches: jsonb("cash_branches").$type<CashBranch[]>().notNull().default([]),
    modes: text({ enum: ["neft", "rtgs", "imps", "cash"] })
      .array()
      .notNull(),
    active: boolean().notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("credit_accounts_bank_name_check", sql`char_length(${t.bankName}) <= 80`),
    check("credit_accounts_last4_check", sql`${t.accountLast4} ~ '^[0-9]{4}$'`),
    check("credit_accounts_ifsc_check", sql`${t.ifsc} ~ '^[A-Z]{4}0[A-Z0-9]{6}$'`),
    check("credit_accounts_ref_check", sql`${t.accountRef} ~ '^[A-Za-z0-9_-]{1,64}$'`),
    check(
      "credit_accounts_modes_check",
      sql`cardinality(${t.modes}) > 0 and ${t.modes} <@ array['neft','rtgs','imps','cash']::text[]`,
    ),
  ],
);

export const creditSlips = pgTable(
  "credit_slips",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    contentType: text("content_type", {
      enum: ["image/png", "image/jpeg", "application/pdf"],
    }).notNull(),
    size: integer().notNull(),
    sha256: text().notNull(),
    data: bytea(),
    dataEnc: text("data_enc"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "credit_slips_content_type_check",
      sql`${t.contentType} in ('image/png','image/jpeg','application/pdf')`,
    ),
    check(
      "credit_slips_size_check",
      sql`${t.size} between 1 and 1048576 and (${t.data} is null) <> (${t.dataEnc} is null) and (${t.data} is null or ${t.size} = octet_length(${t.data}))`,
    ),
    index("credit_slips_created_idx").on(t.createdAt),
  ],
);

export const creditRequests = pgTable(
  "credit_requests",
  {
    geo: jsonb().$type<StoredGeo>(),
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    accountId: uuid("account_id")
      .notNull()
      .references(() => creditAccounts.id),
    mode: text({ enum: ["neft", "rtgs", "imps", "cash"] }).notNull(),
    amount: bigint({ mode: "number" }).notNull(),
    utr: text(),
    depositDate: date("deposit_date").notNull(),
    branch: text(),
    remarks: text(),
    slipId: uuid("slip_id")
      .unique()
      .references(() => creditSlips.id),
    state: text({ enum: ["pending", "success", "failed"] })
      .notNull()
      .default("pending"),
    reasonCode: text("reason_code"),
    coreId: text("core_id"),
    createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    check("credit_requests_mode_check", sql`${t.mode} in ('neft','rtgs','imps','cash')`),
    check("credit_requests_amount_check", sql`${t.amount} > 0`),
    check(
      "credit_requests_utr_check",
      sql`(${t.utr} is null and ${t.mode} = 'cash') or (${t.utr} is not null and ${t.utr} ~ '^[A-Z0-9]{6,22}$')`,
    ),
    check(
      "credit_requests_branch_check",
      sql`${t.branch} is null or (${t.mode} = 'cash' and char_length(${t.branch}) <= 60)`,
    ),
    check("credit_requests_remarks_check", sql`char_length(${t.remarks}) <= 140`),
    check("credit_requests_state_check", sql`${t.state} in ('pending','success','failed')`),
    uniqueIndex("credit_requests_account_utr_idx")
      .on(t.accountId, t.utr)
      .where(sql`${t.utr} is not null and ${t.state} in ('pending','success')`),
    index("credit_requests_agent_created_idx").on(t.agentId, t.createdAt.desc(), t.id.desc()),
    index("credit_requests_unknown_idx")
      .on(t.updatedAt)
      .where(sql`${t.state} = 'pending' and ${t.coreId} is null`),
  ],
);

export const creditDecisions = pgTable(
  "credit_decisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .unique()
      .references(() => creditRequests.id),
    decision: text({ enum: ["approve", "reject", "cancel"] }).notNull(),
    reasonCode: text("reason_code", {
      enum: ["UTR_NOT_FOUND", "AMOUNT_MISMATCH", "DUPLICATE_UTR"],
    }),
    note: text(),
    decidedBy: uuid("decided_by").notNull(),
    actor: text({ enum: ["admin", "agent"] }).notNull(),
    status: text({ enum: ["queued", "applied", "conflict"] })
      .notNull()
      .default("queued"),
    attempts: integer().notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "credit_decisions_actor_check",
      sql`(${t.actor} = 'agent' and ${t.decision} = 'cancel') or (${t.actor} = 'admin' and ${t.decision} in ('approve','reject'))`,
    ),
    check(
      "credit_decisions_reason_check",
      sql`(${t.decision} = 'reject' and ${t.reasonCode} is not null and ${t.reasonCode} in ('UTR_NOT_FOUND','AMOUNT_MISMATCH','DUPLICATE_UTR')) or (${t.decision} <> 'reject' and ${t.reasonCode} is null)`,
    ),
    check("credit_decisions_note_check", sql`char_length(${t.note}) <= 200`),
    check("credit_decisions_status_check", sql`${t.status} in ('queued','applied','conflict')`),
    check("credit_decisions_attempts_check", sql`${t.attempts} >= 0`),
    index("credit_decisions_queued_idx")
      .on(t.createdAt, t.id)
      .where(sql`${t.status} = 'queued'`),
  ],
);

export const supportTickets = pgTable("support_tickets", {
  id: uuid().primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull(),
  subjectEnc: text("subject_enc").notNull(),
  descriptionEnc: text("description_enc").notNull(),
  status: text().$type<"open" | "in_review" | "resolved">().notNull().default("open"),
  serviceCode: text("service_code").$type<"recharge" | "bbps" | "bc" | "settlement" | "aeps">(),
  transactionRef: text("transaction_ref"),
  transactionSummary: jsonb("transaction_summary").$type<{
    amount: number;
    status: "pending" | "success" | "failed" | "reversed";
    createdAt: string;
  }>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supportRemarks = pgTable("support_remarks", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  ticketId: uuid("ticket_id")
    .notNull()
    .references(() => supportTickets.id),
  authorKind: text("author_kind").$type<"agent" | "staff">().notNull(),
  staffName: text("staff_name"),
  textEnc: text("text_enc").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agentIibfCertificates = pgTable("agent_iibf_certificates", {
  agentId: uuid("agent_id").primaryKey(),
  contentType: text("content_type", {
    enum: ["image/png", "image/jpeg", "application/pdf"],
  }).notNull(),
  size: integer().notNull(),
  data: bytea().notNull(),
  status: text()
    .$type<"pending_review" | "approved" | "rejected">()
    .notNull()
    .default("pending_review"),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  reviewReason: text("review_reason"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
});

export const adminSchema = pgSchema("admin");
export const staffRoles = [
  "admin",
  "manager",
  "officer",
  "support",
  "kyc_officer",
  "kyc_manager",
] as const;
export const kycGrants = [
  "kyc_crm_agent",
  "kyc_profile_edit",
  "kyc_document_verification",
] as const;
export const backofficeUsers = adminSchema.table(
  "backoffice_users",
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    name: text().notNull(),
    /** @deprecated Replaced by `backoffice_user_roles`; kept for backward compatibility and sync. */
    role: text({ enum: staffRoles }).notNull(),
    grants: text({ enum: kycGrants })
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    passwordHash: text("password_hash").notNull(),
    failedCount: integer("failed_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    mustChange: boolean("must_change").notNull().default(true),
    temporaryExpiresAt: timestamp("temporary_expires_at", { withTimezone: true }),
    generation: integer().notNull().default(0),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("backoffice_users_email_lower_idx").on(sql`lower(${table.email})`),
    check(
      "backoffice_users_role_check",
      sql`${table.role} in ('admin','manager','officer','support','kyc_officer','kyc_manager')`,
    ),
    check(
      "backoffice_users_kyc_grants_check",
      sql`array_position(${table.grants}, null) is null and ${table.grants} <@ ARRAY['kyc_crm_agent','kyc_profile_edit','kyc_document_verification']::text[]`,
    ),
    check("backoffice_users_failed_count_check", sql`${table.failedCount} >= 0`),
  ],
);

export const kycReviews = adminSchema.table(
  "kyc_reviews",
  {
    reviewId: text("review_id").primaryKey(),
    agentId: uuid("agent_id").notNull(),
    agentMobile: text("agent_mobile").notNull(),
    agentName: text("agent_name").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
    status: text({ enum: ["pending", "approved", "rejected"] }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    version: integer().notNull(),
    documentCount: integer("document_count").notNull(),
    reasonCodes: text("reason_codes")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    officerId: uuid("officer_id").references(() => backofficeUsers.id),
  },
  (t) => [
    check("kyc_reviews_status_check", sql`${t.status} in ('pending','approved','rejected')`),
    index("kyc_reviews_submitted_idx").on(t.submittedAt.desc(), t.reviewId.desc()),
    index("kyc_reviews_officer_submitted_idx").on(
      t.officerId,
      t.submittedAt.desc(),
      t.reviewId.desc(),
    ),
    index("kyc_reviews_mobile_submitted_idx").on(
      t.agentMobile,
      t.submittedAt.desc(),
      t.reviewId.desc(),
    ),
  ],
);

export const kycAssignments = adminSchema.table(
  "kyc_assignments",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    reviewId: text("review_id")
      .notNull()
      .references(() => kycReviews.reviewId),
    previousOfficerId: uuid("previous_officer_id").references(() => backofficeUsers.id),
    officerId: uuid("officer_id")
      .notNull()
      .references(() => backofficeUsers.id),
    actorId: uuid("actor_id").references(() => backofficeUsers.id),
    reason: text().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("kyc_assignments_review_idx").on(t.reviewId, t.id)],
);

export const kycSync = adminSchema.table(
  "kyc_sync",
  {
    id: integer().primaryKey(),
    cursor: text(),
    revision: integer().notNull().default(0),
    lastOfficerId: uuid("last_officer_id"),
  },
  (t) => [check("kyc_sync_singleton_check", sql`${t.id} = 1`)],
);

const contentColumns = () => ({
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  body: text().notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  active: boolean().notNull().default(true),
  updatedBy: uuid("updated_by")
    .notNull()
    .references(() => backofficeUsers.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
});

export const banners = adminSchema.table(
  "banners",
  {
    ...contentColumns(),
    linkRoute: text("link_route"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    check("banners_link_route_check", sql`${table.linkRoute} ~ '^/[a-z0-9/_-]*$'`),
    check(
      "banners_date_range_check",
      sql`${table.endsAt} is null or ${table.endsAt} > ${table.startsAt}`,
    ),
  ],
);

export const notices = adminSchema.table(
  "notices",
  {
    ...contentColumns(),
    severity: text({ enum: ["info", "warning", "critical"] }).notNull(),
  },
  (table) => [
    check("notices_severity_check", sql`${table.severity} in ('info','warning','critical')`),
    check(
      "notices_date_range_check",
      sql`${table.endsAt} is null or ${table.endsAt} > ${table.startsAt}`,
    ),
  ],
);

export const downloads = adminSchema.table(
  "downloads",
  {
    id: uuid().primaryKey().defaultRandom(),
    title: text().notNull(),
    category: text().notNull(),
    service: text(),
    description: text().notNull().default(""),
    contentType: text("content_type", {
      enum: ["application/pdf", "image/png", "image/jpeg", "application/zip"],
    }).notNull(),
    size: integer().notNull(),
    data: bytea().notNull(),
    active: boolean().notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "downloads_type_check",
      sql`${t.contentType} in ('application/pdf','image/png','image/jpeg','application/zip')`,
    ),
    check(
      "downloads_size_check",
      sql`${t.size} between 1 and 768000 and ${t.size} = octet_length(${t.data})`,
    ),
  ],
);

export const serviceCatalogue = pgTable(
  "service_catalogue",
  {
    code: text({
      enum: [
        "recharge",
        "bbps",
        "bc",
        "settlement",
        "aeps",
        "upi",
        "pg",
        "insurance",
        "cms",
        "network",
      ],
    }).primaryKey(),
    titleKey: text("title_key").notNull(),
    icon: text().notNull(),
    route: text().notNull(),
    remote: text().notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    enabled: boolean().notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "service_catalogue_code_check",
      sql`${table.code} in ('recharge','bbps','bc','settlement','aeps','upi','pg','insurance','cms','network')`,
    ),
    check("service_catalogue_route_check", sql`${table.route} ~ '^/[a-z0-9/_-]*$'`),
    check("service_catalogue_remote_check", sql`${table.remote} ~ '^[a-z][a-z0-9_]*$'`),
  ],
);

export const serviceIncidents = pgTable(
  "service_incidents",
  {
    serviceCode: text("service_code")
      .primaryKey()
      .references(() => serviceCatalogue.code),
    status: text({ enum: ["degraded", "down"] }).notNull(),
    message: text(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => backofficeUsers.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [
    check("service_incidents_status_check", sql`${table.status} in ('degraded','down')`),
    check("service_incidents_message_check", sql`char_length(${table.message}) <= 120`),
    check(
      "service_incidents_date_range_check",
      sql`${table.endsAt} is null or ${table.endsAt} > ${table.startsAt}`,
    ),
  ],
);

export const onboardingConfigs = pgTable(
  "onboarding_configs",
  {
    id: uuid().defaultRandom().primaryKey(),
    version: integer().notNull().unique(),
    status: text().$type<"draft" | "published" | "retired">().notNull(),
    body: jsonb().$type<OnboardingConfig>().notNull(),
    checksum: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    createdBy: text("created_by").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("onboarding_configs_single_published_idx")
      .on(table.status)
      .where(sql`${table.status} = 'published'`),
    check(
      "onboarding_configs_status_check",
      sql`${table.status} in ('draft','published','retired')`,
    ),
  ],
);

export const securitySettings = pgTable(
  "security_settings",
  {
    id: smallint().primaryKey(),
    integrityEnforcement: text("integrity_enforcement", {
      enum: ["off", "log_only", "enforce"],
    })
      .notNull()
      .default("log_only"),
    integrityOnUnavailable: text("integrity_on_unavailable", { enum: ["allow", "block"] })
      .notNull()
      .default("allow"),
    integrityRequireLicensed: boolean("integrity_require_licensed").notNull().default(true),
    locationMoneyMaxAccuracyM: integer("location_money_max_accuracy_m").notNull().default(200),
    locationMoneyMaxAgeS: integer("location_money_max_age_s").notNull().default(120),
    locationMoneyMaxSpeedKmh: integer("location_money_max_speed_kmh").notNull().default(250),
    locationMoneyMinTravelKm: integer("location_money_min_travel_km").notNull().default(5),
    locationMoneyBaselineResetH: integer("location_money_baseline_reset_h").notNull().default(24),
    locationMoneyAllowApproximate: boolean("location_money_allow_approximate")
      .notNull()
      .default(false),
    locationMoneyIndiaBounds: boolean("location_money_india_bounds").notNull().default(true),
    singleSession: text("single_session", {
      enum: ["off", "web_and_app_each", "one_total"],
    })
      .notNull()
      .default("off"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("security_settings_single_row_check", sql`${table.id} = 1`)],
);

export const agentIntegrityExemptions = pgTable(
  "agent_integrity_exemptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    reason: text().notNull(),
    grantedBy: uuid("granted_by").notNull(),
    grantedByEmail: text("granted_by_email").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by"),
    revokeReason: text("revoke_reason"),
  },
  (table) => [
    uniqueIndex("agent_integrity_exemptions_active_idx")
      .on(table.agentId)
      .where(sql`${table.revokedAt} is null`),
  ],
);

export const moneySubmissions = pgTable("money_submissions", {
  id: uuid().primaryKey(),
  agentId: uuid("agent_id").notNull(),
  operation: text().notNull(),
  geo: jsonb().$type<Record<string, unknown>>(),
  integrity: jsonb().$type<Record<string, unknown>>(),
  locationCheck: jsonb("location_check").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const standaloneTransactions = pgTable("standalone_transactions", {
  id: uuid().primaryKey(),
  agentId: uuid("agent_id").notNull(),
  service: text().notNull(),
  idempotencyKey: uuid("idempotency_key").notNull(),
  coreId: text("core_id"),
  status: text().notNull(),
  reasonCode: text("reason_code"),
  geo: jsonb().$type<Record<string, unknown>>(),
  integrity: jsonb().$type<Record<string, unknown>>(),
  locationCheck: jsonb("location_check").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const sdkClients = pgTable("sdk_clients", {
  id: uuid().primaryKey(),
  tenant: text().notNull(),
  name: text().notNull(),
  clientId: text("client_id").notNull(),
  status: text().notNull(),
});

export const attendanceGeofenceSettings = pgTable("attendance_geofence_settings", {
  id: smallint().primaryKey(),
  enabled: boolean().notNull().default(false),
  outsideAction: text("outside_action", { enum: ["flag", "reject"] })
    .notNull()
    .default("flag"),
  defaultRadiusM: integer("default_radius_m").notNull().default(200),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendanceTrackingSettings = pgTable("attendance_tracking_settings", {
  effectiveFrom: date("effective_from").primaryKey(),
  trackingIntervalMinutes: integer("tracking_interval_minutes").notNull().default(5),
  trackingEndTime: text("tracking_end_time").notNull().default("20:00"),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attendanceGeofencePoints = pgTable("attendance_geofence_points", {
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
});

export const attendanceEvents = pgTable("attendance_events", {
  id: uuid().primaryKey().defaultRandom(),
  clientId: uuid("client_id").notNull(),
  subject: text().notNull(),
  eventType: text("event_type", { enum: ["check_in", "check_out"] }).notNull(),
  eventDate: text("event_date").notNull(),
  idempotencyKey: uuid("idempotency_key"),
  requestHash: text("request_hash"),
  team: text(),
  selfieFileId: uuid("selfie_file_id"),
  livenessPassed: boolean("liveness_passed").notNull().default(false),
  livenessDetails: jsonb("liveness_details").$type<Record<string, unknown>>(),
  lat: doublePrecision().notNull(),
  lon: doublePrecision().notNull(),
  accuracy: doublePrecision().notNull(),
  isMock: boolean("is_mock").notNull().default(false),
  geofenceStatus: text("geofence_status", {
    enum: ["not_checked", "inside", "outside_flagged", "outside_rejected"],
  }).notNull(),
  geofencePointId: uuid("geofence_point_id"),
  geofenceDistanceM: integer("geofence_distance_m"),
  status: text({ enum: ["recorded", "corrected", "voided"] }).notNull(),
  correctedBy: text("corrected_by"),
  correctionReason: text("correction_reason"),
  correctedAt: timestamp("corrected_at", { withTimezone: true }),
  deviceInfo: jsonb("device_info").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salesSchema = pgSchema("sales");

export const salesZones = ["North", "South", "East", "West", "Central"] as const;

export const salesLevels = salesSchema.table(
  "levels",
  {
    id: uuid().primaryKey().defaultRandom(),
    label: text().notNull(),
    rank: integer().notNull(),
    requiresZone: boolean("requires_zone").notNull().default(true),
    requiresState: boolean("requires_state").notNull().default(false),
    status: text({ enum: ["active", "retired"] })
      .notNull()
      .default("active"),
    version: integer().notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_levels_active_label_lower_idx")
      .on(sql`lower(${table.label})`)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex("sales_levels_active_rank_idx")
      .on(table.rank)
      .where(sql`${table.status} = 'active'`),
    check("sales_levels_rank_check", sql`${table.rank} >= 1`),
    check("sales_levels_status_check", sql`${table.status} in ('active', 'retired')`),
    check("sales_levels_version_check", sql`${table.version} >= 1`),
  ],
);

export const salesEmployees = salesSchema.table(
  "employees",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeCode: text("employee_code").notNull(),
    fullName: text("full_name").notNull(),
    mobile: text().notNull(),
    email: text().notNull(),
    levelId: uuid("level_id")
      .notNull()
      .references(() => salesLevels.id),
    roleId: uuid("role_id").notNull(),
    rolePortal: text("role_portal").notNull().default("sales"),
    managerId: uuid("manager_id").references((): AnyPgColumn => salesEmployees.id),
    zone: text({ enum: salesZones }),
    state: text(),
    dateOfJoining: date("date_of_joining").notNull(),
    workAddress: text("work_address").notNull(),
    workCity: text("work_city").notNull(),
    workPincode: text("work_pincode").notNull(),
    district: text(),
    territory: text(),
    alternateMobile: text("alternate_mobile"),
    status: text({ enum: ["active", "inactive"] })
      .notNull()
      .default("active"),
    lastWorkingDate: date("last_working_date"),
    deactivationReason: text("deactivation_reason"),
    createdBy: uuid("created_by").references(() => backofficeUsers.id),
    updatedBy: uuid("updated_by").references(() => backofficeUsers.id),
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    generation: integer().notNull().default(0),
    version: integer().notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_employees_code_lower_idx").on(sql`lower(${table.employeeCode})`),
    uniqueIndex("sales_employees_active_mobile_idx")
      .on(table.mobile)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex("sales_employees_email_lower_idx").on(sql`lower(${table.email})`),
    uniqueIndex("sales_employees_active_top_idx")
      .on(sql`(1)`)
      .where(sql`${table.managerId} is null and ${table.status} = 'active'`),
    index("sales_employees_manager_idx").on(table.managerId),
    index("sales_employees_status_idx").on(table.status),
    index("sales_employees_level_idx").on(table.levelId),
    check("sales_employees_role_portal_check", sql`${table.rolePortal} = 'sales'`),
    check(
      "sales_employees_self_manager_check",
      sql`${table.managerId} is null or ${table.managerId} <> ${table.id}`,
    ),
    check("sales_employees_mobile_check", sql`${table.mobile} ~ '^[0-9]{10}$'`),
    check(
      "sales_employees_alternate_mobile_check",
      sql`${table.alternateMobile} is null or ${table.alternateMobile} ~ '^[0-9]{10}$'`,
    ),
    check("sales_employees_pincode_check", sql`${table.workPincode} ~ '^[0-9]{6}$'`),
    check(
      "sales_employees_zone_check",
      sql`${table.zone} is null or ${table.zone} in ('North', 'South', 'East', 'West', 'Central')`,
    ),
    check("sales_employees_status_check", sql`${table.status} in ('active', 'inactive')`),
    check(
      "sales_employees_inactive_fields_check",
      sql`${table.status} = 'active' or (${table.lastWorkingDate} is not null and ${table.deactivationReason} is not null and length(trim(${table.deactivationReason})) > 0)`,
    ),
    check("sales_employees_generation_check", sql`${table.generation} >= 0`),
    check("sales_employees_version_check", sql`${table.version} >= 1`),
  ],
);

export const salesTailMappings = salesSchema.table(
  "tail_mappings",
  {
    id: uuid().primaryKey().defaultRandom(),
    viewerEmployeeId: uuid("viewer_employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    targetEmployeeId: uuid("target_employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    status: text({ enum: ["active", "removed"] })
      .notNull()
      .default("active"),
    createdBy: uuid("created_by").references(() => backofficeUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    removedBy: uuid("removed_by").references(() => backofficeUsers.id),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    reason: text(),
  },
  (table) => [
    uniqueIndex("sales_tail_mappings_active_pair_idx")
      .on(table.viewerEmployeeId, table.targetEmployeeId)
      .where(sql`${table.status} = 'active'`),
    index("sales_tail_mappings_viewer_idx").on(table.viewerEmployeeId),
    index("sales_tail_mappings_target_idx").on(table.targetEmployeeId),
    check(
      "sales_tail_mappings_distinct_check",
      sql`${table.viewerEmployeeId} <> ${table.targetEmployeeId}`,
    ),
    check("sales_tail_mappings_status_check", sql`${table.status} in ('active', 'removed')`),
  ],
);

export const salesEmployeeHistory = salesSchema.table(
  "employee_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    kind: text().notNull(),
    changes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    actorId: uuid("actor_id").references(() => backofficeUsers.id),
    reason: text(),
    requestId: text("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_employee_history_emp_time_idx").on(
      table.employeeId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);

export const salesLevelHistory = salesSchema.table(
  "level_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    levelId: uuid("level_id")
      .notNull()
      .references(() => salesLevels.id),
    kind: text().notNull(),
    changes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    actorId: uuid("actor_id").references(() => backofficeUsers.id),
    reason: text(),
    requestId: text("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_level_history_level_time_idx").on(
      table.levelId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);

export const salesDevices = salesSchema.table(
  "devices",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    installId: text("install_id").notNull(),
    model: text().notNull(),
    appVersion: text("app_version").notNull(),
    publicKey: text("public_key").notNull(),
    status: text({ enum: ["active", "revoked"] })
      .notNull()
      .default("active"),
    revokedReason: text("revoked_reason"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    boundAt: timestamp("bound_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_devices_active_employee_idx")
      .on(table.employeeId)
      .where(sql`${table.status} = 'active'`),
    index("sales_devices_employee_idx").on(table.employeeId),
    check("sales_devices_status_check", sql`${table.status} in ('active', 'revoked')`),
  ],
);

export const salesSessions = salesSchema.table(
  "sessions",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    surface: text({ enum: ["sales", "field"] }).notNull(),
    deviceId: uuid("device_id").references(() => salesDevices.id),
    generation: integer().notNull(),
    status: text({ enum: ["active", "replaced", "ended"] })
      .notNull()
      .default("active"),
    endedReason: text("ended_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("sales_sessions_active_employee_idx")
      .on(table.employeeId)
      .where(sql`${table.status} = 'active'`),
    index("sales_sessions_employee_idx").on(table.employeeId),
    check("sales_sessions_surface_check", sql`${table.surface} in ('sales', 'field')`),
    check("sales_sessions_status_check", sql`${table.status} in ('active', 'replaced', 'ended')`),
  ],
);

export const salesRefreshTokens = salesSchema.table(
  "refresh_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => salesDevices.id),
    familyId: uuid("family_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    generation: integer().notNull(),
    status: text({ enum: ["active", "rotated", "revoked"] })
      .notNull()
      .default("active"),
    revokedReason: text("revoked_reason"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("sales_refresh_tokens_employee_idx").on(table.employeeId),
    index("sales_refresh_tokens_family_idx").on(table.familyId),
    index("sales_refresh_tokens_device_idx").on(table.deviceId),
    check(
      "sales_refresh_tokens_status_check",
      sql`${table.status} in ('active', 'rotated', 'revoked')`,
    ),
  ],
);

export const salesLeads = salesSchema.table("leads", {
  id: uuid().primaryKey().defaultRandom(),
  customerType: text("customer_type", { enum: ["agent", "merchant"] }).notNull(),
  outcome: text({ enum: ["prospect", "onboarding", "not_interested"] }).notNull(),
  status: text({
    enum: [
      "new",
      "onboarding_in_progress",
      "kyc_submitted",
      "approved",
      "rejected",
      "not_interested",
    ],
  }).notNull(),
  customerName: text("customer_name").notNull(),
  shopName: text("shop_name").notNull(),
  rmn: text().notNull(),
  shopPhotoFileId: uuid("shop_photo_file_id").notNull(),
  latitude: doublePrecision().notNull(),
  longitude: doublePrecision().notNull(),
  accuracyM: doublePrecision("accuracy_m").notNull(),
  locationFixAt: timestamp("location_fix_at", { withTimezone: true }).notNull(),
  shopAddress: text("shop_address").notNull(),
  pincode: text().notNull(),
  city: text().notNull(),
  district: text().notNull(),
  state: text().notNull(),
  businessType: text("business_type").notNull(),
  businessPotential: text("business_potential").notNull(),
  remarks: text(),
  nextVisitAt: timestamp("next_visit_at", { withTimezone: true }),
  email: text(),
  alternateMobile: text("alternate_mobile"),
  productsInterested: text("products_interested").array().notNull().default([]),
  competitor: text(),
  ownerEmployeeId: uuid("owner_employee_id")
    .notNull()
    .references(() => salesEmployees.id),
  createdByEmployeeId: uuid("created_by_employee_id")
    .notNull()
    .references(() => salesEmployees.id),
  applicationId: uuid("application_id"),
  agentId: uuid("agent_id"),
  formSubmittedAt: timestamp("form_submitted_at", { withTimezone: true }).notNull().defaultNow(),
  kycSubmittedAt: timestamp("kyc_submitted_at", { withTimezone: true }),
  idempotencyKey: uuid("idempotency_key").notNull(),
  requestHash: text("request_hash").notNull(),
  version: integer().notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salesLeadEvents = salesSchema.table("lead_events", {
  id: uuid().primaryKey().defaultRandom(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => salesLeads.id),
  eventType: text("event_type", {
    enum: ["created", "edited", "status_changed", "remapped", "reopened", "deactivation_transfer"],
  }).notNull(),
  actorType: text("actor_type", { enum: ["employee", "admin", "system"] }).notNull(),
  actorEmployeeId: uuid("actor_employee_id").references(() => salesEmployees.id),
  actorAdminId: uuid("actor_admin_id").references(() => backofficeUsers.id),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  fromOwnerId: uuid("from_owner_id").references(() => salesEmployees.id),
  toOwnerId: uuid("to_owner_id").references(() => salesEmployees.id),
  changes: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  remark: text(),
  requestId: text("request_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salesAssistTickets = salesSchema.table("assist_tickets", {
  id: uuid().primaryKey().defaultRandom(),
  ticketHash: text("ticket_hash").notNull().unique(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => salesLeads.id),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => salesEmployees.id),
  employeeSessionId: uuid("employee_session_id").notNull(),
  deviceId: uuid("device_id").notNull(),
  status: text({ enum: ["issued", "consumed", "superseded"] })
    .notNull()
    .default("issued"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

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
    actorId: uuid("actor_id").references(() => backofficeUsers.id),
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

export const onboardingBindings = pgTable("onboarding_bindings", {
  scope: text().primaryKey(),
  clientRef: uuid("client_ref").notNull().defaultRandom(),
  pendingEnc: text("pending_enc"),
  applicationId: uuid("application_id").unique(),
  verifiedEmailEnc: text("verified_email_enc"),
  panHash: text("pan_hash").unique(),
  configVersion: integer("config_version"),
  assistedByRef: uuid("assisted_by_ref"),
  assistLeadId: uuid("assist_lead_id").references(() => salesLeads.id),
  assistEmployeeId: uuid("assist_employee_id").references(() => salesEmployees.id),
  assistTicketId: uuid("assist_ticket_id").references(() => salesAssistTickets.id),
});

export const salesVisits = salesSchema.table("visits", {
  id: uuid().primaryKey().defaultRandom(),
  subjectType: text("subject_type", { enum: ["lead", "joiner", "overdue_loan"] }).notNull(),
  subjectId: uuid("subject_id").notNull(),
  interactionType: text("interaction_type", { enum: ["visit", "call"] })
    .notNull()
    .default("visit"),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => salesEmployees.id),
  shopPhotoFileId: uuid("shop_photo_file_id"),
  latitude: doublePrecision(),
  longitude: doublePrecision(),
  accuracyM: doublePrecision("accuracy_m"),
  locationFixAt: timestamp("location_fix_at", { withTimezone: true }),
  distanceM: doublePrecision("distance_m"),
  outcome: text().notNull(),
  remarks: text(),
  nextVisitAt: timestamp("next_visit_at", { withTimezone: true }),
  paymentMade: boolean("payment_made"),
  paymentAmountPaise: bigint("payment_amount_paise", { mode: "number" }),
  paymentProofFileId: uuid("payment_proof_file_id"),
  nonPaymentReason: text("non_payment_reason"),
  shopAddress: text("shop_address"),
  pincode: text(),
  alternateMobile: text("alternate_mobile"),
  clientKey: uuid("client_key").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salesOverdueUploadBatches = salesSchema.table(
  "overdue_upload_batches",
  {
    id: uuid().primaryKey().defaultRandom(),
    fileDigest: text("file_digest").notNull(),
    asOfDate: date("as_of_date").notNull(),
    isCorrection: boolean("is_correction").notNull().default(false),
    reason: text().notNull(),
    totalRows: integer("total_rows").notNull(),
    addedCount: integer("added_count").notNull(),
    updatedCount: integer("updated_count").notNull(),
    unchangedCount: integer("unchanged_count").notNull(),
    removedCount: integer("removed_count").notNull(),
    warningCount: integer("warning_count").notNull().default(0),
    uploadedBy: uuid("uploaded_by").references(() => backofficeUsers.id),
    requestId: text("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_overdue_batches_created_idx").on(table.createdAt.desc(), table.id.desc()),
    index("sales_overdue_batches_as_of_idx").on(table.asOfDate.desc(), table.createdAt.desc()),
    check("sales_overdue_batches_digest_check", sql`${table.fileDigest} ~ '^[0-9a-f]{64}$'`),
    check(
      "sales_overdue_batches_counts_check",
      sql`${table.totalRows} > 0 AND ${table.addedCount} >= 0 AND ${table.updatedCount} >= 0 AND ${table.unchangedCount} >= 0 AND ${table.removedCount} >= 0 AND ${table.warningCount} >= 0`,
    ),
  ],
);

export const salesOverdueLoans = salesSchema.table(
  "overdue_loans",
  {
    id: uuid().primaryKey().defaultRandom(),
    loanId: text("loan_id").notNull().unique(),
    customerName: text("customer_name").notNull(),
    customerMobile: text("customer_mobile").notNull(),
    customerType: text("customer_type", { enum: ["agent", "merchant"] }).notNull(),
    overdueAmountPaise: bigint("overdue_amount_paise", { mode: "number" }).notNull(),
    dpd: integer().notNull(),
    assignedEmployeeId: uuid("assigned_employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    asOfDate: date("as_of_date").notNull(),
    shopAddress: text("shop_address").notNull(),
    pincode: text().notNull(),
    agentCode: text("agent_code"),
    agentId: uuid("agent_id").references(() => agents.id),
    shopName: text("shop_name"),
    alternateMobile: text("alternate_mobile"),
    lender: text(),
    loanAmountPaise: bigint("loan_amount_paise", { mode: "number" }),
    ediPaise: bigint("edi_paise", { mode: "number" }),
    disbursalDate: date("disbursal_date"),
    lastPaymentDate: date("last_payment_date"),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    listed: boolean().notNull().default(true),
    firstSeenBatchId: uuid("first_seen_batch_id")
      .notNull()
      .references(() => salesOverdueUploadBatches.id),
    lastSeenBatchId: uuid("last_seen_batch_id")
      .notNull()
      .references(() => salesOverdueUploadBatches.id),
    version: integer().notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_overdue_loans_listed_employee_idx")
      .on(table.assignedEmployeeId, table.dpd.desc(), table.id.desc())
      .where(sql`${table.listed} = true`),
    index("sales_overdue_loans_agent_idx")
      .on(table.agentId)
      .where(sql`${table.agentId} IS NOT NULL`),
    check(
      "sales_overdue_loans_customer_type_check",
      sql`${table.customerType} in ('agent', 'merchant')`,
    ),
    check("sales_overdue_loans_amount_check", sql`${table.overdueAmountPaise} > 0`),
    check("sales_overdue_loans_dpd_check", sql`${table.dpd} >= 0`),
    check(
      "sales_overdue_loans_loan_amount_check",
      sql`${table.loanAmountPaise} IS NULL OR ${table.loanAmountPaise} > 0`,
    ),
    check("sales_overdue_loans_edi_check", sql`${table.ediPaise} IS NULL OR ${table.ediPaise} > 0`),
  ],
);

export const salesOverdueLoanHistory = salesSchema.table(
  "overdue_loan_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    overdueLoanId: uuid("overdue_loan_id")
      .notNull()
      .references(() => salesOverdueLoans.id),
    loanId: text("loan_id").notNull(),
    batchId: uuid("batch_id").references(() => salesOverdueUploadBatches.id),
    eventType: text("event_type", {
      enum: [
        "upload_add",
        "upload_update",
        "upload_remove",
        "upload_return",
        "deactivation_transfer",
      ],
    }).notNull(),
    customerName: text("customer_name").notNull(),
    customerMobile: text("customer_mobile").notNull(),
    customerType: text("customer_type", { enum: ["agent", "merchant"] }).notNull(),
    overdueAmountPaise: bigint("overdue_amount_paise", { mode: "number" }).notNull(),
    dpd: integer().notNull(),
    assignedEmployeeId: uuid("assigned_employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    asOfDate: date("as_of_date").notNull(),
    shopAddress: text("shop_address").notNull(),
    pincode: text().notNull(),
    agentCode: text("agent_code"),
    agentId: uuid("agent_id").references(() => agents.id),
    shopName: text("shop_name"),
    alternateMobile: text("alternate_mobile"),
    lender: text(),
    loanAmountPaise: bigint("loan_amount_paise", { mode: "number" }),
    ediPaise: bigint("edi_paise", { mode: "number" }),
    disbursalDate: date("disbursal_date"),
    lastPaymentDate: date("last_payment_date"),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    listed: boolean().notNull(),
    actorId: uuid("actor_id").references(() => backofficeUsers.id),
    reason: text(),
    requestId: text("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_overdue_history_loan_time_idx").on(
      table.overdueLoanId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("sales_overdue_history_batch_idx")
      .on(table.batchId)
      .where(sql`${table.batchId} IS NOT NULL`),
    check(
      "sales_overdue_history_event_type_check",
      sql`${table.eventType} in ('upload_add', 'upload_update', 'upload_remove', 'upload_return', 'deactivation_transfer')`,
    ),
    check(
      "sales_overdue_history_customer_type_check",
      sql`${table.customerType} in ('agent', 'merchant')`,
    ),
  ],
);

export const salesReportDefinitions = salesSchema.table(
  "report_definitions",
  {
    id: uuid().primaryKey().defaultRandom(),
    status: text({ enum: ["active", "archived"] })
      .notNull()
      .default("active"),
    // The composite key to report_versions(report_id, id) lives in the migration.
    publishedVersionId: uuid("published_version_id"),
    version: integer().notNull().default(1),
    createdBy: uuid("created_by").references(() => backofficeUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("sales_report_definitions_status_check", sql`${table.status} in ('active', 'archived')`),
  ],
);

/** Never changed after insert; publishing moves the pointer on the definition. */
export const salesReportVersions = salesSchema.table(
  "report_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => salesReportDefinitions.id),
    versionNo: integer("version_no").notNull(),
    nameEn: text("name_en").notNull(),
    nameHi: text("name_hi").notNull(),
    groupEn: text("group_en").notNull(),
    groupHi: text("group_hi").notNull(),
    sort: integer().notNull().default(0),
    roleIds: uuid("role_ids").array().notNull().default([]),
    config: jsonb().$type<Record<string, unknown>>().notNull(),
    createdBy: uuid("created_by").references(() => backofficeUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("sales_report_versions_no_check", sql`${table.versionNo} > 0`),
    unique("sales_report_versions_report_id_key").on(table.reportId, table.id),
    unique("sales_report_versions_report_no_key").on(table.reportId, table.versionNo),
  ],
);
