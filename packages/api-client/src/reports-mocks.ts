import { http, HttpResponse } from "msw";
import type {
  GetHomeApiResponse,
  GetTransactionApiResponse,
  ListReportApiResponse,
} from "./generated-api";

type Row = ListReportApiResponse["items"][number];
type Service = ListReportApiResponse["service"];
const paymentServices = ["recharge", "bbps", "bc", "aeps"] as const;
const services = [...paymentServices, "credit", "settlement"] as const;
type SeededService = Exclude<Service, "settlement">;
const states = ["success", "pending", "failed", "reversed"] as const;
const dayMs = 86_400_000;
const istOffset = 330 * 60_000;

const columns = {
  recharge: {
    kind: "prepaid",
    operator: "Example Mobile",
    circle: "Karnataka",
    number: "9999001234",
  },
  bbps: {
    biller: "Cedar Power",
    category: "electricity",
    customerName: "Fictional Customer",
    billNumber: "BILL-1024",
    account: "1200345678",
  },
  bc: {
    kind: "transfer",
    senderMobile: "9999001122",
    senderName: null,
    beneficiaryName: "Fictional Beneficiary",
    bankName: "Example Bank",
    accountNumber: "100020003456",
    ifsc: "EXAM0000001",
    mode: "imps",
    fee: 1_000,
  },
  aeps: {
    kind: "withdrawal",
    bankName: "Example Bank",
    iin: "900001",
    customerMobile: "9999004321",
  },
  credit: { companyAccount: "Example Bank ••0001", mode: "neft", utr: "EXAM261119006789" },
} as const satisfies Record<SeededService, Partial<Row>>;

function reportFixtures(service: SeededService, now: number) {
  const today = Math.floor((now + istOffset) / dayMs) * dayMs - istOffset;
  const elapsedToday = now - today;
  const todayCount = service === "recharge" ? 32 : 3;
  const stateCount = service === "credit" ? 3 : states.length;
  return Array.from({ length: todayCount + 4 }, (_, index) => {
    const at =
      index < todayCount
        ? today + Math.floor((elapsedToday * (todayCount - index)) / todayCount)
        : today - (index - todayCount + 1) * dayMs;
    const createdAt = new Date(at).toISOString();
    const state = states[index % stateCount]!;
    const completedAt = state === "pending" ? null : createdAt;
    const amount = 20_000 + index * 1_000;
    const serviceIndex = services.indexOf(service) + 1;
    return {
      ...columns[service],
      id: `00000000-0000-4000-800${serviceIndex}-${String(todayCount + 4 - index).padStart(12, "0")}`,
      service,
      createdAt,
      completedAt,
      amount,
      total: amount + (service === "bc" ? columns.bc.fee : 0),
      state,
      reasonCode: state === "failed" ? ("PARTNER_DECLINED" as const) : null,
      reference:
        service !== "credit" && state === "success" ? `DEMO-${serviceIndex}-${index + 1}` : null,
      ...(service === "credit" && {
        depositDate: new Date(at + istOffset).toISOString().slice(0, 10),
        decidedAt: completedAt,
      }),
    } satisfies Row;
  });
}

