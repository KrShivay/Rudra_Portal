import type { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { loadSettlementLimits } from "../src/config.js";
import { checkSettlementAmount, createSettlementQuotes } from "../src/modules/settlement/quotes.js";

const agentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const accountId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const now = Date.parse("2026-11-19T03:00:00Z");
const request = { kind: "payout", accountId, mode: "imps", amount: 10_000 } as const;
const quote = {
  quoteRef: "quote-ref",
  amount: 10_000,
  fee: 600,
  gst: 108,
  total: 10_708,
  expiresAt: new Date(now + 300_000).toISOString(),
};
const details = {
  kind: request.kind,
  accountId,
  mode: request.mode,
  quoteRef: quote.quoteRef,
} as const;

describe("settlement quotes", () => {
  it("binds the quote to its agent, account, mode and total until expiry", async () => {
    const values = new Map<string, string>();
    const set = vi.fn((key: string, value: string) => values.set(key, value));
    const redis = { set, get: (key: string) => values.get(key) } as unknown as Redis;
    let clock = now;
    const quotes = createSettlementQuotes(redis, () => clock);
    await quotes.remember(agentId, request, quote);
    expect(set).toHaveBeenCalledWith(
      `settlement:quote:${agentId}:${quote.quoteRef}`,
      JSON.stringify({ request, quote }),
      "PX",
      300_000,
    );
    await expect(quotes.validatePayout(agentId, details, quote.total)).resolves.toEqual(quote);
    await expect(quotes.validatePayout(accountId, details, quote.total)).rejects.toMatchObject({
      code: "QUOTE_INVALID",
    });
    await expect(
      quotes.validatePayout(agentId, { ...details, accountId: agentId }, quote.total),
    ).rejects.toMatchObject({ code: "QUOTE_INVALID" });
    await expect(
      quotes.validatePayout(agentId, { ...details, mode: "neft" }, quote.total),
    ).rejects.toMatchObject({ code: "QUOTE_INVALID" });
    await expect(quotes.validatePayout(agentId, details, quote.total + 1)).rejects.toMatchObject({
      code: "QUOTE_INVALID",
    });
    clock += 300_000;
    await expect(quotes.validatePayout(agentId, details, quote.total)).rejects.toMatchObject({
      code: "QUOTE_INVALID",
    });
  });

  it("accepts inclusive limits based on transfer amount and mode", () => {
    const limits = loadSettlementLimits({});
    checkSettlementAmount(limits, 10_000, "imps");
    checkSettlementAmount(limits, 50_000_000, "imps");
    checkSettlementAmount(limits, 100_000_000, "neft");
    expect(() => checkSettlementAmount(limits, 50_000_001, "imps")).toThrow(/mode limits/);
    expect(() => checkSettlementAmount(limits, 9_999, "neft")).toThrow(/mode limits/);
  });
});
