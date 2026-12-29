import { and, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Redis } from "ioredis";
import type { Config } from "../config.js";
import type { Database } from "../db.js";
import { agentIntegrityExemptions, auditLog, idempotencyKeys } from "../db-schema.js";
import { ApplicationError } from "../errors.js";
import { normalizeIdempotencyKey } from "../idempotency.js";
import { getRequestGeo } from "../request-geo.js";
import { GoogleIntegrityVerifier } from "./google.js";
import { computeRequestHash, constantTimeEqual, EMPTY_SHA256_HEX, sha256Hex } from "./hash.js";
import { OffIntegrityVerifier } from "./off.js";
import { getRawBodySha256, getRequestAgentId, setRequestIntegrity } from "./request-checks.js";
import type { SecuritySettingsStore } from "./settings.js";
import { SimulatedIntegrityVerifier } from "./simulated.js";
import type { IntegrityAuditRecord, IntegrityVerdict } from "./types.js";
import {
  IntegrityTokenInvalidError,
  IntegrityUnavailableError,
  type IntegrityVerifier,
} from "./verifier.js";

const MAX_TOKEN_LENGTH = 8192;
const REPLAY_TTL_SECONDS = 3600;
const CLOCK_SKEW_MS = 10_000;

function normalizeCertDigest(digest: string): string {
  const trimmed = digest.trim();
  if (/^[a-fA-F0-9]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex").toString("base64url");
  }
  return trimmed.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function createIntegrityVerifier(config: Config): IntegrityVerifier {
  if (config.INTEGRITY_MODE === "off") return new OffIntegrityVerifier();
  if (config.INTEGRITY_MODE === "simulated") {
    return new SimulatedIntegrityVerifier(config.INTEGRITY_SIM_KEY);
  }
  return new GoogleIntegrityVerifier({
    packageName: config.INTEGRITY_PACKAGE_NAME,
    serviceAccountJson: config.INTEGRITY_GOOGLE_SA_JSON,
  });
}

export interface PolicyEvaluationInput {
  expectedPackageName: string;
  allowedCertDigests: string[];
  expectedRequestHash: string;
  maxAgeSeconds: number;
  requireStrong: boolean;
  requireLicensed: boolean;
  isProduction: boolean;
  nowMs?: number;
}

function policyFailureError(reason: PolicyFailureReason): ApplicationError {
  switch (reason) {
    case "INTEGRITY_TESTING_RESPONSE":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_TESTING_RESPONSE" },
      );
    case "INTEGRITY_PACKAGE_MISMATCH":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_PACKAGE_MISMATCH" },
      );
    case "INTEGRITY_APP_UNRECOGNIZED":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_APP_UNRECOGNIZED" },
      );
    case "INTEGRITY_CERT_MISMATCH":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_CERT_MISMATCH" },
      );
    case "INTEGRITY_DEVICE_UNTRUSTED":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_DEVICE_UNTRUSTED" },
      );
    case "INTEGRITY_UNLICENSED":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_UNLICENSED" },
      );
    case "INTEGRITY_REQUEST_HASH_MISMATCH":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_REQUEST_HASH_MISMATCH" },
      );
    case "INTEGRITY_TOKEN_STALE":
      return new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_TOKEN_STALE" },
      );
  }
}

type PolicyFailureReason =
  | "INTEGRITY_TESTING_RESPONSE"
  | "INTEGRITY_PACKAGE_MISMATCH"
  | "INTEGRITY_APP_UNRECOGNIZED"
  | "INTEGRITY_CERT_MISMATCH"
  | "INTEGRITY_DEVICE_UNTRUSTED"
  | "INTEGRITY_UNLICENSED"
  | "INTEGRITY_REQUEST_HASH_MISMATCH"
  | "INTEGRITY_TOKEN_STALE";

export type PolicyResult =
  | { ok: true; matchedCertDigest?: string }
  | { ok: false; reason: PolicyFailureReason; requestHashMatch: boolean };

