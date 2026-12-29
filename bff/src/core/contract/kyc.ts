import { z } from "zod";
import { captureContextSchema } from "./capture-context.js";
import { aadhaarValid } from "./bc.js";

// Agent KYC (eKYC with Aadhaar OTP, then biometric). The Aadhaar number and PID data are only
// passed through: never log or store them in the BFF. Core keeps the session between steps.
const date = z.iso.datetime();
const aadhaarSchema = z
  .string()
  .regex(/^[0-9]{12}$/)
  .refine(aadhaarValid, "Invalid Aadhaar number");
const sessionRef = z.uuid();

export const kycStatusSchema = z.enum([
  "not_started",
  "in_progress",
  "verified",
  "rejected",
  "rekyc_due",
]);
const reasonCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
export const kycReviewReasonCodeSchema = reasonCodeSchema;
const kycReasonLabelSchema = z.object({
  en: z.string().min(1).max(200),
  hi: z.string().min(1).max(200),
});
const containsSensitiveIdInRemark = (value: string) =>
  /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/.test(value) ||
  /(?<![A-Za-z0-9])[A-Za-z]{5}[0-9]{4}[A-Za-z](?![A-Za-z0-9])/.test(value);
const remarkTextError = "Remark must not contain an Aadhaar or PAN number";
export const correctionFieldSchema = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9_]*\.[a-z][a-zA-Z0-9_]*$/)
  .max(64)
  .describe("Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc.");
export const kycReasonSchema = z.object({
  code: reasonCodeSchema,
  message: z.string().max(200),
});
export const kycPartnerSchema = z.object({
  code: z.string().regex(/^[a-z0-9_-]{1,32}$/),
  name: z.string().min(1).max(80),
  status: kycStatusSchema,
  rekycDueAt: date.nullable(),
  reason: kycReasonSchema.nullable(),
});
export const kycSessionSchema = z.object({
  sessionRef,
  step: z.enum(["otp", "biometric"]),
  mode: z.enum(["initial", "rekyc"]),
  aadhaarMasked: z.string().regex(/^X{8}[0-9]{4}$/),
  expiresAt: date,
  resendAvailableAt: date.nullable(),
  sendsLeft: z.number().int().min(0).max(5),
});
export const agentKycSchema = z.object({
  status: kycStatusSchema,
  verifiedAt: date.nullable(),
  rekycDueAt: date.nullable(),
  reason: kycReasonSchema.nullable(),
  partners: z.array(kycPartnerSchema).max(10),
  session: kycSessionSchema.nullable(),
});
export const kycOtpStartSchema = z.strictObject({
  aadhaar: aadhaarSchema,
  consent: z.literal(true),
});
export const kycOtpResendSchema = z.strictObject({ sessionRef });
export const kycOtpVerifySchema = z.strictObject({
  sessionRef,
  otp: z.string().regex(/^[0-9]{6}$/),
});
export const kycBiometricSchema = z.strictObject({
  sessionRef,
  pidData: z.string().min(1).max(20_000),
  deviceInfo: z.strictObject({
    dpId: z.string().min(1).max(128),
    rdsId: z.string().min(1).max(128),
    mi: z.string().min(1).max(128),
    dc: z.string().min(1).max(128),
  }),
});

export const partnerKycStatusSchema = z.enum(["not_started", "in_progress", "rejected"]);
export const partnerKycItemSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(100),
  mobileMasked: z.string().regex(/^X{6}[0-9]{4}$/),
  status: partnerKycStatusSchema,
  reason: kycReasonSchema.nullable(),
  updatedAt: date,
});
export const partnerKycQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const partnerKycPageSchema = z.object({
  items: z.array(partnerKycItemSchema),
  nextCursor: z.string().max(200).nullable(),
});

