import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { z } from "zod";
import { verifiedKycDocumentBytes } from "../../core/kyc-document.js";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  agentKycRecordSchema,
  agentKycSchema,
  kycBiometricSchema,
  kycDocumentContentTypes,
  kycDocumentIdSchema,
  type KycDocumentFile,
  kycOtpResendSchema,
  kycOtpStartSchema,
  kycOtpVerifySchema,
  kycSessionSchema,
  partnerKycPageSchema,
  partnerKycQuerySchema,
} from "../../core/contract/kyc.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";
import { supportFromConfig } from "../onboarding/flow.js";
import { supportSchema } from "../onboarding/schemas.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const documentErrors = { 502: problemSchema, ...errors };
// Safe messages per Core code. Anything else collapses to a generic rejection.
const coreMessages = new Map([
  ["KYC_AADHAAR_INVALID", "The Aadhaar number was not found. Check it and try again"],
  ["KYC_ALREADY_VERIFIED", "KYC is already verified"],
  ["KYC_SESSION_NOT_FOUND", "The eKYC session was not found. Start again"],
  ["KYC_SESSION_STATE", "That step is not available for this eKYC session"],
  ["KYC_OTP_INVALID", "The OTP is not correct"],
  ["KYC_OTP_EXPIRED", "The OTP has expired. Request a new one"],
  ["KYC_OTP_LIMIT", "OTP limit reached. Start again later"],
  ["KYC_OTP_COOLDOWN", "Wait a moment before requesting another OTP"],
  ["KYC_BIOMETRIC_MISMATCH", "The fingerprint did not match. Capture it again"],
  ["KYC_DEVICE_NOT_REGISTERED", "This biometric device is not registered. Use a registered device"],
  ["KYC_PARTNER_NOT_ALLOWED", "Partner KYC is not available for this account"],
  ["KYC_RECORD_NOT_FOUND", "The KYC record was not found"],
  ["KYC_DOCUMENT_NOT_FOUND", "The document was not found"],
]);
const rate = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;
const lockTtlMs = 30_000;
// Per agent and window (seconds). OTP sends, OTP checks and biometric submits are the abusable ones.
const limits = {
  read: { max: 120, window: 60 },
  otpSend: { max: 5, window: 600 },
  otpVerify: { max: 10, window: 600 },
  biometric: { max: 5, window: 600 },
} as const;
type Bucket = keyof typeof limits;

const fileExtensions = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
const badDocument = () =>
  new ApplicationError(502, "UPSTREAM_INVALID", "The document could not be loaded", {
    reason: "KYC_DOCUMENT_PAYLOAD_INVALID",
  });
