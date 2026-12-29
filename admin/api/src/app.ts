import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { requestId } from "@rd/server-kit/request-id";
import { validationLanguage, withMissingFields } from "@rd/server-kit/validation-fields";
import swagger from "@fastify/swagger";
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { createAgentRepository } from "./modules/agents/repository.js";
import {
  createAgentKycClient,
  registerAgentKycRoutes,
  type CoreKyc,
} from "./modules/agents/kyc.js";
import { registerAgentRoutes, registerMoneySubmissionRoutes } from "./modules/agents/routes.js";
import { createAgentService } from "./modules/agents/service.js";
import { createAuthRepository } from "./modules/auth/repository.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import { createAuthService } from "./modules/auth/service.js";
import { registerBootstrapRoute } from "./modules/bootstrap/routes.js";
import { registerPublicBrandRoute } from "./modules/brand/routes.js";
import { createContentRepository } from "./modules/content/repository.js";
import { registerContentRoutes } from "./modules/content/routes.js";
import { createContentService } from "./modules/content/service.js";
import { createCreditRepository } from "./modules/credit/repository.js";
import { registerAuthSettingsRoutes } from "./modules/auth/settings.js";
import { registerSecuritySettingsRoutes } from "./modules/auth/security-settings.js";
import { registerDefaultServicesRoutes } from "./modules/auth/default-services.js";
import { registerCreditRoutes } from "./modules/credit/routes.js";
import { createDownloadRepository } from "./modules/downloads/repository.js";
import { registerDownloadRoutes } from "./modules/downloads/routes.js";
import { createI18nRepository } from "./modules/i18n/repository.js";
import { registerSurfaceI18nRoutes } from "./modules/i18n/public-routes.js";
import { registerI18nRoutes } from "./modules/i18n/routes.js";
import { createIibfRepository } from "./modules/iibf/repository.js";
import { registerIibfRoutes } from "./modules/iibf/routes.js";
import { createIncidentRepository } from "./modules/incidents/repository.js";
import { registerIncidentRoutes } from "./modules/incidents/routes.js";
import { createIncidentService } from "./modules/incidents/service.js";
import { createOnboardingConfigRepository } from "./modules/onboarding-config/repository.js";
import { registerOnboardingConfigRoutes } from "./modules/onboarding-config/routes.js";
import { registerServiceRoutes } from "./modules/services/routes.js";
import { createLeadOptionsRepository } from "./modules/lead-options/repository.js";
import { registerLeadOptionsRoutes } from "./modules/lead-options/routes.js";
import { createRolesRepository } from "./modules/roles/repository.js";
import { registerRolesRoutes } from "./modules/roles/routes.js";
import { createSdkConfigRepository } from "./modules/sdk-config/repository.js";
import { registerSdkConfigRoutes } from "./modules/sdk-config/routes.js";
import { createAttendanceRepository } from "./modules/attendance/repository.js";
import { registerAttendanceRoutes } from "./modules/attendance/routes.js";
import { createSupportRepository } from "./modules/support/repository.js";
import { registerSupportRoutes } from "./modules/support/routes.js";
import { createUserRepository } from "./modules/users/repository.js";
import { registerUserRoutes } from "./modules/users/routes.js";
import { createUserService } from "./modules/users/service.js";
import { createEmployeesRepository } from "./modules/employees/repository.js";
import { registerEmployeeRoutes } from "./modules/employees/routes.js";
import { createHierarchyRepository } from "./modules/hierarchy/repository.js";
import { registerHierarchyRoutes } from "./modules/hierarchy/routes.js";
import { createOverdueRepository } from "./modules/overdue/repository.js";
import { registerOverdueRoutes } from "./modules/overdue/routes.js";
import { createReportConfigRepository } from "./modules/report-config/repository.js";
import { registerReportConfigRoutes } from "./modules/report-config/routes.js";
import { createCoreReviews, type CoreReviews } from "./modules/kyc/core.js";
import { registerKycRoutes } from "./modules/kyc/routes.js";
import { createCoreTransport } from "./platform/core.js";
import type { Config } from "./platform/config.js";
import type { Database } from "./platform/db.js";
import { errorTag } from "@rd/server-kit/error-tag";
import { reportSentryError } from "@rd/server-kit/sentry";
import { banners, notices } from "./platform/db-schema.js";
import { ApplicationError, fieldErrorsSchema, mapError, problemSchema } from "./platform/errors.js";
import { createRedisOutboxDispatcher, type OutboxDispatcher } from "./platform/outbox.js";
import { createSealer, SealedIntegrityError } from "./platform/sealed.js";
import { appendAudit, auditContext } from "./platform/audit.js";
import { createLogger, createRequestLogController } from "./platform/logger.js";
import { registerMetrics } from "./platform/metrics.js";
import {
  bootstrapPath,
  registerResponseSecurityHeaders,
  registerSecurity,
} from "./platform/security.js";
import { classifyAdminRouteSurface } from "./platform/surface.js";
import { configureSessionCookie, createSessionStore, sessionCookie } from "./platform/session.js";

