import { z } from "zod";
import { formStepSchema, portableRegexProblem } from "./sdk-config.js";

const latinScript = /^[\p{Script_Extensions=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;
const controlChars = /\p{Cc}/u;

const latinTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (value) => latinScript.test(value) && !controlChars.test(value),
    "English text must use Latin script",
  );

const localizedStringSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((value) => !controlChars.test(value), "Text must not contain control characters");

export const localizedTextSchema = z.strictObject({
  en: latinTextSchema,
  hi: localizedStringSchema,
});

export const ENTRY_STEP_IDS = /** @type {const} */ ([
  "language",
  "mobile_pan",
  "mobile_otp",
  "agent_type",
]);
export const TAIL_STEP_IDS = /** @type {const} */ (["esign", "submit", "submitted"]);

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
export const TOGGLEABLE_STEP_IDS = /** @type {const} */ (["email"]);

export const APPLICATION_STEP_IDS = /** @type {const} */ ([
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

export const CONFIG_STEP_IDS = /** @type {const} */ ([...ENTRY_STEP_IDS, ...APPLICATION_STEP_IDS]);
export const configStepIdSchema = z.enum(CONFIG_STEP_IDS);
/** @typedef {z.infer<typeof configStepIdSchema>} ConfigStepId */

const entryStepSet = new Set(/** @type {readonly string[]} */ (ENTRY_STEP_IDS));
const toggleableStepSet = new Set(/** @type {readonly string[]} */ (TOGGLEABLE_STEP_IDS));

export const stepWhenSchema = z.strictObject({
  agentType: z
    .array(z.enum(["agent", "distributor"]))
    .min(1)
    .refine((items) => new Set(items).size === items.length, "Duplicate agentType in when"),
});

export const onboardingStepConfigSchema = z.strictObject({
  id: configStepIdSchema,
  enabled: z.boolean(),
  when: stepWhenSchema.optional(),
});

export const ONBOARDING_FIELD_KEYS = /** @type {const} */ ([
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
]);

/** @typedef {(typeof ONBOARDING_FIELD_KEYS)[number]} OnboardingFieldKey */

/**
 * Fields required by Core's section/bank schemas (`core/contract/onboarding.ts`)
 * that cannot be made optional or hidden.
 */
export const CORE_REQUIRED_FIELD_KEYS = new Set(
  /** @type {OnboardingFieldKey[]} */ ([
    "personal.name",
    "personal.dob",
    "personal.email",
    "address.line1",
    "address.pincode",
    "address.state",
    "address.district",
    "address.tehsil",
    "declarations.politicallyExposed",
    "declarations.selfDeclared",
    "business.name",
    "business.category",
    "bank.accountNumber",
    "bank.ifsc",
    "bank.holderName",
  ]),
);

export const DATE_FIELD_KEYS = new Set(/** @type {OnboardingFieldKey[]} */ (["personal.dob"]));

export const SELECT_FIELD_KEYS = new Set(
  /** @type {OnboardingFieldKey[]} */ ([
    "personal.gender",
    "personal.education",
    "personal.maritalStatus",
    "address.entryMode",
    "business.category",
    "business.areaType",
    "bank.accountType",
  ]),
);

export const ONBOARDING_UPLOAD_DOCUMENT_TYPES = /** @type {const} */ ([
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
]);

/** @typedef {(typeof ONBOARDING_UPLOAD_DOCUMENT_TYPES)[number]} OnboardingUploadDocumentType */

export const onboardingUploadDocumentTypeSchema = z.enum(ONBOARDING_UPLOAD_DOCUMENT_TYPES);

export const MASKED_FIELD_KEYS = new Set(
  /** @type {OnboardingFieldKey[]} */ (["bank.accountNumber"]),
);

/** @param {string} pattern @param {number} index */
function readQuantifier(pattern, index) {
  const ch = pattern[index];
  if (ch === "*" || ch === "+") {
    const lazy = pattern[index + 1] === "?" ? 1 : 0;
    return { length: 1 + lazy, repeatsMoreThanOnce: true };
  }
  if (ch === "?") {
    const lazy = pattern[index + 1] === "?" ? 1 : 0;
    return { length: 1 + lazy, repeatsMoreThanOnce: false };
  }
  if (ch === "{") {
    const match = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(index));
    if (!match) return null;
    const min = Number(match[1]);
    const max = match[2] === undefined ? min : match[2] === "" ? Infinity : Number(match[2]);
    const lazy = pattern[index + match[0].length] === "?" ? 1 : 0;
    return { length: match[0].length + lazy, repeatsMoreThanOnce: max > 1 };
  }
  return null;
}

/**
 * Rejects nested or stacked quantifiers (e.g. `(a+)+`, `(a|b*)+`, `a**`) that can
 * cause catastrophic backtracking.
 */
/** @param {string} pattern */
export function hasNestedQuantifiers(pattern) {
  /** @type {Array<{ hasQuantifierInside: boolean }>} */
  const stack = [];
  let inCharClass = false;
  let lastWasQuantifier = false;

  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "\\") {
      i += 1;
      lastWasQuantifier = false;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      lastWasQuantifier = false;
      continue;
    }
    if (ch === "(") {
      stack.push({ hasQuantifierInside: false });
      lastWasQuantifier = false;
      continue;
    }
    if (ch === ")") {
      const frame = stack.pop();
      const q = readQuantifier(pattern, i + 1);
      if (q) {
        if (frame?.hasQuantifierInside && q.repeatsMoreThanOnce) return true;
        for (const parent of stack) parent.hasQuantifierInside = true;
        i += q.length;
        lastWasQuantifier = true;
      } else {
        if (frame?.hasQuantifierInside) {
          for (const parent of stack) parent.hasQuantifierInside = true;
        }
        lastWasQuantifier = false;
      }
      continue;
    }

    const q = readQuantifier(pattern, i);
    if (q) {
      if (lastWasQuantifier) return true;
      for (const parent of stack) parent.hasQuantifierInside = true;
      i += q.length - 1;
      lastWasQuantifier = true;
      continue;
    }

    lastWasQuantifier = false;
  }
  return false;
}

