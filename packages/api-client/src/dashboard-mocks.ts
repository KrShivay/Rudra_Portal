import type { GetDashboardSummaryApiResponse } from "./generated-api";

const dailyTotals = [
  { volume: 1_864_800, count: 29 },
  { volume: 2_121_600, count: 33 },
  { volume: 1_759_200, count: 27 },
  { volume: 2_465_000, count: 38 },
  { volume: 2_245_600, count: 35 },
  { volume: 1_987_200, count: 31 },
  { volume: 2_634_800, count: 41 },
];
const serviceMix: GetDashboardSummaryApiResponse["serviceMix"] = [
  { service: "settlement", volume: 5_480_000, count: 19 },
  { service: "bc", volume: 4_225_000, count: 47 },
  { service: "aeps", volume: 2_860_000, count: 36 },
  { service: "bbps", volume: 1_540_000, count: 62 },
  { service: "recharge", volume: 973_200, count: 70 },
];

export function dashboardSummaryFixture(
  asOf: Date,
  empty: boolean,
): GetDashboardSummaryApiResponse {
  const last7Days = dailyTotals.map((totals, index) => ({
    date: new Date(asOf.getTime() + 330 * 60_000 - (6 - index) * 86_400_000)
      .toISOString()
      .slice(0, 10),
    ...(empty ? { volume: 0, count: 0 } : totals),
  }));
  const { volume, count } = last7Days[6]!;
  const yesterday = last7Days[5]!;
  return {
    asOf: asOf.toISOString(),
    today: { volume, count },
    yesterday: { volume: yesterday.volume, count: yesterday.count },
    last7Days,
    serviceMix: empty ? [] : serviceMix,
  };
}
