import { requestGeoJson } from "../../platform/request-geo.js";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  cmsPaymentSchema,
  cmsDepositionSchema,
  type CmsDeposition,
  type CmsDepositionQuoteRequest,
  type CmsDepositionVerify,
  type CoreCmsDepositionRequest,
  type CmsBiller,
  type CmsFetchRequest,
  type CmsHistoryQuery,
  type CmsQuoteRequest,
  type CmsReference,
  type CoreCmsPay,
} from "../contract/cms.js";
import { ApplicationError } from "../../platform/errors.js";

import type { CmsDepositionConfig } from "./config.js";

type Biller = CmsBiller & {
  referenceField: string;
  amountRule: CmsReference["amountRule"];
  fee: number;
};

const billers: Biller[] = [
  {
    id: "loan",
    name: "Example Finance",
    referenceField: "loan_ref",
    fields: [
      {
        id: "loan_ref",
        label: "Loan reference",
        format: "alphanumeric",
        required: true,
        minLength: 6,
        maxLength: 20,
      },
      {
        id: "mobile",
        label: "Registered mobile",
        format: "mobile",
        required: true,
        minLength: 10,
        maxLength: 10,
      },
    ],
    amountRule: { kind: "fixed", amount: 125000 },
    fee: 500,
  },
  {
    id: "company",
    name: "Example Company",
    referenceField: "mobile",
    fields: [
      {
        id: "mobile",
        label: "Customer mobile",
        format: "mobile",
        required: true,
        minLength: 10,
        maxLength: 10,
      },
    ],
    amountRule: { kind: "range", minAmount: 100, maxAmount: 100000 },
    fee: 200,
  },
];

const fieldFormats = {
  digits: /^\d+$/,
  alphanumeric: /^[a-z0-9]+$/i,
  mobile: /^[6-9]\d{9}$/,
};

export function listCmsBillers() {
  return { items: billers.map(({ id, name, fields }) => ({ id, name, fields })) };
}

function getBiller(id: string) {
  const biller = billers.find((item) => item.id === id);
  if (!biller)
    throw new ApplicationError(404, "CMS_BILLER_NOT_FOUND", "Biller not found", {
      reason: "SIM_CMS_BILLER_ID_UNKNOWN",
    });
  return biller;
}

function checkFields(biller: Biller, fields: CmsFetchRequest["fields"]) {
  if (
    Object.keys(fields).some((id) => !biller.fields.some((field) => field.id === id)) ||
    biller.fields.some((field) => {
      const value = Object.hasOwn(fields, field.id) ? fields[field.id] : undefined;
      if (!value) return field.required;
      return (
        value.length < field.minLength ||
        value.length > field.maxLength ||
        !fieldFormats[field.format].test(value)
      );
    })
  )
    throw new ApplicationError(422, "VALIDATION_ERROR", "Check the biller's required fields", {
      reason: "SIM_CMS_REFERENCE_FIELDS_INVALID",
    });
  return fields[biller.referenceField]!.toUpperCase();
}

async function checkPayable(sql: postgres.Sql, biller: Biller, reference: string) {
  const [prior] = await sql`select status from cms_payments where biller_id=${biller.id}
    and reference=${reference} and status in ('pending','success')
    and (status='pending' or ${biller.amountRule.kind === "fixed"})
    order by status limit 1`;
  if (prior?.status === "pending")
    throw new ApplicationError(409, "CMS_PAYMENT_IN_PROGRESS", "A payment is pending", {
      reason: "SIM_CMS_REFERENCE_HAS_PENDING_PAYMENT",
    });
  if (prior?.status === "success")
    throw new ApplicationError(409, "CMS_ALREADY_PAID", "This collection has already been paid", {
      reason: "SIM_CMS_REFERENCE_HAS_SUCCESSFUL_PAYMENT",
    });
}

export async function fetchCmsReference(
  sql: postgres.Sql,
  agentId: string,
  input: CmsFetchRequest,
) {
  const biller = getBiller(input.billerId);
  const reference = checkFields(biller, input.fields);
  if (reference.endsWith("03"))
    throw new ApplicationError(404, "CMS_REFERENCE_NOT_FOUND", "Customer reference not found", {
      reason: "SIM_CMS_REFERENCE_LOOKUP_EMPTY",
    });
  await checkPayable(sql, biller, reference);

  const now = Date.now();
  const fetched: CmsReference = {
    fetchRef: randomUUID(),
    billerId: biller.id,
    billerName: biller.name,
    reference,
    customerName: "Simulated CMS customer",
    dueDate:
      biller.amountRule.kind === "fixed"
        ? new Date(now + 7 * 86_400_000 + 19_800_000).toISOString().slice(0, 10)
        : null,
    amountRule: biller.amountRule,
    expiresAt: new Date(now + 5 * 60_000).toISOString(),
  };
  await sql.begin(async (tx) => {
    await tx`delete from cms_fetches where agent_id=${agentId} and expires_at <= ${new Date(now)}`;
    await tx`insert into cms_fetches (id,agent_id,biller_id,reference,expires_at)
      values (${fetched.fetchRef},${agentId},${biller.id},${reference},${fetched.expiresAt})`;
  });
  return fetched;
}

