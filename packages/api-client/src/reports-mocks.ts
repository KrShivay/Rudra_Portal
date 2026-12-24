import { http, HttpResponse } from "msw";
import type {
  GetCmsPaymentApiResponse,
  GetDynamicQrApiResponse,
  GetHomeApiResponse,
  GetLicPaymentApiResponse,
  GetNetworkTransferApiResponse,
  GetPgPaymentApiResponse,
  GetTransactionApiResponse,
  GetUpiCollectionApiResponse,
  ListReportApiResponse,
} from "./generated-api";

type Row = ListReportApiResponse["items"][number];
type Service = ListReportApiResponse["service"];
type ReportFilter = NonNullable<ListReportApiResponse["filters"]>[number];
const paymentServices = ["recharge", "bbps", "bc", "aeps"] as const;
const services = [
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
  "upi",
  "pg",
  "insurance",
  "cms",
  "network",
  "credit",
] as const satisfies readonly Service[];
type SeededService = Exclude<Service, "settlement">;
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
  upi: {
    customerMobile: "9999002211",
    fee: 100,
    commission: 60,
  },
  pg: {
    kind: "card",
    cardType: "debit",
    cardNetwork: "Visa",
    fee: 150,
    accountNumber: "••••3456",
  },
  insurance: {
    policyNumber: "910000101",
    fee: 500,
  },
  cms: {
    biller: "Example Finance",
    account: "LOAN100234",
    fee: 500,
  },
  network: {
    kind: "credit",
    counterpartyId: "00000000-0000-4000-8000-000000000001",
    counterpartyName: "Asha Fictional",
    counterpartyMobile: "9000000010",
    remarks: "Stock top-up",
    fee: 0,
  },
  credit: { companyAccount: "Example Bank ••0001", mode: "neft", utr: "EXAM261119006789" },
} as const satisfies Record<SeededService, Partial<Row>>;

const pgCards = [
  { kind: "card", cardType: "debit", cardNetwork: "Visa" },
  { kind: "card", cardType: "credit", cardNetwork: "Mastercard" },
  { kind: "card", cardType: "debit", cardNetwork: "RuPay" },
  { kind: "net_banking", cardType: null, cardNetwork: null },
] as const;

const rechargeKinds = ["prepaid", "postpaid", "dth"] as const;
const aepsKinds = ["withdrawal", "balance", "mini_statement", "aadhaar_pay"] as const;
const bbpsCategories = ["electricity", "water", "gas", "broadband"] as const;
const creditModes = ["neft", "rtgs", "imps", "cash"] as const;

function serviceSpecificRow(service: SeededService, index: number, amount: number): Partial<Row> {
  switch (service) {
    case "recharge":
      return {
        ...columns.recharge,
        kind: index === 0 ? "prepaid" : rechargeKinds[index % rechargeKinds.length],
      };
    case "bbps":
      return {
        ...columns.bbps,
        category: index === 0 ? "electricity" : bbpsCategories[index % bbpsCategories.length],
      };
    case "aeps":
      return {
        ...columns.aeps,
        kind: index === 0 ? "withdrawal" : aepsKinds[index % aepsKinds.length],
      };
    case "upi":
      return {
        ...columns.upi,
        total: amount + columns.upi.fee,
        walletCredit: amount + columns.upi.fee + columns.upi.commission,
      };
    case "pg": {
      const card = pgCards[index % pgCards.length]!;
      return {
        ...columns.pg,
        ...card,
        settlementAmount: amount - columns.pg.fee,
        total: amount,
      };
    }
    case "insurance":
      return {
        ...columns.insurance,
        policyNumber: `91000010${index + 1}`,
        total: amount + columns.insurance.fee,
      };
    case "cms":
      return {
        biller: index % 2 === 0 ? "Example Finance" : "Example Company",
        account: index % 2 === 0 ? `LOAN10023${index}` : `987650000${index}`,
        fee: index % 2 === 0 ? 500 : 200,
        total: amount + (index % 2 === 0 ? 500 : 200),
      };
    case "network": {
      const sent = index % 2 === 0;
      const kind = index % 3 === 1 ? "inter_network" : "credit";
      const fee = sent && kind === "inter_network" ? 200 : 0;
      return {
        ...columns.network,
        kind,
        transferDirection: sent ? "sent" : "received",
        fee,
        total: amount + fee,
      };
    }
    case "credit":
      return {
        ...columns.credit,
        mode: index === 0 ? "neft" : creditModes[index % creditModes.length],
      };
    default:
      return columns[service];
  }
}

