import { z } from "zod";

const status = z.enum(["open", "in_review", "resolved"]);
export const pageSize = 20;

export const ticketFilters = z.object({
  status: status.optional(),
  agent: z.string().trim().min(1).max(120).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number<number>().int().min(1).max(10000).default(1),
});

export const ticketSummary = z.object({
  id: z.uuid(),
  agent: z.object({ id: z.uuid(), name: z.string(), mobileMasked: z.string() }),
  subject: z.string(),
  status,
  hasReply: z.boolean(),
  createdAt: z.iso.datetime(),
});
export const ticketView = ticketSummary.extend({
  description: z.string(),
  reply: z.string().nullable(),
  repliedAt: z.iso.datetime().nullable(),
});
export const ticketPage = z.object({ items: z.array(ticketSummary), hasMore: z.boolean() });

// Tickets only move forward; a reply is optional and replaces the previous one.
export const statusInput = z.strictObject({
  status: z.enum(["in_review", "resolved"]),
  reply: z.string().trim().min(1).max(2000).optional(),
});

export type TicketFilters = z.infer<typeof ticketFilters>;
export type StatusInput = z.infer<typeof statusInput>;
