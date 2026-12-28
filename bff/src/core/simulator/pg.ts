import { requestGeoJson } from "../../platform/request-geo.js";
import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import { requestHash } from "../../platform/idempotency.js";
import { lookupIfsc } from "./bc.js";
import { defaultPgConfig, type PgConfig } from "./pg-config.js";
import { consumePgPaymentOtp, pgVerifiedCustomer } from "./pg-customers.js";
import {
  pgAccountSchema,
  pgPaymentSchema,
  type CreatePgSession,
  type PgAddAccount,
  type PgHistoryQuery,
  type PgQuoteRequest,
  pgBankVerificationSchema,
  type pgBillFetchRequestSchema,
  type pgPennyDropSchema,
} from "../contract/pg.js";
import { ApplicationError } from "../../platform/errors.js";

const pgCreditCardBillers = [
  { id: "cedar-card", name: "Cedar Card" },
  { id: "maple-card", name: "Maple Card" },
];

export function listPgBillers() {
  return { items: pgCreditCardBillers };
}

export async function fetchPgBill(
  sql: postgres.Sql,
  agentId: string,
  input: z.infer<typeof pgBillFetchRequestSchema>,
) {
  const biller = pgCreditCardBillers.find(({ id }) => id === input.billerId);
  if (!biller) {
    throw new ApplicationError(422, "PG_BILLER_NOT_FOUND", "Unknown credit card biller", {
      reason: "SIM_PG_BILLER_NOT_FOUND",
    });
  }
  if (input.last4 === "0000") {
    throw new ApplicationError(404, "BILL_NOT_FOUND", "Bill not found", {
      reason: "SIM_PG_BILL_FETCH_NOT_FOUND",
    });
  }
  const now = Date.now();
  const expiry = new Date(input.last4 === "9999" ? now - 1000 : now + 5 * 60_000);
  const fetchRef = randomUUID();
  const bindingHash = requestHash({
    agentId: agentId.toLowerCase(),
    billerId: input.billerId,
    customerMobile: input.customerMobile,
    last4: input.last4,
  });
  const bill = {
    billerId: biller.id,
    billerName: biller.name,
    billNumber: `CC-${input.last4}`,
    dueDate: new Date(now + 7 * 86_400_000).toISOString().slice(0, 10),
    amount: 48_600,
  };
  await sql`insert into pg_bill_fetches (ref, agent_id, biller_id, binding_hash, bill, expires_at, created_at)
    values (${fetchRef}, ${agentId}, ${input.billerId}, ${bindingHash}, ${sql.json(bill)}, ${expiry}, ${new Date(now)})`;
  return { fetchRef, expiresAt: expiry.toISOString() };
}

export function getPgConfig(config = defaultPgConfig) {
  return config;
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
      throw new ApplicationError(422, "PG_BIN_UNSUPPORTED", "This card is not supported", {
        reason: "SIM_PG_CARD_BIN_UNRECOGNIZED",
      });
  }
}

export function quotePg(input: PgQuoteRequest, config: PgConfig = defaultPgConfig) {
  const { amount, method } = input;
  const card = method === "card" ? lookupPgBin(input.bin) : null;
  const limits = input.category
    ? config.categories.find(({ id }) => id === input.category)
    : config;
  if (!limits)
    throw new ApplicationError(422, "PG_CATEGORY_UNAVAILABLE", "Payment category is unavailable", {
      reason: "SIM_PG_QUOTE_CATEGORY_NOT_CONFIGURED",
    });
  if (amount < limits.minAmount || amount > limits.maxAmount)
    throw new ApplicationError(422, "AMOUNT_OUT_OF_RANGE", "Amount outside PG limits", {
      reason: "SIM_PG_QUOTE_AMOUNT_OUTSIDE_LIMITS",
    });
  const slabs = config.feeSlabs.filter(
    (row) =>
      row.method === method &&
      row.cardType === (card?.type ?? null) &&
      (!row.category || row.category === input.category) &&
      (!row.scheme || row.scheme === card?.network) &&
      row.minAmount <= amount &&
      row.maxAmount >= amount,
  );
  const score = (slab: (typeof slabs)[number]) =>
    Number(!!slab.category) * 2 + Number(!!slab.scheme);
  const slab = slabs.sort((a, b) => score(b) - score(a))[0];
  if (!slab)
    throw new ApplicationError(422, "PG_METHOD_UNAVAILABLE", "Payment method unavailable", {
      reason: "SIM_PG_QUOTE_FEE_SLAB_MISSING",
    });
  const fee = Math.round((amount * slab.basisPoints) / 10000);
  return {
    method,
    amount,
    fee,
    settlementAmount: amount - fee,
    card,
    category: input.category ?? null,
    last4: method === "card" ? (input.last4 ?? null) : null,
  };
}

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function pgDestination(row: postgres.Row) {
  return {
    accountNumber: row.account_number,
    holderName: row.holder_name,
    bankName: row.bank_name,
    ifsc: row.ifsc,
    accountType: row.account_type,
  };
}

