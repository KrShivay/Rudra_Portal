import type { GetPgPaymentApiResponse, ListPgAccountsApiResponse } from "@rd/api-client";
import { formatInr } from "@rd/ui";
import type { PgMessages } from "./messages";

export type Payment = GetPgPaymentApiResponse;
export type Account = ListPgAccountsApiResponse["items"][number];
export const money = (paise: number) => formatInr(paise / 100);
export const accountLabel = (account: Account) => `${account.holderName} · •••• ${account.last4}`;
export const destinationLabel = (payment: Payment, msg: PgMessages) =>
  payment.accountNumber ??
  (payment.accountLast4 ? msg.bankEnding(payment.accountLast4) : msg.wallet);
export const methodLabel = (payment: Pick<Payment, "card" | "method">, msg: PgMessages) =>
  payment.card ? `${payment.card.network} · ${msg[payment.card.type]}` : msg.netBanking;
export function parsePaise(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const [rupees, cents = ""] = value.split(".");
  const paise = Number(rupees) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : undefined;
}

export const validBin = (value: string) => /^\d{6}$/.test(value);
export const validMobile = (value: string) => /^[6-9]\d{9}$/.test(value);
export const validId = (value: string) =>
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

export function hostedUrl(value: string): string {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
  )
    throw new Error("Invalid hosted payment URL");
  return url.href;
}

export function localPgReturn(value: string) {
  const url = new URL(value);
  if (url.origin === window.location.origin && url.pathname === "/pg/return")
    return url.pathname + url.search;
}
