// Core contract v1 (draft). Source of truth for contracts/core-api/openapi.json, the
// simulator and the BFF Core client. Amounts are integer paise; timestamps ISO 8601 UTC.
import { z } from "zod";
import { aadhaarValid } from "./bc.js";

export const coreContractVersion = "1.0.0-draft.23";

// Payment service codes match the BFF entitlements and catalogue. Credit is Core-only.
export const paymentServiceCodes = ["recharge", "bbps", "bc", "settlement", "aeps"] as const;
export const serviceCodes = [...paymentServiceCodes, "credit", "devices"] as const;
export const paymentServiceCodeSchema = z.enum(paymentServiceCodes);
export const serviceCodeSchema = z.enum(serviceCodes);
export type ServiceCode = z.infer<typeof serviceCodeSchema>;

export const transactionStates = ["pending", "success", "failed", "reversed"] as const;
export const transactionStateSchema = z.enum(transactionStates);
export type TransactionState = z.infer<typeof transactionStateSchema>;

// Allowed transitions. `failed` and `reversed` are final; `success` may still be reversed.
export const transitions: Record<TransactionState, readonly TransactionState[]> = {
  pending: ["success", "failed"],
  success: ["reversed"],
  failed: [],
  reversed: [],
};
export const isFinal = (state: TransactionState) => transitions[state].length === 0;
export const canTransition = (from: TransactionState, to: TransactionState) =>
  transitions[from].includes(to);

// Business outcomes recorded on a transaction (not HTTP errors).
const creditRejectionCodes = ["UTR_NOT_FOUND", "AMOUNT_MISMATCH", "DUPLICATE_UTR"] as const;
export const reasonCodes = [
  "INSUFFICIENT_BALANCE",
  "LIMIT_EXCEEDED",
  "PARTNER_DECLINED",
  "PARTNER_TIMEOUT",
  "PARTNER_REVERSED",
  "DEADLINE_EXCEEDED",
  ...creditRejectionCodes,
  "CANCELLED",
] as const;
export const reasonSchema = z.object({
  code: z.enum(reasonCodes),
  message: z.string().max(200),
});

