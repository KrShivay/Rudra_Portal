import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  bigserial,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { KycReviewDecided } from "../contract/kyc.js";

const time = (name: string) => timestamp(name, { withTimezone: true });
const money = (name: string) => bigint(name, { mode: "number" });

export const wallets = pgTable(
  "wallets",
  {
    agentId: uuid("agent_id").primaryKey(),
    balance: money("balance").notNull(),
    held: money("held").notNull().default(0),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "wallet_balance_check",
      sql`${t.balance} >= 0 and ${t.held} >= 0 and ${t.held} <= ${t.balance}`,
    ),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    clientRef: uuid("client_ref").notNull().unique(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => wallets.agentId),
    service: text("service").notNull(),
    amount: money("amount").notNull(),
    requestHash: text("request_hash").notNull(),
    state: text("state").notNull(),
    reasonCode: text("reason_code"),
    reasonMessage: text("reason_message"),
    partnerRef: text("partner_ref"),
    result: jsonb("result"),
    deadline: time("deadline").notNull(),
    scenario: text("scenario").notNull(),
    resolveAt: time("resolve_at"),
    reverseAt: time("reverse_at"),
    creditAccountRef: text("credit_account_ref"),
    creditUtr: text("credit_utr"),
    decidedBy: uuid("decided_by"),
    decisionNote: text("decision_note"),
    settlementTransferAmount: money("settlement_transfer_amount"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
    completedAt: time("completed_at"),
    reversedAt: time("reversed_at"),
  },
  (t) => [
    check(
      "transaction_state_check",
      sql`${t.state} in ('pending', 'success', 'failed', 'reversed')`,
    ),
    check(
      "transaction_amount_check",
      sql`${t.amount} > 0 or (${t.service} = 'aeps' and ${t.amount} = 0)`,
    ),
    index("transactions_resolve_idx").on(t.resolveAt),
    index("transactions_reverse_idx").on(t.reverseAt),
    index("transactions_credit_utr_idx")
      .on(t.creditAccountRef, t.creditUtr)
      .where(sql`${t.service} = 'credit'`),
    index("transactions_device_agent_created_idx")
      .on(t.agentId, t.createdAt, t.id)
      .where(sql`${t.service} = 'devices'`),
    index("transactions_service_updated_id_idx").on(t.service, t.updatedAt, t.id),
    index("transactions_settlement_agent_day_idx")
      .on(t.agentId, t.createdAt)
      .where(sql`${t.settlementTransferAmount} is not null`),
  ],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    transactionId: text("transaction_id").references(() => transactions.id),
    account: text("account").notNull(),
    direction: text("direction").notNull(),
    amount: money("amount").notNull(),
    balanceAfter: money("balance_after"),
    narration: text("narration").notNull(),
    at: time("at").notNull().defaultNow(),
  },
  (t) => [
    check("ledger_direction_check", sql`${t.direction} in ('credit', 'debit')`),
    check("ledger_amount_check", sql`${t.amount} > 0`),
    index("ledger_account_at_id_idx").on(t.account, t.at, t.id),
    index("ledger_transaction_idx").on(t.transactionId),
  ],
);

export const changes = pgTable("changes", {
  seq: bigserial("seq", { mode: "number" }).primaryKey(),
  transactionId: text("transaction_id")
    .notNull()
    .references(() => transactions.id),
  at: time("at").notNull().defaultNow(),
});

export const scenarioRules = pgTable(
  "scenario_rules",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    agentId: uuid("agent_id"),
    service: text("service"),
    scenario: text("scenario").notNull(),
    remaining: integer("remaining"),
    pendingMs: integer("pending_ms").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [index("scenario_rules_match_idx").on(t.agentId, t.service, t.id)],
);

