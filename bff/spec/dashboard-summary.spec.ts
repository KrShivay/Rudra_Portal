import { describe, expect, it } from "vitest";
import { dashboardSummaryWindow, mapDashboardSummary } from "../src/modules/dashboard/summary.js";

describe("dashboard summary mapping", () => {
  const asOf = new Date("2026-11-19T18:31:00.000Z");
  const { dates, from, until } = dashboardSummaryWindow(asOf);
  const zero = { volume: 0, count: 0 };

  it("uses seven IST dates with inclusive lower and exclusive upper bounds", () => {
    expect(dates).toEqual([
      "2026-11-14",
      "2026-11-15",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
    ]);
    expect(from.toISOString()).toBe("2026-11-13T18:30:00.000Z");
    expect(until.toISOString()).toBe("2026-11-20T18:30:00.000Z");
  });

  it("combines unsorted day and service rows and zero fills the gaps", () => {
    const summary = mapDashboardSummary(asOf, dates, [
      {
        ...zero,
        date: "2026-11-20",
        service: "recharge",
        volume: 300,
        count: 3,
      },
      { ...zero, date: "2026-11-19", service: "recharge", volume: 800, count: 1 },
      { ...zero, date: "2026-11-20", service: "bbps", volume: 400, count: 1 },
    ]);
    expect(summary).toEqual({
      asOf: asOf.toISOString(),
      today: {
        volume: 700,
        count: 4,
      },
      yesterday: { volume: 800, count: 1 },
      last7Days: [
        ...dates.slice(0, 5).map((date) => ({ date, volume: 0, count: 0 })),
        { date: "2026-11-19", volume: 800, count: 1 },
        { date: "2026-11-20", volume: 700, count: 4 },
      ],
      serviceMix: [
        { service: "recharge", volume: 1100, count: 4 },
        { service: "bbps", volume: 400, count: 1 },
      ],
    });
  });
});