const regexPatternSchema = z
  .string()
  .min(1)
  .max(200)
  .superRefine((pattern, ctx) => {
    try {
      new RegExp(pattern);
    } catch {
      ctx.addIssue({ code: "custom", message: "Pattern must be a valid regular expression" });
      return;
    }
    if (hasNestedQuantifiers(pattern)) {
      ctx.addIssue({
        code: "custom",
        message: "Pattern must not contain nested or stacked quantifiers",
      });
    }
  });

const optionCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (value) => latinScript.test(value) && !controlChars.test(value),
    "Option code must be English/Latin script",
  );

export const fieldOptionSchema = z.strictObject({
  code: optionCodeSchema,
  label: localizedTextSchema,
});

export const onboardingFieldConfigSchema = z.strictObject({
  visible: z.boolean(),
  required: z.boolean(),
  label: localizedTextSchema,
  placeholder: localizedTextSchema.optional(),
  minLength: z.number().int().min(0).max(500).optional(),
  maxLength: z.number().int().min(1).max(500).optional(),
  pattern: regexPatternSchema.optional(),
  minAgeYears: z.number().int().min(0).max(120).optional(),
  maxAgeYears: z.number().int().min(0).max(150).optional(),
  options: z.array(fieldOptionSchema).min(1).max(100).optional(),
  allowOther: z.boolean().optional(),
  otherMaxLength: z.number().int().min(1).max(80).optional(),
  masked: z.boolean().optional(),
  revealSeconds: z.number().int().min(1).max(30).optional(),
});

/** @typedef {z.infer<typeof onboardingFieldConfigSchema>} OnboardingFieldConfig */

const fieldsShape = /** @type {Record<OnboardingFieldKey, typeof onboardingFieldConfigSchema>} */ (
  Object.fromEntries(ONBOARDING_FIELD_KEYS.map((key) => [key, onboardingFieldConfigSchema]))
);

const deepLinkSlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Deep link key must be a lowercase slug")
  .max(64);

const exampleImageSchema = z
  .string()
  .trim()
  .min(1)
  .max(16_384)
  .refine(
    (value) => value.startsWith("data:image/") || /^https:\/\/[^\s]+$/.test(value),
    "Example image must be an https URL or data:image URI",
  );