// KYC record: the data captured at onboarding and the uploaded documents. Core decides which
// sections, fields and document types exist and supplies their labels; clients render what comes
// back. Core masks sensitive values (Aadhaar: last 4 digits only); the BFF never gets the full
// number, and never PID data.
export const kycDocumentContentTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const kycDocumentMaxBytes = 5 * 1024 * 1024;
const keySchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
export const kycDocumentIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const kycCapturedFieldSchema = z.object({
  key: keySchema,
  label: z.string().min(1).max(80),
  value: z.string().max(500),
  masked: z
    .boolean()
    .describe("True for masked values, including GSTIN where the embedded PAN is masked."),
});
export const kycCapturedSectionSchema = z.object({
  key: keySchema,
  title: z.string().min(1).max(80),
  fields: z.array(kycCapturedFieldSchema).max(40),
});
export const kycDocumentSchema = z.object({
  documentId: kycDocumentIdSchema,
  type: keySchema,
  label: z.string().min(1).max(80),
  contentType: z.enum(kycDocumentContentTypes),
  sizeBytes: z.number().int().min(1).max(kycDocumentMaxBytes),
  uploadedAt: date,
  status: z.enum(["accepted", "pending", "rejected"]),
  reason: z.string().max(200).nullable(),
});
export const agentKycRecordSchema = z.object({
  captured: z.array(kycCapturedSectionSchema).max(20),
  documents: z.array(kycDocumentSchema).max(30),
});
// The file is returned as base64 inside JSON, like the IIBF certificate, so the Core client stays
// JSON-only. Max 5 MiB decoded (about 7 MB encoded).
export const kycDocumentFileSchema = z.object({
  documentId: kycDocumentIdSchema,
  contentType: z.enum(kycDocumentContentTypes),
  filename: z.string().min(1).max(100),
  sizeBytes: z.number().int().min(1).max(kycDocumentMaxBytes),
  contentBase64: z
    .string()
    .min(1)
    .max(Math.ceil((kycDocumentMaxBytes * 4) / 3) + 4),
});
export const kycDocumentParamsSchema = z.object({
  agentId: z.uuid(),
  documentId: kycDocumentIdSchema,
});
export const partnerKycRecordParamsSchema = z.object({
  agentId: z.uuid(),
  partnerAgentId: z.uuid(),
});
export const partnerKycDocumentParamsSchema = partnerKycRecordParamsSchema.extend({
  documentId: kycDocumentIdSchema,
});

export type AgentKycRecord = z.infer<typeof agentKycRecordSchema>;
export type KycDocument = z.infer<typeof kycDocumentSchema>;
export type KycDocumentFile = z.infer<typeof kycDocumentFileSchema>;
export type AgentKyc = z.infer<typeof agentKycSchema>;
export type KycSession = z.infer<typeof kycSessionSchema>;
export type KycBiometric = z.infer<typeof kycBiometricSchema>;
export type PartnerKycQuery = z.output<typeof partnerKycQuerySchema>;
export type PartnerKycPage = z.infer<typeof partnerKycPageSchema>;

// Back-office reviews (draft.19). Each review snapshots one submission and has one final outcome.
const reviewIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const reviewStatusSchema = z.enum(["pending", "approved", "rejected"]);
const reviewOutcomeSchema = z.enum(["approved", "rejected"]);
const mobileSchema = z.string().regex(/^[6-9][0-9]{9}$/);
export const panSchema = z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/);
const panMaskedSchema = z.string().regex(/^X{6}[0-9]{3}[A-Z]$/);
const versionSchema = z.number().int().min(1);
const actorRefSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/);
const reviewDay = z.iso
  .date()
  .describe("UTC calendar date, inclusive. Supply both dates for a range of at most 31 days.");

export const agentLookupRequestSchema = z
  .strictObject({
    mobile: mobileSchema.optional(),
    pan: panSchema.optional(),
  })
  .refine(
    ({ mobile, pan }) => Boolean(mobile) !== Boolean(pan),
    "Supply either mobile or pan, not both",
  );
export const agentLookupSchema = z.object({
  agentId: z.uuid(),
  mobile: mobileSchema,
  mobileMasked: z.string().regex(/^X{6}[0-9]{4}$/),
  panMasked: panMaskedSchema.nullable().optional(),
  name: z.string().min(1).max(100),
  status: z.enum(["pending", "active", "inactive"]),
});
export type AgentLookupRequest = z.infer<typeof agentLookupRequestSchema>;
export type AgentLookup = z.infer<typeof agentLookupSchema>;

