import { and, asc, count, desc, eq, gte, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import {
  aepsReceipts,
  bbpsReceipts,
  creditAccounts,
  creditRequests,
  dmtReceipts,
  rechargeReceipts,
  settlementReceipts,
  transactions,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import { unseal } from "../../platform/sealed.js";
import { decodeReportCursor, encodeReportCursor, reportDateRange } from "./pagination.js";
import {
  reportRowSchema,
  reportExportRowCap,
  type ReportCounts,
  type ReportQuery,
  type ReportRow,
} from "./types.js";

type Keyring = Pick<
  ReturnType<typeof createKeyring>,
  "decrypt" | "encrypt" | "reportReferenceHashes"
>;
type ReportReader = Pick<Database["db"], "select">;
type Query = Omit<ReportQuery, "limit"> & { limit: number; exporting?: boolean };
type TransactionQuery = Omit<Query, "service"> & {
  service: Exclude<ReportQuery["service"], "credit">;
};

const bbpsParamsSchema = z.record(z.string(), z.string());

const emptyCounts = (): ReportCounts => ({ pending: 0, success: 0, failed: 0, reversed: 0 });

function rangeWhere(
  table: typeof transactions | typeof creditRequests,
  agentId: string,
  query: Query,
) {
  const { from, until } = reportDateRange(query.from, query.to);
  return and(
    eq(table.agentId, agentId),
    gte(table.createdAt, from),
    lt(table.createdAt, until),
    query.state ? eq(table.state, query.state) : undefined,
  );
}

function referenceMatch(column: AnyPgColumn | SQL, search: string) {
  return sql`strpos(lower(${column}), lower(${search})) > 0`;
}

function transactionSearch(query: TransactionQuery, agentId: string, keyring: Keyring) {
  const search = query.search;
  if (!search) return;
  const receipt = {
    bbps: bbpsReceipts,
    bc: dmtReceipts,
    settlement: settlementReceipts,
    recharge: undefined,
    aeps: undefined,
  }[query.service];
  let receiptMatch: SQL | undefined;
  if (receipt) {
    const namedReference =
      "billNumber" in receipt
        ? referenceMatch(receipt.billNumber, search)
        : "utr" in receipt
          ? referenceMatch(receipt.utr, search)
          : undefined;
    const sealedReference =
      "verificationRefHash" in receipt
        ? inArray(receipt.verificationRefHash, keyring.reportReferenceHashes(agentId, search))
        : undefined;
    receiptMatch = sql`exists (
      select 1 from ${receipt} where ${receipt.transactionId} = ${transactions.id}
      and ${or(namedReference, sealedReference)}
    )`;
  }
  return or(
    referenceMatch(sql`${transactions.id}::text`, search),
    referenceMatch(transactions.partnerRef, search),
    receiptMatch,
  );
}

// PostgreSQL timestamps can be more precise than the JavaScript Date in the view.
const cursorTimestamp = (column: AnyPgColumn) =>
  sql<string>`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

function reportOrder(
  query: Query,
  table: typeof transactions | typeof creditRequests,
  amount: AnyPgColumn | SQL = table.amount,
) {
  const sort = query.sort ?? "date";
  const direction = query.direction ?? "desc";
  const key = { date: table.createdAt, amount, status: table.state }[sort];
  const cast = { date: sql`timestamptz`, amount: sql`bigint`, status: sql`text` }[sort];
  const order = direction === "asc" ? asc : desc;
  const compare = direction === "asc" ? sql`>` : sql`<`;
  const cursor =
    query.cursor === undefined ? undefined : decodeReportCursor(query.cursor, sort, direction);
  return {
    orderBy: [order(key), order(table.id)],
    value: sort === "date" ? cursorTimestamp(table.createdAt) : sql<string>`(${key})::text`,
    after:
      cursor && sql`(${key}, ${table.id}) ${compare} (${cursor[0]}::${cast}, ${cursor[1]}::uuid)`,
    encode: (value: string, id: string) => encodeReportCursor(value, id, sort, direction),
  };
}

function reportPage<Row extends { id: string; cursorAt: string }>(
  { service, limit, exporting }: Query,
  rows: Row[],
  view: (row: Row) => ReportRow,
  encode: ReturnType<typeof reportOrder>["encode"],
) {
  if (exporting && rows.length > limit)
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Narrow the report to ${reportExportRowCap} rows or fewer to export CSV`,
    );
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    service,
    items: page.map(view),
    nextCursor: rows.length > limit && last ? encode(last.cursorAt, last.id) : null,
  };
}