function accountView(row: postgres.Row) {
  return pgAccountSchema.parse({
    ...pgDestination(row),
    id: row.id,
    last4: row.last4,
    status: row.status,
    otpExpiresAt: row.otp_expires_at?.toISOString() ?? null,
  });
}

export async function listPgAccounts(
  sql: postgres.Sql,
  agentId: string,
  customerId: string | null = null,
) {
  if (customerId) await pgVerifiedCustomer(sql, agentId, customerId);
  const rows = await sql`select * from pg_accounts where agent_id=${agentId}
    and customer_id is not distinct from ${customerId}::uuid order by holder_name,id`;
  return { items: rows.map(accountView) };
}

export function lookupPgIfsc(ifsc: string) {
  try {
    return { ifsc, bankName: lookupIfsc(ifsc).bank };
  } catch (error) {
    if (!(error instanceof ApplicationError) || error.status !== 404) throw error;
    throw new ApplicationError(422, "PG_IFSC_NOT_FOUND", "IFSC not found", {
      reason: "SIM_PG_BANK_IFSC_DIRECTORY_MISS",
    });
  }
}

export async function verifyPgBankAccount(
  sql: postgres.Sql,
  agentId: string,
  input: z.infer<typeof pgPennyDropSchema>,
  customerId: string | null = null,
) {
  if (customerId) await pgVerifiedCustomer(sql, agentId, customerId);
  const { bankName } = lookupPgIfsc(input.ifsc);
  if (input.accountNumber.endsWith("00"))
    throw new ApplicationError(
      422,
      "PG_PENNY_DROP_FAILED",
      "The bank could not verify the account",
      { reason: "SIM_PG_BANK_PENNY_DROP_ACCOUNT_UNVERIFIED" },
    );
  const names = ["ASHA FICTIONAL", "RAVI FICTIONAL", "MEERA FICTIONAL"];
  const nameIndex = parseInt(digest(input.accountNumber).slice(0, 2), 16) % names.length;
  const details = { ...input, bankName, holderName: names[nameIndex]! };
  const verificationId = randomUUID();
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  await sql`insert into pg_bank_verifications (id,agent_id,customer_id,details,expires_at)
    values (${verificationId},${agentId},${customerId},${sql.json(details)},${expiresAt})`;
  return pgBankVerificationSchema.parse({
    ...details,
    verificationId,
    expiresAt: expiresAt.toISOString(),
  });
}