function reportFixtures(service: SeededService, now: number, includeDynamicQr = false) {
  const today = Math.floor((now + istOffset) / dayMs) * dayMs - istOffset;
  const elapsedToday = now - today;
  const todayCount = service === "recharge" ? 32 : 3;
  const rows = Array.from({ length: todayCount + 4 }, (_, index) => {
    const at =
      index < todayCount
        ? today + Math.floor((elapsedToday * (todayCount - index)) / todayCount)
        : today - (index - todayCount + 1) * dayMs;
    const createdAt = new Date(at).toISOString();
    const state: Row["state"] = "success";
    const completedAt = createdAt;
    const amount = 20_000 + index * 1_000;
    const serviceIndex = services.indexOf(service) + 1;
    const extra = serviceSpecificRow(service, index, amount);
    const noRef = service === "credit" || service === "network";
    const reference = !noRef
      ? service === "upi"
        ? `UPI20261119000${index + 1}`
        : service === "pg"
          ? `PG-DEMO-${index + 1}`
          : service === "insurance"
            ? `LIC-DEMO-${index + 1}`
            : service === "cms"
              ? `CMS-DEMO-${index + 1}`
              : `DEMO-${serviceIndex}-${index + 1}`
      : null;
    return {
      ...extra,
      id: `00000000-0000-4000-800${serviceIndex.toString(16)}-${String(todayCount + 4 - index).padStart(12, "0")}`,
      service,
      createdAt,
      completedAt,
      amount,
      total: extra.total ?? amount + (service === "bc" ? columns.bc.fee : 0),
      state,
      reasonCode: null,
      reference,
      ...(service === "upi" && {
        utr: reference,
        walletCredit: extra.walletCredit ?? amount + 160,
      }),
      ...(service === "credit" && {
        depositDate: new Date(at + istOffset).toISOString().slice(0, 10),
        decidedAt: completedAt,
      }),
    } as Row;
  });
  if (service !== "upi" || !includeDynamicQr) return rows;

  const merchant = rows.map(({ customerMobile: _, ...row }): Row => ({
    ...row,
    id: row.id.replace("-800", "-900"),
    kind: "dynamic_qr",
    reference: `QR${row.utr}`,
    utr: `QR${row.utr}`,
    fee: 500,
    total: row.amount + 500,
    commission: 0,
    walletCredit: row.amount,
  }));
  return [...rows, ...merchant];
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
      reason: reasonCode ? ({ code: reasonCode } as GetTransactionApiResponse["reason"]) : null,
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
        const { operator, circle, number } = columns.recharge;
        return {
          ...detail,
          receipt: {
            ...receipt,
            kind: (row.kind as "prepaid" | "postpaid" | "dth") ?? columns.recharge.kind,
            operatorName: operator,
            circleName: circle,
            number,
            operatorRef: reference,
          },
        };
      }
      case "bbps": {
        const { biller, customerName, billNumber, account } = columns.bbps;
        return {
          ...detail,
          bbpsReceipt: {
            ...receipt,
            bbpsRef: reference,
            billerName: biller,
            category: row.category ?? columns.bbps.category,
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
        const { bankName, customerMobile } = columns.aeps;
        return {
          ...detail,
          aepsReceipt: {
            ...receipt,
            rrn: reference,
            kind:
              (row.kind as "withdrawal" | "balance" | "mini_statement" | "aadhaar_pay") ??
              columns.aeps.kind,
            bankName,
            aadhaarMasked: "XXXXXXXX0124",
            customerMobile,
          },
        };
      }
    }
  }
}

