import { createHash } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../../core/contract/client.js";
import { ApplicationError } from "../../platform/errors.js";

export const coreContext = (request: FastifyRequest) => ({
  requestId: request.id,
  ...(typeof request.headers.traceparent === "string"
    ? { traceparent: request.headers.traceparent }
    : {}),
});

export const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

// Core keys are global. Keep client-chosen keys inside their application namespace.
export function scopedClientRef(applicationId: string, key: string) {
  const hex = sha256(`onboarding:${applicationId}:${key.toLowerCase()}`);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const problems = new Map([
  ["IDEMPOTENCY_CONFLICT", "Idempotency key was reused"],
  ["ONBOARDING_NOT_FOUND", "Application or attempt not found"],
  ["ONBOARDING_STATE_CONFLICT", "This action is unavailable for the application"],
  ["ONBOARDING_VERSION_MISMATCH", "Application version has changed"],
  ["ONBOARDING_INCOMPLETE", "Complete the required onboarding steps"],
  ["KYC_REVIEW_NOT_FOUND", "Review not found"],
  ["KYC_DOCUMENT_NOT_FOUND", "Document not found"],
  ["KYC_SESSION_NOT_FOUND", "Aadhaar OTP session not found"],
  ["KYC_AADHAAR_INVALID", "Aadhaar verification could not start"],
  ["KYC_OTP_INVALID", "Invalid Aadhaar OTP"],
  ["KYC_OTP_EXPIRED", "Aadhaar OTP expired"],
  ["KYC_OTP_LIMIT", "Aadhaar OTP limit reached"],
  ["KYC_OTP_COOLDOWN", "Wait before requesting another Aadhaar OTP"],
  ["NOT_FOUND", "Resource not found"],
]);
export async function callCore<T>(reply: FastifyReply, call: () => Promise<T>) {
  try {
    return await call();
  } catch (error) {
    if (
      (error instanceof CoreProblemError || error instanceof CoreUnavailableError) &&
      error.retryAfterSeconds !== undefined
    )
      reply.header("Retry-After", String(error.retryAfterSeconds));
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = problems.get(error.code);
      if (error.code === "ONBOARDING_STATE_CONFLICT" && message)
        throw new ApplicationError(error.status, "ONBOARDING_STATE_CONFLICT", message, {
          reason: "CORE_ONBOARDING_STATE_CONFLICT",
        });
      if (error.code === "IDEMPOTENCY_CONFLICT" && message)
        throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
          reason: "CORE_ONBOARDING_IDEMPOTENCY_CONFLICT",
        });
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "ONBOARDING_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Core could not validate the request", {
        reason: "CORE_ONBOARDING_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreUnavailableError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Onboarding service unavailable", {
        reason: "CORE_ONBOARDING_CALL_UNAVAILABLE",
      });
    throw error;
  }
}
