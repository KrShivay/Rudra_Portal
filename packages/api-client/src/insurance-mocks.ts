import { http, HttpResponse } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  FetchLicPolicyApiArg,
  FetchLicPolicyApiResponse,
  GetLicPaymentApiResponse as Payment,
  ListInsuranceRenewalsApiArg,
  ListInsuranceRenewalsApiResponse,
  PayLicPremiumApiArg,
  QuoteLicPremiumApiArg,
} from "./generated-api";

const day = (offset = 0) =>
  new Date(Date.now() + 19_800_000 + offset * 86_400_000).toISOString().slice(0, 10);
const partners = [
  { code: "zopper" as const, name: "Zopper", countdownSeconds: 5 },
  { code: "insurancedekho" as const, name: "InsuranceDekho", countdownSeconds: 5 },
  { code: "gibl" as const, name: "GIBL", countdownSeconds: 5 },
];

const renewals: ListInsuranceRenewalsApiResponse["items"] = [
  {
    id: "f0bb5929-6235-4188-8ace-b77e149cb641",
    policyNumber: "910000001",
    holderName: "Asha Rao",
    product: "Two-wheeler",
    dueDate: day(7),
    amount: 125000,
    status: "due",
    partner: "zopper",
    vehicleNumber: "DL01AB1234",
  },
  {
    id: "f0bb5929-6235-4188-8ace-b77e149cb642",
    policyNumber: "910000002",
    holderName: "Ravi Sharma",
    product: "Shop insurance",
    dueDate: day(-3),
    amount: 260000,
    status: "overdue",
    partner: "insurancedekho",
    vehicleNumber: null,
  },
  {
    id: "f0bb5929-6235-4188-8ace-b77e149cb643",
    policyNumber: "910000003",
    holderName: "Meera Patel",
    product: "Hospicash",
    dueDate: day(),
    amount: 184000,
    status: "renewed",
    partner: "gibl",
    vehicleNumber: null,
  },
];

