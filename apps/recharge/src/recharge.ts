import type {
  CreateTransactionApiArg,
  ListRechargeOperatorsApiArg,
  TransactionView,
} from "@rd/api-client";
import { MAX_TRANSACTION_PAISE } from "@rd/platform";
import { formatInr } from "@rd/ui";
import { rechargeMessages } from "./messages";

export type Kind = ListRechargeOperatorsApiArg["kind"];
export type Payment = CreateTransactionApiArg["body"];
export type Draft = {
  number: string;
  operatorCode: string;
  circleCode: string;
  email: string;
  amount: string;
  planId?: string;
};
type Feedback = Partial<Record<keyof Draft, string>>;

export const kinds = {
  prepaid: "Prepaid",
  postpaid: "Postpaid",
  dth: "DTH",
  ott: "OTT",
} satisfies Record<Kind, string>;
export const mobileNumber = /^[6-9][0-9]{9}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const amountLabel = (paise: number) => formatInr(paise / 100);

export function prepareRecharge(
  kind: Kind,
  draft: Draft,
  language: keyof typeof rechargeMessages = "en",
  limits?: { minAmountPaise?: number; maxAmountPaise?: number },
) {
  const msg = rechargeMessages[language];
  const { number, operatorCode, circleCode, planId } = draft;
  const email = draft.email.trim();
  const rupees = draft.amount.trim();
  const [whole, fraction = ""] = rupees.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  const errors: Feedback = {};
  if (kind === "dth" && !/^[A-Za-z0-9]{6,16}$/.test(number)) errors.number = msg.dthInvalid;
  if (kind !== "dth" && !number) errors.number = msg.mobileRequired;
  else if (kind !== "dth" && !mobileNumber.test(number)) errors.number = msg.mobileInvalid;
  if (!operatorCode) errors.operatorCode = msg.operatorRequired;
  if (kind === "prepaid" && !circleCode) errors.circleCode = msg.circleRequired;
  if (kind === "ott") {
    if (!email) errors.email = msg.emailRequired;
    else if (email.length > 100 || !emailPattern.test(email)) errors.email = msg.emailInvalid;
  }
  const min = limits?.minAmountPaise ?? 1;
  const max = limits?.maxAmountPaise ?? MAX_TRANSACTION_PAISE;
  if ((kind === "prepaid" || kind === "ott") && !planId) {
    errors.amount = msg.planRequired;
  } else if (!/^\d+(\.\d{1,2})?$/.test(rupees) || amount < 1 || amount > MAX_TRANSACTION_PAISE) {
    errors.amount = msg.amountInvalid;
  } else if (amount < min || amount > max) {
    errors.amount = `${msg.amountOutOfRange} (${amountLabel(min)}–${amountLabel(max)})`;
  }
  const body: Payment = {
    service: "recharge",
    amount,
    details:
      kind === "ott"
        ? {
            kind: "ott",
            operatorCode,
            number,
            email,
            planId: planId ?? "",
          }
        : {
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
