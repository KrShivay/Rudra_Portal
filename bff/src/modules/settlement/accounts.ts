import { and, eq, gte, inArray, lt, sum } from "drizzle-orm";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import { settlementAccountSchema } from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import { settlementAccounts, settlementReceipts, transactions } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { reportDateRange } from "../reports/pagination.js";

export const settlementAccountView = settlementAccountSchema.extend({ accountNumber: z.string() });
export const settlementAccountNotReadyProblem = problemSchema.extend({
  availableAt: z.iso.datetime().optional(),
});

export class SettlementAccountNotReady extends ApplicationError {
  constructor(
    public readonly availableAt: string | undefined,
    reason: string,
  ) {
    super(409, "ACCOUNT_NOT_READY", "Settlement account is not available for payouts", { reason });
  }
}

const coreMessages = new Map([
  ["ACCOUNT_NOT_FOUND", "Settlement account not found"],
  ["ACCOUNT_EXISTS", "Settlement account already exists"],
  ["ACCOUNT_LIMIT", "Three active settlement accounts allowed"],
  ["VERIFICATION_INVALID", "Account verification is invalid or has expired"],
  ["AMOUNT_OUT_OF_RANGE", "Transfer amount is outside the mode limits"],
  ["QUOTE_INVALID", "Get a new settlement quote before paying"],
  ["IDEMPOTENCY_CONFLICT", "Idempotency conflict"],
  ["NOT_FOUND", "Not found"],
  ["VALIDATION_ERROR", "Unprocessable Content"],
]);

export async function settlementCoreCall<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof CoreProblemError && error.code === "ACCOUNT_NOT_READY")
      throw new SettlementAccountNotReady(
        error.availableAt,
        "SETTLEMENT_CORE_PAYOUT_ACCOUNT_NOT_READY",
      );
    if (error instanceof CoreProblemError && error.code === "BANK_IFSC_MISMATCH")
      throw new ApplicationError(422, error.code, "IFSC does not belong to the selected bank", {
        reason: "SETTLEMENT_CORE_BANK_IFSC_MISMATCH",
        fieldErrors: { ifsc: "FIELD_SETTLEMENT_BANK_IFSC" },
      });
    if (error instanceof CoreProblemError && error.status < 500) {
      const message = coreMessages.get(error.code);
      if (message && error.code === "IDEMPOTENCY_CONFLICT")
        throw new ApplicationError(error.status, "IDEMPOTENCY_CONFLICT", message, {
          reason: "CORE_SETTLEMENT_IDEMPOTENCY_CONFLICT",
        });
      if (message)
        throw new ApplicationError(error.status, error.code, message, {
          reason: "SETTLEMENT_CORE_RECOGNIZED_PROBLEM",
        });
      throw new ApplicationError(422, "VALIDATION_ERROR", "Request rejected", {
        reason: "SETTLEMENT_CORE_UNMAPPED_PROBLEM",
      });
    }
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service Unavailable", {
        reason: "CORE_SETTLEMENT_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

export async function readySettlementAccount(
  core: CoreClient,
  agentId: string,
  accountId: string,
  context: CoreCallContext,
) {
  const { items } = await settlementCoreCall(() => core.listSettlementAccounts(agentId, context));
  const account = items.find(({ id }) => id === accountId);
  if (!account)
    throw new ApplicationError(404, "ACCOUNT_NOT_FOUND", "Settlement account not found", {
      reason: "SETTLEMENT_PAYOUT_ACCOUNT_MISSING",
    });
  if (
    account.status !== "active" ||
    !account.payoutAllowedAt ||
    Date.parse(account.payoutAllowedAt) > Date.now()
  )
    throw new SettlementAccountNotReady(
      account.status === "active" ? (account.payoutAllowedAt ?? undefined) : undefined,
      "SETTLEMENT_PAYOUT_ACCOUNT_NOT_READY",
    );
  return account;
}

export async function dailySettlementUsage(db: Database["db"], agentId: string, now = new Date()) {
  const offset = 330 * 60_000;
  const day = new Date(now.getTime() + offset).toISOString().slice(0, 10);
  const { from, until } = reportDateRange(day, day);
  const [row] = await db
    .select({ total: sum(settlementReceipts.amount) })
    .from(transactions)
    .innerJoin(settlementReceipts, eq(transactions.id, settlementReceipts.transactionId))
    .where(
      and(
        eq(transactions.agentId, agentId),
        eq(transactions.service, "settlement"),
        eq(settlementReceipts.kind, "payout"),
        inArray(transactions.state, ["pending", "success"]),
        gte(transactions.createdAt, from),
        lt(transactions.createdAt, until),
      ),
    );
  return Number(row?.total ?? 0);
}

export function storedSettlementAccounts(
  db: Pick<Database["db"], "select">,
  agentId: string,
  accountIds: string[],
) {
  return db
    .select()
    .from(settlementAccounts)
    .where(
      and(
        eq(settlementAccounts.agentId, agentId),
        inArray(settlementAccounts.accountId, accountIds),
      ),
    );
}
