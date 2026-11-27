import { describe, expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import type { Database } from "../src/platform/db.js";
import { createIdempotencyStore, requestHash } from "../src/platform/idempotency.js";

describe("idempotency", () => {
  it("hashes canonical JSON recursively and preserves array order", () => {
    expect(requestHash({ b: [{ z: 1, a: 2 }], a: null })).toBe(
      requestHash({ a: null, b: [{ a: 2, z: 1 }] }),
    );
    expect(requestHash([1, 2])).not.toBe(requestHash([2, 1]));
  });
  it("fingerprints the AePS payment intent without Aadhaar or biometric capture data", () => {
    const payment = {
      service: "aeps",
      amount: 100,
      details: { kind: "withdrawal", iin: "900001", customerMobile: "9876543210" },
    };
    expect(
      requestHash({
        ...payment,
        details: { ...payment.details, aadhaar: "234567890124", pidData: "capture" },
      }),
    ).toBe(requestHash(payment));
    expect(requestHash({ ...payment, details: { ...payment.details, iin: "900002" } })).not.toBe(
      requestHash(payment),
    );
  });
  it("uses a token with NX/PX and compare-and-delete release", async () => {
    const redis = { set: vi.fn().mockResolvedValue("OK"), eval: vi.fn().mockResolvedValue(1) };
    const store = createIdempotencyStore({} as Database, redis as unknown as Redis, 1000);
    const token = await store.acquire("agent", "key");
    expect(redis.set).toHaveBeenCalledWith("idem:agent:key", token, "PX", 1000, "NX");
    await store.release("agent", "key", token!);
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('get', KEYS[1]) == ARGV[1]"),
      1,
      "idem:agent:key",
      token,
    );
  });
});
