/** @typedef {import("@sentry/node").Breadcrumb} Breadcrumb */
/** @typedef {import("@sentry/node").ErrorEvent} ErrorEvent */
/** @typedef {typeof import("@sentry/node")} SentryModule */

const SENSITIVE_KEYS = new Set([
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

const SAFE_TAG_KEYS = new Set(["requestId", "code", "reason", "route", "service", "release"]);

const REDACTED = "[REDACTED]";

/** @param {string} key */
function normalizeKey(key) {
  return key.toLowerCase().replace(/[-_]/g, "");
}

/** @param {string} key */
function isSensitiveKey(key) {
  if (SAFE_TAG_KEYS.has(key)) return false;
  return SENSITIVE_KEYS.has(normalizeKey(key));
}

/** @param {string} value */
function scrubString(value) {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, `Bearer ${REDACTED}`)
    .replace(/\bapp_[A-Za-z0-9_-]{10,}\b/g, REDACTED)
    .replace(/\b(?:__Host-sid|sid|connect\.sid)=[^;\s]+/gi, REDACTED)
    .replace(
      /\b(?:otp|pin|tpin|password|token|cookie|authorization|aadhaar)\s*[:=]\s*["']?[^\s,;}"']+["']?/gi,
      REDACTED,
    )
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, REDACTED)
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, REDACTED);
}

/**
 * @param {unknown} value
 * @param {number} [depth]
 * @returns {unknown}
 */
function scrubValue(value, depth = 0) {
  if (depth > 8) return REDACTED;
  if (typeof value === "string") return scrubString(value);
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  if (value && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [key, entry] of Object.entries(/** @type {Record<string, unknown>} */ (value))) {
      out[key] = isSensitiveKey(key) ? REDACTED : scrubValue(entry, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * @param {Breadcrumb} breadcrumb
 * @returns {Breadcrumb | null}
 */
function scrubSentryBreadcrumb(breadcrumb) {
  /** @type {Breadcrumb} */
  const next = { ...breadcrumb };
  if (typeof next.message === "string") {
    next.message = scrubString(next.message);
  }
  if (next.data) {
    /** @type {Record<string, unknown>} */
    const cleaned = {};
    for (const [key, entry] of Object.entries(next.data)) {
      if (isSensitiveKey(key)) continue;
      if (key === "url" && typeof entry === "string") {
        cleaned.url = scrubString(entry.split(/[?#]/, 1)[0] ?? "");
        continue;
      }
      cleaned[key] = scrubValue(entry, 1);
    }
    if (Object.keys(cleaned).length > 0) next.data = cleaned;
    else delete next.data;
  }
  return next;
}

/**
 * @param {ErrorEvent} event
 * @returns {ErrorEvent}
 */
export function scrubSentryEvent(event) {
  delete event.user;

  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.query_string;
    delete event.request.headers;
    delete event.request.env;
    if (typeof event.request.url === "string") {
      event.request.url = scrubString(event.request.url.split(/[?#]/, 1)[0] ?? "");
    }
  }

  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs
      .map((item) => scrubSentryBreadcrumb(item))
      .filter((item) => item !== null);
  }

  if (event.extra) {
    event.extra = /** @type {Record<string, unknown>} */ (scrubValue(event.extra));
  }
  if (event.contexts) {
    event.contexts = /** @type {typeof event.contexts} */ (scrubValue(event.contexts));
  }
  if (event.tags) {
    /** @type {Record<string, string | number | boolean>} */
    const scrubbedTags = {};
    for (const [key, value] of Object.entries(event.tags)) {
      if (isSensitiveKey(key)) {
        scrubbedTags[key] = REDACTED;
      } else if (typeof value === "string") {
        scrubbedTags[key] = scrubString(value);
      } else if (value !== undefined) {
        scrubbedTags[key] = /** @type {string | number | boolean} */ (value);
      }
    }
    event.tags = scrubbedTags;
  }
  if (event.message) {
    event.message = scrubString(event.message);
  }
  if (event.exception?.values) {
    event.exception.values = event.exception.values.map((ex) => ({
      ...ex,
      ...(typeof ex.value === "string" ? { value: scrubString(ex.value) } : {}),
    }));
  }

  return event;
}

/** @type {SentryModule | undefined} */
let activeSentry;
/** @type {string | undefined} */
let activeService;
/** @type {string | undefined} */
let activeRelease;

/**
 * The caller passes its own service name and package version; the SDK is only
 * imported when a DSN is set.
 * @param {{
 *   service: string;
 *   version: string;
 *   dsn?: string;
 *   environment?: string;
 *   tracesSampleRate: number;
 *   fastify?: boolean;
 * }} options
 * @returns {Promise<{ close: (timeoutMs?: number) => Promise<boolean> } | undefined>}
 */
export async function initSentry(options) {
  if (!options.dsn) return undefined;
  const Sentry = await import("@sentry/node");
  const release = `${options.service}@${options.version}`;
  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    release,
    tracesSampleRate: options.tracesSampleRate,
    sendDefaultPii: false,
    integrations: options.fastify
      ? [Sentry.fastifyIntegration({ shouldHandleError: () => false })]
      : undefined,
    beforeSend: (event) => scrubSentryEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubSentryBreadcrumb(breadcrumb),
  });
  activeSentry = Sentry;
  activeService = options.service;
  activeRelease = release;
  return {
    close: async (timeoutMs = 2000) => {
      try {
        return await Sentry.close(timeoutMs);
      } finally {
        activeSentry = undefined;
        activeService = undefined;
        activeRelease = undefined;
      }
    },
  };
}

/**
 * @param {unknown} error
 * @param {{ requestId?: string; code?: string; reason?: string; route?: string }} tags
 */
export function reportSentryError(error, tags) {
  if (!activeSentry) return;
  const sentry = activeSentry;
  sentry.withScope((scope) => {
    if (activeService) scope.setTag("service", activeService);
    if (activeRelease) scope.setTag("release", activeRelease);
    if (tags.requestId) scope.setTag("requestId", tags.requestId);
    if (tags.code) scope.setTag("code", tags.code);
    if (tags.reason) scope.setTag("reason", tags.reason);
    if (tags.route) scope.setTag("route", tags.route);
    sentry.captureException(error);
  });
}
