import type { CaptureContext } from "../core/contract/capture-context.js";
import { getRequestGeo, type RequestGeo } from "./request-geo.js";
import type { IntegrityAuditRecord, LocationCheckSummary } from "./integrity/types.js";
import { sql } from "drizzle-orm";
import type { CashBranch, DepositDetails } from "../modules/credit/deposit-schemas.js";
import type { OnboardingConfig } from "../modules/onboarding/config-schema.js";
import { sdkFiles } from "../modules/sdk/schema.js";
import {
  pgTable,
  pgSchema,
  pgSequence,
  uuid,
  varchar,
  text,
  inet,
  doublePrecision,
  jsonb,
  timestamp,
  smallint,
  integer,
  primaryKey,
  unique,
  uniqueIndex,
  index,
  boolean,
  check,
  bigint,
  date,
  customType,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const auditLog = pgTable(
  "audit_log",
  {
    geo: jsonb()
      .$type<RequestGeo>()
      .$defaultFn(() => getRequestGeo() ?? sql`NULL`),
    id: uuid().defaultRandom().notNull(),
    actorId: uuid("actor_id"),
    action: text().notNull(),
    target: text(),
    ip: inet(),
    requestId: text("request_id").notNull(),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.id, table.at] }),
    index("audit_log_login_activity_idx").on(table.actorId, table.at.desc(), table.id.desc())
      .where(sql`${table.actorId} is not null and ${table.action} in (
        'auth.login.denied', 'auth.factor.accepted', 'auth.factor.denied',
        'auth.logout', 'auth.sessions.revoked'
      )`),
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

export const agentCodeSeq = pgSequence("agent_code_seq", { startWith: 10000001 });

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

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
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
  },
  (table) => [
    check("support_tickets_status_check", sql`${table.status} in ('open','in_review','resolved')`),
    index("support_tickets_agent_recent_idx").on(
      table.agentId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
  ],
);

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
    passwordResetAt: timestamp("password_reset_at", { withTimezone: true }),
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

// Versioned identity proofs for password and PIN recovery.
export const agentIdentityProofs = pgTable("agent_identity_proofs", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => agents.id),
  panHmac: text("pan_hmac"),
  dobHmac: text("dob_hmac"),
  pepperVersion: text("pepper_version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const devices = pgTable(
  "devices",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    label: text().notNull(),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    trusted: boolean().notNull().default(false),
  },
  (table) => [index("devices_agent_idx").on(table.agentId)],
);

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

export const pushTokens = pgTable(
  "push_tokens",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id),
    token: text().notNull().unique(),
    platform: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsed: timestamp("last_used", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    index("push_tokens_agent_idx").on(table.agentId),
    uniqueIndex("push_tokens_device_idx").on(table.deviceId),
    check("push_tokens_platform_check", sql`${table.platform} in ('web','android','ios')`),
  ],
);

