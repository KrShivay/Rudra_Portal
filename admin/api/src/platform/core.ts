import { readFileSync } from "node:fs";
import { Agent } from "undici";
import type { ZodType } from "zod";
import { ConfigurationError, type Config } from "./config.js";
import { ApplicationError } from "./errors.js";

export type CoreConfig = Pick<
  Config,
  "CORE_BASE_URL" | "CORE_TLS_CA_FILE" | "CORE_TLS_CERT_FILE" | "CORE_TLS_KEY_FILE"
>;
type CoreWrite =
  | { method: "PUT" | "POST"; body: { clientRef: string; actorRef: string }; readOnly?: false }
  | { method: "POST"; body: Record<string, unknown>; readOnly: true };
export const coreUnavailable = (reason: string) =>
  new ApplicationError(503, "SERVICE_UNAVAILABLE", "Core is unavailable", undefined, { reason });

function readTlsFile(setting: string, path: string): Buffer {
  try {
    return readFileSync(path);
  } catch {
    throw new ConfigurationError([setting], "unable to read mTLS file");
  }
}

export function createCoreTransport(config: CoreConfig, fetcher: typeof fetch = fetch) {
  const { CORE_BASE_URL, CORE_TLS_CA_FILE, CORE_TLS_CERT_FILE, CORE_TLS_KEY_FILE } = config;
  const dispatcher =
    URL.parse(CORE_BASE_URL)?.protocol === "https:" && CORE_TLS_CERT_FILE && CORE_TLS_KEY_FILE
      ? new Agent({
          connect: {
            ca: CORE_TLS_CA_FILE ? readTlsFile("CORE_TLS_CA_FILE", CORE_TLS_CA_FILE) : undefined,
            cert: readTlsFile("CORE_TLS_CERT_FILE", CORE_TLS_CERT_FILE),
            key: readTlsFile("CORE_TLS_KEY_FILE", CORE_TLS_KEY_FILE),
            rejectUnauthorized: true,
          },
        })
      : undefined;

  async function read<T>(
    path: string,
    schema: ZodType<T>,
    requestId: string,
    write?: CoreWrite,
  ): Promise<T> {
    if (!CORE_BASE_URL) throw coreUnavailable("STAFF_CORE_BASE_URL_UNSET");
    let response: Response;
    try {
      response = await fetcher(new URL(path, CORE_BASE_URL), {
        method: write?.method ?? "GET",
        headers: {
          accept: "application/json",
          "x-request-id": requestId,
          ...(write && {
            "content-type": "application/json",
            ...(!write.readOnly && { "idempotency-key": write.body.clientRef }),
          }),
        },
        ...(write && { body: JSON.stringify(write.body) }),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
        ...(dispatcher && { dispatcher }),
      });
    } catch {
      throw coreUnavailable("STAFF_CORE_FETCH_FAILED");
    }
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => undefined);
      const code = typeof body === "object" && body && "code" in body ? body.code : undefined;
      if (response.status === 404) {
        switch (code) {
          case "KYC_DOCUMENT_NOT_FOUND":
            throw new ApplicationError(
              404,
              "KYC_DOCUMENT_NOT_FOUND",
              "This document could not be found.",
              undefined,
              { reason: "STAFF_CORE_KYC_DOCUMENT_LOOKUP_EMPTY" },
            );
          case "KYC_REVIEW_NOT_FOUND":
            throw new ApplicationError(
              404,
              "KYC_REVIEW_NOT_FOUND",
              "This review could not be found.",
              undefined,
              { reason: "STAFF_CORE_KYC_REVIEW_LOOKUP_EMPTY" },
            );
          case "KYC_REASON_NOT_FOUND":
            throw new ApplicationError(
              404,
              "KYC_REASON_NOT_FOUND",
              "This rejection reason could not be found.",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_LOOKUP_EMPTY" },
            );
          default:
            throw new ApplicationError(
              404,
              "NOT_FOUND",
              "This record could not be found.",
              undefined,
              { reason: "STAFF_CORE_RECORD_LOOKUP_EMPTY" },
            );
        }
      }
      if (write && !write.readOnly && response.status === 409) {
        switch (code) {
          case "IDEMPOTENCY_CONFLICT":
            throw new ApplicationError(
              409,
              "IDEMPOTENCY_CONFLICT",
              "Core rejected the review change due to a conflict",
              undefined,
              { reason: "STAFF_CORE_KYC_IDEMPOTENCY_CONFLICT" },
            );
          case "KYC_REVIEW_OPEN":
            throw new ApplicationError(
              409,
              "KYC_REVIEW_OPEN",
              "The agent already has a pending KYC review",
              undefined,
              { reason: "STAFF_CORE_KYC_WRITE_PENDING_REVIEW_EXISTS" },
            );
          case "KYC_REVIEW_CLOSED":
            throw new ApplicationError(
              409,
              "KYC_REVIEW_CLOSED",
              "Core rejected the review change due to a conflict",
              undefined,
              { reason: "STAFF_CORE_KYC_WRITE_TARGET_ALREADY_CLOSED" },
            );
          case "KYC_REVIEW_VERSION_MISMATCH":
            throw new ApplicationError(
              409,
              "KYC_REVIEW_VERSION_MISMATCH",
              "Core rejected the review change due to a conflict",
              undefined,
              { reason: "STAFF_CORE_KYC_WRITE_REVIEW_VERSION_CHANGED" },
            );
          case "KYC_REASON_CODE_EXISTS":
            throw new ApplicationError(
              409,
              "KYC_REASON_CODE_EXISTS",
              "This rejection reason code already exists",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_WRITE_CODE_EXISTS" },
            );
          case "KYC_REASON_VERSION_MISMATCH":
            throw new ApplicationError(
              409,
              "KYC_REASON_VERSION_MISMATCH",
              "This rejection reason was changed by someone else",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_WRITE_VERSION_CHANGED" },
            );
          default:
            throw new ApplicationError(
              409,
              "KYC_REVIEW_CONFLICT",
              "Core rejected the review change due to a conflict",
              undefined,
              { reason: "STAFF_CORE_KYC_WRITE_CONFLICT_UNCLASSIFIED" },
            );
        }
      }
      if (write && response.status === 422) {
        switch (code) {
          case "KYC_REASON_PROTECTED":
            throw new ApplicationError(
              422,
              "KYC_REASON_PROTECTED",
              "The OTHER rejection reason cannot be retired.",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_PROTECTED" },
            );
          case "KYC_REASON_UNKNOWN":
            throw new ApplicationError(
              422,
              "KYC_REASON_UNKNOWN",
              "The selected rejection reason does not exist.",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_UNKNOWN" },
            );
          case "KYC_REASON_RETIRED":
            throw new ApplicationError(
              422,
              "KYC_REASON_RETIRED",
              "The selected rejection reason has been retired.",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_RETIRED" },
            );
          case "KYC_REASON_SCOPE_INVALID":
            throw new ApplicationError(
              422,
              "KYC_REASON_SCOPE_INVALID",
              "The selected rejection reason cannot be used for this target.",
              undefined,
              { reason: "STAFF_CORE_KYC_REASON_SCOPE_INVALID" },
            );
          default:
            throw new ApplicationError(
              422,
              "VALIDATION_ERROR",
              write.readOnly
                ? "Core rejected the lookup request"
                : "Core rejected the review change",
              undefined,
              { reason: "STAFF_CORE_KYC_WRITE_INPUT_REJECTED" },
            );
        }
      }
      throw coreUnavailable("STAFF_CORE_PROBLEM_UNMAPPED");
    }
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw coreUnavailable("STAFF_CORE_RESPONSE_SCHEMA_INVALID");
    return parsed.data;
  }
  return Object.assign(read, { close: async () => dispatcher?.close() });
}

export type CoreTransport = ReturnType<typeof createCoreTransport>;
