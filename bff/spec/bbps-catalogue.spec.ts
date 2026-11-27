import type { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { allowedBbpsAmount } from "../src/core/contract/bbps.js";
import type { CoreClient } from "../src/core/contract/client.js";
import type { BbpsBiller, BbpsFetch } from "../src/core/contract/schemas.js";
import { createBbpsCatalogue } from "../src/modules/bbps/catalogue.js";

const context = { requestId: "bbps-catalogue-spec" };
const start = Date.parse("2026-11-19T12:00:00Z");
const bill = {
  fetchRef: "example-ref",
  amount: 48_600,
  expiresAt: new Date(start + 1234).toISOString(),
} satisfies BbpsFetch;
const biller = {
  id: "cedar-power",
  name: "Cedar Power",
  category: "electricity",
  params: [{ name: "account", label: "Account", regex: "[0-9]{8}", required: true, maxLength: 8 }],
  fetchRequired: true,
  amountRule: "exact",
} satisfies BbpsBiller;
const input = { billerId: biller.id, params: { account: "12345678" } };

describe("BBPS bill quotes", () => {
  it("checks biller, account, agent, expiry and exact amount", async () => {
    let now = start;
    const store = new Map<string, string>();
    const redis = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    };
    const core = {
      listBbpsBillers: vi.fn(async () => ({ items: [biller], nextCursor: null })),
      fetchBbpsBill: vi.fn(async () => bill),
    };
    const catalogue = createBbpsCatalogue(
      redis as unknown as Redis,
      core as unknown as CoreClient,
      () => now,
    );
    await expect(catalogue.fetchBill("agent-one", input, context)).resolves.toEqual(bill);
    expect(redis.set).toHaveBeenCalledWith(
      "bbps:fetch:agent-one:example-ref",
      expect.any(String),
      "PX",
      1234,
    );
    expect(store.get("bbps:fetch:agent-one:example-ref")).not.toContain(input.params.account);
    const details = { ...input, fetchRef: bill.fetchRef };
    await expect(
      catalogue.validatePayment("agent-one", details, bill.amount, context),
    ).resolves.toEqual({ biller, bill });
    await expect(
      catalogue.validatePayment("agent-one", details, 100, context),
    ).rejects.toMatchObject({ code: "AMOUNT_NOT_ALLOWED" });
    await expect(
      catalogue.validatePayment("agent-two", details, bill.amount, context),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      catalogue.validatePayment(
        "agent-one",
        {
          ...details,
          params: { account: "87654321" },
        },
        bill.amount,
        context,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    now += 1234;
    await expect(
      catalogue.validatePayment("agent-one", details, bill.amount, context),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("honors partial and any bounds and supports quick pay without a quote", () => {
    const bounded = { ...bill, minAmount: 1000, maxAmount: 70_000 };
    const partial: BbpsBiller = { ...biller, amountRule: "partial" };
    const any: BbpsBiller = { ...biller, amountRule: "any" };
    expect(allowedBbpsAmount(partial, 1000, bounded)).toBe(true);
    expect(allowedBbpsAmount(partial, 999, bounded)).toBe(false);
    expect(allowedBbpsAmount(partial, 48_601, bounded)).toBe(false);
    expect(allowedBbpsAmount(any, 70_000, bounded)).toBe(true);
    expect(allowedBbpsAmount(any, 70_001, bounded)).toBe(false);
    expect(allowedBbpsAmount(any, 1000)).toBe(false);
    expect(allowedBbpsAmount({ ...any, fetchRequired: false }, 1000)).toBe(true);
  });
});
