import { z } from "zod";
import { captureContextSchema } from "./capture-context.js";
import {
  correctionFieldSchema,
  kycDocumentFileSchema,
  kycDocumentIdSchema,
  kycDocumentSchema,
  kycOtpResendSchema,
  kycOtpStartSchema,
  kycOtpVerifySchema,
  kycReviewParamsSchema,
  kycReviewReasonCodeSchema,
  kycSessionSchema,
} from "./kyc.js";
import { dmtIfscParamsSchema } from "./schemas.js";

const version = z.number().int().positive();
const date = z.iso.datetime();
const text = (max: number) => z.string().trim().min(1).max(max);
const name = text(100);
const consent = z.literal(true);
const agentType = z.enum(["agent", "distributor"]);
const pincode = z.string().regex(/^[1-9][0-9]{5}$/);
const gstin = z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9]Z[A-Z0-9]$/);
const gstinMasked = z
  .string()
  .regex(/^[0-9]{2}X{6}[0-9]{3}[A-Z][0-9]Z[A-Z0-9]$/)
  .describe("GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0.");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const pan = z.string().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/);
const panMasked = z.string().regex(/^X{6}[0-9]{3}[A-Z]$/);
const termsVersion = z.string().regex(/^[a-zA-Z0-9._-]{1,64}$/);
export const onboardingHostedOrigin = "https://onboarding.example";

export const onboardingCreateSchema = z.strictObject({
  clientRef: z.uuid(),
  mobile: z.string().regex(/^[6-9][0-9]{9}$/),
  pan,
  agentType,
  locale: z.enum(["en", "hi"]),
  assistedByRef: z.uuid().optional(),
});

export const onboardingWriteSchema = z.strictObject({
  clientRef: z.uuid(),
  expectedVersion: version,
});

export const onboardingSubmitSchema = onboardingWriteSchema.extend({
  captureContext: captureContextSchema.optional(),
});

export const onboardingPersonalSchema = z.strictObject({
  name,
  dob: z.iso.date(),
  email: z.email().max(50),
  gender: z.enum(["male", "female", "other"]).optional(),
  education: text(80).optional(),
  maritalStatus: text(80).optional(),
  religion: text(80).optional(),
  referralCode: z
    .string()
    .regex(/^[A-Za-z0-9]{5,6}$/)
    .optional(),
  employeeCode: z
    .string()
    .regex(/^[A-Za-z0-9]{3,100}$/)
    .optional(),
});

const onboardingAddressEntryModeSchema = z.enum(["lookup", "manual"]);

const onboardingAddressSchema = z.strictObject({
  line1: text(160),
  line2: text(160).optional(),
  pincode,
  state: text(80),
  district: text(80),
  tehsil: text(80),
  city: text(80).optional(),
  entryMode: onboardingAddressEntryModeSchema.optional(),
});

const declarations = z.strictObject({ politicallyExposed: z.boolean(), selfDeclared: consent });
const businessAreaTypeSchema = z.enum(["urban", "rural"]);
const business = z.strictObject({
  name,
  category: text(80),
  areaType: businessAreaTypeSchema.optional(),
  gstin: gstin.optional(),
});

const sections = z.strictObject({
  personal: onboardingPersonalSchema,
  address: onboardingAddressSchema,
  declarations,
  business,
});

export const onboardingUpdateSectionSchema = z.discriminatedUnion("section", [
  onboardingWriteSchema.extend({ section: z.literal("personal"), data: sections.shape.personal }),
  onboardingWriteSchema.extend({ section: z.literal("address"), data: sections.shape.address }),
  onboardingWriteSchema.extend({
    section: z.literal("declarations"),
    data: sections.shape.declarations,
  }),
  onboardingWriteSchema.extend({ section: z.literal("business"), data: sections.shape.business }),
]);

export const onboardingDocumentTypeSchema = z.enum([
  "pan_card",
  "aadhaar_front",
  "aadhaar_back",
  "aadhaar_photo",
  "business_proof",
  "business_goods_photo",
  "shop_photo",
  "selfie_with_store",
  "employee_photo_with_owner",
  "bank_proof",
  "signed_agreement",
]);
const uploadType = onboardingDocumentTypeSchema.exclude(["signed_agreement"]);
const onboardingDocumentReviewStatusSchema = z.enum(["uploaded", "accepted", "rejected"]);
const documentSubtypeSchema = z.string().trim().min(1).max(80);
const onboardingDocumentSchema = kycDocumentSchema
  .pick({
    documentId: true,
    label: true,
    contentType: true,
    sizeBytes: true,
    uploadedAt: true,
  })
  .extend({
    type: onboardingDocumentTypeSchema,
    subtype: documentSubtypeSchema.optional(),
    sha256,
    reviewStatus: onboardingDocumentReviewStatusSchema.default("uploaded"),
    reasonCode: kycReviewReasonCodeSchema.nullable().optional(),
  });

