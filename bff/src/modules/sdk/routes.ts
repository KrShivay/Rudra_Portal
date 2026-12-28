import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { dmtIfscInfoSchema, dmtIfscParamsSchema } from "../../core/contract/schemas.js";
import {
  ApplicationError,
  logRequestFailure,
  mapRequestError,
  problemSchema,
} from "../../platform/errors.js";
import { normalizeIdempotencyKey, requestHash } from "../../platform/idempotency.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import { parseGeoHeaderWithMeta } from "../../platform/location.js";
import { seal } from "../../platform/sealed.js";
import { inspectSlip } from "../credit/slip-inspect.js";
import { slipContentTypes } from "../credit/types.js";
import { callCore, coreContext } from "../onboarding/core.js";
import { pincodeParams, pincodeResultSchema } from "../onboarding/schemas.js";
import { evaluateAttendanceGeofence, istDateString, trackingWindow } from "./attendance.js";
import { MAX_SDK_SESSION_TTL_SECONDS, sha256Hex, type createSdkAuth } from "./auth.js";
import type { SdkConfigStore } from "./config-store.js";
import { registerSdkI18nRoutes } from "./i18n/routes.js";
import { createSdkI18nStore, type SdkI18nStore } from "./i18n/store.js";
import type { SdkOptionSource } from "./options.js";
import { SDK_PATHS } from "./paths.js";
import {
  partitionEmployeeTrailPoints,
  withEmployeeAttendanceLock,
  type SdkRepository,
} from "./repository.js";
import { evaluateJourneySubmission, resolveAndValidateSubmissionFiles } from "./submission.js";
import type { SdkDependencies } from "./types.js";

const SDK_FILE_MAX_BYTES = 5 * 1024 * 1024;
const LOOKUP_TTL = { pincode: 24 * 3600, ifsc: 7 * 24 * 3600 };
const TRAIL_MAX_POINTS = 200;
const TRAIL_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

const sdkProblemSchema = problemSchema.extend({
  currentVersion: z.number().int().optional(),
  fields: z.record(z.string(), z.array(z.string())).optional(),
});

const sdkErrors = {
  400: sdkProblemSchema,
  401: sdkProblemSchema,
  403: sdkProblemSchema,
  404: sdkProblemSchema,
  409: sdkProblemSchema,
  413: sdkProblemSchema,
  415: sdkProblemSchema,
  422: sdkProblemSchema,
  429: sdkProblemSchema,
  503: sdkProblemSchema,
} as const;

const partnerSecurity = { security: [{ partnerBasic: [] }] } as const;
const sdkSecurity = { security: [{ sdkBearer: [] }] } as const;

const partnerSessionBody = z.strictObject({
  subject: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[\x20-\x7E]+$/, "Subject must be ASCII"),
  journeys: z.array(z.string().min(1).max(64)).max(50).optional(),
  ttlSeconds: z.number().int().min(60).max(MAX_SDK_SESSION_TTL_SECONDS).optional(),
});

export const partnerSessionResponse = z.object({
  token: z.string(),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().int(),
  expiresAt: z.iso.datetime(),
  tenant: z.string(),
  journeys: z.array(z.string()),
  origins: z.array(z.string()),
});

const textRefSchema = z.object({ key: z.string(), en: z.string() });

const journeySummarySchema = z.object({
  id: z.string(),
  version: z.number().int(),
  title: textRefSchema,
  entry: z.unknown(),
  minSdkVersion: z.string().optional(),
});

const optionsQuerySchema = z.object({
  q: z.string().max(100).optional(),
  parent: z.string().max(100).optional(),
});

const optionsResponseSchema = z.object({
  sourceId: z.string(),
  titleKey: z.string(),
  items: z.array(
    z.object({
      value: z.string(),
      labelKey: z.string(),
      labelEn: z.string(),
      parentValue: z.string().nullable(),
      sort: z.number().int(),
    }),
  ),
});

const fileUploadResponseSchema = z.object({
  fileRef: z.string().uuid(),
  sha256: z.string(),
  mime: z.string(),
  size: z.number().int(),
});

const submissionHeadersSchema = z.object({ "idempotency-key": z.uuid() }).passthrough();

const submissionBodySchema = z.strictObject({
  journeyVersion: z.number().int().positive(),
  values: z.record(z.string(), z.unknown()),
  files: z.record(z.string(), z.array(z.uuid())).optional(),
});

const submissionResponseSchema = z.object({
  reference: z.string(),
  message: z.string(),
});

