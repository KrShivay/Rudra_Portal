import { Counter } from "prom-client";
import { SpanKind } from "@opentelemetry/api";
import { loadConfig } from "./platform/config.js";
import { createLogger, startupDiagnostic } from "./platform/logger.js";
import { installShutdown } from "@rd/server-kit/shutdown";
import { initSentry, reportSentryError } from "@rd/server-kit/sentry";
import { packageVersion } from "./platform/package-version.js";
import { startTracing, traceOperation } from "./platform/tracing.js";
import { closeWorker } from "./platform/worker-shutdown.js";

let tracing: ReturnType<typeof startTracing>;
let sentry: Awaited<ReturnType<typeof initSentry>>;
async function main() {
  const config = loadConfig();
  tracing = startTracing("rd-worker");
  sentry = await initSentry({
    service: "rd-worker",
    version: packageVersion,
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT ?? config.DEPLOY_ENV,
    tracesSampleRate: config.SENTRY_TRACES_SAMPLE_RATE,
  });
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
    { fakeMessageSender, smtpEmailSender, smtpMessageSender },
    { createTempPasswordOutboxProcessor },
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
    { createReportExports },
    { createReportFilesWorker },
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
    import("./modules/notifications/temp-password-outbox.js"),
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
    import("./modules/sales/report-files.js"),
    import("./modules/sales/report-files-worker.js"),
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
    const keyring = createKeyring(config);
    const smsSender = (testInboxTtl: number) =>
      createSmsSender(config, {
        log: (maskedMobile) => logger.info({ maskedMobile }, "Fake SMS requested"),
        testSender: testInboxSender(
          createTestInbox(redis, testInboxTtl),
          withApplicantMobiles(createFixtureLookup(database)),
        ),
      });
    const messageEmailSender =
      config.EMAIL_TRANSPORT === "smtp"
        ? smtpMessageSender(config)
        : fakeMessageSender(config, () => logger.info("Fake temporary password email requested"));
    const tempPasswordInbox =
      config.TEST_AUTH_ENABLED && config.DEPLOY_ENV === "test"
        ? createTestInbox(redis, config.TEMP_CREDENTIAL_TTL_HOURS * 3600)
        : undefined;
    const processTempPasswordOutbox = createTempPasswordOutboxProcessor({
      database,
      keyring,
      emailSender: messageEmailSender,
      smsSender: smsSender(config.TEMP_CREDENTIAL_TTL_HOURS * 3600),
      testInbox: tempPasswordInbox,
      logger,
    });
    const worker = new Worker(
      "outbox",
      async (job) => {
        const outboxId =
          job.data && typeof job.data === "object" && "outboxId" in job.data
            ? String((job.data as { outboxId: unknown }).outboxId)
            : undefined;
        if (!outboxId) return undefined;
        return processTempPasswordOutbox(outboxId);
      },
      {
        connection,
        prefix: `${redisPrefix(config)}queue`,
        concurrency: 5,
      },
    );
    // ioredis does not add its key prefix to pub/sub channels, and the admin API uses it.
    const outboxChannel = `${redisPrefix(config)}outbox`;
    const outboxSub = redis.duplicate();
    outboxSub.on("error", () => {});
    outboxSub.on("message", (channel, outboxId) => {
      if (channel !== `${outboxChannel}:notify`) return;
      void processTempPasswordOutbox(outboxId)
        .then((result) =>
          redis.publish(`${outboxChannel}:result:${outboxId}`, JSON.stringify(result)),
        )
        .catch((error: unknown) => {
          logger.error("Outbox notification delivery failed");
          reportSentryError(error, { code: "WORKER_ERROR", reason: "OUTBOX_DELIVERY_ERROR" });
        });
    });
    await outboxSub.connect();
    await outboxSub.subscribe(`${outboxChannel}:notify`);
    metrics.observe(worker);
    worker.on("error", (error) => {
      logger.error("Outbox worker failed");
      reportSentryError(error, { code: "WORKER_ERROR", reason: "OUTBOX_WORKER_ERROR" });
    });
    const push = createPushWorker(
      connection,
      config,
      createPushTokenRepository(database),
      createPushSender(config, (event) => logger.info({ event }, "Fake push requested")),
    );
    metrics.observe(push);
    push.on("error", (error) => {
      logger.error("Push worker failed");
      reportSentryError(error, { code: "WORKER_ERROR", reason: "PUSH_WORKER_ERROR" });
    });
    push.on("failed", (_job, error) => {
      logger.error("Push job failed");
      reportSentryError(error, { code: "WORKER_JOB_FAILED", reason: "PUSH_JOB_FAILED" });
    });
    const sms = createSmsWorker(
      connection,
      config,
      keyring,
      smsSender(config.OTP_TTL_SECONDS),
      createSmsDeliveryStore(redis, config.OTP_TTL_SECONDS),
    );
    metrics.observe(sms);
    sms.on("error", (error) => {
      logger.error("SMS worker failed");
      reportSentryError(error, { code: "WORKER_ERROR", reason: "SMS_WORKER_ERROR" });
    });
    sms.on("failed", (_job, error) => {
      logger.error("SMS job failed");
      reportSentryError(error, { code: "WORKER_JOB_FAILED", reason: "SMS_JOB_FAILED" });
    });
    const events = createTransactionEvents(connection, redis, config);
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
    email.on("error", (error) => {
      logger.error("Email worker failed");
      reportSentryError(error, { code: "WORKER_ERROR", reason: "EMAIL_WORKER_ERROR" });
    });
    email.on("failed", (_job, error) => {
      logger.error("Email job failed");
      reportSentryError(error, { code: "WORKER_JOB_FAILED", reason: "EMAIL_JOB_FAILED" });
    });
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
    status.on("error", (error) => {
      logger.error("Transaction status worker failed");
      reportSentryError(error, { code: "WORKER_ERROR", reason: "TXN_STATUS_WORKER_ERROR" });
    });
    status.on("failed", (_job, error) => {
      logger.error("Transaction status job failed");
      reportSentryError(error, { code: "WORKER_JOB_FAILED", reason: "TXN_STATUS_JOB_FAILED" });
    });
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
    maintenance.worker.on("error", (error) => {
      logger.error("Transaction maintenance worker failed");
      reportSentryError(error, { code: "WORKER_ERROR", reason: "TXN_MAINTENANCE_WORKER_ERROR" });
    });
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
        email: messageEmailSender,
        logger,
      }),
      (worker) => {
        metrics.observe(worker);
        worker.on("error", (error) => {
          logger.error("KYC decision worker failed");
          reportSentryError(error, { code: "WORKER_ERROR", reason: "KYC_DECISION_WORKER_ERROR" });
        });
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
    const reportFiles = await createReportFilesWorker(
      connection,
      config,
      createReportExports(database.db, keyring),
      logger,
      metrics.observe,
    );
    installShutdown(() => {
      outboxSub.disconnect();
      return closeWorker({
        metrics,
        workers: [
          reportFiles,
          retention,
          provisioning,
          maintenance,
          status,
          email,
          sms,
          push,
          worker,
        ],
        events,
        core,
        database,
        redis,
        connection,
        tracing,
        sentry,
        logger,
      });
    }, config.SHUTDOWN_TIMEOUT_MS);
    await Promise.all([
      worker.waitUntilReady(),
      push.waitUntilReady(),
      sms.waitUntilReady(),
      email.waitUntilReady(),
      status.waitUntilReady(),
      provisioning.worker.waitUntilReady(),
      retention.worker.waitUntilReady(),
      reportFiles.worker.waitUntilReady(),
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
  await sentry?.close().catch(() => {});
  await tracing?.shutdown().catch(() => {});
  process.stderr.write(`Worker startup failed: ${startupDiagnostic(error)}\n`);
  process.exitCode = 1;
});
