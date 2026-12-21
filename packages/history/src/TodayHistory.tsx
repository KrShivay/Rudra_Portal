import { useHistoryMessages } from "./i18n";
import { useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, CircularProgress, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { formatDate, Panel } from "@rd/ui";
import { useIstToday } from "./dates";
import { InvoiceDialog } from "./InvoiceDialog";
import { ReportTable } from "./ReportTable";
import type { ReportLimit, ReportRow, ReportService } from "./reportColumns";
import { useReport } from "./useReport";

const defaultTransactionHref = (row: ReportRow) =>
  `/reports?${new URLSearchParams({
    service: row.service,
    period: "today",
    search: row.id,
    transactionId: row.id,
  })}`;

export type TodayHistoryProps = {
  service: ReportService;
  testId?: string;
  title?: string;
  transactionHref?: (row: ReportRow) => string;
  renderActions?: (row: ReportRow) => ReactNode;
};

export function TodayHistory({
  service,
  testId,
  title,
  transactionHref,
  renderActions,
}: TodayHistoryProps) {
  const msg = useHistoryMessages();
  const today = useIstToday();
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [limit, setLimit] = useState<ReportLimit>(mobile ? 10 : 25);
  const [selected, setSelected] = useState<ReportRow>();
  const report = useReport({ service, from: today, to: today, limit });

  const invoice =
    selected?.service === service
      ? (report.rows.find(({ id }) => id === selected.id) ?? selected)
      : undefined;

  return (
    <Panel
      testId={testId}
      title={title ?? msg.todayTransactions}
      dense
      actions={
        <Button
          data-testid={testId && `${testId}-refresh`}
          size="small"
          onClick={report.retry}
          disabled={report.loading || report.refreshing}
          aria-busy={report.refreshing || undefined}
          startIcon={report.refreshing ? <CircularProgress size={14} color="inherit" /> : undefined}
        >
          {report.refreshing ? msg.refreshing : msg.refresh}
        </Button>
      }
    >
      {mobile && (
        <Typography variant="body2" color="var(--rd-fx-muted)">
          {msg.createdDate(formatDate(today))}
        </Typography>
      )}
      <ReportTable
        testId={testId}
        variant="today"
        service={service}
        rows={report.rows}
        loading={report.loading}
        failed={report.failed}
        retry={report.retry}
        onInvoice={setSelected}
        renderActions={(row) => (
          <>
            <Button
              data-testid={testId && `${testId}-open-${row.id}`}
              size="small"
              component={RouterLink}
              to={(transactionHref ?? defaultTransactionHref)(row)}
              // In-page invoice links open a modal; don't leave a history entry.
              replace={Boolean(transactionHref)}
              preventScrollReset
              sx={{ overflowWrap: "anywhere" }}
            >
              {msg.openTransaction}
            </Button>
            {renderActions?.(row)}
          </>
        )}
        pagination={{
          page: report.page,
          hasNext: report.hasNext,
          onNext: report.onNext,
          onPrevious: report.onPrevious,
          limit,
          onLimitChange: setLimit,
        }}
      />
      {invoice && (
        <InvoiceDialog service={service} row={invoice} onClose={() => setSelected(undefined)} />
      )}
    </Panel>
  );
}
