import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import {
  pgAccountSchema,
  pgPaymentSchema,
  type CreatePgSession,
  type PgAddAccount,
  type PgHistoryQuery,
  type PgQuoteRequest,
  type pgConfigSchema,
} from "../contract/pg.js";
import { ApplicationError } from "../../platform/errors.js";

const minAmount = 10_000;
const maxAmount = 5_000_000;
const sessionValiditySeconds = 180;
const pgConfig = {
  minAmount,
  maxAmount,
  sessionValiditySeconds,
  feeSlabs: [
    { method: "card", cardType: "debit", minAmount, maxAmount: 200_000, basisPoints: 50 },
    { method: "card", cardType: "debit", minAmount: 200_001, maxAmount, basisPoints: 90 },
    { method: "card", cardType: "credit", minAmount, maxAmount, basisPoints: 200 },
    { method: "net_banking", cardType: null, minAmount, maxAmount, basisPoints: 100 },
  ],
} satisfies z.infer<typeof pgConfigSchema>;

export function getPgConfig() {
  return pgConfig;
}

export function lookupPgBin(bin: string) {
  switch (bin[0]) {
    case "4":
      return { type: "debit", network: "Visa" } as const;
    case "5":
      return { type: "credit", network: "Mastercard" } as const;
    case "6":
      return { type: "debit", network: "RuPay" } as const;
    default:
      throw new ApplicationError(422, "PG_BIN_UNSUPPORTED", "This card is not supported");
  }
}

export function quotePg(input: PgQuoteRequest) {
  const { amount, method } = input;
  const card = method === "card" ? lookupPgBin(input.bin) : null;
  const slab = pgConfig.feeSlabs.find(
    (row) =>
      row.method === method &&
      row.cardType === (card?.type ?? null) &&
      row.minAmount <= amount &&
      row.maxAmount >= amount,
  );
  if (!slab) throw new ApplicationError(422, "AMOUNT_OUT_OF_RANGE", "Amount outside PG limits");
  const fee = Math.round((amount * slab.basisPoints) / 10000);
  return { method, amount, fee, settlementAmount: amount - fee, card };
}

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function accountView(row: postgres.Row) {
  return pgAccountSchema.parse({
    id: row.id,
    holderName: row.holder_name,
    last4: row.last4,
    ifsc: row.ifsc,
    status: row.status,
    otpExpiresAt: row.otp_expires_at?.toISOString() ?? null,
  });
}

export async function listPgAccounts(sql: postgres.Sql, agentId: string) {
  const rows =
    await sql`select * from pg_accounts where agent_id=${agentId} order by holder_name,id`;
  return { items: rows.map(accountView) };
}

export async function addPgAccount(sql: postgres.Sql, agentId: string, input: PgAddAccount) {
  const owner = agentId.toLowerCase();
  const fingerprint = digest([owner, input.accountNumber, input.ifsc]);
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"pg-accounts:" + owner},0))`;
    const [existing] = await tx`select * from pg_accounts
      where agent_id=${agentId} and fingerprint=${fingerprint} for update`;
    const now = Date.now();
    const expiry = new Date(now + 5 * 60_000);
    if (existing) {
      if (existing.status !== "pending" || existing.otp_expires_at.getTime() > now)
        return accountView(existing);
      const [renewed] = await tx`update pg_accounts set otp_expires_at=${expiry}, attempts=0
        where id=${existing.id} returning *`;
      return accountView(renewed!);
    }
    const [usage] = await tx`select count(*) as count from pg_accounts where agent_id=${agentId}`;
    if (Number(usage!.count) >= 10)
      throw new ApplicationError(409, "PG_ACCOUNT_LIMIT", "Beneficiary limit reached");
    const [created] = await tx`insert into pg_accounts (id, agent_id, fingerprint, holder_name,
      last4, ifsc, status, otp_expires_at) values (${randomUUID()},${agentId},${fingerprint},
      ${input.holderName},${input.accountNumber.slice(-4)},${input.ifsc},'pending',${expiry})
      returning *`;
    return accountView(created!);
  });
}

function accountMissing(): never {
  throw new ApplicationError(404, "PG_ACCOUNT_NOT_FOUND", "Beneficiary not found");
}

export async function verifyPgAccount(sql: postgres.Sql, agentId: string, id: string, otp: string) {
  const result = await sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_accounts where agent_id=${agentId} and id=${id} for update`;
    if (!row) return accountMissing();
    if (row.status !== "pending") return accountView(row);
    if (row.otp_expires_at.getTime() <= Date.now())
      throw new ApplicationError(409, "PG_OTP_EXPIRED", "The beneficiary OTP expired");
    if (row.attempts >= 3)
      throw new ApplicationError(429, "PG_OTP_LIMIT", "Beneficiary OTP attempt limit reached");
    if (otp !== "123456") {
      await tx`update pg_accounts set attempts=attempts+1 where id=${id}`;
      return null;
    }
    const [verified] = await tx`update pg_accounts set status='active', otp_expires_at=null
      where id=${id} returning *`;
    return accountView(verified!);
  });
  if (!result) throw new ApplicationError(422, "OTP_INVALID", "Incorrect beneficiary OTP");
  return result;
}

