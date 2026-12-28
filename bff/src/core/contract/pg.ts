import { z } from "zod";
import { agentParamsSchema, agentReportDatesSchema, agentReportWindow } from "./schemas.js";

const paise = z.number().int().nonnegative();
const amount = paise.positive();
const timestamp = z.iso.datetime();
export const pgIdSchema = z.object({ id: z.uuid() });
export const corePgIdSchema = agentParamsSchema.extend(pgIdSchema.shape);
const pgMethodSchema = z.enum(["card", "net_banking"]);
const pgCardTypeSchema = z.enum(["debit", "credit"]);
export const pgBinRequestSchema = z.strictObject({
  bin: z.string().regex(/^\d{6,8}$/, "FIELD_PG_BIN"),
});
export const pgCardSchema = z.object({
  type: pgCardTypeSchema,
  network: z.string().min(1).max(40),
});
const pgCategorySchema = z.enum(["TRAVEL", "UTILITY", "FASTAG", "EDUCATION"], "FIELD_PG_CATEGORY");
const pgBillerIdSchema = z.string("FIELD_PG_BILLER").regex(/^[a-z0-9-]{1,64}$/, "FIELD_PG_BILLER");
const pgBillerSchema = z.object({
  id: pgBillerIdSchema,
  name: z.string().min(1).max(120),
});
export const pgBillersSchema = z.object({ items: z.array(pgBillerSchema) });
const pgLast4Schema = z.string("FIELD_PG_LAST4").regex(/^\d{4}$/, "FIELD_PG_LAST4");
const pgCustomerMobileSchema = z.string("FIELD_PG_MOBILE").regex(/^[6-9]\d{9}$/, "FIELD_PG_MOBILE");
export const pgBillFetchRequestSchema = z.strictObject({
  billerId: pgBillerIdSchema,
  customerMobile: pgCustomerMobileSchema,
  last4: pgLast4Schema,
});
export const pgBillFetchSchema = z.object({
  fetchRef: z.uuid(),
  expiresAt: timestamp,
});
const pgIfscSchema = z.string().regex(/^[A-Z]{4}[A-Z0-9]{7}$/, "FIELD_PG_IFSC");
const pgAccountNumberSchema = z.string().regex(/^[A-Za-z0-9]{6,40}$/, "FIELD_PG_ACCOUNT_NUMBER");
const pgAccountTypeSchema = z.enum(["savings", "current"], "FIELD_PG_ACCOUNT_TYPE");
const pgModeSchema = z.enum(["settle_now", "settle_later"]);

const feeSlab = z.object({
  method: pgMethodSchema,
  cardType: pgCardTypeSchema.nullable(),
  minAmount: amount,
  maxAmount: amount,
  basisPoints: z.number().int().min(0).max(10000),
  category: pgCategorySchema.optional(),
  scheme: z.string().optional(),
});
export const pgConfigSchema = z.object({
  minAmount: amount,
  maxAmount: amount,
  sessionValiditySeconds: z.number().int().positive(),
  feeSlabs: z.array(feeSlab),
  categories: z.array(
    z.object({
      id: pgCategorySchema,
      minAmount: amount,
      maxAmount: amount,
      suggestedAmounts: z.array(amount),
    }),
  ),
  settlement: z.object({
    minAmount: amount,
    maxAmount: amount,
    serviceFeeBasisPoints: paise,
    gstBasisPoints: paise,
  }),
});
const quoteFields = { amount, category: pgCategorySchema.optional() };
export const pgQuoteRequestSchema = z.discriminatedUnion("method", [
  z.strictObject({
    ...quoteFields,
    method: z.literal("card"),
    bin: pgBinRequestSchema.shape.bin,
    last4: pgLast4Schema.optional(),
  }),
  z.strictObject({ ...quoteFields, method: z.literal("net_banking") }),
]);
export const pgQuoteSchema = z.object({
  method: pgMethodSchema,
  amount,
  fee: paise,
  settlementAmount: paise,
  card: pgCardSchema.nullable(),
  category: pgCategorySchema.nullable().optional(),
  last4: pgLast4Schema.nullable().optional(),
});
const pgDestinationFields = {
  accountNumber: pgAccountNumberSchema.nullable().optional(),
  holderName: z.string().nullable().optional(),
  bankName: z.string().nullable().optional(),
  ifsc: pgIfscSchema.nullable().optional(),
  accountType: pgAccountTypeSchema.nullable().optional(),
};
export const pgBrowserUrlSchema = z
  .url()
  .max(2048)
  .refine((value) => {
    const url = URL.parse(value);
    return (
      !!url &&
      !url.username &&
      !url.password &&
      !url.hash &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))
    );
  }, "Expected an HTTPS URL or a loopback HTTP URL");
