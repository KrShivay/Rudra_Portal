import { formatInr, statusLabel } from "@rd/ui";
import type { ReportRow, ReportState } from "./reportColumns";

export const amountLabel = (paise: number) => formatInr(paise / 100);

export const statuses = {
  success: { label: statusLabel("success"), color: "success" },
  pending: { label: statusLabel("pending"), color: "warning" },
  failed: { label: statusLabel("failed"), color: "error" },
  reversed: { label: statusLabel("reversed"), color: "default" },
} as const satisfies Record<ReportState, { label: string; color: string }>;

export const kindLabels = {
  prepaid: "Prepaid",
  postpaid: "Postpaid",
  dth: "DTH",
  ott: "OTT subscription",
  transfer: "Money transfer",
  verify: "Account verification",
  payout: "Payout",
  withdrawal: "Cash withdrawal",
  balance: "Balance enquiry",
  mini_statement: "Mini statement",
  aadhaar_pay: "Aadhaar Pay",
  cash_deposit: "Cash deposit",
  dynamic_qr: "Dynamic QR",
  card: "Card",
  net_banking: "Net banking",
  credit: "Credit to network",
  inter_network: "Inter-network transfer",
} satisfies Record<NonNullable<ReportRow["kind"]>, string>;

export const directionLabels = {
  sent: "Sent",
  received: "Received",
} satisfies Record<NonNullable<ReportRow["transferDirection"]>, string>;

export const cardTypeLabels = {
  debit: "Debit card",
  credit: "Credit card",
} satisfies Record<NonNullable<ReportRow["cardType"]>, string>;

export const modeLabels = {
  neft: "NEFT",
  rtgs: "RTGS",
  imps: "IMPS",
  cash: "Cash deposit",
} satisfies Record<NonNullable<ReportRow["mode"]>, string>;

export const fieldLabel = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .split(" ")
    .map((word) => (word === word.toUpperCase() ? word : word.toLowerCase()))
    .join(" ")
    .replace(/^./, (initial) => initial.toUpperCase());
