import { validationFields, validationMessages } from "@rd/server-kit/validation-fields";

export const schemaMessages = {
  ...validationMessages,
  VALIDATION_ERROR: {
    en: "Check the entered fields and try again.",
    hi: "भरी गई जानकारी जाँचें और दोबारा कोशिश करें।",
  },
  FIELD_TOO_SHORT: { en: "Enter a longer value", hi: "थोड़ी लंबी जानकारी डालें" },
  FIELD_TOO_LONG: { en: "Enter a shorter value", hi: "थोड़ी छोटी जानकारी डालें" },
  FIELD_LENGTH: { en: "Check the required length", hi: "ज़रूरी लंबाई जाँचें" },
  FIELD_PATTERN: { en: "Match the requested format", hi: "बताए गए फ़ॉर्मैट में जानकारी डालें" },
  FIELD_PASSWORD_LENGTH: { en: "Use 8–20 characters.", hi: "8–20 अक्षर रखें।" },
  FIELD_PASSWORD_COMPOSITION: {
    en: "Use at least one letter and one digit.",
    hi: "कम से कम एक अंग्रेज़ी अक्षर और एक अंक रखें।",
  },
  FIELD_OUT_OF_RANGE: {
    en: "Enter a value within the allowed range",
    hi: "तय सीमा के भीतर जानकारी डालें",
  },
};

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

/** `unknown_column` becomes FIELD_REPORT_UNKNOWN_COLUMN. */
export const reportFieldCode = (problem: string) => `FIELD_REPORT_${problem.toUpperCase()}`;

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
      } else if (typeof part === "string" && /^[a-zA-Z_][\w-]*(\.[\w-]+)+$/.test(part)) {
        path += `[${JSON.stringify(part)}]`;
      } else {
        break;
      }
    }
    path ||= "$";
    if (fields.has(path)) continue;
    if (issue.message?.startsWith("FIELD_PASSWORD_")) {
      fields.set(path, issue.message);
      continue;
    }
    // The report rules name their problem; the text never holds submitted values.
    if (path.startsWith("config") && /^[a-z]+(_[a-z]+)+$/.test(issue.message ?? "")) {
      fields.set(path, reportFieldCode(issue.message!));
      continue;
    }
    // The common classifier selects a code without exposing its issue text or parameters.
    const { field } = validationFields([{ ...issue, path: ["field"] }], "en", codeCatalogue);
    const code = issue.format === "regex" ? "FIELD_PATTERN" : field;
    fields.set(path, code ?? "FIELD_INVALID");
  }
  return Object.fromEntries(fields);
}
