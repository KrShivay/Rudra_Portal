import type postgres from "postgres";
import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import type {
  pgReportDataSchema,
  pgReportQuerySchema,
  pgReportExportQuerySchema,
  pgStatsQuerySchema,
} from "../contract/pg.js";
import { defaultPgConfig } from "./pg-config.js";

type ReportQuery = z.output<typeof pgReportQuerySchema>;
type ExportQuery = z.output<typeof pgReportExportQuerySchema>;
type ReportAction = NonNullable<
  z.output<typeof pgReportDataSchema>["actions"]
>[number]["actions"][number];
type Column = [key: string, label: string];

const paymentColumns: Column[] = [
  ["id", "Transaction ID"],
  ["at", "Completed at (UTC)"],
  ["mobile", "Customer mobile"],
  ["category", "Category"],
  ["method", "Method"],
  ["amount", "Amount (INR)"],
  ["fee", "Fee (INR)"],
  ["settlementAmount", "Net amount (INR)"],
  ["providerRef", "Provider reference"],
];
const bankColumns: Column[] = [
  ["accountNumber", "Account number"],
  ["holderName", "Account holder"],
  ["bankName", "Bank"],
  ["ifsc", "IFSC"],
  ["accountType", "Account type"],
];
const settlementColumns: Column[] = [
  ["id", "Settlement ID"],
  ["at", "Completed at (UTC)"],
  ["amount", "Amount (INR)"],
  ["serviceFee", "Service fee (INR)"],
  ["gst", "GST (INR)"],
  ["debitAmount", "Wallet debit (INR)"],
  ...bankColumns,
];

type Report = {
  id: string;
  label: string;
  columns: Column[];
  searchFields?: Column[];
  source?:
    "settle_now" | "settle_later" | "settlement" | "ledger" | "credit" | "inter" | "intra" | "imps";
};
const reportDefinitions: Report[] = [
  {
    id: "settle-now",
    label: "Settle Now Report",
    columns: [...paymentColumns, ...bankColumns],
    searchFields: [
      ["mobile", "Customer mobile"],
      ["id", "Transaction ID"],
      ["providerRef", "Provider reference"],
    ],
    source: "settle_now",
  },
  {
    id: "ledger",
    label: "Ledger Report",
    source: "ledger",
    columns: [
      ["id", "Reference"],
      ["at", "Completed at (UTC)"],
      ["direction", "Direction"],
      ["amount", "Amount (INR)"],
    ],
  },
  {
    id: "settle-history",
    label: "Settle History",
    columns: settlementColumns,
    searchFields: [
      ["id", "Settlement ID"],
      ["accountNumber", "Account number"],
    ],
    source: "settlement",
  },
  {
    id: "payment-history",
    label: "Payment History",
    columns: paymentColumns,
    searchFields: [
      ["mobile", "Customer mobile"],
      ["id", "Transaction ID"],
      ["providerRef", "Provider reference"],
    ],
    source: "settle_later",
  },
  {
    id: "commission",
    label: "Commission Report",
    columns: [
      ["id", "Reference"],
      ["amount", "Commission (INR)"],
    ],
  },
  {
    id: "bill-payment",
    label: "Bill Payment",
    columns: [
      ["id", "Transaction ID"],
      ["amount", "Amount (INR)"],
    ],
  },
  {
    id: "credit-request",
    label: "Credit Request Report",
    source: "credit",
    columns: [
      ["id", "Request ID"],
      ["at", "Approved at (UTC)"],
      ["amount", "Amount (INR)"],
      ["utr", "Transaction reference"],
      ["depositDate", "Deposit date"],
    ],
  },
  {
    id: "inter-ft",
    label: "Inter FT",
    source: "inter",
    columns: [
      ["id", "Transfer ID"],
      ["at", "Completed at (UTC)"],
      ["mode", "Mode"],
      ["direction", "Direction"],
      ["amount", "Amount (INR)"],
      ["counterpartyName", "Counterparty"],
      ["counterpartyId", "Counterparty ID"],
      ["remaining", "Available to pull (INR)"],
      ["originalTransferId", "Original transfer ID"],
    ],
  },
  {
    id: "intra-ft",
    label: "Intra FT History",
    source: "intra",
    columns: [
      ["id", "Transfer ID"],
      ["at", "Completed at (UTC)"],
      ["direction", "Direction"],
      ["amount", "Entered amount (INR)"],
      ["fixedCharge", "Fixed charge (INR)"],
      ["customCharge", "Custom charge (INR)"],
      ["finalAmount", "Transferred (INR)"],
    ],
  },
  {
    id: "ecollect",
    label: "Ecollect Report",
    columns: [
      ["id", "Collection ID"],
      ["amount", "Amount (INR)"],
    ],
  },
  {
    id: "dmp",
    label: "DMP Report",
    source: "imps",
    searchFields: [
      ["id", "Transfer ID"],
      ["mobile", "Sender mobile"],
      ["service", "Service"],
    ],
    columns: [
      ["id", "Transfer ID"],
      ["at", "Completed at (UTC)"],
      ["service", "Service"],
      ["mobile", "Sender mobile"],
      ["amount", "Amount (INR)"],
      ["totalCharges", "Charges (INR)"],
      ["accountNumber", "Account number"],
      ["holderName", "Bank-verified name"],
      ["bankName", "Bank"],
      ["ifsc", "IFSC"],
    ],
  },
];

