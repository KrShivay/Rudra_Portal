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
import { setRequestActor } from "../../platform/logger.js";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";
import { slipContentTypes } from "../credit/types.js";
import { inspectSlip } from "../credit/slip-inspect.js";
import type { AuditWriter } from "../auth/service.js";
import { applicantAuthorization, type Applicant, type OnboardingAuth } from "./auth.js";
import { callCore, coreContext, scopedClientRef, sha256 } from "./core.js";
import {
  applicationStatus,
  applicationView,
  flow,
  hostedUrl,
  incomplete,
  stepUnavailable,
  supportFromConfig,
} from "./flow.js";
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
  documentParams,
  documentUploadQuery,
  emailBody,
  emailVerify,
  errors,
  esignStatusSchema,
  mobileChallenge,
  ocrBody,
  otpBody,
  panCheckBody,
  panDeclarationBody,
  pincodeParams,
  pincodeResultSchema,
  rekycSchema,
  sectionBody,
  sectionParams,
  sessionParams,
  startSchema,
  statusSchema,
  submitBody,
  tokenSchema,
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
  keyring: ReturnType<typeof createKeyring>;
  audit: AuditWriter;
  count?: (event: string) => void;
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

// Keep applicant bearer tokens out of agent routes (and report them clearly).
export function rejectApplicantTokensOutsideOnboarding(app: FastifyInstance) {
  app.addHook("onRequest", async (request) => {
    const path = request.url.split("?")[0] ?? "";
    if (
      applicantAuthorization.test(request.headers.authorization ?? "") &&
      !path.startsWith("/v1/onboarding/")
    )
      throw new ApplicationError(401, "APPLICANT_TOKEN_NOT_ACCEPTED", "Wrong credential type");
  });
}

