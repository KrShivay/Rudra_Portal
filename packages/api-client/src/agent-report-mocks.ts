import { http, HttpResponse } from "msw";
import type {
  GetCommissionEarningsApiResponse,
  GetCommissionPlanApiResponse,
  GetRefundApiResponse,
  ListRefundsApiResponse,
} from "./generated-api";

const dayMs = 86_400_000;
const istDate = (time: number) => new Date(time + 330 * 60_000).toISOString().slice(0, 10);
const plan: GetCommissionPlanApiResponse["items"] = [
  {
    service: "bbps",
    label: "Bill payments",
    slabs: [
      {
        minAmount: 1,
        maxAmount: 50_000,
        kind: "commission",
        rate: { type: "flat", amount: 125 },
        tdsNote: "Gross amount before any applicable TDS.",
        gstNote: null,
      },
      {
        minAmount: 50_001,
        maxAmount: null,
        kind: "commission",
        rate: { type: "percent", basisPoints: 30 },
        tdsNote: "Gross amount before any applicable TDS.",
        gstNote: null,
      },
    ],
  },
  {
    service: "settlement",
    label: "Settlement (IMPS)",
    slabs: [
      {
        minAmount: 1,
        maxAmount: 2_500_000,
        kind: "charge",
        rate: { type: "flat", amount: 600 },
        tdsNote: null,
        gstNote: "GST at 18% is added to the charge.",
      },
    ],
  },
];

export function agentReportHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  problem: (status: number, code: string) => Response,
  entitled: readonly string[],
  now: number,
) {
  const refunds = (["reversed", "pending", "released"] as const).map(
    (status, index): GetRefundApiResponse => {
      const id = `00000000-0000-4000-8000-00000000020${index}`;
      const at = new Date(now - index * dayMs).toISOString();
      return {
        id,
        service: index === 0 ? "recharge" : "bbps",
        amount: 25_000 + 5_000 * index,
        status,
        requestedAt: at,
        originalTransaction: {
          id,
          amount: 25_000 + 5_000 * index,
          state: status === "released" ? "failed" : status,
          createdAt: at,
        },
        reason:
          status === "reversed"
            ? "The partner reversed the payment."
            : status === "released"
              ? "The wallet hold was released."
              : "Waiting for the partner.",
        refundReference: status === "reversed" ? "SIM-RF-201" : null,
        creditedAt: status === "reversed" ? at : null,
      };
    },
  );
  const getRange = (filters: URLSearchParams) => {
    const from = filters.get("from") ?? "";
    const to = filters.get("to") ?? "";
    const days = (Date.parse(to) - Date.parse(from)) / dayMs;
    return /^\d{4}-\d{2}-\d{2}$/.test(from) &&
      /^\d{4}-\d{2}-\d{2}$/.test(to) &&
      days >= 0 &&
      days < 31
      ? { from, to }
      : null;
  };

  return [
    http.get(url("/portal/transactions/v1/refunds"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const filters = new URL(request.url).searchParams;
      const range = getRange(filters);
      const service = filters.get("service");
      if (!range) return problem(422, "VALIDATION_ERROR");
      if (service && !entitled.includes(service)) return problem(403, "SERVICE_NOT_ENABLED");
      const status = filters.get("status");
      const cursor = filters.get("cursor");
      const offset = cursor ? Number(cursor) : 0;
      const limit = Number(filters.get("limit") ?? 25);
      if (
        !Number.isInteger(offset) ||
        offset < 0 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
      )
        return problem(422, "VALIDATION_ERROR");
      const matching = refunds.filter((item) => {
        const day = istDate(Date.parse(item.requestedAt));
        return (
          entitled.includes(item.service) &&
          (!service || service === item.service) &&
          (!status || status === item.status) &&
          day >= range.from &&
          day <= range.to
        );
      });
      const items = matching
        .slice(offset, offset + limit)
        .map(({ id, service, status, amount, requestedAt }) => ({
          id,
          service,
          status,
          amount,
          requestedAt,
        }));
      return HttpResponse.json<ListRefundsApiResponse>({
        items,
        nextCursor: offset + limit < matching.length ? String(offset + limit) : null,
      });
    }),
    http.get(url("/portal/transactions/v1/refunds/:id"), ({ params }) => {
      const denied = authorize();
      if (denied) return denied;
      const item = refunds.find(
        ({ id, service }) => id === params.id && entitled.includes(service),
      );
      return item ? HttpResponse.json(item) : problem(404, "NOT_FOUND");
    }),
    http.get(
      url("/portal/commission/v1/commission/plan"),
      () =>
        authorize() ??
        HttpResponse.json<GetCommissionPlanApiResponse>({
          items: plan.filter(({ service }) => entitled.includes(service)),
        }),
    ),
    http.get(url("/portal/commission/v1/commission/earnings"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const range = getRange(new URL(request.url).searchParams);
      if (!range) return problem(422, "VALIDATION_ERROR");
      const items: GetCommissionEarningsApiResponse["items"] = [];
      const today = istDate(now);
      if (entitled.includes("bbps") && range.from <= today && today <= range.to)
        items.push({ service: "bbps", earned: 425, transactionCount: 2 });
      return HttpResponse.json<GetCommissionEarningsApiResponse>({
        ...range,
        earned: items.reduce((total, item) => total + item.earned, 0),
        items,
      });
    }),
  ];
}
