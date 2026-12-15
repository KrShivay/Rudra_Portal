import { z } from "zod";
import {
  agentParamsSchema,
  agentReportDatesSchema,
  agentReportWindow,
  agentReportWindowMessage,
} from "./schemas.js";

const policyNumber = z.string().regex(/^\d{1,20}$/);
const amount = z.number().int().positive();
const timestamp = z.iso.datetime();
const listFields = {
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
const renewalStatus = z.enum(["due", "overdue", "renewed"]);
export const insurancePartnerCodeSchema = z.enum(["zopper", "insurancedekho", "gibl"]);
export const insurancePartnerSchema = z.object({
  code: insurancePartnerCodeSchema,
  name: z.string().min(1).max(80),
  countdownSeconds: z.number().int().min(1).max(30),
});
export const insurancePartnersSchema = z.object({
  items: z.array(insurancePartnerSchema),
});
export const insuranceRenewalIdSchema = z.object({ id: z.uuid() });
export const insuranceRenewalRedirectSchema = z.object({
  id: z.uuid(),
  partner: insurancePartnerCodeSchema,
  partnerName: z.string().min(1).max(80),
  vehicleNumber: z.string().min(1).max(32).nullable(),
  redirectUrl: z
    .url()
    .refine((url) => url.startsWith("https://"), "Partner redirect URL must use https"),
});
export const insuranceRenewalQuerySchema = z.strictObject({
  ...listFields,
  search: z.string().trim().min(1).max(100).optional(),
  status: renewalStatus.optional(),
});
export const insuranceRenewalsSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      policyNumber,
      holderName: z.string().min(1).max(120),
      product: z.string().min(1).max(80),
      dueDate: z.iso.date(),
      amount,
      status: renewalStatus,
      partner: insurancePartnerCodeSchema,
      vehicleNumber: z.string().min(1).max(32).nullable(),
    }),
  ),
  nextCursor: z.uuid().nullable(),
  updatedAt: timestamp,
});
export const licFetchRequestSchema = z.strictObject({
  policyNumber,
  email: z.email().max(50),
  dateOfBirth: z.iso.date(),
});
export const licPolicySchema = z.object({
  fetchRef: z.uuid(),
  policyNumber,
  holderName: z.string().min(1).max(120),
  dueDate: z.iso.date(),
  amount,
  expiresAt: timestamp,
});
const fees = {
  amount,
  fee: z.number().int().nonnegative(),
  total: amount,
};
export const licQuoteRequestSchema = z.strictObject({ fetchRef: z.uuid() });
export const licQuoteSchema = licQuoteRequestSchema.extend({ ...fees, expiresAt: timestamp });
export const licPayRequestSchema = licQuoteRequestSchema.extend({ expectedTotal: amount });
export const coreLicPaySchema = licPayRequestSchema.extend({ clientRef: z.uuid() });
const licStatus = z.enum(["pending", "success", "failed"]);
export const licPaymentIdSchema = z.object({ id: z.uuid() });
export const coreLicPaymentIdSchema = agentParamsSchema.extend(licPaymentIdSchema.shape);
export const licPaymentSchema = licPaymentIdSchema.extend({
  ...fees,
  policyNumber,
  status: licStatus,
  reason: z.string().min(1).max(64).nullable(),
  providerRef: z.string().min(1).max(64).nullable(),
  createdAt: timestamp,
  completedAt: timestamp.nullable(),
});
export const licHistoryQuerySchema = agentReportDatesSchema
  .extend(listFields)
  .refine(agentReportWindow, agentReportWindowMessage);
export const licHistorySchema = z.object({
  items: z.array(licPaymentSchema),
  nextCursor: z.uuid().nullable(),
});

export type InsuranceRenewalQuery = z.output<typeof insuranceRenewalQuerySchema>;
export type LicFetchRequest = z.infer<typeof licFetchRequestSchema>;
export type CoreLicPay = z.infer<typeof coreLicPaySchema>;
export type LicHistoryQuery = z.output<typeof licHistoryQuerySchema>;
