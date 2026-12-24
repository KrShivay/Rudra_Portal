import { http, HttpResponse } from "msw";
import type {
  FetchBbpsBillApiArg,
  FetchBbpsBillApiResponse,
  ListBbpsBillersApiResponse,
  QuoteBbpsPaymentApiArg,
  QuoteBbpsPaymentApiResponse,
} from "./generated-api";

type Biller = ListBbpsBillersApiResponse["items"][number];
const categories = [
  { code: "electricity", name: "Electricity" },
  { code: "water", name: "Water" },
  { code: "gas", name: "Gas" },
  { code: "broadband", name: "Broadband" },
  { code: "credit_card", name: "Credit card" },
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
    id: "cedar-card",
    name: "Cedar Card",
    category: "credit_card",
    fetchRequired: true,
    amountRule: "partial",
    params: [{ ...account, label: "Card account reference" }],
  },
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
        options: [
          { key: "DIV123", value: "Division 123 (North)" },
          { key: "DIV456", value: "Division 456 (South)" },
        ],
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

export function createBbpsMocks(options?: { initialConsent?: "accepted" | "pending" }) {
  let consentAccepted = (options?.initialConsent ?? "accepted") === "accepted";
  let consentAcceptedAt: string | null = consentAccepted ? new Date().toISOString() : null;
  const complaints: Array<{
    id: string;
    complaintRef: string;
    transactionId: string;
    disposition: string;
    dispositionLabel: string;
    description: string;
    status: "open" | "in_progress" | "resolved" | "rejected";
    resolution: string | null;
    createdAt: string;
    updatedAt: string;
  }> = [];
  const complaintReasons = [
    { code: "TXN_NOT_CREDITED", label: "Amount debited but biller has not updated payment" },
    { code: "DUPLICATE_DEBIT", label: "Customer charged twice for the same bill" },
    { code: "WRONG_ACCOUNT", label: "Payment posted to an incorrect consumer account" },
    { code: "DELAYED_CONFIRMATION", label: "Confirmation pending beyond expected SLA" },
  ];
  const consentMessage =
    "I confirm that I am authorized to collect and submit Bharat Bill Payment System (BBPS) bill payments on behalf of customers and agree to BBPS operating guidelines.";
  const fetched = new Map<
    string,
    { bill: FetchBbpsBillApiResponse; billerId: string; params: Record<string, string> }
  >();

  const quotes = new Map<
    string,
    { quote: QuoteBbpsPaymentApiResponse; body: QuoteBbpsPaymentApiArg["body"] }
  >();

  function validBill(details: Record<string, unknown>, amount: number) {
    const selected = findAccount(details.billerId, details.params);
    if (!selected) return { error: "VALIDATION_ERROR" } as const;
    const { biller, params } = selected;
    const quote = typeof details.fetchRef === "string" ? fetched.get(details.fetchRef) : undefined;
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
    return { biller, bill, params };
  }

  return {
    handlers(
      url: (path: string) => string,
      authorize: () => Response | null,
      problem: (status: number, code: string) => Response,
    ) {
      return [
        http.get(
          url("/portal/bbps/v1/categories"),
          () => authorize() ?? HttpResponse.json({ items: categories }),
        ),
        http.get(url("/portal/bbps/v1/billers"), ({ request }) => {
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
        http.post(url("/portal/bbps/v1/bills/fetch"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          if (!consentAccepted) return problem(403, "BBPS_CONSENT_REQUIRED");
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
            ...(selected.biller.category === "credit_card" && {
              card: { last4: number.slice(-4), network: "visa" },
            }),
            expiresAt: new Date(number.endsWith("9999") ? now - 1000 : now + 300_000).toISOString(),
          };
          fetched.set(bill.fetchRef, { bill, billerId, params });
          return HttpResponse.json(bill);
        }),
        http.post(url("/portal/bbps/v1/payments/quote"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          if (!consentAccepted) return problem(403, "BBPS_CONSENT_REQUIRED");
          const body = (await request.json()) as QuoteBbpsPaymentApiArg["body"];
          const { billAmount } = body;
          const selected = validBill(body, billAmount);
          if (selected.error) return problem(422, selected.error);
          const payerRequired = billAmount >= 50_000;
          const fees: Record<string, number> = {
            electricity: payerRequired ? 700 : 500,
            gas: 200,
            credit_card: 1_000,
          };
          const fee = fees[selected.biller.category] ?? 0;
          const total = billAmount + fee;
          if (!Number.isSafeInteger(billAmount) || billAmount < 1 || total > 100_000_000)
            return problem(422, "AMOUNT_NOT_ALLOWED");
          const quote = {
            quoteRef: crypto.randomUUID(),
            billAmount,
            fee,
            total,
            payerRequired,
            expiresAt: selected.bill?.expiresAt ?? new Date(Date.now() + 300_000).toISOString(),
          };
          quotes.set(quote.quoteRef, { quote, body });
          return HttpResponse.json(quote);
        }),
        http.get(url("/portal/bbps/v1/consent"), () => {
          const denied = authorize();
          if (denied) return denied;
          return HttpResponse.json({
            status: consentAccepted ? "accepted" : "pending",
            message: consentMessage,
            acceptedAt: consentAcceptedAt,
          });
        }),
        http.post(url("/portal/bbps/v1/consent"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const body = (await request.json()) as { accepted?: boolean };
          if (body.accepted !== true) return problem(422, "VALIDATION_ERROR");
          consentAccepted = true;
          consentAcceptedAt = new Date().toISOString();
          return HttpResponse.json({
            status: "accepted",
            message: consentMessage,
            acceptedAt: consentAcceptedAt,
          });
        }),
        http.get(url("/portal/bbps/v1/complaints/reasons"), () => {
          const denied = authorize();
          if (denied) return denied;
          return HttpResponse.json({ items: complaintReasons });
        }),
        http.post(url("/portal/bbps/v1/complaints"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const body = (await request.json()) as {
            transactionId: string;
            disposition: string;
            description: string;
          };
          const reason = complaintReasons.find((r) => r.code === body.disposition);
          if (!reason || !body.description || body.description.trim().length < 5) {
            return problem(422, "VALIDATION_ERROR");
          }
          if (complaints.some((c) => c.transactionId === body.transactionId)) {
            return problem(409, "COMPLAINT_ALREADY_EXISTS");
          }
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          const created = {
            id,
            complaintRef: `CMP-${id.slice(0, 8).toUpperCase()}`,
            transactionId: body.transactionId,
            disposition: reason.code,
            dispositionLabel: reason.label,
            description: body.description.trim(),
            status: "open" as const,
            resolution: null,
            createdAt: now,
            updatedAt: now,
          };
          complaints.unshift(created);
          return HttpResponse.json(created, { status: 201 });
        }),
        http.get(url("/portal/bbps/v1/complaints"), ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const sp = new URL(request.url).searchParams;
          const status = sp.get("status");
          const search = sp.get("search")?.toLowerCase();
          const filtered = complaints.filter(
            (c) =>
              (!status || c.status === status) &&
              (!search ||
                c.complaintRef.toLowerCase().includes(search) ||
                c.description.toLowerCase().includes(search) ||
                c.transactionId.toLowerCase().includes(search)),
          );
          return HttpResponse.json({ items: filtered, nextCursor: null });
        }),
      ];
    },
    details(details: Record<string, unknown>, amount: number) {
      const snapshot =
        typeof details.quoteRef === "string" ? quotes.get(details.quoteRef) : undefined;
      if (
        !snapshot ||
        Date.parse(snapshot.quote.expiresAt) <= Date.now() ||
        amount !== snapshot.quote.total ||
        snapshot.body.billerId !== details.billerId ||
        snapshot.body.fetchRef !== details.fetchRef ||
        JSON.stringify(snapshot.body.params) !== JSON.stringify(details.params) ||
        snapshot.quote.payerRequired !== Boolean(details.payer)
      )
        return { error: "VALIDATION_ERROR" } as const;
      const { quote } = snapshot;
      const selected = validBill(details, quote.billAmount);
      if (selected.error) return { error: selected.error };
      const { biller, bill, params } = selected;
      const payer = details.payer as { documentNumber?: string } | undefined;
      return {
        error: undefined,
        billerName: biller.name,
        category: biller.category,
        params,
        billAmount: quote.billAmount,
        fee: quote.fee,
        ...(payer?.documentNumber && {
          payerDocumentMasked: `••••${payer.documentNumber.slice(-4)}`,
        }),
        ...(bill?.card && { card: bill.card }),
        ...(bill?.customerName && { customerName: bill.customerName }),
        ...(bill?.billNumber && { billNumber: bill.billNumber }),
      };
    },
  };
}