export const onboardingRegisterDocumentSchema = onboardingWriteSchema.extend({
  ...kycDocumentFileSchema.pick({ contentType: true, sizeBytes: true, contentBase64: true }).shape,
  type: uploadType,
  subtype: documentSubtypeSchema.optional(),
  sha256,
});

const reasonCode = kycReviewReasonCodeSchema;
const correctionSection = z.enum([
  "personal",
  "address",
  "declarations",
  "business",
  "pan",
  "aadhaar",
  "bank",
]);
const correction = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("section"),
    key: correctionSection,
    field: correctionFieldSchema.optional(),
    reasonCode,
    reasonLabel: z.string().min(1).max(200).optional(),
    remark: z.string().trim().min(1).max(500).optional(),
  }),
  z.strictObject({
    kind: z.literal("document"),
    key: onboardingDocumentTypeSchema,
    field: correctionFieldSchema.optional(),
    reasonCode,
    reasonLabel: z.string().min(1).max(200).optional(),
    remark: z.string().trim().min(1).max(500).optional(),
  }),
]);

export const onboardingCreateRekycSchema = z.strictObject({
  clientRef: z.uuid(),
  sourceReviewId: kycReviewParamsSchema.shape.reviewId,
  corrections: z
    .array(correction)
    .min(1)
    .max(15)
    .refine(
      (items) => new Set(items.map(({ kind, key }) => `${kind}:${key}`)).size === items.length,
      "Correction targets must be unique",
    ),
  assistedByRef: z.uuid().optional(),
});

export const onboardingPanCheckSchema = onboardingWriteSchema.extend({ name, pan: pan.optional() });
export const onboardingPanDeclarationSchema = onboardingWriteSchema.extend({ name, consent });
const panResult = z.object({
  status: z.enum(["active", "inactive"]),
  name,
  submittedName: name,
  nameMatch: z.enum(["match", "mismatch", "unavailable"]),
  declaration: z.object({ name, acceptedAt: date }).nullable(),
});

export const onboardingAadhaarOtpStartSchema = onboardingWriteSchema.extend(
  kycOtpStartSchema.shape,
);
export const onboardingAadhaarOtpResendSchema = onboardingWriteSchema.extend(
  kycOtpResendSchema.shape,
);
export const onboardingAadhaarOtpVerifySchema = onboardingWriteSchema.extend(
  kycOtpVerifySchema.shape,
);
const otpSession = kycSessionSchema.pick({
  sessionRef: true,
  aadhaarMasked: true,
  expiresAt: true,
  resendAvailableAt: true,
  sendsLeft: true,
});

const onboardingAadhaarResultSchema = z.object({
  aadhaarMasked: otpSession.shape.aadhaarMasked,
  name,
  dob: z.iso.date(),
  address: onboardingAddressSchema,
  photoPresent: z.boolean(),
});

const onboardingReturnUrlSchema = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && !url.hash;
  }, "Return URL must use HTTPS without credentials or fragment");

export const onboardingWalletStartSchema = onboardingWriteSchema.extend({
  consent,
  returnUrl: onboardingReturnUrlSchema.optional(),
});
export const onboardingEsignStartSchema = onboardingWriteSchema.extend({
  returnUrl: onboardingReturnUrlSchema.optional(),
});
const attempt = { attemptId: z.uuid() };
const redirectUrl = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
}, "Hosted URL must use HTTPS without credentials");
const hosted = { ...attempt, redirectUrl, openInBrowser: z.boolean().optional() };
export const onboardingWalletSchema = z.discriminatedUnion("status", [
  z.object({ ...hosted, status: z.literal("pending"), failureCode: z.null(), identity: z.null() }),
  z.object({
    ...hosted,
    status: z.literal("success"),
    failureCode: z.null(),
    identity: onboardingAadhaarResultSchema,
  }),
  z.object({
    ...hosted,
    status: z.literal("failed"),
    failureCode: z.literal("WALLET_DECLINED"),
    identity: z.null(),
  }),
  z.object({
    ...hosted,
    status: z.literal("cancelled"),
    failureCode: z.literal("CANCELLED"),
    identity: z.null(),
  }),
]);
export const onboardingEsignSchema = z.discriminatedUnion("status", [
  z.object({
    ...hosted,
    status: z.literal("pending"),
    failureCode: z.null(),
    signedDocument: z.null(),
  }),
  z.object({
    ...hosted,
    status: z.literal("success"),
    failureCode: z.null(),
    signedDocument: onboardingDocumentSchema.extend({
      type: z.literal("signed_agreement"),
    }),
  }),
  z.object({
    ...hosted,
    status: z.literal("failed"),
    failureCode: z.literal("ESIGN_FAILED"),
    signedDocument: z.null(),
  }),
  z.object({
    ...hosted,
    status: z.literal("cancelled"),
    failureCode: z.literal("CANCELLED"),
    signedDocument: z.null(),
  }),
]);