export const documentSubtypeSchema = z.strictObject({
  code: optionCodeSchema,
  label: localizedTextSchema,
  exampleImage: exampleImageSchema.optional(),
});

/** @typedef {z.infer<typeof documentSubtypeSchema>} DocumentSubtypeConfig */

const documentTypesListSchema = z
  .array(onboardingUploadDocumentTypeSchema)
  .min(1)
  .refine(
    (items) => new Set(items).size === items.length,
    "Duplicate document type in requiredByAgentType",
  );

export const onboardingDocumentsConfigSchema = z.strictObject({
  requiredByAgentType: z.strictObject({
    agent: documentTypesListSchema,
    distributor: documentTypesListSchema,
  }),
  businessProofSubtypes: z
    .array(documentSubtypeSchema)
    .min(1)
    .max(30)
    .refine(
      (items) => new Set(items.map((item) => item.code)).size === items.length,
      "Duplicate subtype code in businessProofSubtypes",
    ),
});

/** @typedef {z.infer<typeof onboardingDocumentsConfigSchema>} OnboardingDocumentsConfig */

export const ONBOARDING_FORM_STEP_IDS = /** @type {const} */ ([
  "personal",
  "address",
  "business",
  "bank",
]);

/** @typedef {(typeof ONBOARDING_FORM_STEP_IDS)[number]} OnboardingFormStepId */

const lazyFormStep = z.lazy(() => formStepSchema).optional();

export const onboardingFormStepsSchema = z.strictObject({
  personal: lazyFormStep,
  address: lazyFormStep,
  business: lazyFormStep,
  bank: lazyFormStep,
});

/** @typedef {z.infer<typeof onboardingFormStepsSchema>} OnboardingFormSteps */

// Wire shape for formSteps inside onboardingConfigSchema: each step is checked with
// formStepSchema but declared as a plain object, so OpenAPI does not inline the whole
// sdk-config form-step schema into every onboarding-config route.
const embeddedFormStep = z
  .record(z.string(), z.unknown())
  .superRefine((value, ctx) => {
    const result = formStepSchema.safeParse(value);
    if (result.success) return;
    for (const issue of result.error.issues) {
      ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    }
  })
  .optional();

const embeddedFormStepsSchema = z.strictObject({
  personal: embeddedFormStep,
  address: embeddedFormStep,
  business: embeddedFormStep,
  bank: embeddedFormStep,
});

/**
 * @typedef {{
 *   schemaVersion?: 1 | 2,
 *   steps: z.infer<typeof onboardingStepConfigSchema>[],
 *   fields: Record<OnboardingFieldKey, OnboardingFieldConfig>,
 *   formSteps?: OnboardingFormSteps,
 *   documents: OnboardingDocumentsConfig,
 *   deepLinks: Record<string, ConfigStepId>,
 *   meta: { minSdkVersion?: string },
 * }} OnboardingConfig
 */

