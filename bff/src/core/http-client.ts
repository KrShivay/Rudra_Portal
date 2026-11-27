import { onboardingHostedOrigin, type OnboardingApplication } from "./contract/onboarding.js";
import type { OnboardingOperationId } from "./contract/onboarding-operations.js";
import { SpanKind } from "@opentelemetry/api";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { Agent, fetch as undiciFetch, type Response as UndiciResponse } from "undici";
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

export function createHttpCoreClient(
  config: Config,
  options: {
    fetch?: typeof fetch;
    metrics?: CoreMetrics;
    now?: () => number;
    logger?: {
      info?(obj: object, msg: string): void;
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
        if (response.status >= 200 && response.status < 300) {
          const schema = operation.responses[response.status];
          const result = schema?.safeParse(data);
          if (!result?.success) throw new CoreOutcomeUnknownError("invalid_response");
          return { value: result.data, status: response.status };
        }
        const problem = coreProblemSchema.safeParse(data);
        if (!problem.success || response.status < 400 || response.status >= 600)
          throw new CoreOutcomeUnknownError("invalid_response");
        const retryHeader = response.headers.get("retry-after");
        const retryAfter =
          retryHeader && /^\d+$/.test(retryHeader.trim()) ? Number(retryHeader) : undefined;
        if (response.status === 503) throw new CoreUnavailableError("upstream_503", retryAfter);
        if (
          id === "findTransaction" &&
          response.status === 404 &&
          problem.data.code === "TRANSACTION_NOT_FOUND"
        )
          return { value: null, status: response.status };
        throw new CoreProblemError(response.status, problem.data.code, retryAfter);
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
      options.logger?.warn(
        {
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
        },
        "Core call failed",
      );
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
  const defaultOnboardingOrigins =
    config.DEPLOY_ENV === "production" ? [] : [onboardingHostedOrigin];
  const onboardingOrigins = config.ONBOARDING_REDIRECT_ORIGINS?.length
    ? config.ONBOARDING_REDIRECT_ORIGINS
    : defaultOnboardingOrigins;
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
    for (const url of [result.redirectUrl, result.wallet?.redirectUrl, result.esign?.redirectUrl]) {
      if (url && onboardingOrigins.length && !onboardingOrigins.includes(new URL(url).origin))
        throw new CoreOutcomeUnknownError("invalid_response");
    }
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
    listKycReviewReasons: (context) => kycCall("listKycReviewReasons", context, {}),
    getAgentKyc: (agentId, context) => kycCall("getAgentKyc", context, { agentId }),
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
    listNetworkTransfers: (agentId, query, context) =>
      networkCall("listNetworkTransfers", context, { agentId }, query),
    getNetworkTransfer: (agentId, id, context) =>
      networkCall("getNetworkTransfer", context, { agentId, id }),
    getNetworkConsent: (agentId, context) => networkCall("getNetworkConsent", context, { agentId }),
    setNetworkConsent: (agentId, body, context) =>
      networkCall("setNetworkConsent", context, { agentId }, undefined, body),
    listCmsBillers: (agentId, context) => cmsCall("listCmsBillers", context, { agentId }),
    fetchCmsReference: (agentId, body, context) =>
      cmsCall("fetchCmsReference", context, { agentId }, undefined, body),
    quoteCmsPayment: (agentId, body, context) =>
      cmsCall("quoteCmsPayment", context, { agentId }, undefined, body),
    listCmsPayments: (agentId, query, context) =>
      cmsCall("listCmsPayments", context, { agentId }, query),
    getCmsPayment: (agentId, id, context) => cmsCall("getCmsPayment", context, { agentId, id }),
    async payCms(agentId, body, context) {
      const { value, status } = await call("payCms", "cms", context, { agentId }, undefined, body);
      return {
        payment: value as Awaited<ReturnType<CoreClient["payCms"]>>["payment"],
        replayed: status === 200,
      };
    },
    listInsuranceRenewals: (agentId, body, context) =>
      insuranceCall("listInsuranceRenewals", context, { agentId }, undefined, body),
    fetchLicPolicy: (agentId, body, context) =>
      insuranceCall("fetchLicPolicy", context, { agentId }, undefined, body),
    quoteLicPremium: (agentId, body, context) =>
      insuranceCall("quoteLicPremium", context, { agentId }, undefined, body),
    listLicPayments: (agentId, query, context) =>
      insuranceCall("listLicPayments", context, { agentId }, query),
    getLicPayment: (agentId, id, context) =>
      insuranceCall("getLicPayment", context, { agentId, id }),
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
    getPgConfig: (agentId, context) => pgCall("getPgConfig", context, { agentId }),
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
    listPgAccounts: (agentId, context) => pgCall("listPgAccounts", context, { agentId }),
    addPgAccount: (agentId, body, context) =>
      pgCall("addPgAccount", context, { agentId }, undefined, body),
    verifyPgAccount: (agentId, id, body, context) =>
      pgCall("verifyPgAccount", context, { agentId, id }, undefined, body),
    setPgAccountStatus: (agentId, id, body, context) =>
      pgCall("setPgAccountStatus", context, { agentId, id }, undefined, body),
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
    async fetchBbpsBill(body, context) {
      return (await call("fetchBbpsBill", "bbps", context, undefined, undefined, body))
        .value as Awaited<ReturnType<CoreClient["fetchBbpsBill"]>>;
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