export function reportUpiCollectionDetail(
  id: string,
  now: number,
): GetUpiCollectionApiResponse | undefined {
  const row = reportFixtures("upi", now).find(
    (item) => item.id === id && item.kind !== "dynamic_qr",
  );
  if (!row) return undefined;
  const status = row.state === "reversed" ? "late_refunded" : row.state;
  return {
    id: row.id,
    clientRef: row.id,
    customerMobile: row.customerMobile ?? columns.upi.customerMobile,
    amount: row.amount,
    fee: row.fee ?? columns.upi.fee,
    payable: row.total,
    commission: row.commission ?? columns.upi.commission,
    status,
    reason:
      status === "failed"
        ? { code: "PAYMENT_DECLINED", message: "The customer's bank declined the payment" }
        : status === "late_refunded"
          ? { code: "LATE_PAYMENT", message: "Paid after the QR expired; refunded to the customer" }
          : null,
    qrPayload: `upi://pay?pa=${row.id.slice(0, 8)}@simbank&tr=${row.id}`,
    expiresAt: new Date(Date.parse(row.createdAt) + 120_000).toISOString(),
    utr: row.utr ?? null,
    walletCredit: row.walletCredit ?? null,
    createdAt: row.createdAt,
    updatedAt: row.completedAt ?? row.createdAt,
    paidAt: row.state === "success" || row.state === "reversed" ? row.completedAt : null,
    completedAt: row.completedAt,
  };
}

function reportDynamicQrDetail(row: Row): GetDynamicQrApiResponse {
  return {
    id: row.id,
    clientRef: row.id,
    status: "success",
    reason: null,
    amount: row.amount,
    fee: row.fee ?? 0,
    payable: row.total,
    commission: row.commission ?? 0,
    walletCredit: row.walletCredit ?? null,
    qrPayload: `upi://pay?pa=merchant@simbank&tr=${row.id}`,
    expiresAt: new Date(Date.parse(row.createdAt) + 120_000).toISOString(),
    utr: row.utr ?? null,
    createdAt: row.createdAt,
    updatedAt: row.completedAt ?? row.createdAt,
    paidAt: row.completedAt,
    completedAt: row.completedAt,
  };
}

export function reportPgPaymentDetail(
  id: string,
  now: number,
): GetPgPaymentApiResponse | undefined {
  const row = reportFixtures("pg", now).find((item) => item.id === id);
  if (!row) return undefined;
  const method = row.kind === "net_banking" ? "net_banking" : "card";
  return {
    id: row.id,
    method,
    amount: row.amount,
    fee: row.fee ?? columns.pg.fee,
    settlementAmount: row.settlementAmount ?? row.amount - (row.fee ?? columns.pg.fee),
    card:
      method === "card"
        ? { type: row.cardType ?? "debit", network: row.cardNetwork ?? "Visa" }
        : null,
    status: row.state === "reversed" ? "failed" : row.state,
    reason: row.state === "failed" ? "PAYMENT_DECLINED" : null,
    accountId: "00000000-0000-4000-8000-0000000000a1",
    accountLast4: row.accountNumber?.slice(-4) ?? "3456",
    providerRef: row.reference,
    createdAt: row.createdAt,
    expiresAt: new Date(Date.parse(row.createdAt) + 180_000).toISOString(),
    completedAt: row.completedAt,
  };
}