export function evaluateIntegrityPolicy(
  verdict: IntegrityVerdict,
  input: PolicyEvaluationInput,
): PolicyResult {
  const nowMs = input.nowMs ?? Date.now();
  const requestHashMatch = constantTimeEqual(verdict.requestHash, input.expectedRequestHash);

  if (input.isProduction && verdict.testing) {
    return { ok: false, reason: "INTEGRITY_TESTING_RESPONSE", requestHashMatch };
  }
  if (verdict.packageName !== input.expectedPackageName) {
    return { ok: false, reason: "INTEGRITY_PACKAGE_MISMATCH", requestHashMatch };
  }
  if (verdict.appRecognition !== "PLAY_RECOGNIZED") {
    return { ok: false, reason: "INTEGRITY_APP_UNRECOGNIZED", requestHashMatch };
  }
  const normalizedAllowed = new Set(input.allowedCertDigests.map(normalizeCertDigest));
  const matchedCertDigest = verdict.certDigests
    .map(normalizeCertDigest)
    .find((digest) => normalizedAllowed.has(digest));
  if (!matchedCertDigest) {
    return { ok: false, reason: "INTEGRITY_CERT_MISMATCH", requestHashMatch };
  }
  if (!verdict.deviceLabels.includes("MEETS_DEVICE_INTEGRITY")) {
    return { ok: false, reason: "INTEGRITY_DEVICE_UNTRUSTED", requestHashMatch };
  }
  if (input.requireStrong && !verdict.deviceLabels.includes("MEETS_STRONG_INTEGRITY")) {
    return { ok: false, reason: "INTEGRITY_DEVICE_UNTRUSTED", requestHashMatch };
  }
  if (input.requireLicensed && verdict.licensing === "UNLICENSED") {
    return { ok: false, reason: "INTEGRITY_UNLICENSED", requestHashMatch };
  }
  if (!requestHashMatch) {
    return { ok: false, reason: "INTEGRITY_REQUEST_HASH_MISMATCH", requestHashMatch };
  }
  const ageMs = nowMs - verdict.timestampMs;
  if (ageMs < -CLOCK_SKEW_MS || ageMs > input.maxAgeSeconds * 1000) {
    return { ok: false, reason: "INTEGRITY_TOKEN_STALE", requestHashMatch };
  }
  return { ok: true, matchedCertDigest };
}

function verdictToAudit(
  verdict: IntegrityVerdict,
  mode: IntegrityAuditRecord["mode"],
  enforcement: IntegrityAuditRecord["enforcement"],
  result: IntegrityAuditRecord["result"],
  extra?: Partial<IntegrityAuditRecord>,
): IntegrityAuditRecord {
  return {
    result,
    mode,
    enforcement,
    packageName: verdict.packageName,
    appRecognition: verdict.appRecognition,
    versionCode: verdict.versionCode,
    deviceLabels: verdict.deviceLabels,
    licensing: verdict.licensing,
    deviceActivityLevel: verdict.deviceActivityLevel,
    appAccessRisk: verdict.appAccessRisk,
    playProtect: verdict.playProtect,
    tokenTimestampMs: verdict.timestampMs,
    ...extra,
  };
}

async function recordIntegrityAuditFailure(
  db: Database["db"] | undefined,
  request: FastifyRequest,
  agentId: string | undefined,
  operation: string,
  record: IntegrityAuditRecord,
) {
  if (!db) return;
  try {
    await db.insert(auditLog).values({
      actorId: agentId ?? null,
      action: "money.integrity_rejected",
      target: operation,
      ip: request.ip,
      requestId: request.id,
      geo: getRequestGeo() ?? null,
      meta: { integrity: record },
    });
  } catch {
    // Best-effort audit on rejection.
  }
}

