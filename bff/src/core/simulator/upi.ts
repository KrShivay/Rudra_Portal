import { requestGeoJson } from "../../platform/request-geo.js";
import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import type { CoreErrorCode } from "../contract/schemas.js";
import type { upiScenarios } from "../contract/simulator-control.js";
import {
  dynamicQrLimitsSchema,
  dynamicQrPageSchema,
  dynamicQrSchema,
  type CreateDynamicQr,
  upiCollectionPageSchema,
  upiCollectionSchema,
  upiLimitsSchema,
  upiQuoteSchema,
  type CreateUpiCollection,
  type UpiCollectionListQuery,
  type UpiQuoteRequest,
} from "../contract/upi.js";
import { encodeCursor } from "./helpers.js";

type Sql = postgres.Sql;
type Tx = postgres.TransactionSql;
type Row = postgres.Row;
type Scenario = (typeof upiScenarios)[number];

// Deterministic fictional behaviour (see docs/CORE_CONTRACT.md, "UPI QR cash withdrawal").
const minAmount = 10_000;
const maxAmount = 500_000;
const step = 10_000;
const dailyMax = 5_000_000;
const quickAmounts = [10_000, 50_000, 100_000, 200_000, 500_000];
const defaultValiditySeconds = 120;
const defaultDynamicQrConfig = {
  minAmount: 10_000,
  maxAmount: 1_000_000,
  step: 100,
  fee: 500,
  qrValiditySeconds: defaultValiditySeconds,
};
type CollectionKind = "cash_withdrawal" | "dynamic_qr";
const lateGraceMs = 3_000;
// Customer fee 0.5% and agent commission 0.3% of the amount.
const feeOf = (amount: number) => Math.round((amount * 5) / 1000);
const commissionOf = (amount: number) => Math.round((amount * 3) / 1000);

const fail = (reason: string, status: number, code: CoreErrorCode, message: string): never => {
  throw new ApplicationError(status, code, message, { reason });
};
const iso = (value: unknown) => (value as Date).toISOString();
const isoOrNull = (value: unknown) => (value == null ? null : iso(value));
const hashOf = (agentId: string, input: CreateUpiCollection) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        agentId.toLowerCase(),
        input.amount,
        input.payable,
        input.customerMobile,
        input.consent,
      ]),
    )
    .digest("hex");

async function scenarioFor(
  tx: Tx | Sql,
  agentId: string,
  mobile: string,
  validity = defaultValiditySeconds,
) {
  const [rule] =
    await tx`select scenario,pay_seconds,validity_seconds from upi_scenarios where agent_id=${agentId}`;
  if (rule && rule.scenario !== "default")
    return {
      scenario: rule.scenario as Scenario,
      paySeconds: Number(rule.pay_seconds),
      validitySeconds: (rule.validity_seconds as number | null) ?? validity,
    };
  const suffix = mobile.slice(-2);
  const scenario: Scenario =
    suffix === "00"
      ? "expire"
      : suffix === "01"
        ? "fail"
        : suffix === "02"
          ? "late_payment"
          : "success";
  return { scenario, paySeconds: 8, validitySeconds: validity };
}

// An agent can only start collections while its UPI service is on.
async function requireEnabled(tx: Tx | Sql, agentId: string) {
  const [rule] = await tx`select scenario from upi_scenarios where agent_id=${agentId}`;
  if (rule?.scenario === "disabled")
    fail(
      "SIM_UPI_WITHDRAWAL_AGENT_NOT_ENABLED",
      403,
      "UPI_SERVICE_DISABLED",
      "UPI cash withdrawal is not enabled for this agent",
    );
}

function checkRequest(amount: number, mobile: string) {
  // A mobile with one repeated digit is not a real customer number.
  if (!/^[6-9][0-9]{9}$/.test(mobile) || /^(\d)\1{9}$/.test(mobile))
    fail(
      "SIM_UPI_WITHDRAWAL_CUSTOMER_MOBILE_INVALID",
      422,
      "UPI_MOBILE_INVALID",
      "Customer mobile number is not valid",
    );
  if (amount < minAmount || amount > maxAmount || amount % step !== 0)
    fail(
      "SIM_UPI_WITHDRAWAL_AMOUNT_OUTSIDE_LIMITS",
      422,
      "AMOUNT_OUT_OF_RANGE",
      "Amount is outside the allowed limits",
    );
}

