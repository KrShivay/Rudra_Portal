import { requestGeoJson } from "../../platform/request-geo.js";
import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  licPaymentSchema,
  type CoreLicPay,
  type InsuranceRenewalQuery,
  type LicFetchRequest,
  type LicHistoryQuery,
} from "../contract/insurance.js";
import { ApplicationError } from "../../platform/errors.js";

const dayMs = 86_400_000;
const istDate = (time: number) => new Date(time + 19_800_000).toISOString().slice(0, 10);
const renewalFixtures = [
  {
    product: "Two-wheeler",
    holderName: "Asha Rao",
    status: "due",
    days: 7,
    amount: 125000,
    partner: "zopper" as const,
    vehicleNumber: "DL01AB1234",
  },
  {
    product: "Shop insurance",
    holderName: "Ravi Sharma",
    status: "overdue",
    days: -3,
    amount: 260000,
    partner: "insurancedekho" as const,
    vehicleNumber: null,
  },
  {
    product: "Hospicash",
    holderName: "Meera Patel",
    status: "renewed",
    days: 15,
    amount: 184000,
    partner: "gibl" as const,
    vehicleNumber: null,
  },
  {
    product: "Commercial vehicle",
    holderName: "Amar Singh",
    status: "due",
    days: 12,
    amount: 410000,
    partner: "gibl" as const,
    vehicleNumber: "MH12CD5678",
  },
  {
    product: "Four-wheeler",
    holderName: "Neha Das",
    status: "due",
    days: 21,
    amount: 350000,
    partner: "insurancedekho" as const,
    vehicleNumber: "KA05EF9012",
  },
] as const;

const insurancePartners = [
  { code: "zopper" as const, name: "Zopper", countdownSeconds: 5 },
  { code: "insurancedekho" as const, name: "InsuranceDekho", countdownSeconds: 5 },
  { code: "gibl" as const, name: "GIBL", countdownSeconds: 5 },
];

export function listInsurancePartners() {
  return { items: insurancePartners };
}

function buildRenewalItems(agentId: string) {
  const now = new Date();
  const owner = createHash("sha256").update(agentId.toLowerCase()).digest("hex");
  const prefix = Number.parseInt(owner.slice(0, 8), 16).toString().padStart(10, "0");
  return {
    now,
    items: renewalFixtures.map(({ days, ...item }, index) => ({
      ...item,
      id: `${owner.slice(0, 8)}-${owner.slice(8, 12)}-4${owner.slice(13, 16)}-8${owner.slice(17, 20)}-${owner.slice(20, 31)}${index}`,
      policyNumber: `${prefix}${index + 1}`,
      dueDate: istDate(now.getTime() + days * dayMs),
    })),
  };
}

export function listInsuranceRenewals(agentId: string, query: InsuranceRenewalQuery) {
  const { now, items: all } = buildRenewalItems(agentId);
  const search = query.search?.toLowerCase();
  const matching = all.filter(
    (item) =>
      (!query.status || item.status === query.status) &&
      (!search ||
        Object.values(item).some((value) => String(value).toLowerCase().includes(search))),
  );
  const after = query.cursor ? matching.findIndex(({ id }) => id === query.cursor) : -1;
  if (query.cursor && after < 0)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid renewal cursor", {
      reason: "SIM_INSURANCE_RENEWAL_CURSOR_UNKNOWN",
    });
  const items = matching.slice(after + 1, after + 1 + query.limit);
  return {
    items,
    nextCursor: matching.length > after + 1 + query.limit ? items.at(-1)!.id : null,
    updatedAt: now.toISOString(),
  };
}

export function getInsuranceRenewalRedirect(agentId: string, id: string) {
  const { items } = buildRenewalItems(agentId);
  const item = items.find((row) => row.id === id);
  if (!item) {
    throw new ApplicationError(404, "RENEWAL_NOT_FOUND", "Insurance renewal not found", {
      reason: "SIM_INSURANCE_RENEWAL_ID_UNKNOWN",
    });
  }
  const partnerInfo = insurancePartners.find((p) => p.code === item.partner)!;
  const url = new URL(`https://sandbox.${item.partner}.example.com/renew`);
  url.searchParams.set("policy", item.policyNumber);
  if (item.vehicleNumber) url.searchParams.set("vehicle", item.vehicleNumber);
  return {
    id: item.id,
    partner: item.partner,
    partnerName: partnerInfo.name,
    vehicleNumber: item.vehicleNumber,
    redirectUrl: url.toString(),
  };
}

