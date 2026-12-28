import { z } from "zod";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { fastifyIssues } from "@rd/server-kit/validation-fields";
import { schemaFieldErrors, schemaMessages } from "./validation.js";

export const fieldErrorsSchema = z.record(z.string(), z.string());

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  reason: z.string().optional(),
  detail: z.string(),
  requestId: z.string(),
  invalidFields: z.array(z.string()).optional(),
  fieldErrors: fieldErrorsSchema.optional(),
  unknownIds: z.array(z.uuid()).optional(),
});

export class ApplicationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly invalidFields: string[] | undefined,
    public readonly extras: {
      fieldErrors?: Record<string, string>;
      reason: string;
      unknownIds?: string[];
    },
  ) {
    super(message);
  }

  get reason() {
    return this.extras.reason;
  }
}

export function mapError(error: unknown, requestId: string, language: "en" | "hi" = "en") {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let reason: string | undefined;
  let title = "Internal Server Error";
  let detail = "An unexpected error occurred.";
  let invalidFields: string[] | undefined;
  const validationError = error instanceof ApplicationError ? error.cause : error;
  const issues = hasZodFastifySchemaValidationErrors(validationError)
    ? fastifyIssues(validationError.validation)
    : validationError instanceof z.ZodError
      ? validationError.issues
      : undefined;
  let manualFields: Record<string, string> | undefined;
  let unknownIds: string[] | undefined;
  if (error instanceof ApplicationError) {
    status = error.status;
    code = error.code;
    reason = error.reason;
    title = error.message;
    detail = error.message;
    invalidFields = error.invalidFields;
    manualFields = error.extras.fieldErrors;
    unknownIds = error.extras.unknownIds;
  } else if (issues) {
    // Only expose field identifiers, never validation messages or submitted values.
    const fields = [
      ...new Set(
        issues
          .map(({ path }) => path[0])
          .filter(
            (field): field is string =>
              typeof field === "string" && /^[a-zA-Z][a-zA-Z0-9]*$/.test(field),
          ),
      ),
    ];
    if (fields.length) invalidFields = fields;
    status = 422;
    code = "VALIDATION_ERROR";
    reason = "SCHEMA_VALIDATION";
    title = "Unprocessable Content";
    detail = schemaMessages.VALIDATION_ERROR[language];
  } else if (typeof error === "object" && error !== null && "statusCode" in error) {
    const known = {
      400: [
        "BAD_REQUEST",
        "Bad Request",
        "The request could not be processed. Check the details and try again.",
        "FRAMEWORK_BAD_REQUEST",
      ],
      404: ["NOT_FOUND", "Not Found", "This record could not be found.", "FRAMEWORK_NOT_FOUND"],
      413: [
        "PAYLOAD_TOO_LARGE",
        "Payload Too Large",
        "The uploaded file is too large.",
        "FRAMEWORK_BODY_TOO_LARGE",
      ],
      415: [
        "UNSUPPORTED_MEDIA_TYPE",
        "Unsupported Media Type",
        "This file type is not supported.",
        "FRAMEWORK_MEDIA_TYPE_UNSUPPORTED",
      ],
      429: [
        "RATE_LIMITED",
        "Too Many Requests",
        "Too many requests. Try again later.",
        "FRAMEWORK_RATE_LIMITED",
      ],
      503: [
        "SERVICE_UNAVAILABLE",
        "Service Unavailable",
        "Service is temporarily unavailable. Try again.",
        "FRAMEWORK_UNAVAILABLE",
      ],
    } as const;
    const entry = known[error.statusCode as keyof typeof known];
    if (entry) {
      status = Number(error.statusCode);
      [code, title, detail, reason] = entry;
    }
  }
  const fieldErrors = {
    ...(status === 422 && issues ? schemaFieldErrors(issues) : {}),
    ...manualFields,
  };
  if (status === 500 && !(error instanceof ApplicationError)) reason = "UNHANDLED_EXCEPTION";
  // Keep authentication failures indistinguishable within each existing public code.
  const generic =
    /^(?:OTP_|CAPTCHA_|LOGIN_|ACCOUNT_LOCKED$|TEMPORARY_PASSWORD_EXPIRED$|INVALID_CREDENTIALS$|UNAUTHENTICATED$)/.test(
      code,
    );
  return {
    type: "about:blank",
    title,
    status,
    code,
    ...(generic || reason ? { reason: generic ? code : reason } : {}),
    detail,
    requestId,
    ...(invalidFields && { invalidFields }),
    ...(manualFields || Object.keys(fieldErrors).length ? { fieldErrors } : {}),
    ...(unknownIds && { unknownIds }),
  };
}