export async function setPgAccountStatus(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  status: "active" | "inactive",
) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_accounts where agent_id=${agentId} and id=${id} for update`;
    if (!row) return accountMissing();
    if (row.status === "pending")
      throw new ApplicationError(409, "PG_ACCOUNT_NOT_ACTIVE", "Verify the beneficiary first");
    if (row.status === status) return accountView(row);
    const [updated] = await tx`update pg_accounts set status=${status} where id=${id} returning *`;
    return accountView(updated!);
  });
}

function paymentView(row: postgres.Row) {
  return pgPaymentSchema.parse({
    ...row.quote,
    id: row.id,
    status: row.status,
    reason: row.reason,
    accountId: row.account_id,
    accountLast4: row.account_last4,
    providerRef: row.provider_ref,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
  });
}

// Whole rupee suffixes 01, 02 and 03 exercise decline, asynchronous success and expiry.
export function pgScenario(amount: number) {
  switch (Math.floor(amount / 100) % 100) {
    case 1:
      return "failed";
    case 2:
      return "delayed";
    case 3:
      return "expired";
    default:
      return "success";
  }
}

async function resolvePayment(tx: postgres.TransactionSql, row: postgres.Row, now: Date) {
  if (row.status !== "pending") return row;
  const expired = !row.paid_at && row.expires_at <= now;
  if (!expired && (!row.resolves_at || row.resolves_at > now)) return row;
  const outcome = expired
    ? "expired"
    : pgScenario(row.quote.amount) === "failed"
      ? "failed"
      : "success";
  if (outcome === "success" && !row.account_id) {
    const net = row.quote.settlementAmount as number;
    const [wallet] = await tx`insert into wallets (agent_id,balance,updated_at)
      values (${row.agent_id},${net},${now})
      on conflict (agent_id) do update set balance=wallets.balance+${net},updated_at=${now}
      returning balance`;
    await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
      values (${"wallet:" + row.agent_id},'credit',${net},${wallet!.balance},'Card payments',${now}),
      ('partner:pg','debit',${net},null,'Card payments',${now})`;
  }
  const reason = outcome === "failed" ? "PAYMENT_DECLINED" : expired ? "SESSION_EXPIRED" : null;
  const providerRef = outcome === "success" ? `PG-${row.id}` : null;
  const [updated] = await tx`update pg_payments set status=${outcome}, reason=${reason},
    provider_ref=${providerRef}, completed_at=${now} where id=${row.id} returning *`;
  return updated!;
}

