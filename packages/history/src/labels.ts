import type { HistoryMessages } from "./i18n";
import { formatInr, statusLabel } from "@rd/ui";
import type { ReportRow, ReportState } from "./reportColumns";

export const amountLabel = (paise: number) => formatInr(paise / 100);

export const statuses = {
  success: { label: statusLabel("success"), color: "success" },
  pending: { label: statusLabel("pending"), color: "warning" },
  failed: { label: statusLabel("failed"), color: "error" },
  reversed: { label: statusLabel("reversed"), color: "default" },
} as const satisfies Record<ReportState, { label: string; color: string }>;

export const kindLabels = (msg: HistoryMessages) =>
  ({
    prepaid: msg.prepaid,
    postpaid: msg.postpaid,
    dth: msg.dth,
    ott: msg.ott,
    transfer: msg.moneyTransfer,
    verify: msg.accountVerification,
    payout: msg.payout,
    withdrawal: msg.cashWithdrawal,
    balance: msg.balanceEnquiry,
    mini_statement: msg.miniStatement,
    aadhaar_pay: msg.aadhaarPay,
    cash_deposit: msg.cashDeposit,
    dynamic_qr: msg.dynamicQr,
    card: msg.card,
    net_banking: msg.netBanking,
    credit: msg.networkCredit,
    inter_network: msg.interNetwork,
    reversal: msg.networkReversal,
  }) satisfies Record<NonNullable<ReportRow["kind"]>, string>;

export const directionLabels = (msg: HistoryMessages) =>
  ({
    sent: msg.sent,
    received: msg.received,
  }) satisfies Record<NonNullable<ReportRow["transferDirection"]>, string>;

export const cardTypeLabels = (msg: HistoryMessages) =>
  ({
    debit: msg.debitCard,
    credit: msg.creditCard,
  }) satisfies Record<NonNullable<ReportRow["cardType"]>, string>;

export const modeLabels = (msg: HistoryMessages) =>
  ({
    neft: msg.neft,
    rtgs: msg.rtgs,
    imps: msg.imps,
    cash: msg.cashDeposit,
  }) satisfies Record<NonNullable<ReportRow["mode"]>, string>;

export const fieldLabel = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .split(" ")
    .map((word) => (word === word.toUpperCase() ? word : word.toLowerCase()))
    .join(" ")
    .replace(/^./, (initial) => initial.toUpperCase());
