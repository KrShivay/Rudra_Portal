import { useId, useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Chip, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import FilterList from "@mui/icons-material/FilterList";
import { Panel } from "@rd/ui";
import { useIstToday } from "./dates";
import { InvoiceDialog } from "./InvoiceDialog";
import { statuses } from "./labels";
import { ReportTable } from "./ReportTable";
import type { ReportLimit, ReportRow, ReportService, ReportState } from "./reportColumns";
import { useReport } from "./useReport";

const filters = [undefined, "success", "pending", "failed"] as const;
const defaultTransactionHref = (row: ReportRow) =>
  `/reports?${new URLSearchParams({
    service: row.service,
    period: "today",
    search: row.id,
    transactionId: row.id,
  })}`;

export type TodayHistoryProps = {
  service: ReportService;
  title?: string;
  transactionHref?: (row: ReportRow) => string;
  renderActions?: (row: ReportRow) => ReactNode;
};

export function TodayHistory({
  service,
  title,
  transactionHref,
  renderActions,
}: TodayHistoryProps) {
  const today = useIstToday();
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const filterId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [state, setState] = useState<ReportState>();
  const [limit, setLimit] = useState<ReportLimit>(25);
  const [selected, setSelected] = useState<ReportRow>();
  const report = useReport({ service, from: today, to: today, state, limit });

  const invoice =
    selected?.service === service
      ? (report.rows.find(({ id }) => id === selected.id) ?? selected)
      : undefined;

  return (
    <Panel title={title ?? "Today's transactions"} dense>
      {mobile && (
        <Stack alignItems="start" gap={1}>
          <Button
            variant="outlined"
            startIcon={<FilterList />}
            aria-expanded={filtersOpen}
            aria-controls={filtersOpen ? filterId : undefined}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            Filter
          </Button>
          <Typography variant="body2" color="var(--rd-fx-muted)">
            {state ? statuses[state].label : "All statuses"} · {today} (created date, IST)
          </Typography>
        </Stack>
      )}
      {(!mobile || filtersOpen) && (
        <Stack
          id={filterId}
          direction="row"
          flexWrap="wrap"
          gap={1}
          role="group"
          aria-label="Filter by status"
        >
          {filters.map((filter) => (
            <Chip
              key={filter ?? "all"}
              label={filter ? statuses[filter].label : "All"}
              color={filter === state ? "primary" : "default"}
              variant={filter === state ? "filled" : "outlined"}
              size="small"
              aria-pressed={filter === state}
              onClick={() => setState(filter)}
            />
          ))}
        </Stack>
      )}
      <ReportTable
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
              size="small"
              component={RouterLink}
              to={(transactionHref ?? defaultTransactionHref)(row)}
              preventScrollReset
              sx={{ overflowWrap: "anywhere" }}
            >
              Open transaction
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
