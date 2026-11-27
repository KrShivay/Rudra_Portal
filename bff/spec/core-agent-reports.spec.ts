import { expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { CoreOutcomeUnknownError } from "../src/core/contract/client.js";
import { commissionEarningsQuerySchema, refundsQuerySchema } from "../src/core/contract/schemas.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const dates = { from: "2026-11-01", to: "2026-11-21" };

it("validates inclusive IST ranges, service scope, and refund pagination parameters", () => {
  expect(refundsQuerySchema.parse(dates)).toEqual({ ...dates, limit: 25 });
  expect(refundsQuerySchema.parse({ ...dates, limit: "10", services: "bbps,recharge" }).limit).toBe(
    10,
  );
  for (const filters of [
    { from: "2026-11-31" },
    { from: "2026-11-22" },
    { to: "2026-12-02" },
    { services: "credit" },
    { services: "bbps," },
    { limit: "0" },
    { status: "failed" },
  ])
    expect(refundsQuerySchema.safeParse({ ...dates, ...filters }).success).toBe(false);
  expect(
    commissionEarningsQuerySchema.safeParse({ from: "2026-01-01", to: "2026-01-31" }).success,
  ).toBe(true);
  expect(
    commissionEarningsQuerySchema.safeParse({ from: "2026-01-01", to: "2026-02-01" }).success,
  ).toBe(false);
});

it("uses the agent-scoped Core paths and validates read responses", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  fetcher.mockResolvedValueOnce(Response.json({ items: [] }));
  fetcher.mockResolvedValueOnce(Response.json({ ...dates, earned: 0, items: [] }));
  fetcher.mockResolvedValueOnce(Response.json({ id: "refund-1" }));
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  const context = { requestId: "example-request" };
  try {
    expect(
      await core.listRefunds(agentId, { ...dates, services: "recharge,bbps" }, context),
    ).toEqual({ items: [], nextCursor: null });
    expect(await core.getCommissionPlan(agentId, context)).toEqual({ items: [] });
    expect(await core.getCommissionEarnings(agentId, dates, context)).toEqual({
      ...dates,
      earned: 0,
      items: [],
    });
    await expect(core.getRefund(agentId, "refund/1", context)).rejects.toBeInstanceOf(
      CoreOutcomeUnknownError,
    );
    const urls = fetcher.mock.calls.map(([url]) => new URL(String(url)));
    expect(urls.map((url) => url.pathname)).toEqual([
      `/v1/agents/${agentId}/refunds`,
      `/v1/agents/${agentId}/commission/plan`,
      `/v1/agents/${agentId}/commission/earnings`,
      `/v1/agents/${agentId}/refunds/refund%2F1`,
    ]);
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({
      ...dates,
      services: "recharge,bbps",
      limit: "25",
    });
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("X-Request-ID")).toBe(
      "example-request",
    );
  } finally {
    await core.close();
  }
});
