import { http, HttpResponse } from "msw";
import type {
  AddPgAccountApiArg,
  CreatePgSessionApiArg,
  GetPgConfigApiResponse,
  GetPgPaymentApiResponse,
  ListPgAccountsApiResponse,
  QuotePgApiArg,
  SetPgAccountStatusApiArg,
  VerifyPgAccountApiArg,
} from "./generated-api";

type Payment = GetPgPaymentApiResponse;
type Account = ListPgAccountsApiResponse["items"][number];

const config: GetPgConfigApiResponse = {
  minAmount: 10_000,
  maxAmount: 5_000_000,
  sessionValiditySeconds: 180,
  feeSlabs: [
    { method: "card", cardType: "debit", minAmount: 10_000, maxAmount: 200_000, basisPoints: 50 },
    {
      method: "card",
      cardType: "debit",
      minAmount: 200_001,
      maxAmount: 5_000_000,
      basisPoints: 90,
    },
    {
      method: "card",
      cardType: "credit",
      minAmount: 10_000,
      maxAmount: 5_000_000,
      basisPoints: 200,
    },
    {
      method: "net_banking",
      cardType: null,
      minAmount: 10_000,
      maxAmount: 5_000_000,
      basisPoints: 100,
    },
  ],
};
const cards = {
  "4": { type: "debit", network: "Visa" },
  "5": { type: "credit", network: "Mastercard" },
  "6": { type: "debit", network: "RuPay" },
} as const;
const cardFor = (bin: string) =>
  /^\d{6,8}$/.test(bin) ? cards[bin[0] as keyof typeof cards] : undefined;
function quoteFor(input: QuotePgApiArg["body"]) {
  const card = input.method === "card" ? cardFor(input.bin) : null;
  if (card === undefined) return undefined;
  const rule = config.feeSlabs.find(
    (slab) =>
      slab.method === input.method &&
      slab.cardType === (card?.type ?? null) &&
      input.amount >= slab.minAmount &&
      input.amount <= slab.maxAmount,
  );
  if (!rule) return undefined;
  const fee = Math.round((input.amount * rule.basisPoints) / 10000);
  return {
    amount: input.amount,
    method: input.method,
    card,
    fee,
    settlementAmount: input.amount - fee,
  };
}

