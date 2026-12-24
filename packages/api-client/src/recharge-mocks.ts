import { http, HttpResponse } from "msw";
import type {
  GetTransactionApiResponse,
  ListRechargeCirclesApiResponse,
  ListRechargeOperatorsApiResponse,
  ListRechargePlansApiResponse,
  LookupRechargeNumberApiArg,
} from "./generated-api";

type Receipt = NonNullable<GetTransactionApiResponse["receipt"]>;
type Kind = Receipt["kind"];
const mobile = [
  { code: "FICTIONAL", name: "Fictional Mobile" },
  { code: "SAMPLE", name: "Sample Telecom" },
  { code: "EXAMPLE", name: "Example Wireless" },
];
const dth = [
  { code: "DEMO_DTH", name: "Demo DTH", minAmountPaise: 5_000, maxAmountPaise: 999_900 },
  { code: "SAMPLE_TV", name: "Sample Satellite", minAmountPaise: 15_000, maxAmountPaise: 999_900 },
  { code: "EXAMPLE_TV", name: "Example TV", minAmountPaise: 15_000, maxAmountPaise: 999_900 },
];
const ott = [
  { code: "STREAM_PLUS", name: "StreamPlus", minAmountPaise: 14_900, maxAmountPaise: 149_900 },
  { code: "CINE_BOX", name: "CineBox", minAmountPaise: 9_900, maxAmountPaise: 99_900 },
  { code: "PLAY_MAX", name: "PlayMax", minAmountPaise: 19_900, maxAmountPaise: 199_900 },
];
const circles: ListRechargeCirclesApiResponse = {
  items: [
    { code: "DL", name: "Delhi" },
    { code: "MH", name: "Maharashtra" },
    { code: "KA", name: "Karnataka" },
    { code: "WB", name: "West Bengal" },
  ],
};
const mobileNumber = /^[6-9][0-9]{9}$/;
const subscriberId = /^[A-Za-z0-9]{6,16}$/;
const isKind = (kind: unknown): kind is Kind =>
  kind === "prepaid" || kind === "postpaid" || kind === "dth" || kind === "ott";
const operators = (kind: Kind) => {
  if (kind === "dth") return dth;
  if (kind === "ott") return ott;
  const limits =
    kind === "postpaid"
      ? { minAmountPaise: 10_000, maxAmountPaise: 1_000_000 }
      : { minAmountPaise: 1_000, maxAmountPaise: 500_000 };
  return mobile.map((op) => ({ ...op, ...limits }));
};

export function rechargeMockDetails(details: Record<string, unknown>, amount: number) {
  const { kind, circleCode, operatorCode, number, email, planId } = details;
  if (!isKind(kind) || typeof number !== "string") return;
  if (!(kind === "dth" ? subscriberId : mobileNumber).test(number)) return;
  if (
    Object.keys(details).some(
      (key) => !["kind", "circleCode", "operatorCode", "number", "email", "planId"].includes(key),
    )
  )
    return;
  const operator = operators(kind).find(({ code }) => code === operatorCode);
  const circle = circles.items.find(({ code }) => code === circleCode);
  if (!operator || (kind === "prepaid" && !circle) || (circleCode !== undefined && !circle)) return;
  if (kind === "ott" && (typeof email !== "string" || !email.includes("@"))) return;
  if (
    planId !== undefined &&
    ((kind !== "prepaid" && kind !== "ott") || typeof planId !== "string" || planId.length > 32)
  )
    return;
  const plan =
    planId === undefined
      ? undefined
      : kind === "ott"
        ? ottPlans(operator.code).items.find(({ id }) => id === planId)
        : circle
          ? plans(operator.code, circle.code).items.find(({ id }) => id === planId)
          : undefined;
  return {
    kind,
    operatorName: operator.name,
    ...(circle && { circleName: circle.name }),
    number,
    mismatch: planId !== undefined && plan?.amount !== amount,
  };
}

function ottPlans(operatorCode: string): ListRechargePlansApiResponse {
  const index = ott.findIndex(({ code }) => code === operatorCode);
  return {
    version: "mock-1",
    items:
      index < 0
        ? []
        : [
            ["monthly", 149, "30 days", "Ad-free HD streaming on 1 screen"],
            ["quarterly", 399, "90 days", "Full HD streaming on 2 screens"],
            ["annual", 999, "365 days", "4K UHD streaming on 4 screens"],
            ["sports", 299, "30 days", "Live sports and entertainment pack"],
          ].map(([category, rupees, validity, description], position) => ({
            id: `${operatorCode}_OTT_${position + 1}`,
            category: String(category),
            amount: (Number(rupees) + index * 10) * 100,
            validity: String(validity),
            description: String(description),
          })),
  };
}

function plans(operatorCode: string, circleCode: string): ListRechargePlansApiResponse {
  const index = mobile.findIndex(({ code }) => code === operatorCode);
  return {
    version: "mock-1",
    items:
      index < 0 || !circles.items.some(({ code }) => code === circleCode)
        ? []
        : [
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
          ].map(([category, rupees, validity, description], position) => ({
            id: `${operatorCode}_${circleCode}_${position + 1}`,
            category: String(category),
            amount: (Number(rupees) + index * 5) * 100,
            validity: String(validity),
            description: String(description),
          })),
  };
}

export function rechargeHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  problem: (status: number, code: string) => Response,
) {
  return [
    http.get(url("/portal/recharge/v1/operators"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const kind = new URL(request.url).searchParams.get("kind");
      if (!isKind(kind)) return problem(422, "VALIDATION_ERROR");
      return HttpResponse.json({
        items: operators(kind).map((op) => ({ ...op, kind })),
      } satisfies ListRechargeOperatorsApiResponse);
    }),
    http.get(url("/portal/recharge/v1/circles"), () => authorize() ?? HttpResponse.json(circles)),
    http.post(url("/portal/recharge/v1/lookup"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const { number } = (await request.json()) as LookupRechargeNumberApiArg["body"];
      if (!mobileNumber.test(number)) return problem(422, "VALIDATION_ERROR");
      const prefix = Number(number.slice(0, 2));
      if (prefix === 60) return problem(404, "NOT_FOUND");
      return HttpResponse.json({
        operatorCode: mobile[prefix % mobile.length].code,
        circleCode: circles.items[prefix % circles.items.length].code,
      });
    }),
    http.get(url("/portal/recharge/v1/plans"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const query = new URL(request.url).searchParams;
      return HttpResponse.json(
        plans(query.get("operatorCode") ?? "", query.get("circleCode") ?? ""),
      );
    }),
    http.get(url("/portal/recharge/v1/ott/plans"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const query = new URL(request.url).searchParams;
      return HttpResponse.json(ottPlans(query.get("operatorCode") ?? ""));
    }),
    http.post(url("/portal/recharge/v1/dth/customer-info"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const { operatorCode, number } = (await request.json()) as {
        operatorCode: string;
        number: string;
      };
      if (!dth.some((op) => op.code === operatorCode) || !subscriberId.test(number)) {
        return problem(422, "VALIDATION_ERROR");
      }
      if (number.endsWith("0000")) return problem(404, "CUSTOMER_NOT_FOUND");
      return HttpResponse.json({
        operatorCode,
        number,
        customerName: "Asha Rao",
        balance: 24_500,
        nextDueDate: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
        planName: "Family HD Pack",
        status: "Active",
      });
    }),
  ];
}
