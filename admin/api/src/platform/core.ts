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
export const coreUnavailable = () =>
  new ApplicationError(503, "SERVICE_UNAVAILABLE", "Core is unavailable");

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
    if (!CORE_BASE_URL) throw coreUnavailable();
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
      throw coreUnavailable();
    }
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => undefined);
      const code = typeof body === "object" && body && "code" in body ? body.code : undefined;
      if (response.status === 404) {
        const missing =
          code === "KYC_REVIEW_NOT_FOUND" || code === "KYC_DOCUMENT_NOT_FOUND" ? code : "NOT_FOUND";
        throw new ApplicationError(
          404,
          missing,
          missing === "KYC_DOCUMENT_NOT_FOUND"
            ? "This document could not be found."
            : missing === "KYC_REVIEW_NOT_FOUND"
              ? "This review could not be found."
              : "This record could not be found.",
        );
      }
      if (write && !write.readOnly && response.status === 409) {
        const conflict =
          code === "KYC_REVIEW_OPEN" ||
          code === "KYC_REVIEW_CLOSED" ||
          code === "KYC_REVIEW_VERSION_MISMATCH" ||
          code === "IDEMPOTENCY_CONFLICT"
            ? code
            : "KYC_REVIEW_CONFLICT";
        throw new ApplicationError(
          409,
          conflict,
          conflict === "KYC_REVIEW_OPEN"
            ? "The agent already has a pending KYC review"
            : "Core rejected the review change due to a conflict",
        );
      }
      if (write && response.status === 422)
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          write.readOnly ? "Core rejected the lookup request" : "Core rejected the review change",
        );
      throw coreUnavailable();
    }
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw coreUnavailable();
    return parsed.data;
  }
  return Object.assign(read, { close: async () => dispatcher?.close() });
}

export type CoreTransport = ReturnType<typeof createCoreTransport>;
