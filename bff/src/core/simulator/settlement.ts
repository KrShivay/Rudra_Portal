import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import { requestHash } from "../../platform/idempotency.js";
import { ApplicationError } from "../../platform/errors.js";
import type {
  CoreErrorCode,
  CreateTransaction,
  SettlementAccount,
  SettlementAddAccount,
  SettlementQuote,
  SettlementQuoteRequest,
  settlementCheckAccountSchema,
  settlementManualAccountSchema,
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

const fail = (reason: string, status: number, code: CoreErrorCode, message: string): never => {
  throw new ApplicationError(status, code, message, { reason });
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
  status: row.deleted_at ? "deleted" : row.status,
  ...(row.remarks === null ? {} : { remarks: row.remarks }),
  addedAt: row.added_at.toISOString(),
  payoutAllowedAt: row.payout_allowed_at?.toISOString() ?? null,
  deletedAt: row.deleted_at?.toISOString() ?? null,
});

export async function listSettlementAccounts(sql: Sql, agentId: string) {
  const rows = await sql`select * from settlement_accounts where agent_id=${agentId}
    and (deleted_at is null or deleted_at >= now() - interval '90 days')
    order by deleted_at desc nulls first, added_at desc, id`;
  return { items: rows.map(accountView) };
}

type AccountCheck = z.infer<typeof settlementCheckAccountSchema>;
type ManualAccount = z.infer<typeof settlementManualAccountSchema>;

const canonicalName = (name: string) => name.toUpperCase().replace(/[ ./]/g, "");
const needsOtp = (holderName: string, verifiedName: string) =>
  canonicalName(holderName) !== canonicalName(verifiedName);
const payoutDate = (from: Date, waitHours: number) =>
  new Date(from.getTime() + waitHours * 60 * 60_000);

async function findVerification(
  sql: Sql | Tx,
  { agentId, accountNumber, ifsc, verificationRef }: AccountCheck,
  lock = false,
) {
  const [row] = await sql`select v.verified_name, v.account_id, v.used_at
    from settlement_verifications v join transactions t on t.id=v.ref
    where v.ref=${verificationRef} and v.agent_id=${agentId}
    and v.account_hash=${hashAccount(accountNumber)} and v.ifsc=${ifsc}
    and (v.used_at is null or v.account_id is not null)
    and t.state='success' and t.completed_at >= clock_timestamp() - interval '30 minutes'
    ${lock ? sql`for update of t, v` : sql``}`;
  if (!row)
    return fail(
      "SIM_SETTLEMENT_ACCOUNT_VERIFICATION_UNUSABLE",
      422,
      "VERIFICATION_INVALID",
      "Account verification is invalid or has expired",
    );
  return row;
}

export async function checkSettlementAccount(sql: Sql, body: AccountCheck) {
  const verification = await findVerification(sql, body);
  return {
    verifiedName: verification.verified_name,
    otpFlag: needsOtp(body.holderName, verification.verified_name) ? 1 : 0,
  };
}

async function checkAccountSlots(tx: Tx, agentId: string, accountHash: string, ifsc: string) {
  const open = await tx`select account_hash,ifsc from settlement_accounts
    where agent_id=${agentId} and deleted_at is null and status in ('active','pending')`;
  if (open.some((account) => account.account_hash === accountHash && account.ifsc === ifsc))
    return fail(
      "SIM_SETTLEMENT_ACCOUNT_ALREADY_LINKED",
      409,
      "ACCOUNT_EXISTS",
      "Settlement account already exists",
    );
  if (open.length >= 3)
    return fail(
      "SIM_SETTLEMENT_OPEN_ACCOUNT_COUNT_AT_LIMIT",
      409,
      "ACCOUNT_LIMIT",
      "Three settlement accounts allowed",
    );
}

export async function addSettlementAccount(
  sql: Sql,
  body: SettlementAddAccount,
  waitHours: number,
) {
  const { agentId, accountNumber, ifsc, verificationRef } = body;
  const accountHash = hashAccount(accountNumber);
  return sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    const verification = await findVerification(tx, body, true);
    if (needsOtp(body.holderName, verification.verified_name) && !body.otpVerified)
      return fail(
        "SIM_SETTLEMENT_NAME_MISMATCH_OTP_UNVERIFIED",
        422,
        "VERIFICATION_INVALID",
        "Name mismatch requires OTP verification",
      );
    if (verification.account_id) {
      const [existing] =
        await tx`select * from settlement_accounts where id=${verification.account_id}`;
      if (existing && !existing.deleted_at) return accountView(existing);
      return fail(
        "SIM_SETTLEMENT_ACCOUNT_VERIFICATION_ALREADY_USED",
        422,
        "VERIFICATION_INVALID",
        "Account verification was already used",
      );
    }
    await checkAccountSlots(tx, agentId, accountHash, ifsc);

    const addedAt = new Date();
    const id = randomUUID();
    const [row] = await tx`insert into settlement_accounts
      (id,agent_id,account_hash,account_masked,bank_name,ifsc,holder_name,added_at,payout_allowed_at)
      values (${id},${agentId},${accountHash},${"XXXXXX" + accountNumber.slice(-4)},
        ${lookupIfsc(ifsc).bank},${ifsc},${verification.verified_name},${addedAt},${payoutDate(addedAt, waitHours)})
      returning *`;
    if (!row) throw new Error("Settlement account insert failed");
    await tx`update settlement_verifications set used_at=${addedAt}, account_id=${id} where ref=${verificationRef}`;
    return accountView(row);
  });
}

