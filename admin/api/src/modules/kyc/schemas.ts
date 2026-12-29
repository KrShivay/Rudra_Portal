import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  agentCodeSchema,
  kycReviewDetailSchema,
  kycReviewSummarySchema,
  mobileOrPanSchema,
  normalizedPanSchema,
  reviewIdSchema,
} from "./core-schemas.js";

const dayMs = 86_400_000;
const utcDay = z.iso
  .date()
  .describe("Inclusive calendar date in dateBasis, applied to submission time");
const dateFields = { submittedFrom: utcDay, submittedTo: utcDay };
const instant = (label: string) => z.iso.datetime({ offset: true }).describe(label);
const instantFields = {
  from: instant("Inclusive start instant (ISO 8601 with offset), applied to submission time"),
  until: instant("Exclusive end instant (ISO 8601 with offset), applied to submission time"),
};

export function submissionRange(
  { submittedFrom, submittedTo, dateBasis }: z.infer<typeof dashboardQuery>,
  maxDays: number,
) {
  const offset = dateBasis === "IST" ? 330 * 60_000 : 0;
  const from = Date.parse(submittedFrom) - offset;
  const end = Date.parse(submittedTo) + dayMs - offset;
  if (!(end > from && end - from <= maxDays * dayMs))
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Supply up to ${maxDays} days in order`,
      ["submittedFrom", "submittedTo"],
      { reason: "STAFF_KYC_SUBMITTED_DATE_WINDOW_INVALID" },
    );
  return { from: new Date(from), end: new Date(end) };
}

export function instantRange({ from, until }: z.infer<typeof reportRangeSchema>, maxDays: number) {
  const start = Date.parse(from);
  const end = Date.parse(until);
  if (!(end > start && end - start <= maxDays * dayMs))
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Supply a range of up to ${maxDays} days in order`,
      ["from", "until"],
      { reason: "STAFF_KYC_INSTANT_WINDOW_INVALID" },
    );
  return { from: new Date(start), end: new Date(end) };
}

const status = z.enum(["PENDING", "ASSIGNED", "APPROVED", "REJECTED"]);
export const dashboardQuery = z.strictObject({
  ...dateFields,
  dateBasis: z.enum(["UTC", "IST"]).optional().describe("Calendar date basis; defaults to UTC"),
});
const queueSort = z.enum(["submitted_desc", "submitted_asc", "status_asc", "status_desc"]);
export type QueueSort = z.infer<typeof queueSort>;
export const reportRangeSchema = z.strictObject(instantFields);
const filterFields = {
  ...instantFields,
  status: status.optional(),
  officerId: z.uuid().optional(),
  agentMobile: mobileOrPanSchema.optional(),
  agentPan: normalizedPanSchema.optional(),
  agentCode: agentCodeSchema.optional(),
};
const atMostOneIdentifier = ({
  agentMobile,
  agentPan,
  agentCode,
}: {
  agentMobile?: string;
  agentPan?: string;
  agentCode?: string;
}) => [agentMobile, agentPan, agentCode].filter(Boolean).length <= 1;
const atMostOneMessage = "Supply at most one of agentMobile, agentPan, or agentCode";

export const filtersSchema = z
  .strictObject(filterFields)
  .refine(atMostOneIdentifier, atMostOneMessage);
