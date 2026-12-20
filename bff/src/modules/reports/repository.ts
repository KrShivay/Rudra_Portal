import { moneyParitySchema } from "../transactions/types.js";
import { and, asc, count, desc, eq, gte, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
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
  reportExportRowCap,
  reportRowSchema,
  reportServiceFilters,
  type ReportCounts,
  type ReportFilter,
  type ReportQuery,
  type ReportRow,
  type ReportService,
} from "./types.js";

export type ReportCoreClient = Pick<
  CoreClient,
  | "listUpiCollections"
  | "listPgPayments"
  | "listLicPayments"
  | "listCmsPayments"
  | "listNetworkTransfers"
> &
  Partial<Pick<CoreClient, "listDynamicQr">>;

type Keyring = Pick<
  ReturnType<typeof createKeyring>,
  "decrypt" | "encrypt" | "reportReferenceHashes"
>;
type ReportReader = Pick<Database["db"], "select"> &
  Partial<Pick<Database["db"], "selectDistinct">>;
type Query = Omit<ReportQuery, "limit"> & { limit: number; exporting?: boolean };
type DbTransactionService = "recharge" | "bbps" | "bc" | "settlement" | "aeps";
type CoreReportService = "upi" | "pg" | "insurance" | "cms" | "network";
type TransactionQuery = Omit<Query, "service"> & { service: DbTransactionService };
type CoreQuery = Omit<Query, "service"> & { service: CoreReportService };

const bbpsParamsSchema = z.record(z.string(), z.string());
const corePageLimit = 100;
const maxCorePages = 100;

const emptyCounts = (): ReportCounts => ({ success: 0 });

function formatOptionLabel(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .split(" ")
    .map((word) => (word === word.toUpperCase() ? word : word.toLowerCase()))
    .join(" ")
    .replace(/^./, (initial) => initial.toUpperCase());
}

function staticFilters(
  service: ReportService,
  dynamic: Partial<Record<ReportFilter["key"], ReportFilter["options"]>> = {},
): ReportFilter[] {
  const defs = reportServiceFilters[service] ?? [];
  const filters: ReportFilter[] = [];
  for (const def of defs) {
    const options = def.options ? [...def.options] : (dynamic[def.key] ?? []);
    if (options.length > 0) filters.push({ key: def.key, label: def.label, options });
  }
  return filters;
}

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
    eq(table.state, "success"),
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

function receiptFilter(query: TransactionQuery) {
  if (query.service === "recharge" && query.kind) {
    return sql`exists (
      select 1 from ${rechargeReceipts}
      where ${rechargeReceipts.transactionId} = ${transactions.id}
      and ${rechargeReceipts.kind} = ${query.kind}
    )`;
  }
  if (query.service === "aeps" && query.kind) {
    return sql`exists (
      select 1 from ${aepsReceipts}
      where ${aepsReceipts.transactionId} = ${transactions.id}
      and ${aepsReceipts.kind} = ${query.kind}
    )`;
  }
  if (query.service === "bbps" && query.category) {
    return sql`exists (
      select 1 from ${bbpsReceipts}
      where ${bbpsReceipts.transactionId} = ${transactions.id}
      and ${bbpsReceipts.category} = ${query.category}
    )`;
  }
  return undefined;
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
  const key = { date: table.createdAt, amount }[sort];
  const cast = { date: sql`timestamptz`, amount: sql`bigint` }[sort];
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
      { reason: "REPORTS_SOURCE_EXPORT_ROW_LIMIT_EXCEEDED" },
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
  const [row] = await db.select({ count: count() }).from(table).where(where);
  return { success: row?.count ?? 0 };
}

