import { enforceLocation, requiresLocation, requiresRealLocation } from "./platform/location.js";
import { registerNetworkRoutes } from "./modules/network/routes.js";
import { registerCmsRoutes } from "./modules/cms/routes.js";
import {
  createPushQueue,
  createPushSender,
  pushAlertChannel,
  type PushSender,
} from "./modules/notifications/push.js";
import {
  createSecurityAlerts,
  silentAlerts,
  type SecurityAlertChannel,
} from "./modules/notifications/alerts.js";
import { createProofRepository } from "./modules/auth/proofs.js";
import { OtpRetryError } from "./modules/auth/otp.js";
import Fastify, {
  type FastifyBaseLogger,
  type FastifyInstance,
  type preHandlerHookHandler,
} from "fastify";
import { rawBodyHashHook } from "./platform/integrity/hash.js";
import { createIntegrityEnforcer, createIntegrityVerifier } from "./platform/integrity/policy.js";
import { runWithRequestChecks } from "./platform/integrity/request-checks.js";
import { createSecuritySettingsStore } from "./platform/integrity/settings.js";
import { createServiceCatalogueStore } from "./platform/service-access.js";
import { createMoneyLocationEnforcer } from "./platform/location-check.js";
import { Counter } from "prom-client";
import swagger from "@fastify/swagger";
import { z } from "zod";
import { withMissingFields } from "@rd/server-kit/validation-fields";
import {
  validatorCompiler,
  serializerCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { Redis } from "ioredis";
import { openapiTransform, openapiTransformObject } from "./platform/openapi.js";
import type { Config } from "./platform/config.js";
import type { Database } from "./platform/db.js";
import {
  createLogger,
  createRequestLogController,
  runWithRequestActor,
} from "./platform/logger.js";
import { requestId } from "./platform/request-id.js";
import {
  ApplicationError,
  logRequestFailure,
  mapError,
  mapRequestError,
  problemSchema,
} from "./platform/errors.js";
import { selectMessageLanguage } from "./platform/messages/index.js";
import { registerResponseSecurityHeaders, registerSecurity } from "./platform/security.js";
import { classifyRouteSurface } from "./platform/surface.js";
import { registerMetrics } from "./platform/metrics.js";
import { createRedisMetrics } from "./platform/redis-metrics.js";
import { annotateHttpSpan } from "./platform/tracing.js";
import { reportSentryError } from "@rd/server-kit/sentry";
import { appendAudit } from "./platform/audit.js";
import { SealedIntegrityError } from "./platform/sealed.js";
import { configureSessionCookie, createSessionStore, sessionCookie } from "./platform/session.js";
import { createAuthRepository, type AuthRepository } from "./modules/auth/repository.js";
import { createCaptchaProvider } from "./modules/auth/captcha.js";
import { createAuthService, type AuditWriter } from "./modules/auth/service.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import { createFactorRepository } from "./modules/auth/factor-repository.js";
import { createFactorService } from "./modules/auth/factors.js";
import { registerFactorRoutes } from "./modules/auth/factor-routes.js";
import { registerLoginHistoryRoutes } from "./modules/auth/login-history.js";
import { type SmsSender } from "./modules/auth/otp.js";
import {
  createFixtureLookup,
  createTestInbox,
  testEmailSender,
  testInboxSender,
  withApplicantMobiles,
} from "./modules/test-auth/test-auth.js";
import {
  createPushTokenRepository,
  registerPushTokenRoutes,
} from "./modules/agents/push-tokens.js";
import { createKeyring } from "./platform/keyring.js";
import { createEmailQueue } from "./modules/notifications/email.js";
import { createSmsDeliveryStore } from "./modules/notifications/sms-delivery.js";
import { createSmsQueue, createSmsSender, trackInProcessSms } from "./modules/notifications/sms.js";
import type { CoreClient } from "./core/contract/client.js";
import { createBbpsCatalogue } from "./modules/bbps/catalogue.js";
import { createAepsCatalogue } from "./modules/aeps/catalogue.js";
import { createAepsReceiptReader, withAepsReceipts } from "./modules/aeps/receipts.js";
import { registerAepsRoutes } from "./modules/aeps/routes.js";
import {
  createRegistrationBootstrap,
  registerRegistrationRoutes,
} from "./modules/registration/routes.js";
import { registerDeviceRoutes } from "./modules/devices/routes.js";
import { registerKycRoutes } from "./modules/kyc/routes.js";
import { registerSubAgentRoutes } from "./modules/subagents/routes.js";
import { registerInsuranceRoutes } from "./modules/insurance/routes.js";
import { registerPgRoutes } from "./modules/pg/routes.js";
import { registerUpiRoutes } from "./modules/upi/routes.js";
import { createBbpsReceiptReader, withBbpsReceipts } from "./modules/bbps/receipts.js";
import { registerBbpsRoutes } from "./modules/bbps/routes.js";
import { createDmtQuotes } from "./modules/dmt/quotes.js";
import { createDmtReceiptReader, withDmtReceipts } from "./modules/dmt/receipts.js";
import { registerDmtRoutes } from "./modules/dmt/routes.js";
import { createRechargeCatalogue } from "./modules/recharge/catalogue.js";
import { createRechargeReceiptReader, withRechargeReceipts } from "./modules/recharge/receipts.js";
import { registerRechargeRoutes } from "./modules/recharge/routes.js";
import { registerReportRoutes } from "./modules/reports/routes.js";
import { requireReportAccess } from "./modules/refunds/access.js";
import { registerRefundRoutes } from "./modules/refunds/routes.js";
import { registerCommissionRoutes } from "./modules/commission/routes.js";
import { loadSettlementLimits } from "./config.js";
import { SettlementAccountNotReady } from "./modules/settlement/accounts.js";
import { createSettlementQuotes } from "./modules/settlement/quotes.js";
import {
  createSettlementReceiptReader,
  withSettlementReceipts,
} from "./modules/settlement/receipts.js";
import { registerSettlementRoutes } from "./modules/settlement/routes.js";
import { registerSupportRoutes } from "./modules/support/routes.js";
import { createSupportRepository } from "./modules/support/repository.js";
import { registerCreditRoutes } from "./modules/credit/routes.js";
import { createCreditService } from "./modules/credit/service.js";
import { slipContentTypes } from "./modules/credit/types.js";
import { createHttpCoreClient } from "./core/http-client.js";
import { createCoreMetrics } from "./core/metrics.js";
import { createTransactionService } from "./modules/transactions/service.js";
import {
  createSseHub,
  createSseSubscriber,
  createTransactionEvents,
} from "./modules/transactions/events.js";
import { registerTransactionRoutes } from "./modules/transactions/routes.js";
import type { TransactionService } from "./modules/transactions/types.js";
import { registerWalletRoutes } from "./modules/wallet/routes.js";
import { createDashboardRepository } from "./modules/dashboard/repository.js";
import { registerDashboardRoutes } from "./modules/dashboard/routes.js";
import { createDownloadRepository } from "./modules/downloads/repository.js";
import { registerDownloadRoutes } from "./modules/downloads/routes.js";
import { createDashboardService } from "./modules/dashboard/service.js";
import { createProfileRepository } from "./modules/profile/repository.js";
import { registerProfileRoutes } from "./modules/profile/routes.js";
import { iibfContentTypes } from "./modules/profile/schemas.js";
import {
  createOnboardingAuth,
  fakeEmailSender,
  type EmailOtpSender,
} from "./modules/onboarding/auth.js";
import {
  mockLocationBlocked,
  onboardingContextHeaderParameters,
} from "./modules/onboarding/device-context.js";
import { createOnboardingConfigStore } from "./modules/onboarding/config-store.js";
import { createOnboardingRepository } from "./modules/onboarding/repository.js";
import {
  registerOnboardingRoutes,
  rejectApplicantTokensOutsideOnboarding,
} from "./modules/onboarding/routes.js";
import {
  createSdkAuth,
  createSdkClientRepository,
  rejectSdkTokensOutsideSdk,
  type SdkClientRepository,
} from "./modules/sdk/auth.js";
import { createSdkConfigStore, type SdkConfigStore } from "./modules/sdk/config-store.js";
import { createSdkI18nStore, type SdkI18nStore } from "./modules/sdk/i18n/store.js";
import { startSdkInvalidationSubscriber } from "./modules/sdk/invalidation.js";
import { registerPortalBrandRoute } from "./modules/sdk/portal-brand.js";
import { registerPortalI18nRoutes } from "./modules/sdk/portal-i18n.js";
import { createDbOptionSource, type SdkOptionSource } from "./modules/sdk/options.js";
import { istDateString } from "./modules/sdk/attendance.js";
import {
  createSdkRepository,
  readTrackingSettings,
  type SdkRepository,
} from "./modules/sdk/repository.js";
import { createAppAuthGuard, rejectAppTokensOutsideApp } from "./modules/app-auth/auth.js";
import {
  createFieldAppGuard,
  createSalesWebGuard,
  rejectFieldTokensOutsideField,
} from "./modules/sales/auth.js";
import { registerSalesAttendanceRoutes } from "./modules/sales/attendance.js";
import { createSalesJoinersService } from "./modules/sales/joiners.js";
import { registerSalesJoinersRoutes } from "./modules/sales/joiners-routes.js";
import { createSalesLeadsService } from "./modules/sales/leads.js";
import { registerSalesLeadsRoutes } from "./modules/sales/leads-routes.js";
import { createSalesOverdueService } from "./modules/sales/overdue.js";
import { registerSalesDsrRoutes } from "./modules/sales/dsr-routes.js";
import { createReportExports } from "./modules/sales/report-files.js";
import { registerSalesReportsRoutes } from "./modules/sales/reports-routes.js";
import { registerSalesOverdueRoutes } from "./modules/sales/overdue-routes.js";
import { createSalesVisitsService } from "./modules/sales/visits.js";
import { registerSalesVisitsRoutes } from "./modules/sales/visits-routes.js";
import {
  createAssistTicketService,
  registerFieldOnboardingRoutes,
} from "./modules/sales/assist-tickets.js";
import {
  linkLeadOnApplicationCreated,
  linkLeadOnCorrectionCreated,
  linkLeadOnSubmitted,
} from "./modules/sales/leads-link.js";
import { registerSalesTeamRoutes } from "./modules/sales/team.js";
import { registerSalesTrailRoutes } from "./modules/sales/trail.js";
import { createSalesRepository } from "./modules/sales/repository.js";
import { registerSalesAuthRoutes, registerSalesMeRoutes } from "./modules/sales/routes.js";
import { createSalesAuthService } from "./modules/sales/service.js";
import {
  createAppRepository,
  revokeAppAccessAfterRecovery,
  type AppRepository,
} from "./modules/app-auth/repository.js";
import {
  registerAppAuthRoutes,
  registerAppSmsInbound,
  registerAppSmsSimulation,
} from "./modules/app-auth/routes.js";
import { createAppAuthService } from "./modules/app-auth/service.js";
import { registerPartnerSdkRoutes, registerSdkRoutes } from "./modules/sdk/routes.js";

export interface Dependencies {
  database: Pick<Database, "ping"> & Partial<Pick<Database, "db" | "poolStats">>;
  redis: Redis;
  authRepository?: AuthRepository;
  factorRepository?: ReturnType<typeof createFactorRepository>;
  authAudit?: AuditWriter;
  smsSender?: SmsSender;
  pushSender?: PushSender;
  emailSender?: EmailOtpSender;
  core?: CoreClient;
  logDestination?: Parameters<typeof createLogger>[1];
  sdkClients?: SdkClientRepository;
  sdkConfigStore?: SdkConfigStore;
  sdkI18nStore?: SdkI18nStore;
  sdkOptionSource?: SdkOptionSource;
  appAuthRepository?: AppRepository;
  sdkRepository?: SdkRepository;
  alerts?: SecurityAlertChannel;
}

export async function buildApp(config: Config, dependencies: Dependencies) {
  configureSessionCookie(config);
  const settlementLimits = loadSettlementLimits();
  const trustProxy = config.TRUST_PROXY;
  const logger = createLogger(config, dependencies.logDestination);
  const app = Fastify({
    // Fastify disables numeric trust; require a loopback peer for hop-count trust.
    trustProxy:
      typeof trustProxy === "number"
        ? (address, hop) =>
            hop < trustProxy &&
            (hop > 0 || ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address))
        : trustProxy,
    loggerInstance: logger as FastifyBaseLogger,
    logController: createRequestLogController(),
    requestIdHeader: false,
    genReqId: requestId,
    requestTimeout: 30_000,
    bodyLimit: 1_048_576,
  });
  app.decorateRequest("appSession", null);
  app.addHook("onClose", logger.closeLogFile);
  app.setValidatorCompiler(withMissingFields(validatorCompiler));
  app.setSerializerCompiler(serializerCompiler);
  const unavailable = async (): Promise<never> => {
    throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
      reason: "AUTH_AUDIT_DATABASE_MISSING",
    });
  };
  const audit: AuditWriter =
    dependencies.authAudit ??
    (async (event) => {
      if (!dependencies.database.db) return unavailable();
      await appendAudit(dependencies.database as Database, event, countSecurityEvent, app.log);
    });
  app.addHook("onError", async (request, _reply, error) => {
    const route = request.routeOptions.url;
    const problem = mapError(error, request.id);
    if (problem.code === mockLocationBlocked) return; // Onboarding records this denial itself.
    const write = !["GET", "HEAD", "OPTIONS"].includes(request.method);
    const context = { requestId: request.id, ip: request.ip };
    if (error instanceof SealedIntegrityError) {
      await audit({ ...context, action: "data.unseal_failed" });
      return;
    }
    if (route === "/portal/auth/v1/2fa" && request.method === "GET") return;
    if (
      route === "/portal/auth/v1/me" &&
      request.method === "GET" &&
      problem.status === 401 &&
      !request.cookies?.[sessionCookie]
    )
      return;
    // Password rejection and pending-factor outcomes already have a service audit.
    if (
      route === "/portal/auth/v1/login" &&
      request.method === "POST" &&
      error instanceof ApplicationError &&
      ["INVALID_CREDENTIALS", "TEMPORARY_PASSWORD_EXPIRED", "TWO_FACTOR_REQUIRED"].includes(
        error.code,
      )
    )
      return;
    // Second-factor verification already records OTP exhaustion with the factor outcome.
    const otpLimit =
      problem.code === "OTP_LIMIT_REACHED" && route !== "/portal/auth/v1/2fa/otp/verify";
    if (problem.status === 429 && !otpLimit) return;
    const surface = classifyRouteSurface(route);
    if (surface === "portal" || surface === "onboarding" || (!route && write)) {
      // One shared budget bounds denial writes even across IPs and API instances.
      const count = await dependencies.redis
        .eval(
          `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end; return n`,
          1,
          "audit:denied:budget",
        )
        .catch(() => null);
      if (count === null || Number(count) > config.AUDIT_DENIED_MAX) return;
      await audit({
        ...context,
        action: otpLimit ? "auth.otp.limit" : "auth.request.denied",
        meta: { code: problem.code },
      });
    }
  });
  app.addHook("onRequest", (request, _reply, done) => {
    runWithRequestActor(request, done);
  });
  app.addHook("onRequest", async (request, reply) => {
    annotateHttpSpan(request.routeOptions.url);
    reply.header("X-Request-ID", request.id);
  });
  app.addHook("onSend", async (request, reply) => {
    if (!String(reply.getHeader("content-type")).startsWith("application/problem+json")) return;
    reply.header("Content-Language", selectMessageLanguage(request.headers["accept-language"]));
    const vary = String(reply.getHeader("vary") ?? "");
    const fields = vary
      .toLowerCase()
      .split(",")
      .map((field) => field.trim());
    if (!fields.includes("*") && !fields.includes("accept-language")) {
      reply.header("Vary", vary ? `${vary}, Accept-Language` : "Accept-Language");
    }
  });
  app.setErrorHandler((error, request, reply) => {
    if (!reply.hasHeader("X-Request-ID")) reply.header("X-Request-ID", request.id);
    const problem = mapRequestError(error, request);
    if (problem.status === 503 && !reply.hasHeader("Retry-After")) reply.header("Retry-After", "1");
    if (error instanceof OtpRetryError) reply.header("Retry-After", String(error.retryAfter));
    if (problem.status === 429 && !reply.hasHeader("Retry-After"))
      reply.header("Retry-After", String(config.AUTH_WINDOW_SECONDS));
    logRequestFailure(
      request,
      problem,
      error instanceof ApplicationError ? error : undefined,
      error,
    );
    if (problem.status >= 500) {
      reportSentryError(error, {
        requestId: request.id,
        code: problem.code,
        reason: (error instanceof ApplicationError ? error.reason : problem.reason) ?? undefined,
        route: request.routeOptions.url ?? "unmatched",
      });
    }
    void reply
      .code(problem.status)
      .type("application/problem+json")
      .send(
        error instanceof SettlementAccountNotReady
          ? { ...problem, availableAt: error.availableAt }
          : problem,
      );
  });
  app.setNotFoundHandler(() => {
    throw new ApplicationError(404, "NOT_FOUND", "Not Found", { reason: "ROUTE_NOT_FOUND" });
  });
  await app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: { title: "Portal BFF", version: "0.1.0" },
      components: {
        parameters: {
          AcceptLanguage: {
            name: "Accept-Language",
            in: "header",
            required: false,
            description:
              "Language for problem details. The first English or Hindi language tag wins. Defaults to en.",
            schema: { type: "string" },
          },
          XGeo: {
            name: "X-Geo",
            in: "header",
            required: true,
            description:
              "Current device location fix: latitude,longitude,accuracyM,epochMs,precision[,real|mock].",
            schema: { type: "string", maxLength: 128 },
          },
          XIntegrity: {
            name: "X-Integrity",
            in: "header",
            required: false,
            description:
              "Play Integrity token or 'unavailable;<reason>' on Android app money writes.",
            schema: { type: "string", maxLength: 8192 },
          },
          XAppVersionCode: {
            name: "X-App-Version-Code",
            in: "header",
            required: false,
            description:
              "Android app versionCode (positive integer). Required on login and unlock when APP_MIN_VERSION_CODE > 0.",
            schema: { type: "string", pattern: "^[1-9]\\d*$" },
          },
        },
        headers: {
          ContentLanguage: {
            description: "Language of the problem detail and field errors.",
            schema: { type: "string", enum: ["en", "hi"] },
          },
        },
        securitySchemes: {
          applicantBearer: {
            type: "http",
            scheme: "bearer",
            description: "Applicant token from POST /sdk/onboarding/v1/sessions/{id}/otp/verify",
          },
          partnerBasic: {
            type: "http",
            scheme: "basic",
            description: "Partner client_id and secret for S2S SDK session issuance",
          },
          appBearer: {
            type: "http",
            scheme: "bearer",
            description: "Agent app access token from PIN setup, unlock, or refresh",
          },
          sdkBearer: {
            type: "http",
            scheme: "bearer",
            description: "Short-lived SDK token from POST /partner/sdk/v1/sessions",
          },
          fieldBearer: {
            type: "http",
            scheme: "bearer",
            description: "Sales field app access token from device bind or refresh",
          },
        },
      },
    },
    transform: openapiTransform,
    transformObject: (input) => {
      if (!("openapiObject" in input)) return input.swaggerObject;
      const openapiObject = openapiTransformObject(input) as typeof input.openapiObject;
      for (const path of [
        "/portal/credit/v1/slips",
        "/app/credit/v1/slips",
        "/portal/pg/v1/credit/slips",
        "/app/pg/v1/credit/slips",
        "/portal/settlement/v1/slips",
        "/app/settlement/v1/slips",
      ]) {
        const upload = openapiObject.paths?.[path]?.post;
        if (!upload) continue;
        upload.requestBody = {
          required: true,
          content: Object.fromEntries(
            slipContentTypes
              .filter((type) => !path.includes("/pg/") || type !== "application/pdf")
              .map((type) => [type, { schema: { type: "string", format: "binary" } }]),
          ),
        };
      }
      for (const [path, routes] of Object.entries(openapiObject.paths ?? {})) {
        if (classifyRouteSurface(path) !== "onboarding") continue;
        for (const method of ["get", "head", "post", "put"] as const) {
          const route = routes?.[method];
          if (route)
            route.parameters = [...(route.parameters ?? []), ...onboardingContextHeaderParameters];
        }
      }
      const onboardingUpload =
        openapiObject.paths?.["/sdk/onboarding/v1/application/documents"]?.post;
      if (onboardingUpload) {
        onboardingUpload.requestBody = {
          required: true,
          content: Object.fromEntries(
            slipContentTypes.map((type) => [
              type,
              { schema: { type: "string", format: "binary" } },
            ]),
          ),
        };
      }
      const sdkUpload = openapiObject.paths?.["/sdk/files/v1"]?.post;
      if (sdkUpload) {
        sdkUpload.requestBody = {
          required: true,
          content: Object.fromEntries(
            slipContentTypes.map((type) => [
              type,
              { schema: { type: "string", format: "binary" } },
            ]),
          ),
        };
      }
      for (const path of [
        "/sdk/onboarding/v1/logout",
        "/sdk/onboarding/v1/sessions/{id}/otp/resend",
      ]) {
        const requestBody = openapiObject.paths?.[path]?.post?.requestBody;
        if (requestBody && !("$ref" in requestBody)) requestBody.required = false;
      }
      for (const path of [
        "/portal/profile/v1/me/profile/iibf",
        "/app/profile/v1/me/profile/iibf",
      ]) {
        const iibfUpload = openapiObject.paths?.[path]?.post;
        if (!iibfUpload) continue;
        iibfUpload.requestBody = {
          required: true,
          content: Object.fromEntries(
            iibfContentTypes.map((type) => [
              type,
              { schema: { type: "string", format: "binary" } },
            ]),
          ),
        };
      }
      // The Zod provider accepts schemas directly; fix the generated error media type.
      for (const [url, path] of Object.entries(openapiObject.paths ?? {})) {
        // Swagger otherwise marks even the optional Zod logout body as required.
        const logoutBody = url === "/portal/auth/v1/logout" ? path?.post?.requestBody : undefined;
        if (logoutBody && !("$ref" in logoutBody)) logoutBody.required = false;
        for (const method of [
          "get",
          "post",
          "put",
          "patch",
          "delete",
          "options",
          "head",
        ] as const) {
          const operation = path?.[method];
          if (!operation) continue;
          if (requiresLocation(method.toUpperCase(), url)) {
            const hasXGeo = (operation.parameters ?? []).some(
              (param) => "$ref" in param && param.$ref === "#/components/parameters/XGeo",
            );
            if (!hasXGeo) {
              operation.parameters = [
                ...(operation.parameters ?? []),
                { $ref: "#/components/parameters/XGeo" },
              ];
            }
            const isAppMoneyWrite =
              classifyRouteSurface(url) === "app" && requiresRealLocation(operation.operationId);
            if (isAppMoneyWrite) {
              const hasXIntegrity = (operation.parameters ?? []).some(
                (param) => "$ref" in param && param.$ref === "#/components/parameters/XIntegrity",
              );
              if (!hasXIntegrity) {
                operation.parameters = [
                  ...(operation.parameters ?? []),
                  { $ref: "#/components/parameters/XIntegrity" },
                ];
              }
              (operation as Record<string, unknown>)["x-requires-integrity"] = true;
            }
            operation.responses ??= {};
            operation.responses["428"] ??= {
              description: isAppMoneyWrite
                ? "Device location or app integrity verification required or stale (LOCATION_REQUIRED, LOCATION_STALE, INTEGRITY_REQUIRED)."
                : "Device location required or stale (LOCATION_REQUIRED, LOCATION_STALE).",
              content: { "application/json": { schema: { $ref: "#/components/schemas/Problem" } } },
            };
            if (requiresRealLocation(operation.operationId)) {
              operation.responses["403"] ??= {
                description: isAppMoneyWrite
                  ? "Mock/untrusted location or app integrity failure (LOCATION_MOCKED, LOCATION_UNTRUSTED, INTEGRITY_FAILED)."
                  : "Mock or untrusted location is not allowed for this transaction (LOCATION_MOCKED, LOCATION_UNTRUSTED).",
                content: {
                  "application/json": { schema: { $ref: "#/components/schemas/Problem" } },
                },
              };
              if (isAppMoneyWrite) {
                operation.responses["503"] ??= {
                  description:
                    "Integrity verification unavailable when admin policy blocks (INTEGRITY_UNAVAILABLE).",
                  content: {
                    "application/json": { schema: { $ref: "#/components/schemas/Problem" } },
                  },
                };
              }
            }
          }
          if (
            operation.operationId === "appLogin" ||
            operation.operationId === "appUnlock" ||
            operation.operationId === "appBiometricUnlock"
          ) {
            const hasVersionHeader = (operation.parameters ?? []).some(
              (param) =>
                "$ref" in param && param.$ref === "#/components/parameters/XAppVersionCode",
            );
            if (!hasVersionHeader) {
              operation.parameters = [
                ...(operation.parameters ?? []),
                { $ref: "#/components/parameters/XAppVersionCode" },
              ];
            }
          }
          let hasProblem = false;
          for (const [status, response] of Object.entries(operation.responses ?? {})) {
            if (
              Number(status) >= 400 &&
              "content" in response &&
              response.content?.["application/json"]
            ) {
              response.content["application/problem+json"] = response.content["application/json"];
              delete response.content["application/json"];
              response.headers = {
                ...response.headers,
                "Content-Language": { $ref: "#/components/headers/ContentLanguage" },
              };
              hasProblem = true;
            }
          }
          if (hasProblem) {
            operation.parameters = [
              ...(operation.parameters ?? []),
              { $ref: "#/components/parameters/AcceptLanguage" },
            ];
          }
        }
      }
      return openapiObject;
    },
  });
  await registerSecurity(app, config, dependencies.redis, (request) => globalRejection(request));
  registerResponseSecurityHeaders(app);
  app.addHook("onRequest", enforceLocation(config.LOCATION_MAX_AGE_SECONDS));
  app.addHook("onRequest", (request, _reply, done) =>
    runWithRequestChecks(done, {
      deferSessionGeo: requiresRealLocation(request.routeOptions.schema?.operationId),
    }),
  );
  const securitySettingsStore = createSecuritySettingsStore(
    dependencies.database.db,
    dependencies.redis,
    config.DEPLOY_ENV,
  );
  const integrityVerifier = createIntegrityVerifier(config);
  const moneyLocationEnforcer = createMoneyLocationEnforcer({
    db: dependencies.database.db,
    settingsStore: securitySettingsStore,
  });
  const integrityEnforcer = createIntegrityEnforcer({
    config,
    db: dependencies.database.db,
    redis: dependencies.redis,
    verifier: integrityVerifier,
    settingsStore: securitySettingsStore,
  });
  const stopSecurityInvalidation = await securitySettingsStore.startInvalidationListener();
  app.addHook("onClose", stopSecurityInvalidation);
  const serviceCatalogue = createServiceCatalogueStore(
    dependencies.database.db,
    dependencies.redis,
    config.DEPLOY_ENV,
  );
  const stopServiceCatalogueInvalidation = await serviceCatalogue.startInvalidationListener();
  app.addHook("onClose", stopServiceCatalogueInvalidation);
  app.addHook("preParsing", function (request, reply, payload, done) {
    if (
      classifyRouteSurface(request.url) === "app" &&
      requiresRealLocation(request.routeOptions.schema?.operationId)
    ) {
      return rawBodyHashHook.call(this, request, reply, payload, done);
    }
    return done(null, payload);
  });
  app.addHook("onRoute", (route) => {
    if (!requiresRealLocation(route.schema?.operationId)) return;
    const existing = route.preHandler
      ? Array.isArray(route.preHandler)
        ? route.preHandler
        : [route.preHandler]
      : [];
    const extra: preHandlerHookHandler[] =
      classifyRouteSurface(route.url) === "app"
        ? [integrityEnforcer, moneyLocationEnforcer]
        : [moneyLocationEnforcer];
    route.preHandler = [...existing, ...extra];
  });
  const { registry, sse, globalRejection, countSecurityEvent } = registerMetrics(
    app,
    dependencies.database.poolStats ? { poolStats: dependencies.database.poolStats } : undefined,
  );
  rejectApplicantTokensOutsideOnboarding(app);
  rejectAppTokensOutsideApp(app);
  rejectSdkTokensOutsideSdk(app);
  rejectFieldTokensOutsideField(app);
  const observeRedis = createRedisMetrics(registry);
  if (dependencies.redis instanceof Redis) observeRedis(dependencies.redis, "app");
  const status = z.object({ status: z.literal("ok") });
  app
    .withTypeProvider<ZodTypeProvider>()
    .get("/healthz", { schema: { response: { 200: status } } }, async () => ({
      status: "ok" as const,
    }));
  app.withTypeProvider<ZodTypeProvider>().get(
    "/readyz",
    {
      schema: { response: { 200: status, 503: problemSchema } },
    },
    async () => {
      const checks = await Promise.allSettled([
        dependencies.database.ping(),
        dependencies.redis.ping(),
      ]);
      if (checks.some((check) => check.status === "rejected")) {
        throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
          reason: "READINESS_DEPENDENCY_PING_FAILED",
        });
      }
      return { status: "ok" as const };
    },
  );
  const repository =
    dependencies.authRepository ??
    (dependencies.database.db
      ? createAuthRepository(dependencies.database as Database, config)
      : { authenticate: unavailable, completeLogin: unavailable, profile: unavailable });
  const pushRepository = dependencies.database.db
    ? createPushTokenRepository(dependencies.database as Database)
    : { upsert: unavailable, remove: unavailable, tokens: unavailable };
  // BullMQ needs its own unprefixed connection; only created with real infrastructure.
  const queueConnection = dependencies.database.db
    ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true })
    : undefined;
  if (queueConnection) observeRedis(queueConnection, "queue").on("error", () => {});
  const pushQueue = queueConnection ? createPushQueue(queueConnection, config) : undefined;
  const logAlertFailure = () => app.log.warn("Security alert failed");
  const alerts =
    dependencies.alerts ??
    (pushQueue
      ? createSecurityAlerts(
          pushAlertChannel(pushQueue),
          dependencies.redis,
          config,
          logAlertFailure,
        )
      : silentAlerts);
  const core =
    dependencies.core ??
    createHttpCoreClient(config, {
      metrics: createCoreMetrics(registry),
      logger: app.log,
    });
  const registrationBootstrap = createRegistrationBootstrap(core);
  const captchaTestWriter =
    config.TEST_AUTH_ENABLED && config.DEPLOY_ENV === "test"
      ? async (id: string, answer: string) => {
          await dependencies.redis.set(`test-sms:${id}`, answer, "EX", config.CAPTCHA_TTL_SECONDS);
        }
      : undefined;
  const service = createAuthService(
    config,
    dependencies.redis,
    repository,
    createCaptchaProvider(dependencies.redis, config.CAPTCHA_TTL_SECONDS, captchaTestWriter),
    createSessionStore(dependencies.redis, config, Date.now, dependencies.database.db),
    audit,
    pushRepository.remove,
    alerts,
  );
  await app.register(
    async (api) =>
      registerAuthRoutes(api, service, config.SESSION_ABSOLUTE_SECONDS, registrationBootstrap),
    { prefix: "/portal/auth/v1" },
  );
  let smsQueue: ReturnType<typeof createSmsQueue> | undefined;
  let emailQueue: ReturnType<typeof createEmailQueue> | undefined;
  const factorRepository =
    dependencies.factorRepository ??
    (dependencies.database.db
      ? createFactorRepository(
          dependencies.database as Database,
          config,
          undefined,
          revokeAppAccessAfterRecovery,
        )
      : {
          identity: unavailable,
          findMobile: unavailable,
          verifyFactor: unavailable,
          checkFactor: unavailable,
          pinMatchesTpin: unavailable,
          changePassword: unavailable,
          changeFactor: unavailable,
          recordLoginDevice: unavailable,
          setFactor: unavailable,
          reset: unavailable,
          hasTermsOrExistingIdempotency: unavailable,
        });
  const smsDelivery = createSmsDeliveryStore(dependencies.redis, config.OTP_TTL_SECONDS);
  const smsSender: SmsSender =
    queueConnection && !dependencies.smsSender
      ? (smsQueue = createSmsQueue(queueConnection, config, createKeyring(config), smsDelivery))
      : trackInProcessSms(
          dependencies.smsSender ??
            createSmsSender(config, {
              log: (maskedMobile) => app.log.info({ maskedMobile }, "Fake SMS requested"),
              testSender: dependencies.database.db
                ? testInboxSender(
                    createTestInbox(dependencies.redis, config.OTP_TTL_SECONDS),
                    withApplicantMobiles(createFixtureLookup(dependencies.database as Database)),
                  )
                : undefined,
            }),
          smsDelivery,
          config.TEST_AUTH_ENABLED,
        );
  const appAuthRepository =
    dependencies.appAuthRepository ??
    (dependencies.database.db ? createAppRepository(dependencies.database.db, config) : undefined);
  const appAuth = createAppAuthService({
    config,
    redis: dependencies.redis,
    ...(appAuthRepository && { repository: appAuthRepository }),
    auth: repository,
    captcha: createCaptchaProvider(
      dependencies.redis,
      config.CAPTCHA_TTL_SECONDS,
      captchaTestWriter,
    ),
    sms: smsSender,
    alerts,
    audit,
    securitySettings: securitySettingsStore,
  });
  const appGuard = createAppAuthGuard(dependencies.redis, appAuthRepository);
  const appServices: Array<{
    prefix: string;
    register: (api: FastifyInstance) => Promise<void>;
  }> = [];
  async function mountService(
    domain: string,
    routes: (api: FastifyInstance, appSurface: boolean) => Promise<void>,
    portalPrefix = `/portal/${domain}/v1`,
  ) {
    await app.register(async (api) => routes(api, false), { prefix: portalPrefix });
    appServices.push({ prefix: `/app/${domain}/v1`, register: (api) => routes(api, true) });
  }
  async function mountSalesService(
    domain: string,
    routes: (api: FastifyInstance, fieldSurface: boolean) => Promise<void> | void,
  ) {
    await app.register(async (api) => routes(api, false), { prefix: `/sales/${domain}/v1` });
    await app.register(async (api) => routes(api, true), { prefix: `/field/${domain}/v1` });
  }
  const salesRepository = dependencies.database.db
    ? createSalesRepository(dependencies.database.db, config)
    : undefined;
  const salesWebGuard = createSalesWebGuard(dependencies.redis, config, salesRepository);
  const fieldAppGuard = createFieldAppGuard(dependencies.redis, salesRepository);
  const salesAuth = createSalesAuthService({
    config,
    redis: dependencies.redis,
    repository: salesRepository,
    captcha: createCaptchaProvider(
      dependencies.redis,
      config.CAPTCHA_TTL_SECONDS,
      captchaTestWriter,
    ),
    sms: smsSender,
    audit,
  });
  await mountSalesService("auth", (api, fieldSurface) =>
    registerSalesAuthRoutes(
      api,
      salesAuth,
      fieldSurface ? fieldAppGuard : salesWebGuard,
      config,
      fieldSurface,
    ),
  );
  await mountSalesService("me", (api, fieldSurface) =>
    registerSalesMeRoutes(api, fieldSurface ? fieldAppGuard : salesWebGuard, fieldSurface),
  );
  const factors = createFactorService(
    config,
    dependencies.redis,
    factorRepository,
    repository,
    createCaptchaProvider(dependencies.redis, config.CAPTCHA_TTL_SECONDS, captchaTestWriter),
    createSessionStore(dependencies.redis, config, Date.now, dependencies.database.db),
    smsSender,
    audit,
    Date.now,
    dependencies.database.db
      ? createProofRepository(dependencies.database.db, config)
      : { checkProof: unavailable },
    alerts,
    logAlertFailure,
    async (destinations) => {
      if (!destinations.length) return;
      const sender =
        dependencies.pushSender ??
        createPushSender(config, (event) => app.log.info({ event }, "Fake push requested"));
      const deliveries = await Promise.allSettled(
        destinations.map(({ token, platform }) => sender.send(token, "password_reset", platform)),
      );
      if (deliveries.some(({ status }) => status === "rejected")) logAlertFailure();
    },
    securitySettingsStore,
    appAuthRepository ? (agentId) => appAuthRepository.revokeActiveAppTokens(agentId) : undefined,
  );
  await app.register(
    async (api) =>
      registerAppAuthRoutes(
        api,
        appAuth,
        appGuard,
        factors,
        registrationBootstrap,
        config.APP_MIN_VERSION_CODE,
      ),
    {
      prefix: "/app/auth/v1",
    },
  );
  await app.register(async (api) => registerAppSmsInbound(api, config, appAuth), {
    prefix: "/partner/sms/v1",
  });
  await app.register(async (api) => registerAppSmsSimulation(api, config, appAuth), {
    prefix: "/_sim/app/sms",
  });
  await mountService("auth", (api, appSurface) =>
    registerFactorRoutes(api, factors, {
      appSurface,
      rotateAppSession: appSurface ? appAuth.rotateSession : undefined,
    }),
  );
  await app.register(
    async (api) =>
      registerLoginHistoryRoutes(api, {
        config,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
        sessions: createSessionStore(
          dependencies.redis,
          config,
          Date.now,
          dependencies.database.db,
        ),
        audit,
      }),
    { prefix: "/portal/auth/v1" },
  );
  await mountService("push", (api) => registerPushTokenRoutes(api, factors, pushRepository, audit));
  const recharge = createRechargeCatalogue(dependencies.redis, core);
  const bbps = createBbpsCatalogue(dependencies.redis, core);
  const aeps = createAepsCatalogue(dependencies.redis, core, dependencies.database as Database);
  const keyring = createKeyring(config);
  const dmtQuotes = createDmtQuotes(dependencies.redis);
  const settlementQuotes = createSettlementQuotes(dependencies.redis);
  const events = queueConnection
    ? createTransactionEvents(queueConnection, dependencies.redis, config)
    : undefined;
  const transactions: TransactionService =
    events && dependencies.database.db
      ? createTransactionService({
          database: dependencies.database as Database,
          redis: dependencies.redis,
          config,
          core: withSettlementReceipts(
            withAepsReceipts(
              withDmtReceipts(
                withBbpsReceipts(
                  withRechargeReceipts(core, dependencies.database as Database, recharge, keyring),
                  dependencies.database as Database,
                  bbps,
                  keyring,
                ),
                dependencies.database as Database,
                dmtQuotes,
                keyring,
              ),
              dependencies.database as Database,
              aeps,
              keyring,
            ),
            dependencies.database as Database,
            keyring,
            settlementQuotes,
            settlementLimits,
          ),
          events,
          audit,
          logger: app.log,
        })
      : {
          create: unavailable,
          get: unavailable,
          refresh: unavailable,
          applyCoreTransaction: unavailable,
          duePending: unavailable,
          readFeedCursor: unavailable,
          writeFeedCursor: unavailable,
          purgeExpiredIdempotency: unavailable,
        };
  const hub = createSseHub(
    config,
    () => observeRedis(createSseSubscriber(config), "subscriber"),
    sse,
  );
  await mountService("support", (api) =>
    registerSupportRoutes(api, {
      access: (request) => requireReportAccess(request, factors),
      redis: dependencies.redis,
      transactions,
      repository: dependencies.database.db
        ? createSupportRepository(dependencies.database.db, keyring)
        : { create: unavailable, list: unavailable, get: unavailable, addRemark: unavailable },
    }),
  );
  await mountService("transactions", (api, appSurface) =>
    registerTransactionRoutes(
      api,
      {
        config,
        redis: dependencies.redis,
        database: dependencies.database as Database,
        factors,
        sessions: createSessionStore(
          dependencies.redis,
          config,
          Date.now,
          dependencies.database.db,
        ),
        service: transactions,
        bbps,
        dmtQuotes,
        readAepsReceipt: createAepsReceiptReader(dependencies.database as Database, core, keyring),
        readBbpsReceipt: createBbpsReceiptReader(dependencies.database as Database, core, keyring),
        readDmtReceipt: createDmtReceiptReader(dependencies.database as Database, core, keyring),
        readReceipt: createRechargeReceiptReader(dependencies.database as Database, keyring),
        readSettlementReceipt: createSettlementReceiptReader(
          dependencies.database as Database,
          keyring,
        ),
        hub,
        core,
        serviceCatalogue,
      },
      appSurface,
    ),
  );
  await mountService("reports", (api) =>
    registerReportRoutes(api, { db: dependencies.database.db, core, factors, keyring }),
  );
  await mountService("transactions", (api) => registerRefundRoutes(api, { factors, core }));
  await mountService("commission", (api) => registerCommissionRoutes(api, { factors, core }));
  await mountService("wallet", (api) =>
    registerWalletRoutes(api, {
      factors,
      core,
      database: dependencies.database as Database,
    }),
  );
  await mountService("recharge", (api) =>
    registerRechargeRoutes(api, {
      catalogue: recharge,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      factors,
      keyring,
      serviceCatalogue,
    }),
  );
  await mountService("bbps", (api) =>
    registerBbpsRoutes(api, {
      catalogue: bbps,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      factors,
      serviceCatalogue,
    }),
  );
  await mountService("dmt", (api) =>
    registerDmtRoutes(api, {
      core,
      quotes: dmtQuotes,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      keyring,
      factors,
      serviceCatalogue,
    }),
  );
  await mountService("settlement", (api) =>
    registerSettlementRoutes(api, {
      core,
      quotes: settlementQuotes,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      keyring,
      factors,
      config,
      limits: settlementLimits,
      smsSender,
      serviceCatalogue,
    }),
  );
  await mountService("aeps", (api) =>
    registerAepsRoutes(api, {
      core,
      catalogue: aeps,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      factors,
      serviceCatalogue,
    }),
  );
  await mountService("registration", (api, appSurface) =>
    registerRegistrationRoutes(api, core, factors, audit, appSurface),
  );
  await mountService("devices", (api) =>
    registerDeviceRoutes(api, {
      core,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      config,
      factors,
      serviceCatalogue,
    }),
  );
  await mountService("kyc", (api, appSurface) =>
    registerKycRoutes(
      api,
      {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
        config,
      },
      appSurface,
    ),
  );
  await app.register(
    async (api) =>
      registerSubAgentRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/portal/subagents/v1" },
  );
  await mountService("upi", (api) =>
    registerUpiRoutes(api, {
      core,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      config,
      factors,
      events,
      serviceCatalogue,
    }),
  );
  const credit = dependencies.database.db
    ? createCreditService({
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        core,
        logger: app.log,
      })
    : {
        accounts: unavailable,
        depositBanks: unavailable,
        depositBranches: unavailable,
        isPasswordLocked: unavailable,
        uploadSlip: unavailable,
        create: unavailable,
        edit: unavailable,
        get: unavailable,
        list: unavailable,
        cancel: unavailable,
      };
  await mountService("pg", (api) =>
    registerPgRoutes(api, {
      core,
      credit,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      config,
      factors,
      events,
      serviceCatalogue,
    }),
  );
  await mountService("cms", (api) =>
    registerCmsRoutes(api, {
      core,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      config,
      factors,
      events,
      serviceCatalogue,
    }),
  );
  await mountService("network", (api) =>
    registerNetworkRoutes(api, {
      core,
      database: dependencies.database as Database,
      redis: dependencies.redis,
      config,
      factors,
      smsSender,
      events,
      serviceCatalogue,
    }),
  );
  await app.register(
    async (api) =>
      registerInsuranceRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
        events,
        serviceCatalogue,
      }),
    { prefix: "/portal/insurance/v1" },
  );
  if (config.DEPLOY_ENV !== "production") {
    const hostedSimParams = z.object({
      kind: z.enum(["wallet", "esign"]),
      attemptId: z.uuid(),
    });
    const hostedSimQuery = z.object({
      outcome: z.enum(["success", "cancelled", "failed"]).optional(),
    });
    app.route({
      method: ["GET", "POST"],
      url: "/_sim/onboarding/hosted/:kind/:attemptId",
      schema: { hide: true, params: hostedSimParams, querystring: hostedSimQuery },
      async handler(request, reply) {
        const { kind, attemptId } = hostedSimParams.parse(request.params);
        const { outcome } = hostedSimQuery.parse(request.query);
        const target = new URL(
          `/_sim/onboarding/hosted/${kind}/${attemptId}`,
          config.CORE_BASE_URL,
        );
        if (outcome) target.searchParams.set("outcome", outcome);
        const upstream = await fetch(target, {
          method: request.method,
          redirect: "manual",
          signal: AbortSignal.timeout(config.CORE_TIMEOUT_MS),
        });
        for (const header of [
          "cache-control",
          "content-security-policy",
          "referrer-policy",
          "x-content-type-options",
          "x-frame-options",
        ]) {
          const value = upstream.headers.get(header);
          if (value) reply.header(header, value);
        }
        const location = upstream.headers.get("location");
        if (location && upstream.status >= 300 && upstream.status < 400) {
          return reply.redirect(location, upstream.status as 301 | 302 | 303 | 307 | 308);
        }
        const contentType = upstream.headers.get("content-type");
        if (contentType) reply.type(contentType);
        return reply.code(upstream.status).send(await upstream.text());
      },
    });
  }
  const onboardingEvents = new Counter({
    name: "bff_onboarding_events_total",
    help: "Onboarding applicant events by name",
    labelNames: ["event"] as const,
    registers: [registry],
  });
  const onboardingConfigStore = createOnboardingConfigStore({
    db: dependencies.database.db,
    redis: dependencies.redis,
    deployEnv: config.DEPLOY_ENV,
  });
  if (dependencies.database.db) {
    await onboardingConfigStore.ensureSeeded();
    await onboardingConfigStore.startSubscriber();
    app.addHook("onClose", async () => {
      await onboardingConfigStore.stopSubscriber();
    });
  }
  const assistTicketService = createAssistTicketService({
    db: dependencies.database.db,
    audit,
    core,
  });
  await app.register(
    async (api) => registerFieldOnboardingRoutes(api, fieldAppGuard, assistTicketService),
    { prefix: "/field/onboarding/v1" },
  );
  await app.register(
    async (api) =>
      registerOnboardingRoutes(api, {
        config,
        redis: dependencies.redis,
        core,
        keyring,
        audit,
        count: (event) => onboardingEvents.inc({ event }),
        repository: createOnboardingRepository(dependencies.database.db),
        configStore: onboardingConfigStore,
        linkLeadSubmitted: dependencies.database.db
          ? (input) => linkLeadOnSubmitted(dependencies.database.db!, input)
          : undefined,
        auth: createOnboardingAuth(
          config,
          dependencies.redis,
          createOnboardingRepository(dependencies.database.db),
          core,
          smsSender,
          dependencies.emailSender ??
            (queueConnection
              ? (emailQueue = createEmailQueue(queueConnection, config, keyring))
              : config.TEST_AUTH_ENABLED
                ? testEmailSender(
                    config,
                    createTestInbox(dependencies.redis, config.OTP_TTL_SECONDS),
                  )
                : fakeEmailSender(config, () => app.log.info("Fake email OTP requested"))),
          (mobile) => factorRepository.findMobile(mobile),
          undefined,
          () => onboardingConfigStore.getPublished().then((snapshot) => snapshot.version),
          {
            assistTickets: assistTicketService,
            linkLeadCreated: dependencies.database.db
              ? (input) => linkLeadOnApplicationCreated(dependencies.database.db!, input)
              : undefined,
            linkLeadCorrectionCreated: dependencies.database.db
              ? (input) => linkLeadOnCorrectionCreated(dependencies.database.db!, input)
              : undefined,
          },
        ),
      }),
    { prefix: "/sdk/onboarding/v1" },
  );
  await mountService("credit", (api) =>
    registerCreditRoutes(api, { config, redis: dependencies.redis, factors, service: credit }),
  );
  const dashboard = dependencies.database.db
    ? createDashboardService(createDashboardRepository(dependencies.database.db))
    : { home: unavailable };
  await mountService("dashboard", (api) => registerDashboardRoutes(api, factors, dashboard));
  const downloads = dependencies.database.db
    ? createDownloadRepository(dependencies.database.db)
    : { list: unavailable, file: unavailable };
  await mountService("downloads", (api) =>
    registerDownloadRoutes(api, {
      current: (id) => factors.current(id, true),
      currentFor: (request) => factors.currentFor(request, true),
      repository: downloads,
    }),
  );
  await mountService("profile", (api) =>
    registerProfileRoutes(api, {
      current: (id) => factors.current(id, true),
      currentFor: (request) => factors.currentFor(request, true),
      redis: dependencies.redis,
      repository: dependencies.database.db
        ? createProfileRepository(dependencies.database.db, keyring)
        : {
            details: unavailable,
            postalOffices: unavailable,
            saveDetails: unavailable,
            iibf: unavailable,
            saveIibf: unavailable,
            iibfFile: unavailable,
            referralCode: unavailable,
            referrals: unavailable,
            terms: unavailable,
            acceptTerms: unavailable,
          },
    }),
  );
  const sdkAuth = createSdkAuth({
    sales: salesRepository,
    getTrackingSettings: dependencies.database.db
      ? () => readTrackingSettings(dependencies.database.db!, istDateString(Date.now()))
      : undefined,
    redis: dependencies.redis,
    clients: dependencies.sdkClients ?? createSdkClientRepository(dependencies.database.db),
    audit,
  });
  await mountSalesService("attendance", (api, field) =>
    registerSalesAttendanceRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      dependencies.database.db,
      sdkAuth,
      audit,
    ),
  );
  await mountSalesService("trail", (api, field) =>
    registerSalesTrailRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      dependencies.database.db,
      audit,
    ),
  );
  const salesLeadsService = createSalesLeadsService({
    db: dependencies.database.db,
    keyring,
    audit,
  });
  await mountSalesService("leads", (api, field) =>
    registerSalesLeadsRoutes(api, field ? fieldAppGuard : salesWebGuard, field, salesLeadsService),
  );
  const salesJoinersService = createSalesJoinersService({
    db: dependencies.database.db,
    audit,
  });
  await mountSalesService("joiners", (api, field) =>
    registerSalesJoinersRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      salesJoinersService,
    ),
  );
  const overdueService = createSalesOverdueService({
    db: dependencies.database.db,
    keyring,
    audit,
  });
  await mountSalesService("overdue", (api, field) =>
    registerSalesOverdueRoutes(api, field ? fieldAppGuard : salesWebGuard, field, overdueService),
  );
  const salesVisitsService = createSalesVisitsService({
    db: dependencies.database.db,
    keyring,
    audit,
  });
  await mountSalesService("visits", (api, field) =>
    registerSalesVisitsRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      salesVisitsService,
    ),
  );
  await mountSalesService("dsr", (api, field) =>
    registerSalesDsrRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      dependencies.database.db,
      audit,
    ),
  );
  await mountSalesService("reports", (api, field) =>
    registerSalesReportsRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      dependencies.database.db,
      audit,
      dependencies.database.db && createReportExports(dependencies.database.db, keyring),
    ),
  );
  await mountSalesService("team", (api, field) =>
    registerSalesTeamRoutes(
      api,
      field ? fieldAppGuard : salesWebGuard,
      field,
      dependencies.database.db,
      audit,
    ),
  );
  const sdkConfigStore =
    dependencies.sdkConfigStore ??
    createSdkConfigStore({
      db: dependencies.database.db,
      redis: dependencies.redis,
      logger: app.log,
    });
  const sdkI18nStore =
    dependencies.sdkI18nStore ??
    createSdkI18nStore({
      db: dependencies.database.db,
      redis: dependencies.redis,
      logger: app.log,
    });
  const sdkInvalidation = await startSdkInvalidationSubscriber({
    redis: dependencies.redis,
    deployEnv: config.DEPLOY_ENV,
    configStore: sdkConfigStore,
    i18nStore: sdkI18nStore,
    logger: app.log,
  });
  app.addHook("onClose", sdkInvalidation.close);
  const sdkOptionSource =
    dependencies.sdkOptionSource ?? createDbOptionSource(dependencies.database.db);
  const sdkRepository = dependencies.sdkRepository ?? createSdkRepository(dependencies.database.db);
  await app.register(async (api) => registerPartnerSdkRoutes(api, { auth: sdkAuth }), {
    prefix: "/partner/sdk/v1",
  });
  registerPortalBrandRoute(app, { configStore: sdkConfigStore, tenant: "rudrapay-default" });
  registerPortalI18nRoutes(app, {
    configStore: sdkConfigStore,
    i18nStore: sdkI18nStore,
    tenant: "rudrapay-default",
  });
  await app.register(
    async (api) =>
      registerSdkRoutes(api, {
        config,
        db: dependencies.database.db,
        redis: dependencies.redis,
        core,
        keyring,
        audit,
        logger: app.log,
        auth: sdkAuth,
        configStore: sdkConfigStore,
        i18nStore: sdkI18nStore,
        optionSource: sdkOptionSource,
        repository: sdkRepository,
      }),
    { prefix: "/sdk" },
  );
  await app.register(async (api) => {
    api.addHook("onRequest", appGuard);
    api.addHook("onRoute", (route) => {
      const operationId = route.schema?.operationId;
      if (!operationId) return;
      route.schema = {
        ...route.schema,
        operationId: `app${operationId[0]!.toUpperCase()}${operationId.slice(1)}`,
        security: [{ appBearer: [] }],
      };
    });
    for (const { prefix, register } of appServices) {
      await api.register(register, { prefix });
    }
  });
  app.addHook("onClose", async () => {
    await Promise.allSettled([
      events?.close(),
      smsQueue?.close(),
      emailQueue?.close(),
      pushQueue?.close(),
      core.close(),
    ]);
    queueConnection?.disconnect();
  });
  return app;
}