/** @type {z.ZodType<OnboardingConfig>} */
export const onboardingConfigSchema = z
  .strictObject({
    schemaVersion: z.union([z.literal(1), z.literal(2)]).optional(),
    steps: z.array(onboardingStepConfigSchema).min(ENTRY_STEP_IDS.length + TAIL_STEP_IDS.length),
    fields: z.strictObject(fieldsShape),
    formSteps: embeddedFormStepsSchema.optional(),
    documents: onboardingDocumentsConfigSchema,
    deepLinks: z.record(deepLinkSlugSchema, configStepIdSchema),
    meta: z.strictObject({
      minSdkVersion: z
        .string()
        .regex(/^[0-9]+(?:\.[0-9]+){1,2}(?:-[A-Za-z0-9.-]+)?$/)
        .optional(),
    }),
  })
  .superRefine((config, ctx) => {
    // 1. Step uniqueness, fixed entry/tail ordering, and Core-required step enablement.
    const seenSteps = new Set();
    const enabledSteps = new Set();
    config.steps.forEach((step, idx) => {
      if (seenSteps.has(step.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", idx, "id"],
          message: `Duplicate step id: ${step.id}`,
        });
      }
      seenSteps.add(step.id);
      if (step.enabled) enabledSteps.add(step.id);

      if (!toggleableStepSet.has(step.id)) {
        if (!step.enabled) {
          ctx.addIssue({
            code: "custom",
            path: ["steps", idx, "enabled"],
            message: `Step ${step.id} is required and cannot be disabled`,
          });
        }
        if (step.when !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["steps", idx, "when"],
            message: `Step ${step.id} cannot be conditionally skipped via when`,
          });
        }
      }
    });

    for (const requiredId of CONFIG_STEP_IDS) {
      if (!seenSteps.has(requiredId)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps"],
          message: `Missing required step: ${requiredId}`,
        });
      }
    }

    ENTRY_STEP_IDS.forEach((expectedId, idx) => {
      const actual = config.steps[idx];
      if (!actual || actual.id !== expectedId) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", idx, "id"],
          message: `Entry step at index ${idx} must be ${expectedId}`,
        });
      }
    });

    const tailStart = config.steps.length - TAIL_STEP_IDS.length;
    TAIL_STEP_IDS.forEach((expectedId, offset) => {
      const idx = tailStart + offset;
      const actual = config.steps[idx];
      if (!actual || actual.id !== expectedId) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", idx, "id"],
          message: `Tail step at index ${idx} must be ${expectedId}`,
        });
      }
    });

    // 2. Field constraints.
    for (const key of ONBOARDING_FIELD_KEYS) {
      const field = config.fields[key];
      if (!field.visible && field.required) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key, "required"],
          message: `Hidden field ${key} cannot be required`,
        });
      }
      if (CORE_REQUIRED_FIELD_KEYS.has(key)) {
        if (!field.visible) {
          ctx.addIssue({
            code: "custom",
            path: ["fields", key, "visible"],
            message: `Core-required field ${key} cannot be hidden`,
          });
        }
        if (!field.required) {
          ctx.addIssue({
            code: "custom",
            path: ["fields", key, "required"],
            message: `Core-required field ${key} cannot be optional`,
          });
        }
      }
      if (
        field.minLength !== undefined &&
        field.maxLength !== undefined &&
        field.minLength > field.maxLength
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key, "minLength"],
          message: `minLength cannot exceed maxLength on ${key}`,
        });
      }
      if (
        (field.minAgeYears !== undefined || field.maxAgeYears !== undefined) &&
        !DATE_FIELD_KEYS.has(key)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key],
          message: `Age bounds are only allowed on date fields (${key})`,
        });
      }
      if (
        field.minAgeYears !== undefined &&
        field.maxAgeYears !== undefined &&
        field.minAgeYears > field.maxAgeYears
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key, "minAgeYears"],
          message: `minAgeYears cannot exceed maxAgeYears on ${key}`,
        });
      }
      if (
        (field.options !== undefined ||
          field.allowOther !== undefined ||
          field.otherMaxLength !== undefined) &&
        !SELECT_FIELD_KEYS.has(key)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key],
          message: `Select options are only allowed on select fields (${key})`,
        });
      }
      if (field.options) {
        const codes = new Set();
        field.options.forEach((opt, optIdx) => {
          if (codes.has(opt.code)) {
            ctx.addIssue({
              code: "custom",
              path: ["fields", key, "options", optIdx, "code"],
              message: `Duplicate option code ${opt.code} on ${key}`,
            });
          }
          codes.add(opt.code);
        });
      }
      if (field.otherMaxLength !== undefined && !field.allowOther) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key, "otherMaxLength"],
          message: `otherMaxLength requires allowOther: true on ${key}`,
        });
      }
      if (field.masked && !MASKED_FIELD_KEYS.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key, "masked"],
          message: `Masking is only supported on masked fields (${key})`,
        });
      }
      if (field.revealSeconds !== undefined && !field.masked) {
        ctx.addIssue({
          code: "custom",
          path: ["fields", key, "revealSeconds"],
          message: `revealSeconds requires masked: true on ${key}`,
        });
      }
    }

    // 3. Deep link targets must be enabled post-OTP, pre-submitted steps.
    for (const [slug, targetStep] of Object.entries(config.deepLinks)) {
      if (entryStepSet.has(targetStep) || targetStep === "submitted") {
        ctx.addIssue({
          code: "custom",
          path: ["deepLinks", slug],
          message: `Deep link ${slug} cannot target ${targetStep}`,
        });
      } else if (!enabledSteps.has(targetStep)) {
        ctx.addIssue({
          code: "custom",
          path: ["deepLinks", slug],
          message: `Deep link ${slug} targets disabled step ${targetStep}`,
        });
      }
    }

    // 4. Embedded sdk-config formSteps validation.
    if (config.formSteps) {
      for (const stepId of ONBOARDING_FORM_STEP_IDS) {
        const step = config.formSteps[stepId];
        if (step && step.id !== stepId) {
          ctx.addIssue({
            code: "custom",
            path: ["formSteps", stepId, "id"],
            message: `formSteps.${stepId}.id must be "${stepId}"`,
          });
        }
      }
    }
    if (config.schemaVersion === 2) {
      for (const stepId of ONBOARDING_FORM_STEP_IDS) {
        if (!config.formSteps?.[stepId]) {
          ctx.addIssue({
            code: "custom",
            path: ["formSteps", stepId],
            message: `schemaVersion 2 requires formSteps.${stepId}`,
          });
        }
      }
    }
  });

