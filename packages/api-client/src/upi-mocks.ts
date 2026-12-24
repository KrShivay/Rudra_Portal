import { HttpResponse, http } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  CreateUpiCollectionApiArg,
  CreateDynamicQrApiArg,
  GetDynamicQrApiResponse,
  GetUpiCollectionApiResponse,
  GetUpiLimitsApiResponse,
  QuoteUpiApiResponse,
} from "./generated-api";

type Collection = GetUpiCollectionApiResponse;
type Created = { collection: Collection; payAt: number | null; lateAt: number | null };
const dynamicLimits = {
  minAmount: 10_000,
  maxAmount: 1_000_000,
  step: 100,
  fee: 500,
  qrValiditySeconds: 120,
};

const upiMockLimits: GetUpiLimitsApiResponse = {
  minAmount: 10_000,
  maxAmount: 500_000,
  step: 10_000,
  dailyMax: 5_000_000,
  dailyUsed: 0,
  quickAmounts: [10_000, 50_000, 100_000, 200_000, 500_000],
  qrValiditySeconds: 120,
};
const feeOf = (amount: number) => Math.round((amount * 5) / 1000);
const commissionOf = (amount: number) => Math.round((amount * 3) / 1000);

const upiMockQuote = (amount: number): QuoteUpiApiResponse => ({
  amount,
  fee: feeOf(amount),
  payable: amount + feeOf(amount),
  commission: commissionOf(amount),
  walletCredit: amount + feeOf(amount) + commissionOf(amount),
  qrValiditySeconds: upiMockLimits.qrValiditySeconds,
});

// Same customer behaviour as the Core simulator: the mobile's last two digits decide.
function settle(created: Created, now: number): Collection {
  const { collection: item } = created;
  if (item.status !== "pending" && item.status !== "expired") return item;
  const expires = Date.parse(item.expiresAt);
  const at = (time: number) => new Date(time).toISOString();
  if (created.payAt !== null && now >= created.payAt && created.payAt < expires) {
    const failed = item.customerMobile.endsWith("01");
    return {
      ...item,
      status: failed ? "failed" : "success",
      reason: failed
        ? { code: "PAYMENT_DECLINED", message: "The customer's bank declined the payment" }
        : null,
      utr: failed ? null : `UPI${expires}`.slice(0, 15),
      walletCredit: failed
        ? null
        : item.customerMobile
          ? item.payable + item.commission
          : item.amount,
      paidAt: failed ? null : at(created.payAt),
      updatedAt: at(created.payAt),
      completedAt: at(created.payAt),
    };
  }
  if (now >= expires) {
    if (created.lateAt !== null && now >= created.lateAt)
      return {
        ...item,
        status: "late_refunded",
        reason: {
          code: "LATE_PAYMENT",
          message: "Paid after the QR expired; refunded to the customer",
        },
        utr: `UPI${expires}`.slice(0, 15),
        paidAt: at(created.lateAt),
        updatedAt: at(created.lateAt),
        completedAt: at(created.lateAt),
      };
    return {
      ...item,
      status: "expired",
      reason: { code: "QR_EXPIRED", message: "The QR expired before payment" },
      updatedAt: at(expires),
      completedAt: at(expires),
    };
  }
  return item;
}

