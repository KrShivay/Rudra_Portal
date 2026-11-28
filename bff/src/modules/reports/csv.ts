import type { ReportRow } from "./types.js";

const columns = [
  "id",
  "service",
  "kind",
  "transferDirection",
  "createdAt",
  "completedAt",
  "state",
  "amount",
  "fee",
  "gst",
  "total",
  "settlementAmount",
  "commission",
  "walletCredit",
  "reference",
  "reasonCode",
  "operator",
  "circle",
  "number",
  "biller",
  "category",
  "customerName",
  "billNumber",
  "policyNumber",
  "account",
  "cardType",
  "cardNetwork",
  "senderMobile",
  "senderName",
  "beneficiaryName",
  "holderName",
  "bankName",
  "accountNumber",
  "ifsc",
  "mode",
  "iin",
  "customerMobile",
  "counterpartyId",
  "counterpartyName",
  "counterpartyMobile",
  "remarks",
  "companyAccount",
  "utr",
  "depositDate",
  "decidedAt",
] as const satisfies readonly (keyof ReportRow)[];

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
const timestamps = new Set(["createdAt", "completedAt", "decidedAt"]);
const money = new Set([
  "amount",
  "fee",
  "gst",
  "total",
  "settlementAmount",
  "commission",
  "walletCredit",
]);

function csvCell(value: string) {
  const formula = /^(?:\s*[=+@-]|[\t\r\n])/u.test(value);
  return '"' + (formula ? "'" : "") + value.replaceAll('"', '""') + '"';
}

export function reportCsv(rows: readonly ReportRow[]) {
  const header = columns.map((key) =>
    timestamps.has(key) ? `${key} (IST)` : money.has(key) ? `${key} (INR)` : key,
  );
  const lines = rows.map((row) =>
    columns.map((key) => {
      const value = row[key];
      if (typeof value === "number" && money.has(key)) return (value / 100).toFixed(2);
      if (typeof value === "string" && timestamps.has(key)) return ist.format(new Date(value));
      return String(value ?? "");
    }),
  );
  return "\uFEFF" + [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
}
