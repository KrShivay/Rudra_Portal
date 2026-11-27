import { http, HttpResponse } from "msw";
import type {
  FetchBbpsBillApiArg,
  FetchBbpsBillApiResponse,
  ListBbpsBillersApiResponse,
} from "./generated-api";

type Biller = ListBbpsBillersApiResponse["items"][number];
const categories = [
  { code: "electricity", name: "Electricity" },
  { code: "water", name: "Water" },
  { code: "gas", name: "Gas" },
  { code: "broadband", name: "Broadband" },
];
const account = {
  name: "accountNumber",
  label: "Account number",
  regex: "[0-9]{8,12}",
  required: true,
  maxLength: 12,
};
const billers: Biller[] = [
  {
    id: "cedar-power",
    name: "Cedar Power",
    category: "electricity",
    fetchRequired: true,
    amountRule: "exact",
    params: [account],
  },
  {
    id: "harbour-electric",
    name: "Harbour Electric",
    category: "electricity",
    fetchRequired: true,
    amountRule: "partial",
    params: [
      account,
      {
        name: "division",
        label: "Division code",
        regex: "[A-Z0-9]{6}",
        required: true,
        maxLength: 6,
      },
    ],
  },
  {
    id: "meadow-energy",
    name: "Meadow Energy",
    category: "electricity",
    fetchRequired: false,
    amountRule: "any",
    params: [account],
  },
  {
    id: "fern-electric",
    name: "Fern Electric",
    category: "electricity",
    fetchRequired: true,
    amountRule: "exact",
    params: [account],
  },
  {
    id: "summit-electric",
    name: "Summit Electric",
    category: "electricity",
    fetchRequired: true,
    amountRule: "partial",
    params: [account],
  },
  {
    id: "linden-water",
    name: "Linden Water",
    category: "water",
    fetchRequired: true,
    amountRule: "partial",
    params: [account],
  },
  {
    id: "orchard-gas",
    name: "Orchard Gas",
    category: "gas",
    fetchRequired: true,
    amountRule: "exact",
    params: [account],
  },
  {
    id: "spruce-fibre",
    name: "Spruce Fibre",
    category: "broadband",
    fetchRequired: false,
    amountRule: "any",
    params: [account],
  },
  {
    id: "ridge-broadband",
    name: "Ridge Broadband",
    category: "broadband",
    fetchRequired: true,
    amountRule: "any",
    params: [account],
  },
];

function findAccount(billerId: unknown, input: unknown) {
  const biller = billers.find(({ id }) => id === billerId);
  if (!biller || !input || typeof input !== "object") return;
  const params = input as Record<string, unknown>;
  if (!Object.keys(params).every((name) => biller.params.some((field) => field.name === name)))
    return;
  const valid = biller.params.every(({ name, required, regex }) => {
    const value = params[name];
    return value === undefined
      ? !required
      : typeof value === "string" && new RegExp(`^(?:${regex})$`, "u").test(value);
  });
  if (valid) return { biller, params: params as Record<string, string> };
}

export function createBbpsMocks() {
  const fetched = new Map<
    string,
    { bill: FetchBbpsBillApiResponse; billerId: string; params: Record<string, string> }
  >();

  return {
    handlers(
      url: (path: string) => string,
      authorize: () => Response | null,
      problem: (status: number, code: string) => Response,
    ) {
      return [
        http.get(
          url("/bbps/categories"),
          () => authorize() ?? HttpResponse.json({ items: categories }),
        ),
        http.get(url("/bbps/billers"), ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const {
            category,
            q = "",
            cursor,
          } = Object.fromEntries(new URL(request.url).searchParams);
          const term = q.toLowerCase();
          const matches = billers.filter(
            (biller) =>
              (!category || biller.category === category) &&
              (biller.name.toLowerCase().includes(term) || biller.id.includes(term)),
          );
          const offset = cursor ? matches.findIndex(({ id }) => id === cursor) + 1 : 0;
          if (cursor && offset === 0) return problem(422, "VALIDATION_ERROR");
          const items = matches.slice(offset, offset + 4);
          return HttpResponse.json({
            items,
            nextCursor: offset + items.length < matches.length ? items.at(-1)!.id : null,
          });
        }),
        http.post(url("/bbps/bills/fetch"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const { billerId, params } = (await request.json()) as FetchBbpsBillApiArg["body"];
          const selected = findAccount(billerId, params);
          if (!selected?.biller.fetchRequired) return problem(422, "VALIDATION_ERROR");
          const number = params.accountNumber;
          if (number.endsWith("0000")) return problem(404, "BILL_NOT_FOUND");
          const now = Date.now();
          const bill: FetchBbpsBillApiResponse = {
            fetchRef: crypto.randomUUID(),
            customerName: "Asha Rao",
            billNumber: `BILL-${number.slice(-4)}`,
            billDate: new Date(now).toISOString().slice(0, 10),
            dueDate: new Date(now + 7 * 86_400_000).toISOString().slice(0, 10),
            amount: 48_600,
            ...(selected.biller.amountRule !== "exact" && {
              minAmount: 1000,
              maxAmount: selected.biller.amountRule === "partial" ? 48_600 : 100_000,
            }),
            expiresAt: new Date(number.endsWith("9999") ? now - 1000 : now + 300_000).toISOString(),
          };
          fetched.set(bill.fetchRef, { bill, billerId, params });
          return HttpResponse.json(bill);
        }),
      ];
    },
    details(details: Record<string, unknown>, amount: number) {
      const selected = findAccount(details.billerId, details.params);
      if (!selected) return { error: "VALIDATION_ERROR" } as const;
      const { biller, params } = selected;
      const quote =
        typeof details.fetchRef === "string" ? fetched.get(details.fetchRef) : undefined;
      if (biller.fetchRequired || details.fetchRef !== undefined) {
        if (
          !quote ||
          quote.billerId !== biller.id ||
          Date.parse(quote.bill.expiresAt) <= Date.now() ||
          Object.keys(params).length !== Object.keys(quote.params).length ||
          Object.entries(params).some(([key, value]) => quote.params[key] !== value)
        )
          return { error: "VALIDATION_ERROR" } as const;
      }
      const bill = quote?.bill;
      if (
        bill &&
        (biller.amountRule === "exact"
          ? amount !== bill.amount
          : amount < (bill.minAmount ?? 1) || amount > (bill.maxAmount ?? Number.MAX_SAFE_INTEGER))
      )
        return { error: "AMOUNT_NOT_ALLOWED" } as const;
      return {
        billerName: biller.name,
        category: biller.category,
        params,
        ...(bill?.customerName && { customerName: bill.customerName }),
        ...(bill?.billNumber && { billNumber: bill.billNumber }),
      };
    },
  };
}