export const kycReviewParamsSchema = z.object({ reviewId: reviewIdSchema });
export const kycReviewDocumentParamsSchema = kycReviewParamsSchema.extend({
  documentId: kycDocumentIdSchema,
});
export const kycReviewsQuerySchema = z
  .strictObject({
    status: reviewStatusSchema.optional(),
    submittedFrom: reviewDay.optional(),
    submittedTo: reviewDay.optional(),
    agentMobile: mobileSchema.optional(),
    agentPan: panSchema.optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine(({ submittedFrom, submittedTo }) => {
    if (!submittedFrom || !submittedTo) return submittedFrom === submittedTo;
    const span = Date.parse(submittedTo) - Date.parse(submittedFrom);
    return span >= 0 && span < 31 * 86_400_000;
  }, "Supply both submission dates in order for a range of at most 31 days")
  .refine(
    ({ agentMobile, agentPan }) => !(agentMobile && agentPan),
    "Supply either agentMobile or agentPan, not both",
  );

export const kycReviewSummarySchema = z.object({
  reviewId: reviewIdSchema,
  agentId: z.uuid(),
  agentMobile: mobileSchema,
  agentPanMasked: panMaskedSchema.nullable().optional(),
  agentName: z.string().min(1).max(100),
  submittedAt: date,
  status: reviewStatusSchema,
  decidedAt: date.nullable(),
  version: versionSchema,
  documentCount: z.number().int().min(0).max(30),
});
export const kycReviewDecidedSchema = z
  .object({
    type: z.literal("kyc_review_decided"),
    reviewId: reviewIdSchema,
    agentId: z.uuid(),
    applicationId: z.uuid().nullable(),
    applicationKind: z.enum(["onboarding", "rekyc"]).nullable(),
    outcome: reviewOutcomeSchema,
    agentType: z.enum(["agent", "distributor"]),
    distributorRef: z.uuid().nullable(),
  })
  .refine(
    ({ applicationId, applicationKind }) => (applicationId === null) === (applicationKind === null),
    "Application ID and kind must be supplied together",
  );
export const kycReviewChangesPageSchema = z.object({
  items: z.array(kycReviewDecidedSchema),
  nextCursor: z.string().max(200),
});
export type KycReviewDecided = z.infer<typeof kycReviewDecidedSchema>;

export const kycReviewsPageSchema = z.object({
  items: z.array(kycReviewSummarySchema),
  nextCursor: z.string().max(200).nullable(),
});

export const kycReviewDocumentSchema = kycDocumentSchema
  .omit({ status: true, reason: true })
  .extend({
    status: reviewStatusSchema,
    reasonCode: kycReviewReasonCodeSchema.nullable(),
    reasonLabel: kycReasonLabelSchema.nullable().optional(),
    remark: z.string().min(1).max(300).nullable().optional(),
    field: correctionFieldSchema.nullable().optional(),
  });
const reviewWriteFields = {
  clientRef: z.uuid(),
  actorRef: actorRefSchema,
  expectedVersion: versionSchema,
};
export const classifyKycReviewDocumentSchema = z.strictObject({
  ...reviewWriteFields,
  type: keySchema,
});
export const kycReviewClassificationSchema = z.object({
  version: versionSchema,
  document: kycReviewDocumentSchema,
});
const reviewDocumentDecisionInputSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ documentId: kycDocumentIdSchema, outcome: z.literal("approved") }),
  z.strictObject({
    documentId: kycDocumentIdSchema,
    outcome: z.literal("rejected"),
    reasonCode: kycReviewReasonCodeSchema,
    remark: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .refine((value) => !containsSensitiveIdInRemark(value), remarkTextError)
      .optional(),
    field: correctionFieldSchema.optional(),
  }),
]);
const reviewDocumentDecisionResponseSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ documentId: kycDocumentIdSchema, outcome: z.literal("approved") }),
  z.strictObject({
    documentId: kycDocumentIdSchema,
    outcome: z.literal("rejected"),
    reasonCode: kycReviewReasonCodeSchema,
    reasonLabel: kycReasonLabelSchema.optional(),
    remark: z.string().min(1).max(300).optional(),
    field: correctionFieldSchema.optional(),
  }),
]);
export const decideKycReviewSchema = z
  .strictObject({
    ...reviewWriteFields,
    outcome: reviewOutcomeSchema,
    reasonCode: kycReviewReasonCodeSchema.optional(),
    field: correctionFieldSchema.optional(),
    remark: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((value) => !containsSensitiveIdInRemark(value), remarkTextError),
    documents: z.array(reviewDocumentDecisionInputSchema).max(30),
  })
  .superRefine(({ outcome, reasonCode, field, documents }, context) => {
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
    if (outcome === "rejected" && !field && documents.every((doc) => doc.outcome === "approved"))
      context.addIssue({
        code: "custom",
        path: ["field"],
        message: "Rejection requires at least one rejected document or a rejected field",
      });
  });

