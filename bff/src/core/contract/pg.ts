import { z } from "zod";
import {
  agentParamsSchema,
  agentReportDatesSchema,
  agentReportWindow,
  agentReportWindowMessage,
} from "./schemas.js";

const paise = z.number().int().nonnegative();
const amount = paise.positive();
const timestamp = z.iso.datetime();
export const pgIdSchema = z.object({ id: z.uuid() });
export const corePgIdSchema = agentParamsSchema.extend(pgIdSchema.shape);
export const pgMethodSchema = z.enum(["card", "net_banking"]);
export const pgCardTypeSchema = z.enum(["debit", "credit"]);
export const pgBinRequestSchema = z.strictObject({ bin: z.string().regex(/^\d{6,8}$/) });
export const pgCardSchema = z.object({
  type: pgCardTypeSchema,
  network: z.string().min(1).max(40),
});
const feeSlab = z.object({
  method: pgMethodSchema,
  cardType: pgCardTypeSchema.nullable(),
  minAmount: amount,
  maxAmount: amount,
  basisPoints: z.number().int().min(0).max(10000),
});
export const pgConfigSchema = z.object({
  minAmount: amount,
  maxAmount: amount,
  sessionValiditySeconds: z.number().int().positive(),
  feeSlabs: z.array(feeSlab),
});
export const pgQuoteRequestSchema = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("card"), amount, bin: pgBinRequestSchema.shape.bin }),
  z.strictObject({ method: z.literal("net_banking"), amount }),
]);
export const pgQuoteSchema = z.object({
  method: pgMethodSchema,
  amount,
  fee: paise,
  settlementAmount: paise,
  card: pgCardSchema.nullable(),
});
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
  accountId: z.uuid().nullable(),
  expectedFee: paise,
};
export const pgPaymentRequestSchema = z.discriminatedUnion("method", [
  z.strictObject({
    ...sessionFields,
    method: z.literal("card"),
    bin: pgBinRequestSchema.shape.bin,
  }),
  z.strictObject({ ...sessionFields, method: z.literal("net_banking") }),
]);
const coreSessionFields = { clientRef: z.uuid(), returnUrl: pgBrowserUrlSchema };
export const createPgSessionSchema = z.discriminatedUnion("method", [
  pgPaymentRequestSchema.options[0].extend(coreSessionFields),
  pgPaymentRequestSchema.options[1].extend(coreSessionFields),
]);
export const pgStatusSchema = z.enum(["pending", "success", "failed", "expired"]);
export const pgPaymentSchema = pgQuoteSchema.extend({
  id: z.uuid(),
  status: pgStatusSchema,
  reason: z.enum(["PAYMENT_DECLINED", "SESSION_EXPIRED"]).nullable(),
  accountId: z.uuid().nullable(),
  accountLast4: z
    .string()
    .regex(/^\d{4}$/)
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
    status: pgStatusSchema.optional(),
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine(agentReportWindow, agentReportWindowMessage);
export const pgHistorySchema = z.object({
  items: z.array(pgPaymentSchema),
  nextCursor: z.uuid().nullable(),
});

export const pgAddAccountSchema = z.strictObject({
  holderName: z.string().trim().min(2).max(100),
  accountNumber: z.string().regex(/^\d{6,18}$/),
  ifsc: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
});
export const pgAccountSchema = z.object({
  id: z.uuid(),
  holderName: pgAddAccountSchema.shape.holderName,
  last4: z.string().regex(/^\d{4}$/),
  ifsc: pgAddAccountSchema.shape.ifsc,
  status: z.enum(["pending", "active", "inactive"]),
  otpExpiresAt: timestamp.nullable(),
});
export const pgAccountsSchema = z.object({ items: z.array(pgAccountSchema) });
export const pgVerifyAccountSchema = z.strictObject({ otp: z.string().regex(/^\d{6}$/) });
export const pgAccountStatusSchema = z.strictObject({ status: z.enum(["active", "inactive"]) });

export type CreatePgSession = z.infer<typeof createPgSessionSchema>;
export type PgQuoteRequest = z.infer<typeof pgQuoteRequestSchema>;
export type PgPayment = z.infer<typeof pgPaymentSchema>;
export type PgAccount = z.infer<typeof pgAccountSchema>;
export type PgAddAccount = z.infer<typeof pgAddAccountSchema>;
export type PgHistoryQuery = z.output<typeof pgHistoryQuerySchema>;
