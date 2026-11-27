import type { TransactionView } from "@rd/api-client";
import { formatInr } from "@rd/ui";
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
export const digitsOnly = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

const multiplication = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const permutation = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function isValidAadhaar(digits: string) {
  if (!/^\d{12}$/.test(digits)) return false;
  let check = 0;
  [...digits].reverse().forEach((char, index) => {
    check = multiplication[check]![permutation[index % 8]![Number(char)]!]!;
  });
  return check === 0;
}

export function aadhaarError(digits: string) {
  if (digits.length !== 12) return "Enter the 12-digit Aadhaar number.";
  return isValidAadhaar(digits) ? undefined : "This Aadhaar number is not valid. Check the digits.";
}

export const kinds = ["withdrawal", "balance", "mini_statement", "aadhaar_pay"] as const;
export const kindLabel = {
  withdrawal: "Cash withdrawal",
  balance: "Balance enquiry",
  mini_statement: "Mini statement",
  aadhaar_pay: "Aadhaar Pay",
} satisfies Record<AepsKind, string>;

export const takesAmount = (kind: AepsKind) => kind === "withdrawal" || kind === "aadhaar_pay";
export const problemCode = (error: unknown) =>
  (error as { data?: { code?: string } } | undefined)?.data?.code;

export const agentConsent = "I consent to using my fingerprint to authenticate for AePS today.";
export const customerConsent =
  "I confirm the customer has consented to using their Aadhaar and fingerprint for this transaction.";

export function maskAadhaar(value: string) {
  const lastFour = value.replace(/\D/g, "").slice(-4);
  return lastFour.length === 4 ? `XXXX XXXX ${lastFour}` : "XXXX XXXX XXXX";
}

const statementDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});
export const statementDateLabel = (date: string) => statementDate.format(new Date(date));
export const directionLabel = (direction: "credit" | "debit") =>
  direction === "credit" ? "Credit" : "Debit";
