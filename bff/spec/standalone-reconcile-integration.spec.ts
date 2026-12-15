import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { Redis } from "ioredis";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createStandaloneReconcileService } from "../src/modules/bill-collect/reconcile.js";
import { createTransactionEvents } from "../src/modules/transactions/events.js";
import { createTxnMaintenance, createTxnStatusWorker } from "../src/modules/transactions/worker.js";
import type { TransactionService } from "../src/modules/transactions/types.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { agents, idempotencyKeys, standaloneTransactions } from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createMoneySubmitter } from "../src/platform/money-create.js";
import { createRedis } from "../src/platform/redis.js";
import { unseal } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

describe.skipIf(!docker)("standalone reconciliation integration", () => {
  let bffPg: StartedPostgreSqlContainer;
  let simPg: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let simSql: postgres.Sql;
  let simApp: Awaited<ReturnType<typeof buildSimulator>>;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let queueConnection: Redis;
  let events: ReturnType<typeof createTransactionEvents>;
  let statusWorker: ReturnType<typeof createTxnStatusWorker>;
  let maintenance: Awaited<ReturnType<typeof createTxnMaintenance>>;
  let core: ReturnType<typeof createHttpCoreClient>;
  let config: ReturnType<typeof testConfig>;
  let agentId: string;

  beforeAll(async () => {
    [bffPg, simPg, redisContainer] = await Promise.all([
      new PostgreSqlContainer("postgres:16").start(),
      new PostgreSqlContainer("postgres:16").start(),
      new GenericContainer("redis:7").withExposedPorts(6379).start(),
    ]);

    const simUrl = simPg.getConnectionUri();
    await migrateSimulator(simUrl);
    simSql = postgres(simUrl);
    simApp = await buildSimulator(
      simulatorConfigSchema.parse({
        NODE_ENV: "test",
        SIM_DATABASE_URL: simUrl,
        LOG_LEVEL: "silent",
      }),
    );
    const simAddress = await simApp.listen({ port: 0, host: "127.0.0.1" });

    const redisUrl = `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
    config = {
      ...testConfig(),
      DATABASE_URL: bffPg.getConnectionUri(),
      REDIS_URL: redisUrl,
      CORE_BASE_URL: simAddress,
      TXN_STATUS_DELAYS_MS: [100, 200, 500],
      TXN_FEED_INTERVAL_MS: 60_000,
    };

    database = createDatabase(config);
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    redis = createRedis(config);
    await redis.connect();
    queueConnection = new Redis(redisUrl, { maxRetriesPerRequest: null });

    core = createHttpCoreClient(config);
    events = createTransactionEvents(queueConnection, redis, config);

    agentId = randomUUID();
    await database.db
      .insert(agents)
      .values({ id: agentId, mobile: "9876543210", name: "Test Agent" });
    await simApp.inject({
      method: "POST",
      url: "/_sim/wallets",
      payload: { agentId, balance: 1_000_000 },
    });

    const reconciler = createStandaloneReconcileService({
      database,
      redis,
      config,
      core,
      events,
    });
    const noopTxnService = {
      duePending: async () => [],
      readFeedCursor: async () => null,
      writeFeedCursor: async () => {},
      applyCoreTransaction: async () => null,
      purgeExpiredIdempotency: async () => 0,
      refresh: async () => null,
    } as unknown as TransactionService;
    const noopCredit = {
      applyCoreTransaction: async () => {},
      processDecisions: async () => {},
      reconcileUnconfirmed: async () => {},
      purgeSlips: async () => {},
    };

    statusWorker = createTxnStatusWorker(
      queueConnection,
      config,
      noopTxnService,
      undefined,
      reconciler,
    );
    maintenance = await createTxnMaintenance(
      queueConnection,
      config,
      noopTxnService,
      core,
      events,
      noopCredit,
      undefined,
      reconciler,
    );
  }, 120_000);

  afterAll(async () => {
    await maintenance?.close();
    await statusWorker?.close();
    await events?.close();
    await core?.close();
    queueConnection?.disconnect();
    redis?.disconnect();
    await database?.close();
    await simApp?.close();
    await simSql?.end();
    await Promise.allSettled([redisContainer?.stop(), simPg?.stop(), bffPg?.stop()]);
  });

  it("reconciles a pending CMS payment through sweep + txn-status worker to success", async () => {
    const ref = await core.fetchCmsReference(
      agentId,
      { billerId: "loan", fields: { loan_ref: "LOAN9902", mobile: "9000000000" } },
      { requestId: "req-fetch" },
    );
    const submitMoney = createMoneySubmitter(database, redis, config, {
      warn: () => {},
      error: () => {},
    } as never);
    const idemKey = randomUUID();
    let capturedClientRef = "";
    const fakeReply = {
      header: () => fakeReply,
      code: () => ({ send: (body: unknown) => body }),
    } as never;

    const initial = (await submitMoney({
      agentId,
      key: idemKey,
      operation: "cms.payment.requested",
      input: { fetchRef: ref.fetchRef, amount: 125000, expectedTotal: 125500 },
      audit: (clientRef) => {
        capturedClientRef = clientRef;
        return {
          actorId: agentId,
          action: "cms.payment.requested",
          requestId: "req-pay",
          target: clientRef,
          meta: {},
        };
      },
      reply: fakeReply,
      schema: (await import("../src/core/contract/cms.js")).cmsPaymentSchema,
      conflictMessage: "Payment details changed",
      reconcile: {
        service: "cms",
        scheduleCheck: events.scheduleStandaloneCheck,
      },
      submit: async (clientRef) => {
        const res = await core.payCms(
          agentId,
          { fetchRef: ref.fetchRef, amount: 125000, expectedTotal: 125500, clientRef },
          { requestId: "req-pay" },
        );
        return { resource: res.payment, replayed: res.replayed };
      },
    })) as { id: string; status: string };

    expect(initial.status).toBe("pending");

    // Fast-forward simulator's resolves_at so the next worker poll sees success immediately.
    await simSql`update cms_payments set resolves_at = now() - interval '1 second' where id = ${initial.id}`;
    await database.db
      .update(standaloneTransactions)
      .set({ nextCheckAt: new Date(Date.now() - 1000) })
      .where(eq(standaloneTransactions.id, capturedClientRef));
    await events.scheduleStandaloneSweep(capturedClientRef);

    await vi.waitFor(
      async () => {
        const [row] = await database.db
          .select()
          .from(standaloneTransactions)
          .where(eq(standaloneTransactions.id, capturedClientRef));
        expect(row?.status).toBe("success");
        expect(row?.nextCheckAt).toBeNull();
      },
      { timeout: 10_000, interval: 100 },
    );

    const [idem] = await database.db
      .select()
      .from(idempotencyKeys)
      .where(eq(idempotencyKeys.resourceId, capturedClientRef));
    const keyring = createKeyring(config);
    const replayed = JSON.parse(unseal(keyring, idem!.responseEnc!)) as { status: string };
    expect(replayed.status).toBe("success");
  });

  it("resolves an OUTCOME_UNKNOWN CMS payment via Core by-client-ref lookup", async () => {
    const ref = await core.fetchCmsReference(
      agentId,
      { billerId: "loan", fields: { loan_ref: "LOAN9900", mobile: "9000000000" } },
      { requestId: "req-fetch-2" },
    );
    const clientRef = randomUUID();
    const idemKey = randomUUID();

    // Simulate Core having created the payment while the BFF response timed out (OUTCOME_UNKNOWN).
    const created = await core.payCms(
      agentId,
      { fetchRef: ref.fetchRef, amount: 125000, expectedTotal: 125500, clientRef },
      { requestId: "req-pay-2" },
    );
    expect(created.payment.status).toBe("success");

    await database.db.transaction(async (tx) => {
      await tx.insert(idempotencyKeys).values({
        agentId,
        key: idemKey,
        operation: "cms.payment.requested",
        requestHash: "hash",
        resourceId: clientRef,
        responseStatus: 201,
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await tx.insert(standaloneTransactions).values({
        id: clientRef,
        agentId,
        service: "cms",
        idempotencyKey: idemKey,
        status: "unconfirmed",
        deadlineAt: new Date(Date.now() + 60_000),
        nextCheckAt: new Date(Date.now() - 1000),
      });
    });

    await events.scheduleStandaloneSweep(clientRef);

    await vi.waitFor(
      async () => {
        const [row] = await database.db
          .select()
          .from(standaloneTransactions)
          .where(eq(standaloneTransactions.id, clientRef));
        expect(row?.status).toBe("success");
        expect(row?.coreId).toBe(created.payment.id);
        expect(row?.nextCheckAt).toBeNull();
      },
      { timeout: 10_000, interval: 100 },
    );

    // Also verify missing clientRef returns null on CoreClient.
    expect(await core.findCmsPayment(agentId, randomUUID(), { requestId: "req-miss" })).toBeNull();
  });
});