// HTTP error codes returned by Core in RFC 9457 problem bodies.
export const coreErrorCodes = [
  "VALIDATION_ERROR",
  "WALLET_NOT_FOUND",
  "TRANSACTION_NOT_FOUND",
  "NOT_FOUND",
  "BILL_NOT_FOUND",
  "SENDER_NOT_FOUND",
  "SENDER_EXISTS",
  "SENDER_NOT_ACTIVE",
  "BENEFICIARY_NOT_FOUND",
  "BENEFICIARY_EXISTS",
  "ACCOUNT_NOT_FOUND",
  "ACCOUNT_NOT_READY",
  "ACCOUNT_LIMIT",
  "ACCOUNT_EXISTS",
  "AMOUNT_OUT_OF_RANGE",
  "VERIFICATION_INVALID",
  "OTP_INVALID",
  "KYC_FAILED",
  "AGENT_AUTH_REQUIRED",
  "AGENT_AUTH_FAILED",
  "QUOTE_INVALID",
  "IDEMPOTENCY_CONFLICT",
  "ALREADY_DECIDED",
  "DEVICE_NOT_FOUND",
  "DEVICE_UNAVAILABLE",
  "DEVICE_PRICE_CHANGED",
  "DEVICE_BOOKING_NOT_FOUND",
  "KYC_AADHAAR_INVALID",
  "KYC_ALREADY_VERIFIED",
  "KYC_SESSION_NOT_FOUND",
  "KYC_SESSION_STATE",
  "KYC_OTP_INVALID",
  "KYC_OTP_EXPIRED",
  "KYC_OTP_LIMIT",
  "KYC_OTP_COOLDOWN",
  "KYC_BIOMETRIC_MISMATCH",
  "KYC_DEVICE_NOT_REGISTERED",
  "KYC_PARTNER_NOT_ALLOWED",
  "KYC_DOCUMENT_NOT_FOUND",
  "KYC_REVIEW_NOT_FOUND",
  "KYC_REVIEW_CLOSED",
  "KYC_REVIEW_OPEN",
  "KYC_REVIEW_VERSION_MISMATCH",
  "ONBOARDING_NOT_FOUND",
  "ONBOARDING_STATE_CONFLICT",
  "ONBOARDING_VERSION_MISMATCH",
  "ONBOARDING_INCOMPLETE",
  "PAYLOAD_TOO_LARGE",
  "SUBAGENT_NOT_MANAGER",
  "SUBAGENT_NOT_FOUND",
  "SUBAGENT_MOBILE_REGISTERED",
  "SUBAGENT_STATE_INVALID",
  "SUBAGENT_PIN_INVALID",
  "SUBAGENT_SERVICE_NOT_ALLOWED",
  "SUBAGENT_LIMIT_TOO_HIGH",
  "SUBAGENT_STATUS_LOCKED",
  "NETWORK_NOT_SENDER",
  "NETWORK_RECIPIENT_NOT_FOUND",
  "NETWORK_RECIPIENT_INACTIVE",
  "NETWORK_NOT_CONSENTED",
  "NETWORK_LIMIT_EXCEEDED",
  "NETWORK_TRANSFER_NOT_FOUND",
  "NETWORK_CONSENT_CHANGED",
  "CMS_BILLER_NOT_FOUND",
  "CMS_REFERENCE_NOT_FOUND",
  "CMS_AMOUNT_MISMATCH",
  "CMS_ALREADY_PAID",
  "CMS_PAYMENT_IN_PROGRESS",
  "CMS_PAYMENT_NOT_FOUND",
  "LIC_POLICY_NOT_FOUND",
  "LIC_ALREADY_PAID",
  "LIC_PAYMENT_IN_PROGRESS",
  "LIC_PAYMENT_NOT_FOUND",
  "PG_BIN_UNSUPPORTED",
  "PG_PAYMENT_NOT_FOUND",
  "PG_ACCOUNT_NOT_FOUND",
  "PG_ACCOUNT_NOT_ACTIVE",
  "PG_ACCOUNT_LIMIT",
  "PG_OTP_EXPIRED",
  "PG_OTP_LIMIT",
  "UPI_LIMIT_EXCEEDED",
  "UPI_MOBILE_INVALID",
  "UPI_SERVICE_DISABLED",
  "UPI_QR_EXPIRED",
  "UPI_DUPLICATE_COLLECTION",
  "UPI_COLLECTION_NOT_FOUND",
  "UPI_STATE_INVALID",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const;
export type CoreErrorCode = (typeof coreErrorCodes)[number];
export const coreProblemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.enum(coreErrorCodes),
  detail: z.string(),
  requestId: z.string(),
  required: z.array(z.string()).optional(),
});

const paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timestamp = z.iso.datetime({ offset: false });

export const walletSchema = z.object({
  agentId: z.uuid(),
  currency: z.literal("INR"),
  balance: paise,
  // Funds on hold for pending debits; available = balance - held.
  held: paise,
  available: paise,
  asOf: timestamp,
});
export type Wallet = z.infer<typeof walletSchema>;

export const statementQuerySchema = z.object({
  from: timestamp,
  to: timestamp,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type StatementQuery = z.infer<typeof statementQuerySchema>;
// Maximum statement window; longer reports are exports (P3).
export const statementMaxDays = 93;

export const statementEntrySchema = z.object({
  id: z.string().max(64),
  transactionId: z.string().max(64).nullable(),
  direction: z.enum(["credit", "debit"]),
  amount: paise.positive(),
  balanceAfter: paise,
  narration: z.string().max(200),
  at: timestamp,
});
export const statementPageSchema = z.object({
  items: z.array(statementEntrySchema),
  nextCursor: z.string().max(200).nullable(),
});
export type StatementEntry = z.infer<typeof statementEntrySchema>;
export type StatementPage = z.infer<typeof statementPageSchema>;

// Service-specific request details are defined per service in P4. They may hold sensitive
// data (for example an encrypted PID block): never log or persist them in the BFF.
export const transactionDetailsSchema = z.record(z.string().max(64), z.unknown());

const bankCreditModes = ["neft", "rtgs", "imps"] as const;
export const creditModes = [...bankCreditModes, "cash"] as const;
const utrSchema = z.string().regex(/^[A-Za-z0-9]{6,22}$/);
const creditDetailsFields = {
  accountRef: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  depositDate: z.iso.date(),
};
export const creditDetailsSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    ...creditDetailsFields,
    mode: z.enum(bankCreditModes),
    utr: utrSchema,
  }),
  z.strictObject({ ...creditDetailsFields, mode: z.literal("cash"), utr: utrSchema.nullish() }),
]);

