import type { PgTransferResponse } from "./contract/pg-transfers.js";
import type { OnboardingApplication } from "./contract/onboarding.js";
import type { OnboardingOperationId } from "./contract/onboarding-operations.js";
import { SpanKind } from "@opentelemetry/api";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { Agent, fetch as undiciFetch, type Response as UndiciResponse } from "undici";
import { getRequestGeo } from "../platform/request-geo.js";
import type { Config } from "../platform/config.js";
import { activeTraceparent, traceOperation } from "../platform/tracing.js";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "./contract/client.js";
import { coreOperations, type CoreOperation, type CoreOperationId } from "./contract/paths.js";
import { coreHeaders, coreProblemSchema, serviceCodeSchema } from "./contract/schemas.js";
import type { CoreKey, CoreMetrics, CoreOutcome } from "./metrics.js";
import { createBreaker } from "./resilience/breaker.js";
import { createBulkhead } from "./resilience/bulkhead.js";

const isoOffsetDatetimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[+-]\d{2}:\d{2}$/;

// Java serializers may emit explicit offsets (+00:00, +05:30) despite the Z contract rule.
function normalizeCoreTimestamps(value: unknown): unknown {
  if (typeof value === "string") {
    if (!isoOffsetDatetimePattern.test(value)) return value;
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? value : new Date(ms).toISOString();
  }
  if (Array.isArray(value)) return value.map(normalizeCoreTimestamps);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = normalizeCoreTimestamps(v);
    return out;
  }
  return value;
}