export function insuranceHandlers(
  url: (path: string) => string,
  guard: (write?: boolean) => Response | null,
  verifyTpin: (tpin: string | undefined) => Response | null,
  problem: (status: number, code: string) => Response,
  seededDetail?: (id: string) => Payment | undefined,
) {
  const fetches = new Map<string, FetchLicPolicyApiResponse>();
  const attempts = new Map<string, { fetchRef: string; expectedTotal: number; payment: Payment }>();
  const current = (payment: Payment): Payment => {
    const settledAt = Date.parse(payment.createdAt) + 8000;
    return payment.status === "pending" && Date.now() >= settledAt
      ? {
          ...payment,
          status: "success",
          providerRef: `LIC-${payment.id}`,
          completedAt: new Date(settledAt).toISOString(),
        }
      : payment;
  };
  const payments = () => [...attempts.values()].map(({ payment }) => current(payment)).reverse();
  function unavailable(policyNumber: string) {
    if (policyNumber.endsWith("03")) return problem(404, "LIC_POLICY_NOT_FOUND");
    const prior = payments().find(
      (payment) => payment.policyNumber === policyNumber && payment.status !== "failed",
    );
    if (policyNumber.endsWith("04") || prior?.status === "success")
      return problem(409, "LIC_ALREADY_PAID");
    if (prior?.status === "pending") return problem(409, "LIC_PAYMENT_IN_PROGRESS");
    return null;
  }
  return [
    http.post(url("/portal/insurance/v1/renewals/search"), async ({ request }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const {
        search,
        status,
        cursor,
        limit = 25,
      } = (await request.json()) as ListInsuranceRenewalsApiArg["body"];
      const filtered = renewals.filter(
        (entry) =>
          (!status || entry.status === status) &&
          (!search ||
            Object.values(entry).some((value) =>
              String(value).toLowerCase().includes(search.toLowerCase()),
            )),
      );
      const start = cursor ? filtered.findIndex(({ id }) => id === cursor) + 1 : 0;
      if (cursor && start === 0) return problem(422, "VALIDATION_ERROR");
      const items = filtered.slice(start, start + limit);
      return HttpResponse.json({
        items,
        nextCursor: start + limit < filtered.length ? items.at(-1)!.id : null,
        updatedAt: new Date().toISOString(),
      });
    }),
    http.get(url("/portal/insurance/v1/renewals/partners"), () => {
      const blocked = guard();
      if (blocked) return blocked;
      return HttpResponse.json({ items: partners });
    }),
    http.post(url("/portal/insurance/v1/renewals/:id/redirect"), ({ params }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const item = renewals.find((r) => r.id === params.id);
      if (!item) return problem(404, "RENEWAL_NOT_FOUND");
      const partner = partners.find((p) => p.code === item.partner)!;
      const target = new URL(`https://sandbox.${item.partner}.example.com/renew`);
      target.searchParams.set("policy", item.policyNumber);
      if (item.vehicleNumber) target.searchParams.set("vehicle", item.vehicleNumber);
      return HttpResponse.json({
        id: item.id,
        partner: item.partner,
        partnerName: partner.name,
        vehicleNumber: item.vehicleNumber,
        redirectUrl: target.toString(),
      });
    }),
    http.post(url("/portal/insurance/v1/lic/fetch"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const { policyNumber, email, dateOfBirth } =
        (await request.json()) as FetchLicPolicyApiArg["body"];
      if (!/^\d{1,20}$/.test(policyNumber) || !email.includes("@") || !dateOfBirth)
        return problem(422, "VALIDATION_ERROR");
      const error = unavailable(policyNumber);
      if (error) return error;
      const policy = {
        fetchRef: crypto.randomUUID(),
        policyNumber,
        holderName: "Simulated LIC customer",
        dueDate: day(7),
        amount: 125000,
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      };
      fetches.set(policy.fetchRef, policy);
      return HttpResponse.json(policy);
    }),
    http.post(url("/portal/insurance/v1/lic/quote"), async ({ request }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const { fetchRef } = (await request.json()) as QuoteLicPremiumApiArg["body"];
      const policy = fetches.get(fetchRef);
      if (!policy || Date.parse(policy.expiresAt) <= Date.now())
        return problem(422, "QUOTE_INVALID");
      return (
        unavailable(policy.policyNumber) ??
        HttpResponse.json({
          fetchRef,
          amount: policy.amount,
          fee: 500,
          total: policy.amount + 500,
          expiresAt: policy.expiresAt,
        })
      );
    }),
    http.post(url("/portal/insurance/v1/lic/payments"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const { fetchRef, expectedTotal, tpin } =
        (await request.json()) as PayLicPremiumApiArg["body"];
      const authError = verifyTpin(tpin);
      if (authError) return authError;
      const key = request.headers.get("idempotency-key");
      if (!key) return problem(422, "VALIDATION_ERROR");
      const prior = attempts.get(key);
      if (prior)
        return prior.fetchRef === fetchRef && prior.expectedTotal === expectedTotal
          ? HttpResponse.json(current(prior.payment))
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const policy = fetches.get(fetchRef);
      if (
        !policy ||
        Date.parse(policy.expiresAt) <= Date.now() ||
        policy.amount + 500 !== expectedTotal
      )
        return problem(422, "QUOTE_INVALID");
      const error = unavailable(policy.policyNumber);
      if (error) return error;
      const createdAt = new Date().toISOString();
      const id = crypto.randomUUID();
      const status = policy.policyNumber.endsWith("01")
        ? "failed"
        : policy.policyNumber.endsWith("02")
          ? "pending"
          : "success";
      const payment: Payment = {
        id,
        policyNumber: policy.policyNumber,
        amount: policy.amount,
        fee: 500,
        total: expectedTotal,
        status,
        reason: status === "failed" ? "PARTNER_DECLINED" : null,
        providerRef: status === "success" ? `LIC-${id}` : null,
        createdAt,
        completedAt: status === "pending" ? null : createdAt,
        message: mockOutcomeMessage("insurance", status),
      };
      attempts.set(key, { fetchRef, expectedTotal, payment });
      return HttpResponse.json(payment, { status: 201 });
    }),
    http.get(url("/portal/insurance/v1/lic/payments/:id"), ({ params }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const payment =
        payments().find(({ id }) => id === params.id) ?? seededDetail?.(String(params.id));
      return payment
        ? HttpResponse.json({
            ...payment,
            message: payment.message ?? mockOutcomeMessage("insurance", payment.status),
          })
        : problem(404, "LIC_PAYMENT_NOT_FOUND");
    }),
    http.get(url("/portal/insurance/v1/lic/payments"), ({ request }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const query = new URL(request.url).searchParams;
      const status = query.get("status");
      const cursor = query.get("cursor");
      const limit = Number(query.get("limit") ?? 25);
      const from = query.get("from") ?? day();
      const to = query.get("to") ?? day();
      const filtered = payments().filter((payment) => {
        const date = new Date(Date.parse(payment.createdAt) + 19_800_000)
          .toISOString()
          .slice(0, 10);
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
