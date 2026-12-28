import { messages as m } from "./messages";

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
  "WEAK_PASSWORD",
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

/** Lookups whose failure the screen handles itself, such as a source review outside this queue. */
export const quietUrls = new Set<string>();

const INLINE_ENDPOINTS = new Set([
  "getKycCasesV1ReviewsByReviewIdDocumentsAndDocumentId",
  "getKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentId",
]);

export function isInlineApiError(error: unknown, endpointName?: string): boolean {
  if (endpointName && INLINE_ENDPOINTS.has(endpointName)) return true;
  if (!error || typeof error !== "object") return false;
  const record = error as { status?: unknown; data?: unknown };
  const status = record.status;
  if (typeof status !== "number" || !(status >= 400 && status < 500)) return false;
  if (status === 401) return true;
  const data =
    record.data && typeof record.data === "object"
      ? (record.data as { code?: unknown; invalidFields?: unknown })
      : undefined;
  if (Array.isArray(data?.invalidFields) && data.invalidFields.length > 0) return true;
  const code = typeof data?.code === "string" ? data.code : "";
  if (
    status === 403 &&
    (code === "PASSWORD_CHANGE_REQUIRED" ||
      endpointName === "getAdminAuthV1Me" ||
      endpointName === "postAdminAuthV1Login")
  ) {
    return true;
  }
  return INLINE_API_ERROR_CODES.has(code);
}

export function notifyApiError(error: unknown, endpointName?: string) {
  if (isInlineApiError(error, endpointName)) return;
  const record = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
  const status = record.status;
  const data =
    record.data && typeof record.data === "object"
      ? (record.data as { code?: unknown; detail?: unknown; requestId?: unknown })
      : undefined;
  const code = typeof data?.code === "string" ? data.code : undefined;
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

  let message: string;
  if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") {
    message = "Can't reach the server. Check your connection and try again.";
  } else if (status === 403) {
    message = m.forbidden;
  } else if (status === 404) {
    message = m.missing;
  } else if (status === 409) {
    message = m.conflict;
  } else if (status === 429) {
    message =
      Number.isFinite(seconds) && seconds > 0
        ? `Too many requests. Try again in ${seconds} seconds.`
        : "Too many requests. Try again later.";
  } else if (code === "KYC_SYNC_PENDING") {
    message = m.syncPending;
  } else if (code === "KYC_EXPORT_LIMIT") {
    message = "Narrow the filters to export at most 10,000 reviews.";
  } else if (typeof data?.detail === "string" && data.detail.length > 0) {
    message = data.detail;
  } else {
    message = m.unavailable;
  }

  showOutcome({
    severity: "error",
    title: "Request failed",
    message,
    requestId,
    retryAt,
  });
}
