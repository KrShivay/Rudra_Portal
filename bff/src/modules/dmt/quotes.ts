import type { Redis } from "ioredis";
import { z } from "zod";
import {
  dmtQuoteSchema,
  type BcDetails,
  type DmtQuote,
  type dmtQuoteRequestSchema,
} from "../../core/contract/schemas.js";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";

// A short-lived copy of each quote the agent received, so a transfer can be checked and its
// receipt fee recorded before Core is called. The sender mobile is kept only as a hash.
const snapshotSchema = z.object({
  quote: dmtQuoteSchema,
  kind: z.enum(["verify", "transfer"]),
  mode: z.enum(["imps", "neft"]).optional(),
  senderHash: z.string(),
});
type Snapshot = z.infer<typeof snapshotSchema>;

const key = (agentId: string, quoteRef: string) => `dmt:quote:${agentId}:${quoteRef}`;
const invalid = () =>
  new ApplicationError(422, "QUOTE_INVALID", "Get a new quote before paying", {
    reason: "DMT_QUOTE_UNUSABLE",
    fieldErrors: { "details.quoteRef": "FIELD_NEW_QUOTE" },
  });

export function createDmtQuotes(redis: Redis, now = Date.now) {
  async function find(agentId: string, quoteRef: string) {
    const raw = await redis.get(key(agentId, quoteRef));
    const parsed = raw ? snapshotSchema.safeParse(JSON.parse(raw)) : undefined;
    return parsed?.success ? parsed.data : undefined;
  }
  return {
    find,
    async remember(
      agentId: string,
      request: z.infer<typeof dmtQuoteRequestSchema>,
      quote: DmtQuote,
    ) {
      const snapshot: Snapshot = {
        quote,
        kind: request.kind,
        ...(request.kind === "transfer" && { mode: request.mode }),
        senderHash: requestHash(request.senderMobile),
      };
      // Keep it an hour past expiry so an in-flight create can still read the fee.
      const ttl = Math.max(Date.parse(quote.expiresAt) - now(), 0) + 3_600_000;
      await redis.set(key(agentId, quote.quoteRef), JSON.stringify(snapshot), "PX", ttl);
    },
    // Rejects an unknown, expired, foreign or mismatched transfer quote before Core is called.
    async validateTransfer(
      agentId: string,
      details: Extract<BcDetails, { kind: "transfer" }>,
      amount: number,
    ) {
      const snapshot = await find(agentId, details.quoteRef);
      if (
        !snapshot ||
        snapshot.kind !== "transfer" ||
        Date.parse(snapshot.quote.expiresAt) <= now() ||
        snapshot.mode !== details.mode ||
        snapshot.senderHash !== requestHash(details.senderMobile) ||
        snapshot.quote.total !== amount
      )
        throw invalid();
    },
  };
}
export type DmtQuotes = ReturnType<typeof createDmtQuotes>;
