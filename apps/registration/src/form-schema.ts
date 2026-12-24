import type { GetRegistrationStepApiResponse } from "@rd/api-client";
import { isValidAadhaar, type Language } from "@rd/ui";
import { resolveRegistrationCode } from "./messages";

export type RegistrationStep = GetRegistrationStepApiResponse;
export type FormStep = Extract<RegistrationStep, { kind: "form" }>;
export type FormField = FormStep["fields"][number];
export type FormValues = Record<string, unknown>;

type Condition = NonNullable<FormField["visibleIf"]>;
type TextRef = { key: string; en: string };

const MOBILE_IN_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE_RE = /^[1-9]\d{5}$/;
const PAN_RE = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const LATIN_RE = /^[\p{Script_Extensions=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function evaluateCondition(cond: Condition, values: FormValues): boolean {
  if ("all" in cond) return cond.all.every((c) => evaluateCondition(c as Condition, values));
  if ("any" in cond) return cond.any.some((c) => evaluateCondition(c as Condition, values));
  const val = values[cond.field];
  switch (cond.op) {
    case "empty":
      return isEmpty(val);
    case "notEmpty":
      return !isEmpty(val);
    case "eq":
      return val === cond.value;
    case "ne":
      return val !== cond.value;
    case "gt":
      return typeof val === "number" && typeof cond.value === "number" && val > cond.value;
    case "lt":
      return typeof val === "number" && typeof cond.value === "number" && val < cond.value;
    case "in":
      return Array.isArray(cond.value) && cond.value.includes(val as string | number | boolean);
    case "notIn":
      return Array.isArray(cond.value) && !cond.value.includes(val as string | number | boolean);
    case "hasFlag": {
      // Same convention as server-kit sdk-config-eval: selected-option flags live under "<field>#flags".
      const flags = values[`${cond.field}#flags`];
      return Array.isArray(flags) && flags.includes(cond.value);
    }
  }
}

export function isFieldVisible(field: FormField, values: FormValues): boolean {
  return !field.visibleIf || evaluateCondition(field.visibleIf, values);
}

export function resolveFieldText(
  ref: TextRef | undefined,
  hiMap: Record<string, string>,
  language: Language,
): string | undefined {
  if (!ref) return undefined;
  if (language === "hi") return hiMap[ref.key] ?? ref.en;
  return ref.en;
}

export function initialFormValues(fields: FormField[]): FormValues {
  const initial: FormValues = {};
  for (const field of fields) {
    if (field.type === "sectionHeader" || field.type === "infoBanner" || field.type === "divider") {
      continue;
    }
    if (field.prefill !== undefined) {
      initial[field.key] = field.prefill;
    } else if (field.default !== undefined) {
      initial[field.key] = field.default;
    } else if (field.type === "checkbox" || field.type === "consent" || field.type === "toggle") {
      initial[field.key] = false;
    } else if (field.type === "multiselect") {
      initial[field.key] = [];
    } else {
      initial[field.key] = "";
    }
  }
  return initial;
}

type ValidationRule = {
  type: string;
  min?: number;
  max?: number;
  pattern?: string;
  field?: string;
  message?: TextRef;
};

function ruleMessage(
  rule: ValidationRule | undefined,
  code: string,
  hiMap: Record<string, string>,
  language: Language,
): string {
  if (rule?.message) {
    return (
      resolveFieldText(rule.message, hiMap, language) ??
      resolveRegistrationCode(code, language, hiMap, rule.message.en) ??
      code
    );
  }
  return resolveRegistrationCode(code, language, hiMap) ?? code;
}

export function validateFormStep(
  fields: FormField[],
  values: FormValues,
  hiMap: Record<string, string>,
  language: Language,
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    if (field.disabled || !isFieldVisible(field, values)) continue;
    if (field.type === "sectionHeader" || field.type === "infoBanner" || field.type === "divider") {
      continue;
    }

    const raw = values[field.key];
    const empty =
      field.type === "checkbox" || field.type === "consent" || field.type === "toggle"
        ? raw !== true
        : isEmpty(raw);

    if (field.required && empty) {
      errors[field.key] =
        resolveRegistrationCode("REGISTRATION_FIELD_REQUIRED", language, hiMap) ??
        "This field is required.";
      continue;
    }

    if (isEmpty(raw)) continue;

    if (field.type === "aadhaar") {
      const str = String(raw);
      if (!isValidAadhaar(str)) {
        errors[field.key] = ruleMessage(undefined, "sdk.validation.aadhaar", hiMap, language);
      }
      continue;
    }

    if (field.type === "number" || field.type === "amount") {
      const num = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(num)) {
        errors[field.key] = ruleMessage(
          undefined,
          "REGISTRATION_FIELD_VALUE_INVALID",
          hiMap,
          language,
        );
      }
      continue;
    }

    const str = String(raw);
    if (field.type === "mobile" && !MOBILE_IN_RE.test(str)) {
      errors[field.key] = ruleMessage(undefined, "sdk.validation.mobileIN", hiMap, language);
      continue;
    }
    if (field.type === "email" && !EMAIL_RE.test(str)) {
      errors[field.key] = ruleMessage(undefined, "sdk.validation.email", hiMap, language);
      continue;
    }
    if (field.type === "pincode" && !PINCODE_RE.test(str)) {
      errors[field.key] = ruleMessage(undefined, "sdk.validation.pincode", hiMap, language);
      continue;
    }
    if (field.type === "pan" && !PAN_RE.test(str)) {
      errors[field.key] = ruleMessage(undefined, "sdk.validation.pan", hiMap, language);
      continue;
    }
    if (field.type === "ifsc" && !IFSC_RE.test(str.toUpperCase())) {
      errors[field.key] = ruleMessage(undefined, "sdk.validation.ifsc", hiMap, language);
      continue;
    }

    const extraRules = (field as { validation?: ValidationRule[] }).validation;
    if (Array.isArray(extraRules)) {
      for (const rule of extraRules) {
        if (rule.type === "minLength" && typeof rule.min === "number" && str.length < rule.min) {
          errors[field.key] = ruleMessage(rule, "sdk.validation.minLength", hiMap, language);
          break;
        }
        if (rule.type === "maxLength" && typeof rule.max === "number" && str.length > rule.max) {
          errors[field.key] = ruleMessage(rule, "sdk.validation.maxLength", hiMap, language);
          break;
        }
        if (rule.type === "pattern" && rule.pattern && !new RegExp(rule.pattern).test(str)) {
          errors[field.key] = ruleMessage(rule, "sdk.validation.pattern", hiMap, language);
          break;
        }
        if (rule.type === "latinOnly" && !LATIN_RE.test(str)) {
          errors[field.key] = ruleMessage(rule, "sdk.validation.latinOnly", hiMap, language);
          break;
        }
        if (rule.type === "equalsField" && rule.field && str !== String(values[rule.field] ?? "")) {
          errors[field.key] = ruleMessage(
            rule,
            "REGISTRATION_FIELD_VALUE_INVALID",
            hiMap,
            language,
          );
          break;
        }
      }
    }
  }

  return errors;
}

export function buildFormPayload(fields: FormField[], values: FormValues): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    if (
      field.disabled ||
      !isFieldVisible(field, values) ||
      field.type === "sectionHeader" ||
      field.type === "infoBanner" ||
      field.type === "divider"
    ) {
      continue;
    }
    const val = values[field.key];
    if (val === undefined || val === "") continue;
    if (field.type === "number" || field.type === "amount") {
      const num = typeof val === "number" ? val : Number(val);
      if (Number.isFinite(num)) payload[field.key] = num;
      continue;
    }
    payload[field.key] = val;
  }
  return payload;
}
