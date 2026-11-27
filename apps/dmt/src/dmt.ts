import type {
  CreateTransactionApiArg,
  GetDmtSenderApiResponse,
  ListDmtBeneficiariesApiResponse,
  QuoteDmtApiResponse,
  TransactionView,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import { formatInr } from "@rd/ui";

export type Sender = GetDmtSenderApiResponse;
export type Beneficiary = ListDmtBeneficiariesApiResponse["items"][number];
export type Quote = QuoteDmtApiResponse;
export type Payment = CreateTransactionApiArg["body"];
export type Mode = "imps" | "neft";
export const modeLabel = { imps: "IMPS", neft: "NEFT" } satisfies Record<Mode, string>;
export const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export function accountError(account: string, confirm: string) {
  if (!/^\d{9,18}$/.test(account)) return { account: "Enter the account number (9 to 18 digits)." };
  if (confirm !== account) return { confirm: "The account numbers do not match." };
  return {};
}

// Whole rupees with up to two decimals, returned in paise.
export function parseRupees(input: string) {
  const value = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

const reasons: Partial<Record<NonNullable<TransactionView["reason"]>["code"], string>> = {
  INSUFFICIENT_BALANCE: "Your wallet balance is too low for this transaction.",
  LIMIT_EXCEEDED: "This is over the sender's monthly limit.",
  PARTNER_DECLINED: "The bank declined the transaction.",
  PARTNER_TIMEOUT: "The bank did not respond in time.",
  PARTNER_REVERSED: "The bank reversed the transaction.",
  DEADLINE_EXCEEDED: "The request expired.",
  CORE_REJECTED: "The wallet service rejected the transaction.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
};
export const reasonText = (result: Pick<TransactionView, "reason">) =>
  (result.reason && reasons[result.reason.code]) ?? "The transaction could not be completed.";
export const QUOTE_EXPIRED = "Fee quote expired, get a new fee.";
export const KYC_CONSENT =
  "I confirm the customer has consented to Aadhaar-based e-KYC for this money transfer service.";
export const amountLabel = (paise: number) => formatInr(paise / 100);
export const digitsOnly = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);
export const isMobile = (value: string) => /^[6-9]\d{9}$/.test(value);
export const groupAadhaar = (digits: string) => digits.replace(/(\d{4})(?=\d)/g, "$1 ");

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

function wait(seconds: number) {
  return seconds >= 120
    ? `${Math.ceil(seconds / 60)} minutes`
    : `${Math.max(1, Math.ceil(seconds))} seconds`;
}

export function dmtErrorMessage(error: unknown) {
  const { retryAfter } = describeApiError(error);
  const value = error as { status?: unknown; data?: { code?: unknown } };
  const code = typeof value?.data?.code === "string" ? value.data.code : undefined;
  if (value?.status === 429 || code === "RATE_LIMITED")
    return retryAfter
      ? `Too many attempts. Try again in ${wait(retryAfter)}.`
      : "Too many attempts. Try again later.";
  if (value?.status === 503 || code === "SERVICE_UNAVAILABLE")
    return retryAfter
      ? `Money transfer is temporarily unavailable. Try again in ${wait(retryAfter)}.`
      : "Money transfer is temporarily unavailable. Try again shortly.";
  switch (code) {
    case "OTP_INVALID":
      return "The OTP is wrong or has expired. Check it or request a new one.";
    case "KYC_FAILED":
      return "Aadhaar e-KYC did not succeed. Check the details and try again.";
    case "SENDER_EXISTS":
      return "A sender with this mobile number is already registered. Look the number up again.";
    case "SENDER_NOT_FOUND":
      return "No sender was found for this mobile number.";
    case "SENDER_NOT_ACTIVE":
      return "This sender is not verified yet. Complete the OTP check first.";
    case "SERVICE_NOT_ENABLED":
      return "Money transfer is not enabled for this account.";
    case "BENEFICIARY_EXISTS":
      return "This account is already saved for this sender.";
    case "BENEFICIARY_NOT_FOUND":
      return "This beneficiary no longer exists.";
    case "QUOTE_INVALID":
      return QUOTE_EXPIRED;
    case "VALIDATION_ERROR":
      return "Some details were rejected. Check them and try again.";
    default:
      return "The request could not be completed. Try again.";
  }
}
