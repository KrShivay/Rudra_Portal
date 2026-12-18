import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { testConfig } from "./helpers.js";
import {
  pgBinRequestSchema,
  pgBrowserUrlSchema,
  pgPaymentRequestSchema,
} from "../src/core/contract/pg.js";
import { getPgConfig, pgScenario, quotePg } from "../src/core/simulator/pg.js";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";

it("accepts only a six-to-eight digit BIN and confines it to card requests", () => {
  for (const bin of ["400000", "40000000"])
    expect(pgBinRequestSchema.safeParse({ bin }).success).toBe(true);
  expect(pgBinRequestSchema.safeParse({ bin: "4111111111111111" }).success).toBe(false);
  expect(
    pgPaymentRequestSchema.safeParse({
      mode: "settle_later",
      category: "TRAVEL",
      customerMobile: "9000000010",
      method: "net_banking",
      amount: 100000,
      expectedFee: 1000,
      accountId: null,
      bin: "400000",
    }).success,
  ).toBe(false);
});

it("accepts only HTTPS and loopback HTTP hosted URLs without credentials", () => {
  for (const url of ["javascript:alert(1)", "http://example.test", "https://foo:bar@example.test"])
    expect(pgBrowserUrlSchema.safeParse(url).success).toBe(false);
  for (const url of ["https://example.test/pay", "http://127.0.0.1:3201/_sim/pg/hosted/id"])
    expect(pgBrowserUrlSchema.safeParse(url).success).toBe(true);
});

it("applies fee slabs, rounding and deterministic hosted outcomes", () => {
  expect(quotePg({ method: "card", bin: "400000", amount: 200_000 }).fee).toBe(1000);
  expect(quotePg({ method: "card", bin: "400000", amount: 200_001 }).fee).toBe(1800);
  expect(quotePg({ method: "net_banking", amount: 150_051 })).toMatchObject({
    fee: 1501,
    settlementAmount: 148_550,
    card: null,
  });
  expect([50000, 50100, 50200, 50300].map(pgScenario)).toEqual([
    "success",
    "failed",
    "delayed",
    "expired",
  ]);
});

it("uses configured category limits, suggestions, and scheme- and category-specific MDR", () => {
  const config = getPgConfig();
  expect(config.categories.map(({ id }) => id)).toEqual([
    "TRAVEL",
    "UTILITY",
    "FASTAG",
    "EDUCATION",
  ]);
  for (const item of config.categories)
    expect(
      item.suggestedAmounts.every((amount) => amount >= item.minAmount && amount <= item.maxAmount),
    ).toBe(true);
  expect(() =>
    quotePg({ method: "card", amount: 1_500_001, category: "TRAVEL", bin: "400000" }),
  ).toThrow(expect.objectContaining({ code: "AMOUNT_OUT_OF_RANGE" }));
  expect(
    quotePg({ method: "card", amount: 150_000, category: "UTILITY", bin: "600000", last4: "0123" }),
  ).toMatchObject({ fee: 600, category: "UTILITY", last4: "0123" });
  const override = {
    ...config,
    feeSlabs: [
      ...config.feeSlabs,
      {
        ...config.feeSlabs[0]!,
        category: "TRAVEL" as const,
        basisPoints: 75,
      },
    ],
  };
  expect(
    quotePg({ method: "card", amount: 150_000, category: "TRAVEL", bin: "400000" }, override).fee,
  ).toBe(1125);
});

it("preserves Core report cells verbatim, including timestamps with an explicit offset", async () => {
  const report = { rows: [["Header"], ["2026-11-21T12:34:56+05:30"]], nextCursor: null };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(report));
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  try {
    const agent = "12345678-1234-4123-8123-123456789abc";
    const query = { from: "2026-11-21", to: "2026-11-21", limit: 25 };
    expect(await core.getPgReport(agent, "test", query, { requestId: "test" })).toEqual(report);
    expect(new URL(fetcher.mock.calls[0]![0] as URL).pathname).toBe(
      `/v1/agents/${agent}/pg/reports/test`,
    );
  } finally {
    await core.close();
  }
});

it("sends PG wallet creates with one Core reference through the PG adapter", async () => {
  const clientRef = randomUUID();
  const agentId = randomUUID();
  const request = { clientRef, amount: 20000, returnUrl: "https://portal.example/pg/return" };
  const checkout = {
    id: randomUUID(),
    amount: 20000,
    status: "pending",
    redirectUrl: "https://gateway.example/checkout",
    expiresAt: "2026-12-14T00:03:00Z",
    createdAt: "2026-12-14T00:00:00Z",
    completedAt: null,
  };
  const context = { requestId: randomUUID() };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementation(async () => new Response(JSON.stringify(checkout), { status: 201 }));
  const client = createHttpCoreClient(testConfig(), { fetch: fetcher });
  expect(
    await client.pgTransfer("createPgTopUp", context, { agentId }, undefined, request),
  ).toEqual({ value: checkout, replayed: false });
  const [url, options] = fetcher.mock.calls[0]!;
  expect(String(url)).toContain(`/v1/agents/${agentId}/pg/add-funds/sessions`);
  expect(new Headers(options?.headers).get("idempotency-key")).toBe(clientRef);
  expect(JSON.parse(options?.body as string)).toEqual(request);
  await client.close();
});

it("validates SIM_PUBLIC_ORIGIN as an explicit HTTPS origin without a default", () => {
  const base = { SIM_DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/coresim" };
  expect(loadSimulatorConfig(base).SIM_PUBLIC_ORIGIN).toBeUndefined();
  expect(
    loadSimulatorConfig({ ...base, SIM_PUBLIC_ORIGIN: "https://api.v2.localhost:8443" })
      .SIM_PUBLIC_ORIGIN,
  ).toBe("https://api.v2.localhost:8443");
  expect(() =>
    loadSimulatorConfig({ ...base, SIM_PUBLIC_ORIGIN: "http://api.v2.localhost:8443" }),
  ).toThrow(/SIM_PUBLIC_ORIGIN/);
  expect(() =>
    loadSimulatorConfig({ ...base, SIM_PUBLIC_ORIGIN: "https://api.v2.localhost:8443/path" }),
  ).toThrow(/SIM_PUBLIC_ORIGIN/);
});