export const rechargeKindSchema = z.enum(["prepaid", "postpaid", "dth"]);
const operatorCodeSchema = z.string().regex(/^[A-Z0-9_]{2,16}$/);
const circleCodeSchema = z.string().regex(/^[A-Z0-9_]{2,8}$/);
const mobileNumberSchema = z.string().regex(/^[6-9][0-9]{9}$/);
const operatorFields = {
  operatorCode: operatorCodeSchema,
  circleCode: circleCodeSchema.optional(),
};
export const rechargeDetailsSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("prepaid"),
    ...operatorFields,
    circleCode: circleCodeSchema,
    number: mobileNumberSchema,
    planId: z.string().max(32).optional(),
  }),
  z.strictObject({ kind: z.literal("postpaid"), ...operatorFields, number: mobileNumberSchema }),
  z.strictObject({
    kind: z.literal("dth"),
    ...operatorFields,
    number: z.string().regex(/^[A-Za-z0-9]{6,16}$/),
  }),
]);
export type RechargeDetails = z.infer<typeof rechargeDetailsSchema>;
export const rechargeResultSchema = z.object({ operatorRef: z.string().max(64) });

export const rechargeOperatorsQuerySchema = z.object({ kind: rechargeKindSchema });
export const rechargeOperatorsSchema = z.object({
  items: z.array(
    z.object({
      code: operatorCodeSchema,
      name: z.string().min(1).max(80),
      kind: rechargeKindSchema,
    }),
  ),
});
export const rechargeCirclesSchema = z.object({
  items: z.array(z.object({ code: circleCodeSchema, name: z.string().min(1).max(80) })),
});
export const rechargeLookupQuerySchema = z.object({ number: mobileNumberSchema });
export const rechargeLookupSchema = z.object({
  operatorCode: operatorCodeSchema,
  circleCode: circleCodeSchema,
});
export const rechargePlansQuerySchema = rechargeLookupSchema;
export const rechargePlansSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().min(1).max(32),
      category: z.string().min(1).max(32),
      amount: paise.positive(),
      validity: z.string().max(32),
      description: z.string().max(200),
    }),
  ),
  version: z.string().min(1).max(64),
});

export const bbpsCategorySchema = z.object({
  code: z.string().min(1).max(32),
  name: z.string().min(1).max(80),
});
export const bbpsCategoriesSchema = z.object({ items: z.array(bbpsCategorySchema) });
export const bbpsBillerSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  category: bbpsCategorySchema.shape.code,
  fetchRequired: z.boolean(),
  amountRule: z.enum(["exact", "partial", "any"]),
  params: z
    .array(
      z.object({
        name: z.string().min(1).max(64),
        label: z.string().min(1).max(80),
        regex: z.string().max(256),
        required: z.boolean(),
        maxLength: z.number().int().min(1).max(128),
      }),
    )
    .max(16),
});
export const bbpsBillersQuerySchema = z.object({
  category: bbpsCategorySchema.shape.code.optional(),
  q: z.string().trim().min(1).max(80).optional(),
  cursor: z.string().min(1).max(256).optional(),
});
export const bbpsBillersSchema = z.object({
  items: z.array(bbpsBillerSchema),
  nextCursor: z.string().min(1).max(256).nullable(),
});
export const bbpsFetchRequestSchema = z.strictObject({
  billerId: bbpsBillerSchema.shape.id,
  params: z.record(z.string().min(1).max(64), z.string().min(1).max(128)),
});
export const bbpsFetchSchema = z.object({
  fetchRef: z.string().min(1).max(64),
  customerName: z.string().max(120).optional(),
  billNumber: z.string().max(64).optional(),
  billDate: z.iso.date().optional(),
  dueDate: z.iso.date().optional(),
  amount: paise.positive(),
  minAmount: paise.positive().optional(),
  maxAmount: paise.positive().optional(),
  expiresAt: timestamp,
});
export const bbpsDetailsSchema = bbpsFetchRequestSchema.extend({
  fetchRef: bbpsFetchSchema.shape.fetchRef.optional(),
  customerName: bbpsFetchSchema.shape.customerName,
});
export const bbpsResultSchema = z.object({
  bbpsRef: z.string().min(1).max(64),
  approvalRef: z.string().min(1).max(64).optional(),
});
export type BbpsBiller = z.infer<typeof bbpsBillerSchema>;
export type BbpsFetchRequest = z.infer<typeof bbpsFetchRequestSchema>;
export type BbpsFetch = z.infer<typeof bbpsFetchSchema>;
export type BbpsBillersQuery = z.infer<typeof bbpsBillersQuerySchema>;

