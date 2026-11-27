import type { z } from "zod";
import type {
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
  { code: "DEMO_DTH", name: "Demo DTH" },
  { code: "SAMPLE_TV", name: "Sample Satellite" },
  { code: "EXAMPLE_TV", name: "Example TV" },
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
  return {
    items: (kind === "dth" ? dthOperators : mobileOperators).map((op) => ({ ...op, kind })),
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

export function mismatchedRechargePlan(details: RechargeDetails, amount: number) {
  if (details.kind !== "prepaid" || details.planId === undefined) return false;
  return !rechargePlans(details).items.some(
    (plan) => plan.id === details.planId && plan.amount === amount,
  );
}
