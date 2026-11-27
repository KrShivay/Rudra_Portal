import { describe, expect, it } from "vitest";
import { createBreaker } from "../src/core/resilience/breaker.js";
import { createBulkhead } from "../src/core/resilience/bulkhead.js";

describe("Core resilience", () => {
  it("limits each bulkhead independently and releases idempotently", () => {
    const bulkhead = createBulkhead(1);
    const release = bulkhead.acquire("wallet");
    expect(() => bulkhead.acquire("wallet")).toThrow("bulkhead_full");
    const other = bulkhead.acquire("transactions");
    release();
    release();
    bulkhead.acquire("wallet")();
    other();
  });
  it("opens on rolling failures, admits one trial, reopens and closes", () => {
    let now = 0;
    const changes: boolean[] = [];
    const breaker = createBreaker({
      volume: 2,
      errorPercent: 50,
      resetMs: 1000,
      now: () => now,
      onChange: (_key, open) => changes.push(open),
    });
    breaker.acquire("wallet")(false);
    breaker.acquire("wallet")(true);
    expect(() => breaker.acquire("wallet")).toThrow("circuit_open");
    now = 1000;
    const trial = breaker.acquire("wallet");
    expect(() => breaker.acquire("wallet")).toThrow("circuit_open");
    trial(true);
    now = 2000;
    breaker.acquire("wallet")(null);
    breaker.acquire("wallet")(false);
    expect(changes).toEqual([true, false]);
    breaker.acquire("wallet")(false);
  });
  it("does not let in-flight outcomes undo an opened circuit", () => {
    const breaker = createBreaker({ volume: 1, errorPercent: 100, resetMs: 10 });
    const late = breaker.acquire("wallet");
    breaker.acquire("wallet")(true);
    late(false);
    expect(() => breaker.acquire("wallet")).toThrow("circuit_open");
  });
});