async function bbpsCategoryOptions(db: ReportReader, agentId: string, query: TransactionQuery) {
  if (query.exporting || typeof db.selectDistinct !== "function") return [];
  const range = rangeWhere(transactions, agentId, query);
  const rows = await db
    .selectDistinct({ category: bbpsReceipts.category })
    .from(transactions)
    .innerJoin(bbpsReceipts, eq(transactions.id, bbpsReceipts.transactionId))
    .where(and(range, eq(transactions.service, "bbps")))
    .orderBy(asc(bbpsReceipts.category));
  return rows.map(({ category }) => ({ value: category, label: formatOptionLabel(category) }));
}

async function listCreditReport(db: ReportReader, agentId: string, query: Query) {
  const base = rangeWhere(creditRequests, agentId, query);
  const order = reportOrder(query, creditRequests);
  const filters = query.exporting ? undefined : staticFilters("credit");
  const { id, amount, state, reasonCode, createdAt, decidedAt, mode, utr, depositDate, accountId } =
    creditRequests;
  const { bankName, accountLast4 } = creditAccounts;
  const where = and(
    base,
    query.mode ? eq(mode, query.mode) : undefined,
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
    ...(filters && { filters }),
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
  const {
    id,
    service,
    amount,
    state,
    reasonCode,
    partnerRef,
    createdAt,
    completedAt,
    moneyParity,
  } = transactions;
  const successfulPrincipal = sql`(select sum((chunk->>'amount')::bigint)
    from jsonb_array_elements(${moneyParity}->'dmtChunks') chunk where chunk->>'state' = 'success')`;
  const where = and(
    rangeWhere(transactions, agentId, query),
    eq(service, query.service),
    receiptFilter(query),
    transactionSearch(query, agentId, keyring),
  );
  const sortAmount =
    query.service === "bc"
      ? sql`coalesce(${successfulPrincipal}, case when ${dmtReceipts.kind} = 'transfer'
        then ${amount} - ${dmtReceipts.fee} when ${dmtReceipts.transactionId} is not null then 0 else ${amount} end)`
      : query.service === "settlement"
        ? sql`coalesce(${settlementReceipts.amount}, ${amount})`
        : query.service === "bbps"
          ? sql`coalesce((${bbpsReceipts.paymentSummary}->>'billAmount')::bigint, ${amount})`
          : amount;
  const order = reportOrder(query, transactions, sortAmount);
  const counts = query.exporting ? emptyCounts() : await countByState(db, transactions, where);
  const filters = query.exporting
    ? undefined
    : query.service === "bbps"
      ? staticFilters("bbps", { category: await bbpsCategoryOptions(db, agentId, query) })
      : staticFilters(query.service);
  const columns = {
    id,
    amount,
    state,
    reasonCode,
    partnerRef,
    createdAt,
    completedAt,
    cursorAt: order.value,
    moneyParity,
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
    return { counts, ...(filters && { filters }), ...reportPage(query, rows, view, order.encode) };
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
        paymentSummary,
      } = bbpsReceipts;
      const rows = await selectPage({
        transactionId,
        billerName,
        category,
        paramsMasked,
        paramsEnc,
        customerName,
        billNumber,
        paymentSummary,
      }).leftJoin(bbpsReceipts, eq(id, transactionId));
      return page(rows, ({ receipt, ...row }) => ({
        ...common(row),
        ...(receipt && {
          biller: receipt.billerName,
          category: receipt.category,
          customerName: receipt.customerName,
          billNumber: receipt.billNumber,
          ...(receipt.paymentSummary && {
            amount: receipt.paymentSummary.billAmount,
            fee: receipt.paymentSummary.fee,
            cardLast4: receipt.paymentSummary.card?.last4,
            cardNetwork: receipt.paymentSummary.card?.network,
          }),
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
      return page(rows, ({ receipt, ...row }) => {
        const chunks = moneyParitySchema.safeParse(row.moneyParity).data?.dmtChunks;
        const paid = chunks?.filter((chunk) => chunk.state === "success");
        const amount = paid?.reduce((total, chunk) => total + chunk.amount, 0);
        const fee = paid?.reduce((total, chunk) => total + chunk.fee, 0);
        return {
          ...common(row),
          ...(amount !== undefined && fee !== undefined && { total: amount + fee }),
          ...(receipt && {
            kind: reportRowSchema.shape.kind.parse(receipt.kind),
            amount: amount ?? (receipt.kind === "transfer" ? row.amount - receipt.fee : 0),
            fee: fee ?? receipt.fee,
            senderMobile: unseal(keyring, receipt.senderMobileEnc),
            senderName: null,
            beneficiaryName: receipt.beneficiaryName,
            bankName: receipt.bankName,
            accountNumber: unseal(keyring, receipt.accountNumberEnc),
            ifsc: receipt.ifsc,
            mode: reportRowSchema.shape.mode.parse(receipt.mode),
          }),
        };
      });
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

async function callCoreReport<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof CoreProblemError && error.status === 422)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid report filters or cursor", {
        reason: "REPORTS_CORE_FILTER_OR_CURSOR_REJECTED",
      });
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service unavailable", {
        reason: "CORE_REPORT_CALL_UNAVAILABLE",
      });
    throw error;
  }
}