async function loadFetch(sql: postgres.Sql, agentId: string, fetchRef: string) {
  const [row] = await sql`select biller_id,reference,expires_at from cms_fetches
    where agent_id=${agentId} and id=${fetchRef} and expires_at > now()`;
  if (!row)
    throw new ApplicationError(422, "QUOTE_INVALID", "Fetch the reference again", {
      reason: "SIM_CMS_FETCH_NOT_CURRENT",
    });
  return {
    biller: getBiller(row.biller_id),
    reference: row.reference as string,
    expiresAt: (row.expires_at as Date).toISOString(),
  };
}

function makeQuote(input: CmsQuoteRequest, fetched: Awaited<ReturnType<typeof loadFetch>>) {
  const { amount } = input;
  const { amountRule, fee } = fetched.biller;
  const valid =
    amountRule.kind === "fixed"
      ? amount === amountRule.amount
      : amount >= amountRule.minAmount && amount <= amountRule.maxAmount;
  if (!valid || fetched.reference.endsWith("04"))
    throw new ApplicationError(
      422,
      "CMS_AMOUNT_MISMATCH",
      "Amount does not match the biller's rules",
      { reason: "SIM_CMS_QUOTE_AMOUNT_RULE_MISMATCH" },
    );
  return {
    fetchRef: input.fetchRef,
    amount,
    fee,
    total: amount + fee,
    expiresAt: fetched.expiresAt,
  };
}

export async function quoteCmsPayment(sql: postgres.Sql, agentId: string, input: CmsQuoteRequest) {
  const fetched = await loadFetch(sql, agentId, input.fetchRef);
  await checkPayable(sql, fetched.biller, fetched.reference);
  return makeQuote(input, fetched);
}

function view(row: postgres.Row) {
  const amount = Number(row.amount);
  const fee = Number(row.fee);
  return cmsPaymentSchema.parse({
    id: row.id,
    ...(row.kind === "cash_pickup" && { kind: row.kind }),
    billerId: row.biller_id,
    billerName: row.biller_name,
    reference: row.reference,
    amount,
    fee,
    total: amount + fee,
    status: row.status,
    reason: row.reason,
    providerRef: row.status === "success" ? `CMS-${row.id}` : null,
    createdAt: row.created_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
  });
}