async function countByState(
  db: ReportReader,
  table: typeof transactions | typeof creditRequests,
  where: SQL | undefined,
) {
  const rows = await db
    .select({ state: table.state, count: count() })
    .from(table)
    .where(where)
    .groupBy(table.state);
  const counts = emptyCounts();
  for (const row of rows) {
    if (Object.hasOwn(counts, row.state)) counts[row.state as keyof ReportCounts] = row.count;
  }
  return counts;
}

async function listCreditReport(db: ReportReader, agentId: string, query: Query) {
  const base = rangeWhere(creditRequests, agentId, query);
  const order = reportOrder(query, creditRequests);
  if (query.state === "reversed")
    return { service: query.service, items: [], nextCursor: null, counts: emptyCounts() };
  const { id, amount, state, reasonCode, createdAt, decidedAt, mode, utr, depositDate, accountId } =
    creditRequests;
  const { bankName, accountLast4 } = creditAccounts;
  const where = and(
    base,
    query.search
      ? or(referenceMatch(sql`${id}::text`, query.search), referenceMatch(utr, query.search))
      : undefined,
  );
  const counts = query.exporting ? emptyCounts() : await countByState(db, creditRequests, where);
  const rows = await db
    .select({
      id,
      amount,
      state,
      reasonCode,
      createdAt,
      decidedAt,
      mode,
      utr,
      depositDate,
      bankName,
      accountLast4,
      cursorAt: order.value,
    })
    .from(creditRequests)
    .innerJoin(creditAccounts, eq(accountId, creditAccounts.id))
    .where(and(where, order.after))
    .orderBy(...order.orderBy)
    .limit(query.limit + 1);
  return {
    counts,
    ...reportPage(
      query,
      rows,
      (row) => ({
        id: row.id,
        service: "credit",
        createdAt: row.createdAt.toISOString(),
        completedAt: row.decidedAt?.toISOString() ?? null,
        amount: row.amount,
        total: row.amount,
        state: row.state,
        reasonCode: row.reasonCode,
        reference: null,
        companyAccount: `${row.bankName} ••${row.accountLast4}`,
        mode: row.mode,
        utr: row.utr,
        depositDate: row.depositDate,
        decidedAt: row.decidedAt?.toISOString() ?? null,
      }),
      order.encode,
    ),
  };
}

