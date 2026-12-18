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
import { seal } from "../../platform/sealed.js";
import { inspectSlip } from "../credit/slip-inspect.js";
import { slipContentTypes } from "../credit/types.js";
import { callCore, coreContext } from "../onboarding/core.js";
import { pincodeParams, pincodeResultSchema } from "../onboarding/schemas.js";
import { MAX_SDK_SESSION_TTL_SECONDS, sha256Hex, type createSdkAuth } from "./auth.js";
import type { SdkConfigStore } from "./config-store.js";
import { registerSdkI18nRoutes } from "./i18n/routes.js";
import { createSdkI18nStore, type SdkI18nStore } from "./i18n/store.js";
import type { SdkOptionSource } from "./options.js";
import { SDK_PATHS } from "./paths.js";
import type { SdkRepository } from "./repository.js";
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

const partnerSessionResponse = z.object({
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

const trailPointSchema = z.strictObject({
  deviceId: z.string().trim().min(1).max(128),
  seq: z.number().int().nonnegative(),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  accuracyM: z.number().finite().min(0).max(100_000),
  fixTime: z.iso.datetime(),
  provider: z.string().trim().min(1).max(32),
  isMock: z.boolean(),
});

const trailBodySchema = z.strictObject({
  points: z.array(trailPointSchema).min(1).max(TRAIL_MAX_POINTS),
});

const trailResponseSchema = z.object({
  accepted: z.number().int().nonnegative(),
  duplicates: z.number().int().nonnegative(),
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
      const maxTime = now() + TRAIL_MAX_FUTURE_SKEW_MS;
      const parsedPoints = request.body.points.map((p) => {
        const fixMs = Date.parse(p.fixTime);
        if (!Number.isFinite(fixMs) || fixMs > maxTime) {
          throw new ApplicationError(
            422,
            "SDK_TRAIL_INVALID",
            "Location point fixTime is invalid or too far in the future",
            { reason: "SDK_LOCATION_FIX_TIME_INVALID" },
          );
        }
        return {
          deviceId: p.deviceId,
          seq: p.seq,
          lat: p.lat,
          lon: p.lon,
          accuracyM: p.accuracyM,
          fixTime: new Date(fixMs),
          provider: p.provider,
          isMock: p.isMock,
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
