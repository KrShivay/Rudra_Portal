import { z } from "zod";
import { paymentServiceCodeSchema, transactionStateSchema } from "../../core/contract/schemas.js";

const transactionRef = z.string().trim().min(1).max(120);
export const supportLookupParams = z.strictObject({
  serviceCode: paymentServiceCodeSchema,
  transactionRef,
});
export const supportTransaction = supportLookupParams.extend({
  amount: z.number().int().nonnegative(),
  status: transactionStateSchema,
  createdAt: z.iso.datetime(),
});
export const supportTicketParams = z.strictObject({ id: z.uuid() });
export const supportRemarkBody = z.strictObject({ text: z.string().trim().min(2).max(2000) });
const supportRemark = z.object({
  id: z.number().int(),
  authorKind: z.enum(["agent", "staff"]),
  staffName: z.string().nullable(),
  text: z.string(),
  createdAt: z.iso.datetime(),
});

export const supportTicketBody = z.strictObject({
  subject: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  serviceCode: paymentServiceCodeSchema.optional(),
  transactionRef: transactionRef.optional(),
});

export const supportTicketView = z.object({
  reference: z.uuid(),
  subject: z.string(),
  status: z.enum(["open", "in_review", "resolved"]),
  serviceCode: paymentServiceCodeSchema.nullable(),
  transactionRef: transactionRef.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const supportTicketDetail = supportTicketView.extend({
  description: z.string(),
  transaction: supportTransaction.nullable(),
  remarks: z.array(supportRemark),
});

export const lastSupportTicketPage = 10000;
export const supportTicketQuery = z.strictObject({
  page: z.coerce.number<number>().int().min(1).max(lastSupportTicketPage).default(1),
});

export const supportTicketPage = z.object({
  items: z.array(supportTicketView),
  hasMore: z.boolean(),
});

export type SupportTicketBody = Pick<z.infer<typeof supportTicketBody>, "subject" | "description">;
export type SupportTransaction = z.infer<typeof supportTransaction>;
export type SupportTicket = z.infer<typeof supportTicketView>;