function hasControlChars(val: string): boolean {
  for (let i = 0; i < val.length; i++) {
    const code = val.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

const invalidFixTime = () =>
  new ApplicationError(422, "SDK_TRAIL_INVALID", "Location point fixTime is invalid", {
    reason: "SDK_LOCATION_FIX_TIME_INVALID",
  });

const trailPointSchema = z.strictObject({
  deviceId: z.string().trim().min(1).max(128),
  seq: z.number().int().nonnegative(),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  accuracyM: z.number().finite().min(0).max(100_000),
  fixTime: z.iso.datetime(),
  provider: z.string().trim().min(1).max(32),
  isMock: z.boolean(),
  address: z
    .string()
    .max(300)
    .refine((val) => !hasControlChars(val), "Address must not contain control characters")
    .nullable()
    .optional(),
});

const trailBodySchema = z.strictObject({
  points: z.array(trailPointSchema).min(1).max(TRAIL_MAX_POINTS),
});

const trailSkippedReasonSchema = z.enum([
  "FUTURE_TIME",
  "TOO_OLD",
  "AFTER_END_TIME",
  "OUTSIDE_PUNCH",
]);

const trailSkippedPointSchema = z.object({
  seq: z.number().int().nonnegative(),
  reason: trailSkippedReasonSchema,
});

const trailResponseSchema = z.object({
  accepted: z.number().int().nonnegative(),
  duplicates: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative().optional(),
  skippedPoints: z.array(trailSkippedPointSchema).optional(),
});

const ATTENDANCE_MAX_GEO_AGE_MS = 120_000;

const attendanceEventBodySchema = z.strictObject({
  eventType: z.enum(["check_in", "check_out"]),
  selfieFileRef: z.uuid(),
  livenessPassed: z.boolean(),
  livenessDetails: z.record(z.string(), z.unknown()).optional(),
  team: z.string().trim().min(1).max(64).optional(),
  deviceInfo: z.record(z.string(), z.unknown()).optional(),
  requestFrom: z.string().trim().max(32).optional(),
  deviceType: z.string().trim().max(32).optional(),
});

const attendanceEventResponseSchema = z.object({
  serverTime: z.iso.datetime().optional(),
  trackingEndsAt: z.iso.datetime().optional(),
  shouldTrack: z.boolean().optional(),
  ok: z.literal(true),
  eventId: z.string().uuid(),
  eventType: z.enum(["check_in", "check_out"]),
  eventDate: z.string(),
  geofenceStatus: z.enum(["not_checked", "inside", "outside_flagged", "outside_rejected"]),
  status: z.enum(["recorded", "corrected", "voided"]),
  duplicate: z.boolean(),
  distanceM: z.number().int().nullable(),
  matchedPointName: z.string().nullable(),
  recordedAt: z.iso.datetime(),
  message: z.string(),
});

export const attendanceSummaryItemSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.enum(["check_in", "check_out"]),
  eventDate: z.string(),
  geofenceStatus: z.enum(["not_checked", "inside", "outside_flagged", "outside_rejected"]),
  status: z.enum(["recorded", "corrected", "voided"]),
  recordedAt: z.iso.datetime(),
});

const attendanceTodayResponseSchema = z.object({
  eventDate: z.string(),
  serverTime: z.iso.datetime(),
  geofenceEnabled: z.boolean(),
  checkIn: attendanceSummaryItemSchema.nullable(),
  checkOut: attendanceSummaryItemSchema.nullable(),
  nextAction: z.enum(["check_in", "check_out", "completed"]),
});

