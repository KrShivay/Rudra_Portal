import { validationFields, validationMessages } from "@rd/server-kit/validation-fields";
import { messages } from "./messages/catalogue.js";

type Issue = Parameters<typeof validationFields>[0][number] & {
  format?: unknown;
  origin?: unknown;
};

const codes = Object.keys(validationMessages).map((key) => {
  switch (key) {
    case "FIELD_MIN_LENGTH":
      return [key, "FIELD_TOO_SHORT"];
    case "FIELD_MAX_LENGTH":
      return [key, "FIELD_TOO_LONG"];
    case "FIELD_EXACT_LENGTH":
      return [key, "FIELD_LENGTH"];
    default:
      return [key, key.startsWith("FIELD_NUMBER_") ? "FIELD_OUT_OF_RANGE" : key];
  }
});
const codeCatalogue = Object.fromEntries(
  codes.map(([key, code]) => [key, { en: code, hi: code }]),
) as typeof validationMessages;

export function schemaFieldErrors(issues: readonly Issue[]) {
  const fields = new Map<string, string>();
  for (const issue of issues) {
    // A record key rejected by the schema is itself input.
    const segments = issue.code === "invalid_key" ? issue.path.slice(0, -1) : issue.path;
    let path = "";
    for (const part of segments) {
      if (typeof part === "number" || (typeof part === "string" && /^\d{1,7}$/.test(part))) {
        path += `[${part}]`;
      } else if (typeof part === "string" && /^[a-zA-Z_][\w-]*$/.test(part)) {
        path += path ? `.${part}` : part;
      } else {
        break;
      }
    }
    path ||= "$";
    if (fields.has(path)) continue;
    if (issue.message?.startsWith("FIELD_") && Object.hasOwn(messages, issue.message)) {
      fields.set(path, issue.message);
      continue;
    }
    // The common classifier selects a code without exposing its issue text or parameters.
    const { field } = validationFields([{ ...issue, path: ["field"] }], "en", codeCatalogue);
    const code = issue.format === "regex" ? "FIELD_PATTERN" : field;
    fields.set(path, code ?? "FIELD_INVALID");
  }
  return Object.fromEntries(fields);
}
