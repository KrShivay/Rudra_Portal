import type { ListReportApiArg, ListReportApiResponse } from "@rd/api-client";

export type ReportRow = ListReportApiResponse["items"][number];
export type ReportService = ListReportApiArg["service"];
export type ReportState = ReportRow["state"];
export type ReportLimit = NonNullable<ListReportApiArg["limit"]>;
export type ReportFilter = NonNullable<ListReportApiResponse["filters"]>[number];

export type ReportColumn = {
  key: keyof ReportRow | "invoice";
  label: string;
  format: "text" | "money" | "datetime" | "status";
  hideBelow?: "sm" | "md";
};

const transactionId = { key: "id", label: "Transaction ID", format: "text" } as const;
const dateTime = { key: "createdAt", label: "Date & time (IST)", format: "datetime" } as const;
const type = { key: "kind", label: "Type", format: "text" } as const;
const bank = { key: "bankName", label: "Bank", format: "text" } as const;
const mode = { key: "mode", label: "Mode", format: "text" } as const;
const amount = { key: "amount", label: "Amount", format: "money" } as const;
const status = { key: "state", label: "Status", format: "status" } as const;
const invoice = { key: "invoice", label: "Invoice", format: "text" } as const;

const columns = {
  recharge: [
    transactionId,
    dateTime,
    { key: "operator", label: "Operator", format: "text" },
    { key: "number", label: "Number", format: "text" },
    type,
    amount,
    status,
    { key: "reference", label: "Operator ref.", format: "text" },
    invoice,
  ],
  bbps: [
    transactionId,
    dateTime,
    { key: "biller", label: "Biller", format: "text" },
    { key: "category", label: "Category", format: "text" },
    { key: "account", label: "Account/consumer no.", format: "text" },
    { key: "customerName", label: "Customer name", format: "text" },
    amount,
    status,
    { key: "reference", label: "BBPS ref.", format: "text" },
    invoice,
  ],
  bc: [
    transactionId,
    dateTime,
    { key: "senderName", label: "Sender", format: "text" },
    { key: "beneficiaryName", label: "Beneficiary", format: "text" },
    bank,
    { key: "accountNumber", label: "Account no.", format: "text" },
    mode,
    amount,
    { key: "fee", label: "Fee", format: "money" },
    status,
    { key: "reference", label: "Bank ref/RRN", format: "text" },
    invoice,
  ],
  settlement: [
    transactionId,
    dateTime,
    type,
    { key: "holderName", label: "Account holder", format: "text" },
    bank,
    { key: "accountNumber", label: "Account no.", format: "text" },
    mode,
    amount,
    { key: "fee", label: "Fee", format: "money" },
    { key: "gst", label: "GST", format: "money" },
    { key: "total", label: "Total", format: "money" },
    status,
    { key: "utr", label: "UTR", format: "text" },
    { key: "reference", label: "Bank reference", format: "text" },
    invoice,
  ],
  aeps: [
    transactionId,
    dateTime,
    type,
    bank,
    { key: "customerMobile", label: "Customer mobile", format: "text" },
    amount,
    status,
    { key: "reference", label: "RRN", format: "text" },
    invoice,
  ],
  upi: [
    transactionId,
    dateTime,
    { key: "customerMobile", label: "Customer mobile", format: "text" },
    amount,
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Customer pays", format: "money" },
    { key: "commission", label: "Commission", format: "money" },
    { key: "walletCredit", label: "Wallet credit", format: "money" },
    status,
    { key: "utr", label: "UPI reference", format: "text" },
    invoice,
  ],
  pg: [
    transactionId,
    dateTime,
    { key: "kind", label: "Method", format: "text" },
    { key: "accountNumber", label: "Destination", format: "text" },
    amount,
    { key: "fee", label: "Fee", format: "money" },
    { key: "settlementAmount", label: "Net settlement", format: "money" },
    status,
    { key: "reference", label: "Gateway reference", format: "text" },
    invoice,
  ],
  insurance: [
    transactionId,
    dateTime,
    { key: "policyNumber", label: "Policy number", format: "text" },
    { key: "amount", label: "Premium", format: "money" },
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    status,
    { key: "reference", label: "LIC reference", format: "text" },
    invoice,
  ],
  cms: [
    transactionId,
    dateTime,
    { key: "biller", label: "Biller", format: "text" },
    { key: "account", label: "Customer reference", format: "text" },
    amount,
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    status,
    { key: "reference", label: "Provider reference", format: "text" },
    invoice,
  ],
  network: [
    transactionId,
    dateTime,
    type,
    { key: "transferDirection", label: "Direction", format: "text" },
    { key: "counterpartyName", label: "Agent", format: "text" },
    { key: "counterpartyMobile", label: "Agent mobile", format: "text" },
    amount,
    { key: "fee", label: "Fee", format: "money" },
    { key: "total", label: "Total", format: "money" },
    status,
    { key: "remarks", label: "Remarks", format: "text" },
    invoice,
  ],
  credit: [
    { key: "id", label: "Request ID", format: "text" },
    dateTime,
    { key: "companyAccount", label: "Company account", format: "text" },
    mode,
    { key: "utr", label: "UTR", format: "text" },
    { key: "depositDate", label: "Deposit date", format: "text" },
    amount,
    status,
    invoice,
  ],
} satisfies Record<ReportService, ReportColumn[]>;

export function reportColumns(service: ReportService): readonly ReportColumn[] {
  return columns[service];
}