export function listPgReports() {
  return {
    items: reportDefinitions.map(({ id, label, searchFields }) => ({
      id,
      label,
      filters: [
        { name: "from", label: "From date", type: "date" as const, required: true },
        { name: "to", label: "To date", type: "date" as const, required: true },
        ...(searchFields
          ? [
              {
                name: "searchField",
                label: "Search by",
                type: "select" as const,
                required: false,
                options: searchFields.map(([value, label]) => ({ value, label })),
              },
              { name: "search", label: "Search value", type: "text" as const, required: false },
            ]
          : []),
      ],
    })),
  };
}

function definition(id: string, query: ExportQuery) {
  const report = reportDefinitions.find((report) => report.id === id);
  if (!report)
    throw new ApplicationError(404, "PG_REPORT_NOT_FOUND", "Report not found", {
      reason: "SIM_PG_REPORT_DEFINITION_UNKNOWN",
    });
  if (
    (query.search || query.searchField) &&
    (!query.search || !report.searchFields?.some(([field]) => field === query.searchField))
  )
    throw new ApplicationError(
      422,
      "PG_REPORT_SEARCH_INVALID",
      "Choose a report search field and value",
      { reason: "SIM_PG_REPORT_SEARCH_FIELD_OR_VALUE_INVALID" },
    );
  return report;
}