export function pgHandlers(
  url: (path: string) => string,
  guard: (write?: boolean) => Response | null,
  verifyTpin: (tpin?: string) => Response | null,
  problem: (status: number, code: string) => Response,
  storage?: Storage,
  seededDetail?: (id: string) => Payment | undefined,
) {
  const paymentsKey = `rd-pg-payments:${url("")}`;
  // Only the mock report view persists across the simulated full-page redirect.
  const payments = new Map<string, Payment>(
    JSON.parse(storage?.getItem(paymentsKey) ?? "[]") as [string, Payment][],
  );
  const requests = new Map<string, string>();
  const accounts = new Map<string, Account>();
  const attempts = new Map<string, number>();
  function current(payment: Payment): Payment {
    if (payment.status !== "pending") return payment;
    const suffix = Math.floor(payment.amount / 100) % 100;
    const started = Date.parse(payment.createdAt);
    const now = Date.now();
    if (now < started + (suffix === 3 ? 10_000 : suffix === 2 ? 8000 : 500)) return payment;
    const status = suffix === 3 ? "expired" : suffix === 1 ? "failed" : "success";
    return {
      ...payment,
      status,
      completedAt: new Date(now).toISOString(),
      reason:
        status === "expired" ? "SESSION_EXPIRED" : status === "failed" ? "PAYMENT_DECLINED" : null,
      providerRef: status === "success" ? `PG-${payment.id}` : null,
    };
  }
  return [
    http.get(url("/pg/config"), () => guard() ?? HttpResponse.json(config)),
    http.post(url("/pg/bin"), async ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const { bin } = (await request.json()) as { bin: string };
      const card = cardFor(bin);
      return card ? HttpResponse.json(card) : problem(422, "PG_BIN_UNSUPPORTED");
    }),
    http.post(url("/pg/quote"), async ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const body = (await request.json()) as QuotePgApiArg["body"];
      if (body.method === "card" && !cardFor(body.bin)) return problem(422, "PG_BIN_UNSUPPORTED");
      const quote = quoteFor(body);
      return quote ? HttpResponse.json(quote) : problem(422, "AMOUNT_OUT_OF_RANGE");
    }),
    http.post(url("/pg/sessions"), async ({ request }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { tpin, ...input } = (await request.json()) as CreatePgSessionApiArg["body"];
      const pinError = verifyTpin(tpin);
      if (pinError) return pinError;
      const key = request.headers.get("idempotency-key") ?? "";
      if (!key) return problem(422, "VALIDATION_ERROR");
      const quote = quoteFor(input);
      if (!quote || quote.fee !== input.expectedFee) return problem(422, "QUOTE_INVALID");
      const account = input.accountId ? accounts.get(input.accountId) : undefined;
      if (input.accountId && account?.status !== "active")
        return problem(409, "PG_ACCOUNT_NOT_ACTIVE");
      const prior = payments.get(requests.get(key) ?? "");
      if (
        prior &&
        (prior.amount !== input.amount ||
          prior.method !== input.method ||
          prior.fee !== input.expectedFee ||
          prior.accountId !== input.accountId ||
          prior.card?.network !== quote.card?.network)
      )
        return problem(409, "IDEMPOTENCY_CONFLICT");
      const now = Date.now();
      const payment: Payment = prior
        ? current(prior)
        : {
            ...quote,
            id: crypto.randomUUID(),
            status: "pending",
            providerRef: null,
            reason: null,
            completedAt: null,
            accountId: input.accountId,
            accountLast4: account?.last4 ?? null,
            createdAt: new Date(now).toISOString(),
            expiresAt: new Date(
              now + (Math.floor(input.amount / 100) % 100 === 3 ? 10 : 180) * 1000,
            ).toISOString(),
          };
      payments.set(payment.id, payment);
      requests.set(key, payment.id);
      storage?.setItem(paymentsKey, JSON.stringify([...payments]));
      const origin =
        typeof window === "undefined" ? "http://127.0.0.1:4209" : window.location.origin;
      return HttpResponse.json(
        {
          ...payment,
          redirectUrl: payment.status === "pending" ? `${origin}/pg/return?id=${payment.id}` : null,
        },
        { status: prior ? 200 : 201 },
      );
    }),
    http.get(url("/pg/payments/:id"), ({ params }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const payment = payments.get(String(params.id));
      const item = payment ? current(payment) : seededDetail?.(String(params.id));
      return item ? HttpResponse.json(item) : problem(404, "PG_PAYMENT_NOT_FOUND");
    }),
    http.get(url("/pg/payments"), ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const query = new URL(request.url).searchParams;
      const date = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const rows = [...payments.values()]
        .reverse()
        .map(current)
        .filter((row) => {
          const day = date.format(new Date(row.createdAt));
          const status = query.get("status");
          return (
            day >= (query.get("from") ?? "") &&
            day <= (query.get("to") ?? day) &&
            (!status || status === row.status)
          );
        });
      const after = rows.findIndex((row) => row.id === query.get("cursor")) + 1;
      const limit = Number(query.get("limit") ?? 25);
      const items = rows.slice(after, after + limit);
      return HttpResponse.json({
        items,
        nextCursor: after + limit < rows.length ? (items.at(-1)?.id ?? null) : null,
      });
    }),
    http.get(
      url("/pg/accounts"),
      () => guard() ?? HttpResponse.json({ items: [...accounts.values()] }),
    ),
    http.post(url("/pg/accounts"), async ({ request }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { holderName, accountNumber, ifsc } =
        (await request.json()) as AddPgAccountApiArg["body"];
      if (
        holderName.trim().length < 2 ||
        !/^\d{6,18}$/.test(accountNumber) ||
        !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)
      )
        return problem(422, "VALIDATION_ERROR");
      const last4 = accountNumber.slice(-4);
      const prior = [...accounts.values()].find(
        (account) => account.ifsc === ifsc && account.last4 === last4,
      );
      if (!prior && accounts.size >= 10) return problem(409, "PG_ACCOUNT_LIMIT");
      if (prior && (prior.status !== "pending" || Date.parse(prior.otpExpiresAt!) > Date.now()))
        return HttpResponse.json(prior);
      const account: Account = {
        id: prior?.id ?? crypto.randomUUID(),
        holderName,
        last4,
        ifsc,
        status: "pending",
        otpExpiresAt: new Date(Date.now() + 300_000).toISOString(),
      };
      accounts.set(account.id, account);
      attempts.delete(account.id);
      return HttpResponse.json(account);
    }),
    http.post(url("/pg/accounts/:id/verify"), async ({ request, params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { otp } = (await request.json()) as VerifyPgAccountApiArg["body"];
      const account = accounts.get(String(params.id));
      if (!account) return problem(404, "PG_ACCOUNT_NOT_FOUND");
      if (account.status !== "pending") return HttpResponse.json(account);
      if (Date.parse(account.otpExpiresAt!) <= Date.now()) return problem(409, "PG_OTP_EXPIRED");
      const used = attempts.get(account.id) ?? 0;
      if (used >= 3) return problem(429, "PG_OTP_LIMIT");
      if (otp !== "123456") {
        attempts.set(account.id, used + 1);
        return problem(422, "OTP_INVALID");
      }
      const updated = { ...account, status: "active", otpExpiresAt: null } as const;
      accounts.set(account.id, updated);
      return HttpResponse.json(updated);
    }),
    http.put(url("/pg/accounts/:id/status"), async ({ request, params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { status, tpin } = (await request.json()) as SetPgAccountStatusApiArg["body"];
      const pinError = verifyTpin(tpin);
      if (pinError) return pinError;
      const account = accounts.get(String(params.id));
      if (!account) return problem(404, "PG_ACCOUNT_NOT_FOUND");
      if (account.status === "pending") return problem(409, "PG_ACCOUNT_NOT_ACTIVE");
      const updated = { ...account, status };
      accounts.set(account.id, updated);
      return HttpResponse.json(updated);
    }),
  ];
}