function checkUnpaid(policyNumber: string, status?: string) {
  if (policyNumber.endsWith("04") || status === "success")
    throw new ApplicationError(409, "LIC_ALREADY_PAID", "This LIC premium has already been paid", {
      reason: "SIM_LIC_POLICY_HAS_SUCCESSFUL_PAYMENT",
    });
  if (status === "pending")
    throw new ApplicationError(
      409,
      "LIC_PAYMENT_IN_PROGRESS",
      "A payment is pending for this LIC premium",
      { reason: "SIM_LIC_POLICY_HAS_PENDING_PAYMENT" },
    );
}

export async function fetchLicPolicy(sql: postgres.Sql, agentId: string, input: LicFetchRequest) {
  const { policyNumber } = input;
  if (policyNumber.endsWith("03"))
    throw new ApplicationError(404, "LIC_POLICY_NOT_FOUND", "No LIC policy matches these details", {
      reason: "SIM_LIC_POLICY_LOOKUP_EMPTY",
    });
  const [prior] = await sql`select status from lic_payments where policy_number=${policyNumber}
    and status in ('pending','success')`;
  checkUnpaid(policyNumber, prior?.status);
  const now = Date.now();
  const policy = {
    fetchRef: randomUUID(),
    policyNumber,
    holderName: "Simulated LIC customer",
    dueDate: istDate(now + 7 * dayMs),
    amount: 125000,
    expiresAt: new Date(now + 5 * 60_000).toISOString(),
  };
  await sql.begin(async (tx) => {
    await tx`delete from lic_fetches where agent_id=${agentId} and expires_at <= ${new Date(now)}`;
    await tx`insert into lic_fetches (id,agent_id,policy_number,amount,expires_at)
      values (${policy.fetchRef},${agentId},${policyNumber},${policy.amount},${policy.expiresAt})`;
  });
  return policy;
}

async function loadQuote(sql: postgres.Sql, agentId: string, fetchRef: string, now: Date) {
  const [fetched] = await sql`select * from lic_fetches where agent_id=${agentId} and id=${fetchRef}
    and expires_at > ${now}`;
  if (!fetched)
    throw new ApplicationError(422, "QUOTE_INVALID", "Fetch the premium again", {
      reason: "SIM_LIC_FETCH_NOT_CURRENT",
    });
  const amount = Number(fetched.amount);
  const fee = 500;
  return {
    policyNumber: fetched.policy_number as string,
    quote: {
      fetchRef,
      amount,
      fee,
      total: amount + fee,
      expiresAt: fetched.expires_at.toISOString() as string,
    },
  };
}

export async function quoteLicPremium(sql: postgres.Sql, agentId: string, fetchRef: string) {
  const { policyNumber, quote } = await loadQuote(sql, agentId, fetchRef, new Date());
  const [prior] = await sql`select status from lic_payments where policy_number=${policyNumber}
    and status in ('pending','success')`;
  checkUnpaid(policyNumber, prior?.status);
  return quote;
}