function reportSource(
  sql: postgres.Sql,
  agentId: string,
  source: NonNullable<Report["source"]>,
): ReturnType<postgres.Sql> {
  switch (source) {
    case "settle_now":
    case "settle_later":
      return sql`select id,completed_at as at,quote || coalesce(destination,'{}'::jsonb) ||
        jsonb_build_object('id',id,'mobile',customer_mobile,'providerRef',provider_ref) as cells
        from pg_payments where agent_id=${agentId} and status='success'
        and coalesce(mode,case when account_id is null then 'settle_later' else 'settle_now' end)=${source}`;
    case "settlement":
      return sql`select id,created_at as at,receipt as cells from pg_settlements where agent_id=${agentId}`;
    case "credit":
      return sql`select client_ref as id,completed_at as at,jsonb_build_object(
        'id',client_ref,'amount',amount,'utr',credit_utr,'depositDate',credit_deposit_date) as cells
        from transactions where agent_id=${agentId} and service='credit' and credit_wallet='pg' and state='success'`;
    case "imps":
      return sql`select id,created_at as at,receipt || (receipt->'beneficiary') ||
        jsonb_build_object('id',id) as cells from pg_transfer_writes
        where agent_id=${agentId} and operation='createPgImpsTransfer' and receipt->>'status'='success'`;
    case "intra":
      return sql`select id,created_at as at,receipt || jsonb_build_object(
        'direction',case when agent_id=${agentId} then 'Debit' else 'Credit' end) as cells
        from pg_transfer_writes where ${agentId} in (agent_id,counterparty_id)
        and operation='createPgIntraTransfer' and receipt->>'status'='success'`;
    case "inter":
      return sql`select w.id,w.created_at as at,w.receipt || jsonb_build_object(
        'counterpartyName',case when w.agent_id=${agentId} then w.receipt#>>'{counterparty,name}' end,
        'counterpartyId',case when w.agent_id=${agentId} then w.counterparty_id else w.agent_id end,
        'direction',case when (w.agent_id=${agentId})=(w.receipt->>'mode'='push') then 'Debit' else 'Credit' end,
        'remaining',case when w.agent_id=${agentId} and w.receipt->>'mode'='push'
          then (w.receipt->>'amount')::bigint-coalesce((
            select sum((p.receipt->>'amount')::bigint) from pg_transfer_writes p
            where p.agent_id=w.agent_id and p.operation='createPgInterTransfer'
            and p.receipt->>'originalTransferId'=w.id::text),0) end) as cells
        from pg_transfer_writes w where ${agentId} in (w.agent_id,w.counterparty_id)
        and w.operation='createPgInterTransfer' and w.receipt->>'status'='success'`;
    case "ledger":
      return sql`select id,completed_at as at,jsonb_build_object('id',id,'direction','Credit','amount',quote->'settlementAmount') as cells
        from pg_payments where agent_id=${agentId} and status='success' and mode='settle_later'
        union all select id,created_at,jsonb_build_object('id',id,'direction','Debit','amount',receipt->'debitAmount')
        from pg_settlements where agent_id=${agentId}
        union all select id,completed_at,jsonb_build_object('id',id,'direction','Credit','amount',amount)
        from pg_top_ups where agent_id=${agentId} and status='success'
        union all select id,at,cells || jsonb_build_object('direction','Credit')
        from (${reportSource(sql, agentId, "credit")}) approved
        union all select id,at,cells || jsonb_build_object('amount',cells->'finalAmount')
        from (${reportSource(sql, agentId, "intra")}) intra
        union all select id,at,cells from (${reportSource(sql, agentId, "inter")}) inter
        union all select id,created_at,jsonb_build_object('id',id,'direction','Debit','amount',case
          when operation='createPgImpsTransfer' then receipt->'debitAmount'
          else to_jsonb((receipt->>'totalCharges')::bigint) end)
        from pg_transfer_writes where agent_id=${agentId} and
          ((operation='createPgImpsTransfer' and receipt->>'status'='success')
          or (operation='verifyPgImpsBeneficiary' and (receipt->>'totalCharges')::bigint > 0))`;
  }
}

async function reportRows(
  sql: postgres.Sql,
  agentId: string,
  report: Report,
  query: ExportQuery,
  limit: number,
  cursor?: string,
) {
  if (!report.source) {
    if (cursor)
      throw new ApplicationError(422, "PG_REPORT_CURSOR_INVALID", "Invalid report cursor", {
        reason: "SIM_PG_REPORT_CURSOR_WITHOUT_SOURCE",
      });
    return [];
  }
  const origin = reportSource(sql, agentId, report.source);
  const queryRows = sql`select * from (${origin}) as report_source where at >= (${query.from}::date)::timestamp at time zone 'Asia/Kolkata'
    and at < ((${query.to}::date+1)::timestamp at time zone 'Asia/Kolkata')
    ${query.search ? sql`and lower(cells->>${query.searchField!}::text)=lower(${query.search})` : sql``}`;
  const [after] =
    cursor && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cursor)
      ? await sql`select at,id from (${queryRows}) as matching where id=${cursor}::uuid`
      : [];
  if (cursor && !after)
    throw new ApplicationError(422, "PG_REPORT_CURSOR_INVALID", "Invalid report cursor", {
      reason: "SIM_PG_REPORT_CURSOR_NOT_IN_RESULTS",
    });
  return sql`select * from (${queryRows}) as matching
    ${after ? sql`where (at,id)<(${after.at},${after.id}::uuid)` : sql``}
    order by at desc,id desc limit ${limit}`;
}

