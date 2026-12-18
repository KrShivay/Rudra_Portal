import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";
import {
  pgSettlementSchema,
  type pgCreateSettlementSchema,
  type pgSettlementRequestSchema,
} from "../contract/pg.js";
import { activePgAccount, pgDestination } from "./pg.js";
import { defaultPgConfig } from "./pg-config.js";

type SettlementRequest = z.infer<typeof pgSettlementRequestSchema>;

export async function getPgWallet(sql: postgres.Sql | postgres.TransactionSql, agentId: string) {
  const [wallet] = await sql`select balance from pg_wallets where agent_id=${agentId}`;
  return { balance: Number(wallet?.balance ?? 0), currency: "INR" as const };
}

function settlementCharges(input: SettlementRequest, config: typeof defaultPgConfig) {
  const { minAmount, maxAmount, serviceFeeBasisPoints, gstBasisPoints } = config.settlement;
  if (input.amount < minAmount || input.amount > maxAmount)
    throw new ApplicationError(422, "AMOUNT_OUT_OF_RANGE", "Amount outside PG payout limits", {
      reason: "SIM_PG_SETTLEMENT_AMOUNT_OUTSIDE_PAYOUT_LIMITS",
    });
  const serviceFee = Math.round((input.amount * serviceFeeBasisPoints) / 10_000);
  const gst = Math.round((serviceFee * gstBasisPoints) / 10_000);
  const totalCharges = serviceFee + gst;
  return { ...input, serviceFee, gst, totalCharges, debitAmount: input.amount + totalCharges };
}

function insufficientPgBalance(reason: string): never {
  throw new ApplicationError(422, "INSUFFICIENT_BALANCE", "PG wallet balance is too low", {
    reason,
  });
}

export async function quotePgSettlement(
  sql: postgres.Sql,
  agentId: string,
  input: SettlementRequest,
  config = defaultPgConfig,
) {
  await activePgAccount(sql, agentId, input.accountId);
  const quote = settlementCharges(input, config);
  const { balance } = await getPgWallet(sql, agentId);
  if (quote.debitAmount > balance)
    insufficientPgBalance("SIM_PG_SETTLEMENT_QUOTE_DEBIT_EXCEEDS_BALANCE");
  return { ...quote, availableBalance: balance };
}

export async function createPgSettlement(
  sql: postgres.Sql,
  agentId: string,
  { clientRef, accountId, amount, expectedCharges }: z.infer<typeof pgCreateSettlementSchema>,
  config = defaultPgConfig,
) {
  const hash = requestHash({ accountId: accountId.toLowerCase(), amount, expectedCharges });
  return sql.begin(async (tx) => {
    const lock = `pg-settlement:${agentId.toLowerCase()}:${clientRef.toLowerCase()}`;
    await tx`select pg_advisory_xact_lock(hashtextextended(${lock},0))`;
    const [existing] =
      await tx`select * from pg_settlements where agent_id=${agentId} and client_ref=${clientRef}`;
    if (existing) {
      if (existing.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Settlement details changed", {
          reason: "SIM_PG_SETTLEMENT_REPLAY_MISMATCH",
        });
      return { settlement: pgSettlementSchema.parse(existing.receipt), replayed: true };
    }
    const account = await activePgAccount(tx, agentId, accountId);
    const quote = settlementCharges({ accountId, amount }, config);
    if (quote.totalCharges !== expectedCharges)
      throw new ApplicationError(422, "QUOTE_INVALID", "Settlement charges have changed", {
        reason: "SIM_PG_SETTLEMENT_SUBMISSION_CHARGES_CHANGED",
      });
    const [wallet] = await tx`update pg_wallets set balance=balance-${quote.debitAmount}
      where agent_id=${agentId} and balance >= ${quote.debitAmount} returning balance`;
    if (!wallet) insufficientPgBalance("SIM_PG_SETTLEMENT_SUBMISSION_DEBIT_EXCEEDS_BALANCE");
    const id = randomUUID();
    const now = new Date();
    const settlement = pgSettlementSchema.parse({
      ...quote,
      ...pgDestination(account),
      id,
      status: "success",
      createdAt: now.toISOString(),
      availableBalance: Number(wallet.balance) + quote.debitAmount,
    });
    await tx`insert into pg_settlements (id,agent_id,client_ref,request_hash,receipt,created_at)
      values (${id},${agentId},${clientRef},${hash},${tx.json(settlement)},${now})`;
    await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
      values (${"pg-wallet:" + agentId.toLowerCase()},'debit',${quote.debitAmount},${wallet.balance},'PG payout',${now}),
      ('partner:pg','credit',${amount},null,'PG payout',${now})`;
    if (quote.totalCharges > 0)
      await tx`insert into ledger_entries (account,direction,amount,narration,at)
        values ('revenue:pg','credit',${quote.totalCharges},'PG payout charges',${now})`;
    return { settlement, replayed: false };
  });
}
