import type { AppConfig } from "@rd/platform";

// Keep aligned with packages/server-kit/src/sentry.js.
const sensitiveKeys = new Set([
  "authorization",
  "cookie",
  "setcookie",
  "idempotencykey",
  "token",
  "accesstoken",
  "refreshtoken",
  "session",
  "bearer",
  "pin",
  "tpin",
  "newpin",
  "currentpin",
  "newtpin",
  "otp",
  "password",
  "currentpassword",
  "newpassword",
  "temporarypassword",
  "aadhaar",
  "uid",
  "pan",
  "agentpan",
  "dob",
  "piddata",
  "mobile",
  "mobilenumber",
  "agentmobile",
  "phone",
  "account",
  "accountnumber",
  "ip",
  "ipaddress",
  "remoteaddr",
  "xforwardedfor",
  "secret",
  "pepper",
  "body",
  "payload",
  "querystring",
  "cookies",
  "headers",
  "context",
  "capturecontext",
  "kycref",
  "otpref",
]);
const safeTags = new Set(["requestId", "code", "reason", "route", "service", "release"]);
const REDACTED = "[REDACTED]";
const normalizeKey = (key: string) => key.toLowerCase().replace(/[-_]/g, "");
const isSensitive = (key: string) => !safeTags.has(key) && sensitiveKeys.has(normalizeKey(key));

function maskUrlPath(value: string) {
  try {
    const url = new URL(value, window.location.origin);
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\/[^/]+(?=\/|$)/g, (part) =>
      /^\/[a-z_-]+$/i.test(part) ? part : "/:id",
    );
    return url.toString();
  } catch {
    return value.split(/[?#]/, 1)[0] ?? "";
  }
}

export function scrubText(value: string) {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, `Bearer ${REDACTED}`)
    .replace(
      /\b(?:otp|pin|tpin|password|token|cookie|authorization|aadhaar)\s*[:=]\s*["']?[^\s,;}"']+["']?/gi,
      REDACTED,
    )
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, REDACTED)
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, REDACTED)
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, REDACTED)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, REDACTED)
    .replace(/\b\d{7,}\b/g, REDACTED)
    .replace(/https?:\/\/[^\s"'<>]+/gi, maskUrlPath);
}

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED;
  if (typeof value === "string") return scrubText(value);
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        isSensitive(key) ? REDACTED : scrubValue(entry, depth + 1),
      ]),
    );
  return value;
}

type ScrubbableEvent = {
  user?: unknown;
  request?: { [key: string]: unknown; url?: string };
  message?: string;
  exception?: { values?: Array<{ [key: string]: unknown; value?: string }> };
  stacktrace?: unknown;
  transaction?: string;
  extra?: unknown;
  contexts?: unknown;
  tags?: Record<string, string | number | boolean | undefined>;
  breadcrumbs?: Array<{ message?: string; data?: Record<string, unknown> }>;
};

export function scrubEvent(event: ScrubbableEvent): ScrubbableEvent {
  delete event.user;
  if (event.request) {
    for (const key of ["data", "cookies", "query_string", "headers", "env"])
      delete event.request[key];
    if (event.request.url) event.request.url = scrubUrl(event.request.url);
  }
  if (event.message) event.message = scrubText(event.message);
  if (event.exception?.values)
    event.exception.values = event.exception.values.map((item) => ({
      ...item,
      ...(item.value ? { value: scrubText(item.value) } : {}),
      ...(item.stacktrace ? { stacktrace: scrubValue(item.stacktrace) } : {}),
    }));
  if (event.stacktrace) event.stacktrace = scrubValue(event.stacktrace);
  if (event.transaction) event.transaction = scrubText(event.transaction);
  if (event.extra) event.extra = scrubValue(event.extra);
  if (event.contexts) event.contexts = scrubValue(event.contexts);
  if (event.tags)
    event.tags = Object.fromEntries(
      Object.entries(event.tags).map(([key, value]) => [
        key,
        isSensitive(key) ? REDACTED : typeof value === "string" ? scrubText(value) : value,
      ]),
    );
  if (event.breadcrumbs)
    event.breadcrumbs = event.breadcrumbs.map((crumb) => {
      const next = { ...crumb };
      if (next.message) next.message = scrubText(next.message);
      if (next.data)
        next.data = Object.fromEntries(
          Object.entries(next.data).flatMap(([key, value]) => {
            if (isSensitive(key)) return [];
            return [
              [
                key,
                key === "url" && typeof value === "string" ? scrubUrl(value) : scrubValue(value),
              ],
            ];
          }),
        );
      return next;
    });
  return event;
}

export function scrubUrl(value: string) {
  return scrubText(maskUrlPath(value));
}

let sentry: typeof import("./sentry-client") | undefined;
const reported = new WeakSet<object>();
let activeRemote: string | undefined;

export function setActiveRemote(name?: string) {
  activeRemote = name;
}

export async function initializeObservability(config: AppConfig) {
  if (!config.sentryDsn) return;
  sentry = await import("./sentry-client");
  sentry.init({
    dsn: config.sentryDsn,
    environment: config.sentryEnvironment,
    release: config.releaseId,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: (event) => scrubEvent(event as unknown as ScrubbableEvent) as typeof event,
    beforeBreadcrumb: (breadcrumb) =>
      scrubEvent({ breadcrumbs: [breadcrumb] }).breadcrumbs?.[0] ?? null,
  });
}

export function reportError(error: unknown, referenceId?: string, remoteName = activeRemote) {
  const err = error instanceof Error ? error : new Error("Unhandled browser error");
  if (reported.has(err)) return;
  reported.add(err);
  if (sentry) {
    sentry.withScope((scope) => {
      for (const key of ["requestId", "code", "reason"] as const) {
        const value = error && typeof error === "object" ? Reflect.get(error, key) : undefined;
        if (typeof value === "string") scope.setTag(key, value);
      }
      if (remoteName) scope.setTag("remote", remoteName);
      if (referenceId) scope.setTag("referenceId", referenceId);
      sentry!.captureException(err);
    });
  } else if (process.env.NODE_ENV === "development") {
    console.error("Unhandled browser error", scrubText(err.message));
  }
}

export function installGlobalErrorHandlers() {
  const onError = (event: ErrorEvent) => reportError(event.error ?? new Error(event.message));
  const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