export async function addPgAccount(
  sql: postgres.Sql,
  agentId: string,
  { verificationId }: PgAddAccount,
  customerId: string | null = null,
) {
  const owner = agentId.toLowerCase();
  return sql.begin(async (tx) => {
    if (customerId) await pgVerifiedCustomer(tx, agentId, customerId);
    await tx`select pg_advisory_xact_lock(hashtextextended(${"pg-accounts:" + owner},0))`;
    const [verification] = await tx`select * from pg_bank_verifications where id=${verificationId}
      and agent_id=${agentId} and customer_id is not distinct from ${customerId}::uuid for update`;
    if (!verification) return accountMissing("SIM_PG_BANK_BENEFICIARY_VERIFICATION_UNKNOWN");
    if (verification.account_id) {
      const [saved] = await tx`select * from pg_accounts where id=${verification.account_id}`;
      return accountView(saved!);
    }
    if (verification.expires_at <= new Date())
      throw new ApplicationError(409, "PG_VERIFICATION_EXPIRED", "Run penny-drop again", {
        reason: "SIM_PG_BANK_VERIFICATION_TIMED_OUT",
      });
    const { accountNumber, holderName, bankName, ifsc, accountType } =
      pgBankVerificationSchema.parse({
        ...verification.details,
        verificationId,
        expiresAt: verification.expires_at.toISOString(),
      });
    const fingerprint = digest(
      customerId
        ? [owner, accountNumber, ifsc, customerId.toLowerCase()]
        : [owner, accountNumber, ifsc],
    );
    const [existing] = await tx`select id from pg_accounts where agent_id=${agentId}
      and fingerprint=${fingerprint} for update`;
    if (!existing) {
      const [usage] = await tx`select count(*) as count from pg_accounts where agent_id=${agentId}
        and customer_id is not distinct from ${customerId}::uuid`;
      if (Number(usage!.count) >= 10)
        throw new ApplicationError(409, "PG_ACCOUNT_LIMIT", "Beneficiary limit reached", {
          reason: "SIM_PG_BANK_BENEFICIARY_COUNT_AT_LIMIT",
        });
    }
    const accountId = existing?.id ?? randomUUID();
    const [saved] = await tx`insert into pg_accounts
      (id,agent_id,customer_id,fingerprint,account_number,holder_name,bank_name,ifsc,account_type,last4,status)
      values (${accountId},${agentId},${customerId},${fingerprint},${accountNumber},${holderName},${bankName},
        ${ifsc},${accountType},${accountNumber.slice(-4)},'active')
      on conflict (id) do update set account_number=excluded.account_number,
        holder_name=excluded.holder_name,bank_name=excluded.bank_name,account_type=excluded.account_type,
        status='active',otp_expires_at=null returning *`;
    await tx`update pg_bank_verifications set account_id=${accountId} where id=${verificationId}`;
    return accountView(saved!);
  });
}

export async function activePgAccount(
  tx: postgres.Sql | postgres.TransactionSql,
  agentId: string,
  id: string,
  customerId: string | null = null,
) {
  const [account] = await tx`select * from pg_accounts where agent_id=${agentId} and id=${id}
    and customer_id is not distinct from ${customerId}::uuid for share`;
  if (!account) return accountMissing("SIM_PG_BANK_PAYOUT_BENEFICIARY_NOT_OWNED");
  if (account.status !== "active" || !account.account_number)
    throw new ApplicationError(
      409,
      "PG_ACCOUNT_NOT_ACTIVE",
      "Choose an active penny-drop verified account",
      { reason: "SIM_PG_BANK_PAYOUT_BENEFICIARY_NOT_VERIFIED" },
    );
  return account;
}

function accountMissing(reason: string): never {
  throw new ApplicationError(404, "PG_ACCOUNT_NOT_FOUND", "Beneficiary not found", { reason });
}