// Home feed rows that match the report and receipt fixtures (same ids, newest first).
export function recentReportTransactions(now: number): GetHomeApiResponse["recentTransactions"] {
  const picks = [
    ["bbps", 0],
    ["recharge", 0],
    ["bc", 1],
    ["aeps", 2],
    ["bbps", 3],
  ] as const;
  return picks
    .map(([service, index]) => {
      const { id, amount, state, createdAt } = reportFixtures(service, now)[index]!;
      return { id, service, amount, state, createdAt };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function reportTransactionDetail(
  id: string,
  now: number,
): GetTransactionApiResponse | undefined {
  for (const service of paymentServices) {
    const row = reportFixtures(service, now).find((item) => item.id === id);
    if (!row) continue;

    const { amount, state, reasonCode, reference, createdAt, completedAt } = row;
    const detail = {
      id,
      service,
      amount,
      state,
      reason: reasonCode && { code: reasonCode },
      partnerRef: reference,
      createdAt,
      updatedAt: completedAt ?? createdAt,
      completedAt,
      reversedAt: state === "reversed" ? completedAt : null,
      relatedRefundReference: null,
    };
    if (state !== "success" || !reference || !completedAt) return detail;

    const receipt = { amount, completedAt };
    switch (service) {
      case "recharge": {
        const { kind, operator, circle, number } = columns.recharge;
        return {
          ...detail,
          receipt: {
            ...receipt,
            kind,
            operatorName: operator,
            circleName: circle,
            number,
            operatorRef: reference,
          },
        };
      }
      case "bbps": {
        const { biller, category, customerName, billNumber, account } = columns.bbps;
        return {
          ...detail,
          bbpsReceipt: {
            ...receipt,
            bbpsRef: reference,
            billerName: biller,
            category,
            params: { accountNumber: account },
            customerName,
            billNumber,
          },
        };
      }
      case "bc": {
        const { kind, senderMobile, beneficiaryName, bankName, accountNumber, ifsc, mode, fee } =
          columns.bc;
        return {
          ...detail,
          dmtReceipt: {
            ...receipt,
            bankRef: reference,
            utr: `UTR-${reference}`,
            kind,
            senderMobile,
            beneficiaryName,
            bankName,
            accountNumber,
            ifsc,
            mode,
            fee,
          },
        };
      }
      case "aeps": {
        const { kind, bankName, customerMobile } = columns.aeps;
        return {
          ...detail,
          aepsReceipt: {
            ...receipt,
            rrn: reference,
            kind,
            bankName,
            aadhaarMasked: "XXXXXXXX0124",
            customerMobile,
          },
        };
      }
    }
  }
}

function cursor({ createdAt, id }: Row) {
  return btoa(JSON.stringify([createdAt, id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function reportsHandlers(
  url: (path: string) => string,
  scenario: string,
  authorize: () => Response | null,
  problem: (status: number, code: string) => Response,
  now: number,
  settlementRows: () => Row[],
) {
  return [
    ...(["/reports", "/reports/export"] as const).map((path) =>
      http.get(url(path), ({ request }) => {
        if (scenario === "server-error") return problem(500, "INTERNAL_ERROR");
        const denied = authorize();
        if (denied) return denied;

        const query = new URL(request.url).searchParams;
        const service = services.find((value) => value === query.get("service"));
        const from = Date.parse(`${query.get("from")}T00:00:00+05:30`);
        const to = Date.parse(`${query.get("to")}T00:00:00+05:30`) + dayMs;
        const limit = Number(query.get("limit") ?? 25);
        const state = query.get("state");
        const search = query.get("search")?.trim().toLowerCase();
        const sort = query.get("sort");
        const direction = query.get("direction") === "asc" ? 1 : -1;
        if (
          !service ||
          !Number.isFinite(from) ||
          !Number.isFinite(to) ||
          to <= from ||
          to - from > 31 * dayMs ||
          ![10, 25, 50].includes(limit) ||
          (state !== null && !states.some((value) => value === state))
        )
          return problem(422, "VALIDATION_ERROR");

        const fixtures: Row[] =
          service === "settlement"
            ? settlementRows().sort(
                (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
              )
            : service === "aeps" && scenario === "empty-list"
              ? []
              : reportFixtures(service, now);
        const matching = fixtures
          .filter((row) => {
            const at = Date.parse(row.createdAt);
            return (
              from <= at &&
              at < to &&
              (state === null || row.state === state) &&
              (!search ||
                [row.id, row.reference, row.billNumber, row.utr].some((reference) =>
                  reference?.toLowerCase().includes(search),
                ))
            );
          })
          .sort((a, b) => {
            const difference =
              sort === "amount"
                ? a.amount - b.amount
                : sort === "status"
                  ? a.state.localeCompare(b.state)
                  : a.createdAt.localeCompare(b.createdAt);
            return direction * (difference || a.id.localeCompare(b.id));
          });
        if (path === "/reports/export") {
          if (matching.length > 5000) return problem(422, "VALIDATION_ERROR");
          const csv = [
            "id,state,amount",
            ...matching.map(
              ({ id, state, amount }) => `${id},${state},${(amount / 100).toFixed(2)}`,
            ),
          ].join("\r\n");
          return new HttpResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
        }
        const counts = { success: 0, pending: 0, failed: 0, reversed: 0 };
        for (const row of matching) counts[row.state]++;
        const previousCursor = query.get("cursor");
        const previous =
          previousCursor === null
            ? -1
            : matching.findIndex((row) => cursor(row) === previousCursor);
        if (previousCursor !== null && previous === -1) return problem(422, "VALIDATION_ERROR");
        const offset = previous + 1;
        const items = matching.slice(offset, offset + limit);
        const last = items.at(-1);
        return HttpResponse.json({
          service,
          items,
          counts,
          nextCursor: matching.length > offset + limit && last ? cursor(last) : null,
        } satisfies ListReportApiResponse);
      }),
    ),
  ];
}
