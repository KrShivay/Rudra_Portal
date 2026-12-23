import { createSign } from "node:crypto";
import type { IntegrityVerdict } from "./types.js";
import {
  IntegrityTokenInvalidError,
  IntegrityUnavailableError,
  type IntegrityVerifier,
} from "./verifier.js";

const PLAY_INTEGRITY_SCOPE = "https://www.googleapis.com/auth/playintegrity";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const DEFAULT_ENDPOINT_BASE = "https://playintegrity.googleapis.com";
const TOKEN_REFRESH_BUFFER_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 5000;

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  token_uri: string;
}

export interface GoogleIntegrityVerifierOptions {
  packageName: string;
  serviceAccountJson?: string;
  endpointBase?: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
}

function parseServiceAccount(rawJson: string): ServiceAccountCredentials | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return undefined;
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
    return undefined;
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
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      iss: credentials.client_email,
      scope: PLAY_INTEGRITY_SCOPE,
      aud: tokenUri,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  ).toString("base64url");
  const unsigned = `${header}.${claims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(credentials.private_key).toString("base64url");
  return `${unsigned}.${signature}`;
}

interface DecodeTokenPayloadExternal {
  requestDetails?: {
    requestPackageName?: string;
    timestampMillis?: string | number;
    requestHash?: string;
  };
  appIntegrity?: {
    appRecognitionVerdict?: string;
    packageName?: string;
    certificateSha256Digest?: string[];
    versionCode?: string | number;
  };
  deviceIntegrity?: {
    deviceRecognitionVerdict?: string[];
    deviceRecall?: unknown;
  };
  accountDetails?: {
    appLicensingVerdict?: string;
  };
  environmentDetails?: {
    playProtectVerdict?: string;
    appAccessRiskVerdict?: {
      appsDetected?: string[];
    };
  };
  deviceAttributes?: {
    sdkVersion?: number;
  };
  testingDetails?: {
    isTestingResponse?: boolean;
  };
  deviceActivity?: {
    deviceActivityLevel?: string;
  };
}

function toVerdict(payload: DecodeTokenPayloadExternal): IntegrityVerdict {
  return {
    requestHash: payload.requestDetails?.requestHash ?? "",
    timestampMs: Number(payload.requestDetails?.timestampMillis ?? 0),
    packageName:
      payload.appIntegrity?.packageName ?? payload.requestDetails?.requestPackageName ?? "",
    appRecognition: payload.appIntegrity?.appRecognitionVerdict ?? "UNKNOWN",
    certDigests: payload.appIntegrity?.certificateSha256Digest ?? [],
    versionCode: String(payload.appIntegrity?.versionCode ?? ""),
    deviceLabels: payload.deviceIntegrity?.deviceRecognitionVerdict ?? [],
    licensing: payload.accountDetails?.appLicensingVerdict ?? "UNKNOWN",
    deviceActivityLevel: payload.deviceActivity?.deviceActivityLevel,
    appAccessRisk: payload.environmentDetails?.appAccessRiskVerdict?.appsDetected,
    playProtect: payload.environmentDetails?.playProtectVerdict,
    testing: Boolean(payload.testingDetails?.isTestingResponse),
  };
}

export class GoogleIntegrityVerifier implements IntegrityVerifier {
  readonly mode = "google" as const;
  private readonly packageName: string;
  private readonly credentials: ServiceAccountCredentials | undefined;
  private readonly credentialsConfigured: boolean;
  private readonly endpointBase: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly now: () => number;
  private cachedToken?: { accessToken: string; expiresAtMs: number };
  private tokenRefreshPromise?: Promise<string>;

  constructor(options: GoogleIntegrityVerifierOptions) {
    this.packageName = options.packageName;
    this.credentialsConfigured = Boolean(options.serviceAccountJson?.trim());
    this.credentials = options.serviceAccountJson
      ? parseServiceAccount(options.serviceAccountJson)
      : undefined;
    this.endpointBase = (options.endpointBase ?? DEFAULT_ENDPOINT_BASE).replace(/\/$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? Date.now;
  }

  private async getAccessToken(credentials: ServiceAccountCredentials): Promise<string> {
    const nowMs = this.now();
    if (this.cachedToken && this.cachedToken.expiresAtMs - TOKEN_REFRESH_BUFFER_MS > nowMs) {
      return this.cachedToken.accessToken;
    }
    if (!this.tokenRefreshPromise) {
      this.tokenRefreshPromise = this.refreshAccessToken(credentials).finally(() => {
        this.tokenRefreshPromise = undefined;
      });
    }
    return this.tokenRefreshPromise;
  }

  private async refreshAccessToken(credentials: ServiceAccountCredentials): Promise<string> {
    const nowMs = this.now();
    let assertion: string;
    try {
      assertion = createServiceAccountJwt(
        credentials,
        Math.floor(nowMs / 1000),
        credentials.token_uri,
      );
    } catch {
      throw new IntegrityUnavailableError("CREDENTIALS_INVALID");
    }
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    });
    let response: Response;
    let json: { access_token?: string; expires_in?: number };
    try {
      response = await this.fetchImpl(credentials.token_uri, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        throw new IntegrityUnavailableError(`GOOGLE_AUTH_HTTP_${response.status}`);
      }
      json = (await response.json()) as { access_token?: string; expires_in?: number };
    } catch (error) {
      if (error instanceof IntegrityUnavailableError) throw error;
      throw new IntegrityUnavailableError("GOOGLE_AUTH_UNAVAILABLE");
    }
    if (!json.access_token) {
      throw new IntegrityUnavailableError("GOOGLE_AUTH_NO_TOKEN");
    }
    const expiresInMs = Number(json.expires_in ?? 3600) * 1000;
    this.cachedToken = { accessToken: json.access_token, expiresAtMs: nowMs + expiresInMs };
    return json.access_token;
  }

  async verify(input: { token: string }): Promise<IntegrityVerdict> {
    if (!this.credentialsConfigured) {
      throw new IntegrityUnavailableError("CREDENTIALS_MISSING");
    }
    if (!this.credentials) {
      throw new IntegrityUnavailableError("CREDENTIALS_INVALID");
    }
    const accessToken = await this.getAccessToken(this.credentials);
    const url = `${this.endpointBase}/v1/${encodeURIComponent(this.packageName)}:decodeIntegrityToken`;
    let lastUnavailableReason = "GOOGLE_UNAVAILABLE";

    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      let data: { tokenPayloadExternal?: DecodeTokenPayloadExternal } | undefined;
      try {
        response = await this.fetchImpl(url, {
          method: "POST",
          headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ integrity_token: input.token }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (response.ok) {
          data = (await response.json()) as {
            tokenPayloadExternal?: DecodeTokenPayloadExternal;
          };
        }
      } catch (error) {
        if (error instanceof SyntaxError) {
          lastUnavailableReason = "GOOGLE_INVALID_RESPONSE";
          continue;
        }
        const isTimeout =
          error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        lastUnavailableReason = isTimeout ? "GOOGLE_TIMEOUT" : "GOOGLE_NETWORK_ERROR";
        continue;
      }

      if (response.ok) {
        if (!data?.tokenPayloadExternal) {
          throw new IntegrityTokenInvalidError();
        }
        return toVerdict(data.tokenPayloadExternal);
      }

      if (response.status === 400) {
        throw new IntegrityTokenInvalidError();
      }
      if (response.status === 401 || response.status === 403) {
        this.cachedToken = undefined;
        throw new IntegrityUnavailableError(`GOOGLE_HTTP_${response.status}`);
      }
      if (response.status === 429) {
        throw new IntegrityUnavailableError("GOOGLE_HTTP_429");
      }
      if (response.status >= 500) {
        lastUnavailableReason = `GOOGLE_HTTP_${response.status}`;
        continue;
      }
      throw new IntegrityUnavailableError(`GOOGLE_HTTP_${response.status}`);
    }

    throw new IntegrityUnavailableError(lastUnavailableReason);
  }
}
