import { describe, expect, it, vi } from "vitest";
import type { CoreClient } from "../src/core/contract/client.js";
import type { TransactionService } from "../src/modules/transactions/types.js";
import { readTransactionFeed } from "../src/modules/transactions/worker.js";

describe("transaction change feed", () => {
  it("applies full pages and persists each cursor after applying", async () => {
    const order: string[] = [];
    const service = {
      readFeedCursor: vi.fn(async () => "start"),
      applyCoreTransaction: vi.fn(async () => {
        order.push("apply");
        return null;
      }),
      writeFeedCursor: vi.fn(async (cursor: string) => {
        order.push(cursor);
      }),
    } as unknown as TransactionService;
    const core = {
      listTransactionChanges: vi
        .fn()
        .mockResolvedValueOnce({
          items: Array.from({ length: 100 }, () => ({})),
          nextCursor: "page1",
        })
        .mockResolvedValueOnce({ items: [{}], nextCursor: "page2" }),
    } as unknown as CoreClient;
    await readTransactionFeed(service, core, "request", vi.fn());
    expect(core.listTransactionChanges).toHaveBeenNthCalledWith(
      2,
      { after: "page1", limit: 100 },
      { requestId: "request" },
    );
    expect(order).toHaveLength(103);
    expect(order[100]).toBe("page1");
    expect(order[102]).toBe("page2");
  });
  it("dispatches credit and debit items in order before advancing the shared cursor", async () => {
    const credit = { service: "credit", id: "credit" };
    const debit = { service: "recharge", id: "debit" };
    const applyCoreTransaction = vi.fn();
    const applyCredit = vi.fn(async () => {
      expect(applyCoreTransaction).toHaveBeenCalledWith(debit);
    });
    const writeFeedCursor = vi.fn(async () => {
      expect(applyCredit).toHaveBeenCalledWith(credit);
    });
    const service = {
      readFeedCursor: vi.fn(async () => null),
      applyCoreTransaction,
      writeFeedCursor,
    } as unknown as TransactionService;
    const core = {
      listTransactionChanges: vi
        .fn()
        .mockResolvedValue({ items: [debit, credit], nextCursor: "next" }),
    } as unknown as CoreClient;
    await readTransactionFeed(service, core, "request", applyCredit);
    expect(applyCoreTransaction.mock.calls).toEqual([[debit]]);
    expect(applyCredit.mock.calls).toEqual([[credit]]);
    expect(writeFeedCursor.mock.calls).toEqual([["next"]]);
  });

  it("does not advance a failed page and warns without logging the error", async () => {
    const service = {
      readFeedCursor: vi.fn(async () => null),
      applyCoreTransaction: vi.fn().mockRejectedValue(new Error("sensitive")),
      writeFeedCursor: vi.fn(),
    } as unknown as TransactionService;
    const core = {
      listTransactionChanges: vi.fn().mockResolvedValue({ items: [{}], nextCursor: "next" }),
    } as unknown as CoreClient;
    const warn = vi.fn();
    await readTransactionFeed(service, core, "request", vi.fn(), warn);
    expect(warn).toHaveBeenCalledWith();
    expect(service.writeFeedCursor).not.toHaveBeenCalled();
  });
  it("bounds work to ten full pages", async () => {
    const service = {
      readFeedCursor: vi.fn(async () => null),
      applyCoreTransaction: vi.fn(),
      writeFeedCursor: vi.fn(),
    } as unknown as TransactionService;
    const core = {
      listTransactionChanges: vi
        .fn()
        .mockResolvedValue({ items: Array.from({ length: 100 }, () => ({})), nextCursor: "next" }),
    } as unknown as CoreClient;
    await readTransactionFeed(service, core, "request", vi.fn());
    expect(core.listTransactionChanges).toHaveBeenCalledTimes(10);
  });
});
