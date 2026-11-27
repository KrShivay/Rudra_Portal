import type { GetPgPaymentApiResponse, ListPgAccountsApiResponse } from "@rd/api-client";
import { formatInr } from "@rd/ui";

export type Payment = GetPgPaymentApiResponse;
export type Account = ListPgAccountsApiResponse["items"][number];
export const money = (paise: number) => formatInr(paise / 100);
export const accountLabel = (account: Account) => `${account.holderName} · •••• ${account.last4}`;
export const destinationLabel = (payment: Payment) =>
  payment.accountLast4 ? `Bank account ending in ${payment.accountLast4}` : "Agent wallet";
export const methodLabel = (payment: Pick<Payment, "card" | "method">) =>
  payment.card ? `${payment.card.network} ${payment.card.type}` : "Net banking";
export const statuses = {
  pending: { label: "Payment pending", badge: "pending" },
  success: { label: "Payment successful", badge: "success" },
  failed: { label: "Payment declined", badge: "failed" },
  expired: { label: "Session expired", badge: "neutral" },
} as const;

export function parsePaise(value: string) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return undefined;
  const [rupees, cents = ""] = value.split(".");
  return Number(rupees) * 100 + Number(cents.padEnd(2, "0"));
}

export const validBin = (value: string) => /^\d{6,8}$/.test(value);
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
