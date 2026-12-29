import type { ReportRow, ReportService } from "./types.js";

const transactionId = ["id", "Transaction ID"] as const;
const dateTime = ["createdAt", "Date & time (IST)"] as const;
const type = ["kind", "Type"] as const;
const bank = ["bankName", "Bank"] as const;
const mode = ["mode", "Mode"] as const;
const amount = ["amount", "Amount"] as const;

// Keep these in the same order as packages/history/src/reportColumns.ts.
const columns = {
  recharge: [
    dateTime,
    ["number", "Number"],
    amount,
    ["operator", "Operator"],
    type,
    transactionId,
    ["reference", "Operator ref."],
  ],
  bbps: [
    dateTime,
    ["biller", "Biller"],
    ["customerName", "Customer name"],
    ["amount", "Bill amount"],
    ["category", "Category"],
    ["account", "Account/consumer no."],
    ["fee", "Fee"],
    ["total", "Total"],
    transactionId,
    ["reference", "BBPS ref."],
  ],
  bc: [
    dateTime,
    ["beneficiaryName", "Beneficiary"],
    amount,
    ["senderName", "Sender"],
    bank,
    ["accountNumber", "Account no."],
    mode,
    ["fee", "Fee"],
    transactionId,
    ["reference", "Bank ref/RRN"],
  ],
  settlement: [
    dateTime,
    ["holderName", "Account holder"],
    amount,
    type,
    bank,
    ["accountNumber", "Account no."],
    mode,
    ["fee", "Fee"],
    ["gst", "GST"],
    ["total", "Total"],
    transactionId,
    ["utr", "UTR"],
    ["reference", "Bank reference"],
  ],
  aeps: [
    dateTime,
    ["customerMobile", "Customer mobile"],
    amount,
    type,
    bank,
    transactionId,
    ["reference", "RRN"],
  ],
  upi: [
    dateTime,
    ["customerMobile", "Customer mobile"],
    amount,
    ["fee", "Fee"],
    ["total", "Customer pays"],
    ["commission", "Commission"],
    ["walletCredit", "Wallet credit"],
    transactionId,
    ["utr", "UPI reference"],
  ],
  pg: [
    dateTime,
    ["accountNumber", "Destination"],
    ["holderName", "Account holder"],
    bank,
    ["ifsc", "IFSC"],
    ["accountType", "Account type"],
    amount,
    ["kind", "Method"],
    ["fee", "Fee"],
    ["settlementAmount", "Net settlement"],
    transactionId,
    ["reference", "Gateway reference"],
  ],
  insurance: [
    dateTime,
    ["policyNumber", "Policy number"],
    ["amount", "Premium"],
    ["fee", "Fee"],
    ["total", "Total"],
    transactionId,
    ["reference", "LIC reference"],
  ],
  cms: [
    dateTime,
    ["cmsKind", "Type"],
    ["biller", "Biller"],
    amount,
    ["account", "Customer reference"],
    ["fee", "Fee"],
    ["total", "Total"],
    transactionId,
    ["reference", "Provider reference"],
  ],
  network: [
    dateTime,
    ["counterpartyName", "Agent"],
    amount,
    type,
    ["transferDirection", "Direction"],
    ["counterpartyMobile", "Agent mobile"],
    ["fee", "Fee"],
    ["total", "Total"],
    ["remarks", "Remarks"],
    transactionId,
  ],
  credit: [
    dateTime,
    ["companyAccount", "Company account"],
    amount,
    mode,
    ["depositDate", "Deposit date"],
    ["id", "Request ID"],
    ["utr", "UTR"],
  ],
} satisfies Record<ReportService, readonly (readonly [keyof ReportRow, string])[]>;

const ist = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  fractionalSecondDigits: 3,
});
const money = new Set([
  "amount",
  "fee",
  "gst",
  "total",
  "settlementAmount",
  "commission",
  "walletCredit",
]);

/** Quotes a cell and stops spreadsheets from running it as a formula. */
export function csvCell(value: string) {
  const formula = /^(?:\s*[=+@-]|[\t\r\n])/u.test(value);
  return '"' + (formula ? "'" : "") + value.replaceAll('"', '""') + '"';
}

export function reportCsv(service: ReportService, rows: readonly ReportRow[]) {
  const serviceColumns = columns[service];
  const header = serviceColumns.map(([, label]) => label);
  const lines = rows.map((row) =>
    serviceColumns.map(([key]) => {
      const value =
        key === "senderName"
          ? row.senderName || row.senderMobile
          : key === "counterpartyName"
            ? row.counterpartyName || row.counterpartyId
            : row[key];
      if (typeof value === "number" && money.has(key)) return (value / 100).toFixed(2);
      if (key === "createdAt" && typeof value === "string") return ist.format(new Date(value));
      return String(value ?? "");
    }),
  );
  return "\uFEFF" + [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
}