export async function verifyPgAccount(sql: postgres.Sql, agentId: string, id: string, otp: string) {
  const result = await sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_accounts where agent_id=${agentId} and customer_id is null and id=${id} for update`;
    if (!row) return accountMissing("SIM_PG_BANK_OTP_BENEFICIARY_NOT_OWNED");
    if (row.status !== "pending") return accountView(row);
    if (row.otp_expires_at.getTime() <= Date.now())
      throw new ApplicationError(409, "PG_OTP_EXPIRED", "The beneficiary OTP expired", {
        reason: "SIM_PG_BANK_BENEFICIARY_OTP_TIMED_OUT",
      });
    if (row.attempts >= 3)
      throw new ApplicationError(429, "PG_OTP_LIMIT", "Beneficiary OTP attempt limit reached", {
        reason: "SIM_PG_BANK_BENEFICIARY_OTP_ATTEMPTS_EXHAUSTED",
      });
    if (otp !== "123456") {
      await tx`update pg_accounts set attempts=attempts+1 where id=${id}`;
      return null;
    }
    const [verified] = await tx`update pg_accounts set status='active', otp_expires_at=null
      where id=${id} returning *`;
    return accountView(verified!);
  });
  if (!result)
    throw new ApplicationError(422, "OTP_INVALID", "Incorrect beneficiary OTP", {
      reason: "SIM_PG_BANK_BENEFICIARY_OTP_VALUE_MISMATCH",
    });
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
      await tx`select * from pg_accounts where agent_id=${agentId} and customer_id is null and id=${id} for update`;
    if (!row) return accountMissing("SIM_PG_BANK_STATUS_CHANGE_BENEFICIARY_NOT_OWNED");
    if (row.status === "pending")
      throw new ApplicationError(409, "PG_ACCOUNT_NOT_ACTIVE", "Verify the beneficiary first", {
        reason: "SIM_PG_BANK_STATUS_CHANGE_BENEFICIARY_PENDING",
      });
    if (row.status === status) return accountView(row);
    const [updated] = await tx`update pg_accounts set status=${status} where id=${id} returning *`;
    return accountView(updated!);
  });
}

function paymentView(row: postgres.Row) {
  return pgPaymentSchema.parse({
    ...row.quote,
    ...(row.destination ?? {
      accountNumber: null,
      holderName: null,
      bankName: null,
      ifsc: null,
      accountType: null,
    }),
    mode: row.mode ?? (row.account_id ? "settle_now" : "settle_later"),
    customerMobile: row.customer_mobile,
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
  if (outcome === "success" && !row.account_id && row.quote.settlementAmount > 0) {
    const net = row.quote.settlementAmount as number;
    if (row.mode === "settle_later") {
      const [wallet] =
        await tx`insert into pg_wallets (agent_id,balance) values (${row.agent_id},${net})
        on conflict (agent_id) do update set balance=pg_wallets.balance+${net} returning balance`;
      await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
        values (${"pg-wallet:" + row.agent_id},'credit',${net},${wallet!.balance},'PG collection',${now}),
        ('partner:pg','debit',${net},null,'PG collection',${now})`;
    } else {
      // Pre-draft.36 sessions already promised a credit to the main wallet.
      const [wallet] = await tx`insert into wallets (agent_id,balance,updated_at)
        values (${row.agent_id},${net},${now})
        on conflict (agent_id) do update set balance=wallets.balance+${net},updated_at=${now}
        returning balance`;
      await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
        values (${"wallet:" + row.agent_id},'credit',${net},${wallet!.balance},'Card payments',${now}),
        ('partner:pg','debit',${net},null,'Card payments',${now})`;
    }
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
  config = defaultPgConfig,
) {
  const clientRef = input.clientRef.toLowerCase();
  const hash = requestHash({
    ...input,
    clientRef,
    accountId: input.accountId?.toLowerCase() ?? null,
    ...(input.mode === "settle_now" && {
      customerId: input.customerId.toLowerCase(),
      otpRef: input.otpRef.toLowerCase(),
    }),
  });
  const lockKey = `pg-session:${agentId.toLowerCase()}:${clientRef}`;
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${lockKey},0))`;
    const [existing] = await tx`select * from pg_payments
      where agent_id=${agentId} and client_ref=${input.clientRef} for update`;
    const view = (row: postgres.Row) => ({
      ...paymentView(row),
      redirectUrl:
        row.status === "pending" && !row.paid_at
          ? new URL(`/_sim/pg/hosted/${row.checkout_token}`, hostedOrigin).href
          : null,
    });
    if (existing) {
      if (existing.request_hash !== hash)
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Payment details changed", {
          reason: "SIM_PG_SESSION_REPLAY_MISMATCH",
        });
      return { session: view(await resolvePayment(tx, existing, new Date())), replayed: true };
    }
    const quote = quotePg(input, config);
    if (quote.fee !== input.expectedFee)
      throw new ApplicationError(422, "QUOTE_INVALID", "The payment fee has changed", {
        reason: "SIM_PG_PAYMENT_SUBMISSION_FEE_CHANGED",
      });
    let last4: string | null = null;
    let destination: ReturnType<typeof pgDestination> | null = null;
    let mobile: string;
    if (input.mode === "settle_now") {
      const customer = await pgVerifiedCustomer(tx, agentId, input.customerId, true);
      if (!customer.email)
        throw new ApplicationError(409, "PG_EMAIL_REQUIRED", "Add the customer email first", {
          reason: "SIM_PG_PAYMENT_CUSTOMER_EMAIL_MISSING",
        });
      mobile = customer.mobile;
      const account = await activePgAccount(tx, agentId, input.accountId, input.customerId);
      last4 = account.last4;
      destination = pgDestination(account);
      await consumePgPaymentOtp(tx, input.customerId, input.otpRef, input, new Date());
    } else {
      mobile = input.customerMobile;
    }
    if (input.method === "card" && (input.billerId !== undefined || input.fetchRef !== undefined)) {
      if (!input.billerId || !input.fetchRef) {
        throw new ApplicationError(
          422,
          "PG_BILL_FETCH_INVALID",
          "Bill fetch reference is required",
          {
            reason: "SIM_PG_BILL_FETCH_REF_MISSING",
          },
        );
      }
      const bindingHash = requestHash({
        agentId: agentId.toLowerCase(),
        billerId: input.billerId,
        customerMobile: mobile,
        last4: input.last4,
      });
      const [fetched] = await tx`select biller_id, binding_hash, expires_at from pg_bill_fetches
        where ref=${input.fetchRef} and agent_id=${agentId}`;
      if (
        !fetched ||
        fetched.biller_id !== input.billerId ||
        fetched.binding_hash !== bindingHash
      ) {
        throw new ApplicationError(
          422,
          "PG_BILL_FETCH_INVALID",
          "Bill fetch reference does not match this payment",
          { reason: "SIM_PG_BILL_FETCH_MISMATCH" },
        );
      }
      if (fetched.expires_at.getTime() <= Date.now()) {
        throw new ApplicationError(
          409,
          "PG_BILL_FETCH_EXPIRED",
          "Bill fetch reference expired. Fetch the bill again",
          { reason: "SIM_PG_BILL_FETCH_EXPIRED" },
        );
      }
    }
    const now = new Date();
    const expires = new Date(
      now.getTime() +
        (pgScenario(quote.amount) === "expired" ? 10 : config.sessionValiditySeconds) * 1000,
    );
    const [row] = await tx`insert into pg_payments (geo,id,agent_id,client_ref,request_hash,
      checkout_token,account_id,account_last4,destination,mode,customer_mobile,quote,status,return_url,created_at,expires_at)
      values (${requestGeoJson(tx)},${randomUUID()},${agentId},${input.clientRef},${hash},${randomUUID()},${input.accountId},
      ${last4},${destination ? tx.json(destination) : null},${input.mode},${mobile},${tx.json(quote)},
      'pending',${input.returnUrl},${now},${expires}) returning *`;
    return { session: view(row!), replayed: false };
  });
}

