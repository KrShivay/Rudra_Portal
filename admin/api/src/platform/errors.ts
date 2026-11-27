import { z } from "zod";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string(),
  requestId: z.string(),
  invalidFields: z.array(z.string()).optional(),
});

export class ApplicationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly invalidFields?: string[],
  ) {
    super(message);
  }
}

export function mapError(error: unknown, requestId: string) {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let title = "Internal Server Error";
  let detail = "An unexpected error occurred.";
  let invalidFields: string[] | undefined;
  const paths = hasZodFastifySchemaValidationErrors(error)
    ? error.validation.map(({ instancePath }) => instancePath.split("/")[1])
    : error instanceof z.ZodError
      ? error.issues.map(({ path }) => path[0])
      : undefined;
  if (paths) {
    // Only expose field identifiers, never validation messages or submitted values.
    const fields = [
      ...new Set(
        paths.filter(
          (field): field is string =>
            typeof field === "string" && /^[a-zA-Z][a-zA-Z0-9]*$/.test(field),
        ),
      ),
    ];
    if (fields.length) invalidFields = fields;
    status = 422;
    code = "VALIDATION_ERROR";
    title = "Unprocessable Content";
    detail = "The request does not match the expected schema.";
  } else if (error instanceof ApplicationError) {
    status = error.status;
    code = error.code;
    title = error.message;
    detail = error.message;
    invalidFields = error.invalidFields;
  } else if (typeof error === "object" && error !== null && "statusCode" in error) {
    const known = {
      400: ["BAD_REQUEST", "Bad Request"],
      404: ["NOT_FOUND", "Not Found"],
      413: ["PAYLOAD_TOO_LARGE", "Payload Too Large"],
      415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported Media Type"],
      429: ["RATE_LIMITED", "Too Many Requests"],
      503: ["SERVICE_UNAVAILABLE", "Service Unavailable"],
    } as const;
    const entry = known[error.statusCode as keyof typeof known];
    if (entry) {
      status = Number(error.statusCode);
      [code, title] = entry;
      detail = title;
    }
  }
  return {
    type: "about:blank",
    title,
    status,
    code,
    detail,
    requestId,
    ...(invalidFields && { invalidFields }),
  };
}
