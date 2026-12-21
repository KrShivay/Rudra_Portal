import type { GetDashboardSummaryApiResponse, GetHomeApiResponse } from "@rd/api-client";
import {
  Amount,
  BarChart,
  EmptyState,
  MixList,
  NoticeList,
  Stack,
  Typography,
  formatInr,
} from "@rd/ui";
import { count, dayLabel, noticeKind, percent, totalVolume } from "./home-format";
import { services } from "./service-labels";

export { RecentTransactions } from "./RecentTransactions";

type Notice = GetHomeApiResponse["notices"][number];
type Summary = GetDashboardSummaryApiResponse;

const relative = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

function relativeTime(publishedAt: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(publishedAt)) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), "hour");
  return relative.format(-Math.floor(minutes / 1440), "day");
}

export function Notices({ notices, read }: { notices: Notice[]; read: ReadonlySet<string> }) {
  if (!notices.length)
    return (
      // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
      <EmptyState title="You’re all caught up">New notices will appear here.</EmptyState>
    );
  return (
    <NoticeList
      items={notices.map(({ id, title, body, severity, publishedAt }) => ({
        id,
        title,
        body,
        severity,
        label: noticeKind[severity].label,
        unread: !read.has(`notice:${id}`),
        publishedAt: publishedAt ?? undefined,
        time: publishedAt ? relativeTime(publishedAt) : undefined,
      }))}
    />
  );
}

export function VolumeChart({ last7Days }: Pick<Summary, "last7Days">) {
  return last7Days.some(({ count }) => count > 0) ? (
    <Stack gap={1} sx={{ "& svg": { maxWidth: 433 }, "& text": { fontSize: 16 } }}>
      <Typography variant="h5">
        <Amount value={totalVolume(last7Days) / 100} />
      </Typography>
      <BarChart
        label="Volume, last 7 days (IST)"
        highlightIndex={last7Days.length - 1}
        data={last7Days.map(({ date, volume }, index) => ({
          label:
            index === last7Days.length - 1
              ? "Today"
              : dayLabel.format(new Date(`${date}T12:00:00+05:30`)),
          value: volume / 100,
        }))}
        formatValue={formatInr}
      />
    </Stack>
  ) : (
    // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
    <EmptyState title="No volume in the last 7 days" />
  );
}

export function ServiceMix({ serviceMix }: Pick<Summary, "serviceMix">) {
  const total = serviceMix.reduce((sum, { volume }) => sum + volume, 0);
  if (!total)
    return (
      // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
      <EmptyState title="No service volume in the last 7 days" />
    );
  return (
    <MixList
      items={serviceMix.map(({ service, count: transactions, volume }) => ({
        key: service,
        label: services[service],
        meta: `${count.format(transactions)} txn`,
        amount: <Amount value={volume / 100} />,
        share: volume / total,
        shareText: percent.format(volume / total),
      }))}
    />
  );
}
