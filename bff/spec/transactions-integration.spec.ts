import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq } from "drizzle-orm";
import { CoreUnavailableError, type CoreClient } from "../src/core/contract/client.js";
import type { Transaction } from "../src/core/contract/schemas.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import { runWithRequestGeo } from "../src/platform/request-geo.js";
import { agents, auditLog, transactions } from "../src/platform/db-schema.js";
import { mapError } from "../src/platform/errors.js";
import { createRedis } from "../src/platform/redis.js";
import { createTransactionService } from "../src/modules/transactions/service.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
  console.warn("SKIP transactions integration: container runtime unavailable.");
}

describe.skipIf(!available)("transaction persistence", () => {
  let pg: StartedPostgreSqlContainer;
  let container: StartedTestContainer;
  let database: Database;
  let redis: ReturnType<typeof createRedis>;
  let agentId: string;
  const clock = new Date("2026-11-17T00:00:00.000Z");
  const createCore = vi.fn();
  const core = { createTransaction: createCore, findTransaction: vi.fn() } as unknown as CoreClient;
  const events = { changed: vi.fn(), scheduleCheck: vi.fn() };
  let service: ReturnType<typeof createTransactionService>;
  const input = () => ({
    agentId,
    idempotencyKey: randomUUID(),
    requestId: "test",
    ip: "127.0.0.1",
    service: "recharge" as const,
    amount: 100,
    details: { value: "fictional" },
  });
  function result(id: string, state: Transaction["state"]): Transaction {
    return {
      id: `core-${id}`,
      clientRef: id,
      agentId,
      service: "recharge",
      amount: 100,
      state,
      reason: null,
      partnerRef: null,
      result: null,
      createdAt: clock.toISOString(),
      updatedAt: clock.toISOString(),
      completedAt: state === "success" ? clock.toISOString() : null,
      reversedAt: null,
    };
  }
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    container = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    const config = {
      ...testConfig(),
      DATABASE_URL: pg.getConnectionUri(),
      REDIS_URL: `redis://${container.getHost()}:${container.getMappedPort(6379)}`,
    };
    database = createDatabase(config);
    redis = createRedis(config);
    await redis.connect();
    await migrate(database.db, { migrationsFolder: "./drizzle" });
    agentId = randomUUID();
    await database.db.insert(agents).values({ id: agentId, mobile: "9999999999", name: "Test" });
    service = createTransactionService({
      database,
      redis,
      config,
      core,
      events,
      audit: vi.fn(),
      now: () => clock,
    });
  });
  beforeEach(() => {
    createCore.mockClear();
  });
  afterAll(async () => {
    redis?.disconnect();
    await database?.close();
    await container?.stop();
    await pg?.stop();
  });
  it("saves the creating fix on the transaction and audit, preserving it on replay", async () => {
    const body = { ...input(), requestId: randomUUID() };
    const geo = {
      latitude: 19.076,
      longitude: 72.8777,
      accuracyM: 10,
      fixAt: clock.toISOString(),
      precision: "precise" as const,
      mock: false,
    };
    createCore.mockImplementationOnce(async (value: { clientRef: string }) => ({
      transaction: result(value.clientRef, "success"),
      replayed: false,
    }));
    const create = (fix: typeof geo) =>
      new Promise<Awaited<ReturnType<typeof service.create>>>((resolve, reject) =>
        runWithRequestGeo(fix, clock, () => {
          void service.create(body).then(resolve, reject);
        }),
      );
    const created = await create(geo);
    expect((await create({ ...geo, latitude: 20 })).replayed).toBe(true);
    expect(
      await database.db
        .select({ geo: transactions.geo })
        .from(transactions)
        .where(eq(transactions.id, created.transaction.id)),
    ).toEqual([{ geo }]);
    expect(
      await database.db
        .select({ geo: auditLog.geo })
        .from(auditLog)
        .where(eq(auditLog.requestId, body.requestId)),
    ).toEqual([{ geo }]);
  });
  it("reserves once, conflicts on another body, and replays current state", async () => {
    const body = input();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    createCore.mockImplementationOnce(async (value: { clientRef: string }) => {
      await gate;
      return { transaction: result(value.clientRef, "success"), replayed: false };
    });
    const first = service.create(body);
    await vi.waitFor(() => expect(createCore).toHaveBeenCalled());
    const second = await service.create(body);
    expect(second.replayed).toBe(true);
    await expect(service.create({ ...body, amount: 101 })).rejects.toMatchObject({
      code: "IDEMPOTENCY_CONFLICT",
    });
    release();
    const created = await first;
    expect((await service.create(body)).transaction.state).toBe("success");
    expect(createCore).toHaveBeenCalledTimes(1);
    expect(
      await database.db
        .select()
        .from(transactions)
        .where(eq(transactions.id, created.transaction.id)),
    ).toHaveLength(1);
    expect(
      (await service.applyCoreTransaction(result(created.transaction.id, "pending")))?.view.state,
    ).toBe("success");
  });
  it("releases an unavailable key for retry", async () => {
    const body = input();
    createCore
      .mockRejectedValueOnce(new CoreUnavailableError("connect_failed", 3))
      .mockImplementationOnce(async (value: { clientRef: string }) => ({
        transaction: result(value.clientRef, "success"),
        replayed: false,
      }));
    await expect(service.create(body)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      retryAfterSeconds: 3,
    });
    expect((await service.create(body)).transaction.state).toBe("success");
  });
  it("keeps a confirmed transaction and its key when lock release fails", async () => {
    const body = input();
    const createCount = createCore.mock.calls.length;
    const set = vi.spyOn(redis, "set").mockRejectedValueOnce(new Error("Command timed out"));
    try {
      const problem = await service.create(body).catch((error) => mapError(error, body.requestId));
      expect(problem).toMatchObject({ status: 503, code: "SERVICE_UNAVAILABLE" });
      expect(createCore).toHaveBeenCalledTimes(createCount);
    } finally {
      set.mockRestore();
    }

    createCore.mockImplementationOnce(async (value: { clientRef: string }) => ({
      transaction: result(value.clientRef, "success"),
      replayed: false,
    }));
    const evalCommand = vi
      .spyOn(redis, "eval")
      .mockRejectedValueOnce(new Error("Connection is closed."));
    try {
      const created = await service.create(body);
      expect(created.transaction.state).toBe("success");
      expect(await service.create(body)).toEqual({
        transaction: created.transaction,
        replayed: true,
      });
      expect(createCore).toHaveBeenCalledTimes(createCount + 1);
    } finally {
      evalCommand.mockRestore();
    }
  });
  it("fails an absent transaction after its deadline and purges expired keys", async () => {
    const body = input();
    createCore.mockImplementationOnce(async (value: { clientRef: string }) => ({
      transaction: result(value.clientRef, "pending"),
      replayed: false,
    }));
    const created = await service.create(body);
    await database.db
      .update(transactions)
      .set({ deadlineAt: new Date(clock.getTime() - 31_000) })
      .where(eq(transactions.id, created.transaction.id));
    vi.mocked(core.findTransaction).mockResolvedValueOnce(null);
    expect(
      (await service.refresh(created.transaction.id, { requestId: "test" }))?.view.reason?.code,
    ).toBe("DEADLINE_EXCEEDED");
    expect(
      await service.purgeExpiredIdempotency(new Date(clock.getTime() + 100_000_000)),
    ).toBeGreaterThan(0);
  });
});
