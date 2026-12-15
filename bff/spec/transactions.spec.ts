import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../src/core/contract/client.js";
import type { Transaction } from "../src/core/contract/schemas.js";
import type { Database } from "../src/platform/db.js";
import type { Redis } from "ioredis";
import { testConfig } from "./helpers.js";

const mocks = vi.hoisted(() => ({
  repo: { find: vi.fn(), update: vi.fn(), due: vi.fn(), readCursor: vi.fn(), writeCursor: vi.fn() },
  idem: {
    acquire: vi.fn(),
    release: vi.fn(),
    find: vi.fn(),
    insert: vi.fn(),
    delete: vi.fn(),
    purgeExpired: vi.fn(),
  },
}));
vi.mock("../src/modules/transactions/repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/modules/transactions/repository.js")>()),
  createTransactionRepository: () => mocks.repo,
}));
vi.mock("../src/platform/idempotency.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/platform/idempotency.js")>()),
  createIdempotencyStore: () => mocks.idem,
}));
import { createTransactionService } from "../src/modules/transactions/service.js";

const at = new Date("2026-11-17T00:00:00.000Z");
const agentId = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const body = {
  agentId,
  idempotencyKey: id,
  requestId: "req",
  ip: "127.0.0.1",
  service: "recharge" as const,
  amount: 100,
  details: {},
};
function fixture() {
  let row = {
    id,
    agentId,
    service: "recharge",
    amount: 100,
    state: "pending",
    reasonCode: null as string | null,
    coreId: null as string | null,
    partnerRef: null as string | null,
    deadlineAt: new Date(at.getTime() + 60_000),
    createdAt: at,
    updatedAt: at,
    completedAt: null as Date | null,
    reversedAt: null as Date | null,
    nextCheckAt: null as Date | null,
    checkAttempts: 0,
  };
  mocks.repo.find.mockImplementation(async () => row);
  mocks.repo.update.mockImplementation(async (_previous, changes) => {
    row = { ...row, ...changes };
    return row;
  });
  const tx = { insert: vi.fn(() => ({ values: vi.fn(() => ({ returning: async () => [row] })) })) };
  const database = {
    db: { transaction: async (fn: (tx: unknown) => unknown) => fn(tx) },
  } as unknown as Database;
  const core = { createTransaction: vi.fn(), findTransaction: vi.fn() };
  const events = { changed: vi.fn(), scheduleCheck: vi.fn() };
  const service = createTransactionService({
    database,
    redis: {} as Redis,
    config: testConfig(),
    core: core as unknown as CoreClient,
    events,
    audit: vi.fn(),
    now: () => at,
  });
  const transaction = (state: Transaction["state"]): Transaction => ({
    id: "core",
    clientRef: id,
    agentId,
    service: "recharge",
    amount: 100,
    state,
    reason: null,
    partnerRef: null,
    result: null,
    createdAt: at.toISOString(),
    updatedAt: at.toISOString(),
    completedAt: null,
    reversedAt: null,
  });
  return { service, core, events, transaction, getRow: () => row };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.idem.acquire.mockResolvedValue("token");
  mocks.idem.find.mockResolvedValue(null);
});
describe("transaction service", () => {
  it("returns an in-progress error if the lock is held before reservation", async () => {
    mocks.idem.acquire.mockResolvedValue(null);
    await expect(fixture().service.create(body)).rejects.toMatchObject({
      code: "REQUEST_IN_PROGRESS",
    });
  });
  it("schedules unknown outcomes and preserves pending", async () => {
    const f = fixture();
    f.core.createTransaction.mockRejectedValue(new CoreOutcomeUnknownError("timeout"));
    expect((await f.service.create(body)).transaction.state).toBe("pending");
    expect(f.events.scheduleCheck).toHaveBeenCalledWith(id, 0);
    expect(mocks.idem.release).toHaveBeenCalled();
  });
  it("keeps the pending reservation when Redis fails during receipt preparation", async () => {
    const f = fixture();
    f.core.createTransaction.mockRejectedValueOnce(new Error("Command timed out"));
    const created = await f.service.create(body);
    expect(created.transaction).toMatchObject({ id, state: "pending" });
    expect(mocks.idem.delete).not.toHaveBeenCalled();
    mocks.idem.find.mockResolvedValue(mocks.idem.insert.mock.calls[0]![1]);
    expect(await f.service.create(body)).toEqual({
      transaction: created.transaction,
      replayed: true,
    });
    expect(f.core.createTransaction).toHaveBeenCalledTimes(1);
  });
  it.each(["success", "pending"] as const)(
    "returns and replays %s when Redis publishing and scheduling fail",
    async (state) => {
      const f = fixture();
      f.core.createTransaction.mockResolvedValue({ transaction: f.transaction(state) });
      f.events.changed.mockRejectedValue(new Error("Command timed out"));
      f.events.scheduleCheck.mockRejectedValue(new Error("Connection is closed."));

      const created = await f.service.create(body);
      expect(created.transaction).toMatchObject({ id, state });
      if (state === "pending") expect(f.getRow().nextCheckAt).toBeInstanceOf(Date);

      mocks.idem.find.mockResolvedValue(mocks.idem.insert.mock.calls[0]![1]);
      mocks.idem.acquire.mockRejectedValueOnce(new Error("Command timed out"));
      expect(await f.service.create(body)).toEqual({
        transaction: created.transaction,
        replayed: true,
      });
      expect(f.core.createTransaction).toHaveBeenCalledTimes(1);
    },
  );
  it("marks rejected requests failed and releases unavailable keys", async () => {
    const f = fixture();
    f.core.createTransaction.mockRejectedValueOnce(new CoreProblemError(422, "VALIDATION_ERROR"));
    expect((await f.service.create(body)).transaction.reason?.code).toBe("CORE_REJECTED");
    const g = fixture();
    g.core.createTransaction.mockRejectedValueOnce(new CoreUnavailableError("connect_failed", 4));
    await expect(g.service.create(body)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      retryAfterSeconds: 4,
    });
    expect(mocks.idem.delete).toHaveBeenCalledWith(agentId, id);
  });
  it("applies valid transitions, rejects mismatched agents and stale transitions", async () => {
    const f = fixture();
    expect((await f.service.applyCoreTransaction(f.transaction("success")))?.changed).toBe(true);
    expect((await f.service.applyCoreTransaction(f.transaction("pending")))?.view.state).toBe(
      "success",
    );
    expect(
      await f.service.applyCoreTransaction({ ...f.transaction("reversed"), agentId: id }),
    ).toBeNull();
  });
  it("reschedules errors and fails after the deadline grace period", async () => {
    const f = fixture();
    f.core.findTransaction.mockRejectedValueOnce(new Error("unavailable"));
    expect((await f.service.refresh(id, { requestId: "req" }))?.final).toBe(false);
    expect(f.events.scheduleCheck).toHaveBeenCalledWith(id, 1);
    f.getRow().deadlineAt = new Date(at.getTime() - 31_000);
    f.core.findTransaction.mockResolvedValueOnce(null);
    expect((await f.service.refresh(id, { requestId: "req" }))?.view.reason?.code).toBe(
      "DEADLINE_EXCEEDED",
    );
  });
  it("stops scheduling transactions exceeding maximum age", async () => {
    const f = fixture();
    f.getRow().createdAt = new Date(at.getTime() - 90_000_000);
    expect((await f.service.refresh(id, { requestId: "req" }))?.final).toBe(true);
    expect(f.core.findTransaction).not.toHaveBeenCalled();
  });

  it("keeps a 5xx outcome pending and resolves a later lookup", async () => {
    const f = fixture();
    f.core.createTransaction.mockRejectedValueOnce(new CoreProblemError(500, "INTERNAL_ERROR"));
    expect((await f.service.create(body)).transaction.state).toBe("pending");
    f.core.findTransaction.mockResolvedValueOnce(f.transaction("success"));
    expect(await f.service.refresh(id, { requestId: "req" })).toMatchObject({
      changed: true,
      final: true,
      view: { state: "success" },
    });
  });

  it("does not overwrite a concurrent success when an update loses its state condition", async () => {
    const f = fixture();
    mocks.repo.update.mockImplementationOnce(async () => {
      f.getRow().state = "success";
      return null;
    });
    const result = await f.service.applyCoreTransaction(f.transaction("pending"));
    expect(result).toMatchObject({ changed: false, view: { state: "success" } });
  });

  it("handles missing records and does not refresh completed transactions", async () => {
    const f = fixture();
    mocks.repo.find.mockResolvedValueOnce(null);
    expect(await f.service.refresh(id, { requestId: "req" })).toBeNull();
    f.getRow().state = "success";
    expect(await f.service.refresh(id, { requestId: "req" })).toMatchObject({
      final: true,
      changed: false,
    });
    expect(f.core.findTransaction).not.toHaveBeenCalled();
  });
});
