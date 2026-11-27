import { z } from "zod";
import {
  agentParamsSchema,
  agentReportDatesSchema,
  agentReportWindow,
  agentReportWindowMessage,
} from "./schemas.js";

const billerId = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const fieldId = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const reference = z.string().min(1).max(64);
const amount = z.number().int().positive().max(100_000_000);
const fee = z.number().int().nonnegative().max(100_000_000);
const total = z.number().int().positive().max(200_000_000);
const timestamp = z.iso.datetime();

const cmsFieldSchema = z.object({
  id: fieldId,
  label: z.string().min(1).max(80),
  format: z.enum(["digits", "alphanumeric", "mobile"]),
  required: z.boolean(),
  minLength: z.number().int().min(1).max(64),
  maxLength: z.number().int().min(1).max(64),
});
const cmsBillerSchema = z.object({
  id: billerId,
  name: z.string().min(1).max(80),
  fields: z.array(cmsFieldSchema).min(1).max(10),
});
export const cmsBillersSchema = z.object({ items: z.array(cmsBillerSchema) });
export const cmsFetchRequestSchema = z.strictObject({
  billerId,
  fields: z.record(fieldId, z.string().trim().min(1).max(64)),
});
const amountRule = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), amount }),
  z.object({ kind: z.literal("range"), minAmount: amount, maxAmount: amount }),
]);
const billerReference = z.object({
  billerId,
  billerName: z.string().min(1).max(80),
  reference,
});
export const cmsReferenceSchema = billerReference.extend({
  fetchRef: z.uuid(),
  customerName: z.string().min(1).max(120).nullable(),
  dueDate: z.iso.date().nullable(),
  amountRule,
  expiresAt: timestamp,
});
export const cmsQuoteRequestSchema = z.strictObject({ fetchRef: z.uuid(), amount });
export const cmsQuoteSchema = cmsQuoteRequestSchema.extend({ fee, total, expiresAt: timestamp });
export const cmsPayRequestSchema = cmsQuoteRequestSchema.extend({ expectedTotal: total });
export const coreCmsPaySchema = cmsPayRequestSchema.extend({ clientRef: z.uuid() });

const status = z.enum(["pending", "success", "failed"]);
export const cmsPaymentIdSchema = z.object({ id: z.uuid() });
export const coreCmsPaymentIdSchema = agentParamsSchema.extend(cmsPaymentIdSchema.shape);
export const cmsPaymentSchema = billerReference.extend({
  ...cmsPaymentIdSchema.shape,
  amount,
  fee,
  total,
  status,
  reason: z.enum(["INSUFFICIENT_BALANCE", "PARTNER_DECLINED"]).nullable(),
  providerRef: z.string().min(1).max(64).nullable(),
  createdAt: timestamp,
  completedAt: timestamp.nullable(),
});
export const cmsHistoryQuerySchema = agentReportDatesSchema
  .extend({
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: status.optional(),
  })
  .refine(agentReportWindow, agentReportWindowMessage);
export const cmsHistorySchema = z.object({
  items: z.array(cmsPaymentSchema),
  nextCursor: z.uuid().nullable(),
});

export type CmsBiller = z.infer<typeof cmsBillerSchema>;
export type CmsFetchRequest = z.infer<typeof cmsFetchRequestSchema>;
export type CmsQuoteRequest = z.infer<typeof cmsQuoteRequestSchema>;
export type CmsReference = z.infer<typeof cmsReferenceSchema>;
export type CoreCmsPay = z.infer<typeof coreCmsPaySchema>;
export type CmsHistoryQuery = z.output<typeof cmsHistoryQuerySchema>;
