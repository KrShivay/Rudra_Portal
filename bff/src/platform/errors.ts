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
  reason: z.string().optional(),
  detail: z.string(),
  requestId: z.string(),
  moneyBlockedUntil: z.iso.datetime().optional(),
  attemptsLeft: z.number().int().min(0).optional(),
  required: z.array(z.string()).optional(),
  fieldErrors: z.record(z.string(), z.string()).optional(),
});

export const moneyProblemSchema = problemSchema.describe(
  "OUTCOME_UNKNOWN means the payment may have been processed. Check its status before retrying.",
);

export interface ErrorExtras {
  session?: { agentId?: string; deviceId?: string; revokedReason?: string | null };
  moneyBlockedUntil?: string;
  attemptsLeft?: number;
  required?: string[];
  fieldErrors?: Record<string, FieldMessage>;
  fieldErrorCodes?: Record<string, string>;
  messageParams?: Readonly<Record<string, number>>;
}

export class ApplicationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extras: ErrorExtras & { reason: string | undefined },
  ) {
    super(message);
  }

  get reason() {
    return this.extras.reason;
  }
}

export const outcomeUnknown = (reason: string) =>
  new ApplicationError(
    500,
    "OUTCOME_UNKNOWN",
    "The outcome is unknown. Check the status before retrying.",
    { reason },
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

const frameworkErrors = {
  400: ["BAD_REQUEST", "FRAMEWORK_BAD_REQUEST"],
  404: ["NOT_FOUND", "FRAMEWORK_NOT_FOUND"],
  413: ["PAYLOAD_TOO_LARGE", "FRAMEWORK_BODY_TOO_LARGE"],
  415: ["UNSUPPORTED_MEDIA_TYPE", "FRAMEWORK_MEDIA_TYPE_UNSUPPORTED"],
  429: ["RATE_LIMITED", "FRAMEWORK_RATE_LIMITED"],
  503: ["SERVICE_UNAVAILABLE", "FRAMEWORK_UNAVAILABLE"],
} as const;

export function mapError(error: unknown, requestId: string, language: MessageLanguage = "en") {
  let status = 500;
  let code = "INTERNAL_ERROR";
  let reason: string | undefined;
  let extras: ErrorExtras = {};
  const validationError = error instanceof ApplicationError ? error.cause : error;
  const issues = hasZodFastifySchemaValidationErrors(validationError)
    ? fastifyIssues(validationError.validation)
    : validationError instanceof z.ZodError
      ? validationError.issues
      : undefined;
  if (error instanceof ApplicationError) {
    ({ status, code, extras, reason } = error);
  } else if (issues) {
    status = 422;
    code = "VALIDATION_ERROR";
    reason = "SCHEMA_VALIDATION";
  } else {
    let statusCode: unknown;
    if (isRedisUnavailable(error)) {
      statusCode = 503;
      reason = "REDIS_UNAVAILABLE";
    } else if (typeof error === "object" && error !== null && "statusCode" in error) {
      statusCode = error.statusCode;
    }
    if (
      (typeof statusCode === "number" || typeof statusCode === "string") &&
      Object.hasOwn(frameworkErrors, statusCode)
    ) {
      status = Number(statusCode);
      const [frameworkCode, frameworkReason] =
        frameworkErrors[status as keyof typeof frameworkErrors];
      code = frameworkCode;
      reason ??= frameworkReason;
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
    ...extras.fieldErrorCodes,
  };
  if (status === 500 && !(error instanceof ApplicationError)) reason = "UNHANDLED_EXCEPTION";
  // Keep authentication failures indistinguishable within each existing public code.
  const generic =
    /^(?:OTP_|CAPTCHA_|LOGIN_|ACCOUNT_LOCKED$|TEMPORARY_PASSWORD_EXPIRED$|INVALID_CREDENTIALS$)/.test(
      code,
    );
  return {
    type: "about:blank",
    title: status === 422 ? "Unprocessable Content" : (STATUS_CODES[status] ?? "Request Failed"),
    status,
    code,
    ...(generic || reason ? { reason: generic ? code : reason } : {}),
    detail: extras.moneyBlockedUntil
      ? userMessage(code, language, {
          until: new Intl.DateTimeFormat(language === "hi" ? "hi-IN" : "en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Kolkata",
          }).format(new Date(extras.moneyBlockedUntil)),
        })
      : userMessage(code, language, extras.messageParams),
    ...(extras.moneyBlockedUntil ? { moneyBlockedUntil: extras.moneyBlockedUntil } : {}),
    requestId,
    ...(extras.attemptsLeft !== undefined ? { attemptsLeft: extras.attemptsLeft } : {}),
    ...(extras.required ? { required: extras.required } : {}),
    ...(extras.fieldErrors || Object.keys(fieldErrors).length ? { fieldErrors } : {}),
  };
}

export function mapRequestError(error: unknown, request: Pick<FastifyRequest, "id" | "headers">) {
  return mapError(error, request.id, selectMessageLanguage(request.headers["accept-language"]));
}

export function logRequestFailure(
  request: Pick<FastifyRequest, "id" | "log" | "routeOptions">,
  problem: { code: string; status: number; reason?: string },
  error?: ApplicationError,
) {
  const session = error?.extras.session;
  const revokedReason = session?.revokedReason;
  const fields = {
    code: problem.code,
    reason: (error ? error.reason : problem.reason) ?? null,
    requestId: request.id,
    status: problem.status,
    route: request.routeOptions.url,
    agentId: session?.agentId,
    deviceId: session?.deviceId,
    revokedReason:
      revokedReason && ["admin", "user", "replaced", "reuse", "logout"].includes(revokedReason)
        ? revokedReason
        : undefined,
  };
  if (problem.status >= 500) request.log.error(fields, "Request failed");
  else request.log.warn(fields, "Request failed");
}
