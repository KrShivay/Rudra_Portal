import { and, desc, eq, gte, lt, notExists, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { creditAccounts, creditRequests, creditSlips } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { creditCursorSchema, type CreditListQuery, type CreditView } from "./types.js";

const { bankName, accountLast4 } = creditAccounts;
const selection = { row: creditRequests, account: { bankName, accountLast4 } };
type CreditRow = typeof creditRequests.$inferSelect;
type CreditRecord = { row: CreditRow; account: CreditView["account"] };
export type CreditDb = Database["db"];
export type CreditTx = Parameters<Parameters<CreditDb["transaction"]>[0]>[0];

export function creditView({ row, account }: CreditRecord): CreditView {
  return {
    id: row.id,
    account,
    mode: row.mode,
    amount: row.amount,
    utrLast4: row.utr?.slice(-4) ?? null,
    depositDate: row.depositDate,
    branch: row.branch,
    remarks: row.remarks,
    hasSlip: row.slipId !== null,
    state: row.state,
    reason: row.reasonCode
      ? { code: row.reasonCode as NonNullable<CreditView["reason"]>["code"] }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}

export async function getCredit(db: CreditDb | CreditTx, agentId: string, id: string) {
  const [record] = await db
    .select(selection)
    .from(creditRequests)
    .innerJoin(creditAccounts, eq(creditRequests.accountId, creditAccounts.id))
    .where(and(eq(creditRequests.id, id), eq(creditRequests.agentId, agentId)));
  if (!record)
    throw new ApplicationError(404, "CREDIT_REQUEST_NOT_FOUND", "Credit request not found");
  return creditView(record);
}

export const dayMs = 86_400_000;

export async function listCredits(db: CreditDb, agentId: string, query: CreditListQuery) {
  const from = new Date(`${query.from}T00:00:00+05:30`);
  const to = new Date(Date.parse(`${query.to}T00:00:00+05:30`) + dayMs);
  if (to <= from || to.getTime() - from.getTime() > 31 * dayMs)
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Select an IST date range of up to 31 days",
    );

  let before;
  if (query.cursor !== undefined) {
    try {
      const [at, id] = creditCursorSchema.parse(
        JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
      );
      before = sql`(${creditRequests.createdAt}, ${creditRequests.id}) < (${at}::timestamptz, ${id}::uuid)`;
    } catch {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor");
    }
  }
  const rows = await db
    .select(selection)
    .from(creditRequests)
    .innerJoin(creditAccounts, eq(creditRequests.accountId, creditAccounts.id))
    .where(
      and(
        eq(creditRequests.agentId, agentId),
        gte(creditRequests.createdAt, from),
        lt(creditRequests.createdAt, to),
        query.state ? eq(creditRequests.state, query.state) : undefined,
        before,
      ),
    )
    .orderBy(desc(creditRequests.createdAt), desc(creditRequests.id))
    .limit(26);
  const items = rows.slice(0, 25).map(creditView);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > 25 && last
        ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url")
        : null,
  };
}

export const slipUnattached = (db: CreditDb | CreditTx) =>
  notExists(
    db
      .select({ id: creditRequests.id })
      .from(creditRequests)
      .where(eq(creditRequests.slipId, creditSlips.id)),
  );