async function collectCorePages<T>(
  fetchPage: (cursor?: string) => Promise<{ items: T[]; nextCursor: string | null }>,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxCorePages; page++) {
    const result = await callCoreReport(() => fetchPage(cursor));
    items.push(...result.items);
    if (!result.nextCursor || result.nextCursor === cursor) break;
    cursor = result.nextCursor;
  }
  return items;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function rowSortValue(row: ReportRow, sort: "date" | "amount"): string {
  if (sort === "amount") return String(row.amount);
  return new Date(row.createdAt).toISOString();
}

function compareCoreRows(
  a: { createdAt: string; amount: number; id: string },
  b: { createdAt: string; amount: number; id: string },
  sort: "date" | "amount",
  direction: "asc" | "desc",
) {
  let primary = 0;
  if (sort === "date") {
    primary =
      Date.parse(a.createdAt) - Date.parse(b.createdAt) || compareText(a.createdAt, b.createdAt);
  } else {
    primary = a.amount - b.amount;
  }
  const cmp = primary || compareText(a.id, b.id);
  return direction === "asc" ? cmp : -cmp;
}

function mapUpiState(
  status:
    "pending" | "success" | "failed" | "expired" | "cancelled" | "late_refunded" | "late_credited",
): ReportRow["state"] {
  if (status === "pending") return "pending";
  if (status === "success" || status === "late_credited") return "success";
  if (status === "late_refunded") return "reversed";
  return "failed";
}

function mapPgState(status: "pending" | "success" | "failed" | "expired"): ReportRow["state"] {
  if (status === "pending") return "pending";
  if (status === "success") return "success";
  return "failed";
}

function matchesSearch(row: ReportRow, search?: string) {
  if (!search) return true;
  const term = search.toLowerCase();
  const candidates = [
    row.id,
    row.reference,
    row.billNumber,
    row.policyNumber,
    row.utr,
    row.account,
    row.counterpartyId,
    row.counterpartyMobile,
  ];
  return candidates.some(
    (value) => typeof value === "string" && value.toLowerCase().includes(term),
  );
}

