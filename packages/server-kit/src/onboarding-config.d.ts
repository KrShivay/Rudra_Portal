/**
 * Rejects nested or stacked quantifiers (e.g. `(a+)+`, `(a|b*)+`, `a**`) that can
 * cause catastrophic backtracking.
 */
/** @param {string} pattern */
export function hasNestedQuantifiers(pattern: string): boolean;
export const localizedTextSchema: z.ZodObject<
  {
    en: z.ZodString;
    hi: z.ZodString;
  },
  z.core.$strict
>;
export const ENTRY_STEP_IDS: readonly ["language", "mobile_pan", "mobile_otp", "agent_type"];
export const TAIL_STEP_IDS: readonly ["esign", "submit", "submitted"];
/**
 * Steps that can be disabled or conditioned via `when` in OnboardingConfig.
 * Only `email` is toggleable: email OTP verification is BFF-owned and not checked
 * by Core's readiness/consent/submit contract. All other application steps
 * (`pan`, `pan_declaration`, `personal`, `aadhaar`, `address`, `declarations`,
 * `business`, `documents`, `bank`, `bank_mismatch`, `corrections`, `review`) are
 * required by Core (see `flow.ts` and `core/simulator/onboarding.ts`), and the
 * entry (`language`, `mobile_pan`, `mobile_otp`, `agent_type`) and tail
 * (`esign`, `submit`, `submitted`) steps are fixed.
 */
export const TOGGLEABLE_STEP_IDS: readonly ["email"];
export const APPLICATION_STEP_IDS: readonly [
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
];
export const CONFIG_STEP_IDS: readonly [
  "language",
  "mobile_pan",
  "mobile_otp",
  "agent_type",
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
];
export const configStepIdSchema: z.ZodEnum<{
  language: "language";
  mobile_pan: "mobile_pan";
  mobile_otp: "mobile_otp";
  agent_type: "agent_type";
  esign: "esign";
  submit: "submit";
  submitted: "submitted";
  email: "email";
  pan: "pan";
  pan_declaration: "pan_declaration";
  personal: "personal";
  aadhaar: "aadhaar";
  address: "address";
  declarations: "declarations";
  business: "business";
  documents: "documents";
  bank: "bank";
  bank_mismatch: "bank_mismatch";
  corrections: "corrections";
  review: "review";
}>;
export const stepWhenSchema: z.ZodObject<
  {
    agentType: z.ZodArray<
      z.ZodEnum<{
        agent: "agent";
        distributor: "distributor";
      }>
    >;
  },
  z.core.$strict
>;
export const onboardingStepConfigSchema: z.ZodObject<
  {
    id: z.ZodEnum<{
      language: "language";
      mobile_pan: "mobile_pan";
      mobile_otp: "mobile_otp";
      agent_type: "agent_type";
      esign: "esign";
      submit: "submit";
      submitted: "submitted";
      email: "email";
      pan: "pan";
      pan_declaration: "pan_declaration";
      personal: "personal";
      aadhaar: "aadhaar";
      address: "address";
      declarations: "declarations";
      business: "business";
      documents: "documents";
      bank: "bank";
      bank_mismatch: "bank_mismatch";
      corrections: "corrections";
      review: "review";
    }>;
    enabled: z.ZodBoolean;
    when: z.ZodOptional<
      z.ZodObject<
        {
          agentType: z.ZodArray<
            z.ZodEnum<{
              agent: "agent";
              distributor: "distributor";
            }>
          >;
        },
        z.core.$strict
      >
    >;
  },
  z.core.$strict
>;
export const ONBOARDING_FIELD_KEYS: readonly [
  "personal.name",
  "personal.dob",
  "personal.email",
  "personal.gender",
  "personal.education",
  "personal.maritalStatus",
  "personal.religion",
  "personal.referralCode",
  "personal.employeeCode",
  "address.line1",
  "address.line2",
  "address.pincode",
  "address.state",
  "address.district",
  "address.tehsil",
  "address.city",
  "address.entryMode",
  "declarations.politicallyExposed",
  "declarations.selfDeclared",
  "business.name",
  "business.category",
  "business.areaType",
  "business.gstin",
  "bank.accountType",
  "bank.accountNumber",
  "bank.ifsc",
  "bank.holderName",
];
/** @typedef {(typeof ONBOARDING_FIELD_KEYS)[number]} OnboardingFieldKey */
/**
 * Fields required by Core's section/bank schemas (`core/contract/onboarding.ts`)
 * that cannot be made optional or hidden.
 */
