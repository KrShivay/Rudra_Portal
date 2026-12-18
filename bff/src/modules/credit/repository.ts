import {
  and,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import {
  creditAccounts,
  creditEdits,
  creditRequests,
  creditSlips,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { creditCursorSchema, type CreditListQuery, type CreditView } from "./types.js";

const { bankName, accountLast4 } = creditAccounts;
const selection = { row: creditRequests, account: { bankName, accountLast4 } };
type CreditRow = typeof creditRequests.$inferSelect;
type CreditRecord = { row: CreditRow; account: CreditView["account"] };
export type CreditDb = Database["db"];
export type CreditTx = Parameters<Parameters<CreditDb["transaction"]>[0]>[0];

function creditView({ row, account }: CreditRecord): CreditView {
  return {
    id: row.id,
    account,
    mode: row.mode,
    amount: row.amount,
    utr: row.utr,
    utrLast4: row.utr?.slice(-4) ?? null,
    depositDate: row.depositDate,
    branch: row.branch,
    branchName: row.branch,
    branchCode: row.branchCode,
    remarks: row.remarks,
    slipId: row.slipId,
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

export async function getCredit(
  db: CreditDb | CreditTx,
  agentId: string,
  id: string,
  wallet?: "main" | "pg",
) {
  const [record] = await db
    .select(selection)
    .from(creditRequests)
    .innerJoin(creditAccounts, eq(creditRequests.accountId, creditAccounts.id))
    .where(
      and(
        eq(creditRequests.id, id),
        eq(creditRequests.agentId, agentId),
        wallet ? eq(creditRequests.wallet, wallet) : undefined,
      ),
    );
  if (!record)
    throw new ApplicationError(404, "CREDIT_REQUEST_NOT_FOUND", "Credit request not found", {
      reason: "CREDIT_DETAIL_REQUEST_MISSING",
    });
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
      { reason: "CREDIT_LIST_DATE_RANGE_INVALID" },
    );

  let before;
  if (query.cursor !== undefined) {
    try {
      const [at, id] = creditCursorSchema.parse(
        JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
      );
      before = sql`(${creditRequests.createdAt}, ${creditRequests.id}) < (${at}::timestamptz, ${id}::uuid)`;
    } catch {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor", {
        reason: "CREDIT_LIST_CURSOR_INVALID",
      });
    }
  }
  const rows = await db
    .select(selection)
    .from(creditRequests)
    .innerJoin(creditAccounts, eq(creditRequests.accountId, creditAccounts.id))
    .where(
      and(
        eq(creditRequests.agentId, agentId),
        eq(creditRequests.wallet, "main"),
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

export const slipUnattached = (db: CreditDb | CreditTx, currentRequestId?: string) =>
  and(
    notExists(
      db
        .select({ id: creditRequests.id })
        .from(creditRequests)
        .where(eq(creditRequests.slipId, creditSlips.id)),
    ),
    notExists(
      db
        .select({ id: creditEdits.id })
        .from(creditEdits)
        .where(
          and(
            or(
              eq(creditEdits.slipId, creditSlips.id),
              eq(creditEdits.previousSlipId, creditSlips.id),
            ),
            currentRequestId ? ne(creditEdits.requestId, currentRequestId) : undefined,
          ),
        ),
    ),
  );

export const invalidSlip = (reason: string) =>
  new ApplicationError(422, "INVALID_SLIP", "Slip cannot be attached", {
    reason,
    fieldErrors: { slipId: "FIELD_SLIP_REQUIRED" },
  });

export async function ensureCreditSlip(
  tx: CreditTx,
  agentId: string,
  id: string,
  currentRequestId?: string,
  wallet?: "pg",
) {
  const owned = and(
    eq(creditSlips.id, id),
    eq(creditSlips.agentId, agentId),
    isNull(creditSlips.expiredAt),
  );
  const [locked] = await tx
    .select({ id: creditSlips.id, contentType: creditSlips.contentType })
    .from(creditSlips)
    .where(owned)
    .for("update");
  if (!locked) throw invalidSlip("CREDIT_SLIP_RECORD_NOT_OWNED");
  if (wallet === "pg" && locked.contentType !== "image/jpeg" && locked.contentType !== "image/png")
    throw new ApplicationError(422, "PG_CREDIT_UNSUPPORTED_FILE", "Unsupported slip file", {
      reason: "CREDIT_PG_SLIP_CONTENT_TYPE_INVALID",
      fieldErrors: { slipId: "FIELD_PG_CREDIT_SLIP" },
    });
  const [unused] = await tx
    .select({ id: creditSlips.id })
    .from(creditSlips)
    .where(and(owned, slipUnattached(tx, currentRequestId)));
  if (!unused) throw invalidSlip("CREDIT_SLIP_ALREADY_ATTACHED");
}

export const duplicateUtr = (reason: string) =>
  new ApplicationError(409, "DUPLICATE_UTR", "Reference already used for this account", {
    reason,
    fieldErrors: { utr: "FIELD_DUPLICATE_UTR" },
  });

export async function ensureCreditUtr(
  tx: CreditTx,
  accountId: string,
  utr: string,
  currentId?: string,
) {
  // A queued edit reserves the new UTR until Core accepts or rejects it.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`credit-utr:${accountId}:${utr}`}, 0))`,
  );
  const [existing] = await tx
    .select({ id: creditRequests.id })
    .from(creditRequests)
    .where(
      and(
        eq(creditRequests.accountId, accountId),
        currentId ? ne(creditRequests.id, currentId) : undefined,
        or(
          and(eq(creditRequests.utr, utr), inArray(creditRequests.state, ["pending", "success"])),
          exists(
            tx
              .select({ id: creditEdits.id })
              .from(creditEdits)
              .where(
                and(
                  eq(creditEdits.requestId, creditRequests.id),
                  eq(creditEdits.utr, utr),
                  eq(creditEdits.status, "queued"),
                ),
              ),
          ),
        ),
      ),
    )
    .limit(1);
  if (existing) throw duplicateUtr("CREDIT_DEPOSIT_UTR_DUPLICATE");
}
