import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";
import { allowedBbpsAmount, validBbpsParams } from "../contract/bbps.js";
import {
  bbpsFetchSchema,
  bbpsQuoteSchema,
  type BbpsCoreQuoteRequest,
  type BbpsBiller,
  type BbpsBillersQuery,
  type BbpsFetchRequest,
  type CreateTransaction,
} from "../contract/schemas.js";
import type { z } from "zod";
import type {
  bbpsComplaintsQuerySchema,
  bbpsRaiseComplaintRequestSchema,
} from "../contract/schemas.js";

export const bbpsCategories = {
  items: [
    { code: "electricity", name: "Electricity" },
    { code: "water", name: "Water" },
    { code: "gas", name: "Gas" },
    { code: "broadband", name: "Broadband" },
    { code: "credit_card", name: "Credit card" },
  ],
};

const account = {
  name: "accountNumber",
  label: "Account number",
  regex: "[0-9]{8,12}",
  required: true,
  maxLength: 12,
};
const makeBiller = (
  id: string,
  name: string,
  category: string,
  amountRule: BbpsBiller["amountRule"],
  fetchRequired = true,
  params: BbpsBiller["params"] = [account],
): BbpsBiller => ({ id, name, category, fetchRequired, amountRule, params });
const billers = [
  makeBiller("cedar-power", "Cedar Power", "electricity", "exact"),
  makeBiller("harbour-electric", "Harbour Electric", "electricity", "partial", true, [
    account,
    {
      name: "division",
      label: "Division code",
      regex: "[A-Z0-9]{6}",
      required: true,
      maxLength: 6,
      options: [
        { key: "DIV123", value: "Division 123 (North)" },
        { key: "DIV456", value: "Division 456 (South)" },
      ],
    },
  ]),
  makeBiller("meadow-energy", "Meadow Energy", "electricity", "any", false),
  makeBiller("fern-electric", "Fern Electric", "electricity", "exact"),
  makeBiller("summit-electric", "Summit Electric", "electricity", "partial"),
  makeBiller("linden-water", "Linden Water", "water", "partial"),
  makeBiller("creek-water", "Creek Water", "water", "exact"),
  makeBiller("lake-water", "Lake Water", "water", "any", false),
  makeBiller("orchard-gas", "Orchard Gas", "gas", "exact"),
  makeBiller("maple-gas", "Maple Gas", "gas", "partial"),
  makeBiller("spruce-fibre", "Spruce Fibre", "broadband", "any", false),
  makeBiller("ridge-broadband", "Ridge Broadband", "broadband", "any"),
  makeBiller("cedar-card", "Cedar Card", "credit_card", "partial", true, [
    { ...account, label: "Card account reference" },
  ]),
];

export function listBbpsBillers({ category, q, cursor }: BbpsBillersQuery) {
  const term = q?.toLowerCase();
  const matches = billers.filter(
    (biller) =>
      (!category || biller.category === category) &&
      (!term || biller.name.toLowerCase().includes(term) || biller.id.includes(term)),
  );
  // Resolve exact IDs before substring hits, including on the first page.
  matches.sort((a, b) => Number(b.id === term) - Number(a.id === term));
  const offset = cursor === undefined ? 0 : matches.findIndex(({ id }) => id === cursor) + 1;
  if (cursor !== undefined && offset === 0)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid biller cursor", {
      reason: "SIM_BBPS_BILLER_CURSOR_UNKNOWN",
    });
  const items = matches.slice(offset, offset + 4);
  return { items, nextCursor: offset + items.length < matches.length ? items.at(-1)!.id : null };
}

