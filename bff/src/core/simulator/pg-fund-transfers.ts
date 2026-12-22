import { requestGeoJson } from "../../platform/request-geo.js";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import type {
  PgTransferBody,
  PgTransferConfig,
  PgTransferResponse,
} from "../contract/pg-transfers.js";
import { getPgWallet } from "./pg-wallet.js";
import {
  checkPgAmount,
  pgCredit,
  pgDebit,
  pgFee,
  pgMoney,
  type PgSql,
} from "./pg-transfer-money.js";

type Party = PgTransferResponse<"lookupPgIntraRecipient">;
type Mapped = PgTransferResponse<"searchPgInterAgent">;

function directory(sql: PgSql) {
  return sql`
    select id,mobile,concat(first_name,' ',last_name) as name,state_code as zone
    from sub_agents where status='active'
    union all
    select * from (
      select distinct on (agent_id) agent_id,agent_mobile,agent_name,''::text from kyc_reviews k
      where status='approved' and not exists(select 1 from sub_agents a where a.id=k.agent_id)
      order by agent_id,submitted_at desc,review_id
    ) approved`;
}

function partyView(row: postgres.Row | undefined): Party {
  if (!row)
    throw new ApplicationError(422, "PG_RECIPIENT_INVALID", "Agent unavailable", {
      reason: "SIM_PG_FUND_TRANSFER_AGENT_ROW_MISSING",
    });
  return { id: row.id, mobile: row.mobile, name: row.name, zone: row.zone };
}

export async function lookupPgIntraRecipient(sql: PgSql, agentId: string, mobile: string) {
  const [row] = await sql`select * from (${directory(sql)}) agents where mobile=${mobile} limit 1`;
  const party = partyView(row);
  if (party.id === agentId)
    throw new ApplicationError(422, "PG_SELF_TRANSFER", "Choose a different agent", {
      reason: "SIM_PG_INTRA_SEARCH_MATCHED_SENDER",
    });
  return party;
}

async function recipient(sql: PgSql, agentId: string, id: string) {
  if (agentId === id.toLowerCase())
    throw new ApplicationError(422, "PG_SELF_TRANSFER", "Choose a different agent", {
      reason: "SIM_PG_INTRA_RECIPIENT_MATCHED_SENDER",
    });
  const [row] = await sql`select * from (${directory(sql)}) agents where id=${id}`;
  return partyView(row);
}

async function intraQuote(
  sql: PgSql,
  agentId: string,
  { amount, customBasisPoints, recipientId }: PgTransferBody<"quotePgIntraTransfer">,
  config: PgTransferConfig,
) {
  checkPgAmount(amount, config.intra);
  const fixedBasisPoints = config.intra.fixedBasisPoints;
  const fixedCharge = pgFee(amount, fixedBasisPoints);
  const customCharge = pgFee(amount, customBasisPoints);
  const finalAmount = amount - fixedCharge - customCharge;
  if (finalAmount <= 0)
    throw new ApplicationError(422, "PG_CUSTOM_CHARGE_INVALID", "Fees leave no transfer amount", {
      reason: "SIM_PG_INTRA_FEES_EXHAUST_PRINCIPAL",
    });
  const { balance } = await getPgWallet(sql, agentId);
  if (finalAmount > balance)
    throw new ApplicationError(422, "INSUFFICIENT_BALANCE", "Insufficient PG balance", {
      reason: "SIM_PG_INTRA_NET_AMOUNT_EXCEEDS_BALANCE",
    });
  return {
    recipientId,
    amount,
    customBasisPoints,
    fixedBasisPoints,
    fixedCharge,
    customCharge,
    finalAmount,
    balance,
  };
}

export async function quotePgIntraTransfer(
  sql: PgSql,
  agentId: string,
  input: PgTransferBody<"quotePgIntraTransfer">,
  config: PgTransferConfig,
) {
  await recipient(sql, agentId, input.recipientId);
  return intraQuote(sql, agentId, input, config);
}

async function lockWalletPair(tx: postgres.TransactionSql, first: string, second: string) {
  // Use stable lock ordering for transfers in opposite directions.
  const [a, b] = [first, second].sort() as [string, string];
  await tx`insert into pg_wallets (agent_id,balance) values (${a},0),(${b},0) on conflict do nothing`;
  await tx`select agent_id from pg_wallets where agent_id in (${a},${b}) order by agent_id for update`;
}