async function debit(
  tx: postgres.TransactionSql,
  agentId: string,
  total: number,
  release: number,
  now: Date,
  narration = "Cash collection",
) {
  const [wallet] =
    await tx`update wallets set balance=balance-${total}, held=held-${release}, updated_at=${now}
    where agent_id=${agentId} returning balance`;
  await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
    values (${"wallet:" + agentId},'debit',${total},${wallet!.balance},${narration},${now}),
    ('partner:cms','credit',${total},null,${narration},${now})`;
}

async function resolvePayment(tx: postgres.TransactionSql, row: postgres.Row, now: Date) {
  if (row.status !== "pending" || !row.resolves_at || row.resolves_at > now) return row;
  const total = Number(row.amount) + Number(row.fee);
  await debit(tx, row.agent_id, total, total, now);
  const [updated] = await tx`update cms_payments set status='success',completed_at=${now}
    where id=${row.id} returning *`;
  return updated!;
}

export async function payCms(sql: postgres.Sql, agentId: string, input: CoreCmsPay) {
  const clientRef = input.clientRef.toLowerCase();
  const fetchRef = input.fetchRef.toLowerCase();
  const owner = agentId.toLowerCase();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"cms-client:" + clientRef},0))`;
    const [existing] =
      await tx`select * from cms_payments where client_ref=${clientRef} for update`;
    if (existing) {
      if (
        existing.kind !== "biller" ||
        existing.agent_id !== owner ||
        existing.fetch_ref !== fetchRef ||
        Number(existing.amount) !== input.amount ||
        Number(existing.amount) + Number(existing.fee) !== input.expectedTotal
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Payment details changed", {
          reason: "SIM_CMS_PAYMENT_REPLAY_MISMATCH",
        });
      return { payment: view(await resolvePayment(tx, existing, new Date())), replayed: true };
    }

    const fetched = await loadFetch(tx, owner, fetchRef);
    const { biller, reference } = fetched;
    await tx`select pg_advisory_xact_lock(hashtextextended(${`cms-due:${biller.id}:${reference}`},0))`;
    await checkPayable(tx, biller, reference);
    const [used] = await tx`select id from cms_payments where fetch_ref=${fetchRef}`;
    if (used)
      throw new ApplicationError(422, "QUOTE_INVALID", "Fetch the reference again", {
        reason: "SIM_CMS_PAYMENT_FETCH_ALREADY_USED",
      });
    const quote = makeQuote(input, fetched);
    const now = new Date();
    if (Date.parse(fetched.expiresAt) <= now.getTime())
      throw new ApplicationError(422, "QUOTE_INVALID", "Fetch the reference again", {
        reason: "SIM_CMS_PAYMENT_FETCH_EXPIRED",
      });
    if (quote.total !== input.expectedTotal)
      throw new ApplicationError(422, "CMS_AMOUNT_MISMATCH", "The quoted total has changed", {
        reason: "SIM_CMS_PAYMENT_TOTAL_CHANGED",
      });

    await tx`insert into wallets (agent_id,balance) values (${owner},0) on conflict do nothing`;
    const [wallet] = await tx`select balance,held from wallets where agent_id=${owner} for update`;
    const reason =
      Number(wallet!.balance) - Number(wallet!.held) < quote.total
        ? "INSUFFICIENT_BALANCE"
        : reference.endsWith("01")
          ? "PARTNER_DECLINED"
          : null;
    const status = reason ? "failed" : reference.endsWith("02") ? "pending" : "success";
    if (status === "success") await debit(tx, owner, quote.total, 0, now);
    if (status === "pending")
      await tx`update wallets set held=held+${quote.total},updated_at=${now} where agent_id=${owner}`;
    const [row] =
      await tx`insert into cms_payments (geo,id,agent_id,client_ref,fetch_ref,biller_id,biller_name,reference,
      amount,fee,status,reason,created_at,completed_at,resolves_at)
      values (${requestGeoJson(tx)},${randomUUID()},${owner},${clientRef},${fetchRef},${biller.id},${biller.name},${reference},
      ${quote.amount},${quote.fee},${status},${reason},${now},${status === "pending" ? null : now},
      ${status === "pending" ? new Date(now.getTime() + 8000) : null}) returning *`;
    return { payment: view(row!), replayed: false };
  });
}

export async function getCmsPayment(sql: postgres.Sql, agentId: string, id: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from cms_payments where agent_id=${agentId} and id=${id} for update`;
    if (!row)
      throw new ApplicationError(404, "CMS_PAYMENT_NOT_FOUND", "Payment not found", {
        reason: "SIM_CMS_PAYMENT_ID_UNKNOWN",
      });
    return view(await resolvePayment(tx, row, new Date()));
  });
}

export async function findCmsPayment(sql: postgres.Sql, agentId: string, clientRef: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from cms_payments where agent_id=${agentId.toLowerCase()} and client_ref=${clientRef.toLowerCase()} for update`;
    if (!row)
      throw new ApplicationError(404, "CMS_PAYMENT_NOT_FOUND", "Payment not found", {
        reason: "SIM_CMS_PAYMENT_CLIENT_REF_UNKNOWN",
      });
    return view(await resolvePayment(tx, row, new Date()));
  });
}

export async function listCmsPayments(sql: postgres.Sql, agentId: string, query: CmsHistoryQuery) {
  const { from, to, cursor, limit } = query;
  const [after] = cursor
    ? await sql`select created_at,id from cms_payments where agent_id=${agentId} and id=${cursor}`
    : [];
  if (cursor && !after)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid payment cursor", {
      reason: "SIM_CMS_PAYMENT_CURSOR_UNKNOWN",
    });
  const rows = await sql`select * from cms_payments where agent_id=${agentId}
    and created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata'
    and created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')
    and status='success'
    ${after ? sql`and (created_at,id) < (${after.created_at},${after.id}::uuid)` : sql``}
    order by created_at desc,id desc limit ${limit + 1}`;
  const items = rows.slice(0, limit).map(view);
  return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
}

