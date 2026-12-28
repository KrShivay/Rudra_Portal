import { describeError } from "./messages";

type OutcomeSeverity = "error" | "pending" | "success";

export type OutcomeEvent = {
  severity: OutcomeSeverity;
  title: string;
  message: string;
  requestId?: string;
  retryAt?: number;
};

const INLINE_API_ERROR_CODES = new Set([
  "INVALID_CREDENTIALS",
  "ACCOUNT_LOCKED",
  "WEAK_PASSWORD",
  "EMAIL_EXISTS",
  "MOBILE_EXISTS",
  "ACCOUNT_REF_EXISTS",
  "PROOFS_REQUIRE_BOTH",
  "PROOF_REQUIRED",
  "KYC_REASON_CODE_EXISTS",
  "KYC_REASON_VERSION_MISMATCH",
  "VERSION_CONFLICT",
  "VALIDATION_ERROR",
  "PAYLOAD_TOO_LARGE",
]);

let lastRequestId: string | undefined;
const listeners = new Set<(event: OutcomeEvent) => void>();
const pendingEvents: OutcomeEvent[] = [];

export function setLastRequestId(id?: string) {
  if (id) lastRequestId = id;
}

export function subscribeOutcomes(listener: (event: OutcomeEvent) => void) {
  listeners.add(listener);
  while (pendingEvents.length > 0) {
    const next = pendingEvents.shift()!;
    listener(next);
  }
  return () => {
    listeners.delete(listener);
  };
}

export function showOutcome(event: OutcomeEvent) {
  const payload: OutcomeEvent = {
    ...event,
    requestId: event.requestId ?? lastRequestId,
  };
  if (listeners.size === 0) {
    pendingEvents.push(payload);
    return;
  }
  for (const listener of listeners) listener(payload);
}

export function isApiErrorObject(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "status" in error);
}

export function isInlineApiError(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("status" in error)) return false;
  const status = (error as { status?: unknown }).status;
  if (typeof status !== "number" || !(status >= 400 && status < 500)) return false;
  if (status === 401) return true;
  const data = "data" in error ? (error as { data?: unknown }).data : undefined;
  const record =
    data && typeof data === "object"
      ? (data as { code?: unknown; invalidFields?: unknown })
      : undefined;
  if (Array.isArray(record?.invalidFields) && record.invalidFields.length > 0) return true;
  const code = typeof record?.code === "string" ? record.code : "";
  if (status === 403 && code === "PASSWORD_CHANGE_REQUIRED") return true;
  return INLINE_API_ERROR_CODES.has(code);
}

export function notifyApiError(error: unknown) {
  if (isInlineApiError(error)) return;
  const { text, code } = describeError(error);
  const record = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
  const data =
    record.data && typeof record.data === "object"
      ? (record.data as { detail?: unknown; requestId?: unknown })
      : undefined;
  const requestId =
    typeof record.requestId === "string"
      ? record.requestId
      : typeof data?.requestId === "string"
        ? data.requestId
        : lastRequestId;
  const retryAfter = typeof record.retryAfter === "string" ? record.retryAfter : "";
  const seconds = /^\d+$/.test(retryAfter)
    ? Number(retryAfter)
    : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000);
  const retryAt = Number.isFinite(seconds) && seconds > 0 ? Date.now() + seconds * 1000 : undefined;
  const detail =
    typeof data?.detail === "string" && data.detail.length > 0 && code === "" ? data.detail : text;
  showOutcome({
    severity: "error",
    title: "Request failed",
    message: detail,
    requestId,
    retryAt,
  });
}