export const bbpsFetches = pgTable(
  "bbps_fetches",
  {
    ref: text().primaryKey(),
    requestHash: text("request_hash").notNull(),
    bill: jsonb().notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [index("bbps_fetches_expiry_idx").on(t.expiresAt)],
);

// BC (money transfer) simulator data. Aadhaar is stored only masked; OTPs are fixed.
export const dmtSenders = pgTable("dmt_senders", {
  mobile: text().primaryKey(),
  agentId: uuid("agent_id").notNull(),
  name: text().notNull(),
  status: text().notNull(),
  kyc: text().notNull().default("none"),
  aadhaarMasked: text("aadhaar_masked"),
  createdAt: time("created_at").notNull().defaultNow(),
});

export const dmtOtpRequests = pgTable(
  "dmt_otp_requests",
  {
    ref: text().primaryKey(),
    mobile: text()
      .notNull()
      .references(() => dmtSenders.mobile),
    purpose: text().notNull(),
    aadhaarMasked: text("aadhaar_masked"),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [index("dmt_otp_requests_expiry_idx").on(t.expiresAt)],
);

export const dmtBeneficiaries = pgTable(
  "dmt_beneficiaries",
  {
    id: uuid().primaryKey(),
    senderMobile: text("sender_mobile")
      .notNull()
      .references(() => dmtSenders.mobile),
    name: text().notNull(),
    bankName: text("bank_name").notNull(),
    ifsc: text().notNull(),
    accountMasked: text("account_masked").notNull(),
    accountHash: text("account_hash").notNull(),
    verifiedName: text("verified_name"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("dmt_beneficiaries_account_idx").on(t.senderMobile, t.ifsc, t.accountHash)],
);

export const dmtQuotes = pgTable(
  "dmt_quotes",
  {
    ref: text().primaryKey(),
    senderMobile: text("sender_mobile").notNull(),
    kind: text().notNull(),
    mode: text(),
    amount: money("amount").notNull(),
    fee: money("fee").notNull(),
    expiresAt: time("expires_at").notNull(),
    usedBy: uuid("used_by"),
  },
  (t) => [index("dmt_quotes_expiry_idx").on(t.expiresAt)],
);

// One row per BC transaction; beneficiary_id has no foreign key so a beneficiary can be deleted.
export const dmtTransfers = pgTable(
  "dmt_transfers",
  {
    transactionId: text("transaction_id")
      .primaryKey()
      .references(() => transactions.id),
    senderMobile: text("sender_mobile").notNull(),
    beneficiaryId: uuid("beneficiary_id"),
    accountHash: text("account_hash"),
    ifsc: text(),
    verificationUsedAt: time("verification_used_at"),
    kind: text().notNull(),
    amount: money("amount").notNull(),
    verifiedName: text("verified_name"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [index("dmt_transfers_sender_idx").on(t.senderMobile, t.createdAt)],
);

export const aepsAgentAuth = pgTable("aeps_agent_auth", {
  agentId: uuid("agent_id").primaryKey(),
  validUntil: time("valid_until").notNull(),
});

export const settlementAccounts = pgTable(
  "settlement_accounts",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    accountHash: text("account_hash").notNull(),
    accountMasked: text("account_masked").notNull(),
    bankName: text("bank_name").notNull(),
    ifsc: text().notNull(),
    holderName: text("holder_name").notNull(),
    addedAt: time("added_at").notNull(),
    payoutAllowedAt: time("payout_allowed_at").notNull(),
    deletedAt: time("deleted_at"),
  },
  (t) => [
    index("settlement_accounts_agent_idx").on(t.agentId, t.addedAt),
    uniqueIndex("settlement_accounts_active_idx")
      .on(t.agentId, t.ifsc, t.accountHash)
      .where(sql`${t.deletedAt} is null`),
  ],
);

export const settlementVerifications = pgTable(
  "settlement_verifications",
  {
    ref: text()
      .primaryKey()
      .references(() => transactions.id),
    agentId: uuid("agent_id").notNull(),
    accountHash: text("account_hash").notNull(),
    ifsc: text().notNull(),
    verifiedName: text("verified_name").notNull(),
    usedAt: time("used_at"),
  },
  (t) => [index("settlement_verifications_agent_idx").on(t.agentId)],
);

export const settlementQuotes = pgTable(
  "settlement_quotes",
  {
    ref: text().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => settlementAccounts.id),
    mode: text().notNull(),
    amount: money("amount").notNull(),
    fee: money("fee").notNull(),
    gst: money("gst").notNull(),
    expiresAt: time("expires_at").notNull(),
    usedBy: uuid("used_by"),
  },
  (t) => [
    index("settlement_quotes_agent_idx").on(t.agentId),
    index("settlement_quotes_expiry_idx").on(t.expiresAt),
  ],
);

// Shipping details are kept out of the transaction feed and statement.
export const deviceBookings = pgTable("device_bookings", {
  transactionId: text("transaction_id")
    .primaryKey()
    .references(() => transactions.id),
  details: jsonb().notNull(),
  dispatchedAt: time("dispatched_at"),
  deliveredAt: time("delivered_at"),
});

// Agent eKYC. Only the masked Aadhaar and the deterministic outcome are kept, never the number.
export const agentKyc = pgTable("agent_kyc", {
  agentId: uuid("agent_id").primaryKey(),
  status: text().notNull(),
  verifiedAt: time("verified_at"),
  rekycDueAt: time("rekyc_due_at"),
  reasonCode: text("reason_code"),
  reasonMessage: text("reason_message"),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const agentKycSessions = pgTable("agent_kyc_sessions", {
  ref: uuid().primaryKey(),
  agentId: uuid("agent_id").notNull(),
  mode: text().notNull(),
  aadhaarMasked: text("aadhaar_masked").notNull(),
  outcome: text().notNull(),
  step: text().notNull(),
  sends: integer().notNull().default(1),
  attempts: integer().notNull().default(0),
  sentAt: time("sent_at").notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
});

export const partnerKycItems = pgTable(
  "partner_kyc_items",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    name: text().notNull(),
    mobileMasked: text("mobile_masked").notNull(),
    status: text().notNull(),
    reasonCode: text("reason_code"),
    reasonMessage: text("reason_message"),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [index("partner_kyc_items_agent_idx").on(t.agentId, t.updatedAt, t.id)],
);

// FOS / sub-agent management. A manager row makes an agent a distributor for the simulator.
export const subagentManagers = pgTable("subagent_managers", {
  agentId: uuid("agent_id").primaryKey(),
  limit: money("limit").notNull(),
  services: jsonb().$type<string[]>().notNull(),
});

export const subAgents = pgTable(
  "sub_agents",
  {
    id: uuid().primaryKey(),
    managerAgentId: uuid("manager_agent_id").notNull(),
    clientRef: uuid("client_ref"),
    requestHash: text("request_hash"),
    mobile: text().notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    address: text().notNull(),
    stateCode: text("state_code").notNull(),
    pinCode: text("pin_code").notNull(),
    status: text().notNull(),
    limit: money("limit").notNull().default(0),
    services: jsonb().$type<string[]>().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sub_agents_mobile_idx").on(t.mobile),
    uniqueIndex("sub_agents_client_ref_idx").on(t.clientRef),
    index("sub_agents_manager_idx").on(t.managerAgentId, t.createdAt, t.id),
  ],
);

export const upiCollections = pgTable(
  "upi_collections",
  {
    id: uuid().primaryKey(),
    clientRef: uuid("client_ref").notNull(),
    agentId: uuid("agent_id").notNull(),
    requestHash: text("request_hash").notNull(),
    customerMobile: text("customer_mobile").notNull(),
    amount: money("amount").notNull(),
    fee: money("fee").notNull(),
    commission: money("commission").notNull(),
    status: text().notNull(),
    // How the customer behaves: success, fail, expire, late_payment or late_credit.
    scenario: text().notNull(),
    payAt: time("pay_at"),
    expiresAt: time("expires_at").notNull(),
    qrPayload: text("qr_payload").notNull(),
    utr: text(),
    reasonCode: text("reason_code"),
    reasonMessage: text("reason_message"),
    walletCredit: money("wallet_credit"),
    paidAt: time("paid_at"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
    completedAt: time("completed_at"),
  },
  (t) => [
    uniqueIndex("upi_collections_client_ref_idx").on(t.clientRef),
    index("upi_collections_agent_created_idx").on(t.agentId, t.createdAt, t.id),
    index("upi_collections_due_idx").on(t.status, t.payAt, t.expiresAt),
    check(
      "upi_collections_status_check",
      sql`${t.status} in ('pending','success','failed','expired','cancelled','late_refunded','late_credited')`,
    ),
  ],
);

export const upiScenarios = pgTable("upi_scenarios", {
  agentId: uuid("agent_id").primaryKey(),
  scenario: text().notNull(),
  paySeconds: integer("pay_seconds").notNull(),
  validitySeconds: integer("validity_seconds"),
});

export const pgAccounts = pgTable(
  "pg_accounts",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    fingerprint: text().notNull(),
    holderName: text("holder_name").notNull(),
    last4: text().notNull(),
    ifsc: text().notNull(),
    status: text().notNull(),
    otpExpiresAt: time("otp_expires_at"),
    attempts: integer().notNull().default(0),
  },
  (t) => [
    uniqueIndex("pg_accounts_agent_fingerprint_idx").on(t.agentId, t.fingerprint),
    check("pg_accounts_status_check", sql`${t.status} in ('pending','active','inactive')`),
  ],
);

export const cmsFetches = pgTable(
  "cms_fetches",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    billerId: text("biller_id").notNull(),
    reference: text().notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [index("cms_fetches_agent_expiry_idx").on(t.agentId, t.expiresAt)],
);

export const cmsPayments = pgTable(
  "cms_payments",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    clientRef: uuid("client_ref").notNull(),
    fetchRef: uuid("fetch_ref").notNull(),
    billerId: text("biller_id").notNull(),
    reference: text().notNull(),
    amount: money("amount").notNull(),
    billerName: text("biller_name").notNull(),
    fee: money("fee").notNull(),
    status: text().notNull(),
    reason: text(),
    createdAt: time("created_at").notNull(),
    completedAt: time("completed_at"),
    resolvesAt: time("resolves_at"),
  },
  (t) => [
    uniqueIndex("cms_payments_ref_idx").on(t.clientRef),
    uniqueIndex("cms_payments_fetch_idx").on(t.fetchRef),
    index("cms_payments_unsettled_or_success_idx")
      .on(t.billerId, t.reference)
      .where(sql`${t.status} in ('pending','success')`),
    index("cms_payments_agent_created_idx").on(t.agentId, t.createdAt, t.id),
    index("cms_payments_pending_idx")
      .on(t.resolvesAt)
      .where(sql`${t.status} = 'pending'`),
    check("cms_payments_status_check", sql`${t.status} in ('pending','success','failed')`),
  ],
);

export const licFetches = pgTable(
  "lic_fetches",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    policyNumber: text("policy_number").notNull(),
    amount: money("amount").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [index("lic_fetches_agent_expiry_idx").on(t.agentId, t.expiresAt)],
);

export const licPayments = pgTable(
  "lic_payments",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    clientRef: uuid("client_ref").notNull(),
    fetchRef: uuid("fetch_ref").notNull(),
    policyNumber: text("policy_number").notNull(),
    amount: money("amount").notNull(),
    fee: money("fee").notNull(),
    status: text().notNull(),
    reason: text(),
    createdAt: time("created_at").notNull(),
    completedAt: time("completed_at"),
    resolvesAt: time("resolves_at"),
  },
  (t) => [
    uniqueIndex("lic_payments_ref_idx").on(t.clientRef),
    uniqueIndex("lic_payments_unsettled_or_success_idx")
      .on(t.policyNumber)
      .where(sql`${t.status} in ('pending','success')`),
    index("lic_payments_agent_created_idx").on(t.agentId, t.createdAt, t.id),
    index("lic_payments_pending_idx")
      .on(t.resolvesAt)
      .where(sql`${t.status} = 'pending'`),
    check("lic_payments_status_check", sql`${t.status} in ('pending','success','failed')`),
  ],
);

export const pgPayments = pgTable(
  "pg_payments",
  {
    id: uuid().primaryKey(),
    agentId: uuid("agent_id").notNull(),
    clientRef: uuid("client_ref").notNull(),
    requestHash: text("request_hash").notNull(),
    checkoutToken: uuid("checkout_token").notNull(),
    accountId: uuid("account_id").references(() => pgAccounts.id),
    accountLast4: text("account_last4"),
    quote: jsonb().notNull(),
    status: text().notNull(),
    reason: text(),
    providerRef: text("provider_ref"),
    returnUrl: text("return_url").notNull(),
    paidAt: time("paid_at"),
    resolvesAt: time("resolves_at"),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
    completedAt: time("completed_at"),
  },
  (t) => [
    uniqueIndex("pg_payments_agent_ref_idx").on(t.agentId, t.clientRef),
    uniqueIndex("pg_payments_checkout_token_idx").on(t.checkoutToken),
    index("pg_payments_agent_created_idx").on(t.agentId, t.createdAt, t.id),
    check("pg_payments_status_check", sql`${t.status} in ('pending','success','failed','expired')`),
  ],
);

export const networkConsents = pgTable(
  "network_consents",
  {
    agentId: uuid("agent_id").notNull(),
    managerId: uuid("manager_id").notNull(),
    termsVersion: text("terms_version").notNull(),
    accepted: boolean().notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (t) => [uniqueIndex("network_consents_scope_idx").on(t.agentId, t.managerId, t.termsVersion)],
);

export const networkQuotes = pgTable(
  "network_quotes",
  {
    id: uuid().primaryKey(),
    senderId: uuid("sender_id").notNull(),
    recipientId: uuid("recipient_id").notNull(),
    kind: text().notNull(),
    amount: money("amount").notNull(),
    fee: money("fee").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [index("network_quotes_sender_expiry_idx").on(t.senderId, t.expiresAt)],
);

export const networkTransfers = pgTable(
  "network_transfers",
  {
    id: uuid().primaryKey(),
    clientRef: uuid("client_ref").notNull(),
    quoteId: uuid("quote_id").notNull(),
    senderId: uuid("sender_id").notNull(),
    recipientId: uuid("recipient_id").notNull(),
    recipientName: text("recipient_name").notNull(),
    recipientMobile: text("recipient_mobile").notNull(),
    senderName: text("sender_name"),
    senderMobile: text("sender_mobile"),
    kind: text().notNull(),
    amount: money("amount").notNull(),
    fee: money("fee").notNull(),
    remarks: text(),
    status: text().notNull(),
    reason: text(),
    createdAt: time("created_at").notNull(),
    completedAt: time("completed_at"),
    resolvesAt: time("resolves_at"),
  },
  (t) => [
    uniqueIndex("network_transfers_ref_idx").on(t.clientRef),
    uniqueIndex("network_transfers_quote_idx").on(t.quoteId),
    index("network_transfers_sender_idx").on(t.senderId, t.createdAt, t.id),
    index("network_transfers_recipient_idx").on(t.recipientId, t.createdAt, t.id),
    index("network_transfers_due_idx")
      .on(t.resolvesAt)
      .where(sql`${t.status} = 'pending'`),
    check("network_transfers_status_check", sql`${t.status} in ('pending','success','failed')`),
  ],
);

export const kycReviewChanges = pgTable("kyc_review_changes", {
  seq: bigserial({ mode: "bigint" }).primaryKey(),
  event: jsonb().$type<KycReviewDecided>().notNull(),
});

export const kycReviews = pgTable(
  "kyc_reviews",
  {
    reviewId: text("review_id").primaryKey(),
    agentId: uuid("agent_id").notNull(),
    agentMobile: text("agent_mobile").notNull(),
    agentName: text("agent_name").notNull(),
    submittedAt: time("submitted_at").notNull(),
    status: text().notNull().default("pending"),
    decidedAt: time("decided_at"),
    version: integer().notNull().default(1),
    captured: jsonb().notNull(),
    documents: jsonb().notNull(),
    files: jsonb().notNull(),
    decision: jsonb(),
    correction: jsonb(),
  },
  (t) => [
    uniqueIndex("kyc_reviews_open_agent_idx")
      .on(t.agentId)
      .where(sql`${t.status} = 'pending'`),
    index("kyc_reviews_submitted_idx").on(t.submittedAt, t.reviewId),
    index("kyc_reviews_status_submitted_idx").on(t.status, t.submittedAt, t.reviewId),
    index("kyc_reviews_agent_submitted_idx").on(
      t.agentId,
      t.submittedAt.desc().nullsLast(),
      t.reviewId.desc().nullsLast(),
    ),
    index("kyc_reviews_mobile_submitted_idx").on(t.agentMobile, t.submittedAt, t.reviewId),
  ],
);

// Successful writes keep an audit entry and the original response for idempotent replay.
export const kycReviewWrites = pgTable(
  "kyc_review_writes",
  {
    reviewId: text("review_id")
      .notNull()
      .references(() => kycReviews.reviewId, { onDelete: "cascade" }),
    clientRef: uuid("client_ref").notNull(),
    actorRef: text("actor_ref").notNull(),
    action: text().notNull(),
    requestHash: text("request_hash").notNull(),
    response: jsonb().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.clientRef] })],
);

export const onboardingApplications = pgTable(
  "onboarding_applications",
  {
    applicationId: uuid("application_id").primaryKey(),
    agentId: uuid("agent_id").notNull(),
    mobile: text("mobile").notNull(),
    sourceReviewId: text("source_review_id").unique(),
    state: jsonb("state").notNull(),
  },
  (table) => [
    index("onboarding_applications_agent_idx").on(table.agentId),
    uniqueIndex("onboarding_applications_new_mobile_idx")
      .on(table.mobile)
      .where(sql`${table.sourceReviewId} is null`),
  ],
);

export const onboardingWrites = pgTable(
  "onboarding_writes",
  {
    clientRef: uuid("client_ref").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => onboardingApplications.applicationId, { onDelete: "cascade" }),
    requestHash: text("request_hash").notNull(),
    receipt: jsonb("receipt").notNull(),
  },
  (table) => [index("onboarding_writes_application_idx").on(table.applicationId)],
);

export const onboardingFiles = pgTable(
  "onboarding_files",
  {
    documentId: text("document_id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => onboardingApplications.applicationId, { onDelete: "cascade" }),
    file: jsonb("file").notNull(),
  },
  (table) => [index("onboarding_files_application_idx").on(table.applicationId)],
);

export const onboardingAttempts = pgTable(
  "onboarding_attempts",
  {
    attemptId: uuid("attempt_id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => onboardingApplications.applicationId, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    readyAt: time("ready_at").notNull(),
    scenario: text("scenario").notNull(),
    result: jsonb("result").notNull(),
  },
  (table) => [index("onboarding_attempts_application_idx").on(table.applicationId)],
);
