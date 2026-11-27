import type { GetDashboardSummaryApiResponse } from "@rd/api-client";

export const noticeKind = {
  info: { severity: "info", label: "Information" },
  warning: { severity: "warning", label: "Warning" },
  critical: { severity: "error", label: "Critical notice" },
} as const;
export const dayLabel = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  timeZone: "Asia/Kolkata",
});
export const count = new Intl.NumberFormat("en-IN");
export const percent = new Intl.NumberFormat("en-IN", {
  style: "percent",
  maximumFractionDigits: 1,
});
export const totalVolume = (days: GetDashboardSummaryApiResponse["last7Days"]) =>
  days.reduce((sum, day) => sum + day.volume, 0);