export async function addManualSettlementAccount(sql: Sql, body: ManualAccount) {
  const { agentId, accountNumber, ifsc, holderName, bankName, slipId } = body;
  const accountHash = hashAccount(accountNumber);
  const hash = requestHash(body);
  return sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    const [existing] = await tx`select * from settlement_accounts where slip_id=${slipId}`;
    if (existing) {
      if (existing.agent_id !== agentId || existing.manual_request_hash !== hash)
        return fail(
          "SIM_SETTLEMENT_SLIP_REPLAY_ACCOUNT_MISMATCH",
          409,
          "IDEMPOTENCY_CONFLICT",
          "Slip already used for another account",
        );
      return accountView(existing);
    }
    if (lookupIfsc(ifsc).bank.toUpperCase() !== bankName.toUpperCase())
      return fail(
        "SIM_SETTLEMENT_IFSC_BANK_MISMATCH",
        422,
        "BANK_IFSC_MISMATCH",
        "IFSC does not belong to the selected bank",
      );
    await checkAccountSlots(tx, agentId, accountHash, ifsc);
    const [row] = await tx`insert into settlement_accounts
      (id,agent_id,account_hash,account_masked,bank_name,ifsc,holder_name,added_at,status,slip_id,manual_request_hash)
      values (${randomUUID()},${agentId},${accountHash},${"XXXXXX" + accountNumber.slice(-4)},
        ${bankName},${ifsc},${holderName},clock_timestamp(),'pending',${slipId},${hash})
      on conflict (slip_id) do nothing returning *`;
    if (!row)
      return fail(
        "SIM_SETTLEMENT_SLIP_INSERT_CONFLICT",
        409,
        "IDEMPOTENCY_CONFLICT",
        "Slip already used for another account",
      );
    return accountView(row);
  });
}

export async function decideSettlementAccount(
  sql: Sql,
  id: string,
  {
    agentId,
    decision,
    remarks,
  }: { agentId: string; decision: "approve" | "deny"; remarks?: string },
  waitHours: number,
) {
  return sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    const [row] =
      await tx`select * from settlement_accounts where agent_id=${agentId} and id=${id}`;
    if (!row)
      return fail(
        "SIM_SETTLEMENT_ACCOUNT_REVIEW_TARGET_UNKNOWN",
        404,
        "ACCOUNT_NOT_FOUND",
        "Settlement account not found",
      );
    if (row.deleted_at || row.status !== "pending")
      return fail(
        "SIM_SETTLEMENT_ACCOUNT_REVIEW_TARGET_NOT_PENDING",
        409,
        "ALREADY_DECIDED",
        "Settlement account is no longer pending",
      );
    const approved = decision === "approve";
    const [updated] = await tx`update settlement_accounts
      set status=${approved ? "active" : "denied"}, remarks=${remarks ?? null},
      payout_allowed_at=${approved ? payoutDate(new Date(), waitHours) : null}
      where id=${id} returning *`;
    return accountView(updated!);
  });
}

export async function deleteSettlementAccount(sql: Sql, agentId: string, id: string) {
  await sql.begin(async (tx) => {
    await lockAgent(tx, agentId);
    const rows =
      await tx`update settlement_accounts set deleted_at=coalesce(deleted_at,clock_timestamp())
      where agent_id=${agentId} and id=${id} returning id`;
    if (!rows.length)
      fail(
        "SIM_SETTLEMENT_ACCOUNT_DELETE_TARGET_NOT_ACTIVE",
        404,
        "ACCOUNT_NOT_FOUND",
        "Settlement account not found",
      );
  });
}

async function requirePayoutAccount(tx: Tx, agentId: string, id: string) {
  const [row] = await tx`select deleted_at,status,payout_allowed_at <= clock_timestamp() as ready
    from settlement_accounts where agent_id=${agentId} and id=${id}`;
  if (!row)
    return fail(
      "SIM_SETTLEMENT_PAYOUT_ACCOUNT_NOT_OWNED",
      404,
      "ACCOUNT_NOT_FOUND",
      "Settlement account not found",
    );
  if (row.deleted_at || row.status !== "active" || !row.ready)
    fail(
      "SIM_SETTLEMENT_PAYOUT_ACCOUNT_NOT_ACTIVE",
      409,
      "ACCOUNT_NOT_READY",
      "Settlement account cannot receive payouts",
    );
}

function checkPayoutAmount(amount: number, mode: keyof typeof payoutMaximum) {
  if (amount < 10_000 || amount > payoutMaximum[mode])
    fail(
      "SIM_SETTLEMENT_PAYOUT_AMOUNT_OUTSIDE_MODE_LIMITS",
      422,
      "AMOUNT_OUT_OF_RANGE",
      "Amount is outside the payout limits for this mode",
    );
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
      return fail(
        "SIM_SETTLEMENT_VERIFICATION_FEE_MISMATCH",
        422,
        "QUOTE_INVALID",
        "Amount does not match the verification fee",
      );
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
    return fail(
      "SIM_SETTLEMENT_PAYOUT_QUOTE_UNUSABLE",
      422,
      "QUOTE_INVALID",
      "Quote is unknown, expired or does not match",
    );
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
      where agent_id=any(${tx.array(agentIds)}::uuid[]) and deleted_at is null and status='active'`;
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