async function listCoreReport(
  core: ReportCoreClient,
  agentId: string,
  query: CoreQuery,
  context: CoreCallContext,
) {
  reportDateRange(query.from, query.to);
  const sort = query.sort ?? "date";
  const direction = query.direction ?? "desc";
  const cursor =
    query.cursor === undefined ? undefined : decodeReportCursor(query.cursor, sort, direction);

  let mapped: ReportRow[];
  let dynamicFilters: Partial<Record<ReportFilter["key"], ReportFilter["options"]>> = {};

  switch (query.service) {
    case "upi": {
      const dates = { from: query.from, to: query.to, limit: corePageLimit };
      const [cash, dynamic] = await Promise.all([
        collectCorePages((c) => core.listUpiCollections(agentId, { ...dates, cursor: c }, context)),
        core.listDynamicQr
          ? collectCorePages((c) => core.listDynamicQr!(agentId, { ...dates, cursor: c }, context))
          : [],
      ]);
      const items = [...cash, ...dynamic];
      mapped = items.map((item) => ({
        id: item.id,
        service: "upi",
        createdAt: item.createdAt,
        completedAt: item.completedAt,
        amount: item.amount,
        fee: item.fee,
        total: item.payable,
        commission: item.commission,
        walletCredit: item.walletCredit,
        state: mapUpiState(item.status),
        reasonCode: item.reason?.code ?? null,
        reference: item.utr,
        utr: item.utr,
        ...("customerMobile" in item && typeof item.customerMobile === "string"
          ? { customerMobile: item.customerMobile }
          : { kind: "dynamic_qr" }),
      }));
      break;
    }
    case "pg": {
      const items = await collectCorePages((c) =>
        core.listPgPayments(
          agentId,
          { from: query.from, to: query.to, cursor: c, limit: corePageLimit },
          context,
        ),
      );
      const networks = Array.from(
        new Set(items.map((item) => item.card?.network).filter((v): v is string => Boolean(v))),
      ).sort(compareText);
      dynamicFilters = {
        cardNetwork: networks.map((network) => ({ value: network, label: network })),
      };
      mapped = items.map((item) => ({
        id: item.id,
        service: "pg",
        kind: item.method,
        createdAt: item.createdAt,
        completedAt: item.completedAt,
        amount: item.amount,
        fee: item.fee,
        total: item.amount,
        settlementAmount: item.settlementAmount,
        state: mapPgState(item.status),
        reasonCode: item.reason,
        reference: item.providerRef,
        cardType: item.card?.type ?? null,
        cardNetwork: item.card?.network ?? null,
        accountNumber:
          item.accountNumber ?? (item.accountLast4 ? `••••${item.accountLast4}` : null),
        holderName: item.holderName ?? null,
        bankName: item.bankName ?? null,
        ifsc: item.ifsc ?? null,
        accountType: item.accountType ?? null,
        customerMobile: item.customerMobile ?? null,
      }));
      break;
    }
    case "insurance": {
      const items = await collectCorePages((c) =>
        core.listLicPayments(
          agentId,
          { from: query.from, to: query.to, cursor: c, limit: corePageLimit },
          context,
        ),
      );
      mapped = items.map((item) => ({
        id: item.id,
        service: "insurance",
        createdAt: item.createdAt,
        completedAt: item.completedAt,
        amount: item.amount,
        fee: item.fee,
        total: item.total,
        state: item.status,
        reasonCode: item.reason,
        reference: item.providerRef,
        policyNumber: item.policyNumber,
      }));
      break;
    }
    case "cms": {
      const items = await collectCorePages((c) =>
        core.listCmsPayments(
          agentId,
          { from: query.from, to: query.to, cursor: c, limit: corePageLimit },
          context,
        ),
      );
      mapped = items.map((item) => ({
        id: item.id,
        service: "cms",
        cmsKind: item.kind,
        createdAt: item.createdAt,
        completedAt: item.completedAt,
        amount: item.amount,
        fee: item.fee,
        total: item.total,
        state: item.status,
        reasonCode: item.reason,
        reference: item.providerRef,
        biller: item.billerName,
        account: item.reference,
      }));
      break;
    }
    case "network": {
      const items = await collectCorePages((c) =>
        core.listNetworkTransfers(
          agentId,
          {
            from: query.from,
            to: query.to,
            direction: query.transferDirection,
            cursor: c,
            limit: corePageLimit,
          },
          context,
        ),
      );
      mapped = items.map((item) => ({
        id: item.id,
        service: "network",
        kind: item.kind,
        transferDirection: item.direction,
        createdAt: item.createdAt,
        completedAt: item.completedAt,
        amount: item.amount,
        fee: item.fee,
        total: item.total,
        state: item.status,
        reasonCode: item.reason,
        reference: null,
        counterpartyId: item.counterparty.id,
        counterpartyName: item.counterparty.name,
        counterpartyMobile: item.counterparty.mobile,
        remarks: item.remarks,
      }));
      break;
    }
  }

  const matching = mapped.filter(
    (row) =>
      row.state === "success" &&
      (!query.cardType || row.cardType === query.cardType) &&
      (!query.cardNetwork || row.cardNetwork?.toLowerCase() === query.cardNetwork.toLowerCase()) &&
      matchesSearch(row, query.search),
  );

  const counts = emptyCounts();
  if (!query.exporting) {
    counts.success = matching.length;
  }

  const sorted = [...matching].sort((a, b) => compareCoreRows(a, b, sort, direction));
  if (query.exporting && sorted.length > query.limit) {
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      `Narrow the report to ${reportExportRowCap} rows or fewer to export CSV`,
      { reason: "REPORTS_MERGED_EXPORT_ROW_LIMIT_EXCEEDED" },
    );
  }

  const cursorTarget = cursor
    ? {
        createdAt: cursor[0],
        amount: Number(cursor[0]),
        id: cursor[1],
      }
    : undefined;
  const after = cursorTarget
    ? sorted.filter((row) => compareCoreRows(row, cursorTarget, sort, direction) > 0)
    : sorted;
  const page = after.slice(0, query.limit);
  const last = page.at(-1);

  return {
    service: query.service,
    items: page,
    nextCursor:
      after.length > query.limit && last
        ? encodeReportCursor(rowSortValue(last, sort), last.id, sort, direction)
        : null,
    counts,
    ...(!query.exporting && { filters: staticFilters(query.service, dynamicFilters) }),
  };
}

