import { expect, it, vi } from "vitest";
import { CoreProblemError } from "../src/core/contract/client.js";
import { coreOperations } from "../src/core/contract/paths.js";
import { coreErrorCodes } from "../src/core/contract/schemas.js";
import {
  createUpiCollectionSchema,
  upiCollectionPageSchema,
  upiCollectionQuerySchema,
  upiCollectionSchema,
  upiLimitsSchema,
  upiQuoteRequestSchema,
  upiQuoteSchema,
} from "../src/core/contract/upi.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const id = "00000000-0000-4000-8000-000000000002";
const clientRef = "00000000-0000-4000-8000-000000000003";
const now = "2026-11-21T09:00:00.000Z";
const create = { clientRef, amount: 100_000, payable: 100_500, customerMobile: "9876543210" };
const collection = {
  id,
  clientRef,
  customerMobile: "9876543210",
  amount: 100_000,
  fee: 500,
  payable: 100_500,
  commission: 300,
  status: "pending",
  reason: null,
  qrPayload: "upi://pay?pa=sim@simbank&am=1005.00",
  expiresAt: "2026-11-21T09:02:00.000Z",
  utr: null,
  walletCredit: null,
  createdAt: now,
  updatedAt: now,
  paidAt: null,
  completedAt: null,
};

it("validates the UPI request bodies and queries", () => {
  expect(createUpiCollectionSchema.safeParse({ ...create, consent: true }).success).toBe(true);
  for (const change of [
    { consent: false },
    { consent: undefined },
    { customerMobile: "5123456789" },
    { customerMobile: "98765" },
    { amount: 0 },
    { payable: 1.5 },
    { extra: 1 },
  ])
    expect(
      createUpiCollectionSchema.safeParse({ ...create, consent: true, ...change }).success,
    ).toBe(false);
  expect(
    upiQuoteRequestSchema.safeParse({ amount: 10_000, customerMobile: "9876543210" }).success,
  ).toBe(true);
  expect(upiQuoteRequestSchema.safeParse({ amount: 10_000 }).success).toBe(false);
  const query = upiCollectionQuerySchema.parse({ from: "2026-11-21", to: "2026-11-21" });
  expect(query.limit).toBe(25);
  for (const bad of [
    { from: "2026-11-21", to: "2026-11-20" },
    { from: "2026-10-01", to: "2026-11-21" },
    { from: "2026-11-21", to: "2026-11-21", status: "paid" },
    { from: "2026-11-21", to: "2026-11-21", limit: 0 },
  ])
    expect(upiCollectionQuerySchema.safeParse(bad).success).toBe(false);
});

it("validates the UPI responses", () => {
  expect(upiCollectionSchema.safeParse(collection).success).toBe(true);
  for (const status of [
    "success",
    "failed",
    "expired",
    "cancelled",
    "late_refunded",
    "late_credited",
  ])
    expect(upiCollectionSchema.safeParse({ ...collection, status }).success).toBe(true);
  expect(upiCollectionSchema.safeParse({ ...collection, status: "paid" }).success).toBe(false);
  expect(
    upiCollectionSchema.safeParse({
      ...collection,
      reason: { code: "LATE_PAYMENT", message: "Paid after the QR expired" },
    }).success,
  ).toBe(true);
  expect(upiCollectionPageSchema.safeParse({ items: [collection], nextCursor: null }).success).toBe(
    true,
  );
  expect(
    upiLimitsSchema.safeParse({
      minAmount: 10_000,
      maxAmount: 500_000,
      step: 10_000,
      dailyMax: 5_000_000,
      dailyUsed: 0,
      quickAmounts: [10_000],
      qrValiditySeconds: 120,
    }).success,
  ).toBe(true);
  expect(
    upiQuoteSchema.safeParse({
      amount: 100_000,
      fee: 500,
      payable: 100_500,
      commission: 300,
      walletCredit: 100_800,
      qrValiditySeconds: 120,
    }).success,
  ).toBe(true);
});