export async function resolveDueCms(sql: postgres.Sql, now: Date) {
  return sql.begin(async (tx) => {
    const rows =
      await tx`select * from cms_payments where status='pending' and resolves_at <= ${now}
      order by agent_id,id limit 100 for update skip locked`;
    for (const row of rows) await resolvePayment(tx, row, now);
    return rows.length;
  });
}

const fixtureEmployee = {
  code: "1234567",
  name: "Simulated employee",
  branch: "Mumbai Central",
  hub: "Mumbai",
  state: "Maharashtra",
  maskedMobile: "******4321",
};

export function lookupCmsEmployee(code: string) {
  if (code === "1234568")
    throw new ApplicationError(404, "CMS_EMPLOYEE_INACTIVE", "Employee is inactive", {
      reason: "SIM_CMS_EMPLOYEE_INACTIVE",
    });
  if (code === "1234570")
    return { ...fixtureEmployee, code, name: "Simulated SMS failure employee" };
  if (code !== fixtureEmployee.code)
    throw new ApplicationError(404, "CMS_EMPLOYEE_NOT_FOUND", "Employee not found", {
      reason: "SIM_CMS_EMPLOYEE_CODE_UNKNOWN",
    });
  return fixtureEmployee;
}

export function quoteCmsDeposition(input: CmsDepositionQuoteRequest, config: CmsDepositionConfig) {
  lookupCmsEmployee(input.employeeCode);
  if (input.rupees < config.minRupees || input.rupees > config.maxRupees)
    throw new ApplicationError(
      422,
      "CMS_DEPOSITION_AMOUNT_LIMIT",
      "Amount outside cash pickup limits",
      {
        reason: "SIM_CMS_DEPOSITION_AMOUNT_OUTSIDE_LIMIT",
      },
    );
  const amount = input.rupees * 100;
  return { ...input, amount, fee: config.feePaise, total: amount + config.feePaise };
}

type Challenge = NonNullable<CmsDeposition["challenge"]>;
const challengeTtl = 5 * 60_000;
const authorizationTtl = 15 * 60_000;
const resendCooldown = 30_000;
const fixtureCodes = ["345678", "234567", "123456"];

function newChallenge(now: Date, resendsLeft = 2, attemptsLeft = 3): Challenge {
  return {
    challengeId: randomUUID(),
    attemptsLeft,
    resendsLeft,
    resendAt: new Date(now.getTime() + resendCooldown).toISOString(),
    expiresAt: new Date(now.getTime() + challengeTtl).toISOString(),
  };
}

function depositionView(row: postgres.Row) {
  return cmsDepositionSchema.parse({
    ...view(row),
    challenge: row.status === "pending" ? row.employee_challenge : null,
  });
}

async function finishDeposition(
  tx: postgres.TransactionSql,
  id: string,
  now: Date,
  reason: string | null,
) {
  const [updated] = await tx`update cms_payments set
    status=${reason ? "failed" : "success"},reason=${reason},completed_at=${now},
    employee_challenge=null where id=${id} returning *`;
  return updated!;
}

async function expireDeposition(tx: postgres.TransactionSql, row: postgres.Row, now: Date) {
  const challenge = row.employee_challenge as Challenge | null;
  if (
    challenge &&
    (now.getTime() >= (row.created_at as Date).getTime() + authorizationTtl ||
      (!challenge.resendsLeft && now.getTime() >= Date.parse(challenge.expiresAt)))
  )
    return finishDeposition(tx, row.id, now, "CMS_DEPOSITION_RESTART");
  return row;
}

