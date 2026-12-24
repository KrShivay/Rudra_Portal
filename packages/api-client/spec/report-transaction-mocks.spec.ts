import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { GetTransactionApiResponse, ListReportApiResponse } from "../src/generated-api";
import { createHandlers } from "../src/mocks";

const api = "https://api.example.test/portal";
const now = Date.parse("2026-11-19T08:00:00Z");
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

async function signIn() {
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  server.use(...createHandlers(new URL(api).origin));
  clock.mockReturnValue(now + 86_400_000);
  expect((await fetch(api + "/auth/v1/login", { method: "POST" })).status).toBe(200);
}

async function report(service: ListReportApiResponse["service"]) {
  const response = await fetch(
    `${api}/reports/v1/reports?service=${service}&from=2026-11-15&to=2026-11-19&limit=50`,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as ListReportApiResponse;
}

const receiptKeys = ["receipt", "bbpsReceipt", "dmtReceipt", "aepsReceipt"] as const;
it.each([
  ["recharge", "receipt"],
  ["bbps", "bbpsReceipt"],
  ["bc", "dmtReceipt"],
  ["aeps", "aepsReceipt"],
] as const)("returns matching details for all seeded %s rows", async (service, receiptKey) => {
  await signIn();
  const { items, nextCursor } = await report(service);
  expect(nextCursor).toBeNull();
  expect(items).toHaveLength(service === "recharge" ? 36 : 7);
  for (const row of items) {
    const response = await fetch(`${api}/transactions/v1/transactions/${row.id}`);
    expect(response.status).toBe(200);
    const detail = (await response.json()) as GetTransactionApiResponse;
    expect(detail).toMatchObject({
      id: row.id,
      service: row.service,
      amount: row.amount,
      state: row.state,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      reason: row.reasonCode ? { code: row.reasonCode } : null,
      partnerRef: row.reference,
    });
    expect(receiptKeys.filter((key) => detail[key])).toEqual(
      row.state === "success" ? [receiptKey] : [],
    );
    if (row.state !== "success") continue;
    expect(detail[receiptKey]).toMatchObject({ amount: row.amount, completedAt: row.completedAt });
    switch (service) {
      case "recharge":
        expect(detail.receipt).toMatchObject({
          kind: row.kind,
          operatorName: row.operator,
          circleName: row.circle,
          number: row.number,
          operatorRef: row.reference,
        });
        break;
      case "bbps":
        expect(detail.bbpsReceipt).toMatchObject({
          billerName: row.biller,
          category: row.category,
          params: { accountNumber: row.account },
          customerName: row.customerName,
          billNumber: row.billNumber,
          bbpsRef: row.reference,
        });
        break;
      case "bc":
        expect(detail.dmtReceipt).toMatchObject({
          kind: row.kind,
          senderMobile: row.senderMobile,
          beneficiaryName: row.beneficiaryName,
          bankName: row.bankName,
          accountNumber: row.accountNumber,
          ifsc: row.ifsc,
          mode: row.mode,
          fee: row.fee,
          bankRef: row.reference,
        });
        break;
      case "aeps":
        expect(detail.aepsReceipt).toMatchObject({
          kind: row.kind,
          bankName: row.bankName,
          customerMobile: row.customerMobile,
          rrn: row.reference,
        });
        break;
    }
  }
});

it("keeps credit rows and unknown IDs outside transaction detail", async () => {
  await signIn();
  const { items } = await report("credit");
  for (const id of [items[0]!.id, "unknown"]) {
    const response = await fetch(`${api}/transactions/v1/transactions/${id}`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "TRANSACTION_NOT_FOUND" });
  }
});

it.each([
  ["upi", "/upi/v1/collections", "customerMobile"],
  ["pg", "/pg/v1/payments", "reference"],
  ["insurance", "/insurance/v1/lic/payments", "policyNumber"],
  ["cms", "/cms/v1/payments", "account"],
  ["network", "/network/v1/transfers", "counterpartyMobile"],
] as const)(
  "resolves seeded %s report rows via their service detail endpoint",
  async (service, endpoint, field) => {
    await signIn();
    const { items, filters } = await report(service);
    expect(items).toHaveLength(7);
    if (service === "pg") expect(filters?.map((f) => f.key)).toEqual(["cardType", "cardNetwork"]);
    if (service === "network") expect(filters?.map((f) => f.key)).toEqual(["transferDirection"]);
    const row = items.find((item) => item.state === "success") ?? items[0]!;
    const detail = await fetch(`${api}${endpoint}/${row.id}`);
    expect(detail.status).toBe(200);
    const body = (await detail.json()) as Record<string, unknown>;
    expect(body.id).toBe(row.id);
    if (field === "counterpartyMobile") {
      expect((body.counterparty as { mobile: string }).mobile).toBe(row.counterpartyMobile);
    } else if (field === "reference") {
      expect(body.providerRef).toBe(row.reference);
    } else if (field === "account") {
      expect(body.reference).toBe(row.account);
    } else {
      expect(body[field]).toBe(row[field]);
    }
  },
);

it("uses the session transaction when its ID matches a seeded row", async () => {
  await signIn();
  const { items } = await report("recharge");
  const id = items[0]!.id;
  vi.spyOn(crypto, "randomUUID").mockReturnValue(id as ReturnType<typeof crypto.randomUUID>);
  const created = await fetch(api + "/transactions/v1/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "same-id" },
    body: JSON.stringify({
      service: "recharge",
      amount: 523,
      tpin: "135790",
      details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
    }),
  });
  expect(created.status).toBe(201);
  expect(await created.json()).toMatchObject({ id });
  const response = await fetch(`${api}/transactions/v1/transactions/${id}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    id,
    amount: 523,
    receipt: { number: "9876543210" },
  });
});
