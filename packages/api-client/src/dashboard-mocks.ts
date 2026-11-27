import type { GetDashboardSummaryApiResponse } from "./generated-api";

const dailyTotals = [
  { volume: 1_864_800, count: 29, success: 27, failed: 1 },
  { volume: 2_121_600, count: 33, success: 31, failed: 1 },
  { volume: 1_759_200, count: 27, success: 25, failed: 2 },
  { volume: 2_465_000, count: 38, success: 35, failed: 2 },
  { volume: 2_245_600, count: 35, success: 34, failed: 1 },
  { volume: 1_987_200, count: 31, success: 29, failed: 1 },
  { volume: 2_634_800, count: 41, success: 37, failed: 3 },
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
    ...(empty ? { volume: 0, count: 0, success: 0, failed: 0 } : totals),
  }));
  const { volume, count, success, failed } = last7Days[6]!;
  const yesterday = last7Days[5]!;
  return {
    asOf: asOf.toISOString(),
    today: {
      volume,
      count,
      success,
      pending: empty ? 0 : 1,
      failed,
      reversed: empty ? 0 : 1,
      successRate: empty ? null : success / (success + failed),
    },
    yesterday: { volume: yesterday.volume, count: yesterday.count },
    last7Days,
    todayReview: empty
      ? []
      : [
          { service: "bc", pending: 1, failed: 0 },
          { service: "bbps", pending: 0, failed: 1 },
          { service: "settlement", pending: 0, failed: 2 },
        ],
    serviceMix: empty ? [] : serviceMix,
  };
}