export const onboardingPincodeParamsSchema = z.object({ pincode });
export const onboardingPincodeSchema = z.object({
  pincode,
  state: text(80),
  district: text(80),
  tehsils: z.array(text(80)).min(1).max(100),
});

const bankAccountTypeSchema = z.enum(["savings", "current"]);
const account = {
  accountType: bankAccountTypeSchema.optional(),
  accountNumber: z.string().regex(/^[0-9]{5,18}$/),
  ifsc: dmtIfscParamsSchema.shape.ifsc,
  holderName: text(35),
};
export const onboardingBankStartSchema = onboardingWriteSchema.extend(account);
export const onboardingBankConsentSchema = onboardingWriteSchema.extend({ ...attempt, consent });
const bank = {
  ...attempt,
  accountType: bankAccountTypeSchema.optional(),
  accountMasked: z.string().regex(/^X{1,14}[0-9]{4}$/),
  ifsc: account.ifsc,
  holderName: account.holderName,
};
export const onboardingBankSchema = z.discriminatedUnion("status", [
  z.object({
    ...bank,
    status: z.literal("pending"),
    returnedName: z.null(),
    nameMatch: z.null(),
    score: z.null(),
    mismatchAcceptedAt: z.null(),
    failureCode: z.null(),
  }),
  z.object({
    ...bank,
    status: z.literal("failed"),
    returnedName: z.null(),
    nameMatch: z.null(),
    score: z.null(),
    mismatchAcceptedAt: z.null(),
    failureCode: z.string(),
  }),
  z.object({
    ...bank,
    status: z.literal("success"),
    returnedName: name,
    nameMatch: z.enum(["match", "mismatch"]),
    score: z.number().int().min(0).max(100),
    mismatchAcceptedAt: date.nullable(),
    failureCode: z.null(),
  }),
]);
export const onboardingOcrSchema = onboardingWriteSchema.extend({
  documentId: kycDocumentIdSchema,
});
const ocrBase = { documentId: kycDocumentIdSchema };
const ocr = z.discriminatedUnion("status", [
  z.object({ ...ocrBase, status: z.literal("success"), fields: z.object(account) }),
  z.object({ ...ocrBase, status: z.literal("failed"), fields: z.null() }),
]);
const agreementConsent = z.object({ termsVersion, acceptedAt: date });
export const onboardingAgreementConsentSchema = onboardingWriteSchema.extend({
  termsVersion,
  consent,
});
export const onboardingAgreementFileSchema = kycDocumentFileSchema.extend({
  contentType: z.literal("application/pdf"),
  sha256,
});

export const onboardingApplicationParamsSchema = z.object({ applicationId: z.uuid() });
export const onboardingAttemptParamsSchema = onboardingApplicationParamsSchema.extend(attempt);
export const onboardingApplicationSchema = z.object({
  applicationId: z.uuid(),
  agentId: z.uuid(),
  mobile: onboardingCreateSchema.shape.mobile,
  panMasked: panMasked.nullable(),
  agentType,
  locale: onboardingCreateSchema.shape.locale,
  assistedByRef: z.uuid().nullable().optional(),
  version,
  status: z.enum(["draft", "submitted"]),
  sourceReviewId: kycReviewParamsSchema.shape.reviewId.nullable(),
  reviewId: kycReviewParamsSchema.shape.reviewId.nullable(),
  reviewStatus: z.enum(["pending", "approved", "rejected"]).nullable(),
  corrections: z.array(correction).max(15),
  correctedSections: z.array(correctionSection).max(7),
  sections: sections
    .extend({ business: business.extend({ gstin: gstinMasked.optional() }) })
    .partial(),
  documents: z.array(onboardingDocumentSchema).max(12),
  panCheck: panResult.nullable(),
  aadhaarOtp: otpSession.nullable(),
  aadhaar: onboardingAadhaarResultSchema.nullable(),
  wallet: onboardingWalletSchema.nullable(),
  gstinCheck: z
    .object({
      gstin: gstinMasked,
      status: z.enum(["active", "inactive"]),
      legalName: name,
    })
    .nullable(),
  bankCheck: onboardingBankSchema.nullable(),
  bankOcr: ocr.nullable(),
  agreementConsent: agreementConsent.nullable(),
  agreement: kycDocumentFileSchema
    .pick({ documentId: true, sizeBytes: true })
    .extend({ sha256 })
    .nullable(),
  esign: onboardingEsignSchema.nullable(),
});

export type OnboardingApplication = z.infer<typeof onboardingApplicationSchema>;
export type OnboardingDocument = z.infer<typeof onboardingDocumentSchema>;
export type OnboardingDocumentType = z.infer<typeof onboardingDocumentTypeSchema>;

export const onboardingAgreementParamsSchema = onboardingApplicationParamsSchema.extend({
  documentId: kycDocumentIdSchema,
});
export const hasInheritedAgreement = (app: OnboardingApplication) =>
  !!app.sourceReviewId &&
  !app.esign &&
  app.documents.some(({ type }) => type === "signed_agreement");