const paginationSchema = z.strictObject({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const queueQuery = paginationSchema
  .extend({
    sort: queueSort.default("submitted_desc"),
    reference: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional()
      .describe("Case reference, exact or prefix"),
    agentMobile: mobileOrPanSchema
      .optional()
      .describe("Exact 10-digit agent mobile number or 10-character PAN"),
    agentPan: normalizedPanSchema.optional().describe("Exact 10-character agent PAN"),
    agentCode: agentCodeSchema.optional().describe("Exact 8-digit agent code (SMID)"),
    actionable: z
      .enum(["true", "false"])
      .default("true")
      .describe("true lists open cases only; false also lists the officer's decided cases"),
  })
  .refine(atMostOneIdentifier, atMostOneMessage);
export const openCasesQuery = paginationSchema
  .extend({
    sort: queueSort.default("submitted_desc"),
    officerId: z.uuid().optional().describe("Filter by assigned KYC officer"),
    unassigned: z
      .enum(["true", "false"])
      .default("false")
      .describe("true lists unassigned open cases only"),
  })
  .refine(({ officerId, unassigned }) => !(officerId && unassigned === "true"), {
    message: "Cannot filter by both officerId and unassigned",
  });
export const reportInput = z
  .strictObject({ ...filterFields, ...paginationSchema.shape })
  .refine(atMostOneIdentifier, atMostOneMessage);
export type ReportFilters = z.infer<typeof filtersSchema>;

const cursorFields = z.tuple([z.iso.datetime(), reviewIdSchema, status.optional()]);
export function decodeCursor(cursor: string | undefined) {
  if (!cursor) return;
  try {
    if (!/^[\w-]+$/.test(cursor)) throw new Error();
    const [submittedAt, reviewId, status] = cursorFields.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    return { submittedAt: new Date(submittedAt), reviewId, ...(status ? { status } : {}) };
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor", ["cursor"], {
      reason: "STAFF_KYC_REVIEW_CURSOR_DECODE_FAILED",
    });
  }
}

export const encodeCursor = (row: {
  submittedAt: string;
  reviewId: string;
  status?: z.infer<typeof status>;
}) =>
  Buffer.from(
    JSON.stringify([row.submittedAt, row.reviewId, ...(row.status ? [row.status] : [])]),
  ).toString("base64url");

export const officer = z.object({ id: z.uuid(), name: z.string() });
export const counts = z.object({
  PENDING: z.number().int(),
  ASSIGNED: z.number().int(),
  APPROVED: z.number().int(),
  REJECTED: z.number().int(),
});
export type Counts = z.infer<typeof counts>;

const localStatus = { status, officer: officer.nullable() };
export const reportRow = kycReviewSummarySchema.extend({
  ...localStatus,
  reasonCodes: z.array(z.string()),
});
export const queuePage = z.object({
  items: z.array(reportRow),
  nextCursor: z.string().nullable(),
  syncPending: z.boolean().describe("More Core review pages remain in the current scan"),
  assignedElsewhere: z
    .boolean()
    .optional()
    .describe("True when an exact reference search matched a case assigned to another officer"),
});
export const assignment = z.object({
  previousOfficerId: z.uuid().nullable(),
  officerId: z.uuid(),
  actorId: z.uuid().nullable(),
  reason: z.string(),
  at: z.iso.datetime(),
});
const assistedByEarlierHelper = z.object({
  employeeCode: z.string(),
  employeeName: z.string(),
  employeeStatus: z.string(),
  managerName: z.string().nullable(),
});
export const assistedBySchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("resolved"),
    employeeCode: z.string(),
    employeeName: z.string(),
    employeeStatus: z.string(),
    managerName: z.string().nullable(),
    leadId: z.uuid(),
    leadCreatedAt: z.iso.datetime(),
    earlierHelpers: z.array(assistedByEarlierHelper),
  }),
  z.object({
    status: z.literal("unknown"),
  }),
]);
export const detailResponse = kycReviewDetailSchema.extend({
  ...localStatus,
  assignments: z.array(assignment),
  assistedBy: assistedBySchema.optional(),
});
export const dashboardResponse = z.object({
  counts,
  officers: z.array(officer.extend({ counts })),
  syncPending: queuePage.shape.syncPending,
});

export function localReviewStatus(
  coreStatus: "pending" | "approved" | "rejected",
  officerId: string | null,
): z.infer<typeof status> {
  if (coreStatus === "pending") return officerId ? "ASSIGNED" : "PENDING";
  return coreStatus === "approved" ? "APPROVED" : "REJECTED";
}