// BC (domestic money transfer). Core holds senders and beneficiaries. Aadhaar numbers and
// PID data are only passed through to Core: never log or store them in the BFF.
const dmtIfscSchema = z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/);
const dmtModeSchema = z.enum(["imps", "neft"]);
const aadhaarSchema = z
  .string()
  .regex(/^[0-9]{12}$/)
  .refine(aadhaarValid, "Invalid Aadhaar number");
const dmtOtpSchema = z.string().regex(/^[0-9]{6}$/);
const dmtRefSchema = z.string().min(1).max(64);
export const dmtSenderParamsSchema = z.object({ mobile: mobileNumberSchema });
export const dmtBeneficiaryParamsSchema = z.object({ id: z.uuid() });
export const dmtIfscParamsSchema = z.object({ ifsc: dmtIfscSchema });
export const dmtIfscInfoSchema = z.object({
  ifsc: dmtIfscSchema,
  bank: z.string().min(1).max(80),
  branch: z.string().min(1).max(80),
});
export const dmtSenderSchema = z.object({
  mobile: mobileNumberSchema,
  name: z.string().min(1).max(80),
  status: z.enum(["otp_pending", "active"]),
  kyc: z.enum(["none", "verified"]),
  aadhaarMasked: z
    .string()
    .regex(/^X{8}[0-9]{4}$/)
    .nullable(),
  limits: z.object({ monthly: paise, used: paise, available: paise }),
});
export const dmtRegisterSenderSchema = z.strictObject({
  agentId: z.uuid(),
  mobile: mobileNumberSchema,
  name: z.string().trim().min(1).max(80),
});
export const dmtOtpRefSchema = z.object({ otpRef: dmtRefSchema });
export const dmtVerifySenderSchema = z.strictObject({ otpRef: dmtRefSchema, otp: dmtOtpSchema });
export const dmtKycOtpRequestSchema = z.strictObject({
  aadhaar: aadhaarSchema,
  consent: z.literal(true),
});
export const dmtKycRefSchema = z.object({ kycRef: dmtRefSchema });
export const dmtKycOtpVerifySchema = z.strictObject({ kycRef: dmtRefSchema, otp: dmtOtpSchema });
const biometricCaptureFields = {
  pidData: z.string().min(1).max(20_000),
  deviceInfo: z.strictObject({
    dpId: z.string().min(1).max(128),
    rdsId: z.string().min(1).max(128),
    mi: z.string().min(1).max(128),
    dc: z.string().min(1).max(128),
  }),
};
export const dmtKycBiometricSchema = z.strictObject({
  aadhaar: aadhaarSchema,
  consent: z.literal(true),
  ...biometricCaptureFields,
});
export const dmtBeneficiarySchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(80),
  bankName: z.string().min(1).max(80),
  ifsc: dmtIfscSchema,
  accountMasked: z.string().min(1).max(32),
  verified: z.boolean(),
  verifiedName: z.string().max(80).nullable(),
});
export const dmtBeneficiariesSchema = z.object({ items: z.array(dmtBeneficiarySchema) });
const bankAccountNumberSchema = z.string().regex(/^[0-9]{9,18}$/);
const dmtAccountSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  accountNumber: bankAccountNumberSchema,
  ifsc: dmtIfscSchema,
});
export const dmtAddBeneficiarySchema = dmtAccountSchema.extend({
  verificationRef: dmtRefSchema.optional(),
});
export const dmtQuoteRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("verify"), senderMobile: mobileNumberSchema }),
  z.strictObject({
    kind: z.literal("transfer"),
    senderMobile: mobileNumberSchema,
    amount: paise.positive().max(99_000_000),
    mode: dmtModeSchema,
  }),
]);
export const dmtQuoteSchema = z.object({
  quoteRef: dmtRefSchema,
  // Transfer amount (0 for a verification); total = amount + fee is the wallet debit.
  amount: paise,
  fee: paise,
  total: paise.positive(),
  expiresAt: timestamp,
});
export const bcDetailsSchema = z.union([
  z.strictObject({
    kind: z.literal("verify"),
    senderMobile: mobileNumberSchema,
    beneficiaryId: z.uuid(),
  }),
  z.strictObject({
    kind: z.literal("verify"),
    senderMobile: mobileNumberSchema,
    account: dmtAccountSchema,
  }),
  z.strictObject({
    kind: z.literal("transfer"),
    senderMobile: mobileNumberSchema,
    beneficiaryId: z.uuid(),
    mode: dmtModeSchema,
    quoteRef: dmtRefSchema,
  }),
]);
export const bcResultSchema = z.object({
  bankRef: z.string().min(1).max(64),
  // Verification only.
  verifiedName: z.string().min(1).max(80).optional(),
  verificationRef: dmtRefSchema.optional(),
  // Transfer only.
  utr: z.string().min(1).max(64).optional(),
});
export type DmtSender = z.infer<typeof dmtSenderSchema>;
export type DmtBeneficiary = z.infer<typeof dmtBeneficiarySchema>;
export type DmtIfscInfo = z.infer<typeof dmtIfscInfoSchema>;
export type DmtQuote = z.infer<typeof dmtQuoteSchema>;
export type BcDetails = z.infer<typeof bcDetailsSchema>;