export async function registerOnboardingRoutes(app: FastifyInstance, deps: OnboardingDependencies) {
  const { config, redis, core, auth, repository, keyring, audit } = deps;
  const api = app.withTypeProvider<ZodTypeProvider>();
  const applicants = new WeakMap<FastifyRequest, Applicant & { token: string }>();
  const applicant = (request: FastifyRequest) => applicants.get(request)!;

  // Agent cookies are never read here: only an applicant bearer token authorizes these routes.
  async function authorize(request: FastifyRequest) {
    const session = await auth.authorize(request.headers.authorization);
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
    applicationId: string,
    meta: Record<string, string | number | boolean | null> = {},
  ) {
    deps.count?.(event);
    await audit({
      action: `onboarding.${event}`,
      ip: request.ip,
      requestId: request.id,
      meta: { applicationId, ...meta },
    });
  }
  async function load(request: FastifyRequest, reply: FastifyReply) {
    const { applicationId } = applicant(request);
    const current = await callCore(reply, () =>
      core.getOnboardingApplication(applicationId, coreContext(request)),
    );
    return { current, email: await auth.verifiedEmail(applicationId) };
  }
  const idempotencyKey = (request: FastifyRequest) => request.headers["idempotency-key"] as string;

  // One write: gate by the approved flow, call Core with a scoped clientRef, audit, return the view.
  async function mutate(
    request: FastifyRequest,
    reply: FastifyReply,
    options: {
      event: string;
      meta?: Record<string, string | number | boolean | null>;
      bucket?: [string, number, number];
      gate?: (state: State, current: OnboardingApplication, email: string | null) => void;
      run: (
        current: OnboardingApplication,
        clientRef: string,
        email: string | null,
      ) => Promise<OnboardingApplication>;
    },
  ) {
    if (options.bucket) await limit(request, ...options.bucket);
    const { current, email } = await load(request, reply);
    options.gate?.(flow(current, email), current, email);
    const clientRef = scopedClientRef(current.applicationId, idempotencyKey(request));
    const updated = await callCore(reply, () => options.run(current, clientRef, email));
    await record(request, options.event, updated.applicationId, options.meta);
    return applicationView(updated, email, config);
  }
  const allow =
    (
      check: (state: State) => boolean,
      missing?: (state: State) => Parameters<typeof incomplete>[0],
    ) =>
    (state: State) => {
      if (check(state)) return;
      throw missing ? incomplete(missing(state)) : stepUnavailable();
    };
  const writeSchema = <const T extends object>(operationId: string, extra: T) => ({
    operationId,
    ...security,
    headers: writeHeaders,
    response: { 200: applicationSchema, ...errors },
    ...extra,
  });

  // ---- Applicant identity (public): mobile OTP, then an applicant bearer token.
  const challengeResponse = { 200: mobileChallenge, ...errors };
  api.post(
    "/sessions",
    {
      bodyLimit: 2048,
      schema: {
        operationId: "startOnboardingSession",
        body: startSchema,
        response: challengeResponse,
      },
    },
    async (request) => {
      const result = await auth.start({ kind: "new", ...request.body }, request.ip);
      deps.count?.("session.started");
      await audit({
        action: "onboarding.session.started",
        ip: request.ip,
        requestId: request.id,
        meta: { kind: "new" },
      });
      return result;
    },
  );
  api.post(
    "/rekyc-sessions",
    {
      bodyLimit: 2048,
      schema: { operationId: "startRekycSession", body: rekycSchema, response: challengeResponse },
    },
    async (request) => {
      const result = await auth.start({ kind: "rekyc", ...request.body }, request.ip);
      deps.count?.("session.started");
      await audit({
        action: "onboarding.session.started",
        ip: request.ip,
        requestId: request.id,
        meta: { kind: "rekyc" },
      });
      return result;
    },
  );
  api.post(
    "/sessions/:id/otp/resend",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "resendOnboardingOtp",
        params: sessionParams,
        response: challengeResponse,
      },
    },
    async (request) => auth.resend(request.params.id, request.ip),
  );
  api.post(
    "/sessions/:id/otp/verify",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "verifyOnboardingOtp",
        params: sessionParams,
        body: otpBody,
        response: { 200: tokenSchema, ...errors },
      },
    },
    async (request, reply) => {
      const current = await callCore(reply, () =>
        auth.verify(request.params.id, request.body.otp, request.ip, coreContext(request)),
      );
      const token = await auth.createToken(current.applicationId, current.mobile);
      const email = await auth.verifiedEmail(current.applicationId);
      deps.count?.("session.verified");
      await audit({
        action: "onboarding.session.verified",
        ip: request.ip,
        requestId: request.id,
        meta: {
          applicationId: current.applicationId,
          kind: current.sourceReviewId ? "rekyc" : "new",
        },
      });
      return { ...token, application: applicationView(current, email, config) };
    },
  );
  api.post(
    "/logout",
    {
      onRequest: authorize,
      schema: {
        operationId: "logoutOnboardingApplicant",
        ...security,
        response: { 200: z.object({ status: z.literal("ok") }), ...errors },
      },
    },
    async (request) => {
      const { token, applicationId } = applicant(request);
      await auth.revoke(token);
      await record(request, "session.revoked", applicationId);
      return { status: "ok" as const };
    },
  );

  // ---- Application state and sections.
  api.get(
    "/application",
    {
      onRequest: authorize,
      schema: {
        operationId: "getOnboardingApplication",
        ...security,
        response: { 200: applicationSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { current, email } = await load(request, reply);
      return applicationView(current, email, config);
    },
  );
  api.get(
    "/application/status",
    {
      onRequest: authorize,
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
          );
        return applicationStatus(current, false, review.decisionHistory[0], support);
      }
      return applicationStatus(current, false, undefined, support);
    },
  );
  api.put(
    "/application/sections/:section",
    {
      bodyLimit: 16 * 1024,
      onRequest: authorize,
      schema: writeSchema("saveOnboardingSection", { params: sectionParams, body: sectionBody }),
    },
    (request, reply) => {
      const { section } = request.params;
      return mutate(request, reply, {
        event: "section.saved",
        meta: { section },
        gate: allow((state) => state.editableSections.includes(section)),
        run: async (current, clientRef, email) => {
          const body = onboardingUpdateSectionSchema.parse({
            ...(request.body as object),
            section,
            clientRef,
          });
          if (body.section === "personal") {
            body.data.email = body.data.email.toLowerCase();
            if (email !== body.data.email)
              throw new ApplicationError(422, "EMAIL_NOT_VERIFIED", "Verify this email first");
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
      bodyLimit: 1024,
      onRequest: authorize,
      schema: {
        operationId: "startOnboardingEmailOtp",
        ...security,
        body: emailBody,
        response: { 200: challengeSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, "email-otp", 10, 600);
      const { current, email } = await load(request, reply);
      allow((state) => state.canVerifyEmail)(flow(current, email));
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
      bodyLimit: 1024,
      onRequest: authorize,
      schema: {
        operationId: "verifyOnboardingEmailOtp",
        ...security,
        body: emailVerify,
        response: { 200: applicationSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, "email-verify", 20, 600);
      const { current, email } = await load(request, reply);
      allow((state) => state.canVerifyEmail)(flow(current, email));
      await auth.verifyEmail(current.applicationId, request.body.challengeId, request.body.otp);
      await record(request, "email.verified", current.applicationId);
      return applicationView(current, await auth.verifiedEmail(current.applicationId), config);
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
      onRequest: authorize,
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
      onRequest: authorize,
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
      bodyLimit: 2048,
      onRequest: authorize,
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
      bodyLimit: 2048,
      onRequest: authorize,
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
      bodyLimit: 2048,
      onRequest: authorize,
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
      bodyLimit: 2048,
      onRequest: authorize,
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
      bodyLimit: 2048,
      onRequest: authorize,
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
      bodyLimit: 1024,
      onRequest: authorize,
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
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.get(
    "/application/wallet/:attemptId",
    {
      onRequest: authorize,
      schema: {
        operationId: "getOnboardingWallet",
        ...security,
        params: attemptParams,
        response: { 200: walletStatusSchema, ...errors },
      },
    },
    async (request, reply) => {
      const wallet = await callCore(reply, () =>
        core.getOnboardingWallet(
          applicant(request).applicationId,
          request.params.attemptId,
          coreContext(request),
        ),
      );
      hostedUrl(config, wallet.redirectUrl);
      return wallet;
    },
  );
  api.post(
    "/application/gstin-check",
    {
      bodyLimit: 1024,
      onRequest: authorize,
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
      bodyLimit: 2048,
      onRequest: authorize,
      schema: writeSchema("startOnboardingBankCheck", { body: bankStartBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "bank.check.started",
        bucket: ["bank", 10, 600],
        gate: allow((state) => state.canCheckBank),
        run: (current, clientRef) =>
          core.startOnboardingBankCheck(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.get(
    "/application/bank-checks/:attemptId",
    {
      onRequest: authorize,
      schema: {
        operationId: "getOnboardingBankCheck",
        ...security,
        params: attemptParams,
        response: { 200: bankStatusSchema, ...errors },
      },
    },
    (request, reply) =>
      callCore(reply, () =>
        core.getOnboardingBankCheck(
          applicant(request).applicationId,
          request.params.attemptId,
          coreContext(request),
        ),
      ),
  );
  api.post(
    "/application/bank-mismatch-consent",
    {
      bodyLimit: 1024,
      onRequest: authorize,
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
      bodyLimit: 1024,
      onRequest: authorize,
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
    if (state.inheritedAgreement) throw stepUnavailable();
  };
  api.post(
    "/application/agreement-consent",
    {
      bodyLimit: 1024,
      onRequest: authorize,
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
      bodyLimit: 1024,
      onRequest: authorize,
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
      onRequest: authorize,
      schema: {
        operationId: "downloadOnboardingAgreement",
        ...security,
        params: documentParams,
        response: { 200: z.unknown(), ...errors },
      },
    },
    async (request, reply) => {
      const file = await callCore(reply, () =>
        core.getOnboardingAgreement(
          applicant(request).applicationId,
          request.params.documentId,
          coreContext(request),
        ),
      );
      const data = verifiedKycDocumentBytes(file);
      if (!data)
        throw new ApplicationError(502, "UPSTREAM_INVALID", "The document could not be loaded");
      await record(request, "agreement.downloaded", applicant(request).applicationId);
      return sendFile(reply, file.contentType, data, "agreement.pdf");
    },
  );
  api.post(
    "/application/esign",
    {
      bodyLimit: 1024,
      onRequest: authorize,
      schema: writeSchema("startOnboardingEsign", { body: versionBody }),
    },
    (request, reply) =>
      mutate(request, reply, {
        event: "esign.started",
        bucket: ["esign", 10, 600],
        gate: (state, current) => {
          review(state);
          if (!current.agreementConsent || !current.agreement) throw incomplete("review");
        },
        run: (current, clientRef) =>
          core.startOnboardingEsign(
            current.applicationId,
            { ...request.body, clientRef },
            coreContext(request),
          ),
      }),
  );
  api.get(
    "/application/esign/:attemptId",
    {
      onRequest: authorize,
      schema: {
        operationId: "getOnboardingEsign",
        ...security,
        params: attemptParams,
        response: { 200: esignStatusSchema, ...errors },
      },
    },
    async (request, reply) => {
      const esign = await callCore(reply, () =>
        core.getOnboardingEsign(
          applicant(request).applicationId,
          request.params.attemptId,
          coreContext(request),
        ),
      );
      hostedUrl(config, esign.redirectUrl);
      return esign;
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
  const unsupportedFile = (status: 415 | 422) =>
    new ApplicationError(status, "UNSUPPORTED_FILE", "Upload a PNG, JPEG or PDF file");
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
            throw new ApplicationError(413, "FILE_TOO_LARGE", "File is larger than 5 MiB");
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") throw unsupportedFile(415);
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
        if (!type) throw unsupportedFile(415);
        const bytes = request.body;
        if (!Buffer.isBuffer(bytes) || !inspectSlip(type, bytes)) throw unsupportedFile(422);
        const { type: documentType, expectedVersion } = request.query;
        return mutate(request, reply, {
          event: "document.uploaded",
          meta: { type: documentType },
          bucket: ["upload", 30, 600],
          gate: allow((state) => state.allowedDocumentTypes.includes(documentType)),
          run: async (current, clientRef) => {
            const digest = sha256(bytes);
            const body = onboardingRegisterDocumentSchema.parse({
              clientRef,
              expectedVersion,
              type: documentType,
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
      onRequest: authorize,
      schema: {
        operationId: "downloadOnboardingDocument",
        ...security,
        params: documentParams,
        response: { 200: z.unknown(), ...errors },
      },
    },
    async (request, reply) => {
      const { current } = await load(request, reply);
      // Only documents registered on this applicant's own application can be read.
      const document = current.documents.find(
        (item) => item.documentId === request.params.documentId,
      );
      const envelope =
        document &&
        (await repository.document(current.applicationId, document.type, document.sha256));
      if (!document || !envelope)
        throw new ApplicationError(404, "NOT_FOUND", "Resource not found");
      const data = Buffer.from(unseal(keyring, envelope), "base64");
      if (data.length !== document.sizeBytes || sha256(data) !== document.sha256)
        throw new ApplicationError(502, "UPSTREAM_INVALID", "The document could not be loaded");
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
      bodyLimit: 1024,
      onRequest: authorize,
      schema: writeSchema("submitOnboardingApplication", { body: submitBody }),
    },
    async (request, reply) => {
      const stamp = Date.parse(request.body.consentTimestamp);
      const now = Date.now();
      if (!(stamp >= now - consentWindowMs.past && stamp <= now + consentWindowMs.future))
        throw new ApplicationError(422, "CONSENT_TIMESTAMP_INVALID", "Consent time is not current");
      const { current, email } = await load(request, reply);
      // A retry after a lost response reads the committed result.
      if (current.status === "submitted") return applicationView(current, email, config);
      const { consentTimestamp, ...write } = request.body;
      return mutate(request, reply, {
        event: "application.submitted",
        meta: { consentTimestamp },
        gate: (state) => {
          if (state.readyToSubmit) return;
          throw incomplete(state.currentStep === "submitted" ? "submit" : state.currentStep);
        },
        run: (_current, clientRef) =>
          core.submitOnboardingApplication(
            current.applicationId,
            { ...write, clientRef },
            coreContext(request),
          ),
      });
    },
  );
}
