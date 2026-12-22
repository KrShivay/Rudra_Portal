import { storedGeo } from "../../platform/geo.js";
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

const ticketSummary = z.object({
  id: z.uuid(),
  agent: z.object({ id: z.uuid(), name: z.string(), mobileMasked: z.string() }),
  subject: z.string(),
  status,
  serviceCode: z.string().nullable(),
  transactionRef: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export const ticketView = ticketSummary.extend({
  description: z.string(),
  transaction: z
    .object({
      amount: z.number().int().nonnegative(),
      status: z.enum(["pending", "success", "failed", "reversed"]),
      createdAt: z.iso.datetime(),
    })
    .nullable(),
  remarks: z.array(
    z.object({
      id: z.number().int(),
      authorKind: z.enum(["agent", "staff"]),
      staffName: z.string().nullable(),
      text: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
});
export const ticketPage = z.object({ items: z.array(ticketSummary), hasMore: z.boolean() });

const remarkText = z.string().trim().min(2).max(2000);
export const remarkInput = z.strictObject({ text: remarkText });

// Tickets only move forward. Staff can append a remark in the same transaction.
export const statusInput = z.strictObject({
  status: z.enum(["in_review", "resolved"]),
  remark: remarkText.optional(),
});

export const requestIdParams = z.object({
  requestId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,64}$/),
});

const requestAuditEvent = z.object({
  geo: storedGeo.nullable().optional(),
  id: z.uuid(),
  actorId: z.uuid().nullable(),
  action: z.string(),
  target: z.string().nullable(),
  requestId: z.string(),
  meta: z.record(z.string(), z.unknown()),
  at: z.iso.datetime(),
});

const requestDeviceRevocation = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  model: z.string(),
  appVersion: z.string(),
  status: z.string(),
  boundAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
  revokedReason: z.string().nullable(),
});

export const requestLookupResponse = z.object({
  requestId: z.string(),
  auditEvents: z.array(requestAuditEvent),
  recentDeviceRevocations: z.array(requestDeviceRevocation),
});

export type TicketFilters = z.infer<typeof ticketFilters>;
export type StatusInput = z.infer<typeof statusInput>;