it("defines the UPI operations with one idempotent create and the error codes", () => {
  const ids = [
    "getUpiLimits",
    "quoteUpi",
    "createUpiCollection",
    "listUpiCollections",
    "getUpiCollection",
    "cancelUpiCollection",
  ] as const;
  for (const operation of ids)
    expect(coreOperations[operation].path).toContain("/v1/agents/:agentId/upi/");
  expect(ids.filter((operation) => "requiresIdempotencyKey" in coreOperations[operation])).toEqual([
    "createUpiCollection",
  ]);
  for (const code of [
    "UPI_LIMIT_EXCEEDED",
    "UPI_MOBILE_INVALID",
    "UPI_SERVICE_DISABLED",
    "UPI_QR_EXPIRED",
    "UPI_DUPLICATE_COLLECTION",
    "UPI_COLLECTION_NOT_FOUND",
    "UPI_STATE_INVALID",
  ])
    expect(coreErrorCodes).toContain(code);
});

it("calls the UPI paths, sends the key on create and reports a replay", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(Response.json({ ok: 1 }));
  fetcher.mockResolvedValueOnce(Response.json(collection, { status: 201 }));
  fetcher.mockResolvedValueOnce(Response.json(collection, { status: 200 }));
  fetcher.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  fetcher.mockResolvedValueOnce(Response.json(collection));
  fetcher.mockResolvedValueOnce(Response.json({ ...collection, status: "cancelled" }));
  const core = createHttpCoreClient(testConfig(), {
    fetch: fetcher,
  });
  const context = { requestId: "example-request" };
  const body = { ...create, consent: true as const };
  try {
    // The limits response is validated against the contract, so a malformed body is refused.
    await expect(core.getUpiLimits(agentId, context)).rejects.toThrow();
    const first = await core.createUpiCollection(agentId, body, context);
    const replay = await core.createUpiCollection(agentId, body, context);
    expect([first.replayed, replay.replayed]).toEqual([false, true]);
    await core.listUpiCollections(agentId, { from: "2026-11-21", to: "2026-11-21" }, context);
    await core.getUpiCollection(agentId, id, context);
    const cancelled = await core.cancelUpiCollection(agentId, id, context);
    expect(cancelled.status).toBe("cancelled");
    const base = `/v1/agents/${agentId}/upi`;
    expect(
      fetcher.mock.calls.map(([url, init]) => [
        new URL(String(url)).pathname + new URL(String(url)).search,
        init?.method,
      ]),
    ).toEqual([
      [`${base}/limits`, "GET"],
      [`${base}/collections`, "POST"],
      [`${base}/collections`, "POST"],
      [`${base}/collections?from=2026-11-21&to=2026-11-21&limit=25`, "GET"],
      [`${base}/collections/${id}`, "GET"],
      [`${base}/collections/${id}/cancel`, "POST"],
    ]);
    const headers = (index: number) =>
      new Headers(fetcher.mock.calls[index]![1]?.headers as Record<string, string>);
    expect(headers(1).get("idempotency-key")).toBe(clientRef);
    expect(headers(5).get("idempotency-key")).toBeNull();
    expect(fetcher.mock.calls[5]![1]?.body).toBeUndefined();
  } finally {
    await core.close();
  }
});

it("surfaces Core UPI problems with their code", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(
    Response.json(
      {
        type: "about:blank",
        title: "x",
        status: 409,
        code: "UPI_DUPLICATE_COLLECTION",
        detail: "x",
        requestId: "r",
      },
      { status: 409 },
    ),
  );
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  try {
    const error = await core
      .createUpiCollection(agentId, { ...create, consent: true }, { requestId: "r" })
      .catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(CoreProblemError);
    expect(error).toMatchObject({ status: 409, code: "UPI_DUPLICATE_COLLECTION" });
  } finally {
    await core.close();
  }
});