function view(row: postgres.Row) {
  return licPaymentSchema.parse({
    id: row.id,
    policyNumber: row.policy_number,
    amount: Number(row.amount),
    fee: Number(row.fee),
    total: Number(row.amount) + Number(row.fee),
    status: row.status,
    reason: row.reason,
    providerRef: row.status === "success" ? `LIC-${row.id}` : null,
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
) {
  const [wallet] =
    await tx`update wallets set balance=balance-${total}, held=held-${release}, updated_at=${now}
    where agent_id=${agentId} returning balance`;
  await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
    values (${"wallet:" + agentId},'debit',${total},${wallet!.balance},'LIC premium',${now}),
    ('partner:insurance','credit',${total},null,'LIC premium',${now})`;
}

async function resolvePayment(tx: postgres.TransactionSql, row: postgres.Row, now: Date) {
  if (row.status !== "pending" || row.resolves_at > now) return row;
  const total = Number(row.amount) + Number(row.fee);
  await debit(tx, row.agent_id, total, total, now);
  const [updated] = await tx`update lic_payments set status='success',completed_at=${now}
    where id=${row.id} returning *`;
  return updated!;
}

export async function payLicPremium(sql: postgres.Sql, agentId: string, input: CoreLicPay) {
  const clientRef = input.clientRef.toLowerCase();
  const fetchRef = input.fetchRef.toLowerCase();
  const owner = agentId.toLowerCase();
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"lic-ref:" + clientRef},0))`;
    const [existing] =
      await tx`select * from lic_payments where client_ref=${clientRef} for update`;
    if (existing) {
      if (
        existing.agent_id !== owner ||
        existing.fetch_ref !== fetchRef ||
        Number(existing.amount) + Number(existing.fee) !== input.expectedTotal
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Payment details changed", {
          reason: "SIM_LIC_PAYMENT_REPLAY_MISMATCH",
        });
      return { payment: view(await resolvePayment(tx, existing, new Date())), replayed: true };
    }
    const { policyNumber, quote } = await loadQuote(tx, owner, fetchRef, new Date());
    await tx`select pg_advisory_xact_lock(hashtextextended(${"lic-policy:" + policyNumber},0))`;
    const [prior] = await tx`select status from lic_payments where policy_number=${policyNumber}
      and status in ('pending','success')`;
    checkUnpaid(policyNumber, prior?.status);

    const now = new Date();
    if (quote.total !== input.expectedTotal || Date.parse(quote.expiresAt) <= now.getTime())
      throw new ApplicationError(422, "QUOTE_INVALID", "Fetch the premium again", {
        reason: "SIM_LIC_PAYMENT_TOTAL_CHANGED_OR_QUOTE_EXPIRED",
      });

    await tx`insert into wallets (agent_id,balance) values (${owner},0) on conflict do nothing`;
    const [wallet] = await tx`select balance,held from wallets where agent_id=${owner} for update`;
    const reason =
      Number(wallet!.balance) - Number(wallet!.held) < quote.total
        ? "INSUFFICIENT_BALANCE"
        : policyNumber.endsWith("01")
          ? "PARTNER_DECLINED"
          : null;
    const status = reason ? "failed" : policyNumber.endsWith("02") ? "pending" : "success";
    if (status === "success") await debit(tx, owner, quote.total, 0, now);
    if (status === "pending")
      await tx`update wallets set held=held+${quote.total},updated_at=${now} where agent_id=${owner}`;
    const [row] =
      await tx`insert into lic_payments (geo,id,agent_id,client_ref,fetch_ref,policy_number,
      amount,fee,status,reason,created_at,completed_at,resolves_at)
      values (${requestGeoJson(tx)},${randomUUID()},${owner},${clientRef},${fetchRef},${policyNumber},${quote.amount},${quote.fee},
      ${status},${reason},${now},${status === "pending" ? null : now},
      ${status === "pending" ? new Date(now.getTime() + 8000) : null}) returning *`;
    return { payment: view(row!), replayed: false };
  });
}

export async function getLicPayment(sql: postgres.Sql, agentId: string, id: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from lic_payments where agent_id=${agentId} and id=${id} for update`;
    if (!row)
      throw new ApplicationError(404, "LIC_PAYMENT_NOT_FOUND", "Payment not found", {
        reason: "SIM_LIC_PAYMENT_ID_UNKNOWN",
      });
    return view(await resolvePayment(tx, row, new Date()));
  });
}

export async function findLicPayment(sql: postgres.Sql, agentId: string, clientRef: string) {
  return sql.begin(async (tx) => {
    const [row] =
      await tx`select * from lic_payments where agent_id=${agentId.toLowerCase()} and client_ref=${clientRef.toLowerCase()} for update`;
    if (!row)
      throw new ApplicationError(404, "LIC_PAYMENT_NOT_FOUND", "Payment not found", {
        reason: "SIM_LIC_PAYMENT_CLIENT_REF_UNKNOWN",
      });
    return view(await resolvePayment(tx, row, new Date()));
  });
}

export async function listLicPayments(sql: postgres.Sql, agentId: string, query: LicHistoryQuery) {
  const { from, to, cursor, limit } = query;
  const [after] = cursor
    ? await sql`select created_at,id from lic_payments where agent_id=${agentId} and id=${cursor}`
    : [];
  if (cursor && !after)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid payment cursor", {
      reason: "SIM_LIC_PAYMENT_CURSOR_UNKNOWN",
    });
  const rows = await sql`select * from lic_payments where agent_id=${agentId}
    and created_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata'
    and created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')
    and status='success'
    ${after ? sql`and (created_at,id) < (${after.created_at},${after.id}::uuid)` : sql``}
    order by created_at desc,id desc limit ${limit + 1}`;
  const items = rows.slice(0, limit).map(view);
  return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
}

export async function resolveDueLic(sql: postgres.Sql, now: Date) {
  return sql.begin(async (tx) => {
    const rows =
      await tx`select * from lic_payments where status='pending' and resolves_at <= ${now}
      order by agent_id,id limit 100 for update skip locked`;
    for (const row of rows) await resolvePayment(tx, row, now);
    return rows.length;
  });
}