// Fictional test-server fixtures; provisioning may only reset agents listed here.
export const testAgents = pgTable("test_agents", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => agents.id),
  fixture: text().notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const transactions = pgTable(
  "transactions",
  {
    geo: jsonb()
      .$type<RequestGeo>()
      .$defaultFn(() => getRequestGeo() ?? sql`NULL`),
    id: uuid().primaryKey(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    service: text().notNull(),
    amount: bigint({ mode: "number" }).notNull(),
    state: text().notNull(),
    reasonCode: text("reason_code"),
    coreId: text("core_id").unique(),
    moneyParity: jsonb("money_parity"),
    partnerRef: text("partner_ref"),
    deadlineAt: timestamp("deadline_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }),
    checkAttempts: integer("check_attempts").notNull().default(0),
  },
  (t) => [
    check(
      "transactions_amount_check",
      sql`${t.amount} > 0 or (${t.service} = 'aeps' and ${t.amount} = 0)`,
    ),
    check("transactions_state_check", sql`${t.state} in ('pending','success','failed','reversed')`),
    index("transactions_agent_created_idx").on(t.agentId, t.createdAt.desc()),
    index("transactions_pending_check_idx")
      .on(t.nextCheckAt)
      .where(sql`${t.state} = 'pending'`),
  ],
);

export const rechargeReceipts = pgTable("recharge_receipts", {
  transactionId: uuid("transaction_id")
    .primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  kind: text().notNull(),
  operatorName: text("operator_name").notNull(),
  circleName: text("circle_name"),
  numberLast4: varchar("number_last4", { length: 4 }).notNull(),
  // Sealed full number (key version + ciphertext); null on rows from before it existed.
  numberEnc: text("number_enc"),
});

export const bbpsReceipts = pgTable("bbps_receipts", {
  transactionId: uuid("transaction_id")
    .primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  billerName: text("biller_name").notNull(),
  category: text().notNull(),
  paramsMasked: jsonb("params_masked").$type<Record<string, string>>().notNull(),
  customerName: text("customer_name"),
  billNumber: text("bill_number"),
  // Sealed JSON of the full biller params; null on rows from before it existed.
  paramsEnc: text("params_enc"),
  paymentSummary: jsonb("payment_summary").$type<{
    billAmount: number;
    fee: number;
    card?: { last4: string; network: "visa" | "mastercard" | "rupay" | "amex" | "other" };
    payerDocumentMasked?: string;
  }>(),
});

export const dmtReceipts = pgTable("dmt_receipts", {
  transactionId: uuid("transaction_id")
    .primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  kind: text().notNull(),
  senderMobileEnc: text("sender_mobile_enc").notNull(),
  beneficiaryName: text("beneficiary_name").notNull(),
  bankName: text("bank_name").notNull(),
  accountNumberEnc: text("account_number_enc").notNull(),
  ifsc: text().notNull(),
  mode: text(),
  fee: integer().notNull(),
  verificationRefEnc: text("verification_ref_enc"),
  verificationRefHash: text("verification_ref_hash"),
});

// Full account numbers of beneficiaries added through the BFF, sealed, for receipts only.
export const dmtBeneficiaryAccounts = pgTable("dmt_beneficiary_accounts", {
  beneficiaryId: uuid("beneficiary_id").primaryKey(),
  accountNumberEnc: text("account_number_enc").notNull(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
});

export const settlementSlips = pgTable(
  "settlement_slips",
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
    dataEnc: text("data_enc").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "settlement_slips_type_check",
      sql`${t.contentType} in ('image/png','image/jpeg','application/pdf')`,
    ),
    check("settlement_slips_size_check", sql`${t.size} between 1 and 1048576`),
  ],
);

export const settlementAccounts = pgTable("settlement_accounts", {
  accountId: uuid("account_id").primaryKey(),
  agentId: uuid("agent_id")
    .notNull()
    .references(() => agents.id),
  accountNumberEnc: text("account_number_enc").notNull(),
  slipId: uuid("slip_id")
    .unique()
    .references(() => settlementSlips.id),
});

export const settlementReceipts = pgTable(
  "settlement_receipts",
  {
    transactionId: uuid("transaction_id")
      .primaryKey()
      .references(() => transactions.id, { onDelete: "cascade" }),
    kind: text({ enum: ["verify", "payout"] }).notNull(),
    accountId: uuid("account_id"),
    accountNumberEnc: text("account_number_enc").notNull(),
    ifsc: text().notNull(),
    bankName: text("bank_name").notNull(),
    holderName: text("holder_name"),
    mode: text({ enum: ["imps", "neft"] }),
    amount: bigint({ mode: "number" }).notNull(),
    fee: bigint({ mode: "number" }).notNull(),
    gst: bigint({ mode: "number" }).notNull(),
    quoteRef: text("quote_ref"),
    verificationRefEnc: text("verification_ref_enc"),
    verificationRefHash: text("verification_ref_hash"),
    utr: text(),
  },
  (t) => [index("settlement_receipts_quote_ref_idx").on(t.quoteRef)],
);

export const aepsReceipts = pgTable("aeps_receipts", {
  transactionId: uuid("transaction_id")
    .primaryKey()
    .references(() => transactions.id, { onDelete: "cascade" }),
  kind: text().notNull(),
  iin: varchar({ length: 6 }).notNull(),
  bankName: text("bank_name"),
  customerMobileEnc: text("customer_mobile_enc").notNull(),
  agentAuthRequired: boolean("agent_auth_required").notNull().default(false),
});

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    key: uuid().notNull(),
    operation: text().notNull(),
    requestHash: text("request_hash").notNull(),
    resourceId: uuid("resource_id"),
    responseStatus: integer("response_status").notNull(),
    responseEnc: text("response_enc"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.agentId, t.key] }),
    index("idempotency_expires_idx").on(t.expiresAt),
  ],
);