const FORM_STEP_META = /** @type {const} */ ({
  personal: {
    title: "Personal details",
    next: "aadhaar",
    keys: [
      "personal.name",
      "personal.dob",
      "personal.email",
      "personal.gender",
      "personal.education",
      "personal.maritalStatus",
      "personal.religion",
      "personal.referralCode",
      "personal.employeeCode",
    ],
  },
  address: {
    title: "Address",
    next: "declarations",
    keys: [
      "address.entryMode",
      "address.pincode",
      "address.line1",
      "address.line2",
      "address.state",
      "address.district",
      "address.tehsil",
      "address.city",
    ],
  },
  business: {
    title: "Business details",
    next: "documents",
    keys: ["business.name", "business.category", "business.areaType", "business.gstin"],
  },
  bank: {
    title: "Bank account",
    next: "bank_mismatch",
    keys: ["bank.accountType", "bank.accountNumber", "bank.ifsc", "bank.holderName"],
  },
});

/**
 * Maps an onboarding field key + config into an sdk-config FormField.
 * @param {OnboardingFieldKey} fullKey
 * @param {OnboardingFieldConfig} field
 */
function toSdkFormField(fullKey, field) {
  const shortKey = fullKey.slice(fullKey.indexOf(".") + 1);
  const keyPrefix = `onboarding.field.${fullKey}`;
  const label = { key: `${keyPrefix}.label`, en: field.label.en };
  const placeholder = field.placeholder
    ? { key: `${keyPrefix}.placeholder`, en: field.placeholder.en }
    : undefined;

  let type = "text";
  if (fullKey === "personal.dob") type = "date";
  else if (fullKey === "personal.email") type = "email";
  else if (fullKey === "address.pincode") type = "pincode";
  else if (fullKey === "bank.ifsc") type = "ifsc";
  else if (field.options && field.options.length > 0) {
    type =
      fullKey === "address.entryMode" ||
      fullKey === "business.areaType" ||
      fullKey === "bank.accountType"
        ? "radio"
        : "select";
  }

  /** @type {Array<Record<string, unknown>>} */
  const rules = [];
  if (field.required) {
    rules.push({
      type: "required",
      message: { key: `${keyPrefix}.required`, en: `${field.label.en} is required` },
    });
  }
  if (type === "email") {
    rules.push({
      type: "email",
      message: { key: `${keyPrefix}.email`, en: "Enter a valid email address" },
    });
  } else if (type === "pincode") {
    rules.push({
      type: "pincode",
      message: { key: `${keyPrefix}.pincode`, en: "Enter a valid 6-digit pincode" },
    });
  } else if (type === "ifsc") {
    rules.push({
      type: "ifsc",
      message: { key: `${keyPrefix}.ifsc`, en: "Enter a valid 11-character IFSC" },
    });
  }
  if (field.minLength !== undefined) {
    rules.push({
      type: "minLength",
      min: field.minLength,
      message: {
        key: `${keyPrefix}.minLength`,
        en: `Must be at least ${field.minLength} characters`,
      },
    });
  }
  if (field.maxLength !== undefined) {
    rules.push({
      type: "maxLength",
      max: field.maxLength,
      message: {
        key: `${keyPrefix}.maxLength`,
        en: `Must be at most ${field.maxLength} characters`,
      },
    });
  }
  if (field.pattern !== undefined) {
    const problem = portableRegexProblem(field.pattern);
    if (problem) {
      throw new Error(`Field ${fullKey} pattern is not portable for sdk-config: ${problem}`);
    }
    rules.push({
      type: "pattern",
      pattern: field.pattern,
      message: { key: `${keyPrefix}.pattern`, en: `${field.label.en} format is invalid` },
    });
  }
  if (fullKey === "personal.dob") {
    if (field.minAgeYears !== undefined) {
      rules.push({
        type: "dateMax",
        date: `-${field.minAgeYears}y`,
        message: {
          key: `${keyPrefix}.minAge`,
          en: `Minimum age is ${field.minAgeYears} years`,
        },
      });
    }
    if (field.maxAgeYears !== undefined) {
      rules.push({
        type: "dateMin",
        date: `-${field.maxAgeYears}y`,
        message: {
          key: `${keyPrefix}.maxAge`,
          en: `Maximum age is ${field.maxAgeYears} years`,
        },
      });
    }
  }
  if (
    type === "text" &&
    fullKey !== "bank.accountNumber" &&
    fullKey !== "business.gstin" &&
    fullKey !== "personal.referralCode" &&
    fullKey !== "personal.employeeCode"
  ) {
    rules.push({
      type: "latinOnly",
      message: { key: "sdk.chrome.latinOnly", en: "Type in English" },
    });
  }

  const options = field.options?.map((opt, idx) => ({
    value: opt.code,
    label: { key: `${keyPrefix}.option.${idx}`, en: opt.label.en },
  }));

  return {
    key: shortKey,
    type,
    label,
    ...(placeholder ? { placeholder } : {}),
    required: field.required,
    ...(rules.length > 0 ? { rules } : {}),
    ...(options ? { options } : {}),
    payloadKey: shortKey,
    ...(field.masked ? { sensitive: true } : {}),
  };
}

