import type { TransactionView } from "@rd/api-client";
import { digitsOnly, formatInr } from "@rd/ui";
export { digitsOnly };
import type { AepsKind } from "./api";

export function parseRupees(input: string) {
  const value = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : undefined;
}

const reasons: Partial<Record<NonNullable<TransactionView["reason"]>["code"], string>> = {
  INSUFFICIENT_BALANCE: "Your wallet balance is too low for this transaction.",
  LIMIT_EXCEEDED: "This exceeds the transaction limit.",
  PARTNER_DECLINED: "The bank declined the transaction.",
  PARTNER_TIMEOUT: "The bank did not respond in time.",
  PARTNER_REVERSED: "The bank reversed the transaction.",
  DEADLINE_EXCEEDED: "The request expired.",
  CORE_REJECTED: "The wallet service rejected the transaction.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
};
export const reasonText = (result: Pick<TransactionView, "reason">) =>
  (result.reason && reasons[result.reason.code]) ?? "The transaction could not be completed.";
export const amountLabel = (paise: number) => formatInr(paise / 100);

export const kinds = [
  "withdrawal",
  "cash_deposit",
  "balance",
  "mini_statement",
  "aadhaar_pay",
] as const;
export const kindLabel = {
  withdrawal: "Cash withdrawal",
  balance: "Balance enquiry",
  mini_statement: "Mini statement",
  aadhaar_pay: "Aadhaar Pay",
  cash_deposit: "Cash deposit",
} satisfies Record<AepsKind, string>;

export const takesAmount = (
  kind: AepsKind,
): kind is "withdrawal" | "aadhaar_pay" | "cash_deposit" =>
  kind === "withdrawal" || kind === "aadhaar_pay" || kind === "cash_deposit";
export const problemCode = (error: unknown) =>
  (error as { data?: { code?: string } } | undefined)?.data?.code;

export const agentConsent = "I consent to using my fingerprint to authenticate for AePS today.";
export const customerConsent =
  "I confirm the customer has consented to using their Aadhaar and fingerprint for this transaction.";

const statementDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});
export const statementDateLabel = (date: string) => statementDate.format(new Date(date));
export const directionLabel = (direction: "credit" | "debit") =>
  direction === "credit" ? "Credit" : "Debit";
