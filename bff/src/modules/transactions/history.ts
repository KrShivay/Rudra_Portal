import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { paymentServiceCodeSchema } from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { transactions } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { transactionView } from "./repository.js";
import { transactionViewSchema } from "./types.js";

const dayMs = 86_400_000;
const pageSize = 25;
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

export const transactionHistoryQuery = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  cursor: z.string().max(200).optional(),
  service: paymentServiceCodeSchema.optional(),
});
export const transactionHistoryPage = z.object({
  items: z.array(transactionViewSchema),
  nextCursor: z.string().nullable(),
});

export async function listTransactionHistory(
  database: Database,
  agentId: string,
  query: z.infer<typeof transactionHistoryQuery>,
) {
  const from = new Date(`${query.from}T00:00:00+05:30`);
  const until = new Date(Date.parse(`${query.to}T00:00:00+05:30`) + dayMs);
  if (until <= from || until.getTime() - from.getTime() > 31 * dayMs)
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Select an IST date range of up to 31 days",
      { reason: "TRANSACTIONS_HISTORY_DATE_RANGE_INVALID" },
    );

  let before;
  if (query.cursor !== undefined) {
    try {
      const [at, id] = cursorSchema.parse(
        JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
      );
      before = sql`(${transactions.createdAt}, ${transactions.id}) < (${at}::timestamptz, ${id}::uuid)`;
    } catch {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor", {
        reason: "TRANSACTIONS_HISTORY_CURSOR_INVALID",
      });
    }
  }
  const rows = await database.db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.agentId, agentId),
        gte(transactions.createdAt, from),
        lt(transactions.createdAt, until),
        query.service ? eq(transactions.service, query.service) : undefined,
        eq(transactions.state, "success"),
        before,
      ),
    )
    .orderBy(desc(transactions.createdAt), desc(transactions.id))
    .limit(pageSize + 1);
  const items = rows.slice(0, pageSize).map(transactionView);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > pageSize && last
        ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url")
        : null,
  };
}