const settlementRefSchema = z.string().min(1).max(64);
const settlementAccountInputSchema = z.strictObject({
  accountNumber: bankAccountNumberSchema,
  ifsc: dmtIfscSchema,
});
export const settlementAccountsQuerySchema = z.object({ agentId: z.uuid() });
export const settlementAccountParamsSchema = z.object({ id: z.uuid() });
export const settlementAddAccountSchema = settlementAccountInputSchema.extend({
  agentId: z.uuid(),
  verificationRef: settlementRefSchema,
});
export const settlementAccountSchema = z.object({
  id: z.uuid(),
  bankName: z.string().min(1).max(80),
  ifsc: dmtIfscSchema,
  accountMasked: z.string().regex(/^X{6}[0-9]{4}$/),
  holderName: z.string().min(1).max(80),
  status: z.enum(["active", "deleted"]),
  addedAt: timestamp,
  payoutAllowedAt: timestamp,
  deletedAt: timestamp.nullable(),
});
export const settlementAccountsSchema = z.object({ items: z.array(settlementAccountSchema) });
const settlementPayoutFields = { accountId: z.uuid(), mode: dmtModeSchema };
export const settlementQuoteRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({ agentId: z.uuid(), kind: z.literal("verify") }),
  z.strictObject({
    agentId: z.uuid(),
    kind: z.literal("payout"),
    ...settlementPayoutFields,
    amount: z.number().int().describe("Transfer amount in paise; Core validates the mode limits."),
  }),
]);
export const settlementQuoteSchema = z.object({
  quoteRef: settlementRefSchema,
  amount: paise,
  fee: paise,
  gst: paise,
  total: paise.positive(),
  expiresAt: timestamp,
});
export const settlementDetailsSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("verify"), account: settlementAccountInputSchema }),
  z.strictObject({
    kind: z.literal("payout"),
    ...settlementPayoutFields,
    quoteRef: settlementRefSchema,
  }),
]);
const settlementBankRefSchema = z.string().min(1).max(64);
export const settlementResultSchema = z.union([
  z.object({
    bankRef: settlementBankRefSchema,
    verifiedName: z.string().min(1).max(80),
    verificationRef: settlementRefSchema,
  }),
  z.object({
    bankRef: settlementBankRefSchema,
    utr: z.string().min(1).max(64).optional(),
    verifiedName: z.never().optional(),
    verificationRef: z.never().optional(),
  }),
]);
export type SettlementAccount = z.infer<typeof settlementAccountSchema>;
export type SettlementAddAccount = z.infer<typeof settlementAddAccountSchema>;
export type SettlementQuoteRequest = z.infer<typeof settlementQuoteRequestSchema>;
export type SettlementQuote = z.infer<typeof settlementQuoteSchema>;
export type SettlementDetails = z.infer<typeof settlementDetailsSchema>;