function paymentMissing(reason: string): never {
  throw new ApplicationError(404, "PG_PAYMENT_NOT_FOUND", "Payment not found", { reason });
}

export async function getPgPayment(sql: postgres.Sql, agentId: string, id: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_payments where agent_id=${agentId} and id=${id} for update`;
    if (!row) return paymentMissing("SIM_PG_PAYMENT_ID_NOT_OWNED");
    return paymentView(await resolvePayment(tx, row, new Date()));
  });
}

export async function findPgPayment(sql: postgres.Sql, agentId: string, clientRef: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from pg_payments where agent_id=${agentId} and client_ref=${clientRef.toLowerCase()} for update`;
    if (!row) return paymentMissing("SIM_PG_PAYMENT_CLIENT_REF_NOT_OWNED");
    return paymentView(await resolvePayment(tx, row, new Date()));
  });
}

export async function listPgPayments(sql: postgres.Sql, agentId: string, query: PgHistoryQuery) {
  const { from, to, cursor, limit } = query;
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
      throw new ApplicationError(422, "PG_REPORT_CURSOR_INVALID", "Invalid payment cursor", {
        reason: "SIM_PG_PAYMENT_CURSOR_NOT_IN_RESULTS",
      });
    const rows = await tx`select * from pg_payments where agent_id=${agentId}
      and created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata'
      and created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')
      and status='success'
      ${after ? tx`and (created_at,id) < (${after.created_at},${after.id}::uuid)` : tx``}
      order by created_at desc,id desc limit ${limit + 1}`;
    const items = rows.slice(0, limit).map(paymentView);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  });
}

export async function hostedPgPayment(sql: postgres.Sql, token: string, confirm: boolean) {
  return sql.begin(async (tx) => {
    const [row] = await tx`select * from pg_payments where checkout_token=${token} for update`;
    if (!row) return paymentMissing("SIM_PG_PAYMENT_CASHIER_TOKEN_UNKNOWN");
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
