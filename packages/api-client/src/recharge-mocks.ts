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
  { code: "DEMO_DTH", name: "Demo DTH" },
  { code: "SAMPLE_TV", name: "Sample Satellite" },
  { code: "EXAMPLE_TV", name: "Example TV" },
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
  kind === "prepaid" || kind === "postpaid" || kind === "dth";
const operators = (kind: Kind) => (kind === "dth" ? dth : mobile);

export function rechargeMockDetails(details: Record<string, unknown>, amount: number) {
  const { kind, circleCode, operatorCode, number, planId } = details;
  if (!isKind(kind) || typeof number !== "string") return;
  if (!(kind === "dth" ? subscriberId : mobileNumber).test(number)) return;
  if (
    Object.keys(details).some(
      (key) => !["kind", "circleCode", "operatorCode", "number", "planId"].includes(key),
    )
  )
    return;
  const operator = operators(kind).find(({ code }) => code === operatorCode);
  const circle = circles.items.find(({ code }) => code === circleCode);
  if (!operator || (kind === "prepaid" && !circle) || (circleCode !== undefined && !circle)) return;
  if (
    planId !== undefined &&
    (kind !== "prepaid" || typeof planId !== "string" || planId.length > 32)
  )
    return;
  const plan =
    planId === undefined || !circle
      ? undefined
      : plans(operator.code, circle.code).items.find(({ id }) => id === planId);
  return {
    kind,
    operatorName: operator.name,
    ...(circle && { circleName: circle.name }),
    number,
    mismatch: planId !== undefined && plan?.amount !== amount,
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
    http.get(url("/recharge/operators"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const kind = new URL(request.url).searchParams.get("kind");
      if (!isKind(kind)) return problem(422, "VALIDATION_ERROR");
      return HttpResponse.json({
        items: operators(kind).map((op) => ({ ...op, kind })),
      } satisfies ListRechargeOperatorsApiResponse);
    }),
    http.get(url("/recharge/circles"), () => authorize() ?? HttpResponse.json(circles)),
    http.post(url("/recharge/lookup"), async ({ request }) => {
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
    http.get(url("/recharge/plans"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const query = new URL(request.url).searchParams;
      return HttpResponse.json(
        plans(query.get("operatorCode") ?? "", query.get("circleCode") ?? ""),
      );
    }),
  ];
}
