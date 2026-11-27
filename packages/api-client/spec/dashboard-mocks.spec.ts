import { setupServer } from "msw/node";
import { afterAll, beforeAll, expect, it } from "vitest";
import { api, createApiStore, useGetDashboardSummaryQuery } from "../src/index";
import { createHandlers } from "../src/mocks";

const origin = "https://api.example.test";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

it.each(["success", "empty"] as const)(
  "serves the %s dashboard summary through RTK Query",
  async (scenario) => {
    expect(typeof useGetDashboardSummaryQuery).toBe("function");
    server.resetHandlers(...createHandlers(origin, "success", scenario));
    expect((await fetch(origin + "/v1/dashboard/summary")).status).toBe(401);
    await fetch(origin + "/v1/login", { method: "POST" });
    const store = createApiStore({ apiUrl: origin, onUnauthorized: () => {} });
    const summary = await store
      .dispatch(api.endpoints.getDashboardSummary.initiate(undefined, { subscribe: false }))
      .unwrap();
    expect(summary.last7Days).toHaveLength(7);
    expect(summary.last7Days.map(({ date }) => date)).toEqual(
      Array.from({ length: 7 }, (_, index) =>
        new Date(Date.parse(summary.asOf) + 330 * 60_000 - (6 - index) * 86_400_000)
          .toISOString()
          .slice(0, 10),
      ),
    );
    expect(summary.yesterday).toEqual({
      volume: summary.last7Days[5]!.volume,
      count: summary.last7Days[5]!.count,
    });
    if (scenario === "empty") {
      expect(summary.today).toEqual({
        volume: 0,
        count: 0,
        success: 0,
        pending: 0,
        failed: 0,
        reversed: 0,
        successRate: null,
      });
      expect(
        summary.last7Days.every(
          ({ volume, count, success, failed }) =>
            volume === 0 && count === 0 && success === 0 && failed === 0,
        ),
      ).toBe(true);
      expect(summary.serviceMix).toEqual([]);
    } else {
      expect(summary.today.successRate).toBe(37 / 40);
      expect(summary.serviceMix.map(({ service }) => service)).toEqual([
        "settlement",
        "bc",
        "aeps",
        "bbps",
        "recharge",
      ]);
      for (const key of ["count", "volume"] as const) {
        expect(summary.serviceMix.reduce((sum, row) => sum + row[key], 0)).toBe(
          summary.last7Days.reduce((sum, row) => sum + row[key], 0),
        );
      }
    }
  },
);