const sessionFields = {
  amount,
  category: pgCategorySchema,
  expectedFee: paise,
};
export const pgPaymentIntentSchema = z.strictObject({
  ...sessionFields,
  accountId: z.uuid(),
  bin: z.string().regex(/^\d{6}$/, "FIELD_PG_BIN"),
  last4: pgLast4Schema,
  billerId: pgBillerIdSchema.optional(),
  fetchRef: z.uuid("FIELD_PG_FETCH_REF").optional(),
});
const nowSession = pgPaymentIntentSchema.extend({
  mode: z.literal("settle_now"),
  method: z.literal("card"),
  customerId: z.uuid(),
  otpRef: z.uuid("FIELD_OTP_CHALLENGE"),
});
const laterSession = z.strictObject({
  ...sessionFields,
  mode: z.literal("settle_later"),
  accountId: z.null(),
  customerMobile: pgCustomerMobileSchema,
});
const laterCardSession = laterSession.extend({
  method: z.literal("card"),
  bin: pgPaymentIntentSchema.shape.bin,
  last4: pgLast4Schema,
  billerId: pgBillerIdSchema.optional(),
  fetchRef: z.uuid("FIELD_PG_FETCH_REF").optional(),
});
const laterNetSession = laterSession.extend({ method: z.literal("net_banking") });

export function checkBillFetchPair(
  value: { billerId?: string | undefined; fetchRef?: string | undefined },
  ctx: z.RefinementCtx,
) {
  if ((value.billerId === undefined) !== (value.fetchRef === undefined)) {
    ctx.addIssue({
      code: "custom",
      message: "FIELD_PG_FETCH_REF",
      path: [value.fetchRef === undefined ? "fetchRef" : "billerId"],
    });
  }
}

export const pgPaymentRequestSchema = z.discriminatedUnion("mode", [
  nowSession,
  z.discriminatedUnion("method", [laterCardSession, laterNetSession]),
]);
const coreSessionFields = { clientRef: z.uuid(), returnUrl: pgBrowserUrlSchema };
export const createPgSessionSchema = z
  .discriminatedUnion("mode", [
    nowSession.extend(coreSessionFields),
    z.discriminatedUnion("method", [
      laterCardSession.extend(coreSessionFields),
      laterNetSession.extend(coreSessionFields),
    ]),
  ])
  .superRefine((value, ctx) => {
    if (value.method === "card") checkBillFetchPair(value, ctx);
  });
