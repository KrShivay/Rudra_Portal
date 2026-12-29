import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { Readable } from "node:stream";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import {
  onboardingRegisterDocumentSchema,
  onboardingUpdateSectionSchema,
  type OnboardingApplication,
} from "../../core/contract/onboarding.js";
import { dmtIfscInfoSchema, dmtIfscParamsSchema } from "../../core/contract/schemas.js";
import { verifiedKycDocumentBytes } from "../../core/kyc-document.js";
import type { Config } from "../../platform/config.js";
import { openapiTransform } from "../../platform/openapi.js";
import { ApplicationError } from "../../platform/errors.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import { setRequestActor } from "../../platform/logger.js";
import { classifyRouteSurface } from "../../platform/surface.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { slipContentTypes } from "../credit/types.js";
import { inspectSlip } from "../credit/slip-inspect.js";
import type { AuditWriter } from "../auth/service.js";
import { smsDeliverySchema } from "../notifications/sms-delivery.js";
import { applicantAuthorization, type Applicant, type OnboardingAuth } from "./auth.js";
import { callCore, coreContext, scopedClientRef, sha256 } from "./core.js";
import {
  mergeOnboardingContext,
  mockLocationBlocked,
  parseContextHeaders,
  requestContextBodyLimit,
  toCaptureContext,
  validateOnboardingText,
  type RequestDeviceContext,
} from "./device-context.js";
import {
  applicationStatus,
  applicationView,
  flow,
  hostedAttemptView,
  hostedReturnUrl,
  incomplete,
  isOnboardingStepActive,
  stepUnavailable,
  supportFromConfig,
} from "./flow.js";
import { createOnboardingConfigStore, type OnboardingConfigStore } from "./config-store.js";
import { validateSectionWithConfig } from "./config-validation.js";
import type { OnboardingRepository } from "./repository.js";
import {
  aadhaarResendBody,
  aadhaarStartBody,
  aadhaarVerifyBody,
  agreementConsentBody,
  applicantSecurity,
  applicationSchema,
  attemptParams,
  bankConsentBody,
  bankStartBody,
  bankStatusSchema,
  challengeSchema,
  contextOnlyBody,
  createApplicationBody,
  createdApplicationSchema,
  documentParams,
  documentUploadQuery,
  emailBody,
  emailVerify,
  errors,
  esignStatusSchema,
  mobileChallenge,
  ocrBody,
  onboardingConfigResponseSchema,
  otpBody,
  panCheckBody,
  panDeclarationBody,
  pincodeParams,
  pincodeResultSchema,
  rekycSchema,
  resumeChallenge,
  resumeSchema,
  sectionBody,
  sectionParams,
  sessionParams,
  startChallenge,
  startSchema,
  statusSchema,
  submitBody,
  verifyResponseSchema,
  versionBody,
  walletBody,
  walletStatusSchema,
  writeHeaders,
} from "./schemas.js";

// Core accepts up to 5 MiB decoded per file.
const onboardingDocumentMaxBytes = 5 * 1024 * 1024;
const consentWindowMs = { past: 15 * 60_000, future: 60_000 };
const lookupTtl = { pincode: 24 * 3600, ifsc: 7 * 24 * 3600 };

type Core = Pick<
  CoreClient,
  | "createOnboardingApplication"
  | "createRekycApplication"
  | "getKycReview"
  | "getOnboardingApplication"
  | "updateOnboardingSection"
  | "registerOnboardingDocument"
  | "checkOnboardingPan"
  | "declareOnboardingPanName"
  | "startOnboardingAadhaarOtp"
  | "resendOnboardingAadhaarOtp"
  | "verifyOnboardingAadhaarOtp"
  | "startOnboardingWallet"
  | "getOnboardingWallet"
  | "checkOnboardingGstin"
  | "lookupOnboardingPincode"
  | "lookupOnboardingIfsc"
  | "startOnboardingBankCheck"
  | "getOnboardingBankCheck"
  | "acceptOnboardingBankMismatch"
  | "runOnboardingBankOcr"
  | "consentOnboardingAgreement"
  | "generateOnboardingAgreement"
  | "getOnboardingAgreement"
  | "startOnboardingEsign"
  | "getOnboardingEsign"
  | "submitOnboardingApplication"
>;
export interface OnboardingDependencies {
  config: Config;
  redis: Redis;
  core: Core;
  auth: OnboardingAuth;
  repository: OnboardingRepository;
  configStore?: OnboardingConfigStore;
  keyring: ReturnType<typeof createKeyring>;
  audit: AuditWriter;
  count?: (event: string) => void;
  linkLeadSubmitted?: (input: {
    leadId?: string;
    applicationId: string;
    correction?: {
      mobile: string;
      sourceReviewId: string;
      verifySourceApplication: (leadApplicationId: string) => Promise<boolean>;
    };
    kycSubmittedAt?: Date;
    requestId?: string;
  }) => Promise<unknown>;
}

