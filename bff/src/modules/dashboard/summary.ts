import { z } from "zod";
import { paymentServiceCodeSchema, type TransactionState } from "../../core/contract/schemas.js";
import { reportDateRange } from "../reports/pagination.js";

const dayMs = 86_400_000;
const istOffsetMs = 330 * 60_000;
const totalsSchema = z.object({ volume: z.int().nonnegative(), count: z.int().nonnegative() });
const stateCountsSchema = z.object({
  success: z.int().nonnegative(),
  pending: z.int().nonnegative(),
  failed: z.int().nonnegative(),
  reversed: z.int().nonnegative(),
});
const serviceTotalsSchema = totalsSchema.extend({ service: paymentServiceCodeSchema });

export const dashboardSummarySchema = z.object({
  asOf: z.iso.datetime(),
  today: totalsSchema.extend({
    ...stateCountsSchema.shape,
    successRate: z.number().min(0).max(1).nullable(),
  }),
  yesterday: totalsSchema,
  last7Days: z
    .array(
      totalsSchema.extend({
        date: z.iso.date(),
        success: z.int().nonnegative(),
        failed: z.int().nonnegative(),
      }),
    )
    .length(7),
  serviceMix: z.array(serviceTotalsSchema),
  todayReview: z.array(
    serviceTotalsSchema.pick({ service: true }).extend({
      pending: stateCountsSchema.shape.pending,
      failed: stateCountsSchema.shape.failed,
    }),
  ),
});

type ServiceTotals = z.infer<typeof serviceTotalsSchema>;
export type DashboardSummaryRow = ServiceTotals &
  Record<TransactionState, number> & { date: string };

export function dashboardSummaryWindow(asOf: Date) {
  const dates = Array.from({ length: 7 }, (_, index) =>
    new Date(asOf.getTime() + istOffsetMs - (6 - index) * dayMs).toISOString().slice(0, 10),
  );
  return { dates, ...reportDateRange(dates[0]!, dates[6]!) };
}

export function mapDashboardSummary(
  asOf: Date,
  dates: string[],
  rows: DashboardSummaryRow[],
): z.infer<typeof dashboardSummarySchema> {
  const byDay = new Map(
    dates.map((date) => [date, { date, volume: 0, count: 0, success: 0, failed: 0 }]),
  );
  const byService = new Map<ServiceTotals["service"], ServiceTotals>();
  let pending = 0;
  let reversed = 0;
  for (const row of rows) {
    const day = byDay.get(row.date)!;
    day.volume += row.volume;
    day.count += row.count;
    day.success += row.success;
    day.failed += row.failed;
    if (row.date === dates[6]) {
      pending += row.pending;
      reversed += row.reversed;
    }
    const service = byService.get(row.service) ?? { service: row.service, volume: 0, count: 0 };
    service.volume += row.volume;
    service.count += row.count;
    byService.set(row.service, service);
  }

  const last7Days = [...byDay.values()];
  const { volume, count, success, failed } = last7Days[6]!;
  const yesterday = last7Days[5]!;
  const completed = success + failed;
  return {
    asOf: asOf.toISOString(),
    today: {
      volume,
      count,
      success,
      pending,
      failed,
      reversed,
      successRate: completed ? success / completed : null,
    },
    yesterday: { volume: yesterday.volume, count: yesterday.count },
    last7Days,
    todayReview: rows
      .filter((row) => row.date === dates[6] && (row.pending > 0 || row.failed > 0))
      .map(({ service, pending, failed }) => ({ service, pending, failed }))
      .sort((a, b) => a.service.localeCompare(b.service)),
    serviceMix: [...byService.values()].sort(
      (a, b) => b.volume - a.volume || a.service.localeCompare(b.service),
    ),
  };
}