export const coreFeedCursors = pgTable("core_feed_cursors", {
  name: text().primaryKey(),
  cursor: text().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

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
    expiredAt: timestamp("expired_at", { withTimezone: true }),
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
    geo: jsonb()
      .$type<RequestGeo>()
      .$defaultFn(() => getRequestGeo() ?? sql`NULL`),
    wallet: text({ enum: ["main", "pg"] })
      .notNull()
      .default("main"),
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
    branchCode: text("branch_code"),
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
    check("credit_requests_wallet_check", sql`${t.wallet} in ('main','pg')`),
    check("credit_requests_mode_check", sql`${t.mode} in ('neft','rtgs','imps','cash')`),
    check("credit_requests_amount_check", sql`${t.amount} > 0`),
    check(
      "credit_requests_utr_check",
      sql`(${t.utr} is null and ${t.mode} = 'cash') or (${t.utr} is not null and ${t.utr} ~ '^[A-Z0-9]{6,22}$')`,
    ),
    check("credit_requests_branch_check", sql`char_length(${t.branch}) <= 60`),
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

export const creditEdits = pgTable(
  "credit_edits",
  {
    geo: jsonb()
      .$type<RequestGeo>()
      .$defaultFn(() => getRequestGeo() ?? sql`NULL`),
    id: uuid().primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => creditRequests.id),
    slipId: uuid("slip_id")
      .notNull()
      .references(() => creditSlips.id),
    previousSlipId: uuid("previous_slip_id").references(() => creditSlips.id),
    previous: jsonb()
      .$type<{
        depositDate: string;
        utr: string | null;
        branch: string | null;
        branchCode: string | null;
        remarks: string | null;
      }>()
      .notNull(),
    depositDate: date("deposit_date").notNull(),
    utr: text(),
    branch: text().notNull(),
    branchCode: text("branch_code").notNull(),
    remarks: text().notNull(),
    status: text({ enum: ["queued", "applied", "rejected"] })
      .notNull()
      .default("queued"),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    check("credit_edits_status_check", sql`${t.status} in ('queued','applied','rejected')`),
    uniqueIndex("credit_edits_queued_request_idx")
      .on(t.requestId)
      .where(sql`${t.status} = 'queued'`),
    index("credit_edits_slip_idx").on(t.slipId),
    index("credit_edits_previous_slip_idx").on(t.previousSlipId),
  ],
);

export const creditDecisions = pgTable(
  "credit_decisions",
  {
    geo: jsonb()
      .$type<RequestGeo>()
      .$defaultFn(() => getRequestGeo() ?? sql`NULL`),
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

// Agent profile: BFF-owned until Core exposes agent master data.
export const agentProfiles = pgTable("agent_profiles", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => agents.id),
  businessName: text("business_name").notNull(),
  emailEnc: text("email_enc"),
  line1Enc: text("line1_enc").notNull(),
  line2Enc: text("line2_enc"),
  pinCode: text("pin_code").notNull(),
  postOffice: text("post_office").notNull(),
  district: text().notNull(),
  state: text().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Small sample directory; replace with the full India Post dataset when Core owns it.
export const postalCodes = pgTable(
  "postal_codes",
  {
    pinCode: text("pin_code").notNull(),
    postOffice: text("post_office").notNull(),
    district: text().notNull(),
    state: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pinCode, t.postOffice] }),
    check("postal_codes_pin_check", sql`${t.pinCode} ~ '^[1-9][0-9]{5}$'`),
  ],
);

