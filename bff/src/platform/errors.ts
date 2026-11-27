import { z } from "zod";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string(),
  requestId: z.string(),
  attemptsLeft: z.number().int().min(0).optional(),
  required: z.array(z.string()).optional(),
  fieldErrors: z.record(z.string(), z.string()).optional(),
});

export interface ErrorExtras {
  attemptsLeft?: number;
  required?: string[];
  fieldErrors?: Record<string, string>;
}

export class ApplicationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extras: ErrorExtras = {},
  ) {
    super(message);
  }
}

export function mapError(error: unknown, requestId: string) {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let title = "Internal Server Error";
  let detail = "An unexpected error occurred.";
  if (hasZodFastifySchemaValidationErrors(error) || error instanceof z.ZodError) {
    status = 422;
    code = "VALIDATION_ERROR";
    title = "Unprocessable Content";
    detail = "The request does not match the expected schema.";
  } else if (error instanceof ApplicationError) {
    status = error.status;
    code = error.code;
    title = error.message;
    detail = error.message;
    return {
      type: "about:blank",
      title,
      status,
      code,
      detail,
      requestId,
      ...(error.extras.attemptsLeft !== undefined
        ? { attemptsLeft: error.extras.attemptsLeft }
        : {}),
      ...(error.extras.required ? { required: error.extras.required } : {}),
      ...(error.extras.fieldErrors ? { fieldErrors: error.extras.fieldErrors } : {}),
    };
  } else {
    let statusCode: unknown;
    if (
      error instanceof Error &&
      (error.name === "MaxRetriesPerRequestError" ||
        error.message === "Command timed out" ||
        error.message === "Connection is closed." ||
        error.message === "Stream isn't writeable and enableOfflineQueue options is false")
    ) {
      statusCode = 503;
    } else if (typeof error === "object" && error !== null && "statusCode" in error) {
      statusCode = error.statusCode;
    }
    const known = {
      400: ["BAD_REQUEST", "Bad Request"],
      404: ["NOT_FOUND", "Not Found"],
      413: ["PAYLOAD_TOO_LARGE", "Payload Too Large"],
      415: ["UNSUPPORTED_MEDIA_TYPE", "Unsupported Media Type"],
      429: ["RATE_LIMITED", "Too Many Requests"],
      503: ["SERVICE_UNAVAILABLE", "Service Unavailable"],
    } as const;
    const entry = known[statusCode as keyof typeof known];
    if (entry) {
      status = Number(statusCode);
      [code, title] = entry;
      detail = title;
    }
  }
  return { type: "about:blank", title, status, code, detail, requestId };
}
