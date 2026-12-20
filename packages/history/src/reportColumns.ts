import { englishMessages, type HistoryMessages } from "./i18n";
import type { ListReportApiArg, ListReportApiResponse } from "@rd/api-client";

export type ReportRow = ListReportApiResponse["items"][number];
export type ReportService = ListReportApiArg["service"];
export type ReportState = ReportRow["state"];
export type ReportLimit = NonNullable<ListReportApiArg["limit"]>;
export type ReportFilter = NonNullable<ListReportApiResponse["filters"]>[number];

export type ReportColumn = {
  key: keyof ReportRow | "invoice";
  label: string;
  format: "text" | "money" | "date" | "datetime" | "status";
  hideBelow?: "sm" | "md";
};

const buildColumns = (msg: HistoryMessages) => {
  const transactionId = { key: "id", label: msg.transactionId, format: "text" } as const;
  const dateTime = { key: "createdAt", label: msg.dateTime, format: "datetime" } as const;
  const type = { key: "kind", label: msg.type, format: "text" } as const;
  const bank = { key: "bankName", label: msg.bank, format: "text" } as const;
  const mode = { key: "mode", label: msg.mode, format: "text" } as const;
  const amount = { key: "amount", label: msg.amount, format: "money" } as const;
  const invoice = { key: "invoice", label: msg.invoice, format: "text" } as const;

  const columns = {
    recharge: [
      dateTime,
      { key: "number", label: msg.number, format: "text" },
      amount,
      { key: "operator", label: msg.operator, format: "text" },
      type,
      transactionId,
      { key: "reference", label: msg.operatorRef, format: "text" },
      invoice,
    ],
    bbps: [
      dateTime,
      { key: "biller", label: msg.biller, format: "text" },
      { key: "customerName", label: msg.customerName, format: "text" },
      { key: "amount", label: msg.billAmount, format: "money" },
      { key: "category", label: msg.category, format: "text" },
      { key: "account", label: msg.accountConsumer, format: "text" },
      { key: "fee", label: msg.fee, format: "money" },
      { key: "total", label: msg.total, format: "money" },
      transactionId,
      { key: "reference", label: msg.bbpsRef, format: "text" },
      invoice,
    ],
    bc: [
      dateTime,
      { key: "beneficiaryName", label: msg.beneficiary, format: "text" },
      amount,
      { key: "senderName", label: msg.sender, format: "text" },
      bank,
      { key: "accountNumber", label: msg.accountNo, format: "text" },
      mode,
      { key: "fee", label: msg.fee, format: "money" },
      transactionId,
      { key: "reference", label: msg.bankRefRrn, format: "text" },
      invoice,
    ],
    settlement: [
      dateTime,
      { key: "holderName", label: msg.accountHolder, format: "text" },
      amount,
      type,
      bank,
      { key: "accountNumber", label: msg.accountNo, format: "text" },
      mode,
      { key: "fee", label: msg.fee, format: "money" },
      { key: "gst", label: msg.gst, format: "money" },
      { key: "total", label: msg.total, format: "money" },
      transactionId,
      { key: "utr", label: msg.utr, format: "text" },
      { key: "reference", label: msg.bankReference, format: "text" },
      invoice,
    ],
    aeps: [
      dateTime,
      { key: "customerMobile", label: msg.customerMobile, format: "text" },
      amount,
      type,
      bank,
      transactionId,
      { key: "reference", label: msg.rrn, format: "text" },
      invoice,
    ],
    upi: [
      dateTime,
      { key: "customerMobile", label: msg.customerMobile, format: "text" },
      amount,
      { key: "fee", label: msg.fee, format: "money" },
      { key: "total", label: msg.customerPays, format: "money" },
      { key: "commission", label: msg.commission, format: "money" },
      { key: "walletCredit", label: msg.walletCredit, format: "money" },
      transactionId,
      { key: "utr", label: msg.upiReference, format: "text" },
      invoice,
    ],
    pg: [
      dateTime,
      { key: "accountNumber", label: msg.destination, format: "text" },
      amount,
      { key: "kind", label: msg.method, format: "text" },
      { key: "fee", label: msg.fee, format: "money" },
      { key: "settlementAmount", label: msg.netSettlement, format: "money" },
      transactionId,
      { key: "reference", label: msg.gatewayReference, format: "text" },
      invoice,
    ],
    insurance: [
      dateTime,
      { key: "policyNumber", label: msg.policyNumber, format: "text" },
      { key: "amount", label: msg.premium, format: "money" },
      { key: "fee", label: msg.fee, format: "money" },
      { key: "total", label: msg.total, format: "money" },
      transactionId,
      { key: "reference", label: msg.licReference, format: "text" },
      invoice,
    ],
    cms: [
      dateTime,
      { key: "cmsKind", label: msg.type, format: "text" },
      { key: "biller", label: msg.biller, format: "text" },
      amount,
      { key: "account", label: msg.customerReference, format: "text" },
      { key: "fee", label: msg.fee, format: "money" },
      { key: "total", label: msg.total, format: "money" },
      transactionId,
      { key: "reference", label: msg.providerReference, format: "text" },
      invoice,
    ],
    network: [
      dateTime,
      { key: "counterpartyName", label: msg.agent, format: "text" },
      amount,
      type,
      { key: "transferDirection", label: msg.direction, format: "text" },
      { key: "counterpartyMobile", label: msg.agentMobile, format: "text" },
      { key: "fee", label: msg.fee, format: "money" },
      { key: "total", label: msg.total, format: "money" },
      { key: "remarks", label: msg.remarks, format: "text" },
      transactionId,
      invoice,
    ],
    credit: [
      dateTime,
      { key: "companyAccount", label: msg.companyAccount, format: "text" },
      amount,
      mode,
      { key: "depositDate", label: msg.depositDate, format: "date" },
      { key: "id", label: msg.requestId, format: "text" },
      { key: "utr", label: msg.utr, format: "text" },
      invoice,
    ],
  } satisfies Record<ReportService, ReportColumn[]>;
  return columns;
};

const cache = new WeakMap<HistoryMessages, ReturnType<typeof buildColumns>>();

export function reportColumns(
  service: ReportService,
  msg: HistoryMessages = englishMessages,
): readonly ReportColumn[] {
  let columns = cache.get(msg);
  if (!columns) cache.set(msg, (columns = buildColumns(msg)));
  return columns[service];
}