// Decode and check a Core document. Never log the bytes or the Core filename.
function decodeKycDocument(file: KycDocumentFile) {
  const data = verifiedKycDocumentBytes(file);
  if (!data) throw badDocument();
  const base = file.filename
    .replace(/\.[^.]*$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .slice(0, 60);
  return {
    data,
    contentType: file.contentType,
    filename: `${base || "document"}.${fileExtensions[file.contentType]}`,
  };
}
const documentResponse = {
  swaggerTransform: (input: unknown) => {
    const result = jsonSchemaTransform(input as Parameters<typeof jsonSchemaTransform>[0]);
    return {
      ...result,
      schema: {
        ...result.schema,
        response: {
          ...(result.schema.response as object),
          200: {
            description: "The document file with its own content type",
            headers: {
              "Content-Disposition": { type: "string" },
              "X-Content-Type-Options": { type: "string", enum: ["nosniff"] },
            },
            content: Object.fromEntries(
              kycDocumentContentTypes.map((type) => [
                type,
                { schema: { type: "string", format: "binary" } },
              ]),
            ),
          },
        },
      },
    };
  },
};
const documentParams = z.object({ documentId: kycDocumentIdSchema });
const partnerParams = z.object({ id: z.uuid() });
const partnerDocumentParams = partnerParams.extend({ documentId: kycDocumentIdSchema });

const context = (r: FastifyRequest) => ({
  requestId: r.id,
  ...(typeof r.headers.traceparent === "string" ? { traceparent: r.headers.traceparent } : {}),
});

type Reply = { header: (name: string, value: string) => unknown };

async function coreKycCall<T>(load: () => Promise<T>, reply?: Reply): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (
      reply &&
      (error instanceof CoreProblemError || error instanceof CoreUnavailableError) &&
      error.retryAfterSeconds !== undefined
    )
      reply.header("Retry-After", String(error.retryAfterSeconds));
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "KYC_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "KYC_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_KYC_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

export async function registerKycRoutes(
  app: FastifyInstance,
  deps: {
    core: Pick<
      CoreClient,
      | "getAgentKyc"
      | "startAgentKycOtp"
      | "resendAgentKycOtp"
      | "verifyAgentKycOtp"
      | "submitAgentKycBiometric"
      | "listPartnerKyc"
      | "getAgentKycRecord"
      | "getAgentKycDocument"
      | "getPartnerKycRecord"
      | "getPartnerKycDocument"
    >;
    database: Database;
    redis: Redis;
    factors: Pick<ReturnType<typeof createFactorService>, "current"> &
      Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
    config?: Pick<Config, "ONBOARDING_SUPPORT_PHONE" | "ONBOARDING_SUPPORT_EMAIL">;
  },
  appSurface = false,
) {
  const { core, redis } = deps;
  const currentFor = resolveCurrentFor(deps.factors.current, deps.factors.currentFor);
  const api = app.withTypeProvider<ZodTypeProvider>();
  const agents = new WeakMap<FastifyRequest, { agentId: string; role: string }>();
  api.addHook("preValidation", async (request) => {
    const { session, profile } = await currentFor(request, true);
    agents.set(request, { agentId: session.agentId, role: profile.role });
  });

  async function throttle(request: FastifyRequest, reply: Reply, bucket: Bucket) {
    const { agentId } = agents.get(request)!;
    const { max, window } = limits[bucket];
    const key = `rl:kyc:${bucket}:${agentId}`;
    const count = Number(await redis.eval(rate, 1, key, window));
    if (count > max) {
      reply.header("Retry-After", String(Math.max(1, await redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "KYC_ROUTE_QUOTA_EXCEEDED",
      });
    }
  }

  // One eKYC call per agent at a time: a second tab or a double click gets a 409 instead of
  // racing the same Core session.
  async function guarded<T>(
    request: FastifyRequest,
    reply: Reply,
    bucket: Bucket,
    action: string,
    run: (agentId: string) => Promise<T>,
    result?: (value: T) => Record<string, string | number | boolean | null>,
  ): Promise<T> {
    const { agentId } = agents.get(request)!;
    await throttle(request, reply, bucket);
    const lock = `kyc:lock:${agentId}`;
    const token = randomUUID();
    if ((await redis.set(lock, token, "PX", lockTtlMs, "NX")) !== "OK") {
      reply.header("Retry-After", "1");
      throw new ApplicationError(409, "REQUEST_IN_PROGRESS", "Request in progress", {
        reason: "KYC_REQUEST_IDEMPOTENCY_LOCK_HELD",
      });
    }
    // Audit rows carry the step and outcome only: never Aadhaar, OTP, PID or the session ref.
    const record = (outcome: string, extra: Record<string, unknown> = {}) =>
      deps.database.db
        .insert(auditLog)
        .values({
          actorId: agentId,
          action,
          ip: request.ip,
          requestId: request.id,
          meta: { outcome, ...extra },
        })
        .catch(() => request.log.warn("KYC audit unavailable"));
    try {
      const value = await run(agentId);
      await record("ok", result?.(value));
      return value;
    } catch (error) {
      await record("failed", {
        code: error instanceof ApplicationError ? error.code : "ERROR",
      });
      throw error;
    } finally {
      if ((await redis.get(lock)) === token) await redis.del(lock);
    }
  }

  api.get(
    "",
    {
      schema: {
        operationId: "getAgentKyc",
        response: { 200: agentKycSchema.extend({ support: supportSchema.optional() }), ...errors },
      },
    },
    async (r, reply) => {
      await throttle(r, reply, "read");
      const kyc = await coreKycCall(
        () => core.getAgentKyc(agents.get(r)!.agentId, context(r)),
        reply,
      );
      const support = deps.config ? supportFromConfig(deps.config) : undefined;
      return support ? { ...kyc, support } : kyc;
    },
  );

  api.post(
    "/otp",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "startAgentKycOtp",
        body: kycOtpStartSchema,
        response: { 200: kycSessionSchema, ...errors },
      },
    },
    (r, reply) =>
      guarded(
        r,
        reply,
        "otpSend",
        "kyc.otp.sent",
        (agentId) => coreKycCall(() => core.startAgentKycOtp(agentId, r.body, context(r)), reply),
        (session) => ({ mode: session.mode }),
      ),
  );

  api.post(
    "/otp/resend",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "resendAgentKycOtp",
        body: kycOtpResendSchema,
        response: { 200: kycSessionSchema, ...errors },
      },
    },
    (r, reply) =>
      guarded(
        r,
        reply,
        "otpSend",
        "kyc.otp.resent",
        (agentId) => coreKycCall(() => core.resendAgentKycOtp(agentId, r.body, context(r)), reply),
        (session) => ({ sendsLeft: session.sendsLeft }),
      ),
  );

  api.post(
    "/otp/verify",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "verifyAgentKycOtp",
        body: kycOtpVerifySchema,
        response: { 200: kycSessionSchema, ...errors },
      },
    },
    (r, reply) =>
      guarded(r, reply, "otpVerify", "kyc.otp.verified", (agentId) =>
        coreKycCall(() => core.verifyAgentKycOtp(agentId, r.body, context(r)), reply),
      ),
  );

  api.post(
    "/biometric",
    {
      bodyLimit: 64 * 1024,
      schema: {
        operationId: "submitAgentKycBiometric",
        body: kycBiometricSchema,
        response: { 200: agentKycSchema, 413: problemSchema, ...errors },
      },
    },
    (r, reply) =>
      guarded(
        r,
        reply,
        "biometric",
        "kyc.biometric.submitted",
        (agentId) =>
          coreKycCall(() => core.submitAgentKycBiometric(agentId, r.body, context(r)), reply),
        (kyc) => ({ status: kyc.status }),
      ),
  );

  if (!appSurface) {
    // Partner KYC is for distributors, who onboard other agents.
    api.get(
      "/partners",
      {
        schema: {
          operationId: "listPartnerKyc",
          querystring: partnerKycQuerySchema,
          response: { 200: partnerKycPageSchema, ...errors },
        },
      },
      async (r, reply) => {
        await throttle(r, reply, "read");
        const { agentId, role } = agents.get(r)!;
        if (role !== "distributor")
          throw new ApplicationError(
            403,
            "KYC_PARTNER_NOT_ALLOWED",
            coreMessages.get("KYC_PARTNER_NOT_ALLOWED")!,
            { reason: "KYC_PARTNER_RECORD_ROLE_REQUIRED" },
          );
        return coreKycCall(() => core.listPartnerKyc(agentId, r.query, context(r)), reply);
      },
    );
  }
  const distributorOnly = (r: FastifyRequest) => {
    const { agentId, role } = agents.get(r)!;
    if (role !== "distributor")
      throw new ApplicationError(
        403,
        "KYC_PARTNER_NOT_ALLOWED",
        coreMessages.get("KYC_PARTNER_NOT_ALLOWED")!,
        { reason: "KYC_PARTNER_DOCUMENT_ROLE_REQUIRED" },
      );
    return agentId;
  };
  // Audit rows say who viewed a document and from which scope: no document id, bytes or values.
  async function sendDocument(
    r: FastifyRequest,
    reply: FastifyReply,
    scope: "own" | "partner",
    load: (agentId: string) => Promise<KycDocumentFile>,
  ) {
    const { agentId } = agents.get(r)!;
    let outcome = "failed";
    try {
      const file = decodeKycDocument(await coreKycCall(() => load(agentId), reply));
      outcome = "ok";
      return await reply
        .type(file.contentType)
        .header("Content-Length", file.data.length)
        .header("Content-Disposition", `inline; filename="${file.filename}"`)
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .send(Readable.from([file.data]));
    } finally {
      await deps.database.db
        .insert(auditLog)
        .values({
          actorId: agentId,
          action: "kyc.document.viewed",
          ip: r.ip,
          requestId: r.id,
          meta: { outcome, scope },
        })
        .catch(() => r.log.warn("KYC audit unavailable"));
    }
  }

  api.get(
    "/record",
    {
      schema: {
        operationId: "getAgentKycRecord",
        response: { 200: agentKycRecordSchema, ...errors },
      },
    },
    async (r, reply) => {
      await throttle(r, reply, "read");
      return coreKycCall(() => core.getAgentKycRecord(agents.get(r)!.agentId, context(r)), reply);
    },
  );

  api.get(
    "/documents/:documentId",
    {
      config: documentResponse,
      schema: {
        operationId: "downloadKycDocument",
        params: documentParams,
        response: { 200: z.unknown(), ...documentErrors },
      },
    },
    async (r, reply) => {
      await throttle(r, reply, "read");
      return sendDocument(r, reply, "own", (agentId) =>
        core.getAgentKycDocument(agentId, r.params.documentId, context(r)),
      );
    },
  );

  if (!appSurface) {
    api.get(
      "/partners/:id/record",
      {
        schema: {
          operationId: "getPartnerKycRecord",
          params: partnerParams,
          response: { 200: agentKycRecordSchema, ...errors },
        },
      },
      async (r, reply) => {
        await throttle(r, reply, "read");
        const agentId = distributorOnly(r);
        return coreKycCall(() => core.getPartnerKycRecord(agentId, r.params.id, context(r)), reply);
      },
    );

    api.get(
      "/partners/:id/documents/:documentId",
      {
        config: documentResponse,
        schema: {
          operationId: "downloadPartnerKycDocument",
          params: partnerDocumentParams,
          response: { 200: z.unknown(), ...documentErrors },
        },
      },
      async (r, reply) => {
        await throttle(r, reply, "read");
        distributorOnly(r);
        return sendDocument(r, reply, "partner", (agentId) =>
          core.getPartnerKycDocument(agentId, r.params.id, r.params.documentId, context(r)),
        );
      },
    );
  }
}