z.globalRegistry.add(problemSchema, { id: "AdminProblem" });
z.globalRegistry.add(fieldErrorsSchema, {
  id: "AdminFieldErrors",
  description:
    "Field path to message code for schema validation. Use dot notation for nested fields and brackets for array indexes. The $ key denotes a request-level error. Endpoint-specific errors may return their existing field messages.",
});

export async function buildApp(
  config: Config,
  {
    database,
    redis,
    core,
    coreReviews,
    outboxDispatcher,
    logDestination,
  }: {
    database: Database;
    redis: Redis;
    core?: CoreKyc;
    coreReviews?: CoreReviews;
    outboxDispatcher?: OutboxDispatcher;
    logDestination?: Parameters<typeof createLogger>[1];
  },
) {
  configureSessionCookie(config);
  const logger = createLogger(config, logDestination);
  const app = Fastify({
    // The loopback nginx edge replaces X-Forwarded-For with the client address.
    trustProxy: (address, hop) =>
      hop === 0 && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address),
    loggerInstance: logger as FastifyBaseLogger,
    logController: createRequestLogController(),
    requestIdHeader: false,
    genReqId: requestId,
    requestTimeout: 30_000,
    bodyLimit: 16_384,
    exposeHeadRoutes: false,
  });
  app.addHook("onClose", logger.closeLogFile);
  app.setValidatorCompiler(withMissingFields(validatorCompiler));
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest("staff", null);
  app.addHook("onRequest", async (_request, reply) => {
    reply.header("X-Request-ID", reply.request.id);
  });
  registerResponseSecurityHeaders(app);
  app.addHook("onError", async (request, _reply, error) => {
    if (error instanceof SealedIntegrityError)
      await appendAudit(
        database.db,
        auditContext(request, request.staff?.user),
        "data.unseal_failed",
      );
  });
  app.setErrorHandler((error, request, reply) => {
    if (!reply.hasHeader("X-Request-ID")) reply.header("X-Request-ID", request.id);
    const problem = mapError(
      error,
      request.id,
      validationLanguage(request.headers["accept-language"]),
    );
    if (problem.status === 503) reply.header("Retry-After", "1");
    const reason = (error instanceof ApplicationError ? error.reason : problem.reason) ?? null;
    const fields = {
      code: problem.code,
      reason,
      requestId: request.id,
      status: problem.status,
    };
    if (problem.status >= 500) {
      request.log.error(
        problem.reason === "UNHANDLED_EXCEPTION" ? { ...fields, ...errorTag(error) } : fields,
        "Request failed",
      );
      reportSentryError(error, {
        requestId: request.id,
        code: problem.code,
        reason: reason ?? undefined,
        route: request.routeOptions.url ?? "unmatched",
      });
    } else request.log.warn(fields, "Request failed");
    void reply.code(problem.status).type("application/problem+json").send(problem);
  });
  app.setNotFoundHandler(() => {
    throw new ApplicationError(404, "NOT_FOUND", "Not Found", undefined, {
      reason: "ROUTE_NOT_FOUND",
    });
  });
  await app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: { title: "Back-office API", version: "0.1.0" },
      components: {
        securitySchemes: {
          staffSession: { type: "apiKey", in: "cookie", name: sessionCookie },
          bootstrapToken: { type: "http", scheme: "bearer" },
        },
      },
      security: [{ staffSession: [] }],
    },
    transform: jsonSchemaTransform,
    transformObject: (document) => {
      if (!("openapiObject" in document)) return document.swaggerObject;
      const openapiObject = jsonSchemaTransformObject(document) as typeof document.openapiObject;
      // Neither registered schema is used as request input.
      delete openapiObject.components?.schemas?.AdminProblemInput;
      delete openapiObject.components?.schemas?.AdminFieldErrorsInput;
      for (const [url, path] of Object.entries(openapiObject.paths ?? {})) {
        for (const method of ["get", "post", "patch", "put", "delete"] as const) {
          const operation = path?.[method];
          if (!operation) continue;
          const surface = classifyAdminRouteSurface(url);
          if (
            url === "/admin/auth/v1/login" ||
            surface === "adminPublic" ||
            url.startsWith("/kyc/i18n/v1/") ||
            surface === "infra"
          )
            operation.security = [];
          if (method !== "get" && url !== bootstrapPath) {
            operation.parameters ??= [];
            operation.parameters.push({
              name: "X-Requested-With",
              in: "header",
              required: true,
              schema: { type: "string", enum: ["admin"] },
            });
          }
          for (const [status, response] of Object.entries(operation.responses ?? {})) {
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
  await registerSecurity(app, config, redis);
  registerMetrics(app);
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const healthy = z.object({ status: z.literal("ok") });
  typed.get("/healthz", { schema: { response: { 200: healthy } } }, async () => ({
    status: "ok" as const,
  }));
  typed.get("/readyz", { schema: { response: { 200: healthy, 503: problemSchema } } }, async () => {
    const checks = await Promise.allSettled([database.ping(), redis.ping()]);
    if (checks.some((check) => check.status === "rejected"))
      throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", undefined, {
        reason: "STAFF_READINESS_DEPENDENCY_PING_FAILED",
      });
    return { status: "ok" as const };
  });
  const { db } = database;
  const sealer = createSealer(config);
  const ownedOutbox = outboxDispatcher
    ? undefined
    : createRedisOutboxDispatcher(config, undefined, db);
  if (ownedOutbox) app.addHook("onClose", ownedOutbox.close);
  const dispatchOutbox = outboxDispatcher ?? ownedOutbox!.dispatch;
  if (config.ADMIN_BOOTSTRAP_TOKEN) registerBootstrapRoute(app, db, config.ADMIN_BOOTSTRAP_TOKEN);
  const auth = createAuthService(
    createAuthRepository(db),
    createSessionStore(redis, config),
    config.KYC_WEB_ORIGIN,
  );
  const mountWithValidation = async (
    prefix: string,
    register: (api: FastifyInstance) => unknown,
  ) => {
    await app.register(
      async (api) => {
        // Authorize before returning validation details from protected routes.
        api.addHook("onRoute", (route) => {
          if (route.preHandler) route.attachValidation = true;
        });
        await register(api);
      },
      { prefix },
    );
  };
  await mountWithValidation("/admin/auth/v1", (api) => registerAuthRoutes(api, auth, redis));
  await app.register(
    async (api) => {
      await registerPublicBrandRoute(api, {
        db,
        redis,
        tenant: "rudrapay-default",
        deployEnv: config.DEPLOY_ENV,
      });
    },
    { prefix: "/admin/config/v1" },
  );
  await mountWithValidation("/admin/settings/v1", (api) => {
    registerAuthSettingsRoutes(api, db, auth);
    registerSecuritySettingsRoutes(api, db, auth, redis, config.DEPLOY_ENV);
    registerDefaultServicesRoutes(api, db, auth);
  });
  await mountWithValidation("/admin/services/v1", (api) =>
    registerServiceRoutes(api, db, auth, redis, config.DEPLOY_ENV),
  );
  await mountWithValidation("/admin/users/v1", (api) =>
    registerUserRoutes(
      api,
      createUserService(createUserRepository(db), config, sealer, dispatchOutbox),
      auth,
    ),
  );
  await mountWithValidation("/admin/employees/v1", (api) =>
    registerEmployeeRoutes(api, createEmployeesRepository(db), auth),
  );
  await mountWithValidation("/admin/hierarchy/v1", (api) =>
    registerHierarchyRoutes(api, createHierarchyRepository(db), auth),
  );
  await mountWithValidation("/admin/overdue/v1", (api) =>
    registerOverdueRoutes(api, createOverdueRepository(db), auth),
  );
  await mountWithValidation("/admin/report-config/v1", (api) =>
    registerReportConfigRoutes(api, createReportConfigRepository(db), auth),
  );
  const transport = createCoreTransport(config);
  app.addHook("onClose", transport.close);
  const reviewsClient = coreReviews ?? createCoreReviews(transport);
  const agentService = createAgentService(
    createAgentRepository(db),
    config,
    reviewsClient,
    sealer,
    dispatchOutbox,
  );
  await mountWithValidation("/admin/agents/v1", (api) => {
    registerAgentRoutes(api, agentService, auth);
    registerAgentKycRoutes(api, { db, core: core ?? createAgentKycClient(transport) }, auth);
  });
  await mountWithValidation("/admin/money-submissions/v1", (api) =>
    registerMoneySubmissionRoutes(api, agentService, auth),
  );
  await mountWithValidation("/kyc/cases/v1", (api) =>
    registerKycRoutes(api, db, reviewsClient, auth, {
      redis,
      intervalMs: config.KYC_SYNC_INTERVAL_MS,
      coreConfigured: Boolean(config.CORE_BASE_URL || coreReviews),
    }),
  );
  await mountWithValidation("/admin/credit/v1", (api) =>
    registerCreditRoutes(api, createCreditRepository(db, sealer), auth, redis),
  );
  await mountWithValidation("/admin/downloads/v1", (api) =>
    registerDownloadRoutes(api, createDownloadRepository(db), auth),
  );
  await mountWithValidation("/admin/support/v1", (api) =>
    registerSupportRoutes(api, createSupportRepository(db, sealer), auth),
  );
  await mountWithValidation("/admin/iibf/v1", (api) =>
    registerIibfRoutes(api, createIibfRepository(db), auth),
  );
  await mountWithValidation("/admin/banners/v1", (api) =>
    registerContentRoutes(
      api,
      "banners",
      createContentService(createContentRepository(db, banners)),
      auth,
    ),
  );
  await mountWithValidation("/admin/notices/v1", (api) =>
    registerContentRoutes(
      api,
      "notices",
      createContentService(createContentRepository(db, notices)),
      auth,
    ),
  );
  await mountWithValidation("/admin/onboarding-config/v1", (api) =>
    registerOnboardingConfigRoutes(
      api,
      createOnboardingConfigRepository(db),
      auth,
      redis,
      config.DEPLOY_ENV,
    ),
  );
  await mountWithValidation("/admin/incidents/v1", (api) =>
    registerIncidentRoutes(api, createIncidentService(createIncidentRepository(db)), auth),
  );
  await app.register(
    async (api) => {
      api.addHook("onRoute", (route) => {
        if (route.preHandler) route.attachValidation = true;
      });
      registerI18nRoutes(api, createI18nRepository(db), auth, redis, config.DEPLOY_ENV);
    },
    { prefix: "/admin/i18n/v1" },
  );
  await app.register(
    async (api) => {
      await registerSurfaceI18nRoutes(
        api,
        { db, redis, tenant: "rudrapay-default", deployEnv: config.DEPLOY_ENV },
        {
          namespace: "admin",
          operationPrefix: "AdminPublicI18n",
          descriptionLabel: "admin",
        },
      );
    },
    { prefix: "/admin/i18n/v1/public" },
  );
  await app.register(
    async (api) => {
      await registerSurfaceI18nRoutes(
        api,
        { db, redis, tenant: "rudrapay-default", deployEnv: config.DEPLOY_ENV },
        {
          namespace: "kyc",
          operationPrefix: "KycI18n",
          descriptionLabel: "KYC",
        },
      );
    },
    { prefix: "/kyc/i18n/v1" },
  );
  await app.register(
    async (api) => {
      api.addHook("onRoute", (route) => {
        if (route.preHandler) route.attachValidation = true;
      });
      registerSdkConfigRoutes(api, createSdkConfigRepository(db), auth, redis, config.DEPLOY_ENV);
    },
    { prefix: "/admin/sdk-config/v1" },
  );
  await app.register(
    async (api) => {
      api.addHook("onRoute", (route) => {
        if (route.preHandler) route.attachValidation = true;
      });
      registerRolesRoutes(api, createRolesRepository(db), auth);
    },
    { prefix: "/admin/roles/v1" },
  );
  await app.register(
    async (api) => {
      api.addHook("onRoute", (route) => {
        if (route.preHandler) route.attachValidation = true;
      });
      registerLeadOptionsRoutes(api, createLeadOptionsRepository(db), auth);
    },
    { prefix: "/admin/lead-options/v1" },
  );
  await app.register(
    async (api) => {
      api.addHook("onRoute", (route) => {
        if (route.preHandler) route.attachValidation = true;
      });
      registerAttendanceRoutes(api, createAttendanceRepository(db), auth);
    },
    { prefix: "/admin/attendance/v1" },
  );
  return app;
}