export function createHttpCoreClient(
  config: Config,
  options: {
    fetch?: typeof fetch;
    metrics?: CoreMetrics;
    now?: () => number;
    logger?: {
      info?(obj: object, msg: string): void;
      error?(obj: object, msg: string): void;
      warn(obj: object, msg: string): void;
    };
  } = {},
): CoreClient {
  const { CORE_BASE_URL, CORE_TLS_CA_FILE, CORE_TLS_CERT_FILE, CORE_TLS_KEY_FILE } = config;
  const dispatcher =
    new URL(CORE_BASE_URL).protocol === "https:" && CORE_TLS_CERT_FILE && CORE_TLS_KEY_FILE
      ? new Agent({
          connect: {
            ca: CORE_TLS_CA_FILE ? readFileSync(CORE_TLS_CA_FILE) : undefined,
            cert: readFileSync(CORE_TLS_CERT_FILE),
            key: readFileSync(CORE_TLS_KEY_FILE),
            rejectUnauthorized: true,
          },
        })
      : undefined;
  const fetcher = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const bulkhead = createBulkhead(config.CORE_BULKHEAD_LIMIT);
  const breaker = createBreaker({
    volume: config.CORE_BREAKER_VOLUME,
    errorPercent: config.CORE_BREAKER_ERROR_PERCENT,
    resetMs: config.CORE_BREAKER_RESET_MS,
    now,
    onChange: (key, open) => options.metrics?.breaker(key as CoreKey, open),
  });
  let closed = false;

  async function call(
    id: CoreOperationId,
    key: CoreKey,
    context: CoreCallContext,
    params?: Record<string, string>,
    query?: object,
    body?: object,
  ): Promise<{ value: unknown; status: number }> {
    const operation: CoreOperation = coreOperations[id];
    const path = operation.path.replace(/:([A-Za-z][A-Za-z0-9]*)/g, (_match, name: string) =>
      encodeURIComponent(params?.[name] ?? ""),
    );
    const url = new URL(path, config.CORE_BASE_URL);
    if (operation.query) {
      const parsed = operation.query.parse(query ?? {});
      for (const [name, value] of Object.entries(parsed))
        if (value !== undefined) url.searchParams.set(name, String(value));
    }
    const headers: Record<string, string> = {
      accept: "application/json",
      [coreHeaders.requestId]: context.requestId,
    };
    if (context.traceparent) headers[coreHeaders.traceparent] = context.traceparent;
    if (operation.requiresIdempotencyKey)
      headers[coreHeaders.idempotencyKey] = (body as { clientRef: string }).clientRef;
    if (operation.method !== "GET") {
      const geo = context.geo ?? getRequestGeo();
      if (geo) headers[coreHeaders.agentGeo] = JSON.stringify(geo);
    }
    if (body) headers["content-type"] = "application/json";

    const attempt = async () => {
      if (closed) throw new CoreUnavailableError("connect_failed");
      context.signal?.throwIfAborted();
      let release: () => void;
      try {
        const releaseSlot = bulkhead.acquire(key);
        options.metrics?.inFlight?.(key, 1);
        release = () => {
          releaseSlot();
          options.metrics?.inFlight?.(key, -1);
        };
      } catch (error) {
        if (error instanceof CoreUnavailableError) options.metrics?.reject(key, "bulkhead_full");
        throw error;
      }
      let finish: (failure: boolean | null) => void;
      try {
        finish = breaker.acquire(key);
      } catch (error) {
        release();
        if (error instanceof CoreUnavailableError) options.metrics?.reject(key, "circuit_open");
        throw error;
      }
      const started = now();
      let outcome: CoreOutcome = "success";
      let failure: boolean | null = false;
      const timeout = AbortSignal.timeout(
        operation.requiresIdempotencyKey ? config.CORE_TIMEOUT_MS : config.CORE_READ_TIMEOUT_MS,
      );
      const signal = context.signal ? AbortSignal.any([context.signal, timeout]) : timeout;
      try {
        const response = await traceOperation<Response | UndiciResponse>(
          id,
          SpanKind.CLIENT,
          () => {
            const traceparent = activeTraceparent();
            const init = {
              method: operation.method,
              headers: traceparent
                ? { ...headers, [coreHeaders.traceparent]: traceparent }
                : headers,
              signal,
              ...(body ? { body: JSON.stringify(body) } : {}),
            };
            return dispatcher
              ? undiciFetch(url, { ...init, dispatcher, redirect: "error" })
              : fetcher(url, init);
          },
          { "rd.core.service": key },
        );
        if (response.status === 204 && operation.responses[204])
          return { value: undefined, status: 204 };
        let data: unknown;
        try {
          data = await response.json();
        } catch (error) {
          if (signal.aborted) throw error;
          throw new CoreOutcomeUnknownError("invalid_response");
        }
        // A report table contains display strings, even when a cell resembles a timestamp.
        const normalized =
          id === "getPgReport" && response.ok ? data : normalizeCoreTimestamps(data);
        if (response.status >= 200 && response.status < 300) {
          const schema = operation.responses[response.status];
          const result = schema?.safeParse(normalized);
          if (!result?.success) throw new CoreOutcomeUnknownError("invalid_response");
          return { value: result.data, status: response.status };
        }
        if (
          typeof normalized === "object" &&
          normalized !== null &&
          "reason" in normalized &&
          !coreProblemSchema.shape.reason.safeParse(normalized.reason).success
        )
          delete (normalized as { reason?: unknown }).reason;
        const problem = coreProblemSchema.safeParse(normalized);
        if (!problem.success || response.status < 400 || response.status >= 600)
          throw new CoreOutcomeUnknownError("invalid_response");
        const retryHeader = response.headers.get("retry-after");
        const retryAfter =
          retryHeader && /^\d+$/.test(retryHeader.trim()) ? Number(retryHeader) : undefined;
        if (response.status === 503)
          throw new CoreUnavailableError("upstream_503", retryAfter, problem.data.reason);
        if (
          response.status === 404 &&
          ((id === "findTransaction" && problem.data.code === "TRANSACTION_NOT_FOUND") ||
            (id === "findNetworkTransfer" && problem.data.code === "NETWORK_TRANSFER_NOT_FOUND") ||
            (id === "findCmsPayment" && problem.data.code === "CMS_PAYMENT_NOT_FOUND") ||
            (id === "findLicPayment" && problem.data.code === "LIC_PAYMENT_NOT_FOUND") ||
            (id === "findPgPayment" && problem.data.code === "PG_PAYMENT_NOT_FOUND"))
        ) {
          if (problem.data.reason) {
            options.logger?.warn(
              {
                code: problem.data.code,
                reason: problem.data.reason,
                requestId: context.requestId,
                status: 404,
              },
              "Core lookup found no match",
            );
          }
          return { value: null, status: response.status };
        }
        throw new CoreProblemError(
          response.status,
          problem.data.code,
          retryAfter,
          problem.data.availableAt,
          problem.data.reason,
        );
      } catch (error) {
        if (context.signal?.aborted && signal.reason === context.signal.reason) {
          outcome = "caller_abort";
          failure = null;
          throw context.signal.reason;
        }
        if (timeout.aborted && signal.reason === timeout.reason) {
          outcome = "timeout";
          failure = true;
          throw new CoreOutcomeUnknownError("timeout");
        }
        if (error instanceof CoreProblemError) {
          outcome = "problem";
          failure = error.status >= 500;
          throw error;
        }
        if (error instanceof CoreUnavailableError) {
          outcome = error.reason === "upstream_503" ? "upstream_503" : "connect_failed";
          failure = true;
          throw error;
        }
        if (error instanceof CoreOutcomeUnknownError) {
          outcome = error.reason;
          failure = true;
          throw error;
        }
        const code = (error as { cause?: { code?: string } } | null)?.cause?.code;
        if (code && ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"].includes(code)) {
          outcome = "connect_failed";
          failure = true;
          throw new CoreUnavailableError("connect_failed");
        }
        outcome = "network";
        failure = true;
        throw new CoreOutcomeUnknownError("network");
      } finally {
        finish(failure);
        release();
        options.metrics?.observe(id, key, outcome, Math.max(0, now() - started) / 1000);
      }
    };
    const callStarted = now();
    let retries = 0;
    const logFailure = (error: unknown) => {
      const code =
        error instanceof CoreProblemError
          ? error.code
          : error instanceof CoreUnavailableError || error instanceof CoreOutcomeUnknownError
            ? error.reason
            : "caller_abort";
      const upstreamProblem = error instanceof CoreProblemError;
      const upstreamUnavailable =
        error instanceof CoreUnavailableError && error.reason === "upstream_503";
      const fields = {
        method: operation.method,
        route: operation.path,
        ...(error instanceof CoreProblemError ? { status: error.status } : {}),
        ...(error instanceof CoreUnavailableError && error.reason === "upstream_503"
          ? { status: 503 }
          : {}),
        ms: Math.max(0, Math.round((now() - callStarted) * 100) / 100),
        requestId: context.requestId,
        retries,
        code,
        reason: upstreamProblem
          ? (error.reason ?? null)
          : upstreamUnavailable
            ? (error.coreReason ?? null)
            : null,
      };
      if (
        (upstreamUnavailable || (upstreamProblem && error.status >= 500)) &&
        options.logger?.error
      )
        options.logger.error(fields, "Core call failed");
      else options.logger?.warn(fields, "Core call failed");
    };
    const logSuccess = (result: { value: unknown; status: number }) => {
      options.logger?.info?.(
        {
          method: operation.method,
          route: operation.path,
          status: result.status,
          ms: Math.max(0, Math.round((now() - callStarted) * 100) / 100),
          requestId: context.requestId,
          retries,
        },
        "Core call completed",
      );
      return result;
    };
    try {
      return logSuccess(await attempt());
    } catch (error) {
      if (
        operation.method !== "GET" ||
        !(error instanceof CoreUnavailableError) ||
        !(
          error.reason === "connect_failed" ||
          (error.reason === "upstream_503" && (error.retryAfterSeconds ?? 0) <= 1)
        ) ||
        closed
      ) {
        logFailure(error);
        throw error;
      }
      try {
        await delay(100 + Math.floor(Math.random() * 201), undefined, { signal: context.signal });
      } catch (delayError) {
        const finalError = context.signal?.aborted ? context.signal.reason : delayError;
        logFailure(finalError);
        throw finalError;
      }
      retries = 1;
      try {
        return logSuccess(await attempt());
      } catch (retryError) {
        logFailure(retryError);
        throw retryError;
      }
    }
  }
  const kycCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "kyc", context, params, query, body)).value as T;
  const subAgentCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "subagents", context, params, query, body)).value as T;
  const networkCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "network", context, params, query, body)).value as T;
  const cmsCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "cms", context, params, query, body)).value as T;
  const insuranceCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "insurance", context, params, query, body)).value as T;
  const pgCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "pg", context, params, query, body)).value as T;
  const upiCall = async <T>(
    id: CoreOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ) => (await call(id, "upi", context, params, query, body)).value as T;
  const walletOrigins = config.HOSTED_PROVIDERS.aadhaarWallet.allowedOrigins;
  const esignOrigins = config.HOSTED_PROVIDERS.esign.allowedOrigins;
  const checkHostedOrigin = (url: string | undefined, allowedOrigins: readonly string[]) => {
    if (!url) return;
    const parsed = URL.parse(url);
    if (!parsed || parsed.protocol !== "https:" || parsed.username || parsed.password)
      throw new CoreOutcomeUnknownError("invalid_response");
    if (allowedOrigins.length && !allowedOrigins.includes(parsed.origin))
      throw new CoreOutcomeUnknownError("invalid_response");
  };
  const onboardingCall = async <T>(
    id: OnboardingOperationId,
    context: CoreCallContext,
    params: Record<string, string>,
    body?: object,
  ): Promise<T> => {
    const result = await kycCall<Partial<OnboardingApplication> & { redirectUrl?: string }>(
      id,
      context,
      params,
      undefined,
      body,
    );
    if (id === "getOnboardingWallet") checkHostedOrigin(result.redirectUrl, walletOrigins);
    else if (id === "getOnboardingEsign") checkHostedOrigin(result.redirectUrl, esignOrigins);
    checkHostedOrigin(result.wallet?.redirectUrl, walletOrigins);
    checkHostedOrigin(result.esign?.redirectUrl, esignOrigins);
    return result as T;
  };
  return {
    createOnboardingApplication: (body, context) =>
      onboardingCall("createOnboardingApplication", context, {}, body),
    createRekycApplication: (body, context) =>
      onboardingCall("createRekycApplication", context, {}, body),
    getOnboardingApplication: (applicationId, context) =>
      onboardingCall("getOnboardingApplication", context, { applicationId }),
    updateOnboardingSection: (applicationId, body, context) =>
      onboardingCall("updateOnboardingSection", context, { applicationId }, body),
    registerOnboardingDocument: (applicationId, body, context) =>
      onboardingCall("registerOnboardingDocument", context, { applicationId }, body),
    checkOnboardingPan: (applicationId, body, context) =>
      onboardingCall("checkOnboardingPan", context, { applicationId }, body),
    declareOnboardingPanName: (applicationId, body, context) =>
      onboardingCall("declareOnboardingPanName", context, { applicationId }, body),
    startOnboardingAadhaarOtp: (applicationId, body, context) =>
      onboardingCall("startOnboardingAadhaarOtp", context, { applicationId }, body),
    resendOnboardingAadhaarOtp: (applicationId, body, context) =>
      onboardingCall("resendOnboardingAadhaarOtp", context, { applicationId }, body),
    verifyOnboardingAadhaarOtp: (applicationId, body, context) =>
      onboardingCall("verifyOnboardingAadhaarOtp", context, { applicationId }, body),
    startOnboardingWallet: (applicationId, body, context) =>
      onboardingCall("startOnboardingWallet", context, { applicationId }, body),
    getOnboardingWallet: (applicationId, attemptId, context) =>
      onboardingCall("getOnboardingWallet", context, { applicationId, attemptId }),
    checkOnboardingGstin: (applicationId, body, context) =>
      onboardingCall("checkOnboardingGstin", context, { applicationId }, body),
    lookupOnboardingPincode: (pincode, context) =>
      onboardingCall("lookupOnboardingPincode", context, { pincode }),
    lookupOnboardingIfsc: (ifsc, context) =>
      onboardingCall("lookupOnboardingIfsc", context, { ifsc }),
    startOnboardingBankCheck: (applicationId, body, context) =>
      onboardingCall("startOnboardingBankCheck", context, { applicationId }, body),
    getOnboardingBankCheck: (applicationId, attemptId, context) =>
      onboardingCall("getOnboardingBankCheck", context, { applicationId, attemptId }),
    acceptOnboardingBankMismatch: (applicationId, body, context) =>
      onboardingCall("acceptOnboardingBankMismatch", context, { applicationId }, body),
    runOnboardingBankOcr: (applicationId, body, context) =>
      onboardingCall("runOnboardingBankOcr", context, { applicationId }, body),
    consentOnboardingAgreement: (applicationId, body, context) =>
      onboardingCall("consentOnboardingAgreement", context, { applicationId }, body),
    generateOnboardingAgreement: (applicationId, body, context) =>
      onboardingCall("generateOnboardingAgreement", context, { applicationId }, body),
    getOnboardingAgreement: (applicationId, documentId, context) =>
      onboardingCall("getOnboardingAgreement", context, { applicationId, documentId }),
    startOnboardingEsign: (applicationId, body, context) =>
      onboardingCall("startOnboardingEsign", context, { applicationId }, body),
    getOnboardingEsign: (applicationId, attemptId, context) =>
      onboardingCall("getOnboardingEsign", context, { applicationId, attemptId }),
    submitOnboardingApplication: (applicationId, body, context) =>
      onboardingCall("submitOnboardingApplication", context, { applicationId }, body),
    listKycReviewChanges: (query, context) => kycCall("listKycReviewChanges", context, {}, query),
    listKycReviews: (query, context) => kycCall("listKycReviews", context, {}, query),
    getKycReview: (reviewId, context) => kycCall("getKycReview", context, { reviewId }),
    getKycReviewDocument: (reviewId, documentId, context) =>
      kycCall("getKycReviewDocument", context, { reviewId, documentId }),
    classifyKycReviewDocument: (reviewId, documentId, body, context) =>
      kycCall("classifyKycReviewDocument", context, { reviewId, documentId }, undefined, body),
    decideKycReview: (reviewId, body, context) =>
      kycCall("decideKycReview", context, { reviewId }, undefined, body),
    correctKycProfile: (reviewId, body, context) =>
      kycCall("correctKycProfile", context, { reviewId }, undefined, body),
    listKycReviewReasons: (context, query) => kycCall("listKycReviewReasons", context, {}, query),
    createKycReviewReason: (body, context) =>
      kycCall("createKycReviewReason", context, {}, undefined, body),
    updateKycReviewReason: (code, body, context) =>
      kycCall("updateKycReviewReason", context, { code }, undefined, body),
    retireKycReviewReason: (code, body, context) =>
      kycCall("retireKycReviewReason", context, { code }, undefined, body),
    restoreKycReviewReason: (code, body, context) =>
      kycCall("restoreKycReviewReason", context, { code }, undefined, body),
    getAgentKyc: (agentId, context) => kycCall("getAgentKyc", context, { agentId }),
    lookupAgent: (body, context) => kycCall("lookupAgent", context, {}, undefined, body),
    startAgentKycOtp: (agentId, body, context) =>
      kycCall("startAgentKycOtp", context, { agentId }, undefined, body),
    resendAgentKycOtp: (agentId, body, context) =>
      kycCall("resendAgentKycOtp", context, { agentId }, undefined, body),
    verifyAgentKycOtp: (agentId, body, context) =>
      kycCall("verifyAgentKycOtp", context, { agentId }, undefined, body),
    submitAgentKycBiometric: (agentId, body, context) =>
      kycCall("submitAgentKycBiometric", context, { agentId }, undefined, body),
    getAgentKycRecord: (agentId, context) => kycCall("getAgentKycRecord", context, { agentId }),
    getAgentKycDocument: (agentId, documentId, context) =>
      kycCall("getAgentKycDocument", context, { agentId, documentId }),
    getPartnerKycRecord: (agentId, partnerAgentId, context) =>
      kycCall("getPartnerKycRecord", context, { agentId, partnerAgentId }),
    getPartnerKycDocument: (agentId, partnerAgentId, documentId, context) =>
      kycCall("getPartnerKycDocument", context, { agentId, partnerAgentId, documentId }),
    listPartnerKyc: (agentId, query, context) =>
      kycCall("listPartnerKyc", context, { agentId }, query),
    listNetworkMembers: (agentId, query, context) =>
      networkCall("listNetworkMembers", context, { agentId }, undefined, query),
    lookupNetworkRecipient: (agentId, body, context) =>
      networkCall("lookupNetworkRecipient", context, { agentId }, undefined, body),
    quoteNetworkTransfer: (agentId, body, context) =>
      networkCall("quoteNetworkTransfer", context, { agentId }, undefined, body),
    async createNetworkTransfer(agentId, body, context) {
      const { value, status } = await call(
        "createNetworkTransfer",
        "network",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        transfer: value as Awaited<ReturnType<CoreClient["createNetworkTransfer"]>>["transfer"],
        replayed: status === 200,
      };
    },
    async createNetworkReversal(agentId, body, context) {
      const { value, status } = await call(
        "createNetworkReversal",
        "network",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        transfer: value as Awaited<ReturnType<CoreClient["createNetworkReversal"]>>["transfer"],
        replayed: status === 200,
      };
    },
    listNetworkTransfers: (agentId, query, context) =>
      networkCall("listNetworkTransfers", context, { agentId }, query),
    getNetworkTransfer: (agentId, id, context) =>
      networkCall("getNetworkTransfer", context, { agentId, id }),
    findNetworkTransfer: (agentId, clientRef, context) =>
      networkCall("findNetworkTransfer", context, { agentId, clientRef }),
    getNetworkConsent: (agentId, context) => networkCall("getNetworkConsent", context, { agentId }),
    setNetworkConsent: (agentId, body, context) =>
      networkCall("setNetworkConsent", context, { agentId }, undefined, body),
    setNetworkReversalConsent: (agentId, body, context) =>
      networkCall("setNetworkReversalConsent", context, { agentId }, undefined, body),
    lookupCmsEmployee: (agentId, code, context) =>
      cmsCall("lookupCmsEmployee", context, { agentId, code }),
    quoteCmsDeposition: (agentId, body, context) =>
      cmsCall("quoteCmsDeposition", context, { agentId }, undefined, body),
    async initiateCmsDeposition(agentId, body, context) {
      const { value, status } = await call(
        "initiateCmsDeposition",
        "cms",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        deposition: value as Awaited<ReturnType<CoreClient["initiateCmsDeposition"]>>["deposition"],
        replayed: status === 200,
      };
    },
    getCmsDeposition: (agentId, id, context) =>
      cmsCall("getCmsDeposition", context, { agentId, id }),
    verifyCmsDeposition: (agentId, id, body, context) =>
      cmsCall("verifyCmsDeposition", context, { agentId, id }, undefined, body),
    resendCmsDepositionOtp: (agentId, id, body, context) =>
      cmsCall("resendCmsDepositionOtp", context, { agentId, id }, undefined, body),
    listCmsBillers: (agentId, context) => cmsCall("listCmsBillers", context, { agentId }),
    fetchCmsReference: (agentId, body, context) =>
      cmsCall("fetchCmsReference", context, { agentId }, undefined, body),
    quoteCmsPayment: (agentId, body, context) =>
      cmsCall("quoteCmsPayment", context, { agentId }, undefined, body),
    listCmsPayments: (agentId, query, context) =>
      cmsCall("listCmsPayments", context, { agentId }, query),
    getCmsPayment: (agentId, id, context) => cmsCall("getCmsPayment", context, { agentId, id }),
    findCmsPayment: (agentId, clientRef, context) =>
      cmsCall("findCmsPayment", context, { agentId, clientRef }),
    async payCms(agentId, body, context) {
      const { value, status } = await call("payCms", "cms", context, { agentId }, undefined, body);
      return {
        payment: value as Awaited<ReturnType<CoreClient["payCms"]>>["payment"],
        replayed: status === 200,
      };
    },
    listInsuranceRenewals: (agentId, body, context) =>
      insuranceCall("listInsuranceRenewals", context, { agentId }, undefined, body),
    listInsurancePartners: async (context) =>
      (await call("listInsurancePartners", "insurance", context)).value as Awaited<
        ReturnType<CoreClient["listInsurancePartners"]>
      >,
    getInsuranceRenewalRedirect: (agentId, id, context) =>
      insuranceCall("getInsuranceRenewalRedirect", context, { agentId, id }),
    fetchLicPolicy: (agentId, body, context) =>
      insuranceCall("fetchLicPolicy", context, { agentId }, undefined, body),
    quoteLicPremium: (agentId, body, context) =>
      insuranceCall("quoteLicPremium", context, { agentId }, undefined, body),
    listLicPayments: (agentId, query, context) =>
      insuranceCall("listLicPayments", context, { agentId }, query),
    getLicPayment: (agentId, id, context) =>
      insuranceCall("getLicPayment", context, { agentId, id }),
    findLicPayment: (agentId, clientRef, context) =>
      insuranceCall("findLicPayment", context, { agentId, clientRef }),
    async payLicPremium(agentId, body, context) {
      const { value, status } = await call(
        "payLicPremium",
        "insurance",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        payment: value as Awaited<ReturnType<CoreClient["payLicPremium"]>>["payment"],
        replayed: status === 200,
      };
    },
    async pgTransfer(operation, context, params, query, body) {
      const { value, status } = await call(operation, "pg", context, params, query, body);
      return { value: value as PgTransferResponse<typeof operation>, replayed: status === 200 };
    },
    getPgConfig: (agentId, context) => pgCall("getPgConfig", context, { agentId }),
    listPgBillers: (agentId, context) => pgCall("listPgBillers", context, { agentId }),
    fetchPgBill: (agentId, body, context) =>
      pgCall("fetchPgBill", context, { agentId }, undefined, body),
    lookupPgBin: (agentId, body, context) =>
      pgCall("lookupPgBin", context, { agentId }, undefined, body),
    quotePg: (agentId, body, context) => pgCall("quotePg", context, { agentId }, undefined, body),
    async createPgSession(agentId, body, context) {
      const { value, status } = await call(
        "createPgSession",
        "pg",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        session: value as Awaited<ReturnType<CoreClient["createPgSession"]>>["session"],
        replayed: status === 200,
      };
    },
    listPgPayments: (agentId, query, context) =>
      pgCall("listPgPayments", context, { agentId }, query),
    getPgPayment: (agentId, id, context) => pgCall("getPgPayment", context, { agentId, id }),
    findPgPayment: (agentId, clientRef, context) =>
      pgCall("findPgPayment", context, { agentId, clientRef }),
    listPgAccounts: (agentId, context) => pgCall("listPgAccounts", context, { agentId }),
    addPgAccount: (agentId, body, context) =>
      pgCall("addPgAccount", context, { agentId }, undefined, body),
    verifyPgAccount: (agentId, id, body, context) =>
      pgCall("verifyPgAccount", context, { agentId, id }, undefined, body),
    setPgAccountStatus: (agentId, id, body, context) =>
      pgCall("setPgAccountStatus", context, { agentId, id }, undefined, body),
    lookupPgIfsc: (agentId, body, context) =>
      pgCall("lookupPgIfsc", context, { agentId }, undefined, body),
    verifyPgBankAccount: (agentId, body, context) =>
      pgCall("verifyPgBankAccount", context, { agentId }, undefined, body),
    lookupPgCustomer: (agentId, body, context) =>
      pgCall("lookupPgCustomer", context, { agentId }, undefined, body),
    sendPgCustomerOtp: (agentId, customerId, body, context) =>
      pgCall("sendPgCustomerOtp", context, { agentId, customerId }, undefined, body),
    verifyPgCustomerOtp: (agentId, customerId, body, context) =>
      pgCall("verifyPgCustomerOtp", context, { agentId, customerId }, undefined, body),
    startPgCustomerKyc: (agentId, customerId, body, context) =>
      pgCall("startPgCustomerKyc", context, { agentId, customerId }, undefined, body),
    getPgCustomerKyc: (agentId, customerId, context) =>
      pgCall("getPgCustomerKyc", context, { agentId, customerId }),
    updatePgCustomerProfile: (agentId, customerId, body, context) =>
      pgCall("updatePgCustomerProfile", context, { agentId, customerId }, undefined, body),
    listPgCustomerAccounts: (agentId, customerId, context) =>
      pgCall("listPgCustomerAccounts", context, { agentId, customerId }),
    verifyPgCustomerBankAccount: (agentId, customerId, body, context) =>
      pgCall("verifyPgCustomerBankAccount", context, { agentId, customerId }, undefined, body),
    addPgCustomerAccount: (agentId, customerId, body, context) =>
      pgCall("addPgCustomerAccount", context, { agentId, customerId }, undefined, body),
    getPgWallet: (agentId, context) => pgCall("getPgWallet", context, { agentId }),
    quotePgSettlement: (agentId, body, context) =>
      pgCall("quotePgSettlement", context, { agentId }, undefined, body),
    async createPgSettlement(agentId, body, context) {
      const { status, value } = await call(
        "createPgSettlement",
        "pg",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        settlement: value as Awaited<ReturnType<CoreClient["createPgSettlement"]>>["settlement"],
        replayed: status === 200,
      };
    },
    getPgStats: (agentId, query, context) => pgCall("getPgStats", context, { agentId }, query),
    listPgReports: (agentId, context) => pgCall("listPgReports", context, { agentId }),
    getPgReport: (agentId, reportId, query, context) =>
      pgCall("getPgReport", context, { agentId, reportId }, query),
    exportPgReport: (agentId, reportId, query, context) =>
      pgCall("exportPgReport", context, { agentId, reportId }, query),
    getDmtConfig: async (context) =>
      (await call("getDmtConfig", "bc", context)).value as Awaited<
        ReturnType<CoreClient["getDmtConfig"]>
      >,
    listDmtBanks: async (context) =>
      (await call("listDmtBanks", "bc", context)).value as Awaited<
        ReturnType<CoreClient["listDmtBanks"]>
      >,
    getDmtChunk: async (agentId, clientRef, chunkId, context) =>
      (await call("getDmtChunk", "bc", context, { agentId, clientRef, chunkId })).value as Awaited<
        ReturnType<CoreClient["getDmtChunk"]>
      >,
    getAepsLimits: async (context) =>
      (await call("getAepsLimits", "aeps", context)).value as Awaited<
        ReturnType<CoreClient["getAepsLimits"]>
      >,
    startAepsIntent: async (agentId, body, context) =>
      (await call("startAepsIntent", "aeps", context, { agentId }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["startAepsIntent"]>>,
    proveAepsIntent: async (agentId, intentId, body, context) =>
      (await call("proveAepsIntent", "aeps", context, { agentId, intentId }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["proveAepsIntent"]>>,
    getDynamicQrLimits: (agentId, context) => upiCall("getDynamicQrLimits", context, { agentId }),
    async createDynamicQr(agentId, body, context) {
      const { value, status } = await call(
        "createDynamicQr",
        "upi",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        collection: value as Awaited<ReturnType<CoreClient["getDynamicQr"]>>,
        replayed: status === 200,
      };
    },
    getDynamicQr: (agentId, id, context) => upiCall("getDynamicQr", context, { agentId, id }),
    listDynamicQr: (agentId, query, context) =>
      upiCall("listDynamicQr", context, { agentId }, query),
    getUpiLimits: (agentId, context) => upiCall("getUpiLimits", context, { agentId }),
    quoteUpi: (agentId, body, context) =>
      upiCall("quoteUpi", context, { agentId }, undefined, body),
    async createUpiCollection(agentId, body, context) {
      const { value, status } = await call(
        "createUpiCollection",
        "upi",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        collection: value as Awaited<ReturnType<CoreClient["getUpiCollection"]>>,
        replayed: status === 200,
      };
    },
    listUpiCollections: (agentId, query, context) =>
      upiCall("listUpiCollections", context, { agentId }, query),
    getUpiCollection: (agentId, id, context) =>
      upiCall("getUpiCollection", context, { agentId, id }),
    cancelUpiCollection: (agentId, id, context) =>
      upiCall("cancelUpiCollection", context, { agentId, id }),
    listSubAgentStates: (agentId, context) =>
      subAgentCall("listSubAgentStates", context, { agentId }),
    listSubAgents: (agentId, query, context) =>
      subAgentCall("listSubAgents", context, { agentId }, query),
    async createSubAgent(agentId, body, context) {
      const { value, status } = await call(
        "createSubAgent",
        "subagents",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        subAgent: value as Awaited<ReturnType<CoreClient["getSubAgent"]>>,
        replayed: status === 200,
      };
    },
    getSubAgent: (agentId, subAgentId, context) =>
      subAgentCall("getSubAgent", context, { agentId, subAgentId }),
    setSubAgentStatus: (agentId, subAgentId, body, context) =>
      subAgentCall("setSubAgentStatus", context, { agentId, subAgentId }, undefined, body),
    updateSubAgentServices: (agentId, subAgentId, body, context) =>
      subAgentCall("updateSubAgentServices", context, { agentId, subAgentId }, undefined, body),
    async listRegistrations(agentId, context) {
      return (await call("listRegistrations", "registration", context, { agentId }))
        .value as Awaited<ReturnType<CoreClient["listRegistrations"]>>;
    },
    async getRegistrationStep(agentId, option, context) {
      return (await call("getRegistrationStep", "registration", context, { agentId, option }))
        .value as Awaited<ReturnType<CoreClient["getRegistrationStep"]>>;
    },
    async submitRegistrationStep(agentId, option, input, key, context) {
      return (
        await call(
          "submitRegistrationStep",
          "registration",
          context,
          { agentId, option },
          undefined,
          {
            ...input,
            clientRef: key,
          },
        )
      ).value as Awaited<ReturnType<CoreClient["submitRegistrationStep"]>>;
    },
    async listDeviceSubscriptions(agentId, query, context) {
      return (await call("listDeviceSubscriptions", "devices", context, { agentId }, query))
        .value as Awaited<ReturnType<CoreClient["listDeviceSubscriptions"]>>;
    },
    async lookupDispatchRecipient(agentId, body, context) {
      return (
        await call("lookupDispatchRecipient", "devices", context, { agentId }, undefined, body)
      ).value as Awaited<ReturnType<CoreClient["lookupDispatchRecipient"]>>;
    },
    async dispatchDevices(agentId, body, context) {
      const { value, status } = await call(
        "dispatchDevices",
        "devices",
        context,
        { agentId },
        undefined,
        body,
      );
      return {
        dispatch: value as Awaited<ReturnType<CoreClient["getDeviceDispatch"]>>,
        replayed: status === 200,
      };
    },
    async listDeviceDispatches(agentId, query, context) {
      return (await call("listDeviceDispatches", "devices", context, { agentId }, query))
        .value as Awaited<ReturnType<CoreClient["listDeviceDispatches"]>>;
    },
    async getDeviceDispatch(agentId, id, context) {
      return (await call("getDeviceDispatch", "devices", context, { agentId, id }))
        .value as Awaited<ReturnType<CoreClient["getDeviceDispatch"]>>;
    },
    async listDeviceCatalogue(context) {
      return (await call("listDeviceCatalogue", "devices", context)).value as Awaited<
        ReturnType<CoreClient["listDeviceCatalogue"]>
      >;
    },
    async createDeviceBooking(body, context) {
      const { value, status } = await call(
        "createDeviceBooking",
        "devices",
        context,
        undefined,
        undefined,
        body,
      );
      return {
        booking: value as Awaited<ReturnType<CoreClient["getDeviceBooking"]>>,
        replayed: status === 200,
      };
    },
    async listDeviceBookings(agentId, query, context) {
      return (await call("listDeviceBookings", "devices", context, { agentId }, query))
        .value as Awaited<ReturnType<CoreClient["listDeviceBookings"]>>;
    },
    async getDeviceBooking(agentId, id, context) {
      return (await call("getDeviceBooking", "devices", context, { agentId, id })).value as Awaited<
        ReturnType<CoreClient["getDeviceBooking"]>
      >;
    },
    async listRechargeOperators(query, context) {
      return (await call("listRechargeOperators", "recharge", context, undefined, query))
        .value as Awaited<ReturnType<CoreClient["listRechargeOperators"]>>;
    },
    async listRechargeCircles(context) {
      return (await call("listRechargeCircles", "recharge", context)).value as Awaited<
        ReturnType<CoreClient["listRechargeCircles"]>
      >;
    },
    async lookupRechargeNumber(query, context) {
      return (await call("lookupRechargeNumber", "recharge", context, undefined, query))
        .value as Awaited<ReturnType<CoreClient["lookupRechargeNumber"]>>;
    },
    async listRechargePlans(query, context) {
      return (await call("listRechargePlans", "recharge", context, undefined, query))
        .value as Awaited<ReturnType<CoreClient["listRechargePlans"]>>;
    },
    async listOttPlans(query, context) {
      return (await call("listOttPlans", "recharge", context, undefined, query)).value as Awaited<
        ReturnType<CoreClient["listOttPlans"]>
      >;
    },
    async getDthCustomerInfo(body, context) {
      return (await call("getDthCustomerInfo", "recharge", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["getDthCustomerInfo"]>>;
    },
    async listBbpsCategories(context) {
      return (await call("listBbpsCategories", "bbps", context)).value as Awaited<
        ReturnType<CoreClient["listBbpsCategories"]>
      >;
    },
    async listBbpsBillers(query, context) {
      return (await call("listBbpsBillers", "bbps", context, undefined, query)).value as Awaited<
        ReturnType<CoreClient["listBbpsBillers"]>
      >;
    },
    async quoteBbpsPayment(body, context) {
      return (await call("quoteBbpsPayment", "bbps", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["quoteBbpsPayment"]>>;
    },
    async fetchBbpsBill(body, context) {
      return (await call("fetchBbpsBill", "bbps", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["fetchBbpsBill"]>>;
    },
    async getBbpsConsent(agentId, context) {
      return (await call("getBbpsConsent", "bbps", context, { agentId })).value as Awaited<
        ReturnType<CoreClient["getBbpsConsent"]>
      >;
    },
    async submitBbpsConsent(agentId, body, context) {
      return (await call("submitBbpsConsent", "bbps", context, { agentId }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["submitBbpsConsent"]>>;
    },
    async listBbpsComplaintReasons(context) {
      return (await call("listBbpsComplaintReasons", "bbps", context)).value as Awaited<
        ReturnType<CoreClient["listBbpsComplaintReasons"]>
      >;
    },
    async raiseBbpsComplaint(agentId, body, context) {
      return (await call("raiseBbpsComplaint", "bbps", context, { agentId }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["raiseBbpsComplaint"]>>;
    },
    async listBbpsComplaints(agentId, query, context) {
      return (await call("listBbpsComplaints", "bbps", context, { agentId }, query))
        .value as Awaited<ReturnType<CoreClient["listBbpsComplaints"]>>;
    },
    async getDmtSender(mobile, context) {
      return (await call("getDmtSender", "bc", context, { mobile })).value as Awaited<
        ReturnType<CoreClient["getDmtSender"]>
      >;
    },
    async registerDmtSender(body, context) {
      return (await call("registerDmtSender", "bc", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["registerDmtSender"]>>;
    },
    async verifyDmtSender(mobile, body, context) {
      return (await call("verifyDmtSender", "bc", context, { mobile }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["verifyDmtSender"]>>;
    },
    async startDmtKycOtp(mobile, body, context) {
      return (await call("startDmtKycOtp", "bc", context, { mobile }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["startDmtKycOtp"]>>;
    },
    async verifyDmtKycOtp(mobile, body, context) {
      return (await call("verifyDmtKycOtp", "bc", context, { mobile }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["verifyDmtKycOtp"]>>;
    },
    async submitDmtKycBiometric(mobile, body, context) {
      return (await call("submitDmtKycBiometric", "bc", context, { mobile }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["submitDmtKycBiometric"]>>;
    },
    async listDmtBeneficiaries(mobile, context) {
      return (await call("listDmtBeneficiaries", "bc", context, { mobile })).value as Awaited<
        ReturnType<CoreClient["listDmtBeneficiaries"]>
      >;
    },
    async addDmtBeneficiary(mobile, body, context) {
      return (await call("addDmtBeneficiary", "bc", context, { mobile }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["addDmtBeneficiary"]>>;
    },
    async deleteDmtBeneficiary(id, context) {
      await call("deleteDmtBeneficiary", "bc", context, { id });
    },
    async lookupDmtIfsc(ifsc, context) {
      return (await call("lookupDmtIfsc", "bc", context, { ifsc })).value as Awaited<
        ReturnType<CoreClient["lookupDmtIfsc"]>
      >;
    },
    async quoteDmt(body, context) {
      return (await call("quoteDmt", "bc", context, undefined, undefined, body)).value as Awaited<
        ReturnType<CoreClient["quoteDmt"]>
      >;
    },
    async listSettlementAccounts(agentId, context) {
      return (await call("listSettlementAccounts", "settlement", context, undefined, { agentId }))
        .value as Awaited<ReturnType<CoreClient["listSettlementAccounts"]>>;
    },
    async addSettlementAccount(body, context) {
      return (await call("addSettlementAccount", "settlement", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["addSettlementAccount"]>>;
    },
    async checkSettlementAccount(body, context) {
      return (
        await call("checkSettlementAccount", "settlement", context, undefined, undefined, body)
      ).value as Awaited<ReturnType<CoreClient["checkSettlementAccount"]>>;
    },
    async addManualSettlementAccount(body, context) {
      return (
        await call("addManualSettlementAccount", "settlement", context, undefined, undefined, body)
      ).value as Awaited<ReturnType<CoreClient["addManualSettlementAccount"]>>;
    },
    async listSettlementBanks(context) {
      return (await call("listSettlementBanks", "settlement", context)).value as Awaited<
        ReturnType<CoreClient["listSettlementBanks"]>
      >;
    },
    async listSettlementBankStates(bankId, context) {
      return (await call("listSettlementBankStates", "settlement", context, { bankId }))
        .value as Awaited<ReturnType<CoreClient["listSettlementBankStates"]>>;
    },
    async listSettlementBankDistricts(bankId, stateId, context) {
      return (await call("listSettlementBankDistricts", "settlement", context, { bankId, stateId }))
        .value as Awaited<ReturnType<CoreClient["listSettlementBankDistricts"]>>;
    },
    async listSettlementBankBranches(bankId, stateId, districtId, context) {
      return (
        await call("listSettlementBankBranches", "settlement", context, {
          bankId,
          stateId,
          districtId,
        })
      ).value as Awaited<ReturnType<CoreClient["listSettlementBankBranches"]>>;
    },
    async deleteSettlementAccount(id, agentId, context) {
      await call("deleteSettlementAccount", "settlement", context, { id }, { agentId });
    },
    async quoteSettlement(body, context) {
      return (await call("quoteSettlement", "settlement", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["quoteSettlement"]>>;
    },
    async listAepsBanks(context) {
      return (await call("listAepsBanks", "aeps", context)).value as Awaited<
        ReturnType<CoreClient["listAepsBanks"]>
      >;
    },
    async getAepsAuthentication(agentId, context) {
      return (await call("getAepsAuthentication", "aeps", context, { agentId })).value as Awaited<
        ReturnType<CoreClient["getAepsAuthentication"]>
      >;
    },
    async authenticateAepsAgent(agentId, body, context) {
      return (await call("authenticateAepsAgent", "aeps", context, { agentId }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["authenticateAepsAgent"]>>;
    },
    async getWallet(agentId, context) {
      return (await call("getWallet", "wallet", context, { agentId })).value as Awaited<
        ReturnType<CoreClient["getWallet"]>
      >;
    },
    async getStatement(agentId, query, context) {
      return (await call("getStatement", "wallet", context, { agentId }, query)).value as Awaited<
        ReturnType<CoreClient["getStatement"]>
      >;
    },
    async listRefunds(agentId, query, context) {
      return (await call("listRefunds", "wallet", context, { agentId }, query)).value as Awaited<
        ReturnType<CoreClient["listRefunds"]>
      >;
    },
    async getRefund(agentId, id, context) {
      return (await call("getRefund", "wallet", context, { agentId, id })).value as Awaited<
        ReturnType<CoreClient["getRefund"]>
      >;
    },
    async getCommissionPlan(agentId, context) {
      return (await call("getCommissionPlan", "wallet", context, { agentId })).value as Awaited<
        ReturnType<CoreClient["getCommissionPlan"]>
      >;
    },
    async getCommissionEarnings(agentId, query, context) {
      return (await call("getCommissionEarnings", "wallet", context, { agentId }, query))
        .value as Awaited<ReturnType<CoreClient["getCommissionEarnings"]>>;
    },
    async createTransaction(input, context) {
      const result = await call(
        "createTransaction",
        serviceCodeSchema.parse(input.service),
        context,
        undefined,
        undefined,
        input,
      );
      return {
        transaction: result.value as Awaited<ReturnType<CoreClient["getTransaction"]>>,
        replayed: result.status === 200,
      };
    },
    async updateCreditRequest(id, body, context) {
      await call("updateCreditRequest", "credit", context, { id }, undefined, body);
    },
    async decideTransaction(id, body, context) {
      return (await call("decideTransaction", "credit", context, { id }, undefined, body))
        .value as Awaited<ReturnType<CoreClient["decideTransaction"]>>;
    },
    async listTransactions(query, context) {
      return (await call("listTransactions", "transactions", context, undefined, query))
        .value as Awaited<ReturnType<CoreClient["listTransactions"]>>;
    },
    async getTransaction(id, context) {
      return (await call("getTransaction", "transactions", context, { id })).value as Awaited<
        ReturnType<CoreClient["getTransaction"]>
      >;
    },
    async findTransaction(clientRef, context) {
      return (await call("findTransaction", "transactions", context, { clientRef }))
        .value as Awaited<ReturnType<CoreClient["findTransaction"]>>;
    },
    async listTransactionChanges(query, context) {
      return (await call("listTransactionChanges", "transactions", context, undefined, query))
        .value as Awaited<ReturnType<CoreClient["listTransactionChanges"]>>;
    },
    async close() {
      closed = true;
      if (dispatcher) await dispatcher.close();
    },
  };
}