const monetary = new Set([
  "amount",
  "fee",
  "settlementAmount",
  "serviceFee",
  "gst",
  "debitAmount",
  "remaining",
  "fixedCharge",
  "customCharge",
  "finalAmount",
  "totalCharges",
]);

function renderRows({ columns }: Report, rows: readonly postgres.Row[]) {
  return [
    columns.map(([, label]) => label),
    ...rows.map((row) =>
      columns.map(([key]) => {
        if (key === "at") return row.at.toISOString() as string;
        const value: unknown = row.cells[key];
        if (typeof value === "number" && monetary.has(key)) return (value / 100).toFixed(2);
        return String(value ?? "");
      }),
    ),
  ];
}

export async function getPgReport(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  query: ReportQuery,
) {
  const report = definition(id, query);
  const matching = await reportRows(sql, agentId, report, query, query.limit + 1, query.cursor);
  const page = matching.slice(0, query.limit);
  const actions = page.flatMap((row, index) => {
    const at = (action: Omit<ReportAction, "reference">) => ({
      rowIndex: index + 1,
      actions: [{ ...action, reference: row.id as string }],
    });
    if (
      report.source === "settle_now" ||
      report.source === "settle_later" ||
      report.source === "credit"
    )
      return [at({ name: "details", label: "Details" })];
    if (report.source === "imps") return [at({ name: "invoice", label: "Invoice" })];
    if (report.source === "inter") {
      const { counterpartyId, remaining } = row.cells as Record<string, unknown>;
      if (typeof counterpartyId === "string" && typeof remaining === "number" && remaining > 0)
        return [
          at({
            name: "pull",
            label: "Pull funds",
            context: { counterpartyId, remainingPaise: remaining },
          }),
        ];
    }
    return [];
  });
  return {
    rows: renderRows(report, page),
    nextCursor: matching.length > query.limit ? (page.at(-1)!.id as string) : null,
    ...(actions.length > 0 && { actions }),
  };
}

export async function exportPgReport(
  sql: postgres.Sql,
  agentId: string,
  id: string,
  query: ExportQuery,
) {
  const report = definition(id, query);
  const exportLimit = 10_000;
  const matching = await reportRows(sql, agentId, report, query, exportLimit + 1);
  if (matching.length > exportLimit)
    throw new ApplicationError(422, "PG_REPORT_EXPORT_LIMIT", "Use a shorter report date range", {
      reason: "SIM_PG_REPORT_EXPORT_ROW_CAP_EXCEEDED",
    });
  const csvCell = (value: string) => {
    const formula = /^(?:\s*[=+@-]|[\t\r\n])/u.test(value);
    return '"' + (formula ? "'" : "") + value.replaceAll('"', '""') + '"';
  };
  return {
    csv:
      "\uFEFF" +
      renderRows(report, matching)
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n"),
  };
}

export async function getPgStats(
  sql: postgres.Sql,
  agentId: string,
  period: z.infer<typeof pgStatsQuerySchema>["period"],
  config = defaultPgConfig,
) {
  const [date] = await sql`select (now() at time zone 'Asia/Kolkata')::date::text as today,
    date_trunc('month',now() at time zone 'Asia/Kolkata')::date::text as month_start`;
  const to = date!.today as string;
  const from = period === "monthly" ? (date!.month_start as string) : to;
  const rows = await sql`select quote->>'category' as category, count(*) as count,
    sum((quote->>'amount')::bigint) as amount, sum((quote->>'fee')::bigint) as fee,
    sum((quote->>'settlementAmount')::bigint) as net
    from pg_payments where agent_id=${agentId} and status='success'
    and completed_at >= (${from}::date)::timestamp at time zone 'Asia/Kolkata'
    and completed_at < ((${to}::date+1)::timestamp at time zone 'Asia/Kolkata')
    group by quote->>'category'`;
  return {
    period,
    from,
    to,
    totals: config.categories.map(({ id }) => {
      const row = rows.find((row) => row.category === id);
      return {
        category: id,
        count: Number(row?.count ?? 0),
        amount: Number(row?.amount ?? 0),
        fee: Number(row?.fee ?? 0),
        settlementAmount: Number(row?.net ?? 0),
      };
    }),
  };
}
