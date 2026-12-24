import { http, HttpResponse } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  FetchCmsReferenceApiArg,
  FetchCmsReferenceApiResponse as Reference,
  GetCmsPaymentApiResponse as Payment,
  ListCmsBillersApiResponse,
  PayCmsApiArg,
  QuoteCmsPaymentApiArg,
} from "./generated-api";

const istDay = (time: number) => new Date(time + 19_800_000).toISOString().slice(0, 10);
const billers: ListCmsBillersApiResponse["items"] = [
  {
    id: "loan",
    name: "Example Finance",
    fields: [
      {
        id: "loan_ref",
        label: "Loan reference",
        format: "alphanumeric",
        required: true,
        minLength: 6,
        maxLength: 20,
      },
      {
        id: "mobile",
        label: "Registered mobile",
        format: "mobile",
        required: true,
        minLength: 10,
        maxLength: 10,
      },
    ],
  },
  {
    id: "company",
    name: "Example Company",
    fields: [
      {
        id: "mobile",
        label: "Customer mobile",
        format: "mobile",
        required: true,
        minLength: 10,
        maxLength: 10,
      },
    ],
  },
];

export function cmsHandlers(
  url: (path: string) => string,
  guard: (write?: boolean) => Response | null,
  verifyTpin: (tpin: string | undefined) => Response | null,
  problem: (status: number, code: string) => Response,
  seededDetail?: (id: string) => Payment | undefined,
) {
  const fetches = new Map<string, Reference>();
  const attempts = new Map<string, { fetchRef: string; payment: Payment }>();
  function current(payment: Payment): Payment {
    const settledAt = Date.parse(payment.createdAt) + 8000;
    return payment.status === "pending" && Date.now() >= settledAt
      ? {
          ...payment,
          status: "success",
          providerRef: `CMS-${payment.id}`,
          completedAt: new Date(settledAt).toISOString(),
        }
      : payment;
  }
  const payments = () => [...attempts.values()].map(({ payment }) => current(payment)).reverse();
  function unavailable(billerId: string, reference: string) {
    const prior = payments().find(
      (p) =>
        p.billerId === billerId &&
        p.reference === reference &&
        (p.status === "pending" || (billerId === "loan" && p.status === "success")),
    );
    if (prior?.status === "success") return problem(409, "CMS_ALREADY_PAID");
    if (prior?.status === "pending") return problem(409, "CMS_PAYMENT_IN_PROGRESS");
    return null;
  }
  function quote(fetchRef: string, amount: number) {
    const fetched = fetches.get(fetchRef);
    if (!fetched || Date.parse(fetched.expiresAt) <= Date.now())
      return problem(422, "QUOTE_INVALID");
    const blocked = unavailable(fetched.billerId, fetched.reference);
    if (blocked) return blocked;
    const rule = fetched.amountRule;
    if (
      !Number.isInteger(amount) ||
      fetched.reference.endsWith("04") ||
      (rule.kind === "fixed"
        ? rule.amount !== amount
        : amount < rule.minAmount || amount > rule.maxAmount)
    )
      return problem(422, "CMS_AMOUNT_MISMATCH");
    const fee = rule.kind === "fixed" ? 500 : 200;
    return {
      fetched,
      value: { fetchRef, amount, fee, total: amount + fee, expiresAt: fetched.expiresAt },
    };
  }
  return [
    http.get(url("/portal/cms/v1/billers"), () => guard() ?? HttpResponse.json({ items: billers })),
    http.post(url("/portal/cms/v1/fetch"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const { billerId, fields } = (await request.json()) as FetchCmsReferenceApiArg["body"];
      const biller = billers.find(({ id }) => id === billerId);
      if (!biller) return problem(404, "CMS_BILLER_NOT_FOUND");
      const loan = billerId === "loan";
      if (
        !/^[6-9]\d{9}$/.test(fields?.mobile ?? "") ||
        (loan && !/^[a-z0-9]{6,20}$/i.test(fields.loan_ref ?? "")) ||
        Object.keys(fields).some((id) => !biller.fields.some((field) => field.id === id))
      )
        return problem(422, "VALIDATION_ERROR");
      const reference = loan ? fields.loan_ref!.toUpperCase() : fields.mobile!;
      if (reference.endsWith("03")) return problem(404, "CMS_REFERENCE_NOT_FOUND");
      const prior = unavailable(billerId, reference);
      if (prior) return prior;
      const now = Date.now();
      const fetched: Reference = {
        billerId,
        billerName: biller.name,
        reference,
        fetchRef: crypto.randomUUID(),
        customerName: "Simulated CMS customer",
        dueDate: loan ? istDay(now + 7 * 86_400_000) : null,
        amountRule: loan
          ? { kind: "fixed", amount: 125000 }
          : { kind: "range", minAmount: 100, maxAmount: 100000 },
        expiresAt: new Date(now + 300_000).toISOString(),
      };
      fetches.set(fetched.fetchRef, fetched);
      return HttpResponse.json(fetched);
    }),
    http.post(url("/portal/cms/v1/quote"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const { fetchRef, amount } = (await request.json()) as QuoteCmsPaymentApiArg["body"];
      const result = quote(fetchRef, amount);
      return result instanceof Response ? result : HttpResponse.json(result.value);
    }),
    http.post(url("/portal/cms/v1/payments"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const { fetchRef, amount, expectedTotal, tpin } =
        (await request.json()) as PayCmsApiArg["body"];
      const auth = verifyTpin(tpin);
      if (auth) return auth;
      const key = request.headers.get("idempotency-key");
      if (!key) return problem(422, "VALIDATION_ERROR");
      const prior = attempts.get(key);
      if (prior)
        return prior.fetchRef === fetchRef &&
          prior.payment.amount === amount &&
          prior.payment.total === expectedTotal
          ? HttpResponse.json(current(prior.payment))
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const result = quote(fetchRef, amount);
      if (result instanceof Response) return result;
      if ([...attempts.values()].some((attempt) => attempt.fetchRef === fetchRef))
        return problem(422, "QUOTE_INVALID");
      if (result.value.total !== expectedTotal) return problem(422, "CMS_AMOUNT_MISMATCH");

      const { billerId, billerName, reference } = result.fetched;
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const status = reference.endsWith("01")
        ? "failed"
        : reference.endsWith("02")
          ? "pending"
          : "success";
      const payment: Payment = {
        id,
        billerId,
        billerName,
        reference,
        amount,
        fee: result.value.fee,
        total: expectedTotal,
        status,
        reason: status === "failed" ? "PARTNER_DECLINED" : null,
        providerRef: status === "success" ? `CMS-${id}` : null,
        createdAt,
        completedAt: status === "pending" ? null : createdAt,
        message: mockOutcomeMessage("cms", status),
      };
      attempts.set(key, { fetchRef, payment });
      return HttpResponse.json(payment, { status: 201 });
    }),
    http.get(url("/portal/cms/v1/payments/:id"), ({ params }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const payment =
        payments().find(({ id }) => id === params.id) ?? seededDetail?.(String(params.id));
      return payment
        ? HttpResponse.json({
            ...payment,
            message: payment.message ?? mockOutcomeMessage("cms", payment.status),
          })
        : problem(404, "CMS_PAYMENT_NOT_FOUND");
    }),
    http.get(url("/portal/cms/v1/payments"), ({ request }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const query = new URL(request.url).searchParams;
      const status = query.get("status");
      const cursor = query.get("cursor");
      const limit = Number(query.get("limit") ?? 25);
      const from = query.get("from") ?? istDay(Date.now());
      const to = query.get("to") ?? istDay(Date.now());
      const filtered = payments().filter((payment) => {
        const date = istDay(Date.parse(payment.createdAt));
        return from <= date && date <= to && (!status || payment.status === status);
      });
      const start = cursor ? filtered.findIndex(({ id }) => id === cursor) + 1 : 0;
      if (cursor && start === 0) return problem(422, "VALIDATION_ERROR");
      const items = filtered.slice(start, start + limit);
      return HttpResponse.json({
        items,
        nextCursor: start + limit < filtered.length ? items.at(-1)!.id : null,
      });
    }),
  ];
}
