import { z } from "zod";
import { documentId, fileSchema, key, recordSchema } from "../agents/kyc.js";

// Mirrors the Core draft.50 review contract. The browser supplies no actor reference.
const date = z.iso.datetime();
const reasonCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
const kycReviewReasonCodeSchema = reasonCodeSchema;
const kycReasonLabelSchema = z.object({
  en: z.string().min(1).max(200),
  hi: z.string().min(1).max(200),
});
const containsSensitiveIdInRemark = (value: string) =>
  /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/.test(value) ||
  /(?<![A-Za-z0-9])[A-Za-z]{5}[0-9]{4}[A-Za-z](?![A-Za-z0-9])/.test(value);
const remarkTextError = "Remark must not contain an Aadhaar or PAN number";
const correctionFieldSchema = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9_]*\.[a-z][a-zA-Z0-9_]*$/)
  .max(64);
export const reviewIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const reviewStatusSchema = z.enum(["pending", "approved", "rejected"]);
const reviewOutcomeSchema = z.enum(["approved", "rejected"]);
const mobileSchema = z.string().regex(/^[6-9][0-9]{9}$/);
const panSchema = z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/);
const panMaskedSchema = z.string().regex(/^X{6}[0-9]{3}[A-Z]$/);
export const agentCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{8}$/, "Enter an 8-digit agent code");
const versionSchema = z.number().int().min(1);
const actorRefSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/);
export const reviewParams = z.object({ reviewId: reviewIdSchema });
export const documentParams = reviewParams.extend({ documentId });
export { mobileSchema };

export const isPanInput = (value: string) => /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/.test(value.trim());
const isMobileInput = (value: string) => /^[6-9][0-9]{9}$/.test(value.trim());
export const mobileOrPanSchema = z
  .string()
  .trim()
  .transform((value) => (isPanInput(value) ? value.toUpperCase() : value))
  .refine(
    (value) => isMobileInput(value) || panSchema.safeParse(value).success,
    "Enter a 10-digit mobile number or 10-character PAN",
  );
export const normalizedPanSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => panSchema.safeParse(value).success, "Enter a 10-character PAN");

export const coreAgentLookupSchema = z.object({
  agentId: z.uuid(),
  mobile: mobileSchema,
  mobileMasked: z.string().regex(/^X{6}[0-9]{4}$/),
  panMasked: panMaskedSchema.nullable().optional(),
  name: z.string().min(1).max(100),
  status: z.enum(["pending", "active", "inactive"]),
});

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
export const kycReviewsPageSchema = z.object({
  items: z.array(kycReviewSummarySchema),
  nextCursor: z.string().max(200).nullable(),
});

