import type {
  FetchBbpsBillApiResponse,
  ListBbpsBillersApiResponse,
  ListBbpsCategoriesApiResponse,
  TransactionView,
} from "@rd/api-client";
import { formatInr } from "@rd/ui";

export type Biller = ListBbpsBillersApiResponse["items"][number];
export type Category = ListBbpsCategoriesApiResponse["items"][number];
export type Bill = FetchBbpsBillApiResponse;
export type Payment = {
  service: "bbps";
  amount: number;
  details: { billerId: string; params: Record<string, string>; fetchRef?: string };
};
export const amountLabel = (paise: number) => formatInr(paise / 100);

export function validParam(
  { required, regex, maxLength }: Biller["params"][number],
  input: string,
) {
  const value = input.trim();
  return value
    ? value.length <= maxLength && new RegExp(`^(?:${regex})$`, "u").test(value)
    : !required;
}

const cap = 100_000_000;
function bounds(rule: Biller["amountRule"], bill: Bill) {
  const max = Math.min(cap, bill.maxAmount ?? cap);
  return {
    min: bill.minAmount ?? 1,
    max: rule === "partial" ? Math.min(bill.amount, max) : max,
  };
}

export function amountHint(rule: Biller["amountRule"], bill?: Bill) {
  if (!bill) return undefined;
  if (rule === "exact") return "Pay the exact bill amount.";
  if (rule === "any" && bill.minAmount === undefined && bill.maxAmount === undefined)
    return undefined;
  const { min, max } = bounds(rule, bill);
  return `Enter an amount from ${amountLabel(min)} to ${amountLabel(max)}.`;
}

export function paymentAmount(biller: Biller, input: string, bill?: Bill) {
  if (biller.fetchRequired && (!bill || Date.parse(bill.expiresAt) <= Date.now()))
    return { error: "Fetch the current bill before paying." };
  const [whole, fraction = ""] = input.trim().split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!/^\d+(\.\d{1,2})?$/.test(input.trim()) || amount < 1 || amount > cap)
    return { error: "Enter an amount from ₹0.01 to ₹10,00,000 with up to two decimal places." };
  if (bill) {
    const { min, max } = bounds(biller.amountRule, bill);
    const allowed =
      biller.amountRule === "exact" ? amount === bill.amount : amount >= min && amount <= max;
    if (!allowed) return { error: amountHint(biller.amountRule, bill) };
  }
  return { amount };
}

const reasons: Partial<Record<NonNullable<TransactionView["reason"]>["code"], string>> = {
  INSUFFICIENT_BALANCE: "Your wallet balance is too low for this payment.",
  LIMIT_EXCEEDED: "The payment exceeds the allowed limit.",
  PARTNER_DECLINED: "The biller declined the payment.",
  PARTNER_TIMEOUT: "The biller did not respond in time.",
  PARTNER_REVERSED: "The biller reversed the payment.",
  DEADLINE_EXCEEDED: "The payment request expired.",
  CORE_REJECTED: "The wallet service rejected the payment.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
};
export const reasonText = (result: TransactionView) =>
  (result.reason && reasons[result.reason.code]) ?? "The bill payment could not be completed.";