type State = ReturnType<typeof flow>;
const fileResponse = {
  swaggerTransform: (input: unknown) => {
    const result = openapiTransform(input as Parameters<typeof openapiTransform>[0]);
    return {
      ...result,
      schema: {
        ...result.schema,
        response: {
          ...(result.schema.response as object),
          200: {
            description: "The file with its own content type",
            headers: { "X-Content-Type-Options": { type: "string", enum: ["nosniff"] } },
            content: Object.fromEntries(
              slipContentTypes.map((type) => [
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

// Keep applicant bearer tokens out of agent/SDK routes (and report them clearly).
export function rejectApplicantTokensOutsideOnboarding(app: FastifyInstance) {
  app.addHook("onRequest", async (request) => {
    if (
      applicantAuthorization.test(request.headers.authorization ?? "") &&
      classifyRouteSurface(request.url) !== "onboarding"
    )
      throw new ApplicationError(401, "APPLICANT_TOKEN_NOT_ACCEPTED", "Wrong credential type", {
        reason: "ONBOARDING_APPLICANT_TOKEN_WRONG_SURFACE",
      });
  });
}

export async function registerOnboardingRoutes(app: FastifyInstance, deps: OnboardingDependencies) {
  const { config, redis, core, auth, repository, keyring, audit } = deps;
  const configStore =
    deps.configStore ?? createOnboardingConfigStore({ redis, deployEnv: config.DEPLOY_ENV });
  const api = app.withTypeProvider<ZodTypeProvider>();
  const policy = { blockMockLocation: config.ONBOARDING_BLOCK_MOCK_LOCATION };
  const contexts = new WeakMap<FastifyRequest, RequestDeviceContext>();
  const links = new WeakMap<
    FastifyRequest,
    {
      applicationId?: string;
      sessionId?: string;
      challengeId?: string;
    }
  >();
  const uuid = z.uuid();
  const context = (request: FastifyRequest) => contexts.get(request) ?? {};
  const link = (request: FastifyRequest, values: Record<string, unknown>) => {
    const current = links.get(request) ?? {};
    for (const key of ["applicationId", "sessionId", "challengeId"] as const) {
      const parsed = uuid.safeParse(values[key]);
      if (parsed.success) current[key] = parsed.data;
    }
    links.set(request, current);
  };
  const applicants = new WeakMap<FastifyRequest, Applicant & { token: string }>();
  const applicant = (request: FastifyRequest) => applicants.get(request)!;
  function assertAssistedDraftAccess(request: FastifyRequest, current: OnboardingApplication) {
    if (applicant(request).assist && current.status !== "draft") {
      throw new ApplicationError(
        403,
        "ASSIST_APPLICATION_SUBMITTED",
        "Submitted application details cannot be viewed in an assisted session.",
        { reason: "ONBOARDING_ASSIST_POST_SUBMIT_FORBIDDEN" },
      );
    }
  }

  // Agent cookies are never read here: only an applicant bearer token authorizes these routes.
  async function authorize(request: FastifyRequest) {
    const session = await auth.authorize(request.headers.authorization);
    if (!("applicationId" in session))
      throw new ApplicationError(
        401,
        "APPLICANT_REQUIRED",
        "An application bearer token is required",
        { reason: "ONBOARDING_APPLICATION_BEARER_REQUIRED" },
      );
    link(request, { applicationId: session.applicationId });
    setRequestActor("applicant", session.applicationId, request);
    await auth.requestQuota(session.mobileKey);
    applicants.set(request, session);
  }
  const security = { security: applicantSecurity };
  async function limit(request: FastifyRequest, bucket: string, max: number, window: number) {
    await auth.quota(`${bucket}:${applicant(request).mobileKey}`, max, window);
  }
  async function record(
    request: FastifyRequest,
    event: string,
    applicationId: string | null,
    meta: Record<string, string | number | boolean | null> = {},
  ) {
    deps.count?.(event);
    try {
      await audit({
        action: `onboarding.${event}`,
        ip: request.ip,
        requestId: request.id,
        meta: {
          ...(applicationId ? { applicationId } : {}),
          ...meta,
          deviceInstallId: context(request).installId ?? null,
          geoMock: context(request).geo?.mock ?? null,
        },
      });
    } catch (error) {
      if (error instanceof ApplicationError) throw error;
      // Database errors can include query parameters in their messages.
      throw new Error("Onboarding audit write failed");
    }
  }
  async function enforceMockPolicy(request: FastifyRequest) {
    if (!policy.blockMockLocation || !context(request).geo?.mock) return;
    await record(request, "location.mock_blocked", null, {
      route: request.routeOptions.url ?? null,
    }).catch(() => {
      app.log.warn("Onboarding mock-location denial audit failed");
    });
    throw new ApplicationError(403, mockLocationBlocked, "Mock location is blocked", {
      reason: "ONBOARDING_MOCK_LOCATION_BLOCKED",
    });
  }
  api.addHook("onRequest", async (request) => {
    if (request.params && typeof request.params === "object" && "id" in request.params)
      link(request, { sessionId: request.params.id });
    contexts.set(request, parseContextHeaders(request.headers));
    if (
      request.method === "GET" ||
      request.method === "HEAD" ||
      (request.method === "POST" && request.routeOptions.url?.endsWith("/application/documents"))
    )
      await enforceMockPolicy(request);
  });
  api.addHook("preValidation", async (request) => {
    if (
      request.body == null &&
      !request.headers["content-type"] &&
      request.routeOptions.schema?.body === contextOnlyBody
    )
      request.body = {};
    const body = request.body;
    if (body && typeof body === "object" && !Array.isArray(body) && !Buffer.isBuffer(body)) {
      if ("challengeId" in body) link(request, { challengeId: body.challengeId });
      const resolved = mergeOnboardingContext(
        context(request),
        "context" in body ? body.context : undefined,
      );
      contexts.set(request, resolved);
      await enforceMockPolicy(request);
      validateOnboardingText(body);
    } else {
      await enforceMockPolicy(request);
    }
  });
  api.addHook("preHandler", async (request) => {
    // External context is consumed at the BFF boundary, before any Core payload is built.
    if (request.body && typeof request.body === "object" && "context" in request.body)
      delete request.body.context;
  });
  api.addHook("preSerialization", async (request, _reply, payload) => {
    if (payload && typeof payload === "object") link(request, payload as Record<string, unknown>);
    return payload;
  });
  api.addHook("onResponse", async (request) => {
    const route = request.routeOptions.url;
    if (!route) return;
    const {
      androidId,
      installId,
      app: appHeader,
      manufacturer,
      model,
      os,
      networkType,
      carrier,
      geo,
      geocode,
    } = context(request);
    void repository
      .recordRequestContext({
        ...links.get(request),
        requestId: request.id,
        route,
        method: request.method,
        androidId,
        installId,
        app: appHeader,
        device: manufacturer !== undefined && model !== undefined ? { manufacturer, model } : null,
        os,
        networkType,
        carrier,
        latitude: geo?.latitude,
        longitude: geo?.longitude,
        accuracyM: geo?.accuracyM,
        precise: geo ? geo.precision === "precise" : null,
        mock: geo?.mock,
        fixAt: geo ? new Date(geo.fixAt) : null,
        geocode,
        serverIp: request.ip,
      })
      .catch(() => {
        deps.count?.("context.insert_failed");
        app.log.warn("Onboarding request context insert failed");
      });
  });
  async function pinnedConfig(applicationId: string) {
    const version = (await repository.configVersion?.(applicationId)) ?? null;
    return (await configStore.getByVersion(version)).config;
  }
  async function load(request: FastifyRequest, reply: FastifyReply) {
    const { applicationId } = applicant(request);
    const current = await callCore(reply, () =>
      core.getOnboardingApplication(applicationId, coreContext(request)),
    );
    const [email, onboardingConfig] = await Promise.all([
      auth.verifiedEmail(applicationId),
      pinnedConfig(applicationId),
    ]);
    return { current, email, onboardingConfig };
  }
  const idempotencyKey = (request: FastifyRequest) => request.headers["idempotency-key"] as string;

  // One write: gate by the approved flow, call Core with a scoped clientRef, audit, return the view.
  async function mutate(
    request: FastifyRequest,
    reply: FastifyReply,
    options: {
      event: string;
      meta?:
        | Record<string, string | number | boolean | null>
        | ((updated: OnboardingApplication) => Record<string, string | number | boolean | null>);
      bucket?: [string, number, number];
      gate?: (state: State, current: OnboardingApplication, email: string | null) => void;
      run: (
        current: OnboardingApplication,
        clientRef: string,
        email: string | null,
        onboardingConfig: Awaited<ReturnType<typeof pinnedConfig>>,
      ) => Promise<OnboardingApplication>;
    },
  ) {
    if (options.bucket) await limit(request, ...options.bucket);
    const { current, email, onboardingConfig } = await load(request, reply);
    assertAssistedDraftAccess(request, current);
    options.gate?.(flow(current, email, onboardingConfig), current, email);
    const clientRef = scopedClientRef(current.applicationId, idempotencyKey(request));
    const updated = await callCore(reply, () =>
      options.run(current, clientRef, email, onboardingConfig),
    );
    const meta = typeof options.meta === "function" ? options.meta(updated) : options.meta;
    await record(request, options.event, updated.applicationId, meta);
    return applicationView(updated, email, config, onboardingConfig);
  }
  const allow =
    (
      check: (state: State) => boolean,
      missing?: (state: State) => Parameters<typeof incomplete>[1],
    ) =>
    (state: State) => {
      if (check(state)) return;
      throw missing
        ? incomplete("ONBOARDING_PREREQUISITE_STEP_MISSING", missing(state))
        : stepUnavailable("ONBOARDING_FLOW_TRANSITION_UNAVAILABLE");
    };
  const writeSchema = <const T extends object>(operationId: string, extra: T) => ({
    operationId,
    ...security,
    headers: writeHeaders,
    response: { 200: applicationSchema, ...errors },
    ...extra,
  });

  // ---- Onboarding configuration (public, or pinned version with applicant bearer token).
  api.get(
    "/config",
    {
      schema: {
        operationId: "getOnboardingConfig",
        querystring: z.object({ schemaVersion: z.enum(["1", "2"]).optional() }).optional(),
        response: {
          200: onboardingConfigResponseSchema,
          304: z.undefined(),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      await auth.quota(
        `config-ip:${sha256(request.ip)}`,
        config.AUTH_IP_LIMIT,
        config.AUTH_WINDOW_SECONDS,
      );
      let snapshot;
      if (request.headers.authorization) {
        const session = await auth.authorize(request.headers.authorization);
        await auth.requestQuota(session.mobileKey);
        if ("applicationId" in session) {
          const version = await repository.configVersion(session.applicationId);
          snapshot = await configStore.getByVersion(version);
        } else {
          snapshot = await configStore.getPublished();
        }
      } else {
        snapshot = await configStore.getPublished();
      }
      const requestedV1 = request.query?.schemaVersion === "1";
      const etag = requestedV1 ? `"${snapshot.checksum}:v1"` : `"${snapshot.checksum}"`;
      reply.header("ETag", etag);
      reply.header("Cache-Control", "no-cache");
      const ifNoneMatch = request.headers["if-none-match"];
      if (ifNoneMatch) {
        const tags = ifNoneMatch.split(",").map((tag) => tag.trim());
        if (tags.includes("*") || tags.includes(etag)) {
          return reply.code(304).send();
        }
      }
      if (requestedV1) {
        const legacyConfig = { ...snapshot.config };
        delete legacyConfig.formSteps;
        delete legacyConfig.schemaVersion;
        return { version: snapshot.version, config: legacyConfig };
      }
      return { version: snapshot.version, config: snapshot.config };
    },
  );

  // ---- Applicant identity (public): mobile OTP, then an applicant bearer token.
  const challengeResponse = { 200: startChallenge, ...errors };
  api.post(
    "/sessions",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      schema: {
        operationId: "startOnboardingSession",
        body: startSchema,
        response: challengeResponse,
      },
    },
    async (request, reply) => {
      const { mobile, pan, locale, assistTicket } = request.body;
      const result = await callCore(reply, () =>
        auth.start(
          { kind: "new", mobile, pan, locale, assistTicket },
          request.ip,
          coreContext(request),
        ),
      );
      link(request, result);
      await record(request, "session.started", null, { kind: "new" });
      return { ...result, policy };
    },
  );
  api.post(
    "/rekyc-sessions",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      schema: { operationId: "startRekycSession", body: rekycSchema, response: challengeResponse },
    },
    async (request, reply) => {
      const result = await callCore(reply, () =>
        auth.start({ kind: "rekyc", ...request.body }, request.ip, coreContext(request)),
      );
      link(request, result);
      await record(request, "session.started", null, { kind: "rekyc" });
      return { ...result, policy };
    },
  );
  api.post(
    "/resume-sessions",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      schema: {
        operationId: "startResumeSession",
        body: resumeSchema,
        response: { 200: resumeChallenge, ...errors },
      },
    },
    async (request, reply) => {
      const result = await callCore(reply, () =>
        auth.start({ kind: "resume", ...request.body }, request.ip, coreContext(request)),
      );
      link(request, result);
      await record(request, "session.started", null, { kind: "resume" });
      return { ...result, policy } as z.infer<typeof resumeChallenge>;
    },
  );
  api.post(
    "/sessions/:id/otp/resend",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      schema: {
        operationId: "resendOnboardingOtp",
        params: sessionParams,
        body: contextOnlyBody,
        response: { 200: mobileChallenge, ...errors },
      },
    },
    async (request, reply) =>
      callCore(reply, () => auth.resend(request.params.id, request.ip, coreContext(request))),
  );
  api.get(
    "/sessions/:id/otp/delivery",
    {
      schema: {
        operationId: "getOnboardingOtpDelivery",
        params: sessionParams,
        response: { 200: smsDeliverySchema, ...errors },
      },
    },
    async (request) => {
      const delivery = await auth.delivery(request.params.id, request.ip);
      return delivery.status === "failed" && delivery.reason
        ? {
            ...delivery,
            message: userMessage(
              delivery.reason,
              selectMessageLanguage(request.headers["accept-language"]),
            ),
          }
        : delivery;
    },
  );
  api.post(
    "/sessions/:id/otp/verify",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      schema: {
        operationId: "verifyOnboardingOtp",
        params: sessionParams,
        body: otpBody,
        response: { 200: verifyResponseSchema, ...errors },
      },
    },
    async (request, reply) => {
      const result = await callCore(reply, () =>
        auth.verify(
          request.params.id,
          request.body.otp,
          request.ip,
          coreContext(request),
          selectMessageLanguage(request.headers["accept-language"]),
        ),
      );
      const { state } = result;
      const current = "application" in result ? result.application : undefined;
      if (current) link(request, { applicationId: current.applicationId });
      await record(request, "session.verified", current?.applicationId ?? null, {
        kind: current?.sourceReviewId ? "rekyc" : "new",
      });
      if (state === "registered") return { state, policy };
      if (state === "new")
        return { state, policy, ...(await auth.createEntryToken(result.identity, result.assist)) };
      if (state === "submitted") {
        const token =
          current && (await auth.createToken(current.applicationId, current.mobile, result.assist));
        return {
          state,
          policy,
          ...token,
          reference: result.reference,
          submittedAt: result.submittedAt,
        };
      }
      const { application } = result;
      const token = await auth.createToken(
        application.applicationId,
        application.mobile,
        result.assist,
      );
      const [email, onboardingConfig] = await Promise.all([
        auth.verifiedEmail(application.applicationId),
        pinnedConfig(application.applicationId),
      ]);
      return {
        state,
        ...token,
        policy,
        application: applicationView(application, email, config, onboardingConfig),
      };
    },
  );
  api.post(
    "/logout",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      schema: {
        operationId: "logoutOnboardingApplicant",
        ...security,
        body: contextOnlyBody,
        response: { 200: z.object({ status: z.literal("ok") }), ...errors },
      },
    },
    async (request) => {
      const session = await auth.authorize(request.headers.authorization);
      const applicationId = "applicationId" in session ? session.applicationId : null;
      if (applicationId) {
        link(request, { applicationId });
        setRequestActor("applicant", applicationId, request);
      }
      await auth.requestQuota(session.mobileKey);
      await auth.revoke(session.token);
      await record(request, "session.revoked", applicationId);
      return { status: "ok" as const };
    },
  );

  // ---- Application state and sections.
  api.post(
    "/application",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      schema: {
        operationId: "createOnboardingApplication",
        ...security,
        body: createApplicationBody,
        response: { 200: createdApplicationSchema, ...errors },
      },
    },
    async (request, reply) => {
      const session = await auth.authorize(request.headers.authorization);
      if (!("entryEnc" in session)) {
        throw new ApplicationError(
          401,
          "APPLICANT_REQUIRED",
          "A verified entry token is required",
          { reason: "ONBOARDING_VERIFIED_ENTRY_REQUIRED" },
        );
      }
      await auth.requestQuota(session.mobileKey);
      const current = await callCore(reply, () =>
        auth.createApplication(
          session.entryEnc,
          request.body.agentType,
          coreContext(request),
          session.assist,
        ),
      );
      link(request, { applicationId: current.applicationId });
      setRequestActor("applicant", current.applicationId, request);
      const token = await auth.createToken(current.applicationId, current.mobile, session.assist);
      await auth.revoke(session.token);
      const [email, onboardingConfig] = await Promise.all([
        auth.verifiedEmail(current.applicationId),
        pinnedConfig(current.applicationId),
      ]);
      await record(request, "application.created", current.applicationId);
      return {
        ...token,
        policy,
        application: applicationView(current, email, config, onboardingConfig),
      };
    },
  );
  api.get(
    "/application",
    {
      preValidation: authorize,
      schema: {
        operationId: "getOnboardingApplication",
        ...security,
        response: { 200: applicationSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { current, email, onboardingConfig } = await load(request, reply);
      assertAssistedDraftAccess(request, current);
      return applicationView(current, email, config, onboardingConfig);
    },
  );
  api.get(
    "/application/status",
    {
      preValidation: authorize,
      schema: {
        operationId: "getOnboardingStatus",
        ...security,
        response: { 200: statusSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { current } = await load(request, reply);
      const support = supportFromConfig(config);
      if (current.reviewStatus === "approved" && !current.sourceReviewId)
        return applicationStatus(
          current,
          await repository.signInReady(current.agentId, current.applicationId),
          undefined,
          support,
        );
      if (current.reviewStatus === "rejected" && current.reviewId) {
        const review = await callCore(reply, () =>
          core.getKycReview(current.reviewId!, coreContext(request)),
        );
        if (review.agentId !== current.agentId || review.reviewId !== current.reviewId)
          throw new ApplicationError(
            502,
            "UPSTREAM_INVALID",
            "KYC review did not match the application",
            { reason: "ONBOARDING_KYC_REVIEW_IDENTITY_MISMATCH" },
          );
        return applicationStatus(
          current,
          false,
          review.decisionHistory[0],
          support,
          selectMessageLanguage(request.headers["accept-language"]),
        );
      }
      return applicationStatus(current, false, undefined, support);
    },
  );
  api.put(
    "/application/sections/:section",
    {
      bodyLimit: 16 * 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("saveOnboardingSection", { params: sectionParams, body: sectionBody }),
    },
    (request, reply) => {
      const { section } = request.params;
      return mutate(request, reply, {
        event: "section.saved",
        meta: (updated): Record<string, string | number | boolean | null> =>
          section === "address"
            ? {
                section,
                addressEntryMode: updated.sections.address?.entryMode ?? "lookup",
              }
            : { section },
        gate: allow((state) => state.editableSections.includes(section)),
        run: async (current, clientRef, email, onboardingConfig) => {
          const body = onboardingUpdateSectionSchema.parse({
            ...(request.body as object),
            section,
            clientRef,
          });
          validateSectionWithConfig(
            section,
            body.data as Record<string, unknown>,
            onboardingConfig,
          );
          if (body.section === "personal") {
            body.data.email = body.data.email.toLowerCase();
            if (
              isOnboardingStepActive(onboardingConfig, "email", current.agentType) &&
              email !== body.data.email
            )
              throw new ApplicationError(422, "EMAIL_NOT_VERIFIED", "Verify this email first", {
                reason: "ONBOARDING_CONTACT_EMAIL_UNVERIFIED",
              });
          }
          if (body.section === "address") {
            body.data = { ...body.data, entryMode: body.data.entryMode ?? "lookup" };
          }
          return core.updateOnboardingSection(current.applicationId, body, coreContext(request));
        },
      });
    },
  );

  // ---- Email OTP (the BFF owns this factor).
  api.post(
    "/application/email-otp",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: {
        operationId: "startOnboardingEmailOtp",
        ...security,
        body: emailBody,
        response: { 200: challengeSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, "email-otp", 10, 600);
      const { current, email, onboardingConfig } = await load(request, reply);
      assertAssistedDraftAccess(request, current);
      allow((state) => state.canVerifyEmail)(flow(current, email, onboardingConfig));
      const result = await auth.sendEmail(
        current.applicationId,
        current.mobile,
        request.body.email,
      );
      await record(request, "email.otp.sent", current.applicationId);
      return result;
    },
  );
  api.post(
    "/application/email-otp/verify",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: {
        operationId: "verifyOnboardingEmailOtp",
        ...security,
        body: emailVerify,
        response: { 200: applicationSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, "email-verify", 20, 600);
      const { current, email, onboardingConfig } = await load(request, reply);
      assertAssistedDraftAccess(request, current);
      allow((state) => state.canVerifyEmail)(flow(current, email, onboardingConfig));
      await auth.verifyEmail(current.applicationId, request.body.challengeId, request.body.otp);
      await record(request, "email.verified", current.applicationId);
      return applicationView(
        current,
        await auth.verifiedEmail(current.applicationId),
        config,
        onboardingConfig,
      );
    },
  );

  // ---- Lookups (cached; Core remains the source).
  async function cached<T>(
    key: string,
    ttl: number,
    schema: z.ZodType<T>,
    fetch: () => Promise<T>,
  ) {
    const hit = await redis.get(key);
    if (hit) {
      const parsed = schema.safeParse(JSON.parse(hit));
      if (parsed.success) return parsed.data;
    }
    const value = await fetch();
    await redis.set(key, JSON.stringify(value), "EX", ttl);
    return value;
  }
  api.get(
    "/lookups/pincodes/:pincode",
    {
      preValidation: authorize,
      schema: {
        operationId: "lookupOnboardingPincode",
        ...security,
        params: pincodeParams,
        response: { 200: pincodeResultSchema, ...errors },
      },
    },
    (request, reply) =>
      cached(
        `onboarding:lookup:pin:${request.params.pincode}`,
        lookupTtl.pincode,
        pincodeResultSchema,
        () =>
          callCore(reply, () =>
            core.lookupOnboardingPincode(request.params.pincode, coreContext(request)),
          ),
      ),
  );
  api.get(
    "/lookups/ifsc/:ifsc",
    {
      preValidation: authorize,
      schema: {
        operationId: "lookupOnboardingIfsc",
        ...security,
        params: dmtIfscParamsSchema,
        response: { 200: dmtIfscInfoSchema, ...errors },
      },
    },
    (request, reply) =>
      cached(
        `onboarding:lookup:ifsc:${request.params.ifsc}`,
        lookupTtl.ifsc,
        dmtIfscInfoSchema,
        () =>
          callCore(reply, () =>
            core.lookupOnboardingIfsc(request.params.ifsc, coreContext(request)),
          ),
      ),
  );

  // ---- Checks. The BFF forwards Aadhaar and OTP values and keeps no copy of them.
  api.post(
    "/application/pan-check",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("checkOnboardingPan", { body: panCheckBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "pan.checked",
        gate: allow((state) => state.canCheckPan),
        run: (current, clientRef) =>
          core.checkOnboardingPan(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.post(
    "/application/pan-declaration",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("declareOnboardingPanName", { body: panDeclarationBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "pan.declared",
        gate: allow((state) => state.canCheckPan),
        run: (current, clientRef) =>
          core.declareOnboardingPanName(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  const aadhaar = {
    bucket: ["aadhaar", 15, 600] as [string, number, number],
    gate: allow((state) => state.canCheckAadhaar),
  };
  api.post(
    "/application/aadhaar-otp",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("startOnboardingAadhaarOtp", { body: aadhaarStartBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        ...aadhaar,
        event: "aadhaar.otp.started",
        run: (current, clientRef) =>
          core.startOnboardingAadhaarOtp(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.post(
    "/application/aadhaar-otp/resend",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("resendOnboardingAadhaarOtp", { body: aadhaarResendBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        ...aadhaar,
        event: "aadhaar.otp.resent",
        run: (current, clientRef) =>
          core.resendOnboardingAadhaarOtp(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.post(
    "/application/aadhaar-otp/verify",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("verifyOnboardingAadhaarOtp", { body: aadhaarVerifyBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        ...aadhaar,
        event: "aadhaar.otp.verified",
        run: (current, clientRef) =>
          core.verifyOnboardingAadhaarOtp(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );

  // Hosted wallet and eSign: the URL is only returned when its origin is allowlisted.
  api.post(
    "/application/wallet",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("startOnboardingWallet", { body: walletBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "wallet.started",
        bucket: ["wallet", 10, 600],
        gate: allow((state) => state.canCheckAadhaar),
        run: (current, clientRef) =>
          core.startOnboardingWallet(
            current.applicationId,
            {
              ...request.body,
              clientRef,
              returnUrl: hostedReturnUrl(config, "aadhaarWallet"),
            },
            coreContext(request),
          ),
      }),
  );
  api.get(
    "/application/wallet/:attemptId",
    {
      preValidation: authorize,
      schema: {
        operationId: "getOnboardingWallet",
        ...security,
        params: attemptParams,
        response: { 200: walletStatusSchema, ...errors },
      },
    },
    async (request, reply) => {
      if (applicant(request).assist) {
        const { current } = await load(request, reply);
        assertAssistedDraftAccess(request, current);
      }
      const wallet = await callCore(reply, () =>
        core.getOnboardingWallet(
          applicant(request).applicationId,
          request.params.attemptId,
          coreContext(request),
        ),
      );
      return hostedAttemptView(config, "aadhaarWallet", wallet);
    },
  );
  api.post(
    "/application/gstin-check",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("checkOnboardingGstin", { body: versionBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "gstin.checked",
        bucket: ["gstin", 10, 600],
        gate: allow((state) => state.canCheckGstin),
        run: (current, clientRef) =>
          core.checkOnboardingGstin(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );

  // ---- Bank: penny drop, mismatch consent and cheque or passbook OCR.
  api.post(
    "/application/bank-checks",
    {
      bodyLimit: 2048 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("startOnboardingBankCheck", { body: bankStartBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "bank.check.started",
        bucket: ["bank", 10, 600],
        gate: allow((state) => state.canCheckBank),
        run: async (current, clientRef, _email, onboardingConfig) => {
          validateSectionWithConfig(
            "bank",
            request.body as Record<string, unknown>,
            onboardingConfig,
          );
          return core.startOnboardingBankCheck(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          );
        },
      }),
  );
  api.get(
    "/application/bank-checks/:attemptId",
    {
      preValidation: authorize,
      schema: {
        operationId: "getOnboardingBankCheck",
        ...security,
        params: attemptParams,
        response: { 200: bankStatusSchema, ...errors },
      },
    },
    async (request, reply) => {
      if (applicant(request).assist) {
        const { current } = await load(request, reply);
        assertAssistedDraftAccess(request, current);
      }
      return callCore(reply, () =>
        core.getOnboardingBankCheck(
          applicant(request).applicationId,
          request.params.attemptId,
          coreContext(request),
        ),
      );
    },
  );
  api.post(
    "/application/bank-mismatch-consent",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("acceptOnboardingBankMismatch", { body: bankConsentBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "bank.mismatch.accepted",
        gate: allow((state) => state.canCheckBank),
        run: (current, clientRef) =>
          core.acceptOnboardingBankMismatch(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.post(
    "/application/bank-ocr",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("runOnboardingBankOcr", { body: ocrBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "bank.ocr.run",
        bucket: ["ocr", 10, 600],
        gate: allow((state) => state.canRunOcr),
        run: (current, clientRef) =>
          core.runOnboardingBankOcr(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );

  // ---- Agreement consent, generated PDF and eSign.
  const readyForAgreement = allow(
    (state) => state.readyForReview,
    (state) => state.currentStep,
  );
  const review = (state: State) => {
    readyForAgreement(state);
    if (state.inheritedAgreement) throw stepUnavailable("ONBOARDING_AGREEMENT_INHERITED");
  };
  api.post(
    "/application/agreement-consent",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("consentOnboardingAgreement", { body: agreementConsentBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "agreement.consented",
        gate: review,
        run: (current, clientRef) =>
          core.consentOnboardingAgreement(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.post(
    "/application/agreement",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("generateOnboardingAgreement", { body: versionBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "agreement.generated",
        gate: review,
        run: (current, clientRef) =>
          core.generateOnboardingAgreement(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.get(
    "/application/agreement/:documentId",
    {
      config: fileResponse,
      preValidation: authorize,
      schema: {
        operationId: "downloadOnboardingAgreement",
        ...security,
        params: documentParams,
        response: { 200: z.unknown(), ...errors },
      },
    },
    async (request, reply) => {
      if (applicant(request).assist) {
        const { current } = await load(request, reply);
        assertAssistedDraftAccess(request, current);
      }
      const file = await callCore(reply, () =>
        core.getOnboardingAgreement(
          applicant(request).applicationId,
          request.params.documentId,
          coreContext(request),
        ),
      );
      const data = verifiedKycDocumentBytes(file);
      if (!data)
        throw new ApplicationError(502, "UPSTREAM_INVALID", "The document could not be loaded", {
          reason: "ONBOARDING_REVIEW_DOCUMENT_DATA_MISSING",
        });
      await record(request, "agreement.downloaded", applicant(request).applicationId);
      return sendFile(reply, file.contentType, data, "agreement.pdf");
    },
  );
  api.post(
    "/application/esign",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("startOnboardingEsign", { body: versionBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "esign.started",
        bucket: ["esign", 10, 600],
        gate: (state, current) => {
          review(state);
          if (!current.agreementConsent || !current.agreement)
            throw incomplete("ONBOARDING_ESIGN_PREREQUISITES_MISSING", "review");
        },
        run: (current, clientRef) =>
          core.startOnboardingEsign(
            current.applicationId,
            {
              ...request.body,
              clientRef,
              returnUrl: hostedReturnUrl(config, "esign"),
            },
            coreContext(request),
          ),
      }),
  );
  api.get(
    "/application/esign/:attemptId",
    {
      preValidation: authorize,
      schema: {
        operationId: "getOnboardingEsign",
        ...security,
        params: attemptParams,
        response: { 200: esignStatusSchema, ...errors },
      },
    },
    async (request, reply) => {
      if (applicant(request).assist) {
        const { current } = await load(request, reply);
        assertAssistedDraftAccess(request, current);
      }
      const esign = await callCore(reply, () =>
        core.getOnboardingEsign(
          applicant(request).applicationId,
          request.params.attemptId,
          coreContext(request),
        ),
      );
      return hostedAttemptView(config, "esign", esign);
    },
  );

  // ---- Documents: raw file body, checked here, sealed at rest, then registered with Core.
  function sendFile(reply: FastifyReply, contentType: string, data: Buffer, filename: string) {
    return reply
      .type(contentType)
      .header("Content-Length", data.length)
      .header("Content-Disposition", `inline; filename="${filename}"`)
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'; sandbox")
      .send(Readable.from([data]));
  }
  const unsupportedFile = (reason: string, status: 415 | 422) =>
    new ApplicationError(status, "UNSUPPORTED_FILE", "Upload a PNG, JPEG or PDF file", { reason });
  await api.register(async (upload) => {
    // Keep raw file parsers out of the JSON endpoints.
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser(slipContentTypes, { parseAs: "buffer" }, (_request, body, done) =>
      done(null, body),
    );
    upload.withTypeProvider<ZodTypeProvider>().post(
      "/application/documents",
      {
        bodyLimit: onboardingDocumentMaxBytes,
        onRequest: authorize,
        errorHandler(error) {
          if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE")
            throw new ApplicationError(413, "FILE_TOO_LARGE", "File is larger than 5 MiB", {
              reason: "ONBOARDING_DOCUMENT_UPLOAD_TOO_LARGE",
            });
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE")
            throw unsupportedFile("ONBOARDING_DOCUMENT_PARSER_MEDIA_TYPE_INVALID", 415);
          throw error;
        },
        schema: {
          operationId: "uploadOnboardingDocument",
          ...security,
          headers: writeHeaders,
          querystring: documentUploadQuery,
          response: { 200: applicationSchema, ...errors },
        },
      },
      async (request, reply) => {
        const contentType = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
        const type = slipContentTypes.find((value) => value === contentType);
        if (!type) throw unsupportedFile("ONBOARDING_DOCUMENT_CONTENT_TYPE_UNSUPPORTED", 415);
        const bytes = request.body;
        if (!Buffer.isBuffer(bytes) || !inspectSlip(type, bytes))
          throw unsupportedFile("ONBOARDING_DOCUMENT_BYTES_INVALID", 422);
        const { type: documentType, expectedVersion, subtype } = request.query;
        return mutate(request, reply, {
          event: "document.uploaded",
          meta: { type: documentType },
          bucket: ["upload", 30, 600],
          gate: allow((state) => state.allowedDocumentTypes.includes(documentType)),
          run: async (current, clientRef, _email, onboardingConfig) => {
            if (subtype !== undefined) {
              if (documentType !== "business_proof") {
                throw new ApplicationError(
                  422,
                  "VALIDATION_ERROR",
                  "The request does not match the expected schema.",
                  {
                    reason: "ONBOARDING_DOCUMENT_SUBTYPE_FORBIDDEN",
                    fieldErrors: { subtype: "FIELD_DISABLED" },
                  },
                );
              }
              const allowedSubtypes = new Set(
                onboardingConfig.documents?.businessProofSubtypes.map((s) => s.code) ?? [],
              );
              if (!allowedSubtypes.has(subtype)) {
                throw new ApplicationError(
                  422,
                  "VALIDATION_ERROR",
                  "The request does not match the expected schema.",
                  {
                    reason: "ONBOARDING_BUSINESS_PROOF_SUBTYPE_INVALID",
                    fieldErrors: { subtype: "FIELD_OPTION" },
                  },
                );
              }
            }
            const digest = sha256(bytes);
            const body = onboardingRegisterDocumentSchema.parse({
              clientRef,
              expectedVersion,
              type: documentType,
              ...(subtype ? { subtype } : {}),
              contentType: type,
              sizeBytes: bytes.length,
              contentBase64: bytes.toString("base64"),
              sha256: digest,
            });
            const updated = await core.registerOnboardingDocument(
              current.applicationId,
              body,
              coreContext(request),
            );
            await repository.saveDocument(
              current.applicationId,
              documentType,
              digest,
              seal(keyring, body.contentBase64),
            );
            await repository.pruneDocuments(current.applicationId, documentType, digest);
            return updated;
          },
        });
      },
    );
  });
  api.get(
    "/application/documents/:documentId",
    {
      config: fileResponse,
      preValidation: authorize,
      schema: {
        operationId: "downloadOnboardingDocument",
        ...security,
        params: documentParams,
        response: { 200: z.unknown(), ...errors },
      },
    },
    async (request, reply) => {
      const { current } = await load(request, reply);
      assertAssistedDraftAccess(request, current);
      // Only documents registered on this applicant's own application can be read.
      const document = current.documents.find(
        (item) => item.documentId === request.params.documentId,
      );
      const envelope =
        document &&
        (await repository.document(current.applicationId, document.type, document.sha256));
      if (!document || !envelope)
        throw new ApplicationError(404, "NOT_FOUND", "Resource not found", {
          reason: "ONBOARDING_DOCUMENT_OR_ENVELOPE_MISSING",
        });
      const data = Buffer.from(unseal(keyring, envelope), "base64");
      if (data.length !== document.sizeBytes || sha256(data) !== document.sha256)
        throw new ApplicationError(502, "UPSTREAM_INVALID", "The document could not be loaded", {
          reason: "ONBOARDING_DOCUMENT_INTEGRITY_MISMATCH",
        });
      await record(request, "document.downloaded", current.applicationId, { type: document.type });
      return sendFile(
        reply,
        document.contentType,
        data,
        `${document.type}.${document.contentType.split("/")[1]}`,
      );
    },
  );

  // ---- Submit. Core creates the pending KYC review.
  api.post(
    "/application/submit",
    {
      bodyLimit: 1024 + requestContextBodyLimit,
      preValidation: authorize,
      schema: writeSchema("submitOnboardingApplication", { body: submitBody }),
    },
    async (request, reply) => {
      const stamp = Date.parse(request.body.consentTimestamp);
      const now = Date.now();
      if (!(stamp >= now - consentWindowMs.past && stamp <= now + consentWindowMs.future))
        throw new ApplicationError(
          422,
          "CONSENT_TIMESTAMP_INVALID",
          "Consent time is not current",
          { reason: "ONBOARDING_CONSENT_TIMESTAMP_OUTSIDE_WINDOW" },
        );
      const healSubmittedLead = async (
        applicationId: string,
        mobile: string,
        sourceReviewId: string | null,
      ) => {
        try {
          await deps.linkLeadSubmitted?.({
            leadId: applicant(request).assist?.leadId,
            applicationId,
            ...(sourceReviewId
              ? {
                  correction: {
                    mobile,
                    sourceReviewId,
                    verifySourceApplication: async (leadAppId: string) => {
                      const leadApp = await core.getOnboardingApplication(
                        leadAppId,
                        coreContext(request),
                      );
                      return leadApp.reviewId === sourceReviewId;
                    },
                  },
                }
              : {}),
            kycSubmittedAt: new Date(),
            requestId: request.id,
          });
        } catch (error) {
          // The application is already submitted: a lead that cannot move must not fail it.
          if (!(error instanceof ApplicationError)) throw error;
          await record(request, "lead.link_failed", applicationId);
        }
      };
      const { current, email, onboardingConfig } = await load(request, reply);
      // A retry after a lost response reads the committed result.
      if (current.status === "submitted") {
        await healSubmittedLead(current.applicationId, current.mobile, current.sourceReviewId);
        assertAssistedDraftAccess(request, current);
        return applicationView(current, email, config, onboardingConfig);
      }
      const { consentTimestamp, ...write } = request.body;
      const view = await mutate(request, reply, {
        event: "application.submitted",
        meta: { consentTimestamp },
        gate: (state) => {
          if (state.readyToSubmit) return;
          throw incomplete(
            "ONBOARDING_SUBMIT_STEP_MISSING",
            state.currentStep === "submitted" ? "submit" : state.currentStep,
          );
        },
        run: (_current, clientRef) =>
          core.submitOnboardingApplication(
            current.applicationId,
            {
              ...write,
              clientRef,
              captureContext: toCaptureContext(context(request), request.ip),
            },
            coreContext(request),
          ),
      });
      await healSubmittedLead(current.applicationId, current.mobile, current.sourceReviewId);
      return view;
    },
  );
}