const dailyUsed = async (tx: Tx | Sql, agentId: string) => {
  const [row] = await tx`select coalesce(sum(amount+fee),0) as used from upi_collections
    where agent_id=${agentId} and kind='cash_withdrawal' and status in ('pending','success')
    and created_at >= date_trunc('day', ${new Date()}::timestamptz at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`;
  return Number(row?.used ?? 0);
};

export async function getUpiLimits(sql: Sql, agentId: string) {
  await requireEnabled(sql, agentId);
  const { validitySeconds } = await scenarioFor(sql, agentId, "0000000000");
  return upiLimitsSchema.parse({
    minAmount,
    maxAmount,
    step,
    dailyMax,
    dailyUsed: await dailyUsed(sql, agentId),
    quickAmounts,
    qrValiditySeconds: validitySeconds,
  });
}

export async function quoteUpi(sql: Sql, agentId: string, body: UpiQuoteRequest) {
  await requireEnabled(sql, agentId);
  checkRequest(body.amount, body.customerMobile);
  const fee = feeOf(body.amount);
  const commission = commissionOf(body.amount);
  const payable = body.amount + fee;
  const { validitySeconds } = await scenarioFor(sql, agentId, body.customerMobile);
  return upiQuoteSchema.parse({
    amount: body.amount,
    fee,
    payable,
    commission,
    walletCredit: payable + commission,
    qrValiditySeconds: validitySeconds,
  });
}

function collectionView(row: Row) {
  return {
    id: row.id,
    clientRef: row.client_ref,
    customerMobile: row.customer_mobile,
    amount: Number(row.amount),
    fee: Number(row.fee),
    payable: Number(row.amount) + Number(row.fee),
    commission: Number(row.commission),
    status: row.status,
    reason: row.reason_code ? { code: row.reason_code, message: row.reason_message } : null,
    qrPayload: row.qr_payload,
    expiresAt: iso(row.expires_at),
    utr: row.utr,
    walletCredit: row.wallet_credit == null ? null : Number(row.wallet_credit),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    paidAt: isoOrNull(row.paid_at),
    completedAt: isoOrNull(row.completed_at),
  };
}

async function credit(tx: Tx, row: Row, amount: number, commission: number, at: Date) {
  await tx`insert into wallets (agent_id,balance) values (${row.agent_id},0) on conflict do nothing`;
  const [wallet] = await tx`select balance from wallets where agent_id=${row.agent_id} for update`;
  let balance = Number(wallet!.balance) + amount;
  const narration = row.kind === "dynamic_qr" ? "Merchant QR payment" : "UPI cash withdrawal";
  await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
    values (${"wallet:" + row.agent_id},'credit',${amount},${balance},${narration},${at}),
    (${"partner:upi"},'debit',${amount},null,${narration},${at})`;
  if (commission > 0) {
    balance += commission;
    await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
      values (${"wallet:" + row.agent_id},'credit',${commission},${balance},'UPI cash withdrawal commission',${at})`;
  }
  await tx`update wallets set balance=${balance},updated_at=${at} where agent_id=${row.agent_id}`;
}

type Next = {
  status: string;
  reason?: [string, string];
  utr?: boolean;
  paidAt?: Date;
  walletCredit?: number;
};

// The next state a row reaches at `now`, or null when nothing has happened yet.
function next(row: Row, now: Date): Next | null {
  const payAt = row.pay_at as Date | null;
  const expired = row.expires_at <= now;
  const due = payAt !== null && payAt <= now;
  const late = row.scenario === "late_payment" || row.scenario === "late_credit";
  if (row.status === "pending") {
    if (!late && due && payAt! < row.expires_at) {
      return row.scenario === "fail"
        ? {
            status: "failed",
            reason: ["PAYMENT_DECLINED", "The customer's bank declined the payment"],
          }
        : { status: "success", utr: true, paidAt: payAt! };
    }
    if (expired) {
      if (late && due) return lateOutcome(row, payAt!);
      return { status: "expired", reason: ["QR_EXPIRED", "The QR expired before payment"] };
    }
  }
  if (row.status === "expired" && late && due) return lateOutcome(row, payAt!);
  return null;
}