const kycReviewDocumentSchema = recordSchema.shape.documents.element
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
const reviewDocumentDecisionInputSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ documentId: documentId, outcome: z.literal("approved") }),
  z.strictObject({
    documentId: documentId,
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
  z.strictObject({ documentId: documentId, outcome: z.literal("approved") }),
  z.strictObject({
    documentId: documentId,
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

const kycReviewDecisionSchema = z.object({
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
const captureGeoSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyM: z.number().int().nonnegative(),
  fixAt: z.iso.datetime(),
  mock: z.boolean(),
  precision: z.enum(["precise", "approximate"]),
});

const captureGeocodeSchema = z.strictObject({
  line: z.string().max(500).nullable(),
  subLocality: z.string().max(500).nullable(),
  locality: z.string().max(500).nullable(),
  district: z.string().max(500).nullable(),
  state: z.string().max(500).nullable(),
  pincode: z.string().max(500).nullable(),
  country: z.string().max(500).nullable(),
});

const captureContextSchema = z.strictObject({
  device: z.strictObject({
    manufacturer: z.string().max(200).nullable(),
    model: z.string().max(200).nullable(),
    os: z.string().max(200).nullable(),
    appVersion: z.string().max(200).nullable(),
    installId: z.uuid().nullable(),
  }),
  geo: captureGeoSchema.nullable(),
  geocode: captureGeocodeSchema.nullable(),
  serverIp: z.union([z.ipv4(), z.ipv6()]),
});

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
  documentId,
  type: key,
  change: z.enum(["added", "replaced", "unchanged"]),
  previousDecision: kycReviewPreviousDocumentDecisionSchema.optional(),
});
const kycReviewChangesSchema = z.object({
  sourceReviewId: reviewIdSchema,
  documents: z.array(kycReviewDocumentChangeSchema).max(30),
  removedDocumentTypes: z.array(key).max(30),
  previousField: correctionFieldSchema.optional(),
  fields: z.array(correctionFieldSchema).max(800),
});
export const kycReviewDetailSchema = kycReviewSummarySchema.extend({
  assistedByRef: z.uuid().optional(),
  captureContext: captureContextSchema.optional(),
  captured: recordSchema.shape.captured,
  addressEntryMode: z.enum(["lookup", "manual"]).optional(),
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
export const adminCreateKycReviewReasonSchema = z.strictObject({
  clientRef: z.uuid(),
  code: kycReviewReasonCodeSchema,
  labelEn: z.string().trim().min(1).max(200),
  labelHi: z.string().trim().min(1).max(200),
  scope: kycReviewReasonScopeSchema.default("both"),
  reason: z.string().trim().min(1).max(500),
});
export const adminUpdateKycReviewReasonSchema = z.strictObject({
  clientRef: z.uuid(),
  expectedVersion: versionSchema,
  labelEn: z.string().trim().min(1).max(200),
  labelHi: z.string().trim().min(1).max(200),
  scope: kycReviewReasonScopeSchema.optional(),
  reason: z.string().trim().min(1).max(500),
});
export const adminKycReviewReasonStateSchema = z.strictObject({
  clientRef: z.uuid(),
  expectedVersion: versionSchema,
  reason: z.string().trim().min(1).max(500),
});

export type CreateKycReasonInput = z.input<typeof adminCreateKycReviewReasonSchema>;
export type UpdateKycReasonInput = z.input<typeof adminUpdateKycReviewReasonSchema>;
export type KycReasonStateInput = z.infer<typeof adminKycReviewReasonStateSchema>;
export type ReviewSummary = z.infer<typeof kycReviewSummarySchema>;
export type ReviewDetail = z.infer<typeof kycReviewDetailSchema>;
export type Decision = z.infer<typeof decideKycReviewSchema>;
export type Classification = z.infer<typeof classifyKycReviewDocumentSchema>;

export const profileSubject = z
  .strictObject({
    agentMobile: mobileOrPanSchema.optional(),
    agentPan: normalizedPanSchema.optional(),
    agentCode: agentCodeSchema.optional(),
  })
  .refine(
    ({ agentMobile, agentPan, agentCode }) =>
      [agentMobile, agentPan, agentCode].filter(Boolean).length === 1,
    "Supply exactly one of agentMobile, agentPan, or agentCode",
  );
export const profileCorrection = z
  .strictObject({
    agentMobile: mobileSchema,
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

const quickUploadImageTypes = ["employee_photo_with_owner", "bank_proof", "pan_card"] as const;
const maxQuickUploadBytes = 3 * 1024 * 1024;
const quickUploadFileSchema = z.strictObject({
  filename: z.string().min(1).max(100),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  sizeBytes: z.number().int().min(1).max(maxQuickUploadBytes),
  contentBase64: z
    .string()
    .min(1)
    .max(Math.ceil((maxQuickUploadBytes * 4) / 3) + 4),
});
export const quickUploadInputSchema = z.strictObject({
  agentMobile: mobileSchema,
  imageType: z.enum(quickUploadImageTypes),
  remarks: z.string().trim().min(1).max(500),
  clientRef: z.uuid(),
  file: quickUploadFileSchema,
});
export const quickUploadResultSchema = profileCorrectionResult.extend({
  replacedDocumentId: documentId,
  imageType: z.enum(quickUploadImageTypes),
});

export type ProfileCorrection = z.infer<typeof profileCorrection>;
