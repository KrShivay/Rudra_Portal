import type { Language } from "@rd/ui";
import { platformMessages } from "./i18n";
const jsErrorPattern =
  /^(?:(?:Type|Syntax|Reference|Range|URI|Eval|Internal|Abort|Network)?Error|DOMException)(?::|\b)|^(?:Failed to fetch|Load failed|NetworkError|Network request failed|The operation was aborted|fetch failed)\b/i;

function userSafeMessage(
  candidate: unknown,
  isNonGenericErrorInstance: boolean,
): string | undefined {
  if (typeof candidate !== "string" || candidate.length === 0) return undefined;
  if (isNonGenericErrorInstance || jsErrorPattern.test(candidate.trim())) return undefined;
  return candidate;
}

export function describeApiError(
  error: unknown,
  language: Language = "en",
): {
  message: string;
  retryAfter?: number;
  requestId?: string;
} {
  const { networkError: NETWORK_ERROR_MESSAGE, genericError: GENERIC_ERROR_MESSAGE } =
    platformMessages.get(language);
  if (!error || typeof error !== "object") return { message: GENERIC_ERROR_MESSAGE };
  const value = error as {
    status?: unknown;
    data?: unknown;
    error?: unknown;
    message?: unknown;
    headers?: { retryAfter?: string | null; requestId?: string | null };
    meta?: { response?: Response };
  };
  const problem =
    value.data && typeof value.data === "object"
      ? (value.data as { detail?: unknown; title?: unknown; requestId?: unknown })
      : {};
  const isNonGenericErrorInstance = error instanceof Error && error.name !== "Error";
  const statusMessage =
    value.status === "FETCH_ERROR" || value.status === "TIMEOUT_ERROR"
      ? NETWORK_ERROR_MESSAGE
      : value.status === "PARSING_ERROR"
        ? GENERIC_ERROR_MESSAGE
        : undefined;
  const message =
    statusMessage ??
    [
      problem.detail,
      problem.title,
      userSafeMessage(value.error, isNonGenericErrorInstance),
      userSafeMessage(value.message, isNonGenericErrorInstance),
    ].find((item): item is string => typeof item === "string" && item.length > 0) ??
    GENERIC_ERROR_MESSAGE;
  const retry = value.headers?.retryAfter ?? value.meta?.response?.headers.get("Retry-After");
  const requestId =
    value.headers?.requestId ??
    value.meta?.response?.headers.get("X-Request-ID") ??
    (typeof problem.requestId === "string" ? problem.requestId : undefined);
  const seconds = retry ? Number(retry) : NaN;
  const retryAfter = Number.isFinite(seconds)
    ? Math.max(0, seconds)
    : retry && Number.isFinite(Date.parse(retry))
      ? Math.max(0, Math.ceil((Date.parse(retry) - Date.now()) / 1000))
      : undefined;
  return {
    message,
    ...(retryAfter !== undefined ? { retryAfter } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

export const INLINE_API_ERROR_CODES = [
  "INVALID_CREDENTIALS",
  "CAPTCHA_INVALID",
  "OTP_INVALID",
  "OTP_EXPIRED",
  "PIN_INVALID",
  "TPIN_INVALID",
  "TPIN_REQUIRED",
  "TPIN_SAME_AS_PIN",
  "PIN_TOO_WEAK",
  "PROOF_INVALID",
  "AMOUNT_NOT_ALLOWED",
  "VALIDATION_ERROR",
  "INVALID_SLIP",
  "FILE_TOO_LARGE",
  "PAYLOAD_TOO_LARGE",
  "UNSUPPORTED_FILE",
  "DUPLICATE_UTR",
  "QUOTE_INVALID",
  "BILL_NOT_FOUND",
  "KYC_FAILED",
  "AGENT_AUTH_FAILED",
  "SENDER_NOT_FOUND",
] as const;

const creditFieldValidationDetails = [
  "Amount is outside credit request limits",
  "Deposit date must be within the last 30 days in IST",
  "Account or payment mode unavailable",
];

export const INLINE_UNRESOLVED_ENDPOINTS = [
  "createTransaction",
  "getTransaction",
  "createCreditRequest",
  "payLicPremium",
  "createPgSession",
  "createUpiCollection",
] as const;

export function isInlineApiError(error: unknown, context?: { endpointName?: string }): boolean {
  if (
    context?.endpointName &&
    INLINE_UNRESOLVED_ENDPOINTS.some((endpoint) => endpoint === context.endpointName) &&
    isUnresolvedMoneyError(error)
  ) {
    return true;
  }
  // Optional hints; the page ignores their failures.
  if (context?.endpointName === "getRechargeSuggestions") return true;
  if (!error || typeof error !== "object") return false;
  const { status, data } = error as {
    status?: unknown;
    data?: { code?: unknown; detail?: unknown; fieldErrors?: unknown; attemptsLeft?: unknown };
  };
  if (typeof status !== "number" || !(status >= 400 && status < 500)) return false;
  if (status === 401) return true;
  if (context?.endpointName === "lookupPostalCode" && status === 404) return true;
  if (context?.endpointName === "listPartnerKyc" && status === 403) return true;
  const { code, detail, fieldErrors, attemptsLeft } = data ?? {};
  if ((fieldErrors && typeof fieldErrors === "object") || typeof attemptsLeft === "number")
    return true;
  if (status === 403 && (code === "TWO_FACTOR_REQUIRED" || code === "SETUP_REQUIRED")) return true;
  if (
    code === "VALIDATION_ERROR" &&
    !(typeof detail === "string" && creditFieldValidationDetails.includes(detail))
  )
    return false;
  return INLINE_API_ERROR_CODES.some((inlineCode) => inlineCode === code);
}

export function isUnresolvedMoneyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const problem = error as {
    status?: unknown;
    originalStatus?: unknown;
    data?: { code?: unknown } | null;
  };
  const status = problem.originalStatus ?? problem.status;
  const code = problem.data && typeof problem.data === "object" ? problem.data.code : undefined;
  if (
    code === "TPIN_LOCKED" ||
    code === "MONEY_COOLDOWN" ||
    code === "REQUEST_IN_PROGRESS" ||
    code === "TPIN_INVALID" ||
    status === 503
  ) {
    return false;
  }
  return typeof status !== "number" || status >= 500;
}

/** Maps BFF `fieldErrors` (path -> message) onto form field names. */
export function extractFieldErrors<K extends string = string>(
  error: unknown,
  fieldMap?: Record<string, K>,
): Partial<Record<K, string>> | undefined {
  if (!error || typeof error !== "object") return undefined;
  const data = (error as { data?: unknown }).data;
  if (!data || typeof data !== "object") return undefined;
  const raw = (data as { fieldErrors?: unknown }).fieldErrors;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const mapped: Partial<Record<K, string>> = {};
  let count = 0;
  for (const [path, message] of Object.entries(raw)) {
    if (typeof message !== "string" || !message) continue;
    const key = (fieldMap?.[path] ?? path) as K;
    mapped[key] = message;
    count += 1;
  }
  return count > 0 ? mapped : undefined;
}
