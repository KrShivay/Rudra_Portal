import { z } from "zod";
import {
  agentParamsSchema,
  agentReportDatesSchema,
  agentReportWindow,
  agentReportWindowMessage,
} from "./schemas.js";

const kind = z.enum(["credit", "inter_network", "reversal"]);
const direction = z.enum(["sent", "received"]);
const amount = z.number().int().min(1).max(100_000_000);
const fee = z.number().int().min(0).max(100_000_000);
const total = z.number().int().min(1).max(200_000_000);
const mobile = z.string().regex(/^[6-9]\d{9}$/);
const status = z.enum(["pending", "success", "failed"]);
const timestamp = z.iso.datetime();
const party = z.object({ id: z.uuid(), name: z.string().min(1).max(160), mobile });
const limit = z.coerce.number().int().min(1).max(100).default(25);

export const networkRecipientSchema = party.extend({
  status: z.enum(["active", "inactive", "pending"]),
  consented: z.boolean(),
});
export const networkMembersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  cursor: z.uuid().optional(),
  limit,
});
export const networkMembersSchema = z.object({
  items: z.array(
    networkRecipientSchema.extend({
      balance: z.number().int().nonnegative().describe("Available member balance in paise"),
      reversible: z.boolean(),
    }),
  ),
  nextCursor: z.uuid().nullable(),
});
export const networkLookupSchema = z.strictObject({ identifier: z.union([z.uuid(), mobile]) });
export const networkQuoteRequestSchema = z.strictObject({
  kind,
  recipientId: z.uuid(),
  amount,
});
export const networkQuoteSchema = networkQuoteRequestSchema.extend({
  id: z.uuid(),
  recipient: party,
  fee,
  total,
  minAmount: amount,
  maxAmount: amount,
  expiresAt: timestamp,
});
export const networkTransferRequestSchema = z.strictObject({
  quoteId: z.uuid(),
  expectedTotal: total,
  remarks: z.string().trim().max(140).optional(),
});
export const coreNetworkTransferSchema = networkTransferRequestSchema.extend({
  clientRef: z.uuid(),
});
export const networkIdSchema = z.object({ id: z.uuid() });
export const coreNetworkIdSchema = agentParamsSchema.extend(networkIdSchema.shape);
export const networkTransferSchema = networkIdSchema.extend({
  kind,
  direction,
  counterparty: party.extend({ name: party.shape.name.nullable(), mobile: mobile.nullable() }),
  amount,
  fee,
  total,
  remarks: z.string().max(140).nullable(),
  status,
  reason: z.string().min(1).max(64).nullable(),
  createdAt: timestamp,
  completedAt: timestamp.nullable(),
});
export const networkHistoryQuerySchema = agentReportDatesSchema
  .extend({
    kind: kind.optional(),
    direction: direction.optional(),
    cursor: z.uuid().optional(),
    limit,
  })
  .refine(agentReportWindow, agentReportWindowMessage);
export const networkHistorySchema = z.object({
  items: z.array(networkTransferSchema),
  nextCursor: z.uuid().nullable(),
});
export const networkConsentInputSchema = z.strictObject({
  accepted: z.boolean(),
  termsVersion: z.string().min(1).max(32),
  managerId: z.uuid(),
});
const consentTerms = z.object({
  accepted: z.boolean(),
  termsVersion: z.string().min(1).max(32),
  terms: z.string().min(1).max(3000),
  updatedAt: timestamp.nullable(),
});
export const networkConsentSchema = consentTerms.extend({
  managerId: z.uuid().nullable(),
  reversal: consentTerms,
});

export type NetworkRecipient = z.infer<typeof networkRecipientSchema>;
export type NetworkQuote = z.infer<typeof networkQuoteSchema>;
export type NetworkTransfer = z.infer<typeof networkTransferSchema>;
export type NetworkHistoryQuery = z.output<typeof networkHistoryQuerySchema>;
