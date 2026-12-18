import type { Redis } from "ioredis";
import { z } from "zod";
import type { SettlementDetails, SettlementQuote } from "../../core/contract/schemas.js";
import { settlementQuoteSchema } from "../../core/contract/schemas.js";
import { ApplicationError } from "../../platform/errors.js";
import type { SettlementLimits } from "../../config.js";

export const settlementQuoteBody = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("verify") }),
  z.strictObject({
    kind: z.literal("payout"),
    accountId: z.uuid(),
    mode: z.enum(["imps", "neft"]),
    amount: z.number().int(),
  }),
]);
type QuoteBody = z.infer<typeof settlementQuoteBody>;
export type PayoutDetails = Extract<SettlementDetails, { kind: "payout" }>;

const snapshotSchema = z.object({ request: settlementQuoteBody, quote: settlementQuoteSchema });
const key = (agentId: string, quoteRef: string) => `settlement:quote:${agentId}:${quoteRef}`;
export const invalidSettlementQuote = (reason: string) =>
  new ApplicationError(422, "QUOTE_INVALID", "Get a new settlement quote before paying", {
    reason,
  });

export function checkSettlementAmount(
  limits: SettlementLimits,
  amount: number,
  mode: PayoutDetails["mode"],
) {
  const max = mode === "imps" ? limits.impsMaxPaise : limits.neftMaxPaise;
  if (amount < limits.minPaise || amount > max)
    throw new ApplicationError(
      422,
      "AMOUNT_OUT_OF_RANGE",
      "Transfer amount is outside the mode limits",
      { reason: "SETTLEMENT_PAYOUT_AMOUNT_OUTSIDE_LIMITS" },
    );
}

export function createSettlementQuotes(redis: Redis, now = Date.now) {
  return {
    async remember(agentId: string, request: QuoteBody, quote: SettlementQuote) {
      const ttl = Date.parse(quote.expiresAt) - now();
      if (ttl > 0)
        await redis.set(
          key(agentId, quote.quoteRef),
          JSON.stringify({ request, quote }),
          "PX",
          ttl,
        );
    },
    async validatePayout(agentId: string, details: PayoutDetails, total: number) {
      const raw = await redis.get(key(agentId, details.quoteRef));
      const result = raw ? snapshotSchema.safeParse(JSON.parse(raw)) : undefined;
      if (!result?.success) throw invalidSettlementQuote("SETTLEMENT_PAYOUT_QUOTE_RECORD_INVALID");
      const { request, quote } = result.data;
      if (
        request.kind !== "payout" ||
        request.accountId !== details.accountId ||
        request.mode !== details.mode ||
        request.amount !== quote.amount ||
        quote.quoteRef !== details.quoteRef ||
        quote.total !== total ||
        Date.parse(quote.expiresAt) <= now()
      )
        throw invalidSettlementQuote("SETTLEMENT_PAYOUT_QUOTE_MISMATCH_OR_EXPIRED");
      return quote;
    },
  };
}
export type SettlementQuotes = ReturnType<typeof createSettlementQuotes>;
