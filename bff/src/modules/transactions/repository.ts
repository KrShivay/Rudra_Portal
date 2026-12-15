import { and, asc, eq, lte } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { coreFeedCursors, transactions } from "../../platform/db-schema.js";
import { moneyParitySchema, type TransactionView } from "./types.js";

export type TransactionRow = typeof transactions.$inferSelect;
export function transactionView(row: TransactionRow): TransactionView {
  return {
    ...(moneyParitySchema.safeParse(row.moneyParity).data ?? {}),
    id: row.id,
    service: row.service as TransactionView["service"],
    amount: row.amount,
    state: row.state as TransactionView["state"],
    reason: row.reasonCode
      ? { code: row.reasonCode as NonNullable<TransactionView["reason"]>["code"] }
      : null,
    partnerRef: row.partnerRef,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    reversedAt: row.reversedAt?.toISOString() ?? null,
  };
}

export function createTransactionRepository(database: Database) {
  return {
    async find(id: string) {
      return (
        (
          await database.db.select().from(transactions).where(eq(transactions.id, id)).limit(1)
        )[0] ?? null
      );
    },
    async update(row: TransactionRow, changes: Partial<typeof transactions.$inferInsert>) {
      return (
        (
          await database.db
            .update(transactions)
            .set(changes)
            .where(
              and(
                eq(transactions.id, row.id),
                eq(transactions.state, row.state),
                changes.moneyParity ? eq(transactions.updatedAt, row.updatedAt) : undefined,
              ),
            )
            .returning()
        )[0] ?? null
      );
    },
    async due(now: Date, limit: number) {
      return (
        await database.db
          .select({ id: transactions.id })
          .from(transactions)
          .where(and(eq(transactions.state, "pending"), lte(transactions.nextCheckAt, now)))
          .orderBy(asc(transactions.nextCheckAt))
          .limit(limit)
      ).map((row) => row.id);
    },
    async readCursor() {
      return (
        (
          await database.db.select().from(coreFeedCursors).where(eq(coreFeedCursors.name, "core"))
        )[0]?.cursor ?? null
      );
    },
    async writeCursor(cursor: string, now: Date) {
      await database.db
        .insert(coreFeedCursors)
        .values({ name: "core", cursor, updatedAt: now })
        .onConflictDoUpdate({ target: coreFeedCursors.name, set: { cursor, updatedAt: now } });
    },
  };
}