async function listTransactionReport(
  db: ReportReader,
  keyring: Keyring,
  agentId: string,
  query: TransactionQuery,
) {
  const { id, service, amount, state, reasonCode, partnerRef, createdAt, completedAt } =
    transactions;
  const where = and(
    rangeWhere(transactions, agentId, query),
    eq(service, query.service),
    transactionSearch(query, agentId, keyring),
  );
  const sortAmount =
    query.service === "bc"
      ? sql`case when ${dmtReceipts.kind} = 'transfer' then ${amount} - ${dmtReceipts.fee}
      when ${dmtReceipts.transactionId} is not null then 0 else ${amount} end`
      : query.service === "settlement"
        ? sql`coalesce(${settlementReceipts.amount}, ${amount})`
        : amount;
  const order = reportOrder(query, transactions, sortAmount);
  const counts = query.exporting ? emptyCounts() : await countByState(db, transactions, where);
  const columns = {
    id,
    amount,
    state,
    reasonCode,
    partnerRef,
    createdAt,
    completedAt,
    cursorAt: order.value,
  };
  const selectPage = <Receipt extends Record<string, AnyPgColumn>>(receipt: Receipt) =>
    db
      .select({ ...columns, receipt })
      .from(transactions)
      .where(and(where, order.after))
      .orderBy(...order.orderBy)
      .limit(query.limit + 1);
  const common = (
    row: Pick<typeof transactions.$inferSelect, keyof Omit<typeof columns, "cursorAt">>,
  ): ReportRow => ({
    id: row.id,
    service: query.service,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    amount: row.amount,
    total: row.amount,
    state: row.state as ReportRow["state"],
    reasonCode: row.reasonCode,
    reference: row.partnerRef,
  });

  function page<Row extends { id: string; cursorAt: string }>(
    rows: Row[],
    view: (row: Row) => ReportRow,
  ) {
    return { counts, ...reportPage(query, rows, view, order.encode) };
  }

  switch (query.service) {
    case "recharge": {
      const { transactionId, kind, operatorName, circleName, numberLast4, numberEnc } =
        rechargeReceipts;
      const rows = await selectPage({
        transactionId,
        kind,
        operatorName,
        circleName,
        numberLast4,
        numberEnc,
      }).leftJoin(rechargeReceipts, eq(id, transactionId));
      return page(rows, ({ receipt, ...row }) => ({
        ...common(row),
        ...(receipt && {
          kind: reportRowSchema.shape.kind.parse(receipt.kind),
          operator: receipt.operatorName,
          circle: receipt.circleName,
          number:
            receipt.numberEnc === null
              ? `••••${receipt.numberLast4}`
              : unseal(keyring, receipt.numberEnc),
        }),
      }));
    }
    case "bbps": {
      const {
        transactionId,
        billerName,
        category,
        paramsMasked,
        paramsEnc,
        customerName,
        billNumber,
      } = bbpsReceipts;
      const rows = await selectPage({
        transactionId,
        billerName,
        category,
        paramsMasked,
        paramsEnc,
        customerName,
        billNumber,
      }).leftJoin(bbpsReceipts, eq(id, transactionId));
      return page(rows, ({ receipt, ...row }) => ({
        ...common(row),
        ...(receipt && {
          biller: receipt.billerName,
          category: receipt.category,
          customerName: receipt.customerName,
          billNumber: receipt.billNumber,
          account:
            Object.values(
              receipt.paramsEnc === null
                ? receipt.paramsMasked
                : bbpsParamsSchema.parse(JSON.parse(unseal(keyring, receipt.paramsEnc))),
            )[0] ?? null,
        }),
      }));
    }
    case "bc": {
      const {
        transactionId,
        kind,
        senderMobileEnc,
        beneficiaryName,
        bankName,
        accountNumberEnc,
        ifsc,
        mode,
        fee,
      } = dmtReceipts;
      const rows = await selectPage({
        transactionId,
        kind,
        senderMobileEnc,
        beneficiaryName,
        bankName,
        accountNumberEnc,
        ifsc,
        mode,
        fee,
      }).leftJoin(dmtReceipts, eq(id, transactionId));
      return page(rows, ({ receipt, ...row }) => ({
        ...common(row),
        ...(receipt && {
          kind: reportRowSchema.shape.kind.parse(receipt.kind),
          amount: receipt.kind === "transfer" ? row.amount - receipt.fee : 0,
          fee: receipt.fee,
          senderMobile: unseal(keyring, receipt.senderMobileEnc),
          senderName: null,
          beneficiaryName: receipt.beneficiaryName,
          bankName: receipt.bankName,
          accountNumber: unseal(keyring, receipt.accountNumberEnc),
          ifsc: receipt.ifsc,
          mode: reportRowSchema.shape.mode.parse(receipt.mode),
        }),
      }));
    }
    case "settlement": {
      const {
        transactionId,
        kind,
        bankName,
        holderName,
        accountNumberEnc,
        ifsc,
        mode,
        amount,
        fee,
        gst,
        utr,
      } = settlementReceipts;
      const rows = await selectPage({
        transactionId,
        kind,
        bankName,
        holderName,
        accountNumberEnc,
        ifsc,
        mode,
        amount,
        fee,
        gst,
        utr,
      }).leftJoin(settlementReceipts, eq(id, transactionId));
      return page(rows, ({ receipt, ...row }) => ({
        ...common(row),
        ...(receipt && {
          kind: receipt.kind,
          accountNumber: unseal(keyring, receipt.accountNumberEnc),
          bankName: receipt.bankName,
          holderName: receipt.holderName,
          ifsc: receipt.ifsc,
          mode: receipt.mode,
          amount: receipt.amount,
          fee: receipt.fee,
          gst: receipt.gst,
          utr: receipt.utr ?? row.partnerRef,
        }),
      }));
    }
    case "aeps": {
      const { transactionId, kind, iin, bankName, customerMobileEnc } = aepsReceipts;
      const rows = await selectPage({
        transactionId,
        kind,
        iin,
        bankName,
        customerMobileEnc,
      }).leftJoin(aepsReceipts, eq(id, transactionId));
      return page(rows, ({ receipt, ...row }) => ({
        ...common(row),
        ...(receipt && {
          kind: reportRowSchema.shape.kind.parse(receipt.kind),
          bankName: receipt.bankName,
          iin: receipt.iin,
          customerMobile: unseal(keyring, receipt.customerMobileEnc),
        }),
      }));
    }
  }
}

function readReport(
  db: ReportReader,
  keyring: Keyring,
  agentId: string,
  { service, ...query }: Query,
) {
  return service === "credit"
    ? listCreditReport(db, agentId, { service, ...query })
    : listTransactionReport(db, keyring, agentId, { service, ...query });
}

export function listReport(
  db: Database["db"],
  keyring: Keyring,
  agentId: string,
  query: ReportQuery,
) {
  // Counts and rows must see the same state even if a transaction completes mid-request.
  return db.transaction((tx) => readReport(tx, keyring, agentId, query), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

export async function exportReport(
  db: Database["db"],
  keyring: Keyring,
  agentId: string,
  query: Omit<ReportQuery, "limit" | "cursor">,
) {
  const page = await readReport(db, keyring, agentId, {
    ...query,
    limit: reportExportRowCap,
    exporting: true,
  });
  return page.items;
}