export async function initiateCmsDeposition(
  sql: postgres.Sql,
  agentId: string,
  input: CoreCmsDepositionRequest,
  config: CmsDepositionConfig,
) {
  const owner = agentId.toLowerCase();
  const clientRef = input.clientRef.toLowerCase();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"cms-client:" + clientRef},0))`;
    const [existing] =
      await tx`select * from cms_payments where client_ref=${clientRef} for update`;
    const now = new Date();
    if (existing) {
      if (
        existing.kind !== "cash_pickup" ||
        existing.agent_id !== owner ||
        existing.reference !== input.employeeCode ||
        Number(existing.amount) !== input.rupees * 100 ||
        Number(existing.amount) + Number(existing.fee) !== input.expectedTotal
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Cash pickup details changed", {
          reason: "SIM_CMS_DEPOSITION_REPLAY_MISMATCH",
        });
      return {
        deposition: depositionView(await expireDeposition(tx, existing, now)),
        replayed: true,
      };
    }

    const { employeeCode, amount, fee, total } = quoteCmsDeposition(input, config);
    if (input.expectedTotal !== total)
      throw new ApplicationError(422, "QUOTE_INVALID", "Review the updated cash pickup quote", {
        reason: "SIM_CMS_DEPOSITION_QUOTE_CHANGED",
      });
    if (employeeCode === "1234570")
      throw new ApplicationError(422, "CMS_DEPOSITION_SMS_FAILED", "Employee SMS delivery failed", {
        reason: "SIM_CMS_DEPOSITION_SMS_DELIVERY_FAILED",
      });
    // The simulator models partner SMS using the fixture code for this challenge generation.
    const [row] = await tx`insert into cms_payments
      (geo,id,agent_id,client_ref,fetch_ref,biller_id,biller_name,reference,amount,fee,status,
       created_at,kind,employee_challenge)
      values (${requestGeoJson(tx)},${clientRef},${owner},${clientRef},${randomUUID()},'cash_pickup','Cash pickup',
        ${employeeCode},${amount},${fee},'pending',${now},'cash_pickup',
        ${tx.json(newChallenge(now))}) returning *`;
    return { deposition: depositionView(row!), replayed: false };
  });
}

async function withDeposition(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  apply: (
    tx: postgres.TransactionSql,
    row: postgres.Row,
    challenge: Challenge,
    now: Date,
  ) => Promise<postgres.Row>,
) {
  return sql.begin(async (tx) => {
    const [row] = await tx`select * from cms_payments
      where agent_id=${agentId} and id=${id} and kind='cash_pickup' for update`;
    if (!row)
      throw new ApplicationError(404, "CMS_PAYMENT_NOT_FOUND", "Cash pickup not found", {
        reason: "SIM_CMS_DEPOSITION_ID_UNKNOWN",
      });
    const now = new Date();
    const current = await expireDeposition(tx, row, now);
    return depositionView(
      current.employee_challenge
        ? await apply(tx, current, current.employee_challenge as Challenge, now)
        : current,
    );
  });
}

export function getCmsDeposition(sql: postgres.Sql, agentId: string, id: string) {
  return withDeposition(sql, agentId, id, async (_tx, row) => row);
}

export function resendCmsDepositionOtp(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  challengeId: string,
) {
  return withDeposition(sql, agentId, id, async (tx, row, challenge, now) => {
    if (challenge.challengeId !== challengeId.toLowerCase()) return row;
    if (!challenge.resendsLeft)
      throw new ApplicationError(
        429,
        "CMS_DEPOSITION_RESEND_LIMIT",
        "No employee OTP resends remain",
        {
          reason: "SIM_CMS_DEPOSITION_OTP_RESEND_EXHAUSTED",
        },
      );
    if (Date.parse(challenge.resendAt) > now.getTime())
      throw new ApplicationError(
        429,
        "CMS_DEPOSITION_RESEND_EARLY",
        "Wait before requesting another employee OTP",
        {
          reason: "SIM_CMS_DEPOSITION_OTP_RESEND_TOO_EARLY",
        },
      );
    const next = newChallenge(now, challenge.resendsLeft - 1, challenge.attemptsLeft);
    const [updated] =
      await tx`update cms_payments set reason=null,employee_challenge=${tx.json(next)}
      where id=${id} returning *`;
    return updated!;
  });
}

export function verifyCmsDeposition(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  answer: CmsDepositionVerify,
) {
  return withDeposition(sql, agentId, id, async (tx, row, challenge, now) => {
    // Versions make a repeated or concurrent answer consume at most one attempt.
    if (
      answer.challengeId.toLowerCase() !== challenge.challengeId ||
      answer.attemptsLeft !== challenge.attemptsLeft
    )
      return row;
    if (now.getTime() >= Date.parse(challenge.expiresAt)) return row;
    if (answer.otp !== fixtureCodes[challenge.resendsLeft]) {
      if (challenge.attemptsLeft === 1)
        return finishDeposition(tx, id, now, "CMS_DEPOSITION_RESTART");
      const next = { ...challenge, attemptsLeft: challenge.attemptsLeft - 1 };
      const [updated] = await tx`update cms_payments set reason='CMS_DEPOSITION_OTP_INVALID',
        employee_challenge=${tx.json(next)} where id=${id} returning *`;
      return updated!;
    }

    const [wallet] =
      await tx`select balance,held from wallets where agent_id=${agentId} for update`;
    const total = Number(row.amount) + Number(row.fee);
    if (!wallet || Number(wallet.balance) - Number(wallet.held) < total)
      return finishDeposition(tx, id, now, "INSUFFICIENT_BALANCE");
    await debit(tx, agentId, total, 0, now, "Cash pickup");
    return finishDeposition(tx, id, now, null);
  });
}
