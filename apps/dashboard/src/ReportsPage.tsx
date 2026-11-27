import { TransactionDetails } from "./TransactionDetails";
import { supportHref, transactionHref } from "./transaction-links";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { downloadReportFile, type createApiStore } from "@rd/api-client";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { GlobalStyles, MenuItem, TextField, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import FilterList from "@mui/icons-material/FilterList";
import {
  InvoiceDialog,
  ReportTable,
  istRange,
  reportStatuses,
  useReport,
  type IstPeriod,
  type ReportLimit,
  type ReportRow,
  type ReportService,
  type ReportState,
  type ReportSort,
  type SortDirection,
  type UseReportArgs,
} from "@rd/history";
import { useSession } from "@rd/platform";
import {
  Box,
  Button,
  Link,
  PageHeader,
  Panel,
  SegmentedTabs,
  ServiceIcon,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { reportRangeError } from "./report-date-range";
import { serviceIcons } from "./service-icons";
import { services } from "./service-labels";

const reportServices = ["recharge", "bbps", "bc", "settlement", "aeps", "credit"] as const;
const serviceReports = {
  cms: "/cms?tab=reports",
  pg: "/pg?tab=reports",
  insurance: "/insurance?tab=reports",
  network: "/network",
  upi: "/upi?tab=history",
} as const;

function reportServiceLabel(service: ReportService) {
  return service === "credit" ? "Load wallet" : services[service];
}
const periods = {
  today: "Today",
  yesterday: "Yesterday",
  last7: "Last 7 days",
  thisMonth: "This month",
  custom: "Custom",
} satisfies Record<IstPeriod | "custom", string>;
const datePresets = Object.keys(periods) as (keyof typeof periods)[];
const reportStates = Object.keys(reportStatuses) as ReportState[];
const reportSorts = ["date", "amount", "status"] as const;
const limits = [10, 25, 50] as const;
type Range = ReturnType<typeof istRange>;

// Let the shell header, breadcrumbs and bottom padding keep their natural sizes.
const reportLayout = (
  <GlobalStyles
    styles={{
      "@media screen and (min-width: 1024px)": {
        "#root:has(> [data-portal-layout] [data-reports-page])": {
          display: "flex",
          flexDirection: "column",
          height: "100dvh",
        },
        "[data-portal-layout]:has([data-reports-page]), [data-portal-layout] > :has(> [data-reports-page])":
          { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 },
      },
    }}
  />
);

function CustomRange({ range, apply }: { range: Range; apply: (range: Range) => void }) {
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState(() => reportRangeError(range));

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = reportRangeError(draft);
    setError(message);
    if (!message) apply(draft);
  }

  return (
    <Box component="form" autoComplete="off" noValidate onSubmit={submit} sx={{ minWidth: 0 }}>
      <Stack direction={{ xs: "column", sm: "row" }} gap={1} alignItems="start">
        <Box
          sx={{
            flex: 1,
            width: "100%",
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 1,
          }}
        >
          <TextField
            id="report-from"
            type="date"
            label="From date (IST)"
            size="small"
            required
            InputLabelProps={{ shrink: true }}
            inputProps={{ "aria-describedby": error ? "report-to-helper-text" : undefined }}
            value={draft.from}
            error={Boolean(error)}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
          <TextField
            id="report-to"
            type="date"
            label="To date (IST)"
            size="small"
            required
            InputLabelProps={{ shrink: true }}
            value={draft.to}
            error={Boolean(error)}
            helperText={error || undefined}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </Box>
        <Button type="submit" variant="outlined" sx={{ width: { xs: "100%", sm: "auto" } }}>
          Apply dates
        </Button>
      </Stack>
    </Box>
  );
}

function ReportResults({
  filters,
  limit,
  onLimitChange,
  onSearch,
  onSort,
}: {
  filters: UseReportArgs;
  limit: ReportLimit;
  onLimitChange: (limit: ReportLimit) => void;
  onSearch: (search: string) => void;
  onSort: (sort: ReportSort, direction: SortDirection) => void;
}) {
  const { service, from, to, state, search, sort, direction } = filters;
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const exportRequest = useRef<AbortController>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  useEffect(() => {
    setExportError(undefined);
    setExporting(false);
    return () => {
      exportRequest.current?.abort();
      exportRequest.current = undefined;
    };
  }, [service, from, to, state, search, sort, direction]);

  async function exportCsv() {
    if (exportRequest.current) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExportError(undefined);
    setExporting(true);
    try {
      const blob = await dispatch(
        downloadReportFile({ service, from, to, state, search, sort, direction }, controller),
      );
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = service + "-report.csv";
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const data =
          error &&
          typeof error === "object" &&
          "status" in error &&
          error.status === 422 &&
          "data" in error
            ? error.data
            : undefined;
        const detail =
          data && typeof data === "object" && "detail" in data ? data.detail : undefined;
        setExportError(
          typeof detail === "string" ? detail : "CSV export could not complete. Try again.",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        exportRequest.current = undefined;
        setExporting(false);
      }
    }
  }
  const report = useReport({ ...filters, limit });
  const [selected, setSelected] = useState<ReportRow>();
  const [params, setParams] = useSearchParams();
  const details = params.get("transactionId");
  function setDetails(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("transactionId", id);
    else {
      next.delete("transactionId");
      next.delete("refundId");
    }
    setParams(next, { preventScrollReset: true });
  }
  const total =
    report.counts && Object.values(report.counts).reduce((sum, count) => sum + count, 0);
  const invoice = report.rows.find(({ id }) => id === selected?.id) ?? selected;

  return (
    <>
      <ReportTable
        fill
        range={{
          counts: report.counts,
          search: search ?? "",
          onSearch,
          sort: sort ?? "date",
          direction: direction ?? "desc",
          onSort,
          onExport: () => void exportCsv(),
          exporting,
          exportError,
        }}
        service={service}
        rows={report.rows}
        loading={report.loading}
        failed={report.failed}
        retry={report.retry}
        onInvoice={setSelected}
        renderActions={(row) =>
          service === "credit" ? (
            <Button component={RouterLink} to={supportHref(row.id, service)} size="small">
              Get help with this transaction
            </Button>
          ) : (
            <Stack direction="row" gap={1}>
              <Button size="small" onClick={() => setDetails(row.id)}>
                Details
              </Button>
              {transactionHref(row.id, service) && (
                <Button size="small" component={RouterLink} to={transactionHref(row.id, service)!}>
                  Open transaction
                </Button>
              )}
            </Stack>
          )
        }
        pagination={{
          page: report.page,
          total,
          hasNext: report.hasNext,
          onNext: report.onNext,
          onPrevious: report.onPrevious,
          limit,
          onLimitChange,
        }}
      />
      {details && (
        <TransactionDetails
          id={details}
          onClose={() => setDetails(undefined)}
          refundId={details === search ? (params.get("refundId") ?? undefined) : undefined}
        />
      )}
      {invoice && (
        <InvoiceDialog service={service} row={invoice} onClose={() => setSelected(undefined)} />
      )}
    </>
  );
}

function Reports({ available }: { available: readonly ReportService[] }) {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const service = available.find((value) => value === params.get("service")) ?? available[0];
  const period = datePresets.find((value) => value === params.get("period")) ?? "today";
  const custom = period === "custom";
  const range = custom
    ? { from: params.get("from") ?? "", to: params.get("to") ?? "" }
    : istRange(period);
  const availableStates = reportStates.filter(
    (value) => value !== "reversed" || service !== "credit",
  );
  const state = availableStates.find((value) => value === params.get("state"));
  const search = params.get("search")?.trim().slice(0, 120) || undefined;
  const sort = reportSorts.find((value) => value === params.get("sort"));
  const direction = (["asc", "desc"] as const).find((value) => value === params.get("direction"));
  const limit = limits.find((value) => value === Number(params.get("limit"))) ?? 25;

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true });
  }

  const scope = (
    <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
      <Typography variant="body2" color="var(--rd-fx-muted)" sx={{ overflowWrap: "anywhere" }}>
        {reportServiceLabel(service)} · {state ? reportStatuses[state].label : "All statuses"} ·{" "}
        {range.from && range.to
          ? `${range.from}${range.from === range.to ? "" : ` to ${range.to}`}`
          : "Choose dates"}{" "}
        (created date, IST){search && ` · Reference: ${search}`}
      </Typography>
      {(service !== available[0] || period !== "today" || state || search) && (
        <Button
          size="small"
          onClick={() =>
            update({ service: null, period: null, from: null, to: null, state: null, search: null })
          }
        >
          Clear filters
        </Button>
      )}
    </Stack>
  );
  const fields = (
    <Stack spacing={1.5} id={filterId}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        gap={1.5}
        alignItems={{ xs: "stretch", sm: "center" }}
        flexWrap="wrap"
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)",
            gap: 1,
          }}
        >
          <TextField
            id="report-service"
            label="Service"
            select
            size="small"
            value={service}
            sx={{ minWidth: { sm: 175 } }}
            onChange={(event) => {
              const next = event.target.value;
              update(
                next === "credit" && state === "reversed"
                  ? { service: next, state: null }
                  : { service: next },
              );
            }}
          >
            {available.map((value) => (
              <MenuItem key={value} value={value}>
                <Stack component="span" direction="row" gap={0.75} alignItems="center">
                  <ServiceIcon name={serviceIcons[value]} />
                  {reportServiceLabel(value)}
                </Stack>
              </MenuItem>
            ))}
          </TextField>
          <TextField
            id="report-status"
            label="Status"
            select
            size="small"
            value={state ?? "all"}
            sx={{ minWidth: { sm: 132 } }}
            onChange={(event) =>
              update({ state: event.target.value === "all" ? null : event.target.value })
            }
          >
            <MenuItem value="all">All</MenuItem>
            {availableStates.map((value) => (
              <MenuItem key={value} value={value}>
                <StatusBadge status={value} label={reportStatuses[value].label} />
              </MenuItem>
            ))}
          </TextField>
        </Box>
        <Box sx={{ minWidth: 0, maxWidth: "100%" }}>
          <SegmentedTabs
            revealOptions
            label="Date range"
            value={period}
            tabs={datePresets.map((value) => ({
              value,
              label: periods[value],
              id: `report-period-${value}`,
              panelId: "report-period-results",
            }))}
            onChange={(value) =>
              value === "custom"
                ? update({ period: value, from: range.from, to: range.to })
                : update({ period: value, from: null, to: null })
            }
          />
        </Box>
      </Stack>
      {custom && (
        <CustomRange
          key={`${range.from}/${range.to}`}
          range={range}
          apply={({ from, to }) => update({ from, to })}
        />
      )}
    </Stack>
  );

  return (
    <>
      <Box sx={{ flexShrink: 0 }}>
        {mobile ? (
          <Stack gap={1} alignItems="start">
            <Button
              variant="outlined"
              startIcon={<FilterList />}
              aria-expanded={filtersOpen}
              aria-controls={filtersOpen ? filterId : undefined}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              Filter
            </Button>
            {scope}
            {filtersOpen && fields}
          </Stack>
        ) : (
          <Panel title="Filters" dense>
            {fields}
            {scope}
          </Panel>
        )}
      </Box>
      <Stack
        id="report-period-results"
        role={mobile && !filtersOpen ? "region" : "tabpanel"}
        aria-label={mobile && !filtersOpen ? "Report results" : undefined}
        aria-labelledby={mobile && !filtersOpen ? undefined : `report-period-${period}`}
        sx={{ flex: 1, minHeight: { xs: 260, md: 160 } }}
      >
        {(!custom || !reportRangeError(range)) && (
          <ReportResults
            key={service}
            filters={{ service, ...range, state, search, sort, direction }}
            limit={limit}
            onLimitChange={(value) => update({ limit: String(value) })}
            onSearch={(value) => update({ search: value || null })}
            onSort={(sort, direction) => update({ sort, direction })}
          />
        )}
      </Stack>
    </>
  );
}

export function Component() {
  const session = useSession();
  const entitlements = session.status === "active" ? session.agent.entitlements : [];
  const enabled = (service: string) =>
    entitlements.some(({ serviceCode, enabled }) => serviceCode === service && enabled);
  const otherReports = (Object.keys(serviceReports) as (keyof typeof serviceReports)[]).filter(
    enabled,
  );

  return (
    <Stack
      data-reports-page
      spacing={2}
      sx={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: "auto" }}
    >
      {reportLayout}
      <PageHeader title="Reports" />
      {otherReports.length > 0 && (
        <Stack
          component="nav"
          aria-label="Service reports and history"
          direction="row"
          flexWrap="wrap"
          gap={1}
          sx={{ flexShrink: 0 }}
        >
          <Typography variant="body2" color="var(--rd-fx-muted)">
            Service reports and history
          </Typography>
          {otherReports.map((service) => (
            <Link key={service} component={RouterLink} to={serviceReports[service]} variant="body2">
              {services[service]}
            </Link>
          ))}
        </Stack>
      )}
      {session.status === "active" && (
        <Reports
          available={reportServices.filter((service) => service === "credit" || enabled(service))}
        />
      )}
    </Stack>
  );
}
