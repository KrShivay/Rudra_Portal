import { createHash } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  paymentServiceCodes,
  type CommissionEarnings,
  type CommissionEarningsQuery,
  type CommissionPlan,
  type CreateTransaction,
  type RefundDetail,
  type RefundPage,
  type refundsQuerySchema,
} from "../contract/schemas.js";
import { quoteBbpsPayment } from "./bbps.js";
import { encodeCursor } from "./helpers.js";
import type { SimulatorStore } from "./store.js";

const dayMs = 86_400_000;
const midnight = (day: string) => Date.parse(`${day}T00:00:00+05:30`);
const windowFor = ({ from, to }: { from: string; to: string }) => ({
  start: new Date(midnight(from)),
  end: new Date(midnight(to) + dayMs),
});
const servicesFor = (services?: string) => services?.split(",") ?? [...paymentServiceCodes];
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

// A failed debit that never held or posted funds does not generate a refund.
// The simulator's AePS payments credit the wallet, so their reversals are debits.
function refundRows(sql: postgres.Sql, agentId: string) {
  return sql`
    select id, service, amount, state, created_at,
      case
        when state = 'reversed' then 'reversed'
        when state = 'failed' then 'released'
        else 'pending'
      end as status
    from transactions
    where agent_id = ${agentId} and service in ('recharge', 'bbps', 'bc', 'settlement')
      and (state = 'reversed' or
        (scenario = 'pending_failure' and (state = 'pending' or
          (state = 'failed' and resolve_at is null and reason_code = 'PARTNER_DECLINED'
            and completed_at > created_at))) or
        (state = 'success' and reverse_at is not null))
  `;
}

type RefundRow = {
  id: string;
  service: RefundDetail["service"];
  amount: string;
  state: RefundDetail["originalTransaction"]["state"];
  status: RefundDetail["status"];
  created_at: Date;
};

function refundSummary(row: RefundRow): RefundPage["items"][number] {
  return {
    id: row.id,
    service: row.service,
    status: row.status,
    amount: Number(row.amount),
    requestedAt: row.created_at.toISOString(),
  };
}

export async function listRefunds(
  sql: postgres.Sql,
  agentId: string,
  query: z.output<typeof refundsQuerySchema>,
): Promise<RefundPage> {
  const { start, end } = windowFor(query);
  let cursor: z.infer<typeof cursorSchema> | undefined;
  if (query.cursor) {
    try {
      if (!/^[\w-]+$/.test(query.cursor)) throw new Error("Malformed cursor");
      cursor = cursorSchema.parse(JSON.parse(Buffer.from(query.cursor, "base64url").toString()));
    } catch {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid refund cursor", {
        reason: "SIM_REFUND_CURSOR_DECODE_FAILED",
      });
    }
  }
  const { limit, status, services } = query;
  const rows = await sql<RefundRow[]>`
    select * from (${refundRows(sql, agentId)}) refunds
    where created_at >= ${start} and created_at < ${end}
      and service = any(${sql.array(servicesFor(services))}::text[])
      ${status ? sql`and status = ${status}` : sql``}
      ${cursor ? sql`and (created_at, id) < (${cursor[0]}::timestamptz, ${cursor[1]})` : sql``}
    order by created_at desc, id desc limit ${limit + 1}
  `;
  const items = rows.slice(0, limit).map(refundSummary);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(last.requestedAt, last.id) : null,
  };
}

export async function getRefund(
  sql: postgres.Sql,
  agentId: string,
  id: string,
): Promise<RefundDetail> {
  const [row] = await sql<(RefundRow & { credit_id: string | null; credited_at: Date | null })[]>`
    select refund.*, credit.id as credit_id, credit.at as credited_at
    from (${refundRows(sql, agentId)}) refund
    left join ledger_entries credit on credit.transaction_id = refund.id
      and credit.account = ${`wallet:${agentId.toLowerCase()}`}
      and credit.direction = 'credit' and credit.narration = 'Reversal'
    where refund.id = ${id}
  `;
  if (!row)
    throw new ApplicationError(404, "NOT_FOUND", "Refund not found", {
      reason: "SIM_REFUND_ID_UNKNOWN",
    });

  const reason =
    row.status === "reversed"
      ? "The partner reversed the payment."
      : row.status === "released"
        ? "The partner declined the payment and the wallet hold was released."
        : "The payment is awaiting a wallet reversal or hold release.";
  return {
    ...refundSummary(row),
    originalTransaction: {
      id: row.id,
      amount: Number(row.amount),
      state: row.state,
      createdAt: row.created_at.toISOString(),
    },
    reason,
    refundReference: row.credit_id === null ? null : `SIM-RF-${row.credit_id}`,
    creditedAt: row.credited_at?.toISOString() ?? null,
  };
}

type Slab = CommissionPlan["items"][number]["slabs"][number];
function charge(
  minAmount: number,
  maxAmount: number | null,
  rate: Slab["rate"],
  gstNote: string | null = null,
): Slab {
  return { minAmount, maxAmount, kind: "charge", rate, gstNote, tdsNote: null };
}
function commission(minAmount: number, maxAmount: number | null, rate: Slab["rate"]): Slab {
  return {
    minAmount,
    maxAmount,
    kind: "commission",
    rate,
    gstNote: null,
    tdsNote: "Gross amount before any applicable TDS.",
  };
}
const flat = (amount: number) => ({ type: "flat", amount }) as const;
const gst = "GST at 18% is added to the charge.";

