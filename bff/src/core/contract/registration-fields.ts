import type { FormField } from "@rd/server-kit/sdk-config";
import { evaluateCondition, validateStep } from "@rd/server-kit/sdk-config-eval";
import type { RegistrationInput, RegistrationStep } from "./registration.js";

function hasFieldType(field: FormField, value: unknown) {
  if (value === undefined || value === null || value === "") return true;
  switch (field.type) {
    case "sectionHeader":
    case "infoBanner":
    case "divider":
      return false;
    case "toggle":
    case "checkbox":
    case "consent":
      return typeof value === "boolean";
    case "amount":
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "multiselect": {
      const options = field.options;
      return (
        Array.isArray(value) &&
        value.every(
          (entry) =>
            typeof entry === "string" &&
            (!Array.isArray(options) || options.some(({ value }) => value === entry)),
        )
      );
    }
    case "select":
    case "searchableSelect":
    case "radio":
      return (
        typeof value === "string" &&
        (!Array.isArray(field.options) || field.options.some((option) => option.value === value))
      );
    case "addressBlock":
    case "locationStamp":
      return typeof value === "object" && !Array.isArray(value);
    case "photo":
    case "document":
    case "ocr":
      return typeof value === "object" || typeof value === "string";
    default:
      return typeof value === "string";
  }
}

export function registrationFieldErrors(
  step: Extract<RegistrationStep, { kind: "form" }>,
  payload: RegistrationInput["payload"],
  now: string,
) {
  const fields = step.fields.filter((field) => !field.disabled);
  const errors = validateStep(
    {
      kind: "form",
      id: step.stepId,
      title: { key: "registration.form", en: "Registration" },
      pages: [{ id: "registration", fields }],
      next: "done",
    },
    payload,
    { now, timeZone: "Asia/Kolkata" },
  );
  const known = new Set(step.fields.map(({ key }) => key));
  const fieldErrors = Object.fromEntries(
    Object.entries(errors).map(([key, [code]]) => [
      key,
      code === "sdk.validation.required" ? "REGISTRATION_FIELD_REQUIRED" : code!,
    ]),
  );
  for (const field of fields) {
    if (field.visibleIf && !evaluateCondition(field.visibleIf, payload)) continue;
    if (field.enabledIf && !evaluateCondition(field.enabledIf, payload)) continue;
    if (!hasFieldType(field, payload[field.key])) {
      fieldErrors[field.key] ??= "REGISTRATION_FIELD_VALUE_INVALID";
    }
  }
  if (Object.keys(payload).some((key) => !known.has(key))) {
    fieldErrors.payload = "REGISTRATION_FIELD_UNKNOWN";
  }
  return fieldErrors;
}