export function createPgIntraTransfer(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"createPgIntraTransfer">,
  config: PgTransferConfig,
) {
  return pgMoney(
    sql,
    agentId,
    "createPgIntraTransfer",
    input,
    async (tx, id) => {
      const target = await recipient(tx, agentId, input.recipientId);
      await lockWalletPair(tx, agentId, target.id);
      const quote = await intraQuote(tx, agentId, input, config);
      if (quote.finalAmount !== input.expectedFinalAmount)
        throw new ApplicationError(422, "QUOTE_INVALID", "Review the current net amount", {
          reason: "SIM_PG_INTRA_SUBMISSION_NET_AMOUNT_CHANGED",
        });
      await pgDebit(tx, agentId, quote.finalAmount, "PG Intra FT");
      await pgCredit(tx, target.id, quote.finalAmount, "PG Intra FT");
      return {
        ...quote,
        id,
        recipient: target,
        status: "success",
        createdAt: new Date().toISOString(),
      };
    },
    input.recipientId,
  );
}

async function mappedAgents(
  sql: PgSql,
  agentId: string,
  filter: { mobile?: string; id?: string } = {},
): Promise<Mapped[]> {
  const rows = await sql`select d.*,coalesce(w.balance,0) as balance,
    case when d.id=a.manager_agent_id then 'parent' else 'sub_agent' end as relationship
    from (${directory(sql)}) d
    left join pg_wallets w on w.agent_id=d.id
    left join sub_agents a on a.id=${agentId} and a.status='active'
    where d.id<>${agentId} and (d.id=a.manager_agent_id or exists
      (select 1 from sub_agents s where s.id=d.id and s.status='active' and s.manager_agent_id=${agentId}))
    ${filter.mobile ? sql`and d.mobile=${filter.mobile}` : sql``}
    ${filter.id ? sql`and d.id=${filter.id}` : sql``} order by d.name,d.id`;
  return rows.map((row) => ({
    ...partyView(row),
    balance: Number(row.balance),
    relationship: row.relationship,
  }));
}

export async function listPgInterAgents(sql: PgSql, agentId: string) {
  return { items: await mappedAgents(sql, agentId) };
}

export async function searchPgInterAgent(sql: PgSql, agentId: string, mobile: string) {
  const [target] = await mappedAgents(sql, agentId, { mobile });
  if (!target)
    throw new ApplicationError(422, "PG_RECIPIENT_INVALID", "Mapped agent unavailable", {
      reason: "SIM_PG_INTER_SEARCH_NO_MAPPED_AGENT",
    });
  return target;
}

export function createPgInterTransfer(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"createPgInterTransfer">,
  config: PgTransferConfig,
) {
  return pgMoney(
    sql,
    agentId,
    "createPgInterTransfer",
    input,
    async (tx, id) => {
      const { counterpartyId, amount, mode, originalTransferId } = input;
      checkPgAmount(amount, config.inter);
      await tx`select id from sub_agents where id in (${agentId},${counterpartyId}) order by id for share`;
      const [target] = await mappedAgents(tx, agentId, { id: counterpartyId });
      if (!target || (mode === "pull_any" && target.relationship !== "sub_agent"))
        throw new ApplicationError(
          422,
          "PG_RECIPIENT_INVALID",
          "Mapped agent unavailable for this transfer",
          { reason: "SIM_PG_INTER_COUNTERPARTY_INELIGIBLE" },
        );
      let remaining: number | null = mode === "push" ? amount : null;
      if (mode === "pull") {
        const [original] =
          await tx`select receipt from pg_transfer_writes where id=${originalTransferId!}
        and agent_id=${agentId} and counterparty_id=${target.id} and operation='createPgInterTransfer'
        and receipt->>'mode'='push' for update`;
        if (!original)
          throw new ApplicationError(
            422,
            "PG_ORIGINAL_TRANSFER_INVALID",
            "Original push unavailable",
            { reason: "SIM_PG_INTER_PULL_ORIGINAL_PUSH_NOT_VISIBLE" },
          );
        const [total] = await tx`select coalesce(sum((receipt->>'amount')::bigint),0) as pulled
        from pg_transfer_writes where operation='createPgInterTransfer'
        and receipt->>'originalTransferId'=${originalTransferId!.toLowerCase()}`;
        remaining = Number(original.receipt.amount) - Number(total!.pulled) - amount;
        if (remaining < 0)
          throw new ApplicationError(
            422,
            "AMOUNT_OUT_OF_RANGE",
            "Amount exceeds the remaining push principal",
            { reason: "SIM_PG_INTER_PULL_EXCEEDS_REMAINING_PRINCIPAL" },
          );
      }
      const [from, to] = mode === "push" ? [agentId, target.id] : [target.id, agentId];
      await lockWalletPair(tx, from, to);
      await pgDebit(tx, from, amount, "PG Inter FT");
      await pgCredit(tx, to, amount, "PG Inter FT");
      const { id: targetId, name, mobile, zone } = target;
      return {
        id,
        counterparty: { id: targetId, name, mobile, zone },
        amount,
        mode,
        originalTransferId: originalTransferId?.toLowerCase() ?? null,
        remaining,
        status: "success",
        createdAt: new Date().toISOString(),
      };
    },
    input.counterpartyId,
  );
}