export function getCommissionPlan(agentId: string): CommissionPlan {
  const tier = Number.parseInt(agentId.slice(-1), 16) % 2;
  return {
    items: [
      { service: "recharge", label: "Recharge", slabs: [commission(1, null, flat(0))] },
      {
        service: "bbps",
        label: "Bill payments",
        slabs: [
          commission(1, 50_000, flat(100 + 25 * tier)),
          commission(50_001, null, {
            type: "percent",
            basisPoints: 25 + 5 * tier,
            maxAmount: 1_000,
          }),
        ],
      },
      {
        service: "bc",
        label: "Money transfer",
        slabs: [
          charge(1, null, {
            type: "percent",
            basisPoints: 100,
            baseAmount: 1_000,
            maxAmount: 5_000,
          }),
        ],
      },
      {
        service: "settlement",
        label: "Settlement (NEFT)",
        slabs: [charge(1, null, flat(300), gst)],
      },
      {
        service: "settlement",
        label: "Settlement (IMPS)",
        slabs: [charge(1, 2_500_000, flat(600), gst), charge(2_500_001, null, flat(1_000), gst)],
      },
      {
        service: "aeps",
        label: "AePS",
        slabs: [
          commission(1, 100_000, flat(150 + 25 * tier)),
          commission(100_001, null, {
            type: "percent",
            basisPoints: 30 + 5 * tier,
            maxAmount: 1_200,
          }),
        ],
      },
    ],
  };
}

export function commissionFor(slabs: Slab[], amount: number): number {
  const slab = slabs.find(
    (item) =>
      item.kind === "commission" &&
      amount >= item.minAmount &&
      (item.maxAmount === null || amount <= item.maxAmount),
  );
  if (!slab) return 0;
  const { rate } = slab;
  if (rate.type === "flat") return rate.amount;
  const total = Math.round((amount * rate.basisPoints) / 10_000) + (rate.baseAmount ?? 0);
  return Math.min(total, rate.maxAmount ?? total);
}

export async function getCommissionEarnings(
  sql: postgres.Sql,
  agentId: string,
  query: CommissionEarningsQuery,
): Promise<CommissionEarnings> {
  const { start, end } = windowFor(query);
  const services = servicesFor(query.services);
  const eligiblePlans = getCommissionPlan(agentId).items.filter(
    ({ service, slabs }) =>
      services.includes(service) &&
      slabs.some(
        ({ kind, rate }) => kind === "commission" && (rate.type === "percent" || rate.amount > 0),
      ),
  );
  const eligibleServices = eligiblePlans.map(({ service }) => service);
  const rows = await sql<{ service: SlabService; amount: string; count: string }[]>`
    select service, amount, count(*) as count
    from transactions
    where agent_id = ${agentId} and service = any(${sql.array(eligibleServices)}::text[])
      and state = 'success' and amount > 0 and completed_at >= ${start} and completed_at < ${end}
    group by service, amount
  `;
  const items = eligiblePlans
    .map(({ service, slabs }) => {
      let earned = 0;
      let transactionCount = 0;
      for (const row of rows) {
        if (row.service !== service) continue;
        const commission = commissionFor(slabs, Number(row.amount));
        if (commission === 0) continue;
        earned += commission * Number(row.count);
        transactionCount += Number(row.count);
      }
      return { service, earned, transactionCount };
    })
    .filter(({ transactionCount }) => transactionCount > 0);
  return {
    from: query.from,
    to: query.to,
    earned: items.reduce((sum, item) => sum + item.earned, 0),
    items,
  };
}

type SlabService = CommissionPlan["items"][number]["service"];

export async function seedAgentReports(
  store: Pick<SimulatorStore, "create" | "sql">,
  agentId: string,
) {
  const now = new Date();
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    dateStyle: "short",
  }).format(now);
  const payments = [
    {
      service: "recharge",
      amount: 24_914,
      details: {
        kind: "prepaid",
        operatorCode: "AIRTEL",
        circleCode: "DL",
        number: "9000000001",
      },
    },
    {
      service: "recharge",
      amount: 14_912,
      details: {
        kind: "prepaid",
        operatorCode: "AIRTEL",
        circleCode: "DL",
        number: "9000000002",
      },
    },
    {
      service: "bbps",
      amount: 42_000,
      details: {
        billerId: "lake-water",
        params: { accountNumber: "9000000003" },
      },
    },
    {
      service: "bbps",
      amount: 49_400,
      details: {
        billerId: "lake-water",
        params: { accountNumber: "9000000004" },
      },
    },
  ] as const;
  for (const [index, payment] of payments.entries()) {
    const hash = createHash("sha256")
      .update(`agent-reports:${agentId}:${day}:${index}`)
      .digest("hex");
    const clientRef = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
    // Re-seeding the same day is a no-op; a fresh quote would change the request hash.
    const [seeded] = await store.sql`select 1 from transactions where client_ref = ${clientRef}`;
    if (seeded) continue;
    // BBPS payments need an accepted quote; the fee-free billers below the
    // payer threshold keep the seeded amounts equal to the bill amounts.
    const details =
      payment.service === "bbps"
        ? {
            ...payment.details,
            quoteRef: (
              await quoteBbpsPayment(store.sql, {
                ...payment.details,
                billAmount: payment.amount,
                agentId,
              })
            ).quoteRef,
          }
        : payment.details;
    const input = {
      ...payment,
      details,
      clientRef,
      agentId,
      deadline: new Date(now.getTime() + 30_000).toISOString(),
    } as CreateTransaction;
    const result = await store.create(input);
    if ("unavailable" in result)
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service unavailable", {
        reason: "SIM_AGENT_REPORTS_SEED_UNAVAILABLE",
      });
  }
}