// AePS agents capture their own biometric daily and the customer's on each request.
export const aepsAuthenticateSchema = z.strictObject(biometricCaptureFields);
export const aepsBankSchema = z.object({
  iin: z.string().regex(/^[0-9]{6}$/),
  name: z.string().min(1).max(80),
});
export const aepsBanksSchema = z.object({ items: z.array(aepsBankSchema) });
export const aepsAuthenticatedSchema = z.object({ validUntil: timestamp });
export const aepsAuthenticationSchema = z.discriminatedUnion("authenticated", [
  aepsAuthenticatedSchema.extend({ authenticated: z.literal(true) }),
  z.object({ authenticated: z.literal(false), validUntil: z.null() }),
]);
const aepsMoneyKinds = ["withdrawal", "aadhaar_pay"] as const;
export const aepsEnquiryKinds = ["balance", "mini_statement"] as const;
export const aepsKindSchema = z.enum([...aepsMoneyKinds, ...aepsEnquiryKinds]);
const aepsDetailsFields = aepsAuthenticateSchema.extend({
  aadhaar: aadhaarSchema,
  iin: aepsBankSchema.shape.iin,
  customerMobile: z.string().regex(/^[0-9]{10}$/),
  consent: z.literal(true),
});
const aepsMoneyDetailsSchema = aepsDetailsFields.extend({ kind: z.enum(aepsMoneyKinds) });
const aepsEnquiryDetailsSchema = aepsDetailsFields.extend({ kind: z.enum(aepsEnquiryKinds) });
export const aepsDetailsSchema = z.discriminatedUnion("kind", [
  aepsMoneyDetailsSchema,
  aepsEnquiryDetailsSchema,
]);
export const aepsResultSchema = z.object({
  rrn: z.string().min(1).max(64),
  bankName: aepsBankSchema.shape.name,
  aadhaarMasked: z.string().regex(/^X{8}[0-9]{4}$/),
  balance: paise.optional(),
  miniStatement: z
    .array(
      z.object({
        date: z.iso.date(),
        narration: z.string().min(1).max(200),
        direction: z.enum(["credit", "debit"]),
        amount: paise.positive(),
      }),
    )
    .max(10)
    .optional(),
  customerName: z.string().min(1).max(80).optional(),
});
export type AepsDetails = z.infer<typeof aepsDetailsSchema>;
export type AepsResult = z.infer<typeof aepsResultSchema>;

// Keep only the payment intent in idempotency fingerprints.
export function aepsIdempotencyDetails(details: Record<string, unknown>) {
  return { kind: details.kind, iin: details.iin, customerMobile: details.customerMobile };
}

const createTransactionBaseSchema = z.object({
  // BFF-generated UUID; also the Idempotency-Key header value.
  clientRef: z.uuid(),
  agentId: z.uuid(),
  // Sanity cap (Rs 10 lakh); per-service and per-agent limits are Core rules.
  amount: paise.positive().max(100_000_000),
  // Core must not start the transaction after this instant (see CORE_CONTRACT.md).
  deadline: timestamp,
});
const positiveCreateTransactionSchema = z.discriminatedUnion("service", [
  createTransactionBaseSchema.extend({
    service: z.literal("settlement"),
    amount: paise
      .positive()
      .describe(
        "Current verification fee including GST, or the quoted payout total. Only a payout may exceed 100,000,000 paise, by at most its quoted fee and GST.",
      ),
    details: settlementDetailsSchema,
  }),
  createTransactionBaseSchema.extend({
    service: z.literal("recharge"),
    details: rechargeDetailsSchema,
  }),
  createTransactionBaseSchema.extend({
    service: z.literal("bbps"),
    details: bbpsDetailsSchema,
  }),
  createTransactionBaseSchema.extend({
    service: z.literal("bc"),
    details: bcDetailsSchema,
  }),
  createTransactionBaseSchema.extend({
    service: z.literal("aeps"),
    details: aepsMoneyDetailsSchema,
  }),
  createTransactionBaseSchema.extend({
    service: z.literal("credit"),
    details: creditDetailsSchema,
  }),
]);
export const createTransactionSchema = z.union([
  positiveCreateTransactionSchema,
  createTransactionBaseSchema.extend({
    service: z.literal("aeps"),
    amount: z.literal(0),
    details: aepsEnquiryDetailsSchema,
  }),
]);
export type CreateTransaction = z.infer<typeof createTransactionSchema>;