export function createIntegrityEnforcer(deps: {
  config: Config;
  db: Database["db"] | undefined;
  redis: Pick<Redis, "set">;
  verifier: IntegrityVerifier;
  settingsStore: SecuritySettingsStore;
}): preHandlerHookHandler {
  const allowedCertDigests = deps.config.INTEGRITY_CERT_SHA256.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (deps.config.INTEGRITY_MODE === "simulated" && allowedCertDigests.length === 0) {
    allowedCertDigests.push("dev-cert-digest");
  }

  return async (request) => {
    const operation = request.routeOptions.schema?.operationId ?? request.routeOptions.url ?? "";
    const settings = await deps.settingsStore.get();
    const enforcement = settings.integrityEnforcement;

    if (enforcement === "off" || deps.verifier.mode === "off") {
      setRequestIntegrity({
        result: "skipped",
        mode: deps.verifier.mode,
        enforcement,
      });
      return;
    }

    const throwUnavailable = () => {
      throw new ApplicationError(
        503,
        "INTEGRITY_UNAVAILABLE",
        "We could not verify this device right now. Please try again in a few minutes.",
        { reason: "INTEGRITY_GOOGLE_UNAVAILABLE" },
      );
    };

    const rawIdempotencyKey =
      typeof request.headers["idempotency-key"] === "string"
        ? request.headers["idempotency-key"].trim()
        : "";
    const agentId =
      (request as FastifyRequest & { appSession?: { agentId: string } }).appSession?.agentId ??
      getRequestAgentId();
    if (agentId && deps.db && rawIdempotencyKey) {
      const normalizedKey = normalizeIdempotencyKey(rawIdempotencyKey);
      const keys =
        normalizedKey === rawIdempotencyKey
          ? [rawIdempotencyKey]
          : [rawIdempotencyKey, normalizedKey];
      try {
        const [completed] = await deps.db
          .select({ key: idempotencyKeys.key })
          .from(idempotencyKeys)
          .where(
            and(
              eq(idempotencyKeys.agentId, agentId),
              inArray(idempotencyKeys.key, keys),
              isNotNull(idempotencyKeys.responseEnc),
              gt(idempotencyKeys.expiresAt, new Date()),
            ),
          )
          .limit(1);
        if (completed) {
          setRequestIntegrity({
            result: "skipped",
            mode: deps.verifier.mode,
            enforcement,
            reason: "IDEMPOTENT_REPLAY",
          });
          return;
        }
      } catch {
        // On lookup error, continue with normal integrity verification.
      }
    }

    if (agentId && deps.db) {
      try {
        const now = new Date();
        const [exemption] = await deps.db
          .select({
            reason: agentIntegrityExemptions.reason,
            grantedByEmail: agentIntegrityExemptions.grantedByEmail,
          })
          .from(agentIntegrityExemptions)
          .where(
            and(
              eq(agentIntegrityExemptions.agentId, agentId),
              isNull(agentIntegrityExemptions.revokedAt),
              or(
                isNull(agentIntegrityExemptions.expiresAt),
                gt(agentIntegrityExemptions.expiresAt, now),
              ),
            ),
          );
        if (exemption) {
          setRequestIntegrity({
            result: "bypassed",
            mode: deps.verifier.mode,
            enforcement,
            by: exemption.grantedByEmail,
            reason: exemption.reason,
          });
          return;
        }
      } catch {
        const record: IntegrityAuditRecord = {
          result: "unavailable",
          mode: deps.verifier.mode,
          enforcement,
          reason: "EXEMPTION_LOOKUP_FAILED",
        };
        setRequestIntegrity(record);
        if (enforcement === "enforce") {
          await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
          throwUnavailable();
        }
        return;
      }
    }

    const rawHeader = request.headers["x-integrity"];
    const header = typeof rawHeader === "string" ? rawHeader.trim() : "";

    if (!header) {
      const record: IntegrityAuditRecord = {
        result: "fail",
        mode: deps.verifier.mode,
        enforcement,
        reason: "REQUEST_INTEGRITY_MISSING",
      };
      setRequestIntegrity(record);
      if (enforcement === "enforce") {
        await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
        throw new ApplicationError(
          428,
          "INTEGRITY_REQUIRED",
          "Verify this device and try the transaction again.",
          { reason: "REQUEST_INTEGRITY_MISSING" },
        );
      }
      return;
    }

    if (header.startsWith("unavailable;")) {
      const clientReason =
        header.slice("unavailable;".length).trim().slice(0, 64) || "CLIENT_UNAVAILABLE";
      const record: IntegrityAuditRecord = {
        result: "unavailable",
        mode: deps.verifier.mode,
        enforcement,
        reason: clientReason,
      };
      setRequestIntegrity(record);
      if (enforcement === "enforce") {
        await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
        throwUnavailable();
      }
      return;
    }

    const throwTokenInvalid = () => {
      throw new ApplicationError(
        403,
        "INTEGRITY_FAILED",
        "This device or app could not be verified.",
        { reason: "INTEGRITY_TOKEN_INVALID" },
      );
    };

    if (header.length > MAX_TOKEN_LENGTH) {
      const record: IntegrityAuditRecord = {
        result: "fail",
        mode: deps.verifier.mode,
        enforcement,
        reason: "INTEGRITY_TOKEN_INVALID",
      };
      setRequestIntegrity(record);
      if (enforcement === "enforce") {
        await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
        throwTokenInvalid();
      }
      return;
    }

    const idempotencyKey =
      typeof request.headers["idempotency-key"] === "string"
        ? request.headers["idempotency-key"]
        : "";
    const xGeo = typeof request.headers["x-geo"] === "string" ? request.headers["x-geo"] : "";
    const path = request.url.split("?")[0] ?? request.url;
    const bodySha256Hex = getRawBodySha256(request) ?? EMPTY_SHA256_HEX;
    const expectedRequestHash = computeRequestHash({
      method: request.method,
      path,
      idempotencyKey,
      bodySha256Hex,
      xGeo,
    });

    const tokenHash = sha256Hex(header);
    let replayClaimed: string | null;
    try {
      replayClaimed = await deps.redis.set(
        `integrity:used:${tokenHash}`,
        idempotencyKey || "none",
        "EX",
        REPLAY_TTL_SECONDS,
        "NX",
      );
    } catch {
      const record: IntegrityAuditRecord = {
        result: "unavailable",
        mode: deps.verifier.mode,
        enforcement,
        reason: "INTEGRITY_REPLAY_STORE_UNAVAILABLE",
      };
      setRequestIntegrity(record);
      if (enforcement === "enforce") {
        await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
        throwUnavailable();
      }
      return;
    }
    if (replayClaimed === null) {
      const record: IntegrityAuditRecord = {
        result: "fail",
        mode: deps.verifier.mode,
        enforcement,
        reason: "INTEGRITY_TOKEN_REPLAYED",
      };
      setRequestIntegrity(record);
      if (enforcement === "enforce") {
        await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
        throw new ApplicationError(
          403,
          "INTEGRITY_FAILED",
          "This device or app could not be verified.",
          { reason: "INTEGRITY_TOKEN_REPLAYED" },
        );
      }
      return;
    }

    let verdict: IntegrityVerdict;
    try {
      verdict = await deps.verifier.verify({ token: header, expectedRequestHash });
    } catch (error) {
      if (error instanceof IntegrityUnavailableError) {
        const record: IntegrityAuditRecord = {
          result: "unavailable",
          mode: deps.verifier.mode,
          enforcement,
          reason: error.reason,
        };
        setRequestIntegrity(record);
        if (enforcement === "enforce") {
          await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
          throwUnavailable();
        }
        return;
      }
      if (error instanceof IntegrityTokenInvalidError) {
        const record: IntegrityAuditRecord = {
          result: "fail",
          mode: deps.verifier.mode,
          enforcement,
          reason: "INTEGRITY_TOKEN_INVALID",
        };
        setRequestIntegrity(record);
        if (enforcement === "enforce") {
          await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
          throwTokenInvalid();
        }
        return;
      }
      throw error;
    }

    const evaluation = evaluateIntegrityPolicy(verdict, {
      expectedPackageName: deps.config.INTEGRITY_PACKAGE_NAME,
      allowedCertDigests,
      expectedRequestHash,
      maxAgeSeconds: deps.config.INTEGRITY_MAX_AGE_SECONDS,
      requireStrong: deps.config.INTEGRITY_REQUIRE_STRONG,
      requireLicensed: settings.integrityRequireLicensed,
      isProduction: deps.config.DEPLOY_ENV === "production",
    });

    if (!evaluation.ok) {
      const record = verdictToAudit(verdict, deps.verifier.mode, enforcement, "fail", {
        reason: evaluation.reason,
        requestHashMatch: evaluation.requestHashMatch,
      });
      setRequestIntegrity(record);
      if (enforcement === "enforce") {
        await recordIntegrityAuditFailure(deps.db, request, agentId, operation, record);
        throw policyFailureError(evaluation.reason);
      }
      return;
    }

    const record = verdictToAudit(verdict, deps.verifier.mode, enforcement, "pass", {
      certDigest: evaluation.matchedCertDigest,
      requestHashMatch: true,
    });
    setRequestIntegrity(record);
  };
}
