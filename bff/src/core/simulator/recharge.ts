import type { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import type {
  dthCustomerInfoRequestSchema,
  ottPlansQuerySchema,
  rechargeKindSchema,
  rechargePlansQuerySchema,
  RechargeDetails,
} from "../contract/schemas.js";

const mobileOperators = [
  { code: "FICTIONAL", name: "Fictional Mobile" },
  { code: "SAMPLE", name: "Sample Telecom" },
  { code: "EXAMPLE", name: "Example Wireless" },
];
const dthOperators = [
  { code: "DEMO_DTH", name: "Demo DTH", minAmountPaise: 5_000, maxAmountPaise: 999_900 },
  { code: "SAMPLE_TV", name: "Sample Satellite", minAmountPaise: 15_000, maxAmountPaise: 999_900 },
  { code: "EXAMPLE_TV", name: "Example TV", minAmountPaise: 15_000, maxAmountPaise: 999_900 },
];
const ottOperators = [
  { code: "STREAM_PLUS", name: "StreamPlus", minAmountPaise: 14_900, maxAmountPaise: 149_900 },
  { code: "CINE_BOX", name: "CineBox", minAmountPaise: 9_900, maxAmountPaise: 99_900 },
  { code: "PLAY_MAX", name: "PlayMax", minAmountPaise: 19_900, maxAmountPaise: 199_900 },
];

export const rechargeCircles = {
  items: [
    { code: "DL", name: "Delhi" },
    { code: "MH", name: "Maharashtra" },
    { code: "KA", name: "Karnataka" },
    { code: "WB", name: "West Bengal" },
  ],
};

export function rechargeOperators(kind: z.infer<typeof rechargeKindSchema>) {
  if (kind === "dth") {
    return { items: dthOperators.map((op) => ({ ...op, kind })) };
  }
  if (kind === "ott") {
    return { items: ottOperators.map((op) => ({ ...op, kind })) };
  }
  const limits =
    kind === "postpaid"
      ? { minAmountPaise: 10_000, maxAmountPaise: 1_000_000 }
      : { minAmountPaise: 1_000, maxAmountPaise: 500_000 };
  return {
    items: mobileOperators.map((op) => ({ ...op, ...limits, kind })),
  };
}

export function lookupRecharge(number: string) {
  const prefix = Number(number.slice(0, 2));
  if (prefix === 60) return null;
  return {
    operatorCode: mobileOperators[prefix % mobileOperators.length]!.code,
    circleCode: rechargeCircles.items[prefix % rechargeCircles.items.length]!.code,
  };
}

const offers = [
  ["unlimited", 199, "28 days", "Unlimited calls and 2 GB of data"],
  ["unlimited", 299, "28 days", "Unlimited calls and 1.5 GB of data per day"],
  ["unlimited", 549, "56 days", "Unlimited calls and 1.5 GB of data per day"],
  ["data", 19, "1 day", "1 GB of data"],
  ["data", 49, "7 days", "3 GB of data"],
  ["data", 99, "28 days", "6 GB of data"],
  ["talktime", 20, "No expiry", "Talktime credit"],
  ["talktime", 100, "No expiry", "Talktime credit"],
  ["topup", 149, "14 days", "Calls and 1 GB of data"],
  ["topup", 249, "28 days", "Calls and 3 GB of data"],
] as const;

export function rechargePlans({
  operatorCode,
  circleCode,
}: z.infer<typeof rechargePlansQuerySchema>) {
  const operator = mobileOperators.findIndex((item) => item.code === operatorCode);
  const knownCircle = rechargeCircles.items.some((item) => item.code === circleCode);
  return {
    version: "sim-1",
    items:
      operator < 0 || !knownCircle
        ? []
        : offers.map(([category, rupees, validity, description], index) => ({
            id: `${operatorCode}_${circleCode}_${index + 1}`,
            category,
            amount: (rupees + 5 * operator) * 100,
            validity,
            description,
          })),
  };
}

const ottOffers = [
  ["monthly", 149, "30 days", "Ad-free HD streaming on 1 screen"],
  ["quarterly", 399, "90 days", "Full HD streaming on 2 screens"],
  ["annual", 999, "365 days", "4K UHD streaming on 4 screens"],
  ["sports", 299, "30 days", "Live sports and entertainment pack"],
] as const;

export function ottPlans({ operatorCode }: z.infer<typeof ottPlansQuerySchema>) {
  const operator = ottOperators.findIndex((item) => item.code === operatorCode);
  return {
    version: "sim-1",
    items:
      operator < 0
        ? []
        : ottOffers.map(([category, rupees, validity, description], index) => ({
            id: `${operatorCode}_OTT_${index + 1}`,
            category,
            amount: (rupees + 10 * operator) * 100,
            validity,
            description,
          })),
  };
}

export function dthCustomerInfo({
  operatorCode,
  number,
}: z.infer<typeof dthCustomerInfoRequestSchema>) {
  if (!dthOperators.some((item) => item.code === operatorCode)) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Unknown DTH operator", {
      reason: "SIM_RECHARGE_DTH_OPERATOR_UNKNOWN",
    });
  }
  if (number.endsWith("0000")) {
    throw new ApplicationError(404, "CUSTOMER_NOT_FOUND", "Subscriber details not found", {
      reason: "SIM_RECHARGE_DTH_SUBSCRIBER_LOOKUP_EMPTY",
    });
  }
  const due = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  return {
    operatorCode,
    number,
    customerName: "Asha Rao",
    balance: 24_500,
    nextDueDate: due,
    planName: "Family HD Pack",
    status: "Active",
  };
}

export function mismatchedRechargePlan(details: RechargeDetails, amount: number) {
  if (details.kind === "ott") {
    return !ottPlans(details).items.some(
      (plan) => plan.id === details.planId && plan.amount === amount,
    );
  }
  if (details.kind !== "prepaid" || details.planId === undefined) return false;
  return !rechargePlans(details).items.some(
    (plan) => plan.id === details.planId && plan.amount === amount,
  );
}
