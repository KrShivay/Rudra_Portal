import { z } from "zod";
import {
  agentParamsSchema,
  agentReportDatesSchema,
  agentReportWindow,
  agentReportWindowMessage,
} from "./schemas.js";

// UPI QR cash withdrawal. The customer pays a dynamic UPI QR; the agent hands over cash and
// Core credits the agent's wallet with the amount collected plus the commission.
const paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timestamp = z.iso.datetime({ offset: false });

const upiMobileSchema = z.string().regex(/^[6-9][0-9]{9}$/, "FIELD_CUSTOMER_MOBILE");
export const upiLimitsSchema = z.object({
  minAmount: paise.positive(),
  maxAmount: paise.positive(),
  // Amounts must be a multiple of this step (paise).
  step: paise.positive(),
  dailyMax: paise.positive(),
  // Collections that are pending or successful today (IST).
  dailyUsed: paise,
  quickAmounts: z.array(paise.positive()).min(1).max(8),
  qrValiditySeconds: z.number().int().positive().max(3600),
});

export const upiQuoteRequestSchema = z.strictObject({
  amount: paise.positive(),
  customerMobile: upiMobileSchema,
});
export const upiQuoteSchema = z.object({
  // Cash the agent hands to the customer.
  amount: paise.positive(),
  // Customer fee added to the QR amount.
  fee: paise,
  // QR amount the customer pays: amount + fee.
  payable: paise.positive(),
  // Agent commission paid on success.
  commission: paise,
  // Wallet credit on success: payable + commission.
  walletCredit: paise.positive(),
  qrValiditySeconds: z.number().int().positive().max(3600),
});

export const createUpiCollectionSchema = z.strictObject({
  // BFF-generated UUID; also the Idempotency-Key header value.
  clientRef: z.uuid(),
  amount: paise.positive(),
  // The payable amount the agent saw in the quote; Core rejects a changed fee.
  payable: paise.positive(),
  customerMobile: upiMobileSchema,
  // The customer agreed to the cash withdrawal terms.
  consent: z.literal(true),
});

const upiCollectionStatuses = [
  "pending",
  "success",
  "failed",
  "expired",
  "cancelled",
  // Paid after the QR expired and Core returned the money to the customer.
  "late_refunded",
  // Paid after the QR expired and Core credited the agent's wallet.
  "late_credited",
] as const;
export const upiCollectionStatusSchema = z.enum(upiCollectionStatuses);
const upiReasonCodes = ["PAYMENT_DECLINED", "CANCELLED", "QR_EXPIRED", "LATE_PAYMENT"] as const;
export const upiCollectionSchema = z.object({
  id: z.uuid(),
  clientRef: z.uuid(),
  customerMobile: upiMobileSchema,
  amount: paise.positive(),
  fee: paise,
  payable: paise.positive(),
  commission: paise,
  status: upiCollectionStatusSchema,
  reason: z.object({ code: z.enum(upiReasonCodes), message: z.string().max(200) }).nullable(),
  // UPI intent string to render as a QR code (upi://pay?...).
  qrPayload: z.string().min(1).max(512),
  expiresAt: timestamp,
  // UPI reference (UTR) once the customer has paid.
  utr: z.string().min(1).max(64).nullable(),
  // Wallet credit actually posted: payable + commission on success, payable on late_credited.
  walletCredit: paise.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  paidAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
});
export const upiCollectionQuerySchema = agentReportDatesSchema
  .extend({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine(agentReportWindow, agentReportWindowMessage);
export const upiCollectionPageSchema = z.object({
  items: z.array(upiCollectionSchema),
  nextCursor: z.string().min(1).max(200).nullable(),
});
export const upiCollectionParamsSchema = z.object({ id: z.uuid() });
export const coreUpiCollectionParamsSchema = agentParamsSchema.extend(
  upiCollectionParamsSchema.shape,
);

export const dynamicQrLimitsSchema = upiLimitsSchema
  .pick({
    minAmount: true,
    maxAmount: true,
    step: true,
    qrValiditySeconds: true,
  })
  .extend({ fee: paise });
export const createDynamicQrSchema = createUpiCollectionSchema.pick({
  clientRef: true,
  amount: true,
  payable: true,
});
export const dynamicQrSchema = upiCollectionSchema.omit({ customerMobile: true });
export const dynamicQrPageSchema = upiCollectionPageSchema.extend({
  items: z.array(dynamicQrSchema),
});
export type CreateDynamicQr = z.infer<typeof createDynamicQrSchema>;
export type DynamicQr = z.infer<typeof dynamicQrSchema>;

export type UpiLimits = z.infer<typeof upiLimitsSchema>;
export type UpiQuoteRequest = z.infer<typeof upiQuoteRequestSchema>;
export type UpiQuote = z.infer<typeof upiQuoteSchema>;
export type CreateUpiCollection = z.infer<typeof createUpiCollectionSchema>;
export type UpiCollection = z.infer<typeof upiCollectionSchema>;
export type UpiCollectionQuery = z.input<typeof upiCollectionQuerySchema>;
export type UpiCollectionListQuery = z.output<typeof upiCollectionQuerySchema>;
export type UpiCollectionPage = z.infer<typeof upiCollectionPageSchema>;
