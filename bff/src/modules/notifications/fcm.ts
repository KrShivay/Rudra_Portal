import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Config } from "../../platform/config.js";
import { ConfigurationError } from "../../platform/config.js";
import type { PushJob, PushSender } from "./push.js";

type SecurityEvent = PushJob["event"];

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const TOKEN_REFRESH_BUFFER_MS = 60_000;
const MAX_RETRY_AFTER_MS = 10_000;

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export class PushTokenInvalidError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`Push token rejected by FCM (${code})`);
    this.name = "PushTokenInvalidError";
    this.code = code;
  }
}

export class PushTransientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterMs?: number;
  constructor(status: number, code?: string, retryAfterMs?: number) {
    super(`FCM transient error (${status}${code ? `: ${code}` : ""})`);
    this.name = "PushTransientError";
    this.status = status;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface FcmSenderOptions {
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  maxTransientRetries?: number;
  baseBackoffMs?: number;
  credentials?: ServiceAccountCredentials;
}

const securityAlertCopy: Record<SecurityEvent, { title: string; body: string }> = {
  new_device_login: {
    title: "New device sign-in",
    body: "Your account was signed in from a new device. If this was not you, contact support immediately.",
  },
  wrong_password: {
    title: "Failed password attempt",
    body: "A failed password attempt was detected on your account.",
  },
  wrong_pin: {
    title: "Failed PIN attempt",
    body: "A failed PIN attempt was detected on your account.",
  },
  wrong_tpin: {
    title: "Failed TPIN attempt",
    body: "A failed TPIN attempt was detected on your account.",
  },
  wrong_otp: {
    title: "Failed OTP attempt",
    body: "A failed OTP attempt was detected on your account.",
  },
  factor_locked: {
    title: "Account security lock",
    body: "A security factor on your account has been locked after repeated failed attempts.",
  },
  password_reset: {
    title: "Password reset",
    body: "Your account password was reset. If this was not you, contact support immediately.",
  },
  tpin_changed: {
    title: "TPIN changed",
    body: "Your account TPIN was changed. If this was not you, contact support immediately.",
  },
  session_replaced: {
    title: "Session signed out",
    body: "An earlier session on your account was signed out because you signed in on another device. If this was not you, contact support immediately.",
  },
};

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function loadServiceAccountCredentials(filePath: string): ServiceAccountCredentials {
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch {
    throw new ConfigurationError(
      ["FCM_SERVICE_ACCOUNT_FILE"],
      "service account file is not readable",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ConfigurationError(["FCM_SERVICE_ACCOUNT_FILE"], "invalid service account JSON");
  }
  const sa = parsed as Record<string, unknown> | null;
  if (
    !sa ||
    typeof sa !== "object" ||
    typeof sa.client_email !== "string" ||
    !sa.client_email.trim() ||
    typeof sa.private_key !== "string" ||
    !sa.private_key.trim()
  ) {
    throw new ConfigurationError(
      ["FCM_SERVICE_ACCOUNT_FILE"],
      "service account JSON must include client_email and private_key",
    );
  }
  return {
    client_email: sa.client_email,
    private_key: sa.private_key,
    token_uri: typeof sa.token_uri === "string" && sa.token_uri ? sa.token_uri : DEFAULT_TOKEN_URI,
  };
}

function createServiceAccountJwt(
  credentials: ServiceAccountCredentials,
  nowSeconds: number,
  tokenUri: string,
): string {
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: credentials.client_email,
      scope: FCM_SCOPE,
      aud: tokenUri,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const unsigned = `${header}.${claims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(credentials.private_key).toString("base64url");
  return `${unsigned}.${signature}`;
}

function parseRetryAfterMs(header: string | null, nowMs: number): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    return Math.min(Number(trimmed) * 1000, MAX_RETRY_AFTER_MS);
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.min(Math.max(0, timestamp - nowMs), MAX_RETRY_AFTER_MS);
  }
  return undefined;
}

function extractFcmError(body: unknown): { fcmCode?: string; status?: string } {
  if (!body || typeof body !== "object") return {};
  const err = (body as { error?: unknown }).error;
  if (!err || typeof err !== "object") return {};
  const status =
    typeof (err as { status?: unknown }).status === "string"
      ? (err as { status: string }).status
      : undefined;
  const details = (err as { details?: unknown }).details;
  let fcmCode: string | undefined;
  if (Array.isArray(details)) {
    for (const entry of details) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as { errorCode?: unknown }).errorCode === "string"
      ) {
        fcmCode = (entry as { errorCode: string }).errorCode;
        break;
      }
    }
  }
  return { fcmCode, status };
}

export function buildFcmMessage(
  token: string,
  event: SecurityEvent,
  platform?: string,
): { message: Record<string, unknown> } {
  const copy = securityAlertCopy[event];
  const message: Record<string, unknown> = {
    token,
    notification: {
      title: copy.title,
      body: copy.body,
    },
    data: {
      event,
    },
  };
  if (platform === "web") {
    message.webpush = {
      headers: { Urgency: "high" },
    };
  } else if (platform === "android") {
    message.android = {
      priority: "HIGH",
    };
  }
  return { message };
}

export function fcmPushSender(config: Config, options: FcmSenderOptions = {}): PushSender {
  if (config.PUSH_TRANSPORT !== "fcm") {
    throw new ConfigurationError(["PUSH_TRANSPORT"], "FCM sender requires PUSH_TRANSPORT=fcm");
  }
  if (!config.FCM_PROJECT_ID) {
    throw new ConfigurationError(["FCM_PROJECT_ID"], "required for FCM");
  }
  if (!options.credentials && !config.FCM_SERVICE_ACCOUNT_FILE) {
    throw new ConfigurationError(["FCM_SERVICE_ACCOUNT_FILE"], "required for FCM");
  }

  const credentials =
    options.credentials ?? loadServiceAccountCredentials(config.FCM_SERVICE_ACCOUNT_FILE!);
  const projectId = config.FCM_PROJECT_ID;
  const tokenUri = credentials.token_uri ?? DEFAULT_TOKEN_URI;
  const sendUrl = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  const fetchFn = options.fetch ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const maxTransientRetries = options.maxTransientRetries ?? 2;
  const baseBackoffMs = options.baseBackoffMs ?? 500;

  let cachedToken: { value: string; expiresAtMs: number } | null = null;
  let pendingToken: Promise<string> | null = null;

  async function fetchAccessToken(): Promise<string> {
    const nowMs = now();
    const jwt = createServiceAccountJwt(credentials, Math.floor(nowMs / 1000), tokenUri);
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    });
    const response = await fetchFn(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!response.ok) {
      throw new Error(`FCM OAuth2 token exchange failed with status ${response.status}`);
    }
    const data = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== "string" || !data.access_token) {
      throw new Error("FCM OAuth2 token exchange returned no access_token");
    }
    const expiresInSec =
      typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3600;
    const refreshAtMs = nowMs + Math.max(0, expiresInSec * 1000 - TOKEN_REFRESH_BUFFER_MS);
    cachedToken = { value: data.access_token, expiresAtMs: refreshAtMs };
    return data.access_token;
  }

  async function getAccessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && cachedToken && now() < cachedToken.expiresAtMs) {
      return cachedToken.value;
    }
    if (forceRefresh) {
      cachedToken = null;
    }
    if (!pendingToken) {
      pendingToken = fetchAccessToken().finally(() => {
        pendingToken = null;
      });
    }
    return pendingToken;
  }

  async function sendOnce(
    token: string,
    event: SecurityEvent,
    platform?: string,
    forceRefresh = false,
  ) {
    const accessToken = await getAccessToken(forceRefresh);
    const response = await fetchFn(sendUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildFcmMessage(token, event, platform)),
    });
    if (response.ok) return;

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const { fcmCode, status } = extractFcmError(body);
    const code = fcmCode ?? status;

    if (response.status === 401 && !forceRefresh) {
      return sendOnce(token, event, platform, true);
    }
    if (
      code === "UNREGISTERED" ||
      code === "INVALID_ARGUMENT" ||
      (response.status === 404 && status === "NOT_FOUND")
    ) {
      throw new PushTokenInvalidError(code ?? "UNREGISTERED");
    }
    if (
      code === "QUOTA_EXCEEDED" ||
      code === "UNAVAILABLE" ||
      code === "INTERNAL" ||
      response.status === 429 ||
      response.status >= 500
    ) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"), now());
      throw new PushTransientError(response.status, code, retryAfterMs);
    }
    throw new Error(`FCM send failed with status ${response.status}${code ? ` (${code})` : ""}`);
  }

  return {
    async send(token, event, platform) {
      for (let attempt = 0; ; attempt++) {
        try {
          await sendOnce(token, event, platform);
          return;
        } catch (error) {
          if (error instanceof PushTransientError && attempt < maxTransientRetries) {
            const delayMs = error.retryAfterMs ?? baseBackoffMs * 2 ** attempt;
            await sleep(delayMs);
            continue;
          }
          throw error;
        }
      }
    },
  };
}