export const kycReviewDecisionSchema = z.object({
  outcome: reviewOutcomeSchema,
  reasonCode: kycReviewReasonCodeSchema.nullable(),
  reasonLabel: kycReasonLabelSchema.nullable().optional(),
  field: correctionFieldSchema.nullable().optional(),
  remark: z.string().min(1).max(500),
  actorRef: actorRefSchema,
  decidedAt: date,
  version: versionSchema,
  documents: z.array(reviewDocumentDecisionResponseSchema).max(30),
});
const kycProfileFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  email: z.email().max(254).optional(),
  dob: z.iso.date().describe("Date of birth, at least 18 years before submission (UTC)").optional(),
  shopName: z.string().trim().max(100).optional(),
  shopAddress: z.string().trim().min(1).max(500).optional(),
  poaAddress: z.string().trim().min(1).max(500).optional(),
});
const profileCorrectionMetadata = z.object({
  sourceReviewId: reviewIdSchema,
  actorRef: actorRefSchema,
  reasonCode: reasonCodeSchema,
  reason: z.string().trim().min(1).max(500),
});
export const kycCorrectionBodyLimit = 14 * 1024 * 1024;
export const correctKycProfileSchema = z
  .strictObject({
    ...reviewWriteFields,
    reasonCode: profileCorrectionMetadata.shape.reasonCode,
    reason: profileCorrectionMetadata.shape.reason,
    fields: kycProfileFieldsSchema,
    replacements: z
      .array(kycDocumentFileSchema.strict())
      .max(30)
      .optional()
      .describe(
        "Replace document slots by ID, keeping their classified types. At most 10 MiB decoded in total.",
      ),
  })
  .refine(
    ({ fields, replacements }) => Object.keys(fields).length > 0 || !!replacements?.length,
    "Supply a profile field or replacement document",
  );
export const kycCorrectionResultSchema = kycReviewSummarySchema.extend({
  status: z.literal("pending"),
});
export type CorrectKycProfile = z.infer<typeof correctKycProfileSchema>;

const kycReviewPreviousDocumentDecisionSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("approved") }),
  z.strictObject({
    outcome: z.literal("rejected"),
    reasonCode: kycReviewReasonCodeSchema,
    reasonLabel: kycReasonLabelSchema.optional(),
    remark: z.string().min(1).max(300).optional(),
    field: correctionFieldSchema.optional(),
  }),
]);
const kycReviewDocumentChangeSchema = z.object({
  documentId: kycDocumentIdSchema,
  type: keySchema,
  change: z.enum(["added", "replaced", "unchanged"]),
  previousDecision: kycReviewPreviousDocumentDecisionSchema.optional(),
});
export const kycReviewChangesSchema = z.object({
  sourceReviewId: reviewIdSchema,
  documents: z.array(kycReviewDocumentChangeSchema).max(30),
  removedDocumentTypes: z.array(keySchema).max(30),
  previousField: correctionFieldSchema
    .optional()
    .describe("Field named by the case rejection of the source review."),
  fields: z
    .array(correctionFieldSchema)
    .max(800)
    .describe("Changed field paths, never values. A masked value that may have changed is listed."),
});
export const kycReviewDetailSchema = kycReviewSummarySchema.extend({
  assistedByRef: z.uuid().optional(),
  captureContext: captureContextSchema.optional(),
  captured: agentKycRecordSchema.shape.captured,
  addressEntryMode: z.enum(["lookup", "manual"]).optional(),
  documents: z.array(kycReviewDocumentSchema).max(30),
  decisionHistory: z.array(kycReviewDecisionSchema).max(1),
  correction: profileCorrectionMetadata.optional(),
  changes: kycReviewChangesSchema.optional(),
});
const kycReviewReasonStatusSchema = z.enum(["active", "retired"]);
const kycReviewReasonScopeSchema = z.enum(["document", "case", "both"]);
export const kycReviewReasonParamsSchema = z.object({ code: kycReviewReasonCodeSchema });
export const kycReviewReasonsQuerySchema = z.strictObject({
  includeRetired: z.enum(["true", "false"]).optional(),
});
export const kycReviewReasonItemSchema = z.object({
  code: kycReviewReasonCodeSchema,
  label: z.string().min(1).max(200),
  labelEn: z.string().min(1).max(200),
  labelHi: z.string().min(1).max(200),
  status: kycReviewReasonStatusSchema,
  scope: kycReviewReasonScopeSchema,
  version: versionSchema,
});
export const kycReviewReasonsSchema = z.object({
  items: z.array(kycReviewReasonItemSchema),
});
export const createKycReviewReasonSchema = z.strictObject({
  clientRef: z.uuid(),
  actorRef: actorRefSchema,
  code: kycReviewReasonCodeSchema,
  labelEn: z.string().trim().min(1).max(200),
  labelHi: z.string().trim().min(1).max(200),
  scope: kycReviewReasonScopeSchema.default("both"),
});
export const updateKycReviewReasonSchema = z.strictObject({
  clientRef: z.uuid(),
  actorRef: actorRefSchema,
  expectedVersion: versionSchema,
  labelEn: z.string().trim().min(1).max(200),
  labelHi: z.string().trim().min(1).max(200),
  scope: kycReviewReasonScopeSchema.optional(),
});
export const kycReviewReasonStateWriteSchema = z.strictObject({
  clientRef: z.uuid(),
  actorRef: actorRefSchema,
  expectedVersion: versionSchema,
});

export type KycReviewsQuery = z.output<typeof kycReviewsQuerySchema>;
export type KycReviewReasonsQuery = z.output<typeof kycReviewReasonsQuerySchema>;
export type KycReasonLabel = z.infer<typeof kycReasonLabelSchema>;
export type KycReviewReasonItem = z.infer<typeof kycReviewReasonItemSchema>;
export type CreateKycReviewReason = z.input<typeof createKycReviewReasonSchema>;
export type UpdateKycReviewReason = z.input<typeof updateKycReviewReasonSchema>;
export type KycReviewReasonStateWrite = z.infer<typeof kycReviewReasonStateWriteSchema>;
export type KycReviewSummary = z.infer<typeof kycReviewSummarySchema>;
export type KycReviewDetail = z.infer<typeof kycReviewDetailSchema>;
export type KycReviewChanges = z.infer<typeof kycReviewChangesSchema>;
export type KycReviewDocumentChange = z.infer<typeof kycReviewDocumentChangeSchema>;
export type KycReviewDocument = z.infer<typeof kycReviewDocumentSchema>;
export type KycReviewDecision = z.infer<typeof kycReviewDecisionSchema>;
export type KycReviewClassification = z.infer<typeof kycReviewClassificationSchema>;
export type ClassifyKycReviewDocument = z.infer<typeof classifyKycReviewDocumentSchema>;
export type DecideKycReview = z.infer<typeof decideKycReviewSchema>;
