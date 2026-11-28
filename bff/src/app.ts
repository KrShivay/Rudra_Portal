import { registerNetworkRoutes } from "./modules/network/routes.js";
import { registerCmsRoutes } from "./modules/cms/routes.js";
import { createPushQueue, pushAlertChannel } from "./modules/notifications/push.js";
import { createSecurityAlerts, silentAlerts } from "./modules/notifications/alerts.js";
import { createProofRepository } from "./modules/auth/proofs.js";
import { OtpRetryError } from "./modules/auth/otp.js";
import Fastify, { type FastifyBaseLogger } from "fastify";
import { Counter } from "prom-client";
import swagger from "@fastify/swagger";
import { z } from "zod";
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
import { ApplicationError, mapError, problemSchema } from "./platform/errors.js";
import { registerResponseSecurityHeaders, registerSecurity } from "./platform/security.js";
import { registerMetrics } from "./platform/metrics.js";
import { createRedisMetrics } from "./platform/redis-metrics.js";
import { annotateHttpSpan } from "./platform/tracing.js";
import { appendAudit } from "./platform/audit.js";
import { SealedIntegrityError } from "./platform/sealed.js";
import { createSessionStore, sessionCookie } from "./platform/session.js";
import { createAuthRepository, type AuthRepository } from "./modules/auth/repository.js";
import { createCaptchaProvider } from "./modules/auth/captcha.js";
import { createAuthService, type AuditWriter } from "./modules/auth/service.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import { createFactorRepository } from "./modules/auth/factor-repository.js";
import { createFactorService } from "./modules/auth/factors.js";
import { registerFactorRoutes } from "./modules/auth/factor-routes.js";
import { registerLoginHistoryRoutes } from "./modules/auth/login-history.js";
import { fakeSmsSender, type SmsSender } from "./modules/auth/otp.js";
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
import { createSmsQueue } from "./modules/notifications/sms.js";
import type { CoreClient } from "./core/contract/client.js";
import { createBbpsCatalogue } from "./modules/bbps/catalogue.js";
import { createAepsCatalogue } from "./modules/aeps/catalogue.js";
import { createAepsReceiptReader, withAepsReceipts } from "./modules/aeps/receipts.js";
import { registerAepsRoutes } from "./modules/aeps/routes.js";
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
import { createSseHub, createTransactionEvents } from "./modules/transactions/events.js";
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
import { createOnboardingRepository } from "./modules/onboarding/repository.js";
import {
  registerOnboardingRoutes,
  rejectApplicantTokensOutsideOnboarding,
} from "./modules/onboarding/routes.js";

export interface Dependencies {
  database: Pick<Database, "ping"> & Partial<Pick<Database, "db" | "poolStats">>;
  redis: Redis;
  authRepository?: AuthRepository;
  authAudit?: AuditWriter;
  smsSender?: SmsSender;
  emailSender?: EmailOtpSender;
  core?: CoreClient;
  logDestination?: Parameters<typeof createLogger>[1];
}

