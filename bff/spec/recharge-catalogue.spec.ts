import { describe, expect, it, vi } from "vitest";
import type { Redis } from "ioredis";
import { CoreUnavailableError, type CoreClient } from "../src/core/contract/client.js";
import { createRechargeCatalogue } from "../src/modules/recharge/catalogue.js";

const context = { requestId: "catalogue-check" };
const hour = 3_600_000;
function fixture() {
  let now = 0;
  const cache = new Map<string, string>();
  const redis = {
    get: vi.fn(async (key: string) => cache.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      cache.set(key, value);
    }),
  };
  const core = {
    listRechargeOperators: vi.fn(async () => ({
      items: [{ code: "FICTIONAL", name: "Fictional Mobile", kind: "prepaid" }],
    })),
    listRechargeCircles: vi.fn(async () => ({ items: [{ code: "DL", name: "Delhi" }] })),
    listRechargePlans: vi.fn(async () => ({ version: "a", items: [] })),
    lookupRechargeNumber: vi.fn(async () => ({ operatorCode: "FICTIONAL", circleCode: "DL" })),
  };
  return {
    core,
    redis,
    advance: (ms: number) => {
      now += ms;
    },
    catalogue: createRechargeCatalogue(
      redis as unknown as Redis,
      core as unknown as CoreClient,
      () => now,
    ),
  };
}

describe("recharge catalogue cache", () => {
  it("deduplicates concurrent misses and uses service-specific fresh TTLs", async () => {
    const { catalogue, core, redis, advance } = fixture();
    const operators = () => catalogue.operators({ kind: "prepaid" }, context);
    const plans = () => catalogue.plans({ operatorCode: "FICTIONAL", circleCode: "DL" }, context);
    await Promise.all([operators(), operators(), plans(), catalogue.circles(context)]);
    expect(core.listRechargeOperators).toHaveBeenCalledTimes(1);
    expect(core.listRechargePlans).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledWith(
      "cache:recharge:plans:FICTIONAL:DL",
      expect.any(String),
      "EX",
      7 * 24 * 3600 + 3600,
    );
    advance(hour + 1);
    await Promise.all([operators(), plans(), catalogue.circles(context)]);
    expect(core.listRechargeOperators).toHaveBeenCalledTimes(1);
    expect(core.listRechargeCircles).toHaveBeenCalledTimes(1);
    expect(core.listRechargePlans).toHaveBeenCalledTimes(2);
    advance(24 * hour);
    await Promise.all([operators(), catalogue.circles(context)]);
    expect(core.listRechargeOperators).toHaveBeenCalledTimes(2);
    expect(core.listRechargeCircles).toHaveBeenCalledTimes(2);
  });

  it("serves stale data on refresh failure and keeps lookup uncached", async () => {
    const { catalogue, core, redis, advance } = fixture();
    const failure = new CoreUnavailableError("connect_failed");
    const cached = await catalogue.circles(context);
    advance(24 * hour + 1);
    core.listRechargeCircles.mockRejectedValueOnce(failure);
    expect(await catalogue.circles(context)).toEqual(cached);
    core.listRechargePlans.mockRejectedValueOnce(failure);
    await expect(
      catalogue.plans({ operatorCode: "FICTIONAL", circleCode: "DL" }, context),
    ).rejects.toBe(failure);
    for (let i = 0; i < 2; i++) await catalogue.lookup({ number: "9876543210" }, context);
    expect(core.lookupRechargeNumber).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(redis.get.mock.calls)).not.toContain("9876543210");
  });
});