const pgStatusSchema = z.enum(["pending", "success", "failed", "expired"]);
export const pgPaymentSchema = pgQuoteSchema.extend({
  id: z.uuid(),
  status: pgStatusSchema,
  reason: z.enum(["PAYMENT_DECLINED", "SESSION_EXPIRED"]).nullable(),
  ...pgDestinationFields,
  mode: pgModeSchema.optional(),
  customerMobile: pgCustomerMobileSchema.nullable().optional(),
  accountId: z.uuid().nullable(),
  accountLast4: z
    .string()
    .regex(/^[A-Za-z0-9]{4}$/)
    .nullable(),
  providerRef: z.string().min(1).max(80).nullable(),
  createdAt: timestamp,
  expiresAt: timestamp,
  completedAt: timestamp.nullable(),
});
export const pgSessionSchema = pgPaymentSchema.extend({
  redirectUrl: pgBrowserUrlSchema.nullable(),
});
export const pgHistoryQuerySchema = agentReportDatesSchema
  .extend({
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine(agentReportWindow, { path: ["to"], message: "FIELD_PG_REPORT_RANGE" });
export const pgHistorySchema = z.object({
  items: z.array(pgPaymentSchema),
  nextCursor: z.uuid().nullable(),
});

export const pgPennyDropSchema = z.strictObject({
  accountNumber: pgAccountNumberSchema,
  ifsc: pgIfscSchema,
  accountType: pgAccountTypeSchema,
});
export const pgIfscRequestSchema = z.strictObject({ ifsc: pgIfscSchema });
export const pgIfscSchemaResponse = z.object({ ifsc: pgIfscSchema, bankName: z.string() });
export const pgAddAccountSchema = z.strictObject({
  verificationId: z.uuid("FIELD_PG_VERIFICATION"),
});
export const pgAccountSchema = z.object({
  ...pgDestinationFields,
  id: z.uuid(),
  holderName: z.string().min(2).max(100),
  last4: z.string().regex(/^[A-Za-z0-9]{4}$/),
  ifsc: pgIfscSchema,
  status: z.enum(["pending", "active", "inactive"]),
  otpExpiresAt: timestamp.nullable(),
});
export const pgBankVerificationSchema = pgPennyDropSchema.extend({
  verificationId: z.uuid(),
  holderName: z.string(),
  bankName: z.string(),
  expiresAt: timestamp,
});
export const pgAccountsSchema = z.object({ items: z.array(pgAccountSchema) });
export const pgVerifyAccountSchema = z.strictObject({
  otp: z.string().regex(/^\d{6}$/, "FIELD_SMS_OTP"),
});
export const pgAccountStatusSchema = z.strictObject({ status: z.enum(["active", "inactive"]) });

export type CreatePgSession = z.infer<typeof createPgSessionSchema>;
export type PgQuoteRequest = z.infer<typeof pgQuoteRequestSchema>;
export type PgAddAccount = z.infer<typeof pgAddAccountSchema>;
export type PgHistoryQuery = z.output<typeof pgHistoryQuerySchema>;

export const pgCustomerIdSchema = z.object({ customerId: z.uuid() });
export const pgCustomerLookupSchema = z.strictObject({ mobile: pgCustomerMobileSchema });
export const pgCustomerSchema = z.object({
  id: z.uuid(),
  mobile: pgCustomerMobileSchema,
  status: z.enum(["verified", "otp_required", "kyc_required"]),
  name: z.string().nullable(),
  email: z.email().nullable(),
  digiLockerVerified: z.boolean(),
});
export const pgProfileSchema = z.strictObject({ email: z.email("FIELD_PG_EMAIL").max(254) });

export const pgOtpSendSchema = z
  .discriminatedUnion("purpose", [
    z.strictObject({ purpose: z.literal("onboarding") }),
    z.strictObject({ purpose: z.literal("payment"), intent: pgPaymentIntentSchema }),
  ])
  .superRefine((value, ctx) => {
    if (value.purpose === "payment") checkBillFetchPair(value.intent, ctx);
  });
export const pgOtpChallengeSchema = z.object({
  otpRef: z.uuid(),
  expiresAt: timestamp,
  resendAvailableAt: timestamp,
});
export const pgOtpVerifySchema = pgVerifyAccountSchema.extend({
  otpRef: z.uuid("FIELD_OTP_CHALLENGE"),
});
export const pgOtpResultSchema = z.object({
  customer: pgCustomerSchema,
  otpRef: z.uuid(),
});
export const pgKycStartSchema = z.strictObject({ returnUrl: pgBrowserUrlSchema });
export const pgKycSessionSchema = z.object({
  redirectUrl: pgBrowserUrlSchema,
  expiresAt: timestamp,
});
export const pgWalletSchema = z.object({
  balance: paise,
  currency: z.literal("INR"),
});
export const pgSettlementRequestSchema = z.strictObject({ accountId: z.uuid(), amount });
export const pgSettlementQuoteSchema = pgSettlementRequestSchema.extend({
  serviceFee: paise,
  gst: paise,
  totalCharges: paise,
  debitAmount: amount,
  availableBalance: paise,
});
export const pgSettleSchema = pgSettlementRequestSchema.extend({ expectedCharges: paise });
export const pgCreateSettlementSchema = pgSettleSchema.extend({ clientRef: z.uuid() });
export const pgSettlementSchema = pgSettlementQuoteSchema.extend({
  ...pgDestinationFields,
  id: z.uuid(),
  status: z.literal("success"),
  createdAt: timestamp,
});
export const pgStatsQuerySchema = z.object({ period: z.enum(["daily", "monthly"]) });
export const pgStatsSchema = pgStatsQuerySchema.extend({
  from: agentReportDatesSchema.shape.from,
  to: agentReportDatesSchema.shape.to,
  totals: z.array(
    z.object({
      category: pgCategorySchema,
      count: paise,
      amount: paise,
      fee: paise,
      settlementAmount: paise,
    }),
  ),
});
export const pgReportIdSchema = z.object({ reportId: z.string().regex(/^[a-z0-9-]{1,64}$/) });
const reportSearchFields = {
  searchField: z.string().min(1).max(40).optional(),
  search: z.string().trim().min(1).max(100).optional(),
};
export const pgReportQuerySchema = agentReportDatesSchema
  .extend({
    ...reportSearchFields,
    cursor: z.string().min(1).max(140).optional(),
    limit: pgHistoryQuerySchema.shape.limit,
  })
  .refine(agentReportWindow, { path: ["to"], message: "FIELD_PG_REPORT_RANGE" });
export const pgReportExportQuerySchema = agentReportDatesSchema
  .extend(reportSearchFields)
  .refine(agentReportWindow, { path: ["to"], message: "FIELD_PG_REPORT_RANGE" });
const reportFilter = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(["date", "text", "select"]),
  required: z.boolean(),
  options: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
});
export const pgReportCatalogueSchema = z.object({
  items: z.array(
    z.object({
      id: pgReportIdSchema.shape.reportId,
      label: z.string(),
      filters: z.array(reportFilter),
    }),
  ),
});
export const pgReportDataSchema = z.object({
  rows: z.array(z.array(z.string())).min(1),
  nextCursor: z.string().nullable(),
  actions: z
    .array(
      z.object({
        rowIndex: z.number().int().positive(),
        actions: z.array(
          z.object({
            name: z.string(),
            label: z.string(),
            reference: z.string(),
            context: z.object({ counterpartyId: z.string(), remainingPaise: paise }).optional(),
          }),
        ),
      }),
    )
    .optional(),
});

export const pgReportExportSchema = z.object({ csv: z.string() });
