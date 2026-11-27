import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import type {
  CoreErrorCode,
  CreateTransaction,
  SettlementAccount,
  SettlementAddAccount,
  SettlementQuote,
  SettlementQuoteRequest,
} from "../contract/schemas.js";
import { lookupIfsc } from "./bc.js";

type Sql = postgres.Sql;
type Tx = postgres.TransactionSql;
type Row = postgres.Row;
const dailyLimit = 100_000_000;
const payoutMaximum = { imps: 50_000_000, neft: 100_000_000 };
const verifiedNames = ["ASHA FICTIONAL", "RAVI FICTIONAL", "MEERA FICTIONAL"] as const;
const verifyFee = 300;
const gstOn = (fee: number) => Math.round((fee * 18) / 100);
const hashAccount = (account: string) => createHash("sha256").update(account).digest("hex");

const fail = (status: number, code: CoreErrorCode, message: string): never => {
  throw new ApplicationError(status, code, message);
};

// Serialize each agent's account, quote and verification mutations through commit.
async function lockAgent(tx: Tx, agentId: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended(${`settlement:${agentId.toLowerCase()}`}, 0))`;
}

const accountView = (row: Row): SettlementAccount => ({
  id: row.id,
  bankName: row.bank_name,
  ifsc: row.ifsc,
  accountMasked: row.account_masked,
  holderName: row.holder_name,
  status: row.deleted_at ? "deleted" : "active",
  addedAt: row.added_at.toISOString(),
  payoutAllowedAt: row.payout_allowed_at.toISOString(),
  deletedAt: row.deleted_at?.toISOString() ?? null,
});

export async function listSettlementAccounts(sql: Sql, agentId: string) {
  const rows = await sql`select * from settlement_accounts where agent_id=${agentId}
    and (deleted_at is null or deleted_at >= now() - interval '90 days')
    order by deleted_at desc nulls first, added_at desc, id`;
  return { items: rows.map(accountView) };
}

export async function addSettlementAccount(
  sql: Sql,
  { agentId, accountNumber, ifsc, verificationRef }: SettlementAddAccount,
) {
  const accountHash = hashAccount(accountNumber);
  return sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    const [verification] = await tx`select v.verified_name from settlement_verifications v
      join transactions t on t.id=v.ref where v.ref=${verificationRef} and v.agent_id=${agentId}
      and v.account_hash=${accountHash} and v.ifsc=${ifsc} and v.used_at is null
      and t.state='success' and t.completed_at >= clock_timestamp() - interval '30 minutes'
      for update of t`;
    if (!verification)
      return fail(422, "VERIFICATION_INVALID", "Account verification is invalid or has expired");
    const active = await tx`select account_hash,ifsc from settlement_accounts
      where agent_id=${agentId} and deleted_at is null`;
    if (active.some((account) => account.account_hash === accountHash && account.ifsc === ifsc))
      return fail(409, "ACCOUNT_EXISTS", "Settlement account already exists");
    if (active.length >= 3)
      return fail(409, "ACCOUNT_LIMIT", "Three active settlement accounts allowed");

    const addedAt = new Date();
    const payoutAllowedAt = new Date(addedAt.getTime() + 24 * 60 * 60_000);
    const bankName = lookupIfsc(ifsc).bank;
    const [row] = await tx`insert into settlement_accounts
      (id,agent_id,account_hash,account_masked,bank_name,ifsc,holder_name,added_at,payout_allowed_at)
      values (${randomUUID()},${agentId},${accountHash},${"XXXXXX" + accountNumber.slice(-4)},
        ${bankName},${ifsc},${verification.verified_name},${addedAt},${payoutAllowedAt})
      returning *`;
    if (!row) throw new Error("Settlement account insert failed");
    await tx`update settlement_verifications set used_at=${addedAt} where ref=${verificationRef}`;
    return accountView(row);
  });
}

export async function deleteSettlementAccount(sql: Sql, agentId: string, id: string) {
  await sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    const rows =
      await tx`update settlement_accounts set deleted_at=coalesce(deleted_at,clock_timestamp())
      where agent_id=${agentId} and id=${id} returning id`;
    if (!rows.length) fail(404, "ACCOUNT_NOT_FOUND", "Settlement account not found");
  });
}

async function requirePayoutAccount(tx: Tx, agentId: string, id: string) {
  const [row] = await tx`select deleted_at,payout_allowed_at <= clock_timestamp() as ready
    from settlement_accounts where agent_id=${agentId} and id=${id}`;
  if (!row) return fail(404, "ACCOUNT_NOT_FOUND", "Settlement account not found");
  if (row.deleted_at || !row.ready)
    fail(409, "ACCOUNT_NOT_READY", "Settlement account cannot receive payouts");
}

function checkPayoutAmount(amount: number, mode: keyof typeof payoutMaximum) {
  if (amount < 10_000 || amount > payoutMaximum[mode])
    fail(422, "AMOUNT_OUT_OF_RANGE", "Amount is outside the payout limits for this mode");
}

export async function quoteSettlement(
  sql: Sql,
  body: SettlementQuoteRequest,
): Promise<SettlementQuote> {
  const quoteRef = randomUUID();
  if (body.kind === "verify") {
    const gst = gstOn(verifyFee);
    return {
      quoteRef,
      amount: 0,
      fee: verifyFee,
      gst,
      total: verifyFee + gst,
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    };
  }
  const { agentId, accountId, mode, amount } = body;
  return sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    await requirePayoutAccount(tx, agentId, accountId);
    checkPayoutAmount(amount, mode);
    const fee = mode === "neft" ? 300 : amount <= 2_500_000 ? 600 : 1_000;
    const gst = gstOn(fee);
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await tx`delete from settlement_quotes where agent_id=${agentId}
      and expires_at <= clock_timestamp() - interval '1 hour'`;
    await tx`insert into settlement_quotes (ref,agent_id,account_id,mode,amount,fee,gst,expires_at)
      values (${quoteRef},${agentId},${accountId},${mode},${amount},${fee},${gst},${expiresAt})`;
    return {
      quoteRef,
      amount,
      fee,
      gst,
      total: amount + fee + gst,
      expiresAt: expiresAt.toISOString(),
    };
  });
}

type PreparedSettlement =
  | { kind: "verify"; accountHash: string; ifsc: string; verifiedName: string; declined: boolean }
  | { kind: "payout"; quoteRef: string; transferAmount: number };

export async function prepareSettlement(
  tx: Tx,
  { agentId, amount, details }: Extract<CreateTransaction, { service: "settlement" }>,
): Promise<PreparedSettlement> {
  await lockAgent(tx, agentId);
  if (details.kind === "verify") {
    if (amount !== verifyFee + gstOn(verifyFee))
      return fail(422, "QUOTE_INVALID", "Amount does not match the verification fee");
    const { accountNumber, ifsc } = details.account;
    lookupIfsc(ifsc);
    const accountHash = hashAccount(accountNumber);
    return {
      kind: "verify",
      accountHash,
      ifsc,
      verifiedName: verifiedNames[parseInt(accountHash.slice(0, 2), 16) % verifiedNames.length]!,
      declined: accountNumber.endsWith("0000"),
    };
  }
  await requirePayoutAccount(tx, agentId, details.accountId);
  const [quote] =
    await tx`select amount,fee,gst from settlement_quotes where ref=${details.quoteRef}
    and agent_id=${agentId} and account_id=${details.accountId} and mode=${details.mode}
    and used_by is null and expires_at > clock_timestamp()`;
  if (!quote || Number(quote.amount) + Number(quote.fee) + Number(quote.gst) !== amount)
    return fail(422, "QUOTE_INVALID", "Quote is unknown, expired or does not match");
  const transferAmount = Number(quote.amount);
  checkPayoutAmount(transferAmount, details.mode);
  return { kind: "payout", quoteRef: details.quoteRef, transferAmount };
}

export async function settlementLimitExceeded(tx: Tx, agentId: string, amount: number, now: Date) {
  const [usage] = await tx`with ist_day as (
      select date_trunc('day', ${now}::timestamptz at time zone 'Asia/Kolkata') as local_start
    )
    select coalesce(sum(settlement_transfer_amount),0) as used
    from transactions cross join ist_day
    where agent_id=${agentId} and settlement_transfer_amount is not null
    and state in ('pending','success')
    and created_at >= local_start at time zone 'Asia/Kolkata'
    and created_at < (local_start + interval '1 day') at time zone 'Asia/Kolkata'`;
  return Number(usage?.used ?? 0) + amount > dailyLimit;
}

export function settlementResult(settlement: PreparedSettlement, bankRef: string, id: string) {
  return settlement.kind === "verify"
    ? { bankRef, verifiedName: settlement.verifiedName, verificationRef: id }
    : { bankRef, utr: `UTR${bankRef.replace(/\D/g, "")}` };
}

export async function recordSettlement(tx: Tx, row: Row, settlement: PreparedSettlement) {
  if (settlement.kind === "payout") {
    await tx`update settlement_quotes set used_by=${row.client_ref} where ref=${settlement.quoteRef}`;
  } else if (row.state !== "failed") {
    // The reference can be used only while its transaction is successful.
    await tx`insert into settlement_verifications (ref,agent_id,account_hash,ifsc,verified_name)
      values (${row.id},${row.agent_id},${settlement.accountHash},${settlement.ifsc},${settlement.verifiedName})`;
  }
}

export async function backdateSettlementAccounts(sql: Sql, agentIds: string[]) {
  await sql.begin(async (tx) => {
    await lockAgents(tx, agentIds);
    await tx`update settlement_accounts set payout_allowed_at=least(payout_allowed_at,clock_timestamp() - interval '1 second')
      where agent_id=any(${tx.array(agentIds)}::uuid[]) and deleted_at is null`;
  });
}

export async function resetSettlementAccounts(sql: Sql, agentIds: string[]) {
  await sql.begin(async (tx) => {
    await lockAgents(tx, agentIds);
    await tx`delete from settlement_quotes where agent_id=any(${tx.array(agentIds)}::uuid[])`;
    await tx`delete from settlement_verifications where agent_id=any(${tx.array(agentIds)}::uuid[])`;
    await tx`delete from settlement_accounts where agent_id=any(${tx.array(agentIds)}::uuid[])`;
  });
}

async function lockAgents(tx: Tx, agentIds: string[]) {
  for (const agentId of [...new Set(agentIds.map((id) => id.toLowerCase()))].sort())
    await lockAgent(tx, agentId);
}