export const CORE_REQUIRED_FIELD_KEYS: Set<OnboardingFieldKey>;
export const DATE_FIELD_KEYS: Set<OnboardingFieldKey>;
export const SELECT_FIELD_KEYS: Set<OnboardingFieldKey>;
export const MASKED_FIELD_KEYS: Set<OnboardingFieldKey>;
export const ONBOARDING_UPLOAD_DOCUMENT_TYPES: readonly [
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
];
export type OnboardingUploadDocumentType = (typeof ONBOARDING_UPLOAD_DOCUMENT_TYPES)[number];
export const onboardingUploadDocumentTypeSchema: z.ZodEnum<{
  pan_card: "pan_card";
  aadhaar_front: "aadhaar_front";
  aadhaar_back: "aadhaar_back";
  aadhaar_photo: "aadhaar_photo";
  business_proof: "business_proof";
  business_goods_photo: "business_goods_photo";
  shop_photo: "shop_photo";
  selfie_with_store: "selfie_with_store";
  employee_photo_with_owner: "employee_photo_with_owner";
  bank_proof: "bank_proof";
}>;
export const documentSubtypeSchema: z.ZodObject<
  {
    code: z.ZodString;
    label: z.ZodObject<
      {
        en: z.ZodString;
        hi: z.ZodString;
      },
      z.core.$strict
    >;
    exampleImage: z.ZodOptional<z.ZodString>;
  },
  z.core.$strict
>;
export type DocumentSubtypeConfig = z.infer<typeof documentSubtypeSchema>;
export const onboardingDocumentsConfigSchema: z.ZodObject<
  {
    requiredByAgentType: z.ZodObject<
      {
        agent: z.ZodArray<typeof onboardingUploadDocumentTypeSchema>;
        distributor: z.ZodArray<typeof onboardingUploadDocumentTypeSchema>;
      },
      z.core.$strict
    >;
    businessProofSubtypes: z.ZodArray<typeof documentSubtypeSchema>;
  },
  z.core.$strict
>;
export type OnboardingDocumentsConfig = z.infer<typeof onboardingDocumentsConfigSchema>;
export const fieldOptionSchema: z.ZodObject<
  {
    code: z.ZodString;
    label: z.ZodObject<
      {
        en: z.ZodString;
        hi: z.ZodString;
      },
      z.core.$strict
    >;
  },
  z.core.$strict
>;
export const onboardingFieldConfigSchema: z.ZodObject<
  {
    visible: z.ZodBoolean;
    required: z.ZodBoolean;
    label: z.ZodObject<
      {
        en: z.ZodString;
        hi: z.ZodString;
      },
      z.core.$strict
    >;
    placeholder: z.ZodOptional<
      z.ZodObject<
        {
          en: z.ZodString;
          hi: z.ZodString;
        },
        z.core.$strict
      >
    >;
    minLength: z.ZodOptional<z.ZodNumber>;
    maxLength: z.ZodOptional<z.ZodNumber>;
    pattern: z.ZodOptional<z.ZodString>;
    minAgeYears: z.ZodOptional<z.ZodNumber>;
    maxAgeYears: z.ZodOptional<z.ZodNumber>;
    options: z.ZodOptional<
      z.ZodArray<
        z.ZodObject<
          {
            code: z.ZodString;
            label: z.ZodObject<
              {
                en: z.ZodString;
                hi: z.ZodString;
              },
              z.core.$strict
            >;
          },
          z.core.$strict
        >
      >
    >;
    allowOther: z.ZodOptional<z.ZodBoolean>;
    otherMaxLength: z.ZodOptional<z.ZodNumber>;
    masked: z.ZodOptional<z.ZodBoolean>;
    revealSeconds: z.ZodOptional<z.ZodNumber>;
  },
  z.core.$strict
>;
/**
 * @typedef {{
 *   steps: z.infer<typeof onboardingStepConfigSchema>[],
 *   fields: Record<OnboardingFieldKey, OnboardingFieldConfig>,
 *   deepLinks: Record<string, ConfigStepId>,
 *   meta: { minSdkVersion?: string },
 * }} OnboardingConfig
 */
/** @type {z.ZodType<OnboardingConfig>} */
export const onboardingConfigSchema: z.ZodType<OnboardingConfig>;
export type ConfigStepId = z.infer<typeof configStepIdSchema>;
export type OnboardingFieldKey = (typeof ONBOARDING_FIELD_KEYS)[number];
export type OnboardingFieldConfig = z.infer<typeof onboardingFieldConfigSchema>;
export const ONBOARDING_FORM_STEP_IDS: readonly ["personal", "address", "business", "bank"];
export type OnboardingFormStepId = (typeof ONBOARDING_FORM_STEP_IDS)[number];
export type OnboardingFormStep = Extract<import("./sdk-config.js").JourneyStep, { kind: "form" }>;
export type OnboardingFormSteps = {
  personal?: OnboardingFormStep;
  address?: OnboardingFormStep;
  business?: OnboardingFormStep;
  bank?: OnboardingFormStep;
};
export const onboardingFormStepsSchema: z.ZodType<OnboardingFormSteps>;
export function convertOnboardingConfigToFormSteps(config: OnboardingConfig): OnboardingFormSteps;
export function migrateOnboardingConfigToV2(config: OnboardingConfig): OnboardingConfig;

export type OnboardingConfig = {
  schemaVersion?: 1 | 2;
  steps: z.infer<typeof onboardingStepConfigSchema>[];
  fields: Record<OnboardingFieldKey, OnboardingFieldConfig>;
  formSteps?: OnboardingFormSteps;
  documents: OnboardingDocumentsConfig;
  deepLinks: Record<string, ConfigStepId>;
  meta: {
    minSdkVersion?: string;
  };
};
import { z } from "zod";