export async function createPgSession(
  sql: postgres.Sql,
  agentId: string,
  input: CreatePgSession,
  hostedOrigin: string,
) {
  const clientRef = input.clientRef.toLowerCase();
  const hash = digest({ ...input, clientRef, accountId: input.accountId?.toLowerCase() ?? null });
  const lockKey = `pg-session:${agentId.toLowerCase()}:${clientRef}`;
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${lockKey},0))`;
    const [existing] = await tx`select * from pg_payments
      where agent_id=${agentId} and client_ref=${input.clientRef} for update`;
    const now = new Date();
    const view = (row: postgres.Row) => ({
      ...paymentView(row),
      redirectUrl:
        row.status === "pending" && !row.paid_at
          ? new URL(`/_sim/pg/hosted/${row.checkout_token}`, hostedOrigin).href
          : null,
    });
    if (existing) {
      if (existing.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Payment details changed");
      return { session: view(await resolvePayment(tx, existing, now)), replayed: true };
    }
    const quote = quotePg(input);
    if (quote.fee !== input.expectedFee)
      throw new ApplicationError(422, "QUOTE_INVALID", "The payment fee has changed");
    let last4: string | null = null;
    if (input.accountId) {
      const [account] = await tx`select * from pg_accounts
        where agent_id=${agentId} and id=${input.accountId} for share`;
      if (!account) return accountMissing();
      if (account.status !== "active")
        throw new ApplicationError(409, "PG_ACCOUNT_NOT_ACTIVE", "Choose an active beneficiary");
      last4 = account.last4;
    }
    const expires = new Date(
      now.getTime() + (pgScenario(quote.amount) === "expired" ? 10 : sessionValiditySeconds) * 1000,
    );
    const [row] = await tx`insert into pg_payments (id,agent_id,client_ref,request_hash,
      checkout_token,account_id,account_last4,quote,status,return_url,created_at,expires_at)
      values (${randomUUID()},${agentId},${input.clientRef},${hash},${randomUUID()},${input.accountId},
      ${last4},${tx.json(quote)},'pending',${input.returnUrl},${now},${expires}) returning *`;
    return { session: view(row!), replayed: false };
  });
}

function paymentMissing(): never {
  throw new ApplicationError(404, "PG_PAYMENT_NOT_FOUND", "Payment not found");
}

export async function getPgPayment(sql: postgres.Sql, agentId: string, id: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_payments where agent_id=${agentId} and id=${id} for update`;
    if (!row) return paymentMissing();
    return paymentView(await resolvePayment(tx, row, new Date()));
  });
}

export async function listPgPayments(sql: postgres.Sql, agentId: string, query: PgHistoryQuery) {
  const { from, to, status, cursor, limit } = query;
  const now = new Date();
  return sql.begin(async (tx) => {
    const due = await tx`select * from pg_payments where agent_id=${agentId} and status='pending'
      and (resolves_at <= ${now} or (paid_at is null and expires_at <= ${now}))
      order by id for update`;
    for (const row of due) await resolvePayment(tx, row, now);
    const [after] = cursor
      ? await tx`select created_at,id from pg_payments where agent_id=${agentId} and id=${cursor}`
      : [];
    if (cursor && !after)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid payment cursor");
    const rows = await tx`select * from pg_payments where agent_id=${agentId}
      and created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata'
      and created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')
      ${status ? tx`and status=${status}` : tx``}
      ${after ? tx`and (created_at,id) < (${after.created_at},${after.id}::uuid)` : tx``}
      order by created_at desc,id desc limit ${limit + 1}`;
    const items = rows.slice(0, limit).map(paymentView);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  });
}

export async function hostedPgPayment(sql: postgres.Sql, token: string, confirm: boolean) {
  return sql.begin(async (tx) => {
    const [row] = await tx`select * from pg_payments where checkout_token=${token} for update`;
    if (!row) return paymentMissing();
    const now = new Date();
    if (
      confirm &&
      row.status === "pending" &&
      !row.paid_at &&
      row.expires_at > now &&
      pgScenario(row.quote.amount) !== "expired"
    ) {
      const resolvesAt = new Date(
        now.getTime() + (pgScenario(row.quote.amount) === "delayed" ? 8000 : 0),
      );
      const [paid] = await tx`update pg_payments set paid_at=${now}, resolves_at=${resolvesAt}
        where id=${row.id} returning *`;
      await resolvePayment(tx, paid!, now);
    } else {
      await resolvePayment(tx, row, now);
    }
    const returnUrl = new URL(row.return_url);
    returnUrl.searchParams.set("id", row.id);
    return { returnUrl: returnUrl.href, amount: row.quote.amount as number };
  });
}

export async function resolveDuePg(sql: postgres.Sql, now: Date) {
  return sql.begin(async (tx) => {
    const rows = await tx`select * from pg_payments where status='pending'
      and (resolves_at <= ${now} or (paid_at is null and expires_at <= ${now}))
      order by agent_id,id limit 100 for update skip locked`;
    for (const row of rows) await resolvePayment(tx, row, now);
    return rows.length;
  });
}
