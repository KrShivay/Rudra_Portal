import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { CoreProblemError } from "../src/core/contract/client.js";
import {
  createStandaloneReconcileService,
  type StandaloneCoreClient,
} from "../src/modules/bill-collect/reconcile.js";
import {
  standaloneTransactions,
  type StandaloneService,
  type StandaloneTransactionRow,
} from "../src/modules/bill-collect/reconcile-schema.js";
import type { Database } from "../src/platform/db.js";
import { idempotencyKeys } from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { unseal } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

function makeFakeDb(initialRows: StandaloneTransactionRow[]) {
  const rows = new Map(initialRows.map((r) => [r.id, { ...r }]));
  const idemResponses = new Map<string, string>();
  let forceCasMiss = false;

  const database = {
    db: {
      select: () => ({
        from: (table: unknown) => ({
          where: () => ({
            limit: async () => {
              if (table !== standaloneTransactions) return [];
              // Return the first row matching; tests pass single-row or use findById below.
              return [];
            },
          }),
        }),
      }),
    },
  };

  // Better targeted mock inspecting drizzle query builder calls per test
  const db = {
    select: (fields?: Record<string, unknown>) => ({
      from: (table: unknown) => ({
        where: (cond: unknown) => {
          void cond;
          if (fields && "id" in fields && table === standaloneTransactions) {
            return {
              orderBy: () => ({
                limit: async (limit: number) =>
                  [...rows.values()]
                    .filter(
                      (r) =>
                        (r.status === "pending" || r.status === "unconfirmed") &&
                        r.nextCheckAt !== null,
                    )
                    .sort((a, b) => a.nextCheckAt!.getTime() - b.nextCheckAt!.getTime())
                    .slice(0, limit)
                    .map((r) => ({ id: r.id })),
              }),
            };
          }
          return {
            limit: async () => {
              const first = [...rows.values()][0];
              return first ? [{ ...first }] : [];
            },
          };
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (changes: Record<string, unknown>) => ({
        where: () => {
          if (table === idempotencyKeys) {
            if (typeof changes.responseEnc === "string") {
              idemResponses.set("latest", changes.responseEnc);
            }
            return Promise.resolve();
          }
          return {
            returning: async () => {
              if (forceCasMiss) return [];
              const first = [...rows.values()][0];
              if (!first) return [];
              const updated = { ...first, ...changes } as StandaloneTransactionRow;
              rows.set(first.id, updated);
              return [{ ...updated }];
            },
          };
        },
      }),
    }),
  };

  void database;
  return {
    database: { db } as unknown as Database,
    rows,
    idemResponses,
    setForceCasMiss(miss: boolean) {
      forceCasMiss = miss;
    },
  };
}

function makeRow(overrides: Partial<StandaloneTransactionRow> = {}): StandaloneTransactionRow {
  const createdAt = new Date("2026-12-10T10:00:00.000Z");
  return {
    geo: null,
    id: randomUUID(),
    agentId: randomUUID(),
    service: "cms",
    idempotencyKey: randomUUID(),
    coreId: randomUUID(),
    status: "pending",
    reasonCode: null,
    deadlineAt: new Date(createdAt.getTime() + 60_000),
    createdAt,
    updatedAt: createdAt,
    completedAt: null,
    nextCheckAt: new Date(createdAt.getTime() + 2000),
    checkAttempts: 0,
    integrity: null,
    locationCheck: null,
    ...overrides,
  };
}

const fakeRedis = {
  incr: vi.fn().mockResolvedValue(1),
  expire: vi.fn().mockResolvedValue(1),
} as unknown as Redis;

describe("standalone transaction reconciler", () => {
  it.each<[StandaloneService, keyof StandaloneCoreClient]>([
    ["cms", "getCmsPayment"],
    ["insurance", "getLicPayment"],
    ["pg", "getPgPayment"],
    ["upi", "getUpiCollection"],
    ["network", "getNetworkTransfer"],
  ])("polls pending %s row and finalizes + seals idempotency response", async (service, method) => {
    const config = testConfig();
    const keyring = createKeyring(config);
    const row = makeRow({ service });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date("2026-12-10T10:00:05.000Z");
    const resolved = {
      id: row.coreId!,
      status: "success",
      reason: null,
      completedAt: "2026-12-10T10:00:05.000Z",
    };
    const core = {
      [method]: vi.fn().mockResolvedValue(resolved),
    } as unknown as StandaloneCoreClient;
    const scheduleStandaloneCheck = vi.fn().mockResolvedValue(undefined);

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-1" });
    expect(result).toEqual({ changed: true, final: true });
    expect(core[method]).toHaveBeenCalledWith(row.agentId, row.coreId, { requestId: "req-1" });
    const updated = fakeDb.rows.get(row.id)!;
    expect(updated.status).toBe("success");
    expect(updated.nextCheckAt).toBeNull();
    expect(scheduleStandaloneCheck).not.toHaveBeenCalled();

    const sealed = fakeDb.idemResponses.get("latest");
    expect(sealed).toBeDefined();
    expect(JSON.parse(unseal(keyring, sealed!))).toEqual(resolved);
  });

  it("reschedules with TXN_STATUS_DELAYS_MS backoff when still pending or Core errors", async () => {
    const config = testConfig();
    const row = makeRow({ service: "pg", checkAttempts: 0 });
    const fakeDb = makeFakeDb([row]);
    let currentTime = new Date("2026-12-10T10:00:05.000Z");
    const core = {
      getPgPayment: vi
        .fn()
        .mockResolvedValueOnce({
          id: row.coreId!,
          status: "pending",
          reason: null,
          completedAt: null,
        })
        .mockRejectedValueOnce(new Error("timeout")),
    } as unknown as StandaloneCoreClient;
    const scheduleStandaloneCheck = vi.fn().mockResolvedValue(undefined);

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck },
      now: () => currentTime,
    });

    const first = await reconciler.refresh(row.id, { requestId: "req-1" });
    expect(first).toEqual({ changed: false, final: false });
    expect(scheduleStandaloneCheck).toHaveBeenLastCalledWith(row.id, 1);
    expect(fakeDb.rows.get(row.id)!.nextCheckAt!.getTime()).toBe(
      currentTime.getTime() + config.TXN_STATUS_DELAYS_MS[1]!,
    );

    currentTime = new Date(currentTime.getTime() + config.TXN_STATUS_DELAYS_MS[1]!);
    const second = await reconciler.refresh(row.id, { requestId: "req-2" });
    expect(second).toEqual({ changed: false, final: false });
    expect(scheduleStandaloneCheck).toHaveBeenLastCalledWith(row.id, 2);
  });

  it("marks pending row failed DEADLINE_EXCEEDED when Core returns 404 past deadline + 30s", async () => {
    const config = testConfig();
    const row = makeRow({ service: "cms" });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date(row.deadlineAt.getTime() + 31_000);
    const core = {
      getCmsPayment: vi.fn().mockRejectedValue(new CoreProblemError(404, "CMS_PAYMENT_NOT_FOUND")),
    } as unknown as StandaloneCoreClient;

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck: vi.fn() },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-404" });
    expect(result).toEqual({ changed: true, final: true });
    const updated = fakeDb.rows.get(row.id)!;
    expect(updated.status).toBe("failed");
    expect(updated.reasonCode).toBe("DEADLINE_EXCEEDED");
    expect(updated.nextCheckAt).toBeNull();
  });

  it("stops polling without deleting when TXN_STATUS_MAX_AGE_SECONDS is exceeded", async () => {
    const config = testConfig();
    const row = makeRow({ service: "insurance" });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date(
      row.createdAt.getTime() + config.TXN_STATUS_MAX_AGE_SECONDS * 1000 + 1000,
    );
    const warn = vi.fn();

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core: {} as StandaloneCoreClient,
      events: { scheduleStandaloneCheck: vi.fn() },
      logger: { warn },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-age" });
    expect(result).toEqual({ changed: false, final: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(fakeDb.rows.get(row.id)!.nextCheckAt).toBeNull();
    expect(fakeDb.rows.get(row.id)!.status).toBe("pending");
  });

  it("resolves OUTCOME_UNKNOWN for UPI by looking up clientRef via listUpiCollections", async () => {
    const config = testConfig();
    const keyring = createKeyring(config);
    const row = makeRow({ service: "upi", status: "unconfirmed", coreId: null });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date("2026-12-10T10:00:10.000Z");
    const coreId = randomUUID();
    const matched = {
      id: coreId,
      clientRef: row.id,
      status: "late_refunded",
      reason: { code: "LATE_PAYMENT", message: "Late" },
      completedAt: "2026-12-10T10:00:09.000Z",
    };
    const core = {
      listUpiCollections: vi
        .fn()
        .mockResolvedValueOnce({ items: [], nextCursor: "cursor-1" })
        .mockResolvedValueOnce({ items: [matched], nextCursor: null }),
    } as unknown as StandaloneCoreClient;

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck: vi.fn() },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-upi" });
    expect(result).toEqual({ changed: true, final: true });
    expect(core.listUpiCollections).toHaveBeenCalledTimes(2);
    const updated = fakeDb.rows.get(row.id)!;
    expect(updated.coreId).toBe(coreId);
    expect(updated.status).toBe("late_refunded");
    expect(updated.reasonCode).toBe("LATE_PAYMENT");
    expect(updated.nextCheckAt).toBeNull();
    expect(JSON.parse(unseal(keyring, fakeDb.idemResponses.get("latest")!))).toEqual(matched);
  });

  it("marks unconfirmed UPI row failed DEADLINE_EXCEEDED if absent from Core past deadline + 30s", async () => {
    const config = testConfig();
    const row = makeRow({ service: "upi", status: "unconfirmed", coreId: null });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date(row.deadlineAt.getTime() + 31_000);
    const core = {
      listUpiCollections: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    } as unknown as StandaloneCoreClient;

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck: vi.fn() },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-upi-miss" });
    expect(result).toEqual({ changed: true, final: true });
    expect(fakeDb.rows.get(row.id)!.status).toBe("failed");
    expect(fakeDb.rows.get(row.id)!.reasonCode).toBe("DEADLINE_EXCEEDED");
  });

  it.each<[StandaloneService, keyof StandaloneCoreClient]>([
    ["cms", "findCmsPayment"],
    ["insurance", "findLicPayment"],
    ["pg", "findPgPayment"],
    ["network", "findNetworkTransfer"],
  ])("resolves OUTCOME_UNKNOWN for %s via %s", async (service, method) => {
    const config = testConfig();
    const keyring = createKeyring(config);
    const row = makeRow({ service, status: "unconfirmed", coreId: null });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date("2026-12-10T10:00:10.000Z");
    const coreId = randomUUID();
    const resolved = {
      id: coreId,
      status: "success",
      reason: null,
      completedAt: "2026-12-10T10:00:09.000Z",
    };
    const core = {
      [method]: vi.fn().mockResolvedValue(resolved),
    } as unknown as StandaloneCoreClient;

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck: vi.fn() },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-find" });
    expect(result).toEqual({ changed: true, final: true });
    expect(core[method]).toHaveBeenCalledWith(row.agentId, row.id, { requestId: "req-find" });
    expect(fakeDb.rows.get(row.id)!.coreId).toBe(coreId);
    expect(fakeDb.rows.get(row.id)!.status).toBe("success");
    expect(JSON.parse(unseal(keyring, fakeDb.idemResponses.get("latest")!))).toEqual(resolved);
  });

  it("marks unconfirmed non-UPI row failed DEADLINE_EXCEEDED if Core returns null past deadline + 30s", async () => {
    const config = testConfig();
    const row = makeRow({ service: "network", status: "unconfirmed", coreId: null });
    const fakeDb = makeFakeDb([row]);
    const currentTime = new Date(row.deadlineAt.getTime() + 31_000);
    const core = {
      findNetworkTransfer: vi.fn().mockResolvedValue(null),
    } as unknown as StandaloneCoreClient;

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck: vi.fn() },
      now: () => currentTime,
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-net-unconfirmed" });
    expect(result).toEqual({ changed: true, final: true });
    expect(fakeDb.rows.get(row.id)!.status).toBe("failed");
    expect(fakeDb.rows.get(row.id)!.reasonCode).toBe("DEADLINE_EXCEEDED");
    expect(fakeDb.rows.get(row.id)!.nextCheckAt).toBeNull();
  });

  it("is idempotent under concurrent workers when CAS update loses the race", async () => {
    const config = testConfig();
    const row = makeRow({ service: "cms" });
    const fakeDb = makeFakeDb([row]);
    fakeDb.setForceCasMiss(true);
    const core = {
      getCmsPayment: vi.fn().mockResolvedValue({
        id: row.coreId!,
        status: "success",
        reason: null,
        completedAt: "2026-12-10T10:00:05.000Z",
      }),
    } as unknown as StandaloneCoreClient;

    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core,
      events: { scheduleStandaloneCheck: vi.fn() },
      now: () => new Date("2026-12-10T10:00:05.000Z"),
    });

    const result = await reconciler.refresh(row.id, { requestId: "req-race" });
    expect(result).toEqual({ changed: false, final: true });
    expect(fakeDb.idemResponses.size).toBe(0);
  });

  it("lists duePending rows ordered by nextCheckAt", async () => {
    const config = testConfig();
    const r1 = makeRow({
      service: "cms",
      nextCheckAt: new Date("2026-12-10T10:00:10.000Z"),
    });
    const r2 = makeRow({
      service: "upi",
      status: "unconfirmed",
      coreId: null,
      nextCheckAt: new Date("2026-12-10T10:00:05.000Z"),
    });
    const fakeDb = makeFakeDb([r1, r2]);
    const reconciler = createStandaloneReconcileService({
      database: fakeDb.database,
      redis: fakeRedis,
      config,
      core: {} as StandaloneCoreClient,
      events: { scheduleStandaloneCheck: vi.fn() },
    });

    const due = await reconciler.duePending(new Date("2026-12-10T10:00:20.000Z"), 100);
    expect(due).toEqual([r2.id, r1.id]);
  });
});
