const authMessages: Partial<Record<string, string>> = {
  PROOF_INVALID: "Check your recovery details and try again.",
  PIN_TOO_WEAK: "Choose a PIN without repeated or consecutive digits.",
  TPIN_SAME_AS_PIN: "Your PIN and TPIN must be different.",
  OTP_LIMIT_REACHED:
    "You have reached the limit for this verification. Start again when available.",
  PIN_LOCKED: "Your PIN is locked. Contact support to unlock it.",
};

export function describeApiError(error: unknown): {
  message: string;
  retryAfter?: number;
  requestId?: string;
} {
  if (!error || typeof error !== "object")
    return { message: "Something went wrong. Please try again." };
  const value = error as {
    data?: unknown;
    error?: unknown;
    message?: unknown;
    headers?: { retryAfter?: string | null; requestId?: string | null };
    meta?: { response?: Response };
  };
  const problem =
    value.data && typeof value.data === "object"
      ? (value.data as { detail?: unknown; title?: unknown; code?: unknown })
      : {};
  const message =
    [
      typeof problem.code === "string" && Object.hasOwn(authMessages, problem.code)
        ? authMessages[problem.code]
        : undefined,
      problem.detail,
      problem.title,
      value.error,
      value.message,
    ].find((item): item is string => typeof item === "string" && item.length > 0) ??
    "Something went wrong. Please try again.";
  const retry = value.headers?.retryAfter ?? value.meta?.response?.headers.get("Retry-After");
  const requestId =
    value.headers?.requestId ?? value.meta?.response?.headers.get("X-Request-ID") ?? undefined;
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
] as const;

const creditFieldValidationDetails = [
  "Amount is outside credit request limits",
  "Deposit date must be within the last 30 days in IST",
  "Account or payment mode unavailable",
];

export function isInlineApiError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { status, data } = error as {
    status?: unknown;
    data?: { code?: unknown; detail?: unknown; fieldErrors?: unknown; attemptsLeft?: unknown };
  };
  if (typeof status !== "number" || !(status >= 400 && status < 500)) return false;
  if (status === 401) return true;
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