function matchesIfNoneMatch(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  const normalized = etag.replace(/^"|"$/g, "");
  return header.split(",").some((part) => {
    const token = part.trim().replace(/^W\//, "").replace(/^"|"$/g, "");
    return token === "*" || token === normalized;
  });
}

export interface SdkRoutesDeps extends SdkDependencies {
  auth: ReturnType<typeof createSdkAuth>;
  configStore: SdkConfigStore;
  optionSource: SdkOptionSource;
  repository: SdkRepository;
  i18nStore?: SdkI18nStore;
  now?: () => number;
}

export async function registerPartnerSdkRoutes(
  app: FastifyInstance,
  deps: Pick<SdkRoutesDeps, "auth">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.post(
    SDK_PATHS.partnerSessions,
    {
      bodyLimit: 4096,
      schema: {
        operationId: "createPartnerSdkSession",
        description:
          "Server-to-server SDK session issuance. Authenticates via HTTP Basic (client_id:secret).",
        ...partnerSecurity,
        body: partnerSessionBody,
        response: {
          201: partnerSessionResponse,
          401: problemSchema,
          403: problemSchema,
          422: problemSchema,
          429: problemSchema,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const issued = await deps.auth.issueSession({
        authHeader: request.headers.authorization,
        subject: request.body.subject,
        journeys: request.body.journeys,
        ttlSeconds: request.body.ttlSeconds,
        requestId: request.id,
        ip: request.ip,
      });
      return reply.code(201).send(issued);
    },
  );
}

export async function registerSdkRoutes(app: FastifyInstance, deps: SdkRoutesDeps) {
  const {
    auth,
    configStore,
    optionSource,
    repository,
    redis,
    core,
    keyring,
    now = Date.now,
  } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();

  const authorize = async (request: FastifyRequest) => {
    await auth.authorize(request);
  };

  async function cachedLookup<T>(
    key: string,
    ttl: number,
    schema: z.ZodType<T>,
    fetch: () => Promise<T>,
  ): Promise<T> {
    const hit = await redis.get(key);
    if (hit) {
      const parsed = schema.safeParse(JSON.parse(hit));
      if (parsed.success) return parsed.data;
    }
    const value = await fetch();
    await redis.set(key, JSON.stringify(value), "EX", ttl);
    return value;
  }

  function sendWithEtag(
    request: FastifyRequest,
    reply: FastifyReply,
    etagValue: string,
    body: unknown,
  ) {
    const strongEtag = `"${etagValue}"`;
    reply.header("ETag", strongEtag);
    reply.header("Cache-Control", "no-cache");
    if (matchesIfNoneMatch(request.headers["if-none-match"], etagValue)) {
      return reply.code(304).send();
    }
    return reply.code(200).send(body);
  }

  // ---- Config ----
  api.get(
    SDK_PATHS.configBrand,
    {
      preValidation: authorize,
      schema: {
        operationId: "getSdkBrandConfig",
        ...sdkSecurity,
        response: { 200: z.unknown(), 304: z.undefined(), ...sdkErrors },
      },
    },
    async (request, reply) => {
      const session = auth.session(request);
      const snapshot = await configStore.getPublishedBrand(session.tenant);
      return sendWithEtag(request, reply, snapshot.checksum, snapshot.config);
    },
  );

  api.get(
    SDK_PATHS.configJourneys,
    {
      preValidation: authorize,
      schema: {
        operationId: "listSdkJourneys",
        ...sdkSecurity,
        response: {
          200: z.object({ journeys: z.array(journeySummarySchema) }),
          304: z.undefined(),
          ...sdkErrors,
        },
      },
    },
    async (request, reply) => {
      const session = auth.session(request);
      const snapshots = await configStore.listPublishedJourneys(session.journeys);
      const journeys = snapshots.map((s) => ({
        id: s.config.id,
        version: s.config.version,
        title: s.config.title,
        entry: s.config.entry,
        ...(s.config.minSdkVersion ? { minSdkVersion: s.config.minSdkVersion } : {}),
      }));
      const etag = sha256Hex(
        JSON.stringify(snapshots.map((s) => ({ id: s.key, checksum: s.checksum }))),
      );
      return sendWithEtag(request, reply, etag, { journeys });
    },
  );

  api.get(
    SDK_PATHS.configJourneyById,
    {
      preValidation: authorize,
      schema: {
        operationId: "getSdkJourneyConfig",
        ...sdkSecurity,
        params: z.object({ id: z.string().min(1).max(64) }),
        response: { 200: z.unknown(), 304: z.undefined(), ...sdkErrors },
      },
    },
    async (request, reply) => {
      const session = auth.session(request);
      if (!session.journeys.includes(request.params.id)) {
        throw new ApplicationError(403, "SDK_JOURNEY_FORBIDDEN", "Journey is outside token scope", {
          reason: "SDK_JOURNEY_READ_SCOPE_EXCEEDED",
        });
      }
      const snapshot = await configStore.getPublishedJourney(request.params.id);
      return sendWithEtag(request, reply, snapshot.checksum, snapshot.config);
    },
  );

  // ---- Options ----
  api.get(
    SDK_PATHS.optionsBySource,
    {
      preValidation: authorize,
      schema: {
        operationId: "getSdkOptions",
        ...sdkSecurity,
        params: z.object({ sourceId: z.string().min(1).max(64) }),
        querystring: optionsQuerySchema,
        response: { 200: optionsResponseSchema, 304: z.undefined(), ...sdkErrors },
      },
    },
    async (request, reply) => {
      const result = await optionSource.getOptions({
        sourceId: request.params.sourceId,
        q: request.query.q,
        parent: request.query.parent,
      });
      if (!result) {
        throw new ApplicationError(
          404,
          "SDK_OPTION_SOURCE_NOT_FOUND",
          "Option source was not found",
          { reason: "SDK_OPTION_SOURCE_MISSING" },
        );
      }
      return sendWithEtag(request, reply, result.etag, {
        sourceId: result.sourceId,
        titleKey: result.titleKey,
        items: result.items,
      });
    },
  );

  // ---- Lookups (shared Core-backed logic with onboarding) ----
  api.get(
    SDK_PATHS.lookupPincode,
    {
      preValidation: authorize,
      schema: {
        operationId: "lookupSdkPincode",
        ...sdkSecurity,
        params: pincodeParams,
        response: { 200: pincodeResultSchema, ...sdkErrors },
      },
    },
    (request, reply) =>
      cachedLookup(
        `onboarding:lookup:pin:${request.params.pincode}`,
        LOOKUP_TTL.pincode,
        pincodeResultSchema,
        () =>
          callCore(reply, () =>
            core.lookupOnboardingPincode(request.params.pincode, coreContext(request)),
          ),
      ),
  );

  api.get(
    SDK_PATHS.lookupIfsc,
    {
      preValidation: authorize,
      schema: {
        operationId: "lookupSdkIfsc",
        ...sdkSecurity,
        params: dmtIfscParamsSchema,
        response: { 200: dmtIfscInfoSchema, ...sdkErrors },
      },
    },
    (request, reply) =>
      cachedLookup(
        `onboarding:lookup:ifsc:${request.params.ifsc}`,
        LOOKUP_TTL.ifsc,
        dmtIfscInfoSchema,
        () =>
          callCore(reply, () =>
            core.lookupOnboardingIfsc(request.params.ifsc, coreContext(request)),
          ),
      ),
  );

  // ---- Files ----
  const unsupportedFile = (reason: string, status: 415 | 422) =>
    new ApplicationError(status, "SDK_FILE_UNSUPPORTED", "Upload a JPEG, PNG, or PDF file", {
      reason,
    });

  await api.register(async (upload) => {
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser(slipContentTypes, { parseAs: "buffer" }, (_req, body, done) =>
      done(null, body),
    );
    upload.withTypeProvider<ZodTypeProvider>().post(
      SDK_PATHS.filesUpload,
      {
        bodyLimit: SDK_FILE_MAX_BYTES,
        onRequest: authorize,
        errorHandler(error) {
          if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
            throw new ApplicationError(413, "SDK_FILE_TOO_LARGE", "File exceeds 5 MiB limit", {
              reason: "SDK_UPLOAD_FILE_TOO_LARGE",
            });
          }
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
            throw unsupportedFile("SDK_UPLOAD_PARSER_MEDIA_TYPE_INVALID", 415);
          }
          throw error;
        },
        schema: {
          operationId: "uploadSdkFile",
          ...sdkSecurity,
          response: { 201: fileUploadResponseSchema, ...sdkErrors },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const contentType = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
        const mime = slipContentTypes.find((t) => t === contentType);
        if (!mime) throw unsupportedFile("SDK_UPLOAD_CONTENT_TYPE_UNSUPPORTED", 415);
        const bytes = request.body;
        if (!Buffer.isBuffer(bytes) || !inspectSlip(mime, bytes)) {
          throw unsupportedFile("SDK_UPLOAD_BYTES_INVALID", 422);
        }
        const session = auth.session(request);
        const digest = sha256Hex(bytes);
        const dataEnc = seal(keyring, bytes.toString("base64"));
        const saved = await repository.saveFile({
          clientId: session.clientDbId,
          subject: session.subject,
          sha256: digest,
          mime,
          size: bytes.length,
          dataEnc,
        });
        return reply.code(201).send(saved);
      },
    );
  });

  // ---- Form submissions ----
  api.post(
    SDK_PATHS.formSubmit,
    {
      preValidation: authorize,
      schema: {
        operationId: "submitSdkForm",
        ...sdkSecurity,
        params: z.object({ journeyId: z.string().min(1).max(64) }),
        headers: submissionHeadersSchema,
        body: submissionBodySchema,
        response: { 201: submissionResponseSchema, ...sdkErrors },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const session = auth.session(request);
      const { journeyId } = request.params;
      if (!session.journeys.includes(journeyId)) {
        throw new ApplicationError(403, "SDK_JOURNEY_FORBIDDEN", "Journey is outside token scope", {
          reason: "SDK_SUBMISSION_JOURNEY_SCOPE_EXCEEDED",
        });
      }

      const lang = selectMessageLanguage(request.headers["accept-language"]);
      const idemKey = normalizeIdempotencyKey(request.headers["idempotency-key"]);
      const reqHash = requestHash({
        journeyId,
        journeyVersion: request.body.journeyVersion,
        values: request.body.values,
        files: request.body.files ?? {},
      });

      const lockKey = `idem:sdk:${session.clientDbId}:${idemKey}`;
      const lockToken = randomBytes(16).toString("hex");
      const acquired = await redis.set(lockKey, lockToken, "PX", 10_000, "NX");
      if (acquired !== "OK") {
        throw new ApplicationError(409, "CONFLICT", "Request is already in progress", {
          reason: "SDK_SUBMISSION_LOCK_BUSY",
        });
      }

      try {
        const existing = await repository.findSubmissionByIdempotencyKey(
          session.clientDbId,
          idemKey,
        );
        if (existing) {
          if (existing.requestHash !== reqHash) {
            throw new ApplicationError(
              409,
              "SDK_IDEMPOTENCY_CONFLICT",
              "Idempotency-Key reused with different request body",
              { reason: "SDK_RUN_REPLAY_MISMATCH" },
            );
          }
          return await reply.code(201).send({
            reference: existing.reference,
            message: userMessage("SDK_SUBMISSION_ACCEPTED", lang),
          });
        }

        const snapshot = await configStore.getPublishedJourney(journeyId);
        if (snapshot.config.version !== request.body.journeyVersion) {
          const problem = mapRequestError(
            new ApplicationError(
              409,
              "CONFIG_VERSION_STALE",
              "Journey configuration version is stale",
              { reason: "SDK_FORM_VERSION_STALE" },
            ),
            request,
          );
          logRequestFailure(request, problem);
          return await reply
            .code(409)
            .type("application/problem+json")
            .send({ ...problem, currentVersion: snapshot.config.version });
        }

        const fileMap = request.body.files ?? {};
        const fileIds = Object.values(fileMap).flat();
        const loadedFiles = await repository.findFilesByIds(fileIds);
        const resolvedValues = resolveAndValidateSubmissionFiles({
          journey: snapshot.config,
          values: request.body.values,
          files: fileMap,
          loadedFiles,
          clientId: session.clientDbId,
          subject: session.subject,
        });

        const nowIso = new Date(now()).toISOString();
        const { fieldErrors, payload } = evaluateJourneySubmission(
          snapshot.config,
          resolvedValues,
          nowIso,
        );
        if (Object.keys(fieldErrors).length > 0) {
          const problem = mapRequestError(
            new ApplicationError(422, "SDK_VALIDATION_FAILED", "Form validation failed", {
              reason: "SDK_FORM_FIELD_VALIDATION_FAILED",
            }),
            request,
          );
          logRequestFailure(request, problem);
          return await reply
            .code(422)
            .type("application/problem+json")
            .send({ ...problem, fields: fieldErrors });
        }

        const reference = `SDK-${randomBytes(6).toString("hex").toUpperCase()}`;
        await repository.createSubmission({
          journeyId,
          journeyVersion: snapshot.config.version,
          clientId: session.clientDbId,
          subject: session.subject,
          idempotencyKey: idemKey,
          requestHash: reqHash,
          payload,
          reference,
          fileIds,
        });

        return await reply.code(201).send({
          reference,
          message: userMessage("SDK_SUBMISSION_ACCEPTED", lang),
        });
      } finally {
        try {
          await redis.eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            1,
            lockKey,
            lockToken,
          );
        } catch {
          // Lock expires on its own.
        }
      }
    },
  );

  // ---- Location trail ----
  api.post(
    SDK_PATHS.locationTrail,
    {
      preValidation: authorize,
      schema: {
        operationId: "postSdkLocationTrail",
        ...sdkSecurity,
        body: trailBodySchema,
        response: { 200: trailResponseSchema, ...sdkErrors },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const session = auth.session(request);
      if (session.field && request.body.points.some((p) => p.isMock)) {
        throw new ApplicationError(403, "LOCATION_MOCKED", "Mock location refused", {
          reason: "FIELD_TRAIL_MOCKED",
        });
      }
      const nowMs = now();
      if (session.field) {
        const parsedPoints = request.body.points.map((p) => {
          const fixMs = Date.parse(p.fixTime);
          if (!Number.isFinite(fixMs)) {
            throw invalidFixTime();
          }
          const trimmedAddress = p.address?.trim();
          return {
            deviceId: session.field!.deviceId,
            seq: p.seq,
            lat: p.lat,
            lon: p.lon,
            accuracyM: p.accuracyM,
            fixTime: new Date(fixMs),
            provider: p.provider,
            isMock: p.isMock,
            address: trimmedAddress && trimmedAddress.length > 0 ? trimmedAddress : null,
          };
        });
        const { acceptedPoints, skippedPoints } = await partitionEmployeeTrailPoints(
          deps.db!,
          session.subject,
          parsedPoints,
          nowMs,
        );
        const counts = await repository.insertLocationPoints(
          session.clientDbId,
          session.subject,
          acceptedPoints,
        );
        const result = {
          accepted: counts.accepted,
          duplicates: counts.duplicates,
          skipped: skippedPoints.length,
          skippedPoints,
        };
        await deps.audit({
          requestId: request.id,
          ip: request.ip,
          actorId: session.subject,
          action: "sales.attendance.trail",
          meta: {
            accepted: result.accepted,
            duplicates: result.duplicates,
            skipped: result.skipped,
          },
        });
        return reply.code(200).send(result);
      }

      const maxTime = nowMs + TRAIL_MAX_FUTURE_SKEW_MS;
      const parsedPoints = request.body.points.map((p) => {
        const fixMs = Date.parse(p.fixTime);
        if (!Number.isFinite(fixMs) || fixMs > maxTime) {
          throw invalidFixTime();
        }
        const trimmedAddress = p.address?.trim();
        return {
          deviceId: p.deviceId,
          seq: p.seq,
          lat: p.lat,
          lon: p.lon,
          accuracyM: p.accuracyM,
          fixTime: new Date(fixMs),
          provider: p.provider,
          isMock: p.isMock,
          address: trimmedAddress && trimmedAddress.length > 0 ? trimmedAddress : null,
        };
      });

      const counts = await repository.insertLocationPoints(
        session.clientDbId,
        session.subject,
        parsedPoints,
      );
      return reply.code(200).send(counts);
    },
  );

  // ---- Attendance ----
  api.get(
    SDK_PATHS.attendanceToday,
    {
      preValidation: authorize,
      schema: {
        operationId: "getSdkAttendanceToday",
        ...sdkSecurity,
        response: { 200: attendanceTodayResponseSchema, ...sdkErrors },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const session = auth.session(request);
      if (!session.journeys.includes("attendance")) {
        throw new ApplicationError(403, "SDK_JOURNEY_FORBIDDEN", "Journey is outside token scope", {
          reason: "SDK_ATTENDANCE_TODAY_SCOPE_EXCEEDED",
        });
      }
      const nowMs = now();
      const eventDate = istDateString(nowMs);
      const [events, geofence] = await Promise.all([
        repository.listTodayAttendance(session.clientDbId, session.subject, eventDate),
        repository.getAttendanceGeofenceConfig(session.subject),
      ]);
      const checkInRow = events.find((e) => e.eventType === "check_in") ?? null;
      const checkOutRow =
        session.field && events[0]?.eventType === "check_in"
          ? null
          : (events.find((e) => e.eventType === "check_out") ?? null);
      const toSummary = (row: NonNullable<typeof checkInRow>) => ({
        eventId: row.id,
        eventType: row.eventType,
        eventDate: row.eventDate,
        geofenceStatus: row.geofenceStatus,
        status: row.status,
        recordedAt: row.createdAt.toISOString(),
      });
      const nextAction = session.field
        ? events[0]?.eventType === "check_in"
          ? "check_out"
          : "check_in"
        : !checkInRow
          ? "check_in"
          : !checkOutRow
            ? "check_out"
            : "completed";
      return reply.code(200).send({
        eventDate,
        serverTime: new Date(nowMs).toISOString(),
        geofenceEnabled: geofence.settings.enabled,
        checkIn: checkInRow ? toSummary(checkInRow) : null,
        checkOut: checkOutRow ? toSummary(checkOutRow) : null,
        nextAction,
      });
    },
  );

  api.post(
    SDK_PATHS.attendanceEvents,
    {
      preValidation: authorize,
      schema: {
        operationId: "postSdkAttendanceEvent",
        ...sdkSecurity,
        headers: submissionHeadersSchema,
        body: attendanceEventBodySchema,
        response: {
          200: attendanceEventResponseSchema,
          201: attendanceEventResponseSchema,
          ...sdkErrors,
          428: sdkProblemSchema,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const session = auth.session(request);
      if (!session.journeys.includes("attendance")) {
        throw new ApplicationError(403, "SDK_JOURNEY_FORBIDDEN", "Journey is outside token scope", {
          reason: "SDK_ATTENDANCE_JOURNEY_SCOPE_EXCEEDED",
        });
      }

      const lang = selectMessageLanguage(request.headers["accept-language"]);
      const nowMs = now();
      const parsedGeo = parseGeoHeaderWithMeta(request.headers["x-geo"], nowMs);
      const geo = parsedGeo?.geo;
      if (!geo) {
        throw new ApplicationError(428, "LOCATION_REQUIRED", "A valid X-Geo location is required", {
          reason: "SDK_ATTENDANCE_LOCATION_MISSING_OR_INVALID",
        });
      }
      if (nowMs - Date.parse(geo.fixAt) > ATTENDANCE_MAX_GEO_AGE_MS) {
        throw new ApplicationError(428, "LOCATION_STALE", "A fresh device location is required", {
          reason: "SDK_ATTENDANCE_LOCATION_FIX_EXPIRED",
        });
      }
      if (geo.mock) {
        throw new ApplicationError(
          403,
          "LOCATION_MOCKED",
          "Mock location is not allowed for attendance",
          { reason: "SDK_ATTENDANCE_LOCATION_MOCKED" },
        );
      }
      if (!request.body.livenessPassed) {
        throw new ApplicationError(
          422,
          "SDK_ATTENDANCE_LIVENESS_REQUIRED",
          userMessage("SDK_ATTENDANCE_LIVENESS_REQUIRED", lang),
          { reason: "SDK_ATTENDANCE_LIVENESS_NOT_PASSED" },
        );
      }

      const idemKey = normalizeIdempotencyKey(request.headers["idempotency-key"]);
      const reqHash = requestHash({
        eventType: request.body.eventType,
        selfieFileRef: request.body.selfieFileRef,
        livenessPassed: request.body.livenessPassed,
        team: request.body.team ?? null,
      });

      const record = async (repository: SdkRepository) => {
        const existingByIdem = await repository.findAttendanceByIdempotencyKey(
          session.clientDbId,
          idemKey,
          session.field ? session.subject : undefined,
        );
        if (existingByIdem) {
          if (existingByIdem.requestHash !== reqHash) {
            throw new ApplicationError(
              409,
              "SDK_IDEMPOTENCY_CONFLICT",
              "Idempotency-Key reused with different request body",
              { reason: "SDK_ATTENDANCE_REPLAY_MISMATCH" },
            );
          }
          // A replayed rejected attempt must fail again, never report success.
          if (existingByIdem.geofenceStatus === "outside_rejected") {
            throw new ApplicationError(
              403,
              "ATTENDANCE_OUTSIDE_GEOFENCE",
              userMessage("ATTENDANCE_OUTSIDE_GEOFENCE", lang),
              { reason: "SDK_ATTENDANCE_OUTSIDE_GEOFENCE_REPLAY" },
            );
          }
          const msgCode =
            existingByIdem.eventType === "check_in"
              ? "SDK_ATTENDANCE_CHECKIN_RECORDED"
              : "SDK_ATTENDANCE_CHECKOUT_RECORDED";
          const latest = session.field
            ? (
                await repository.listTodayAttendance(
                  session.clientDbId,
                  session.subject,
                  existingByIdem.eventDate,
                )
              )[0]
            : undefined;
          const trackingSettings = session.field
            ? await repository.getAttendanceTrackingSettings(existingByIdem.eventDate)
            : undefined;
          return {
            code: 200 as const,
            body: {
              ...(session.field &&
                trackingWindow(
                  existingByIdem.eventDate,
                  latest?.id === existingByIdem.id && existingByIdem.eventType === "check_in",
                  now(),
                  trackingSettings?.trackingEndTime,
                )),
              ok: true as const,
              eventId: existingByIdem.id,
              eventType: existingByIdem.eventType,
              eventDate: existingByIdem.eventDate,
              geofenceStatus: existingByIdem.geofenceStatus,
              status: existingByIdem.status,
              duplicate: true,
              distanceM: existingByIdem.geofenceDistanceM,
              matchedPointName: null,
              recordedAt: existingByIdem.createdAt.toISOString(),
              message: userMessage(msgCode, lang),
            },
          };
        }

        const eventDate = istDateString(session.field ? now() : nowMs);
        if (session.field) {
          const [last] = await repository.listTodayAttendance(
            session.clientDbId,
            session.subject,
            eventDate,
          );
          if (last?.eventType === "check_in") {
            if (request.body.eventType === "check_in")
              throw new ApplicationError(409, "SALES_PUNCH_OPEN", "Already punched in", {
                reason: "SALES_ATTENDANCE_ALREADY_OPEN",
              });
          } else if (request.body.eventType === "check_out") {
            throw new ApplicationError(409, "SALES_PUNCH_REQUIRED", "Punch in first", {
              reason: "SALES_ATTENDANCE_NOT_OPEN",
            });
          }
        }
        const existingDaily = session.field
          ? null
          : await repository.findActiveDailyAttendance(
              session.clientDbId,
              session.subject,
              request.body.eventType,
              eventDate,
            );
        if (existingDaily) {
          return {
            code: 200 as const,
            body: {
              ok: true as const,
              eventId: existingDaily.id,
              eventType: existingDaily.eventType,
              eventDate: existingDaily.eventDate,
              geofenceStatus: existingDaily.geofenceStatus,
              status: existingDaily.status,
              duplicate: true,
              distanceM: existingDaily.geofenceDistanceM,
              matchedPointName: null,
              recordedAt: existingDaily.createdAt.toISOString(),
              message: userMessage("SDK_ATTENDANCE_ALREADY_RECORDED", lang),
            },
          };
        }

        const loadedFiles = await repository.findFilesByIds([request.body.selfieFileRef]);
        const selfieFile = loadedFiles[0];
        if (
          !selfieFile ||
          selfieFile.clientId !== session.clientDbId ||
          selfieFile.subject !== session.subject ||
          selfieFile.status !== "uploaded"
        ) {
          throw new ApplicationError(
            422,
            "SDK_FILE_INVALID",
            "Attached selfie file reference is invalid or already used",
            { reason: "SDK_ATTENDANCE_SELFIE_FILE_INVALID" },
          );
        }

        const { settings, points } = await repository.getAttendanceGeofenceConfig(
          session.subject,
          request.body.team,
        );
        const geoEval = evaluateAttendanceGeofence({
          settings,
          points,
          lat: geo.latitude,
          lon: geo.longitude,
        });

        const deviceInfo =
          request.body.deviceInfo || request.body.requestFrom || request.body.deviceType
            ? {
                ...(request.body.deviceInfo ?? {}),
                ...(request.body.requestFrom ? { requestFrom: request.body.requestFrom } : {}),
                ...(request.body.deviceType ? { deviceType: request.body.deviceType } : {}),
              }
            : null;

        if (geoEval.geofenceStatus === "outside_rejected") {
          await repository.createAttendanceEvent({
            clientId: session.clientDbId,
            subject: session.subject,
            eventType: request.body.eventType,
            eventDate,
            idempotencyKey: idemKey,
            requestHash: reqHash,
            team: request.body.team ?? null,
            selfieFileId: selfieFile.id,
            livenessPassed: request.body.livenessPassed,
            livenessDetails: request.body.livenessDetails ?? null,
            lat: geo.latitude,
            lon: geo.longitude,
            accuracy: geo.accuracyM,
            isMock: geo.mock,
            geofenceStatus: "outside_rejected",
            geofencePointId: geoEval.pointId,
            geofenceDistanceM: geoEval.distanceM,
            status: "voided",
            deviceInfo,
            attachSelfie: false,
          });
          return new ApplicationError(
            403,
            "ATTENDANCE_OUTSIDE_GEOFENCE",
            userMessage("ATTENDANCE_OUTSIDE_GEOFENCE", lang),
            { reason: "SDK_ATTENDANCE_OUTSIDE_GEOFENCE" },
          );
        }

        const created = await repository.createAttendanceEvent({
          clientId: session.clientDbId,
          subject: session.subject,
          eventType: request.body.eventType,
          eventDate,
          idempotencyKey: idemKey,
          requestHash: reqHash,
          team: request.body.team ?? null,
          selfieFileId: selfieFile.id,
          livenessPassed: request.body.livenessPassed,
          livenessDetails: request.body.livenessDetails ?? null,
          lat: geo.latitude,
          lon: geo.longitude,
          accuracy: geo.accuracyM,
          isMock: geo.mock,
          geofenceStatus: geoEval.geofenceStatus,
          geofencePointId: geoEval.pointId,
          geofenceDistanceM: geoEval.distanceM,
          status: "recorded",
          deviceInfo,
          attachSelfie: true,
        });

        const msgCode =
          created.eventType === "check_in"
            ? "SDK_ATTENDANCE_CHECKIN_RECORDED"
            : "SDK_ATTENDANCE_CHECKOUT_RECORDED";

        const trackingSettings = session.field
          ? await repository.getAttendanceTrackingSettings(eventDate)
          : undefined;

        return {
          code: 201 as const,
          body: {
            ...(session.field &&
              trackingWindow(
                eventDate,
                created.eventType === "check_in",
                now(),
                trackingSettings?.trackingEndTime,
              )),
            ok: true as const,
            eventId: created.id,
            eventType: created.eventType,
            eventDate: created.eventDate,
            geofenceStatus: created.geofenceStatus,
            status: created.status,
            duplicate: false,
            distanceM: created.geofenceDistanceM,
            matchedPointName: geoEval.pointName,
            recordedAt: created.createdAt.toISOString(),
            message: userMessage(msgCode, lang),
          },
        };
      };
      if (session.field) {
        const result = await withEmployeeAttendanceLock(deps.db!, session.subject, record);
        await deps.audit({
          requestId: request.id,
          ip: request.ip,
          actorId: session.subject,
          action: "sales.attendance.punch",
          meta: {
            eventType: request.body.eventType,
            result: result instanceof ApplicationError ? result.code : result.body.eventId,
          },
        });
        if (result instanceof ApplicationError) throw result;
        return reply.code(result.code).send(result.body);
      }

      const lockKey = `idem:sdk:attendance:${session.clientDbId}:${idemKey}`;
      const lockToken = randomBytes(16).toString("hex");
      const acquired = await redis.set(lockKey, lockToken, "PX", 10_000, "NX");
      if (acquired !== "OK") {
        throw new ApplicationError(409, "CONFLICT", "Request is already in progress", {
          reason: "SDK_ATTENDANCE_LOCK_BUSY",
        });
      }

      try {
        const result = await record(repository);
        if (result instanceof ApplicationError) throw result;
        return await reply.code(result.code).send(result.body);
      } finally {
        try {
          await redis.eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            1,
            lockKey,
            lockToken,
          );
        } catch {
          // Lock expires on its own.
        }
      }
    },
  );

  // ---- i18n ----
  const i18nStore =
    deps.i18nStore ??
    createSdkI18nStore({
      db: deps.db,
      redis,
      logger: app.log,
    });
  registerSdkI18nRoutes(api, { auth, configStore, i18nStore, sendWithEtag });
}