const transactionBaseSchema = z.object({
  id: z.string().max(64),
  clientRef: z.uuid(),
  agentId: z.uuid(),
  service: serviceCodeSchema,
  amount: paise,
  state: transactionStateSchema,
  reason: reasonSchema.nullable(),
  // Partner reference (operator ref, RRN, UTR) once known.
  partnerRef: z.string().max(64).nullable(),
  // Service-specific outcome fields, defined per service in P4.
  result: z.record(z.string().max(64), z.unknown()).nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: timestamp.nullable(),
  reversedAt: timestamp.nullable(),
});
const positiveTransactionSchema = transactionBaseSchema.extend({ amount: paise.positive() });
export const transactionSchema = z.union([
  transactionBaseSchema.extend({
    service: z.literal("aeps"),
    state: z.enum(["success", "reversed"]),
    result: aepsResultSchema,
    partnerRef: aepsResultSchema.shape.rrn,
  }),
  transactionBaseSchema.extend({
    service: z.literal("aeps"),
    state: z.enum(["pending", "failed"]),
    result: z.null(),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("credit"),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("devices"),
    result: z.null(),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("settlement"),
    state: z.enum(["success", "reversed"]),
    result: settlementResultSchema,
    partnerRef: settlementBankRefSchema,
  }),
  positiveTransactionSchema.extend({
    service: z.literal("settlement"),
    state: z.enum(["pending", "failed"]),
    result: z.null(),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("recharge"),
    state: z.literal("success"),
    result: rechargeResultSchema,
    partnerRef: z.string().max(64),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("recharge"),
    state: transactionStateSchema.exclude(["success"]),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("bbps"),
    state: z.literal("success"),
    result: bbpsResultSchema,
    partnerRef: bbpsResultSchema.shape.bbpsRef,
  }),
  positiveTransactionSchema.extend({
    service: z.literal("bbps"),
    state: transactionStateSchema.exclude(["success"]),
  }),
  positiveTransactionSchema.extend({
    service: z.literal("bc"),
    state: z.literal("success"),
    result: bcResultSchema,
    partnerRef: bcResultSchema.shape.bankRef,
  }),
  positiveTransactionSchema.extend({
    service: z.literal("bc"),
    state: transactionStateSchema.exclude(["success"]),
  }),
]);
export type Transaction = z.infer<typeof transactionBaseSchema>;

const decisionBaseSchema = z.object({
  decidedBy: z.uuid(),
  note: z.string().max(200).optional(),
});
export const decideTransactionSchema = z.discriminatedUnion("decision", [
  decisionBaseSchema.extend({
    decision: z.enum(["approve", "cancel"]),
    reasonCode: z.never().optional(),
  }),
  decisionBaseSchema.extend({
    decision: z.literal("reject"),
    reasonCode: z.enum(creditRejectionCodes),
  }),
]);
export type DecideTransaction = z.infer<typeof decideTransactionSchema>;

export const listTransactionsQuerySchema = z.object({
  service: serviceCodeSchema,
  updatedFrom: timestamp,
  updatedTo: timestamp,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number<number>().int().min(1).max(500).default(100),
});
export type ListTransactionsQuery = z.input<typeof listTransactionsQuerySchema>;
export const transactionListPageSchema = z.object({
  items: z.array(transactionSchema),
  nextCursor: z.string().max(200).nullable(),
});
export type TransactionListPage = z.infer<typeof transactionListPageSchema>;