function lateOutcome(row: Row, paidAt: Date): Next {
  return row.scenario === "late_credit"
    ? {
        status: "late_credited",
        reason: ["LATE_PAYMENT", "Paid after the QR expired; credited to the wallet"],
        utr: true,
        paidAt,
        walletCredit: Number(row.amount) + (row.kind === "dynamic_qr" ? 0 : Number(row.fee)),
      }
    : {
        status: "late_refunded",
        reason: ["LATE_PAYMENT", "Paid after the QR expired; refunded to the customer"],
        utr: true,
        paidAt,
      };
}

const utrOf = (id: string) => `UPI${id.replace(/\D/g, "").padEnd(12, "0").slice(0, 12)}`;

async function advance(tx: Tx, row: Row, now: Date) {
  const step = next(row, now);
  if (!step) return row;
  const walletCredit =
    step.status === "success"
      ? Number(row.amount) +
        (row.kind === "dynamic_qr" ? 0 : Number(row.fee) + Number(row.commission))
      : (step.walletCredit ?? null);
  if (step.status === "success")
    await credit(tx, row, walletCredit! - Number(row.commission), Number(row.commission), now);
  else if (step.walletCredit) await credit(tx, row, step.walletCredit, 0, now);
  const [updated] = await tx`update upi_collections set status=${step.status},
    reason_code=${step.reason?.[0] ?? null},reason_message=${step.reason?.[1] ?? null},
    utr=${step.utr ? utrOf(row.id) : row.utr},wallet_credit=${walletCredit},
    paid_at=${step.paidAt ?? row.paid_at},updated_at=${now},
    completed_at=${now}
    where id=${row.id} returning *`;
  return updated!;
}

// Resolve every due collection of the agent, in one transaction per call.
async function settle(sql: Sql, agentId: string, id?: string) {
  const now = new Date();
  await sql.begin(async (tx) => {
    const rows = await tx`select * from upi_collections where agent_id=${agentId}
      and (status='pending' or (status='expired' and scenario in ('late_payment','late_credit')))
      and (expires_at <= ${now} or pay_at <= ${now}) ${id ? tx`and id=${id}` : tx``}
      order by created_at for update`;
    for (const row of rows) await advance(tx, row, now);
  });
}

export async function getDynamicQrLimits(
  sql: Sql,
  agentId: string,
  config = defaultDynamicQrConfig,
) {
  await requireEnabled(sql, agentId);
  const { validitySeconds } = await scenarioFor(sql, agentId, "", config.qrValiditySeconds);
  return dynamicQrLimitsSchema.parse({ ...config, qrValiditySeconds: validitySeconds });
}