function topUpView(row: postgres.Row, origin: string): PgTransferResponse<"getPgTopUp"> {
  return {
    id: row.id,
    amount: Number(row.amount),
    status: row.status,
    redirectUrl:
      row.status === "pending"
        ? new URL(`/_sim/pg/top-up/${row.checkout_token}`, origin).href
        : null,
    expiresAt: row.expires_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
  };
}

async function resolveTopUp(
  tx: postgres.TransactionSql,
  row: postgres.Row | undefined,
  confirm: boolean,
) {
  if (!row)
    throw new ApplicationError(404, "PG_PAYMENT_NOT_FOUND", "Top-up unavailable", {
      reason: "SIM_PG_TOPUP_SESSION_LOOKUP_EMPTY",
    });
  if (row.status !== "pending") return row;
  const now = new Date();
  const status = row.expires_at <= now ? "expired" : confirm ? "success" : "pending";
  if (status === "pending") return row;
  if (status === "success") {
    await pgCredit(tx, row.agent_id, Number(row.amount), "PG gateway top-up");
    await tx`insert into ledger_entries (account,direction,amount,narration)
      values ('partner:pg','debit',${row.amount},'PG gateway top-up')`;
  }
  const [updated] =
    await tx`update pg_top_ups set status=${status},completed_at=${now} where id=${row.id} returning *`;
  return updated!;
}

export async function getPgTopUp(sql: postgres.Sql, agentId: string, id: string, origin: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_top_ups where id=${id} and agent_id=${agentId} for update`;
    return topUpView(await resolveTopUp(tx, row, false), origin);
  });
}

export async function createPgTopUp(
  sql: postgres.Sql,
  agentId: string,
  input: PgTransferBody<"createPgTopUp">,
  origin: string,
  config: PgTransferConfig,
) {
  const result = await pgMoney(sql, agentId, "createPgTopUp", input, async (tx, id) => {
    checkPgAmount(input.amount, config.topUp);
    const expires = new Date(Date.now() + config.topUp.sessionValiditySeconds * 1000);
    const [row] =
      await tx`insert into pg_top_ups (geo,id,agent_id,checkout_token,return_url,amount,expires_at)
      values (${requestGeoJson(tx)},${id},${agentId},${randomUUID()},${input.returnUrl},${input.amount},${expires}) returning *`;
    return topUpView(row!, origin);
  });
  return result.replayed
    ? { ...result, value: await getPgTopUp(sql, agentId, result.value.id, origin) }
    : result;
}

export async function hostedPgTopUp(sql: postgres.Sql, token: string, confirm: boolean) {
  return sql.begin(async (tx) => {
    const [row] = await tx`select * from pg_top_ups where checkout_token=${token} for update`;
    const topUp = await resolveTopUp(tx, row, confirm);
    const returnUrl = new URL(topUp.return_url);
    returnUrl.searchParams.set("topUpId", topUp.id);
    return { returnUrl: returnUrl.href, amount: Number(topUp.amount) };
  });
}
