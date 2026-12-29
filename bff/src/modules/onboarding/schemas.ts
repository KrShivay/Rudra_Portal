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

import { APPLICATION_STEP_IDS, onboardingConfigSchema } from "./config-schema.js";
import { mockLocationBlocked, onboardingContextSchema } from "./device-context.js";

const bodyContext = { context: onboardingContextSchema.optional() };
const policy = z.object({ blockMockLocation: z.boolean() });
export const onboardingForbidden = problemSchema.extend({
  code: z.union([z.literal(mockLocationBlocked), z.string()]),
});

export const errors = {
  400: problemSchema,
  401: problemSchema,
  403: onboardingForbidden,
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
export const entryIdentitySchema = onboardingCreateSchema.pick({
  mobile: true,
  pan: true,
  locale: true,
});
export const startSchema = entryIdentitySchema.extend({
  agentType: z.unknown().optional(),
  assistTicket: z.string().min(1).max(128).optional(),
  ...bodyContext,
});
export const createApplicationBody = onboardingCreateSchema
  .pick({ agentType: true })
  .extend(bodyContext);
export const rekycSchema = z.strictObject({
  sourceReviewId: onboardingCreateRekycSchema.shape.sourceReviewId.optional(),
  mobile: startSchema.shape.mobile,
  ...bodyContext,
});
const resumeIdentifierSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (value) => /^[6-9][0-9]{9}$/.test(value) || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value),
    "Enter a 10-digit mobile number or a PAN",
  );
export const resumeSchema = z.strictObject({
  identifier: resumeIdentifierSchema,
  assistTicket: z.string().min(1).max(128).optional(),
  ...bodyContext,
});
export const sessionParams = z.object({ id: z.uuid() });
export const attemptParams = z.object({ attemptId: z.uuid() });
export const documentParams = z.object({ documentId: kycDocumentIdSchema });
export const contextOnlyBody = z.strictObject(bodyContext).optional();
export const otpBody = z.strictObject({ otp: z.string().regex(/^\d{6}$/), ...bodyContext });
export const emailBody = z.strictObject({
  email: onboardingPersonalSchema.shape.email,
  ...bodyContext,
});
export const emailVerify = otpBody.extend({ challengeId: z.uuid() });
export const challengeSchema = z.object({
  challengeId: z.uuid(),
  expiresIn: z.number().int(),
  resendIn: z.number().int().nullable(),
  sendsLeft: z.number().int(),
});
export const mobileChallenge = challengeSchema.extend({
  sessionId: z.uuid(),
  message: z.string().optional(),
});
export const startChallenge = mobileChallenge.extend({ policy });
export const resumeChallenge = challengeSchema.extend({
  sessionId: z.uuid(),
  policy,
  message: z.string(),
});
export const writeHeaders = z.object({ "idempotency-key": z.uuid() }).passthrough();
export const versionBody = onboardingWriteSchema.omit({ clientRef: true }).extend(bodyContext);
export const submitBody = versionBody.extend({ consentTimestamp: z.iso.datetime() });
export const uploadType = onboardingDocumentTypeSchema.exclude(["signed_agreement"]);
export const correctionSchema = onboardingCreateRekycSchema.shape.corrections.element;

const MINIMUM_ONBOARDING_AGE_YEARS = 18;

const istDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function maxDobIsoKolkata(
  now: Date = new Date(),
  minAgeYears: number = MINIMUM_ONBOARDING_AGE_YEARS,
): string {
  const [year, month, day] = istDateFormatter.format(now).split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const targetYear = year - minAgeYears;
  const maxDayInMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInMonth);
  return `${String(targetYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export const sectionParams = z.object({
  section: z.enum(["personal", "address", "declarations", "business"]),
});
export const sectionBody = z.union([
  ...onboardingUpdateSectionSchema.options.map((item) =>
    item.omit({ clientRef: true, section: true }).extend(bodyContext),
  ),
]);
const rejectionReasonSchema = z.object({
  code: z.string(),
  reasonLabel: z.string().min(1).max(200).optional(),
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
export const stepSchema = z.enum(APPLICATION_STEP_IDS);
const bffHostedFields = {
  openInBrowser: z.boolean(),
  allowedOrigins: z.array(z.string()),
  returnUrl: z.string(),
};
export const walletStatusSchema = z.discriminatedUnion("status", [
  onboardingWalletSchema.options[0].extend(bffHostedFields),
  onboardingWalletSchema.options[1].extend(bffHostedFields),
  onboardingWalletSchema.options[2].extend(bffHostedFields),
  onboardingWalletSchema.options[3].extend(bffHostedFields),
]);
export const esignStatusSchema = z.discriminatedUnion("status", [
  onboardingEsignSchema.options[0].extend(bffHostedFields),
  onboardingEsignSchema.options[1].extend(bffHostedFields),
  onboardingEsignSchema.options[2].extend(bffHostedFields),
  onboardingEsignSchema.options[3].extend(bffHostedFields),
]);

export const applicationSchema = onboardingApplicationSchema
  .omit({ agentId: true, assistedByRef: true, mobile: true, wallet: true, esign: true })
  .extend({
    wallet: walletStatusSchema.nullable(),
    esign: esignStatusSchema.nullable(),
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
const bearer = z.object({
  accessToken: z.string(),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().int(),
});
export const createdApplicationSchema = bearer.extend({ application: applicationSchema, policy });
export const verifyResponseSchema = z.discriminatedUnion("state", [
  bearer.extend({ state: z.literal("new"), policy }),
  createdApplicationSchema.extend({ state: z.literal("draft") }),
  createdApplicationSchema.extend({ state: z.literal("rejected") }),
  z.object({
    ...bearer.partial().shape,
    state: z.literal("submitted"),
    policy,
    reference: z.string(),
    submittedAt: z.iso.datetime().optional(),
  }),
  z.object({ state: z.literal("registered"), policy }),
]);

export const panCheckBody = onboardingPanCheckSchema
  .omit({ clientRef: true, pan: true })
  .extend(bodyContext);
export const panDeclarationBody = onboardingPanDeclarationSchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const aadhaarStartBody = onboardingAadhaarOtpStartSchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const aadhaarResendBody = onboardingAadhaarOtpResendSchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const aadhaarVerifyBody = onboardingAadhaarOtpVerifySchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const walletBody = onboardingWalletStartSchema
  .omit({ clientRef: true, returnUrl: true })
  .extend(bodyContext);
export const bankStartBody = onboardingBankStartSchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const bankConsentBody = onboardingBankConsentSchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const ocrBody = onboardingOcrSchema.omit({ clientRef: true }).extend(bodyContext);
export const agreementConsentBody = onboardingAgreementConsentSchema
  .omit({ clientRef: true })
  .extend(bodyContext);
export const bankStatusSchema = onboardingBankSchema;
export const pincodeResultSchema = onboardingPincodeSchema;
export const pincodeParams = z.object({ pincode: onboardingPincodeSchema.shape.pincode });
export const documentUploadQuery = z.strictObject({
  type: uploadType,
  expectedVersion: z.coerce.number().int().positive(),
  subtype: z.string().trim().min(1).max(80).optional(),
});

export const onboardingConfigResponseSchema = z.object({
  version: z.number().int().positive(),
  config: onboardingConfigSchema,
});