async function createCollection(
  sql: Sql,
  agentId: string,
  input: CreateUpiCollection | CreateDynamicQr,
  dynamicQrConfig = defaultDynamicQrConfig,
) {
  const cash = "customerMobile" in input ? input : undefined;
  const kind: CollectionKind = cash ? "cash_withdrawal" : "dynamic_qr";
  const hash = cash
    ? hashOf(agentId, cash)
    : createHash("sha256")
        .update(JSON.stringify([agentId, kind, input.amount, input.payable]))
        .digest("hex");
  const outcome = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`upi:${input.clientRef}`}, 0))`;
    const [existing] = await tx`select * from upi_collections where client_ref=${input.clientRef}`;
    if (existing) {
      if (existing.kind !== kind || existing.request_hash !== hash || existing.agent_id !== agentId)
        return fail(
          "SIM_UPI_COLLECTION_REPLAY_REQUEST_MISMATCH",
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
        );
      return { id: existing.id as string, replayed: true };
    }
    await tx`select pg_advisory_xact_lock(hashtextextended(${`upi:agent:${agentId.toLowerCase()}`}, 0))`;
    await requireEnabled(tx, agentId);
    if (cash) checkRequest(cash.amount, cash.customerMobile);
    else if (
      input.amount < dynamicQrConfig.minAmount ||
      input.amount > dynamicQrConfig.maxAmount ||
      input.amount % dynamicQrConfig.step !== 0
    ) {
      return fail(
        "SIM_UPI_COLLECTION_SUBMISSION_AMOUNT_OUTSIDE_LIMITS",
        422,
        "AMOUNT_OUT_OF_RANGE",
        "Amount is outside the allowed limits",
      );
    }
    const fee = cash ? feeOf(input.amount) : dynamicQrConfig.fee;
    if (input.payable !== input.amount + fee)
      return fail(
        "SIM_UPI_COLLECTION_SUBMISSION_FEE_CHANGED",
        422,
        "QUOTE_INVALID",
        "The fee changed; request a new quote",
      );
    if (cash) {
      const [duplicate] = await tx`select 1 from upi_collections where agent_id=${agentId}
        and kind='cash_withdrawal' and customer_mobile=${cash.customerMobile} and amount=${input.amount}
        and status='pending' and expires_at > ${new Date()} limit 1`;
      if (duplicate)
        return fail(
          "SIM_UPI_WITHDRAWAL_CUSTOMER_AMOUNT_PENDING",
          409,
          "UPI_DUPLICATE_COLLECTION",
          "A QR for this customer and amount is already waiting for payment",
        );
      if ((await dailyUsed(tx, agentId)) + input.payable > dailyMax)
        return fail(
          "SIM_UPI_WITHDRAWAL_DAILY_CAP_EXCEEDED",
          409,
          "UPI_LIMIT_EXCEEDED",
          "Daily UPI cash withdrawal limit reached",
        );
    }
    const { scenario, paySeconds, validitySeconds } = await scenarioFor(
      tx,
      agentId,
      cash?.customerMobile ?? "",
      cash ? undefined : dynamicQrConfig.qrValiditySeconds,
    );
    // Merchant QR uses its client reference as ID so an unknown outcome can be looked up directly.
    const id = cash ? randomUUID() : input.clientRef;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + validitySeconds * 1000);
    const payAt =
      scenario === "expire"
        ? null
        : scenario === "late_payment" || scenario === "late_credit"
          ? new Date(expiresAt.getTime() + lateGraceMs)
          : new Date(now.getTime() + paySeconds * 1000);
    const rupees = (input.payable / 100).toFixed(2);
    const label = cash ? "Cash%20withdrawal" : "Merchant%20payment";
    const payee = cash ? "Fictional%20Cash" : "Fictional%20Merchant";
    const qrPayload = `upi://pay?pa=${id.slice(0, 8)}@simbank&pn=${payee}&tr=${id}&am=${rupees}&cu=INR&tn=${label}`;
    await tx`insert into upi_collections (geo,id,client_ref,agent_id,request_hash,customer_mobile,kind,amount,fee,
      commission,status,scenario,pay_at,expires_at,qr_payload,created_at,updated_at)
      values (${requestGeoJson(tx)},${id},${input.clientRef},${agentId},${hash},${cash?.customerMobile ?? ""},${kind},${input.amount},${fee},
      ${cash ? commissionOf(input.amount) : 0},'pending',${scenario},${payAt},${expiresAt},${qrPayload},${now},${now})`;
    return { id, replayed: false };
  });
  return { ...outcome, row: await readCollection(sql, agentId, outcome.id, kind) };
}

async function readCollection(
  sql: Sql,
  agentId: string,
  id: string,
  kind: CollectionKind,
  refresh = true,
) {
  if (refresh) await settle(sql, agentId, id);
  const [row] =
    await sql`select * from upi_collections where id=${id} and agent_id=${agentId} and kind=${kind}`;
  if (!row)
    return fail(
      "SIM_UPI_COLLECTION_LOOKUP_EMPTY",
      404,
      "UPI_COLLECTION_NOT_FOUND",
      "Collection not found",
    );
  return row;
}

export async function createUpiCollection(sql: Sql, agentId: string, input: CreateUpiCollection) {
  const outcome = await createCollection(sql, agentId, input);
  return {
    collection: upiCollectionSchema.parse(collectionView(outcome.row)),
    replayed: outcome.replayed,
  };
}

export async function createDynamicQr(
  sql: Sql,
  agentId: string,
  input: CreateDynamicQr,
  config = defaultDynamicQrConfig,
) {
  const outcome = await createCollection(sql, agentId, input, config);
  return {
    collection: dynamicQrSchema.parse(collectionView(outcome.row)),
    replayed: outcome.replayed,
  };
}

export async function getUpiCollection(sql: Sql, agentId: string, id: string, refresh = true) {
  return upiCollectionSchema.parse(
    collectionView(await readCollection(sql, agentId, id, "cash_withdrawal", refresh)),
  );
}

export async function getDynamicQr(sql: Sql, agentId: string, id: string) {
  return dynamicQrSchema.parse(
    collectionView(await readCollection(sql, agentId, id, "dynamic_qr")),
  );
}