// Change feed: every state change of every transaction, in Core commit order. One BFF
// worker reads it from a stored cursor; it is how reversals reach the BFF.
export const changesQuerySchema = z.object({
  after: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export type ChangesQuery = z.infer<typeof changesQuerySchema>;
export const changesPageSchema = z.object({
  // The latest state of each changed transaction; a transaction may appear more than once.
  items: z.array(transactionSchema),
  // Always present: pass it as `after` next time. Empty items means caught up.
  nextCursor: z.string().max(200),
});
export type ChangesPage = z.infer<typeof changesPageSchema>;
// Core keeps at least this much feed history.
export const changesRetentionDays = 7;

export const agentParamsSchema = z.object({ agentId: z.uuid() });
export const transactionParamsSchema = z.object({ id: z.string().min(1).max(64) });
export const clientRefParamsSchema = z.object({ clientRef: z.uuid() });

const istDate = z.iso.date().describe("Calendar date in Asia/Kolkata (IST)");
export const agentReportDatesSchema = z.object({ from: istDate, to: istDate });
export const agentReportWindow = ({ from, to }: z.infer<typeof agentReportDatesSchema>) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days < 31;
};
export const agentReportWindowMessage = "Select an inclusive IST date range of up to 31 days";
const serviceCodePattern = paymentServiceCodes.join("|");
const agentReportServices = z
  .string()
  .regex(new RegExp(`^(${serviceCodePattern})(,(${serviceCodePattern})){0,4}$`))
  .describe("Comma-separated payment service codes. Omit for all payment services.")
  .optional();

export const refundStatusSchema = z.enum(["pending", "refunded", "reversed", "released"]);
export const refundQueryFields = agentReportDatesSchema.extend({
  status: refundStatusSchema.optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const refundsQuerySchema = refundQueryFields
  .extend({ services: agentReportServices })
  .refine(agentReportWindow, agentReportWindowMessage);
export const refundParamsSchema = agentParamsSchema.extend(transactionParamsSchema.shape);
export const refundSummarySchema = z.object({
  id: z.string().min(1).max(64),
  service: paymentServiceCodeSchema,
  status: refundStatusSchema,
  amount: paise.positive(),
  requestedAt: timestamp,
});
export const refundPageSchema = z.object({
  items: refundSummarySchema.array(),
  nextCursor: z.string().min(1).max(200).nullable(),
});
export const refundDetailSchema = refundSummarySchema.extend({
  originalTransaction: z.object({
    id: transactionParamsSchema.shape.id,
    amount: paise.positive(),
    state: transactionStateSchema,
    createdAt: timestamp,
  }),
  reason: z.string().min(1).max(200),
  refundReference: z.string().min(1).max(64).nullable(),
  creditedAt: timestamp.nullable(),
});

const commissionRateSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("flat"), amount: paise }),
  z.object({
    type: z.literal("percent"),
    basisPoints: z.number().int().min(0).max(10_000),
    baseAmount: paise.optional(),
    maxAmount: paise.optional(),
  }),
]);
export const commissionPlanSchema = z.object({
  items: z.array(
    z.object({
      service: paymentServiceCodeSchema,
      label: z.string().min(1).max(80),
      slabs: z.array(
        z.object({
          minAmount: paise,
          maxAmount: paise.nullable(),
          kind: z.enum(["commission", "charge"]),
          rate: commissionRateSchema,
          gstNote: z.string().max(200).nullable(),
          tdsNote: z.string().max(200).nullable(),
        }),
      ),
    }),
  ),
});
export const commissionEarningsQuerySchema = agentReportDatesSchema
  .extend({ services: agentReportServices })
  .refine(agentReportWindow, agentReportWindowMessage);
export const commissionEarningsSchema = agentReportDatesSchema.extend({
  earned: paise,
  items: z.array(
    z.object({ service: paymentServiceCodeSchema, earned: paise, transactionCount: paise }),
  ),
});
export type RefundPage = z.infer<typeof refundPageSchema>;
export type RefundDetail = z.infer<typeof refundDetailSchema>;
export type RefundsQuery = z.input<typeof refundsQuerySchema>;
export type CommissionPlan = z.infer<typeof commissionPlanSchema>;
export type CommissionEarningsQuery = z.input<typeof commissionEarningsQuerySchema>;
export type CommissionEarnings = z.infer<typeof commissionEarningsSchema>;

// Headers sent on every Core call; Idempotency-Key only on POST /v1/transactions.
export const coreHeaders = {
  requestId: "x-request-id",
  traceparent: "traceparent",
  idempotencyKey: "idempotency-key",
} as const;
