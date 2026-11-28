import { z } from "zod";
import {
  onboardingAadhaarOtpResendSchema,
  onboardingAadhaarOtpStartSchema,
  onboardingAadhaarOtpVerifySchema,
  onboardingAgreementConsentSchema,
  onboardingApplicationSchema,
  onboardingBankConsentSchema,
  onboardingBankSchema,
  onboardingBankStartSchema,
  onboardingCreateRekycSchema,
  onboardingCreateSchema,
  onboardingDocumentTypeSchema,
  onboardingEsignSchema,
  onboardingOcrSchema,
  onboardingPanCheckSchema,
  onboardingPanDeclarationSchema,
  onboardingPersonalSchema,
  onboardingPincodeSchema,
  onboardingUpdateSectionSchema,
  onboardingWalletSchema,
  onboardingWalletStartSchema,
  onboardingWriteSchema,
} from "../../core/contract/onboarding.js";
import { correctionFieldSchema, kycDocumentIdSchema } from "../../core/contract/kyc.js";
import { problemSchema } from "../../platform/errors.js";

export const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  413: problemSchema,
  415: problemSchema,
  422: problemSchema,
  429: problemSchema,
  502: problemSchema,
  503: problemSchema,
};
export const applicantSecurity = [{ applicantBearer: [] }];
export const startSchema = onboardingCreateSchema.omit({ clientRef: true });
export const rekycSchema = onboardingCreateRekycSchema
  .pick({ sourceReviewId: true })
  .extend({ mobile: startSchema.shape.mobile });
export const sessionParams = z.object({ id: z.uuid() });
export const attemptParams = z.object({ attemptId: z.uuid() });
export const documentParams = z.object({ documentId: kycDocumentIdSchema });
export const otpBody = z.strictObject({ otp: z.string().regex(/^\d{6}$/) });
export const emailBody = z.strictObject({ email: onboardingPersonalSchema.shape.email });
export const emailVerify = otpBody.extend({ challengeId: z.uuid() });
export const challengeSchema = z.object({
  challengeId: z.uuid(),
  expiresIn: z.number().int(),
  resendIn: z.number().int().nullable(),
  sendsLeft: z.number().int(),
});
export const mobileChallenge = challengeSchema.extend({ sessionId: z.uuid() });
export const writeHeaders = z.object({ "idempotency-key": z.uuid() }).passthrough();
export const versionBody = onboardingWriteSchema.omit({ clientRef: true });
export const submitBody = versionBody.extend({ consentTimestamp: z.iso.datetime() });
export const uploadType = onboardingDocumentTypeSchema.exclude(["signed_agreement"]);
export const correctionSchema = onboardingCreateRekycSchema.shape.corrections.element;

export const sectionParams = z.object({
  section: z.enum(["personal", "address", "declarations", "business"]),
});
export const sectionBody = z.union([
  ...onboardingUpdateSectionSchema.options.map((item) =>
    item.omit({ clientRef: true, section: true }),
  ),
]);
const rejectionReasonSchema = z.object({
  code: z.string(),
  documentId: kycDocumentIdSchema.optional(),
  documentType: onboardingDocumentTypeSchema.optional(),
  field: correctionFieldSchema.optional(),
  remark: z.string().optional(),
});
export const supportSchema = z.object({
  phone: z.string().optional(),
  email: z.string().optional(),
});
export const statusSchema = z.object({
  applicationId: z.uuid(),
  reviewId: onboardingApplicationSchema.shape.reviewId,
  status: z.enum(["draft", "submitted", "approved", "rejected"]),
  signInReady: z.boolean().describe("Show the SMS sign-in instructions when true."),
  rejectionReasons: z.array(rejectionReasonSchema),
  support: supportSchema.optional(),
});
export const stepSchema = z.enum([
  "email",
  "pan",
  "pan_declaration",
  "personal",
  "aadhaar",
  "address",
  "declarations",
  "business",
  "documents",
  "bank",
  "bank_mismatch",
  "corrections",
  "review",
  "esign",
  "submit",
  "submitted",
]);
export const applicationSchema = onboardingApplicationSchema
  .omit({ agentId: true, mobile: true })
  .extend({
    mobileMasked: z.string(),
    emailVerified: z.boolean(),
    // The email is masked in responses, so it is no longer a valid address.
    sections: onboardingApplicationSchema.shape.sections.extend({
      personal: onboardingPersonalSchema.extend({ email: z.string().max(60) }).optional(),
    }),
    currentStep: stepSchema,
    completedSteps: z.array(stepSchema),
    allowedNextSteps: z.array(stepSchema),
    editableSections: z.array(sectionParams.shape.section),
    allowedDocumentTypes: z.array(uploadType),
    requiredDocumentTypes: z.array(uploadType),
    readyToSubmit: z.boolean(),
    support: supportSchema.optional(),
  });
export const tokenSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().int(),
  application: applicationSchema,
});

export const panCheckBody = onboardingPanCheckSchema.omit({ clientRef: true, pan: true });
export const panDeclarationBody = onboardingPanDeclarationSchema.omit({ clientRef: true });
export const aadhaarStartBody = onboardingAadhaarOtpStartSchema.omit({ clientRef: true });
export const aadhaarResendBody = onboardingAadhaarOtpResendSchema.omit({ clientRef: true });
export const aadhaarVerifyBody = onboardingAadhaarOtpVerifySchema.omit({ clientRef: true });
export const walletBody = onboardingWalletStartSchema.omit({ clientRef: true });
export const bankStartBody = onboardingBankStartSchema.omit({ clientRef: true });
export const bankConsentBody = onboardingBankConsentSchema.omit({ clientRef: true });
export const ocrBody = onboardingOcrSchema.omit({ clientRef: true });
export const agreementConsentBody = onboardingAgreementConsentSchema.omit({ clientRef: true });
export const walletStatusSchema = onboardingWalletSchema;
export const esignStatusSchema = onboardingEsignSchema;
export const bankStatusSchema = onboardingBankSchema;
export const pincodeResultSchema = onboardingPincodeSchema;
export const pincodeParams = z.object({ pincode: onboardingPincodeSchema.shape.pincode });
export const documentUploadQuery = z.strictObject({
  type: uploadType,
  expectedVersion: z.coerce.number().int().positive(),
});
