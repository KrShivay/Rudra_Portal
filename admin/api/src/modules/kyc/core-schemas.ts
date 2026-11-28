import { z } from "zod";
import { documentId, fileSchema, key, recordSchema } from "../agents/kyc.js";

// Mirrors the Core draft.25 review contract. The browser supplies no actor reference.
const date = z.iso.datetime();
const reasonCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
const kycReviewReasonCodes = [
  "DOCUMENT_UNREADABLE",
  "KYC_DOCUMENT_MISMATCH",
  "DOCUMENT_EXPIRED",
  "INFORMATION_MISMATCH",
  "OTHER",
] as const;
const kycReviewReasonCodeSchema = z.enum(kycReviewReasonCodes);
const correctionFieldSchema = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9_]*\.[a-z][a-zA-Z0-9_]*$/)
  .max(64);
export const reviewIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const reviewStatusSchema = z.enum(["pending", "approved", "rejected"]);
const reviewOutcomeSchema = z.enum(["approved", "rejected"]);
const mobileSchema = z.string().regex(/^[6-9][0-9]{9}$/);
const versionSchema = z.number().int().min(1);
const actorRefSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/);
export const reviewParams = z.object({ reviewId: reviewIdSchema });
export const documentParams = reviewParams.extend({ documentId });
export { mobileSchema };

export const kycReviewSummarySchema = z.object({
  reviewId: reviewIdSchema,
  agentId: z.uuid(),
  agentMobile: mobileSchema,
  agentName: z.string().min(1).max(100),
  submittedAt: date,
  status: reviewStatusSchema,
  decidedAt: date.nullable(),
  version: versionSchema,
  documentCount: z.number().int().min(0).max(30),
});
export const kycReviewsPageSchema = z.object({
  items: z.array(kycReviewSummarySchema),
  nextCursor: z.string().max(200).nullable(),
});

const kycReviewDocumentSchema = recordSchema.shape.documents.element
  .omit({ status: true, reason: true })
  .extend({
    status: reviewStatusSchema,
    reasonCode: kycReviewReasonCodeSchema.nullable(),
    field: correctionFieldSchema.nullable().optional(),
  });
const reviewWriteFields = {
  clientRef: z.uuid(),
  expectedVersion: versionSchema,
};
export const classifyKycReviewDocumentSchema = z.strictObject({
  ...reviewWriteFields,
  type: key,
});
export const kycReviewClassificationSchema = z.object({
  version: versionSchema,
  document: kycReviewDocumentSchema,
});
const reviewDocumentDecisionSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ documentId: documentId, outcome: z.literal("approved") }),
  z.strictObject({
    documentId: documentId,
    outcome: z.literal("rejected"),
    reasonCode: kycReviewReasonCodeSchema,
    field: correctionFieldSchema.optional(),
  }),
]);
export const decideKycReviewSchema = z
  .strictObject({
    ...reviewWriteFields,
    outcome: reviewOutcomeSchema,
    reasonCode: kycReviewReasonCodeSchema.optional(),
    field: correctionFieldSchema.optional(),
    remark: z.string().trim().min(1).max(500),
    documents: z.array(reviewDocumentDecisionSchema).max(30),
  })
  .superRefine(({ outcome, reasonCode, documents }, context) => {
    if (new Set(documents.map((document) => document.documentId)).size !== documents.length)
      context.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Document IDs must be unique",
      });
    if (
      outcome === "approved" &&
      (reasonCode || documents.some((doc) => doc.outcome === "rejected"))
    )
      context.addIssue({
        code: "custom",
        message: "Approval requires all documents approved and no rejection reason",
      });
    if (
      outcome === "rejected" &&
      !reasonCode &&
      documents.every((doc) => doc.outcome === "approved")
    )
      context.addIssue({ code: "custom", message: "Rejection requires a case or document reason" });
  });

const kycReviewDecisionSchema = z.object({
  outcome: reviewOutcomeSchema,
  reasonCode: kycReviewReasonCodeSchema.nullable(),
  field: correctionFieldSchema.nullable().optional(),
  remark: z.string().min(1).max(500),
  actorRef: actorRefSchema,
  decidedAt: date,
  version: versionSchema,
  documents: z.array(reviewDocumentDecisionSchema).max(30),
});
export const kycReviewDetailSchema = kycReviewSummarySchema.extend({
  captured: recordSchema.shape.captured,
  documents: z.array(kycReviewDocumentSchema).max(30),
  decisionHistory: z.array(kycReviewDecisionSchema).max(1),
  correction: z
    .object({
      sourceReviewId: reviewIdSchema,
      actorRef: actorRefSchema,
      reasonCode: reasonCodeSchema,
      reason: z.string().max(500),
    })
    .optional(),
});
export const kycReviewReasonsSchema = z.object({
  items: z.array(z.object({ code: kycReviewReasonCodeSchema, label: z.string().min(1).max(200) })),
});

export type ReviewSummary = z.infer<typeof kycReviewSummarySchema>;
export type ReviewDetail = z.infer<typeof kycReviewDetailSchema>;
export type Decision = z.infer<typeof decideKycReviewSchema>;
export type Classification = z.infer<typeof classifyKycReviewDocumentSchema>;

export const profileSubject = z.strictObject({ agentMobile: mobileSchema });
export const profileCorrection = z
  .strictObject({
    ...profileSubject.shape,
    ...reviewWriteFields,
    reviewId: reviewIdSchema,
    reasonCode: reasonCodeSchema,
    reason: z.string().trim().min(1).max(500),
    fields: z.strictObject({
      name: z.string().trim().min(1).max(100).optional(),
      email: z.email().max(254).optional(),
      dob: z.iso.date().optional(),
      shopName: z.string().trim().max(100).optional(),
      shopAddress: z.string().trim().min(1).max(500).optional(),
      poaAddress: z.string().trim().min(1).max(500).optional(),
    }),
    replacements: z.array(fileSchema.strict()).max(30).optional(),
  })
  .refine(
    ({ fields, replacements }) => Object.keys(fields).length > 0 || !!replacements?.length,
    "Supply a profile field or replacement document",
  );

export const profileCorrectionResult = kycReviewSummarySchema.extend({
  status: z.literal("pending"),
});
export const profileLookupResult = kycReviewDetailSchema
  .pick({
    reviewId: true,
    agentName: true,
    agentMobile: true,
    version: true,
    status: true,
    documents: true,
  })
  .extend({
    fields: z.object({
      name: z.string(),
      email: z.string(),
      dob: z.string(),
      shopName: z.string(),
      shopAddress: z.string(),
      poaAddress: z.string(),
    }),
    reasons: kycReviewReasonsSchema.shape.items,
  });

export type ProfileCorrection = z.infer<typeof profileCorrection>;