function isCoreReportService(service: ReportService): service is CoreReportService {
  return (
    service === "upi" ||
    service === "pg" ||
    service === "insurance" ||
    service === "cms" ||
    service === "network"
  );
}

function readDbReport(
  db: ReportReader,
  keyring: Keyring,
  agentId: string,
  { service, ...query }: Query,
) {
  if (service === "credit") return listCreditReport(db, agentId, { service, ...query });
  return listTransactionReport(db, keyring, agentId, {
    service: service as DbTransactionService,
    ...query,
  });
}

export function listReport(
  db: Database["db"],
  keyring: Keyring,
  agentId: string,
  query: ReportQuery,
  core?: ReportCoreClient,
  context: CoreCallContext = { requestId: "reports" },
) {
  if (isCoreReportService(query.service)) {
    if (!core)
      throw new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
        reason: "REPORT_LIST_CORE_CLIENT_MISSING",
      });
    return listCoreReport(core, agentId, { ...query, service: query.service }, context);
  }
  // Counts and rows must see the same state even if a transaction completes mid-request.
  return db.transaction((tx) => readDbReport(tx, keyring, agentId, query), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

export async function exportReport(
  db: Database["db"],
  keyring: Keyring,
  agentId: string,
  query: Omit<ReportQuery, "limit" | "cursor">,
  core?: ReportCoreClient,
  context: CoreCallContext = { requestId: "reports-export" },
) {
  const fullQuery: Query = { ...query, limit: reportExportRowCap, exporting: true };
  const page = isCoreReportService(fullQuery.service)
    ? await (core
        ? listCoreReport(core, agentId, { ...fullQuery, service: fullQuery.service }, context)
        : Promise.reject(
            new ApplicationError(503, "NOT_READY", "Dependencies are unavailable", {
              reason: "REPORT_EXPORT_CORE_CLIENT_MISSING",
            }),
          ))
    : await readDbReport(db, keyring, agentId, fullQuery);
  return page.items;
}
