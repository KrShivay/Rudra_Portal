import type {
  CreateTransactionApiArg,
  GetDmtSenderApiResponse,
  ListDmtBeneficiariesApiResponse,
  QuoteDmtApiResponse,
  TransactionView,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import { digitsOnly, formatInr } from "@rd/ui";
export { digitsOnly };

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
export const isMobile = (value: string) => /^[6-9]\d{9}$/.test(value);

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
