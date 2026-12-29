import { useHistoryMessages } from "./i18n";
import type { MouseEvent, ReactNode } from "react";
import {
  Box,
  Button,
  Link,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useListReportQuery } from "@rd/api-client";
import { WalletBalance } from "@rd/platform";
import {
  EmptyState,
  formatDateTime,
  KeyValueList,
  Panel,
  StatusBadge,
  StatusPill,
  tabularNumerals,
  type StatusBadgeProps,
} from "@rd/ui";
import { useIstToday } from "./dates";
import { amountLabel } from "./labels";
import type { ReportService } from "./reportColumns";

type ServiceActivity = {
  href: string;
  /** Opens the activity inside the current page. New-tab clicks still follow `href`. */
  onViewAll?: () => void;
  items?: readonly {
    id: string;
    amount: number;
    createdAt: string;
    state: StatusBadgeProps["status"];
    label?: string;
  }[];
  failed: boolean;
  retry: () => void;
};

export type ServiceContextPanelProps = {
  service?: ReportService;
  activity?: ServiceActivity;
  /** Wallet amounts in paise. */
  balance?: { available: number; held: number };
  /** `highlight` marks the figure to look at first; `other` keeps a non-money rule apart. */
  rules?: readonly (readonly [label: string, value: ReactNode, kind?: "highlight" | "other"])[];
  /** Volume in paise for the current IST day. */
  todayTotals?: { volume: number; count: number };
  /** Defaults to 5. The report API provides up to 50 recent transactions. */
  recentLimit?: number;
  payment?: { preview?: { label: string; delta: number } };
};

const counts = new Intl.NumberFormat("en-IN");

function Rules({
  rows,
  divided,
}: {
  rows: NonNullable<ServiceContextPanelProps["rules"]>;
  divided?: boolean;
}) {
  if (!rows.length) return null;
  return (
    <Box
      component="dl"
      sx={{ m: 0, ...(divided && { pt: 0.5, borderTop: 1, borderColor: "divider" }) }}
    >
      {rows.map(([label, value, kind]) => (
        <Stack
          key={label}
          direction="row"
          alignItems="baseline"
          justifyContent="space-between"
          gap={2}
          sx={{ py: 0.5 }}
        >
          <Typography component="dt" variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography
            component="dd"
            variant={kind === "highlight" ? "subtitle1" : "body2"}
            sx={{
              m: 0,
              minWidth: 0,
              textAlign: "right",
              overflowWrap: "anywhere",
              ...tabularNumerals,
            }}
          >
            {value}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

export function ServiceContextPanel({
  service,
  activity,
  balance,
  rules,
  todayTotals,
  recentLimit = 5,
  payment,
}: ServiceContextPanelProps) {
  const msg = useHistoryMessages();
  const mobile = useMediaQuery(useTheme().breakpoints.down("md"));
  const to = useIstToday();
  const from = new Date(Date.parse(to) - 30 * 86_400_000).toISOString().slice(0, 10);
  const size = Math.max(0, Math.min(50, Math.floor(recentLimit)));
  const limit = size <= 10 ? 10 : size <= 25 ? 25 : 50;
  const query = useListReportQuery(
    { service: service ?? "recharge", from, to, limit },
    { skip: !size || !service, refetchOnMountOrArgChange: true },
  );
  const rows = (activity?.items ?? query.currentData?.items)?.slice(0, size) ?? [];
  const loading = Boolean(
    size &&
    (activity
      ? !activity.items && !activity.failed
      : !query.currentData && (query.isFetching || query.isUninitialized)),
  );
  const failed = activity
    ? !activity.items && activity.failed
    : !query.currentData && query.isError;

  const viewAll = (activity?.href || service) && (
    <Link
      variant="body2"
      href={activity?.href ?? "/reports?service=" + service}
      onClick={(event: MouseEvent) => {
        if (!activity?.onViewAll || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        activity.onViewAll();
      }}
    >
      {msg.viewAll}
    </Link>
  );

  const content = (
    <Stack spacing={2}>
      {/* The debit is on screen, so a plain projection would give away a hidden balance. */}
      {balance && payment?.preview && (
        <WalletBalance
          label={payment.preview.label}
          amount={balance.available + payment.preview.delta}
          compact
        />
      )}
      {!!rules?.length && (
        <Stack spacing={0.5}>
          <Typography component="h3" variant="subtitle2">
            {msg.rulesAndLimits}
          </Typography>
          <Rules rows={rules.filter(([, , kind]) => kind !== "other")} />
          <Rules rows={rules.filter(([, , kind]) => kind === "other")} divided />
        </Stack>
      )}
      {todayTotals && (
        <Stack spacing={0.5}>
          <Typography component="h3" variant="subtitle2">
            {msg.todayTotals}
          </Typography>
          <KeyValueList
            rows={[
              { label: msg.volume, value: amountLabel(todayTotals.volume) },
              { label: msg.transactions, value: counts.format(todayTotals.count) },
            ]}
          />
        </Stack>
      )}
      {size > 0 && (
        <Stack spacing={0.5}>
          <Stack direction="row" alignItems="baseline" justifyContent="space-between" gap={1}>
            <Typography component="h3" variant="subtitle2">
              {activity ? msg.recentToday : msg.recentTransactions}
            </Typography>
            {viewAll}
          </Stack>
          {loading ? (
            <Box role="status" aria-label={msg.loadingRecentTransactions}>
              <Skeleton variant="rounded" sx={{ height: 44, mb: 0.5 }} />
              <Skeleton variant="rounded" sx={{ height: 44 }} />
            </Box>
          ) : failed ? (
            <Stack alignItems="center">
              <EmptyState title={msg.recentTransactionsUnavailable} />
              <Button
                size="small"
                variant="outlined"
                onClick={activity?.retry ?? (() => void query.refetch())}
              >
                {msg.retry}
              </Button>
            </Stack>
          ) : !rows.length ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
              {msg.noRecentTransactions}
            </Typography>
          ) : (
            <Stack component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
              {rows.map((row) => (
                <Stack
                  key={row.id}
                  component="li"
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  flexWrap="wrap"
                  gap={0.5}
                  sx={{ minHeight: 44, py: 0.5, "& + &": { borderTop: 1, borderColor: "divider" } }}
                >
                  <Box>
                    <Typography variant="body2" sx={tabularNumerals}>
                      {amountLabel(row.amount)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>
                    </Typography>
                  </Box>
                  {activity ? (
                    <StatusBadge
                      status={row.state}
                      label={"label" in row ? row.label : undefined}
                    />
                  ) : payment ? (
                    <StatusPill status={row.state} />
                  ) : (
                    <StatusBadge status={row.state} />
                  )}
                </Stack>
              ))}
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  );

  return (
    <Panel title={msg.serviceOverview} dense actions={size > 0 ? undefined : viewAll || undefined}>
      {mobile ? (
        <Box component="details">
          <Typography component="summary" variant="body2" sx={{ mb: 1, cursor: "pointer" }}>
            {msg.serviceDetails}
          </Typography>
          {content}
        </Box>
      ) : (
        content
      )}
    </Panel>
  );
}
