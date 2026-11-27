import { z } from "zod";

const status = z.enum(["pending_review", "approved", "rejected"]);
const contentType = z.enum(["image/png", "image/jpeg", "application/pdf"]);
export const pageSize = 20;

export const certificateFilters = z.object({
  status: status.default("pending_review"),
  page: z.coerce.number<number>().int().min(1).max(10000).default(1),
});

export const certificateSummary = z.object({
  agent: z.object({ id: z.uuid(), name: z.string(), mobileMasked: z.string() }),
  status,
  contentType,
  size: z.int(),
  uploadedAt: z.iso.datetime(),
  reviewReason: z.string().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
});
export const certificatePage = z.object({
  items: z.array(certificateSummary),
  hasMore: z.boolean(),
});
export const certificateFile = certificateSummary.extend({
  data: z.base64().describe("Base64-encoded certificate, up to 1 MiB decoded"),
});

export const agentParams = z.object({ agentId: z.uuid() });
export const decisionInput = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approve") }),
  z.strictObject({ decision: z.literal("reject"), reason: z.string().trim().min(3).max(300) }),
]);

export type CertificateFilters = z.infer<typeof certificateFilters>;
export type DecisionInput = z.infer<typeof decisionInput>;
