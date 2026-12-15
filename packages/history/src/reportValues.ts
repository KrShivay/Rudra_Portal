import { downloadBlob, formatDate, formatDateTime, statusLabel } from "@rd/ui";
import { istTimestamp } from "./dates";
import {
  amountLabel,
  cardTypeLabels,
  directionLabels,
  fieldLabel,
  kindLabels,
  modeLabels,
} from "./labels";
import type { ReportColumn, ReportRow } from "./reportColumns";

export function reportValue({ key }: ReportColumn, row: ReportRow) {
  switch (key) {
    case "invoice":
      return undefined;
    case "senderName":
      return row.senderName || row.senderMobile;
    case "counterpartyName":
      return row.counterpartyName || row.counterpartyId;
    case "kind":
      if (row.service === "pg" && row.cardNetwork && row.cardType)
        return `${row.cardNetwork} ${row.cardType}`;
      return row.kind && kindLabels[row.kind];
    case "accountNumber":
      if (row.service === "pg")
        return row.accountNumber ? `Bank account ${row.accountNumber}` : "Agent wallet";
      return row.accountNumber;
    case "transferDirection":
      return row.transferDirection && directionLabels[row.transferDirection];
    case "cardType":
      return row.cardType && cardTypeLabels[row.cardType];
    case "mode":
      return row.mode && modeLabels[row.mode];
    case "category":
      return row.category && fieldLabel(row.category);
    case "state":
      return statusLabel(row.state);
    default:
      return row[key];
  }
}

export function displayValue(column: ReportColumn, row: ReportRow) {
  const value = reportValue(column, row);
  if (value == null || value === "") return "—";
  if (column.format === "money" && typeof value === "number") return amountLabel(value);
  if (column.format === "datetime" && typeof value === "string") return formatDateTime(value);
  if (column.format === "date" && typeof value === "string") return formatDate(value);
  return value;
}

function csvCell(value: string | number | null | undefined) {
  const text = String(value ?? "");
  // Spreadsheet apps can interpret user-supplied text as a formula even inside CSV quotes.
  const formula = typeof value === "string" && /^(?:\s*[=+@-]|[\t\r\n])/u.test(text);
  const escaped = text.replaceAll('"', '""');
  return '"' + (formula ? "'" : "") + escaped + '"';
}

export function downloadReportCsv(
  service: ReportRow["service"],
  columns: readonly ReportColumn[],
  rows: readonly ReportRow[],
) {
  const dataColumns = columns.filter(({ key }) => key !== "invoice");
  const csv = [
    dataColumns.map(({ label }) => csvCell(label)),
    ...rows.map((row) =>
      dataColumns.map((column) => {
        const value = reportValue(column, row);
        if (column.format === "datetime" && typeof value === "string")
          return csvCell(istTimestamp(value));
        return csvCell(
          column.format === "money" && typeof value === "number" ? (value / 100).toFixed(2) : value,
        );
      }),
    ),
  ]
    .map((line) => line.join(","))
    .join("\r\n");
  downloadBlob(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    service + "-report.csv",
  );
}