export async function fetchBbpsBill(sql: postgres.Sql, input: BbpsFetchRequest) {
  const biller = billers.find(({ id }) => id === input.billerId);
  if (!biller?.fetchRequired || !validBbpsParams(biller, input.params))
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid biller or account details", {
      reason: "SIM_BBPS_FETCH_BILLER_OR_PARAMETERS_INVALID",
    });
  const accountNumber = input.params.accountNumber!;
  if (accountNumber.endsWith("0000"))
    throw new ApplicationError(404, "BILL_NOT_FOUND", "Bill not found", {
      reason: "SIM_BBPS_FETCH_ACCOUNT_HAS_NO_BILL",
    });
  const now = Date.now();
  const expiry = new Date(accountNumber.endsWith("9999") ? now - 1000 : now + 5 * 60_000);
  const bill = {
    fetchRef: randomUUID(),
    customerName: "Asha Rao",
    billNumber: `BILL-${accountNumber.slice(-4)}`,
    billDate: new Date(now).toISOString().slice(0, 10),
    dueDate: new Date(now + 7 * 86_400_000).toISOString().slice(0, 10),
    amount: 48_600,
    ...(biller.amountRule !== "exact" && {
      minAmount: 1_000,
      maxAmount: biller.amountRule === "partial" ? 48_600 : 100_000,
    }),
    ...(biller.category === "credit_card" && {
      card: { last4: accountNumber.slice(-4), network: "visa" as const },
    }),
    expiresAt: expiry.toISOString(),
  };
  await sql`delete from bbps_fetches where expires_at <= now()`;
  if (expiry.getTime() > now)
    await sql`insert into bbps_fetches (ref, request_hash, bill, expires_at) values (${bill.fetchRef}, ${requestHash(input)}, ${sql.json(bill)}, ${expiry})`;
  return bill;
}

const categoryFees: Record<string, number> = {
  electricity: 500,
  water: 0,
  gas: 200,
  broadband: 0,
  credit_card: 1_000,
};
const payerThreshold = 50_000;

export async function quoteBbpsPayment(sql: postgres.Sql, input: BbpsCoreQuoteRequest) {
  const { billerId, params, fetchRef, billAmount, agentId } = input;
  const biller = billers.find(({ id }) => id === billerId);
  if (!biller || !validBbpsParams(biller, params))
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid biller or account details", {
      reason: "SIM_BBPS_QUOTE_BILLER_OR_PARAMETERS_INVALID",
    });

  const [row] = fetchRef
    ? await sql`select bill from bbps_fetches where ref=${fetchRef} and request_hash=${requestHash({ billerId, params })} and expires_at > now()`
    : [];
  const bill = row ? bbpsFetchSchema.parse(row.bill) : undefined;
  if ((fetchRef && !bill) || !allowedBbpsAmount(biller, billAmount, bill))
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Fetch the current bill and check the amount",
      { reason: "SIM_BBPS_QUOTE_FETCH_OR_AMOUNT_INVALID" },
    );

  const payerRequired = billAmount >= payerThreshold;
  const baseFee = categoryFees[biller.category] ?? 0;
  const fee = biller.category === "electricity" && payerRequired ? baseFee + 200 : baseFee;
  const total = billAmount + fee;
  if (total > 100_000_000)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Total exceeds the BBPS payment limit", {
      reason: "SIM_BBPS_QUOTE_TOTAL_ABOVE_LIMIT",
    });
  const expiry = new Date(
    Math.min(Date.now() + 5 * 60_000, bill ? Date.parse(bill.expiresAt) : Infinity),
  );
  const quote = {
    quoteRef: randomUUID(),
    billAmount,
    fee,
    total,
    payerRequired,
    expiresAt: expiry.toISOString(),
  };
  await sql`insert into bbps_quotes (ref, request_hash, quote, expires_at) values (${quote.quoteRef}, ${requestHash({ agentId, billerId, params, fetchRef })}, ${sql.json(quote)}, ${expiry})`;
  return quote;
}

export async function acceptedBbpsQuote(
  sql: postgres.TransactionSql,
  { agentId, details, amount }: Extract<CreateTransaction, { service: "bbps" }>,
) {
  const { billerId, params, fetchRef, quoteRef, payer } = details;
  if (!quoteRef) return;
  const [row] =
    await sql`select quote from bbps_quotes where ref=${quoteRef} and request_hash=${requestHash({ agentId, billerId, params, fetchRef })} and expires_at > now()`;
  if (!row) return;
  const quote = bbpsQuoteSchema.parse(row.quote);
  if (amount !== quote.total || Boolean(payer) !== quote.payerRequired) return;
  return quote;
}

const BBPS_CONSENT_TEXT =
  "I confirm that I am authorized to collect and submit Bharat Bill Payment System (BBPS) bill payments on behalf of customers and agree to BBPS operating guidelines.";

const complaintReasons = [
  { code: "TXN_NOT_CREDITED", label: "Amount debited but biller has not updated payment" },
  { code: "DUPLICATE_DEBIT", label: "Customer charged twice for the same bill" },
  { code: "WRONG_ACCOUNT", label: "Payment posted to an incorrect consumer account" },
  { code: "DELAYED_CONFIRMATION", label: "Confirmation pending beyond expected SLA" },
] as const;

