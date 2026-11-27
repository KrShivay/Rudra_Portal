import type {
  CreateTransactionApiArg,
  ListRechargeOperatorsApiArg,
  TransactionView,
} from "@rd/api-client";
import { formatInr } from "@rd/ui";

export type Kind = ListRechargeOperatorsApiArg["kind"];
export type Payment = CreateTransactionApiArg["body"];
export type Draft = {
  number: string;
  operatorCode: string;
  circleCode: string;
  amount: string;
  planId?: string;
};
export type Feedback = Partial<Record<keyof Draft, string>>;

export const kinds = { prepaid: "Prepaid", postpaid: "Postpaid", dth: "DTH" } satisfies Record<
  Kind,
  string
>;
export const mobileNumber = /^[6-9][0-9]{9}$/;
export const amountLabel = (paise: number) => formatInr(paise / 100);

export function prepareRecharge(kind: Kind, draft: Draft) {
  const { number, operatorCode, circleCode, planId } = draft;
  const rupees = draft.amount.trim();
  const [whole, fraction = ""] = rupees.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  const errors: Feedback = {};
  if (kind === "dth" && !/^[A-Za-z0-9]{6,16}$/.test(number))
    errors.number = "Enter a subscriber ID with 6–16 letters or digits.";
  if (kind !== "dth" && !mobileNumber.test(number))
    errors.number = "Enter a 10-digit mobile number starting with 6–9.";
  if (!operatorCode) errors.operatorCode = "Choose an operator.";
  if (kind === "prepaid" && !circleCode) errors.circleCode = "Choose a circle.";
  if (!/^\d+(\.\d{1,2})?$/.test(rupees) || amount < 1 || amount > 100_000_000)
    errors.amount = "Enter an amount from ₹0.01 to ₹10,00,000 with up to two decimal places.";
  const body: Payment = {
    service: "recharge",
    amount,
    details: {
      kind,
      operatorCode,
      number,
      ...(kind === "prepaid" && { circleCode, ...(planId && { planId }) }),
    },
  };
  return { errors, body: Object.keys(errors).length ? undefined : body };
}

const reasons: Partial<Record<NonNullable<TransactionView["reason"]>["code"], string>> = {
  INSUFFICIENT_BALANCE: "Your wallet balance is too low for this recharge.",
  LIMIT_EXCEEDED: "The recharge exceeds the allowed limit.",
  PARTNER_DECLINED: "The operator declined the recharge.",
  PARTNER_TIMEOUT: "The operator did not respond in time.",
  PARTNER_REVERSED: "The operator reversed the recharge.",
  DEADLINE_EXCEEDED: "The recharge request expired.",
  CORE_REJECTED: "The wallet service rejected the recharge.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
};
export const reasonText = (result: TransactionView) =>
  (result.reason && reasons[result.reason.code]) ?? "The recharge could not be completed.";
