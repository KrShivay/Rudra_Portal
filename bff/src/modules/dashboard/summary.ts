import { z } from "zod";
import { paymentServiceCodeSchema } from "../../core/contract/schemas.js";
import { reportDateRange } from "../reports/pagination.js";

const dayMs = 86_400_000;
const istOffsetMs = 330 * 60_000;
const totalsSchema = z.object({ volume: z.int().nonnegative(), count: z.int().nonnegative() });
const serviceTotalsSchema = totalsSchema.extend({ service: paymentServiceCodeSchema });

export const dashboardSummarySchema = z.object({
  asOf: z.iso.datetime(),
  today: totalsSchema,
  yesterday: totalsSchema,
  last7Days: z
    .array(
      totalsSchema.extend({
        date: z.iso.date(),
      }),
    )
    .length(7),
  serviceMix: z.array(serviceTotalsSchema),
});

type ServiceTotals = z.infer<typeof serviceTotalsSchema>;
export type DashboardSummaryRow = ServiceTotals & { date: string };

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
  const byDay = new Map(dates.map((date) => [date, { date, volume: 0, count: 0 }]));
  const byService = new Map<ServiceTotals["service"], ServiceTotals>();
  for (const row of rows) {
    const day = byDay.get(row.date)!;
    day.volume += row.volume;
    day.count += row.count;
    const service = byService.get(row.service) ?? { service: row.service, volume: 0, count: 0 };
    service.volume += row.volume;
    service.count += row.count;
    byService.set(row.service, service);
  }

  const last7Days = [...byDay.values()];
  const { volume, count } = last7Days[6]!;
  const yesterday = last7Days[5]!;
  return {
    asOf: asOf.toISOString(),
    today: { volume, count },
    yesterday: { volume: yesterday.volume, count: yesterday.count },
    last7Days,
    serviceMix: [...byService.values()].sort(
      (a, b) => b.volume - a.volume || a.service.localeCompare(b.service),
    ),
  };
}