export const agentIibfCertificates = pgTable(
  "agent_iibf_certificates",
  {
    agentId: uuid("agent_id")
      .primaryKey()
      .references(() => agents.id),
    contentType: text("content_type", {
      enum: ["image/png", "image/jpeg", "application/pdf"],
    }).notNull(),
    size: integer().notNull(),
    sha256: text().notNull(),
    data: bytea().notNull(),
    status: text()
      .$type<"pending_review" | "approved" | "rejected">()
      .notNull()
      .default("pending_review"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    reviewReason: text("review_reason"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "agent_iibf_certificates_type_check",
      sql`${t.contentType} in ('image/png','image/jpeg','application/pdf')`,
    ),
    check(
      "agent_iibf_certificates_size_check",
      sql`${t.size} between 1 and 1048576 and ${t.size} = octet_length(${t.data})`,
    ),
    check(
      "agent_iibf_certificates_status_check",
      sql`${t.status} in ('pending_review','approved','rejected')`,
    ),
  ],
);

export const agentReferralCodes = pgTable(
  "agent_referral_codes",
  {
    agentId: uuid("agent_id")
      .primaryKey()
      .references(() => agents.id),
    code: text().notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("agent_referral_codes_code_check", sql`${t.code} ~ '^[A-Z0-9]{8}$'`)],
);

export const agentReferrals = pgTable(
  "agent_referrals",
  {
    referredAgentId: uuid("referred_agent_id")
      .primaryKey()
      .references(() => agents.id),
    referrerId: uuid("referrer_id")
      .notNull()
      .references(() => agents.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("agent_referrals_referrer_idx").on(t.referrerId, t.createdAt.desc())],
);

export const termsAcceptances = pgTable(
  "terms_acceptances",
  {
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    document: text().$type<"terms" | "referral_terms">().notNull(),
    version: text().notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.agentId, t.document, t.version] }),
    check("terms_acceptances_document_check", sql`${t.document} in ('terms','referral_terms')`),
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

export const onboardingDocuments = pgTable(
  "onboarding_documents",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => onboardingBindings.applicationId, { onDelete: "cascade" }),
    type: text().notNull(),
    sha256: text().notNull(),
    dataEnc: text("data_enc").notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.applicationId, table.type, table.sha256] })],
);

