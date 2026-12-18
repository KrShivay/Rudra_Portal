import { z } from "zod";
import type { StatementEntry, StatementPage, StatementQuery } from "../../core/contract/schemas.js";
import { ApplicationError } from "../../platform/errors.js";
import { sortDirectionSchema } from "../reports/types.js";

const sortSchema = z.enum(["date", "amount"]);
const cursorSchema = z.tuple([
  sortSchema,
  sortDirectionSchema,
  z.string().max(64),
  z.union([z.iso.datetime(), z.number().int().positive()]),
]);
type Sort = z.infer<typeof sortSchema>;
type Direction = z.infer<typeof sortDirectionSchema>;

export const walletStatementSort = {
  sort: sortSchema.optional(),
  direction: sortDirectionSchema.optional(),
};

function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareIds(a: string, b: string) {
  const numericA = /^\d+$/.test(a);
  const numericB = /^\d+$/.test(b);
  if (numericA !== numericB) return numericA ? -1 : 1;
  if (numericA) {
    const left = BigInt(a);
    const right = BigInt(b);
    if (left !== right) return left < right ? -1 : 1;
  }
  return compareText(a, b);
}

// Core v1 only supplies newest-first pages. Keep the best limit + 1 candidates
// while reading the authorized range, then issue a BFF cursor for that order.
export async function sortStatement(
  read: (query: StatementQuery) => Promise<StatementPage>,
  { from, to, limit, cursor }: StatementQuery,
  sort: Sort,
  direction: Direction,
): Promise<StatementPage> {
  const dateKey = (at: string) =>
    at.replace(
      /(?:\.(\d+))?Z$/,
      (_, fraction: string | undefined) => "." + (fraction ?? "").padEnd(9, "0") + "Z",
    );
  const value = (entry: StatementEntry) => (sort === "amount" ? entry.amount : dateKey(entry.at));
  const sign = direction === "asc" ? 1 : -1;
  const compare = (left: string | number, right: string | number, a: string, b: string) =>
    sign *
    ((typeof left === "number" && typeof right === "number"
      ? left - right
      : compareText(String(left), String(right))) || compareIds(a, b));
  let after: z.infer<typeof cursorSchema> | undefined;
  if (cursor !== undefined) {
    try {
      after = cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
      if (
        after[0] !== sort ||
        after[1] !== direction ||
        (sort === "amount" ? typeof after[3] !== "number" : typeof after[3] !== "string")
      )
        throw new Error("Cursor order mismatch");
    } catch {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid statement cursor", {
        reason: "WALLET_STATEMENT_CURSOR_INVALID",
      });
    }
  }

  let items: StatementEntry[] = [];
  let next: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await read({ from, to, limit: 100, cursor: next });
    for (const entry of page.items) {
      if (!after || compare(value(entry), after[3], entry.id, after[2]) > 0) items.push(entry);
    }
    items.sort((a, b) => compare(value(a), value(b), a.id, b.id));
    items = items.slice(0, limit + 1);
    next = page.nextCursor ?? undefined;
    if (next !== undefined) {
      if (seen.has(next))
        throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Statement pagination stalled", {
          reason: "WALLET_STATEMENT_CURSOR_REPEATED",
        });
      seen.add(next);
    }
  } while (next !== undefined);

  const hasNext = items.length > limit;
  items = items.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      hasNext && last
        ? Buffer.from(JSON.stringify([sort, direction, last.id, value(last)])).toString("base64url")
        : null,
  };
}