export function upiHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  problem: (status: number, error: string) => Response,
  seededDetail: ((id: string) => Collection | undefined) | undefined,
  verifyTpin: (supplied?: string) => Response | null,
) {
  const collections: Created[] = [];
  const keys = new Map<string, Created>();
  const dynamic = new Map<string, Created>();
  const merchantView = ({ customerMobile: _, ...item }: Collection): GetDynamicQrApiResponse => ({
    ...item,
    message: mockOutcomeMessage("upi", item.status),
  });
  const current = (created: Created) => {
    created.collection = settle(created, Date.now());
    return created.collection;
  };
  const find = (id: unknown) => collections.find(({ collection }) => collection.id === id);
  const checked = (amount: number, mobile: string) =>
    !/^[6-9]\d{9}$/.test(mobile) || /^(\d)\1{9}$/.test(mobile)
      ? problem(422, "UPI_MOBILE_INVALID")
      : amount < upiMockLimits.minAmount ||
          amount > upiMockLimits.maxAmount ||
          amount % upiMockLimits.step !== 0
        ? problem(422, "AMOUNT_OUT_OF_RANGE")
        : null;

  return [
    http.get(
      url("/portal/upi/v1/dynamic-qr/limits"),
      () => authorize() ?? HttpResponse.json(dynamicLimits),
    ),
    http.post(url("/portal/upi/v1/dynamic-qr"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const body = (await request.json()) as CreateDynamicQrApiArg["body"];
      const rejected = verifyTpin(body.tpin);
      if (rejected) return rejected;
      const key = request.headers.get("idempotency-key");
      if (!key || "customerMobile" in body) return problem(422, "VALIDATION_ERROR");
      if (keys.has(key)) return problem(409, "IDEMPOTENCY_CONFLICT");
      const existing = dynamic.get(key);
      if (existing)
        return existing.collection.amount === body.amount &&
          existing.collection.payable === body.payable
          ? HttpResponse.json(merchantView(current(existing)))
          : problem(409, "IDEMPOTENCY_CONFLICT");
      if (
        body.amount < dynamicLimits.minAmount ||
        body.amount > dynamicLimits.maxAmount ||
        body.amount % dynamicLimits.step
      )
        return problem(422, "AMOUNT_OUT_OF_RANGE");
      const fee = dynamicLimits.fee;
      if (body.payable !== body.amount + fee) return problem(422, "QUOTE_INVALID");
      const now = Date.now();
      const id = crypto.randomUUID();
      const collection: Collection = {
        id,
        clientRef: id,
        customerMobile: "",
        amount: body.amount,
        payable: body.payable,
        fee,
        commission: 0,
        status: "pending",
        reason: null,
        qrPayload: `upi://pay?pa=merchant@simbank&tr=${id}&am=${(body.payable / 100).toFixed(2)}&cu=INR`,
        expiresAt: new Date(now + dynamicLimits.qrValiditySeconds * 1000).toISOString(),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        utr: null,
        walletCredit: null,
        paidAt: null,
        completedAt: null,
      };
      dynamic.set(key, { collection, payAt: now + 8000, lateAt: null });
      return HttpResponse.json(merchantView(collection), { status: 201 });
    }),
    http.get(url("/portal/upi/v1/dynamic-qr/:id"), ({ params }) => {
      const denied = authorize();
      if (denied) return denied;
      const found = [...dynamic.values()].find(({ collection }) => collection.id === params.id);
      return found
        ? HttpResponse.json(merchantView(current(found)))
        : problem(404, "UPI_COLLECTION_NOT_FOUND");
    }),
    http.get(url("/portal/upi/v1/dynamic-qr"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const dates = new URL(request.url).searchParams;
      const from = Date.parse(`${dates.get("from")}T00:00:00+05:30`);
      const to = Date.parse(`${dates.get("to")}T00:00:00+05:30`) + 86_400_000;
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from)
        return problem(422, "VALIDATION_ERROR");
      const items = [...dynamic.values()]
        .reverse()
        .map(current)
        .filter(
          (item) =>
            item.status === "success" &&
            Date.parse(item.createdAt) >= from &&
            Date.parse(item.createdAt) < to,
        )
        .map(merchantView);
      return HttpResponse.json({ items, nextCursor: null });
    }),
    http.get(url("/portal/upi/v1/limits"), () => {
      const used = collections
        .map(current)
        .filter(({ status }) => status === "pending" || status === "success")
        .reduce((sum, { payable }) => sum + payable, 0);
      return authorize() ?? HttpResponse.json({ ...upiMockLimits, dailyUsed: used });
    }),
    http.post(url("/portal/upi/v1/quote"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const body = (await request.json()) as { amount: number; customerMobile: string };
      return (
        checked(body.amount, body.customerMobile) ?? HttpResponse.json(upiMockQuote(body.amount))
      );
    }),
    http.post(url("/portal/upi/v1/collections"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const body = (await request.json()) as CreateUpiCollectionApiArg["body"];
      const rejected = verifyTpin(body.tpin);
      if (rejected) return rejected;
      const key = request.headers.get("idempotency-key");
      if (!key) return problem(422, "VALIDATION_ERROR");
      const replay = keys.get(key);
      if (replay) {
        const item = current(replay);
        return item.amount === body.amount &&
          item.payable === body.payable &&
          item.customerMobile === body.customerMobile
          ? HttpResponse.json(item)
          : problem(409, "IDEMPOTENCY_CONFLICT");
      }
      const invalid = checked(body.amount, body.customerMobile);
      if (invalid) return invalid;
      if (body.payable !== body.amount + feeOf(body.amount)) return problem(422, "QUOTE_INVALID");
      if (
        collections.some((created) => {
          const item = current(created);
          return (
            item.status === "pending" &&
            item.customerMobile === body.customerMobile &&
            item.amount === body.amount
          );
        })
      )
        return problem(409, "UPI_DUPLICATE_COLLECTION");
      const now = Date.now();
      const id = crypto.randomUUID();
      const expires = now + upiMockLimits.qrValiditySeconds * 1000;
      const suffix = body.customerMobile.slice(-2);
      const collection: Collection = {
        id,
        clientRef: id,
        customerMobile: body.customerMobile,
        amount: body.amount,
        fee: feeOf(body.amount),
        payable: body.payable,
        commission: commissionOf(body.amount),
        status: "pending",
        reason: null,
        qrPayload: `upi://pay?pa=${id.slice(0, 8)}@simbank&pn=Fictional%20Cash&tr=${id}&am=${(body.payable / 100).toFixed(2)}&cu=INR&tn=Cash%20withdrawal`,
        expiresAt: new Date(expires).toISOString(),
        utr: null,
        walletCredit: null,
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        paidAt: null,
        completedAt: null,
      };
      const created: Created = {
        collection,
        payAt: suffix === "00" || suffix === "02" ? null : now + 8000,
        lateAt: suffix === "02" ? expires + 5000 : null,
      };
      collections.unshift(created);
      keys.set(key, created);
      return HttpResponse.json(
        { ...collection, message: mockOutcomeMessage("upi", collection.status) },
        { status: 201 },
      );
    }),
    http.get(url("/portal/upi/v1/collections"), ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const status = new URL(request.url).searchParams.get("status");
      return HttpResponse.json({
        items: collections.map(current).filter((item) => !status || item.status === status),
        nextCursor: null,
      });
    }),
    http.get(url("/portal/upi/v1/collections/:id"), ({ params }) => {
      const denied = authorize();
      if (denied) return denied;
      const found = find(params.id);
      const item = found ? current(found) : seededDetail?.(String(params.id));
      return item
        ? HttpResponse.json({ ...item, message: mockOutcomeMessage("upi", item.status) })
        : problem(404, "UPI_COLLECTION_NOT_FOUND");
    }),
    http.post(url("/portal/upi/v1/collections/:id/cancel"), ({ params }) => {
      const denied = authorize();
      if (denied) return denied;
      const found = find(params.id);
      if (!found) return problem(404, "UPI_COLLECTION_NOT_FOUND");
      const item = current(found);
      if (item.status === "cancelled")
        return HttpResponse.json({ ...item, message: mockOutcomeMessage("upi", item.status) });
      if (item.status === "pending") {
        const at = new Date().toISOString();
        found.payAt = null;
        found.collection = {
          ...item,
          status: "cancelled",
          reason: { code: "CANCELLED", message: "Cancelled by the agent" },
          updatedAt: at,
          completedAt: at,
        };
        return HttpResponse.json({
          ...found.collection,
          message: mockOutcomeMessage("upi", found.collection.status),
        });
      }
      return problem(409, item.status === "expired" ? "UPI_QR_EXPIRED" : "UPI_STATE_INVALID");
    }),
  ];
}
