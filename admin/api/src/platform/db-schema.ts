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
  uniqueIndex,
  boolean,
  check,
  date,
  doublePrecision,
  bigint,
  customType,
  index,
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