export function reportLicPaymentDetail(
  id: string,
  now: number,
): GetLicPaymentApiResponse | undefined {
  const row = reportFixtures("insurance", now).find((item) => item.id === id);
  if (!row) return undefined;
  return {
    id: row.id,
    policyNumber: row.policyNumber ?? columns.insurance.policyNumber,
    amount: row.amount,
    fee: row.fee ?? columns.insurance.fee,
    total: row.total,
    status: row.state === "reversed" ? "failed" : row.state,
    reason: row.state === "failed" ? "PARTNER_DECLINED" : null,
    providerRef: row.reference,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

export function reportCmsPaymentDetail(
  id: string,
  now: number,
): GetCmsPaymentApiResponse | undefined {
  const row = reportFixtures("cms", now).find((item) => item.id === id);
  if (!row) return undefined;
  return {
    id: row.id,
    billerId: row.biller === "Example Company" ? "company" : "loan",
    billerName: row.biller ?? columns.cms.biller,
    reference: row.account ?? columns.cms.account,
    amount: row.amount,
    fee: row.fee ?? columns.cms.fee,
    total: row.total,
    status: row.state === "reversed" ? "failed" : row.state,
    reason: row.state === "failed" ? "PARTNER_DECLINED" : null,
    providerRef: row.reference,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

export function reportNetworkTransferDetail(
  id: string,
  now: number,
): GetNetworkTransferApiResponse | undefined {
  const row = reportFixtures("network", now).find((item) => item.id === id);
  if (!row) return undefined;
  return {
    id: row.id,
    kind: row.kind === "inter_network" ? "inter_network" : "credit",
    direction: row.transferDirection ?? "sent",
    counterparty: {
      id: row.counterpartyId ?? columns.network.counterpartyId,
      name: row.counterpartyName ?? columns.network.counterpartyName,
      mobile: row.counterpartyMobile ?? columns.network.counterpartyMobile,
    },
    amount: row.amount,
    fee: row.fee ?? 0,
    total: row.total,
    remarks: row.remarks ?? null,
    status: row.state === "reversed" ? "failed" : row.state,
    reason: row.state === "failed" ? "PARTNER_DECLINED" : null,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function cursor({ createdAt, id }: Row) {
  return btoa(JSON.stringify([createdAt, id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function filtersFor(service: Service, fixtures: readonly Row[]): ReportFilter[] {
  switch (service) {
    case "recharge":
      return [
        {
          key: "kind",
          label: "Type",
          options: [
            { value: "prepaid", label: "Prepaid" },
            { value: "postpaid", label: "Postpaid" },
            { value: "dth", label: "DTH" },
          ],
        },
      ];
    case "bbps": {
      const categories = Array.from(
        new Set(fixtures.map((row) => row.category).filter((v): v is string => Boolean(v))),
      ).sort();
      return categories.length
        ? [
            {
              key: "category",
              label: "Category",
              options: categories.map((value) => ({
                value,
                label: value.charAt(0).toUpperCase() + value.slice(1),
              })),
            },
          ]
        : [];
    }
    case "aeps":
      return [
        {
          key: "kind",
          label: "Type",
          options: [
            { value: "withdrawal", label: "Cash withdrawal" },
            { value: "balance", label: "Balance enquiry" },
            { value: "mini_statement", label: "Mini statement" },
            { value: "aadhaar_pay", label: "Aadhaar Pay" },
          ],
        },
      ];
    case "credit":
      return [
        {
          key: "mode",
          label: "Mode",
          options: [
            { value: "neft", label: "NEFT" },
            { value: "rtgs", label: "RTGS" },
            { value: "imps", label: "IMPS" },
            { value: "cash", label: "Cash deposit" },
          ],
        },
      ];
    case "network":
      return [
        {
          key: "transferDirection",
          label: "Direction",
          options: [
            { value: "sent", label: "Sent" },
            { value: "received", label: "Received" },
          ],
        },
      ];
    case "pg": {
      const networks = Array.from(
        new Set(fixtures.map((row) => row.cardNetwork).filter((v): v is string => Boolean(v))),
      ).sort();
      return [
        {
          key: "cardType",
          label: "Card type",
          options: [
            { value: "debit", label: "Debit card" },
            { value: "credit", label: "Credit card" },
          ],
        },
        ...(networks.length
          ? [
              {
                key: "cardNetwork" as const,
                label: "Card network",
                options: networks.map((value) => ({ value, label: value })),
              },
            ]
          : []),
      ];
    }
    default:
      return [];
  }
}

export function reportsHandlers(
  url: (path: string) => string,
  scenario: string,
  authorize: () => Response | null,
  problem: (status: number, code: string) => Response,
  now: number,
  settlementRows: () => Row[],
  entitled: readonly string[] = services,
  creditRows?: () => Row[],
) {
  const includeDynamicQr = scenario === "dynamic-qr-reports";
  return [
    ...(includeDynamicQr
      ? [
          http.get(url("/portal/upi/v1/dynamic-qr/:id"), ({ params }) => {
            const row = reportFixtures("upi", now, true).find(
              (item) => item.id === params.id && item.kind === "dynamic_qr",
            );
            // Let the Dynamic QR mock handle records created during the session.
            if (!row) return;
            return (
              authorize() ??
              (entitled.includes("upi")
                ? HttpResponse.json(reportDynamicQrDetail(row))
                : problem(403, "SERVICE_NOT_ENABLED"))
            );
          }),
        ]
      : []),
    ...(["/portal/reports/v1/reports", "/portal/reports/v1/reports/export"] as const).map((path) =>
      http.get(url(path), ({ request }) => {
        if (scenario === "server-error") return problem(500, "INTERNAL_ERROR");
        const denied = authorize();
        if (denied) return denied;

        const query = new URL(request.url).searchParams;
        const service = services.find((value) => value === query.get("service"));
        if (!service) return problem(422, "VALIDATION_ERROR");
        if (service !== "credit" && !entitled.includes(service))
          return problem(403, "SERVICE_NOT_ENABLED");

        const from = Date.parse(`${query.get("from")}T00:00:00+05:30`);
        const to = Date.parse(`${query.get("to")}T00:00:00+05:30`) + dayMs;
        const limit = Number(query.get("limit") ?? 25);
        const kind = query.get("kind");
        const category = query.get("category");
        const mode = query.get("mode");
        const transferDirection = query.get("transferDirection");
        const cardType = query.get("cardType");
        const cardNetwork = query.get("cardNetwork");
        const search = query.get("search")?.trim().toLowerCase();
        const sort = query.get("sort");
        const direction = query.get("direction") === "asc" ? 1 : -1;
        if (
          !Number.isFinite(from) ||
          !Number.isFinite(to) ||
          to <= from ||
          to - from > 31 * dayMs ||
          ![10, 25, 50].includes(limit)
        )
          return problem(422, "VALIDATION_ERROR");

        const fixtures: Row[] =
          service === "settlement"
            ? settlementRows().sort(
                (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
              )
            : service === "aeps" && scenario === "empty-list"
              ? []
              : service === "credit" && creditRows
                ? creditRows()
                : reportFixtures(service, now, includeDynamicQr);
        const rangeRows = fixtures.filter((row) => {
          const at = Date.parse(row.createdAt);
          return row.state === "success" && from <= at && at < to;
        });
        const matching = rangeRows
          .filter((row) => {
            return (
              (kind === null || row.kind === kind) &&
              (category === null || row.category === category) &&
              (mode === null || row.mode === mode) &&
              (transferDirection === null || row.transferDirection === transferDirection) &&
              (cardType === null || row.cardType === cardType) &&
              (cardNetwork === null ||
                row.cardNetwork?.toLowerCase() === cardNetwork.toLowerCase()) &&
              (!search ||
                [
                  row.id,
                  row.reference,
                  row.billNumber,
                  row.policyNumber,
                  row.utr,
                  row.account,
                  row.counterpartyId,
                  row.counterpartyMobile,
                ].some((reference) => reference?.toLowerCase().includes(search)))
            );
          })
          .sort((a, b) => {
            const difference =
              sort === "amount" ? a.amount - b.amount : a.createdAt.localeCompare(b.createdAt);
            return direction * (difference || a.id.localeCompare(b.id));
          });
        if (path === "/portal/reports/v1/reports/export") {
          if (matching.length > 5000) return problem(422, "VALIDATION_ERROR");
          const csv = [
            "id,amount",
            ...matching.map(({ id, amount }) => `${id},${(amount / 100).toFixed(2)}`),
          ].join("\r\n");
          return new HttpResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
        }
        const counts = { success: matching.length };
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
          filters: filtersFor(service, rangeRows),
          nextCursor: matching.length > offset + limit && last ? cursor(last) : null,
        } satisfies ListReportApiResponse);
      }),
    ),
  ];
}