/**
 * Converts an OnboardingConfig's four form-like sections (`personal`, `address`, `business`, `bank`)
 * into sdk-config `FormStep` objects validated by `formStepSchema`.
 * @param {OnboardingConfig} config
 * @returns {OnboardingFormSteps}
 */
export function convertOnboardingConfigToFormSteps(config) {
  /** @type {Record<string, unknown>} */
  const result = {};
  for (const stepId of ONBOARDING_FORM_STEP_IDS) {
    const meta = FORM_STEP_META[stepId];
    const fields = meta.keys
      .filter((key) => config.fields[key]?.visible !== false)
      .map((key) => toSdkFormField(key, config.fields[key]));
    // Ensure at least one field if all were hidden (fallback to first key).
    const safeFields =
      fields.length > 0 ? fields : [toSdkFormField(meta.keys[0], config.fields[meta.keys[0]])];
    result[stepId] = formStepSchema.parse({
      id: stepId,
      kind: "form",
      title: { key: `onboarding.step.${stepId}.title`, en: meta.title },
      pages: [
        {
          id: `${stepId}_page`,
          fields: safeFields,
        },
      ],
      next: meta.next,
    });
  }
  return onboardingFormStepsSchema.parse(result);
}

/**
 * Non-destructively upgrades an OnboardingConfig to schemaVersion 2 by keeping all legacy
 * `fields` intact and adding `formSteps` alongside them.
 * @param {OnboardingConfig} config
 * @returns {OnboardingConfig}
 */
export function migrateOnboardingConfigToV2(config) {
  const parsed = onboardingConfigSchema.parse(config);
  const formSteps = convertOnboardingConfigToFormSteps(parsed);
  return onboardingConfigSchema.parse({
    ...parsed,
    schemaVersion: 2,
    formSteps,
  });
}
