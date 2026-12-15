import { STATUS_CODES } from "node:http";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { fastifyIssues, validationFields } from "@rd/server-kit/validation-fields";
import { messages, type MessageLanguage } from "./messages/catalogue.js";
import {
  fieldMessage,
  selectMessageLanguage,
  userMessage,
  type FieldMessage,
} from "./messages/index.js";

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

export const moneyProblemSchema = problemSchema.describe(
  "OUTCOME_UNKNOWN means the payment may have been processed. Check its status before retrying.",
);

export interface ErrorExtras {
  attemptsLeft?: number;
  required?: string[];
  fieldErrors?: Record<string, FieldMessage>;
  messageParams?: Readonly<Record<string, number>>;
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

export const outcomeUnknown = () =>
  new ApplicationError(
    500,
    "OUTCOME_UNKNOWN",
    "The outcome is unknown. Check the status before retrying.",
  );

export function isRedisUnavailable(error: unknown) {
  return (
    error instanceof Error &&
    (error.name === "MaxRetriesPerRequestError" ||
      error.message === "Command timed out" ||
      error.message === "Connection is closed." ||
      error.message === "Stream isn't writeable and enableOfflineQueue options is false")
  );
}

const frameworkErrorCodes = {
  400: "BAD_REQUEST",
  404: "NOT_FOUND",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  429: "RATE_LIMITED",
  503: "SERVICE_UNAVAILABLE",
} as const;

export function mapError(error: unknown, requestId: string, language: MessageLanguage = "en") {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let extras: ErrorExtras = {};
  const validationError = error instanceof ApplicationError ? error.cause : error;
  const issues = hasZodFastifySchemaValidationErrors(validationError)
    ? fastifyIssues(validationError.validation)
    : validationError instanceof z.ZodError
      ? validationError.issues
      : undefined;
  if (error instanceof ApplicationError) {
    ({ status, code, extras } = error);
  } else if (issues) {
    status = 422;
    code = "VALIDATION_ERROR";
  } else {
    let statusCode: unknown;
    if (isRedisUnavailable(error)) {
      statusCode = 503;
    } else if (typeof error === "object" && error !== null && "statusCode" in error) {
      statusCode = error.statusCode;
    }
    if (
      (typeof statusCode === "number" || typeof statusCode === "string") &&
      Object.hasOwn(frameworkErrorCodes, statusCode)
    ) {
      status = Number(statusCode);
      code = frameworkErrorCodes[status as keyof typeof frameworkErrorCodes];
    }
  }
  const generatedFields =
    status === 422 && issues ? validationFields(issues, language, messages) : {};
  for (const issue of issues ?? []) {
    const marker = issue.message;
    const field = issue.path.map(String).join(".");
    if (
      Object.hasOwn(generatedFields, field) &&
      marker?.startsWith("FIELD_") &&
      Object.hasOwn(messages, marker)
    )
      generatedFields[field] = fieldMessage(marker as FieldMessage, language);
  }
  const fieldErrors = {
    ...generatedFields,
    ...Object.fromEntries(
      Object.entries(extras.fieldErrors ?? {}).map(([key, message]) => [
        key,
        fieldMessage(message, language),
      ]),
    ),
  };
  return {
    type: "about:blank",
    title: status === 422 ? "Unprocessable Content" : (STATUS_CODES[status] ?? "Request Failed"),
    status,
    code,
    detail: userMessage(code, language, extras.messageParams),
    requestId,
    ...(extras.attemptsLeft !== undefined ? { attemptsLeft: extras.attemptsLeft } : {}),
    ...(extras.required ? { required: extras.required } : {}),
    ...(extras.fieldErrors || Object.keys(fieldErrors).length ? { fieldErrors } : {}),
  };
}

export function mapRequestError(error: unknown, request: Pick<FastifyRequest, "id" | "headers">) {
  return mapError(error, request.id, selectMessageLanguage(request.headers["accept-language"]));
}