export async function cancelUpiCollection(sql: Sql, agentId: string, id: string) {
  await settle(sql, agentId, id);
  await sql.begin(async (tx) => {
    const [row] =
      await tx`select * from upi_collections where id=${id} and agent_id=${agentId} and kind='cash_withdrawal' for update`;
    if (!row)
      return fail(
        "SIM_UPI_CANCEL_COLLECTION_ID_NOT_OWNED",
        404,
        "UPI_COLLECTION_NOT_FOUND",
        "Collection not found",
      );
    if (row.status === "cancelled") return;
    if (
      row.status === "expired" ||
      row.status === "late_refunded" ||
      row.status === "late_credited"
    )
      return fail(
        "SIM_UPI_CANCEL_COLLECTION_QR_TIMED_OUT",
        409,
        "UPI_QR_EXPIRED",
        "The QR has expired",
      );
    if (row.status !== "pending")
      return fail(
        "SIM_UPI_CANCEL_COLLECTION_STATE_FINAL",
        409,
        "UPI_STATE_INVALID",
        "The collection can no longer be cancelled",
      );
    const now = new Date();
    await tx`update upi_collections set status='cancelled',reason_code='CANCELLED',
      reason_message='Cancelled by the agent',pay_at=null,updated_at=${now},completed_at=${now}
      where id=${id}`;
  });
  return getUpiCollection(sql, agentId, id, false);
}

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
async function listCollections(
  sql: Sql,
  agentId: string,
  query: UpiCollectionListQuery,
  kind: CollectionKind,
) {
  const { from, to, cursor, limit } = query;
  await requireEnabled(sql, agentId);
  let after: z.infer<typeof cursorSchema> | undefined;
  if (cursor) {
    try {
      after = cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    } catch {
      return fail(
        "SIM_UPI_COLLECTION_CURSOR_NOT_IN_RESULTS",
        422,
        "VALIDATION_ERROR",
        "Invalid collection cursor",
      );
    }
  }
  await settle(sql, agentId);
  const rows = await sql`select * from upi_collections where agent_id=${agentId}
    and kind=${kind} and created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata'
    and created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')
    and status in ('success', 'late_credited')
    ${after ? sql`and (created_at,id) < (${after[0]}::timestamptz,${after[1]}::uuid)` : sql``}
    order by created_at desc,id desc limit ${limit + 1}`;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(collectionView),
    nextCursor:
      last && rows.length > limit ? encodeCursor(last.created_at.toISOString(), last.id) : null,
  };
}

export async function listUpiCollections(sql: Sql, agentId: string, query: UpiCollectionListQuery) {
  return upiCollectionPageSchema.parse(
    await listCollections(sql, agentId, query, "cash_withdrawal"),
  );
}

export async function listDynamicQr(sql: Sql, agentId: string, query: UpiCollectionListQuery) {
  return dynamicQrPageSchema.parse(await listCollections(sql, agentId, query, "dynamic_qr"));
}

export async function setUpiScenario(
  sql: Sql,
  input: {
    agentId: string;
    scenario: string;
    paySeconds: number;
    validitySeconds?: number | undefined;
  },
) {
  const agentId = input.agentId.toLowerCase();
  if (input.scenario === "default") {
    await sql`delete from upi_scenarios where agent_id=${agentId}`;
    return;
  }
  await sql`insert into upi_scenarios (agent_id,scenario,pay_seconds,validity_seconds)
    values (${agentId},${input.scenario},${input.paySeconds},${input.validitySeconds ?? null})
    on conflict (agent_id) do update set scenario=excluded.scenario,
    pay_seconds=excluded.pay_seconds,validity_seconds=excluded.validity_seconds`;
}

// Simulator control: the customer pays the still-pending QR right now.
export async function payUpiCollection(sql: Sql, agentId: string, id: string) {
  // The app clock, like the rest of the simulator, so a skewed database clock cannot misorder events.
  const now = new Date();
  const rows = await sql`update upi_collections set pay_at=${now},scenario='success'
    where id=${id} and agent_id=${agentId} and status='pending' and expires_at > ${now} returning id`;
  if (!rows.length)
    fail(
      "SIM_UPI_CONTROL_PENDING_COLLECTION_MISSING",
      404,
      "UPI_COLLECTION_NOT_FOUND",
      "Pending collection not found",
    );
  await settle(sql, agentId, id);
}