export async function getBbpsConsent(sql: postgres.Sql, agentId: string) {
  const [row] = await sql`select accepted_at from bbps_consents where agent_id=${agentId}`;
  return {
    status: row ? ("accepted" as const) : ("pending" as const),
    message: BBPS_CONSENT_TEXT,
    acceptedAt: row ? (row.accepted_at as Date).toISOString() : null,
  };
}

export async function submitBbpsConsent(sql: postgres.Sql, agentId: string) {
  const now = new Date();
  await sql`insert into bbps_consents (agent_id, accepted_at) values (${agentId}, ${now})
    on conflict (agent_id) do update set accepted_at = excluded.accepted_at`;
  return {
    status: "accepted" as const,
    message: BBPS_CONSENT_TEXT,
    acceptedAt: now.toISOString(),
  };
}

export function listBbpsComplaintReasons() {
  return { items: [...complaintReasons] };
}

function viewComplaint(row: postgres.Row) {
  const reason = complaintReasons.find((r) => r.code === row.disposition);
  return {
    id: row.id as string,
    complaintRef: row.complaint_ref as string,
    transactionId: row.transaction_id as string,
    disposition: row.disposition as string,
    dispositionLabel: reason?.label ?? (row.disposition as string),
    description: row.description as string,
    status: row.status as "open" | "in_progress" | "resolved" | "rejected",
    resolution: (row.resolution as string | null) ?? null,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

export async function raiseBbpsComplaint(
  sql: postgres.Sql,
  agentId: string,
  input: z.infer<typeof bbpsRaiseComplaintRequestSchema>,
) {
  if (!complaintReasons.some((r) => r.code === input.disposition)) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid complaint disposition", {
      reason: "SIM_BBPS_COMPLAINT_DISPOSITION_UNKNOWN",
    });
  }
  const [txn] =
    await sql`select id, state from transactions where (id=${input.transactionId} or client_ref=${input.transactionId}) and agent_id=${agentId} and service='bbps'`;
  if (!txn) {
    throw new ApplicationError(404, "TRANSACTION_NOT_FOUND", "BBPS transaction not found", {
      reason: "SIM_BBPS_COMPLAINT_TRANSACTION_MISSING",
    });
  }
  if (txn.state !== "success") {
    throw new ApplicationError(
      409,
      "COMPLAINT_NOT_ALLOWED",
      "Complaints can only be raised for successful BBPS transactions",
      { reason: "SIM_BBPS_COMPLAINT_TRANSACTION_NOT_SUCCESSFUL" },
    );
  }
  const [existing] =
    await sql`select id from bbps_complaints where agent_id=${agentId} and transaction_id=${input.transactionId}`;
  if (existing) {
    throw new ApplicationError(
      409,
      "COMPLAINT_ALREADY_EXISTS",
      "A complaint has already been raised for this transaction",
      { reason: "SIM_BBPS_COMPLAINT_TRANSACTION_ALREADY_REPORTED" },
    );
  }
  const id = randomUUID();
  const complaintRef = `CMP-${id.slice(0, 8).toUpperCase()}`;
  const now = new Date();
  const [row] = await sql`insert into bbps_complaints
    (id, agent_id, complaint_ref, transaction_id, disposition, description, status, resolution, created_at, updated_at)
    values (${id}, ${agentId}, ${complaintRef}, ${input.transactionId}, ${input.disposition}, ${input.description}, 'open', null, ${now}, ${now})
    returning *`;
  return viewComplaint(row!);
}

export async function listBbpsComplaints(
  sql: postgres.Sql,
  agentId: string,
  query: z.output<typeof bbpsComplaintsQuerySchema>,
) {
  const { status, search, cursor, limit } = query;
  const [after] = cursor
    ? await sql`select created_at, id from bbps_complaints where agent_id=${agentId} and id=${cursor}`
    : [];
  if (cursor && !after) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid complaint cursor", {
      reason: "SIM_BBPS_COMPLAINT_CURSOR_UNKNOWN",
    });
  }
  const term = search ? `%${search.toLowerCase()}%` : null;
  const rows = await sql`select * from bbps_complaints where agent_id=${agentId}
    ${status ? sql`and status=${status}` : sql``}
    ${term ? sql`and (lower(complaint_ref) like ${term} or lower(description) like ${term} or transaction_id::text like ${term})` : sql``}
    ${after ? sql`and (created_at, id) < (${after.created_at}, ${after.id}::uuid)` : sql``}
    order by created_at desc, id desc limit ${limit + 1}`;
  const items = rows.slice(0, limit).map(viewComplaint);
  return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
}