// Readers showing context must filter status = 'active' unless serving audit or KYC review.
export const onboardingRequestContext = pgTable(
  "onboarding_request_context",
  {
    id: uuid().defaultRandom().primaryKey(),
    applicationId: uuid("application_id"),
    sessionId: uuid("session_id"),
    challengeId: uuid("challenge_id"),
    requestId: text("request_id").notNull(),
    route: text().notNull(),
    method: text().notNull(),
    androidId: text("android_id"),
    installId: uuid("install_id"),
    app: text(),
    device: jsonb().$type<{ manufacturer: string; model: string }>(),
    os: text(),
    networkType: text("network_type"),
    carrier: text(),
    latitude: doublePrecision(),
    longitude: doublePrecision(),
    accuracyM: bigint("accuracy_m", { mode: "number" }),
    precise: boolean(),
    mock: boolean(),
    fixAt: timestamp("fix_at", { withTimezone: true }),
    geocode: jsonb().$type<CaptureContext["geocode"]>(),
    serverIp: inet("server_ip").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    status: text().notNull().default("active"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
  },
  (table) => [
    index("onboarding_request_context_application_created_idx").on(
      table.applicationId,
      table.createdAt,
    ),
    index("onboarding_request_context_active_created_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'active'`),
    check(
      "onboarding_request_context_status_check",
      sql`${table.status} in ('active','retention_expired')`,
    ),
  ],
);

export const onboardingConfigs = pgTable(
  "onboarding_configs",
  {
    id: uuid().defaultRandom().primaryKey(),
    version: integer().notNull().unique(),
    status: text().notNull(),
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

export const standaloneServices = ["cms", "insurance", "pg", "upi", "network"] as const;
export type StandaloneService = (typeof standaloneServices)[number];

export const standaloneStatuses = [
  "unconfirmed",
  "pending",
  "success",
  "failed",
  "expired",
  "cancelled",
  "late_refunded",
  "late_credited",
] as const;
export type StandaloneStatus = (typeof standaloneStatuses)[number];

export const standaloneTransactions = pgTable(
  "standalone_transactions",
  {
    geo: jsonb()
      .$type<RequestGeo>()
      .$defaultFn(() => getRequestGeo() ?? sql`NULL`),
    id: uuid().primaryKey(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    service: text().$type<StandaloneService>().notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    coreId: text("core_id"),
    status: text().$type<StandaloneStatus>().notNull(),
    reasonCode: text("reason_code"),
    deadlineAt: timestamp("deadline_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }),
    checkAttempts: integer("check_attempts").notNull().default(0),
    integrity: jsonb().$type<IntegrityAuditRecord>(),
    locationCheck: jsonb("location_check").$type<LocationCheckSummary>(),
  },
  (t) => [
    check(
      "standalone_transactions_service_check",
      sql`${t.service} in ('cms','insurance','pg','upi','network')`,
    ),
    check(
      "standalone_transactions_status_check",
      sql`${t.status} in ('unconfirmed','pending','success','failed','expired','cancelled','late_refunded','late_credited')`,
    ),
    uniqueIndex("standalone_transactions_agent_idem_idx").on(t.agentId, t.idempotencyKey),
    uniqueIndex("standalone_transactions_service_core_idx")
      .on(t.service, t.coreId)
      .where(sql`${t.coreId} is not null`),
    index("standalone_transactions_pending_check_idx")
      .on(t.nextCheckAt)
      .where(sql`${t.status} in ('unconfirmed','pending')`),
    index("standalone_transactions_agent_created_idx").on(t.agentId, t.createdAt.desc()),
  ],
);

export type StandaloneTransactionRow = typeof standaloneTransactions.$inferSelect;
export * from "../modules/sdk/schema.js";

export const appDevices = pgTable(
  "app_devices",
  {
    id: uuid().defaultRandom().primaryKey(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    installId: text("install_id").notNull(),
    model: text().notNull(),
    appVersion: text("app_version").notNull(),
    publicKey: text("public_key").notNull(),
    biometricPublicKey: text("biometric_public_key"),
    status: text({ enum: ["active", "revoked"] })
      .notNull()
      .default("active"),
    revokedReason: text("revoked_reason"),
    boundAt: timestamp("bound_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("app_devices_status_check", sql`${table.status} in ('active', 'revoked')`),
    uniqueIndex("app_devices_one_active_idx")
      .on(table.agentId)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const appRefreshTokens = pgTable(
  "app_refresh_tokens",
  {
    id: uuid().defaultRandom().primaryKey(),
    familyId: uuid("family_id").notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => appDevices.id),
    generation: integer().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    status: text({ enum: ["active", "rotated", "revoked"] })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedReason: text("revoked_reason"),
  },
  (table) => [
    check(
      "app_refresh_tokens_status_check",
      sql`${table.status} in ('active', 'rotated', 'revoked')`,
    ),
    index("app_refresh_tokens_device_idx").on(table.deviceId),
    index("app_refresh_tokens_family_history_idx").on(table.familyId, table.createdAt),
    uniqueIndex("app_refresh_tokens_active_family_idx")
      .on(table.familyId)
      .where(sql`${table.status} = 'active'`),
  ],
);

export const appPins = pgTable(
  "app_pins",
  {
    agentId: uuid("agent_id")
      .primaryKey()
      .references(() => agents.id),
    pinHash: text("pin_hash").notNull(),
    failedCount: integer("failed_count").notNull().default(0),
    failedDay: date("failed_day"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    generation: integer().notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    status: text({ enum: ["active", "reset"] })
      .notNull()
      .default("active"),
  },
  (table) => [check("app_pins_status_check", sql`${table.status} in ('active', 'reset')`)],
);

export const authSettings = pgTable(
  "auth_settings",
  {
    id: smallint().primaryKey(),
    passwordResetCoolOffMinutes: integer("password_reset_cool_off_minutes").notNull(),
  },
  (table) => [
    check("auth_settings_single_row_check", sql`${table.id} = 1`),
    check(
      "auth_settings_cool_off_range_check",
      sql`${table.passwordResetCoolOffMinutes} between 0 and 4320`,
    ),
  ],
);

export const appAuthSettings = pgTable(
  "app_auth_settings",
  {
    id: smallint().primaryKey(),
    simBinding: text("sim_binding", { enum: ["off", "required"] })
      .notNull()
      .default("off"),
    unlockIdleSeconds: integer("unlock_idle_seconds").notNull().default(300),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("app_auth_settings_single_row_check", sql`${table.id} = 1`),
    check("app_auth_settings_sim_binding_check", sql`${table.simBinding} in ('off', 'required')`),
  ],
);

export const sessionLocations = pgTable("session_locations", {
  sessionKey: text("session_key").primaryKey(),
  agentId: uuid("agent_id").notNull(),
  geo: jsonb().$type<RequestGeo>().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
});

export const moneySubmissions = pgTable("money_submissions", {
  id: uuid().primaryKey(),
  agentId: uuid("agent_id").notNull(),
  operation: text().notNull(),
  geo: jsonb().$type<RequestGeo>(),
  integrity: jsonb().$type<IntegrityAuditRecord>(),
  locationCheck: jsonb("location_check").$type<LocationCheckSummary>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const securitySettings = pgTable(
  "security_settings",
  {
    id: smallint().primaryKey(),
    integrityEnforcement: text("integrity_enforcement", {
      enum: ["off", "log_only", "enforce"],
    })
      .notNull()
      .default("off"),
    integrityOnUnavailable: text("integrity_on_unavailable", { enum: ["allow", "block"] })
      .notNull()
      .default("block"),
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
  (table) => [
    check("security_settings_single_row_check", sql`${table.id} = 1`),
    check(
      "security_settings_enforcement_check",
      sql`${table.integrityEnforcement} in ('off', 'log_only', 'enforce')`,
    ),
    check(
      "security_settings_on_unavailable_check",
      sql`${table.integrityOnUnavailable} in ('allow', 'block')`,
    ),
    check(
      "security_settings_single_session_check",
      sql`${table.singleSession} in ('off', 'web_and_app_each', 'one_total')`,
    ),
  ],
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

export const salesLeads = salesSchema.table(
  "leads",
  {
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
    shopPhotoFileId: uuid("shop_photo_file_id")
      .notNull()
      .references(() => sdkFiles.id),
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
  },
  (table) => [
    uniqueIndex("sales_leads_open_rmn_idx")
      .on(table.rmn)
      .where(
        sql`${table.status} in ('new', 'onboarding_in_progress', 'kyc_submitted', 'rejected')`,
      ),
    index("sales_leads_fix_idx").on(table.locationFixAt),
    uniqueIndex("sales_leads_creator_idem_idx").on(table.createdByEmployeeId, table.idempotencyKey),
    index("sales_leads_owner_status_idx").on(
      table.ownerEmployeeId,
      table.status,
      table.createdAt.desc(),
    ),
    index("sales_leads_rmn_idx").on(table.rmn),
    uniqueIndex("sales_leads_application_idx")
      .on(table.applicationId)
      .where(sql`${table.applicationId} is not null`),
    index("sales_leads_form_submitted_idx").on(table.formSubmittedAt.desc()),
    check("sales_leads_customer_type_check", sql`${table.customerType} in ('agent', 'merchant')`),
    check(
      "sales_leads_outcome_check",
      sql`${table.outcome} in ('prospect', 'onboarding', 'not_interested')`,
    ),
    check(
      "sales_leads_status_check",
      sql`${table.status} in ('new', 'onboarding_in_progress', 'kyc_submitted', 'approved', 'rejected', 'not_interested')`,
    ),
    check("sales_leads_rmn_check", sql`${table.rmn} ~ '^[6-9][0-9]{9}$'`),
    check(
      "sales_leads_alternate_mobile_check",
      sql`${table.alternateMobile} is null or ${table.alternateMobile} ~ '^[6-9][0-9]{9}$'`,
    ),
    check("sales_leads_pincode_check", sql`${table.pincode} ~ '^[0-9]{6}$'`),
    check(
      "sales_leads_not_interested_remarks_check",
      sql`${table.status} <> 'not_interested' or (${table.remarks} is not null and length(trim(${table.remarks})) > 0)`,
    ),
    check(
      "sales_leads_prospect_next_visit_check",
      sql`${table.outcome} <> 'prospect' or ${table.nextVisitAt} is not null`,
    ),
    check("sales_leads_version_check", sql`${table.version} >= 1`),
  ],
);

export const salesLeadEvents = salesSchema.table(
  "lead_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => salesLeads.id),
    eventType: text("event_type", {
      enum: [
        "created",
        "edited",
        "status_changed",
        "remapped",
        "reopened",
        "deactivation_transfer",
      ],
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
  },
  (table) => [
    index("sales_lead_events_time_idx").on(table.createdAt),
    index("sales_lead_events_lead_time_idx").on(
      table.leadId,
      table.createdAt.asc(),
      table.id.asc(),
    ),
    check(
      "sales_lead_events_type_check",
      sql`${table.eventType} in ('created', 'edited', 'status_changed', 'remapped', 'reopened', 'deactivation_transfer')`,
    ),
    check(
      "sales_lead_events_actor_type_check",
      sql`${table.actorType} in ('employee', 'admin', 'system')`,
    ),
  ],
);

export const salesAssistTickets = salesSchema.table(
  "assist_tickets",
  {
    id: uuid().primaryKey().defaultRandom(),
    ticketHash: text("ticket_hash").notNull().unique(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => salesLeads.id),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    employeeSessionId: uuid("employee_session_id")
      .notNull()
      .references(() => salesSessions.id),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => salesDevices.id),
    status: text({ enum: ["issued", "consumed", "superseded"] })
      .notNull()
      .default("issued"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("sales_assist_tickets_lead_status_idx").on(table.leadId, table.status),
    index("sales_assist_tickets_employee_idx").on(table.employeeId, table.createdAt.desc()),
    check(
      "sales_assist_tickets_status_check",
      sql`${table.status} in ('issued', 'consumed', 'superseded')`,
    ),
  ],
);

export const salesVisits = salesSchema.table(
  "visits",
  {
    id: uuid().primaryKey().defaultRandom(),
    subjectType: text("subject_type", { enum: ["lead", "joiner", "overdue_loan"] }).notNull(),
    subjectId: uuid("subject_id").notNull(),
    interactionType: text("interaction_type", { enum: ["visit", "call"] })
      .notNull()
      .default("visit"),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    shopPhotoFileId: uuid("shop_photo_file_id").references(() => sdkFiles.id),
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
    paymentProofFileId: uuid("payment_proof_file_id").references(() => sdkFiles.id),
    nonPaymentReason: text("non_payment_reason"),
    shopAddress: text("shop_address"),
    pincode: text(),
    alternateMobile: text("alternate_mobile"),
    clientKey: uuid("client_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_visits_employee_client_key_idx").on(table.employeeId, table.clientKey),
    index("sales_visits_subject_created_idx").on(
      table.subjectType,
      table.subjectId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("sales_visits_work_time_idx").on(
      sql`coalesce(${table.locationFixAt}, ${table.createdAt})`,
    ),
    index("sales_visits_employee_created_idx").on(table.employeeId, table.createdAt.desc()),
    check(
      "sales_visits_subject_type_check",
      sql`${table.subjectType} in ('lead', 'joiner', 'overdue_loan')`,
    ),
    check(
      "sales_visits_interaction_type_check",
      sql`${table.interactionType} in ('visit', 'call')`,
    ),
    check("sales_visits_outcome_check", sql`length(trim(${table.outcome})) > 0`),
    check(
      "sales_visits_visit_photo_check",
      sql`${table.interactionType} <> 'visit' OR ${table.shopPhotoFileId} IS NOT NULL`,
    ),
    check(
      "sales_visits_overdue_payment_check",
      sql`${table.subjectType} <> 'overdue_loan' OR (${table.paymentMade} IS NOT NULL AND ((${table.paymentMade} = true AND ${table.paymentAmountPaise} IS NOT NULL AND ${table.paymentAmountPaise} > 0 AND ${table.paymentProofFileId} IS NOT NULL AND ${table.nonPaymentReason} IS NULL) OR (${table.paymentMade} = false AND ${table.paymentAmountPaise} IS NULL AND ${table.paymentProofFileId} IS NULL AND ${table.nonPaymentReason} IS NOT NULL AND length(trim(${table.nonPaymentReason})) > 0)))`,
    ),
  ],
);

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

// Partial read-only mirrors of admin.backoffice_* tables for sales role permission lookup.
// Full table definitions (including indexes, constraints, and write columns) live in admin/api/src/modules/roles/schema.ts.
export const backofficeResponsibilities = adminSchema.table("backoffice_responsibilities", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  status: text({ enum: ["active", "disabled"] })
    .notNull()
    .default("active"),
});

export const backofficeResponsibilityPermissions = adminSchema.table(
  "backoffice_responsibility_permissions",
  {
    id: uuid().primaryKey().defaultRandom(),
    responsibilityId: uuid("responsibility_id")
      .notNull()
      .references(() => backofficeResponsibilities.id),
    permission: text().notNull(),
  },
);

export const backofficeRoles = adminSchema.table("backoffice_roles", {
  id: uuid().primaryKey().defaultRandom(),
  portal: text({ enum: ["admin", "kyc", "support", "sales"] }).notNull(),
  name: text().notNull(),
  status: text({ enum: ["active", "disabled"] })
    .notNull()
    .default("active"),
});

export const backofficeRoleResponsibilities = adminSchema.table(
  "backoffice_role_responsibilities",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => backofficeRoles.id),
    responsibilityId: uuid("responsibility_id")
      .notNull()
      .references(() => backofficeResponsibilities.id),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.responsibilityId] })],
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

/** Background report files. Expiry clears `requestEnc` and `dataEnc`; the row stays. */
export const salesReportExports = salesSchema.table(
  "report_exports",
  {
    id: uuid().primaryKey().defaultRandom(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => salesEmployees.id),
    // The composite key to report_versions(report_id, id) lives in the migration.
    reportId: uuid("report_id").notNull(),
    versionId: uuid("version_id").notNull(),
    language: text({ enum: ["en", "hi"] }).notNull(),
    status: text({ enum: ["queued", "running", "ready", "failed", "expired"] })
      .notNull()
      .default("queued"),
    requestEnc: text("request_enc"),
    dataEnc: text("data_enc"),
    rowCount: integer("row_count"),
    capped: boolean().notNull().default(false),
    failure: text({ enum: ["too_large", "not_allowed", "error"] }),
    attempts: integer().notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("sales_report_exports_open_idx")
      .on(table.employeeId)
      .where(sql`${table.status} in ('queued', 'running')`),
    index("sales_report_exports_employee_idx").on(table.employeeId, table.createdAt.desc()),
    index("sales_report_exports_work_idx")
      .on(table.createdAt)
      .where(sql`${table.status} in ('queued', 'running')`),
    index("sales_report_exports_expiry_idx")
      .on(table.expiresAt)
      .where(sql`${table.status} = 'ready'`),
    check("sales_report_exports_language_check", sql`${table.language} in ('en', 'hi')`),
    check(
      "sales_report_exports_status_check",
      sql`${table.status} in ('queued', 'running', 'ready', 'failed', 'expired')`,
    ),
    check(
      "sales_report_exports_failure_check",
      sql`${table.failure} is null or ${table.failure} in ('too_large', 'not_allowed', 'error')`,
    ),
  ],
);
