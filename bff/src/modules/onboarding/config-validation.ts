import { ApplicationError } from "../../platform/errors.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import type { OnboardingConfig, OnboardingFieldKey } from "./config-schema.js";
import { missingFieldDefault } from "@rd/server-kit/onboarding-config-server";
import { maxDobIsoKolkata } from "./schemas.js";

const latinScript = /^[\p{Script_Extensions=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;

type SectionName = "personal" | "address" | "declarations" | "business" | "bank";

const SECTION_FIELDS: Record<SectionName, readonly OnboardingFieldKey[]> = {
  personal: [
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
  address: [
    "address.line1",
    "address.line2",
    "address.pincode",
    "address.state",
    "address.district",
    "address.tehsil",
    "address.city",
    "address.entryMode",
  ],
  declarations: ["declarations.politicallyExposed", "declarations.selfDeclared"],
  business: ["business.name", "business.category", "business.areaType", "business.gstin"],
  bank: ["bank.accountType", "bank.accountNumber", "bank.ifsc", "bank.holderName"],
};

export function validateSectionWithConfig(
  section: SectionName,
  data: Record<string, unknown>,
  config: OnboardingConfig,
  now: Date = new Date(),
): void {
  const fieldErrors: Record<string, FieldMessage> = {};

  for (const fullKey of SECTION_FIELDS[section]) {
    const fieldName = fullKey.slice(fullKey.indexOf(".") + 1);
    // Configs saved before a field existed (e.g. address.city) lack its key: optional default.
    const fieldConfig = config.fields[fullKey] ?? missingFieldDefault(fullKey);
    const rawValue = data[fieldName];
    const errorPath = section === "bank" ? fieldName : `data.${fieldName}`;

    const isEmpty =
      rawValue === undefined ||
      rawValue === null ||
      (typeof rawValue === "string" && rawValue.trim() === "");

    if (!fieldConfig.visible) {
      if (!isEmpty) {
        fieldErrors[errorPath] = "FIELD_DISABLED";
      }
      continue;
    }

    if (fieldConfig.required && isEmpty) {
      fieldErrors[errorPath] = "FIELD_REQUIRED";
      continue;
    }

    if (isEmpty) continue;

    if (typeof rawValue === "string") {
      const value = rawValue.trim();

      if (fieldConfig.minLength !== undefined && value.length < fieldConfig.minLength) {
        fieldErrors[errorPath] = {
          key: "FIELD_MIN_LENGTH",
          params: { min: fieldConfig.minLength },
        };
        continue;
      }
      if (fieldConfig.maxLength !== undefined && value.length > fieldConfig.maxLength) {
        fieldErrors[errorPath] = {
          key: "FIELD_MAX_LENGTH",
          params: { max: fieldConfig.maxLength },
        };
        continue;
      }
      if (fieldConfig.pattern !== undefined && !new RegExp(fieldConfig.pattern).test(value)) {
        fieldErrors[errorPath] = "FIELD_FORMAT";
        continue;
      }

      if (fullKey === "personal.dob") {
        if (fieldConfig.minAgeYears !== undefined) {
          const maxDob = maxDobIsoKolkata(now, fieldConfig.minAgeYears);
          if (value > maxDob) {
            fieldErrors[errorPath] = {
              key: "FIELD_MIN_AGE",
              params: { min: fieldConfig.minAgeYears },
            };
            continue;
          }
        }
        if (fieldConfig.maxAgeYears !== undefined) {
          // Too old once the person has reached maxAgeYears + 1.
          const tooOldFrom = maxDobIsoKolkata(now, fieldConfig.maxAgeYears + 1);
          if (value <= tooOldFrom) {
            fieldErrors[errorPath] = {
              key: "FIELD_MAX_AGE",
              params: { max: fieldConfig.maxAgeYears },
            };
            continue;
          }
        }
      }

      if (fieldConfig.options) {
        const allowed = new Set(fieldConfig.options.map((opt) => opt.code));
        if (!allowed.has(value)) {
          if (!fieldConfig.allowOther) {
            fieldErrors[errorPath] = "FIELD_OPTION";
            continue;
          }
          if (
            fieldConfig.otherMaxLength !== undefined &&
            value.length > fieldConfig.otherMaxLength
          ) {
            fieldErrors[errorPath] = {
              key: "FIELD_MAX_LENGTH",
              params: { max: fieldConfig.otherMaxLength },
            };
            continue;
          }
          if (!latinScript.test(value)) {
            fieldErrors[errorPath] = "FIELD_LATIN_SCRIPT";
            continue;
          }
        }
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "The request does not match the expected schema.",
      { reason: "ONBOARDING_CONFIG_FIELDS_INVALID", fieldErrors },
    );
  }
}
