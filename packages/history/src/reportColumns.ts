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

const transactionId = { key: "id", label: "Transaction ID", format: "text" } as const;
const dateTime = { key: "createdAt", label: "Date & time (IST)", format: "datetime" } as const;
const type = { key: "kind", label: "Type", format: "text" } as const;
const bank = { key: "bankName", label: "Bank", format: "text" } as const;
const mode = { key: "mode", label: "Mode", format: "text" } as const;
const amount = { key: "amount", label: "Amount", format: "money" } as const;
const invoice = { key: "invoice", label: "Invoice", format: "text" } as const;

const columns = {
  recharge: [
    dateTime,
    { key: "number", label: "Number", format: "text" },
    amount,
    { key: "operator", label: "Operator", format: "text" },
    type,
    transactionId,
    { key: "reference", label: "Operator ref.", format: "text" },
    invoice,
  ],
  bbps: [
    dateTime,
    { key: "biller", label: "Biller", format: "text" },
    { key: "customerName", label: "Customer name", format: "text" },
    { key: "amount", label: "Bill amount", format: "money" },
    { key: "category", label: "Category", format: "text" },
    { key: "account", label: "Account/consumer no.", format: "text" },
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    transactionId,
    { key: "reference", label: "BBPS ref.", format: "text" },
    invoice,
  ],
  bc: [
    dateTime,
    { key: "beneficiaryName", label: "Beneficiary", format: "text" },
    amount,
    { key: "senderName", label: "Sender", format: "text" },
    bank,
    { key: "accountNumber", label: "Account no.", format: "text" },
    mode,
    { key: "fee", label: "Fee", format: "money" },
    transactionId,
    { key: "reference", label: "Bank ref/RRN", format: "text" },
    invoice,
  ],
  settlement: [
    dateTime,
    { key: "holderName", label: "Account holder", format: "text" },
    amount,
    type,
    bank,
    { key: "accountNumber", label: "Account no.", format: "text" },
    mode,
    { key: "fee", label: "Fee", format: "money" },
    { key: "gst", label: "GST", format: "money" },
    { key: "total", label: "Total", format: "money" },
    transactionId,
    { key: "utr", label: "UTR", format: "text" },
    { key: "reference", label: "Bank reference", format: "text" },
    invoice,
  ],
  aeps: [
    dateTime,
    { key: "customerMobile", label: "Customer mobile", format: "text" },
    amount,
    type,
    bank,
    transactionId,
    { key: "reference", label: "RRN", format: "text" },
    invoice,
  ],
  upi: [
    dateTime,
    { key: "customerMobile", label: "Customer mobile", format: "text" },
    amount,
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Customer pays", format: "money" },
    { key: "commission", label: "Commission", format: "money" },
    { key: "walletCredit", label: "Wallet credit", format: "money" },
    transactionId,
    { key: "utr", label: "UPI reference", format: "text" },
    invoice,
  ],
  pg: [
    dateTime,
    { key: "accountNumber", label: "Destination", format: "text" },
    amount,
    { key: "kind", label: "Method", format: "text" },
    { key: "fee", label: "Fee", format: "money" },
    { key: "settlementAmount", label: "Net settlement", format: "money" },
    transactionId,
    { key: "reference", label: "Gateway reference", format: "text" },
    invoice,
  ],
  insurance: [
    dateTime,
    { key: "policyNumber", label: "Policy number", format: "text" },
    { key: "amount", label: "Premium", format: "money" },
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    transactionId,
    { key: "reference", label: "LIC reference", format: "text" },
    invoice,
  ],
  cms: [
    dateTime,
    { key: "biller", label: "Biller", format: "text" },
    amount,
    { key: "account", label: "Customer reference", format: "text" },
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    transactionId,
    { key: "reference", label: "Provider reference", format: "text" },
    invoice,
  ],
  network: [
    dateTime,
    { key: "counterpartyName", label: "Agent", format: "text" },
    amount,
    type,
    { key: "transferDirection", label: "Direction", format: "text" },
    { key: "counterpartyMobile", label: "Agent mobile", format: "text" },
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    { key: "remarks", label: "Remarks", format: "text" },
    transactionId,
    invoice,
  ],
  credit: [
    dateTime,
    { key: "companyAccount", label: "Company account", format: "text" },
    amount,
    mode,
    { key: "depositDate", label: "Deposit date", format: "date" },
    { key: "id", label: "Request ID", format: "text" },
    { key: "utr", label: "UTR", format: "text" },
    invoice,
  ],
} satisfies Record<ReportService, ReportColumn[]>;

export function reportColumns(service: ReportService): readonly ReportColumn[] {
  return columns[service];
}
