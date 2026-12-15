import { z } from "zod";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { fastifyIssues, validationFields } from "@rd/server-kit/validation-fields";

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string(),
  requestId: z.string(),
  invalidFields: z.array(z.string()).optional(),
  fieldErrors: z.record(z.string(), z.string()).optional(),
});

export class ApplicationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly invalidFields?: string[],
    public readonly extras: { fieldErrors?: Record<string, string> } = {},
  ) {
    super(message);
  }
}

export function mapError(error: unknown, requestId: string, language: "en" | "hi" = "en") {
  let status = 500;
  let code = "INTERNAL_ERROR";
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
  if (error instanceof ApplicationError) {
    status = error.status;
    code = error.code;
    title = error.message;
    detail = error.message;
    invalidFields = error.invalidFields;
    manualFields = error.extras.fieldErrors;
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
    title = "Unprocessable Content";
    detail = "Check the entered fields and try again.";
  } else if (typeof error === "object" && error !== null && "statusCode" in error) {
    const known = {
      400: [
        "BAD_REQUEST",
        "Bad Request",
        "The request could not be processed. Check the details and try again.",
      ],
      404: ["NOT_FOUND", "Not Found", "This record could not be found."],
      413: ["PAYLOAD_TOO_LARGE", "Payload Too Large", "The uploaded file is too large."],
      415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported Media Type", "This file type is not supported."],
      429: ["RATE_LIMITED", "Too Many Requests", "Too many requests. Try again later."],
      503: [
        "SERVICE_UNAVAILABLE",
        "Service Unavailable",
        "Service is temporarily unavailable. Try again.",
      ],
    } as const;
    const entry = known[error.statusCode as keyof typeof known];
    if (entry) {
      status = Number(error.statusCode);
      [code, title, detail] = entry;
    }
  }
  const fieldErrors = {
    ...(status === 422 && issues ? validationFields(issues, language) : {}),
    ...manualFields,
  };
  return {
    type: "about:blank",
    title,
    status,
    code,
    detail,
    requestId,
    ...(invalidFields && { invalidFields }),
    ...(manualFields || Object.keys(fieldErrors).length ? { fieldErrors } : {}),
  };
}
