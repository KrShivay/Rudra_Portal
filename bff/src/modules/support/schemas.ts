import { z } from "zod";

export const supportTicketBody = z.strictObject({
  subject: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
});

export const supportTicketView = z.object({
  reference: z.uuid(),
  subject: z.string(),
  status: z.enum(["open", "in_review", "resolved"]),
  reply: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const lastSupportTicketPage = 10000;
export const supportTicketQuery = z.strictObject({
  page: z.coerce.number<number>().int().min(1).max(lastSupportTicketPage).default(1),
});

export const supportTicketPage = z.object({
  items: z.array(supportTicketView),
  hasMore: z.boolean(),
});

export type SupportTicketBody = z.infer<typeof supportTicketBody>;
export type SupportTicket = z.infer<typeof supportTicketView>;