export async function buildApp(config: Config, dependencies: Dependencies) {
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
  app.addHook("onClose", logger.closeLogFile);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const unavailable = async (): Promise<never> => {
    throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable");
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
    const write = !["GET", "HEAD", "OPTIONS"].includes(request.method);
    const context = { requestId: request.id, ip: request.ip };
    if (error instanceof SealedIntegrityError) {
      await audit({ ...context, action: "data.unseal_failed" });
      return;
    }
    if (route === "/v1/2fa" && request.method === "GET") return;
    if (
      route === "/v1/me" &&
      request.method === "GET" &&
      problem.status === 401 &&
      !request.cookies?.[sessionCookie]
    )
      return;
    // Password rejection and pending-factor outcomes already have a service audit.
    if (
      route === "/v1/login" &&
      request.method === "POST" &&
      error instanceof ApplicationError &&
      ["INVALID_CREDENTIALS", "TEMPORARY_PASSWORD_EXPIRED", "TWO_FACTOR_REQUIRED"].includes(
        error.code,
      )
    )
      return;
    // Second-factor verification already records OTP exhaustion with the factor outcome.
    const otpLimit = problem.code === "OTP_LIMIT_REACHED" && route !== "/v1/2fa/otp/verify";
    if (problem.status === 429 && !otpLimit) return;
    if (route?.startsWith("/v1/") || (!route && write)) {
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
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    if (problem.status === 503) reply.header("Retry-After", "1");
    if (error instanceof OtpRetryError) reply.header("Retry-After", String(error.retryAfter));
    if (problem.status === 429 && !reply.hasHeader("Retry-After"))
      reply.header("Retry-After", String(config.AUTH_WINDOW_SECONDS));
    if (problem.status === 500 && !(error instanceof ApplicationError)) {
      // Error messages and stacks may still contain values.
      request.log.error(
        { code: problem.code, err: error, route: request.routeOptions.url },
        "Request failed",
      );
    } else if (problem.status >= 500) {
      request.log.error({ code: problem.code }, "Request failed");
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
    throw new ApplicationError(404, "NOT_FOUND", "Not Found");
  });
  await app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: { title: "Portal BFF", version: "0.1.0" },
      components: {
        securitySchemes: {
          applicantBearer: {
            type: "http",
            scheme: "bearer",
            description: "Applicant token from POST /v1/onboarding/sessions/{id}/otp/verify",
          },
        },
      },
    },
    transform: openapiTransform,
    transformObject: (input) => {
      if (!("openapiObject" in input)) return input.swaggerObject;
      const openapiObject = openapiTransformObject(input) as typeof input.openapiObject;
      const upload = openapiObject.paths?.["/v1/credit/slips"]?.post;
      if (upload) {
        upload.requestBody = {
          required: true,
          content: Object.fromEntries(
            slipContentTypes.map((type) => [
              type,
              { schema: { type: "string", format: "binary" } },
            ]),
          ),
        };
      }
      const onboardingUpload = openapiObject.paths?.["/v1/onboarding/application/documents"]?.post;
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
      const iibfUpload = openapiObject.paths?.["/v1/me/profile/iibf"]?.post;
      if (iibfUpload) {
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
        const logoutBody = url === "/v1/logout" ? path?.post?.requestBody : undefined;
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
          for (const [status, response] of Object.entries(path?.[method]?.responses ?? {})) {
            if (
              Number(status) >= 400 &&
              "content" in response &&
              response.content?.["application/json"]
            ) {
              response.content["application/problem+json"] = response.content["application/json"];
              delete response.content["application/json"];
            }
          }
        }
      }
      return openapiObject;
    },
  });
  await registerSecurity(app, config, dependencies.redis, (request) => globalRejection(request));
  registerResponseSecurityHeaders(app);
  const { registry, sse, globalRejection, countSecurityEvent } = registerMetrics(
    app,
    dependencies.database.poolStats ? { poolStats: dependencies.database.poolStats } : undefined,
  );
  rejectApplicantTokensOutsideOnboarding(app);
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
        throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable");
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
  const alerts = pushQueue
    ? createSecurityAlerts(pushAlertChannel(pushQueue), dependencies.redis, config, logAlertFailure)
    : silentAlerts;
  const service = createAuthService(
    config,
    dependencies.redis,
    repository,
    createCaptchaProvider(dependencies.redis, config.CAPTCHA_TTL_SECONDS),
    createSessionStore(dependencies.redis, config),
    audit,
    pushRepository.remove,
    alerts,
  );
  await app.register(
    async (api) => registerAuthRoutes(api, service, config.SESSION_ABSOLUTE_SECONDS),
    { prefix: "/v1" },
  );
  let smsQueue: ReturnType<typeof createSmsQueue> | undefined;
  let emailQueue: ReturnType<typeof createEmailQueue> | undefined;
  const factorRepository = dependencies.database.db
    ? createFactorRepository(dependencies.database as Database, config)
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
      };
  const smsSender: SmsSender =
    dependencies.smsSender ??
    // With real infrastructure the worker delivers from the `sms` queue (fake sender or
    // test inbox there); without it (contract generation, inject tests) send in-process.
    (queueConnection
      ? (smsQueue = createSmsQueue(queueConnection, config, createKeyring(config)))
      : config.TEST_AUTH_ENABLED && dependencies.database.db
        ? testInboxSender(
            createTestInbox(dependencies.redis, config.OTP_TTL_SECONDS),
            withApplicantMobiles(createFixtureLookup(dependencies.database as Database)),
          )
        : fakeSmsSender(config, (maskedMobile) =>
            app.log.info({ maskedMobile }, "Fake SMS requested"),
          ));
  const factors = createFactorService(
    config,
    dependencies.redis,
    factorRepository,
    repository,
    createCaptchaProvider(dependencies.redis, config.CAPTCHA_TTL_SECONDS),
    createSessionStore(dependencies.redis, config),
    smsSender,
    audit,
    Date.now,
    dependencies.database.db
      ? createProofRepository(dependencies.database.db, config)
      : { checkProof: unavailable },
    alerts,
    logAlertFailure,
  );
  await app.register(async (api) => registerFactorRoutes(api, factors), { prefix: "/v1" });
  await app.register(
    async (api) =>
      registerLoginHistoryRoutes(api, {
        config,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
        sessions: createSessionStore(dependencies.redis, config),
        audit,
      }),
    { prefix: "/v1" },
  );
  await app.register(async (api) => registerPushTokenRoutes(api, factors, pushRepository, audit), {
    prefix: "/v1",
  });
  const core =
    dependencies.core ??
    createHttpCoreClient(config, {
      metrics: createCoreMetrics(registry),
      logger: app.log,
    });
  const recharge = createRechargeCatalogue(dependencies.redis, core);
  const bbps = createBbpsCatalogue(dependencies.redis, core);
  const aeps = createAepsCatalogue(dependencies.redis, core, dependencies.database as Database);
  const keyring = createKeyring(config);
  await app.register(
    async (api) =>
      registerSupportRoutes(api, {
        current: (id) => factors.current(id, true),
        redis: dependencies.redis,
        repository: dependencies.database.db
          ? createSupportRepository(dependencies.database.db, keyring)
          : { create: unavailable, list: unavailable },
      }),
    { prefix: "/v1/support" },
  );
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
    () =>
      observeRedis(
        new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true }),
        "subscriber",
      ),
    sse,
  );
  await app.register(
    async (api) =>
      registerTransactionRoutes(api, {
        config,
        redis: dependencies.redis,
        database: dependencies.database as Database,
        factors,
        sessions: createSessionStore(dependencies.redis, config),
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
      }),
    { prefix: "/v1" },
  );
  await app.register(
    async (api) =>
      registerReportRoutes(api, { db: dependencies.database.db, core, factors, keyring }),
    { prefix: "/v1" },
  );
  await app.register(async (api) => registerRefundRoutes(api, { factors, core }), {
    prefix: "/v1",
  });
  await app.register(async (api) => registerCommissionRoutes(api, { factors, core }), {
    prefix: "/v1",
  });
  await app.register(
    async (api) =>
      registerWalletRoutes(api, {
        factors,
        core,
        database: dependencies.database as Database,
      }),
    {
      prefix: "/v1",
    },
  );
  await app.register(
    async (api) =>
      registerRechargeRoutes(api, {
        catalogue: recharge,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
      }),
    { prefix: "/v1/recharge" },
  );
  await app.register(
    async (api) =>
      registerBbpsRoutes(api, {
        catalogue: bbps,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
      }),
    { prefix: "/v1/bbps" },
  );
  await app.register(
    async (api) =>
      registerDmtRoutes(api, {
        core,
        quotes: dmtQuotes,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        keyring,
        factors,
      }),
    { prefix: "/v1/dmt" },
  );
  await app.register(
    async (api) =>
      registerSettlementRoutes(api, {
        core,
        quotes: settlementQuotes,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        keyring,
        factors,
        config,
        limits: settlementLimits,
      }),
    { prefix: "/v1/settlement" },
  );
  await app.register(
    async (api) =>
      registerAepsRoutes(api, {
        core,
        catalogue: aeps,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
      }),
    { prefix: "/v1/aeps" },
  );
  await app.register(
    async (api) =>
      registerDeviceRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/v1/devices" },
  );
  await app.register(
    async (api) =>
      registerKycRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        factors,
        config,
      }),
    { prefix: "/v1/kyc" },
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
    { prefix: "/v1/subagents" },
  );
  await app.register(
    async (api) =>
      registerUpiRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/v1/upi" },
  );
  await app.register(
    async (api) =>
      registerPgRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/v1/pg" },
  );
  await app.register(
    async (api) =>
      registerCmsRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/v1/cms" },
  );
  await app.register(
    async (api) =>
      registerNetworkRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/v1/network" },
  );
  await app.register(
    async (api) =>
      registerInsuranceRoutes(api, {
        core,
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        factors,
      }),
    { prefix: "/v1/insurance" },
  );
  const onboardingEvents = new Counter({
    name: "bff_onboarding_events_total",
    help: "Onboarding applicant events by name",
    labelNames: ["event"] as const,
    registers: [registry],
  });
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
        ),
      }),
    { prefix: "/v1/onboarding" },
  );
  const credit = dependencies.database.db
    ? createCreditService({
        database: dependencies.database as Database,
        redis: dependencies.redis,
        config,
        core,
        warn: () => app.log.warn("Credit event unavailable"),
      })
    : {
        accounts: unavailable,
        depositBanks: unavailable,
        depositBranches: unavailable,
        isPasswordLocked: unavailable,
        uploadSlip: unavailable,
        create: unavailable,
        get: unavailable,
        list: unavailable,
        cancel: unavailable,
      };
  await app.register(
    async (api) =>
      registerCreditRoutes(api, { config, redis: dependencies.redis, factors, service: credit }),
    { prefix: "/v1/credit" },
  );
  const dashboard = dependencies.database.db
    ? createDashboardService(createDashboardRepository(dependencies.database.db))
    : { home: unavailable };
  await app.register(async (api) => registerDashboardRoutes(api, factors, dashboard), {
    prefix: "/v1",
  });
  const downloads = dependencies.database.db
    ? createDownloadRepository(dependencies.database.db)
    : { list: unavailable, file: unavailable };
  await app.register(
    (api) =>
      registerDownloadRoutes(api, {
        current: (id) => factors.current(id, true),
        repository: downloads,
      }),
    { prefix: "/v1" },
  );
  await app.register(
    async (api) =>
      registerProfileRoutes(api, {
        current: (id) => factors.current(id, true),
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
    { prefix: "/v1" },
  );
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
