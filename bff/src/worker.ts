import { Counter } from "prom-client";
import { SpanKind } from "@opentelemetry/api";
import { loadConfig } from "./platform/config.js";
import { createLogger, startupDiagnostic } from "./platform/logger.js";
import { installShutdown } from "@rd/server-kit/shutdown";
import { startTracing, traceOperation } from "./platform/tracing.js";
import { closeWorker } from "./platform/worker-shutdown.js";

let tracing: ReturnType<typeof startTracing>;
async function main() {
  const config = loadConfig();
  tracing = startTracing("rd-worker");
  const [
    { Worker },
    { Redis },
    { createRedis, redisPrefix },
    { createDatabase },
    { appendAudit },
    { createKeyring },
    { createPushTokenRepository },
    { createPushSender, createPushWorker },
    { createSmsSender, createSmsWorker },
    { createSmsDeliveryStore },
    { createEmailWorker },
    { smtpEmailSender },
    { fakeEmailSender },
    {
      assertTestAuthHost,
      createFixtureLookup,
      createTestInbox,
      testEmailSender,
      testInboxSender,
      withApplicantMobiles,
    },
    { createHttpCoreClient },
    { createCreditService },
    { withDmtVerificationResults },
    { withSettlementResults },
    { createTransactionEvents },
    { createTransactionService },
    { createTxnMaintenance, createTxnStatusWorker },
    { createStandaloneReconcileService },
    { createCoreMetrics },
    { createRedisMetrics },
    { createWorkerMetrics },
    { createOnboardingProvisioning, createOnboardingProvisioningWorker },
    { createOnboardingRepository },
    { createOnboardingRetentionWorker },
  ] = await Promise.all([
    import("bullmq"),
    import("ioredis"),
    import("./platform/redis.js"),
    import("./platform/db.js"),
    import("./platform/audit.js"),
    import("./platform/keyring.js"),
    import("./modules/agents/push-tokens.js"),
    import("./modules/notifications/push.js"),
    import("./modules/notifications/sms.js"),
    import("./modules/notifications/sms-delivery.js"),
    import("./modules/notifications/email.js"),
    import("./modules/notifications/smtp-email.js"),
    import("./modules/onboarding/auth.js"),
    import("./modules/test-auth/test-auth.js"),
    import("./core/http-client.js"),
    import("./modules/credit/service.js"),
    import("./modules/dmt/receipts.js"),
    import("./modules/settlement/receipts.js"),
    import("./modules/transactions/events.js"),
    import("./modules/transactions/service.js"),
    import("./modules/transactions/worker.js"),
    import("./modules/bill-collect/reconcile.js"),
    import("./core/metrics.js"),
    import("./platform/redis-metrics.js"),
    import("./platform/worker-metrics.js"),
    import("./modules/onboarding/provisioning.js"),
    import("./modules/onboarding/repository.js"),
    import("./modules/onboarding/retention.js"),
  ]);
  assertTestAuthHost(config);
  const logger = createLogger(config);
  const database = createDatabase(config);
  // BullMQ requires blocking commands, no ioredis keyPrefix and unlimited retries.
  const connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
  connection.on("error", () => logger.error("Worker Redis connection failed"));
  // Prefixed client for the test inbox, idempotency locks and pub/sub publishing.
  const redis = createRedis(config);
  const metricsConnection = new Redis(config.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: config.REDIS_COMMAND_TIMEOUT_MS,
  });
  metricsConnection.on("error", () => {});
  const metrics = createWorkerMetrics(config, database, metricsConnection);
  const observeRedis = createRedisMetrics(metrics.registry);
  observeRedis(connection, "queue");
  observeRedis(metricsConnection, "queue_metrics");
  observeRedis(redis, "app");
  const core = createHttpCoreClient(config, {
    logger,
    metrics: createCoreMetrics(metrics.registry),
  });
  try {
    await connection.connect();
    await redis.connect();
    await metrics.listen();
    const worker = new Worker(
      "outbox",
      async () => {
        /* No business work in P0.1. */
      },
      {
        connection,
        prefix: `${redisPrefix(config)}queue`,
        concurrency: 1,
      },
    );
    metrics.observe(worker);
    worker.on("error", () => logger.error("Outbox worker failed"));
    const push = createPushWorker(
      connection,
      config,
      createPushTokenRepository(database),
      createPushSender(config, (event) => logger.info({ event }, "Fake push requested")),
    );
    metrics.observe(push);
    push.on("error", () => logger.error("Push worker failed"));
    push.on("failed", () => logger.error("Push job failed"));
    const smsSender = (testInboxTtl: number) =>
      createSmsSender(config, {
        log: (maskedMobile) => logger.info({ maskedMobile }, "Fake SMS requested"),
        testSender: testInboxSender(
          createTestInbox(redis, testInboxTtl),
          withApplicantMobiles(createFixtureLookup(database)),
        ),
      });
    const sms = createSmsWorker(
      connection,
      config,
      createKeyring(config),
      smsSender(config.OTP_TTL_SECONDS),
      createSmsDeliveryStore(redis, config.OTP_TTL_SECONDS),
    );
    metrics.observe(sms);
    sms.on("error", () => logger.error("SMS worker failed"));
    sms.on("failed", () => logger.error("SMS job failed"));
    const events = createTransactionEvents(connection, redis, config);
    const keyring = createKeyring(config);
    const emailSender =
      config.EMAIL_TRANSPORT === "smtp"
        ? smtpEmailSender(config)
        : fakeEmailSender(config, () => logger.info("Fake email OTP requested"));
    const email = createEmailWorker(
      connection,
      config,
      keyring,
      config.TEST_AUTH_ENABLED
        ? testEmailSender(config, createTestInbox(redis, config.OTP_TTL_SECONDS), emailSender)
        : emailSender,
    );
    metrics.observe(email);
    email.on("error", () => logger.error("Email worker failed"));
    email.on("failed", () => logger.error("Email job failed"));
    const transactionCore = withSettlementResults(
      withDmtVerificationResults(core, database, keyring),
      database,
      keyring,
    );
    const transactions = createTransactionService({
      database,
      redis,
      config,
      core: transactionCore,
      events,
      audit: (event) => appendAudit(database, event, metrics.countSecurityEvent, logger),
      logger,
    });
    const standalone = createStandaloneReconcileService({
      database,
      redis,
      config,
      core,
      events,
      logger,
    });
    const tracedStandalone = {
      ...standalone,
      refresh: (...args: Parameters<typeof standalone.refresh>) =>
        traceOperation("standalone-status", SpanKind.CONSUMER, () => standalone.refresh(...args)),
    };
    const status = createTxnStatusWorker(
      connection,
      config,
      {
        ...transactions,
        refresh: (...args) =>
          traceOperation("txn-status", SpanKind.CONSUMER, () => transactions.refresh(...args)),
      },
      metrics.poll,
      tracedStandalone,
    );
    metrics.observe(status);
    status.on("error", () => logger.error("Transaction status worker failed"));
    status.on("failed", () => logger.error("Transaction status job failed"));
    const credit = createCreditService({
      database,
      redis,
      config,
      core,
      logger,
    });
    const maintenance = await createTxnMaintenance(
      connection,
      config,
      transactions,
      transactionCore,
      events,
      credit,
      () => logger.warn("Transaction feed unavailable"),
      tracedStandalone,
    );
    maintenance.worker.on("error", () => logger.error("Transaction maintenance worker failed"));
    metrics.observe(maintenance.worker);
    const kycFailures = new Counter({
      name: "bff_worker_kyc_decision_retries_exhausted_total",
      help: "KYC decision feed jobs that exhausted their retries",
      registers: [metrics.registry],
    });
    const provisioning = await createOnboardingProvisioningWorker(
      connection,
      config,
      createOnboardingProvisioning({
        database,
        core,
        config,
        keyring,
        sms: smsSender(config.TEMP_CREDENTIAL_TTL_HOURS * 3600),
      }),
      (worker) => {
        metrics.observe(worker);
        worker.on("error", () => logger.error("KYC decision worker failed"));
      },
      () => {
        kycFailures.inc();
        logger.error("KYC decision processing exhausted retries");
      },
    );
    const retention = await createOnboardingRetentionWorker(
      connection,
      config,
      createOnboardingRepository(database.db),
      logger,
      metrics.observe,
    );
    installShutdown(
      () =>
        closeWorker({
          metrics,
          workers: [retention, provisioning, maintenance, status, email, sms, push, worker],
          events,
          core,
          database,
          redis,
          connection,
          tracing,
          logger,
        }),
      config.SHUTDOWN_TIMEOUT_MS,
    );
    await Promise.all([
      worker.waitUntilReady(),
      push.waitUntilReady(),
      sms.waitUntilReady(),
      email.waitUntilReady(),
      status.waitUntilReady(),
      provisioning.worker.waitUntilReady(),
      retention.worker.waitUntilReady(),
    ]);
    logger.info("Outbox worker ready");
  } catch (error) {
    try {
      await metrics.close();
      await core.close();
      await database.close();
      redis.disconnect();
      connection.disconnect();
    } finally {
      await logger.closeLogFile();
    }
    throw error;
  }
}
void main().catch(async (error: unknown) => {
  await tracing?.shutdown().catch(() => {});
  process.stderr.write(`Worker startup failed: ${startupDiagnostic(error)}\n`);
  process.exitCode = 1;
});
