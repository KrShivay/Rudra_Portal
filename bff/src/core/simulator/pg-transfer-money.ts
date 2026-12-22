import { requestGeoJson } from "../../platform/request-geo.js";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";
import {
  pgTransferOperations as operations,
  type PgTransferBody,
  type PgTransferOperation,
  type PgTransferResponse,
} from "../contract/pg-transfers.js";

export type PgSql = postgres.Sql | postgres.TransactionSql;

export const defaultPgTransferConfig = {
  imps: {
    minAmount: 10_000,
    maxAmount: 500_000,
    dailyLimit: 2_500_000,
    pennyDropFee: 200,
    feeBasisPoints: 100,
    gstBasisPoints: 1800,
  },
  intra: { minAmount: 1, maxAmount: 999_999_999, fixedBasisPoints: 20 },
  inter: { minAmount: 100, maxAmount: 999_999_900, step: 100 },
  topUp: { minAmount: 20_000, maxAmount: 500_000, step: 10_000, sessionValiditySeconds: 180 },
};

export function checkPgAmount(
  amount: number,
  { minAmount, maxAmount, step = 1 }: { minAmount: number; maxAmount: number; step?: number },
) {
  if (amount < minAmount || amount > maxAmount || amount % step !== 0)
    throw new ApplicationError(
      422,
      "AMOUNT_OUT_OF_RANGE",
      "Amount outside the configured PG limits",
      { reason: "SIM_PG_TRANSFER_AMOUNT_OUTSIDE_CONFIGURED_LIMITS" },
    );
}

export function pgFee(amount: number, basisPoints: number) {
  return Number((BigInt(amount) * BigInt(basisPoints) + 5000n) / 10000n);
}

export async function pgLock(tx: postgres.TransactionSql, scope: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended(${scope},0))`;
}

export async function pgMoney<K extends PgTransferOperation>(
  sql: postgres.Sql,
  agentId: string,
  operation: K,
  input: PgTransferBody<K> & { clientRef: string },
  post: (tx: postgres.TransactionSql, id: string) => Promise<PgTransferResponse<K>>,
  counterparty?: string,
) {
  const clientRef = input.clientRef.toLowerCase();
  const hash = requestHash({ ...input, clientRef });
  return sql.begin(async (tx) => {
    await pgLock(tx, `pg-transfer:${agentId}:${clientRef}`);
    const [existing] = await tx`select operation,request_hash,receipt from pg_transfer_writes
      where agent_id=${agentId} and client_ref=${clientRef}`;
    const schema = operations[operation].responses[200];
    if (existing) {
      if (existing.request_hash !== hash || existing.operation !== operation)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "PG transfer details changed", {
          reason: "SIM_PG_TRANSFER_REPLAY_MISMATCH",
        });
      return { value: schema.parse(existing.receipt) as PgTransferResponse<K>, replayed: true };
    }
    const id = randomUUID();
    const value = await post(tx, id);
    const validated = schema.parse(value) as PgTransferResponse<K>;
    await tx`insert into pg_transfer_writes (geo,id, agent_id, client_ref, operation, request_hash, receipt, counterparty_id)
      values (${requestGeoJson(tx)},${id},${agentId},${clientRef},${operation},${hash},${tx.json(validated)},${counterparty ?? null})`;
    return { value: validated, replayed: false };
  });
}

export async function pgDebit(
  tx: postgres.TransactionSql,
  agentId: string,
  amount: number,
  narration: string,
) {
  if (!amount) return;
  const [wallet] = await tx`update pg_wallets set balance=balance-${amount}
    where agent_id=${agentId} and balance>=${amount} returning balance`;
  if (!wallet)
    throw new ApplicationError(422, "INSUFFICIENT_BALANCE", "Insufficient PG balance", {
      reason: "SIM_PG_TRANSFER_DEBIT_EXCEEDS_BALANCE",
    });
  await tx`insert into ledger_entries (account,direction,amount,balance_after,narration)
    values (${"pg-wallet:" + agentId},'debit',${amount},${wallet.balance},${narration})`;
}

export async function pgCredit(
  tx: postgres.TransactionSql,
  agentId: string,
  amount: number,
  narration: string,
) {
  const [wallet] = await tx`insert into pg_wallets (agent_id,balance) values (${agentId},${amount})
    on conflict (agent_id) do update set balance=pg_wallets.balance+${amount} returning balance`;
  await tx`insert into ledger_entries (account,direction,amount,balance_after,narration)
    values (${"pg-wallet:" + agentId},'credit',${amount},${wallet!.balance},${narration})`;
}
