import { TransactionDetails } from "./TransactionDetails";
import { supportHref, transactionHref } from "./transaction-links";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useDispatch } from "react-redux";
import { downloadReportFile, type createApiStore } from "@rd/api-client";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { GlobalStyles, MenuItem, TextField, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
  FilterToggle,
  InvoiceDialog,
  ReportTable,
  istRange,
  useReport,
  type IstPeriod,
  type ReportFilter,
  type ReportLimit,
  type ReportRow,
  type ReportService,
  type ReportSort,
  type ReportTableProps,
  type SortDirection,
  type UseReportArgs,
} from "@rd/history";
import { useSession, useLanguage } from "@rd/platform";
import { dashboardMessages } from "./messages";
import {
  Box,
  Button,
  downloadBlob,
  PageHeader,
  FilterBar,
  SegmentedTabs,
  ServiceIcon,
  Stack,
  Typography,
  formatDate,
} from "@rd/ui";
import { reportRangeError } from "./report-date-range";
import { serviceIcons } from "./service-icons";
import { services } from "./service-labels";

const reportServices = [
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
  "upi",
  "pg",
  "insurance",
  "cms",
  "network",
  "credit",
] as const;

const serviceFilterKeys = [
  "kind",
  "category",
  "mode",
  "transferDirection",
  "cardType",
  "cardNetwork",
] as const satisfies readonly ReportFilter["key"][];

const transactionDetailServices = new Set<ReportService>([
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
]);

const datePresets = [
  "today",
  "yesterday",
  "last7",
  "thisMonth",
  "custom",
] as const satisfies readonly (IstPeriod | "custom")[];
const reportSorts = ["date", "amount"] as const;
const limits = [10, 25, 50] as const;
type Range = ReturnType<typeof istRange>;

function reportServiceLabel(service: ReportService, loadWallet: string) {
  return service === "credit" ? loadWallet : services[service];
}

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
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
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
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <TextField
            id="report-from"
            type="date"
            label={msg.fromDateIst}
            size="small"
            required
            InputLabelProps={{ shrink: true }}
            inputProps={{ "aria-describedby": error ? "report-to-helper-text" : undefined }}
            value={draft.from}
            error={Boolean(error)}
            onBlur={() => setError(reportRangeError(draft))}
            onChange={(event) => {
              const next = { ...draft, from: event.target.value };
              setDraft(next);
              if (error && !reportRangeError(next)) setError("");
            }}
          />
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <TextField
            id="report-to"
            type="date"
            label={msg.toDateIst}
            size="small"
            required
            InputLabelProps={{ shrink: true }}
            value={draft.to}
            error={Boolean(error)}
            helperText={error || undefined}
            onBlur={() => setError(reportRangeError(draft))}
            onChange={(event) => {
              const next = { ...draft, to: event.target.value };
              setDraft(next);
              if (error && !reportRangeError(next)) setError("");
            }}
          />
        </Box>
        <Button
          data-testid="report-apply-dates"
          type="submit"
          variant="outlined"
          sx={{ width: { xs: "100%", sm: "auto" } }}
        >
          {msg.applyDates}
        </Button>
      </Stack>
    </Box>
  );
}

function ReportResults({
  filters,
  filterControls,
  resultsRegion,
  limit,
  onLimitChange,
  onSearch,
  onSort,
  onFiltersChange,
}: {
  filters: Omit<UseReportArgs, "limit">;
  filterControls?: ReactNode;
  resultsRegion: ReportTableProps["resultsRegion"];
  limit: ReportLimit;
  onLimitChange: (limit: ReportLimit) => void;
  onSearch: (search: string) => void;
  onSort: (sort: ReportSort, direction: SortDirection) => void;
  onFiltersChange: (filters: readonly ReportFilter[]) => void;
}) {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const { service, search, sort, direction } = filters;
  const filterKey = JSON.stringify(filters);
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
  }, [filterKey]);

  async function exportCsv() {
    if (exportRequest.current) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExportError(undefined);
    setExporting(true);
    try {
      const blob = await dispatch(downloadReportFile(filters, controller));
      if (controller.signal.aborted) return;
      downloadBlob(blob, service + "-report.csv");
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
        setExportError(typeof detail === "string" ? detail : msg.exportFailed);
      }
    } finally {
      if (!controller.signal.aborted) {
        exportRequest.current = undefined;
        setExporting(false);
      }
    }
  }
  const report = useReport({ ...filters, limit });
  useEffect(() => {
    onFiltersChange(report.filters ?? []);
  }, [report.filters, onFiltersChange]);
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
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const total =
    report.counts && Object.values(report.counts).reduce((sum, count) => sum + count, 0);
  const invoice = report.rows.find(({ id }) => id === selected?.id) ?? selected;

  return (
    <>
      <ReportTable
        testId="report-results"
        fill
        filters={filterControls}
        resultsRegion={resultsRegion}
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
          transactionDetailServices.has(service) ? (
            <Stack direction="row" gap={1}>
              <Button data-testid="report-details" size="small" onClick={() => setDetails(row.id)}>
                {msg.transactionDetails}
              </Button>
              {transactionHref(row.id, service) && (
                <Button
                  data-testid="report-open-transaction"
                  size="small"
                  component={RouterLink}
                  to={transactionHref(row.id, service)!}
                >
                  {msg.openTransaction}
                </Button>
              )}
            </Stack>
          ) : (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button component={RouterLink} to={supportHref(row.id, service)} size="small">
              {msg.getHelpWithTransaction}
            </Button>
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
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [serviceFilters, setServiceFilters] = useState<readonly ReportFilter[]>([]);
  const filterId = useId();
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const service = available.find((value) => value === params.get("service")) ?? available[0];
  const period = datePresets.find((value) => value === params.get("period")) ?? "today";
  const custom = period === "custom";
  const range = custom
    ? { from: params.get("from") ?? "", to: params.get("to") ?? "" }
    : istRange(period);
  const activeServiceFilters = Object.fromEntries(
    serviceFilterKeys.map((key) => [key, params.get(key)?.trim() || undefined]),
  ) as Partial<Record<ReportFilter["key"], string>>;
  const hasServiceFilters = serviceFilterKeys.some(
    (key) => activeServiceFilters[key] !== undefined,
  );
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

  const clearedServiceFilters = Object.fromEntries(
    serviceFilterKeys.map((key) => [key, null]),
  ) as Record<ReportFilter["key"], null>;

  const activeFilterLabels = serviceFilters.flatMap((filter) => {
    const value = activeServiceFilters[filter.key];
    if (!value) return [];
    const option = filter.options.find((item) => item.value === value);
    return option ? [`${filter.label}: ${option.label}`] : [];
  });

  const scope = (
    <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
      <Typography variant="body2" color="var(--rd-fx-muted)" sx={{ overflowWrap: "anywhere" }}>
        {reportServiceLabel(service, msg.loadWallet)}
        {activeFilterLabels.map((label) => ` · ${label}`).join("")} ·{" "}
        {range.from && range.to
          ? `${formatDate(`${range.from}T00:00:00+05:30`)}${
              range.from === range.to
                ? ""
                : ` ${msg.toDateConnector} ${formatDate(`${range.to}T00:00:00+05:30`)}`
            }`
          : msg.chooseDates}{" "}
        {msg.createdDateIst}
        {search && ` · ${msg.referencePrefix}: ${search}`}
      </Typography>
      {(service !== available[0] || period !== "today" || search || hasServiceFilters) && (
        <Button
          data-testid="report-clear-filters"
          size="small"
          onClick={() =>
            update({
              service: null,
              period: null,
              from: null,
              to: null,
              search: null,
              ...clearedServiceFilters,
            })
          }
        >
          {msg.clearFilters}
        </Button>
      )}
    </Stack>
  );
  const fields = (
    <>
      <TextField
        id="report-service"
        InputLabelProps={{ shrink: true }}
        data-testid="report-service-select"
        label={msg.serviceField}
        select
        size="small"
        value={service}
        sx={{ minWidth: { sm: 175 } }}
        onChange={(event) => {
          const next = event.target.value as ReportService;
          update({
            service: next,
            ...clearedServiceFilters,
          });
        }}
      >
        {available.map((value) => (
          // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <MenuItem key={value} value={value}>
            <Stack component="span" direction="row" gap={0.75} alignItems="center">
              <ServiceIcon name={serviceIcons[value]} />
              {reportServiceLabel(value, msg.loadWallet)}
            </Stack>
          </MenuItem>
        ))}
      </TextField>
      {serviceFilters.map((filter) => (
        <TextField
          key={filter.key}
          id={`report-filter-${filter.key}`}
          InputLabelProps={{ shrink: true }}
          SelectProps={{ displayEmpty: true }}
          data-testid={`report-filter-${filter.key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}-select`}
          label={filter.label}
          select
          size="small"
          value={
            filter.options.some(({ value }) => value === activeServiceFilters[filter.key])
              ? (activeServiceFilters[filter.key] ?? "")
              : ""
          }
          sx={{ minWidth: { sm: 145 } }}
          onChange={(event) => update({ [filter.key]: event.target.value || null })}
        >
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <MenuItem value="">{msg.allOption}</MenuItem>
          {filter.options.map((option) => (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
      ))}
      <Box
        sx={{
          minWidth: 0,
          maxWidth: "100%",
          "& .rd-segmented-tabs .MuiTab-root": { height: 34, minHeight: 34, py: 0 },
        }}
      >
        <SegmentedTabs
          testId="report-range"
          revealOptions
          label={msg.dateRange}
          value={period}
          tabs={datePresets.map((value) => ({
            value,
            label: msg.reportPeriods[value],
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
    </>
  );
  const ready = !custom || !reportRangeError(range);
  const resultsRegion = {
    id: "report-period-results",
    ...(mobile && !filtersOpen
      ? { role: "region", "aria-label": msg.reportResults }
      : { role: "tabpanel", "aria-labelledby": `report-period-${period}` }),
  };

  return (
    <>
      <Stack gap={1} sx={{ flexShrink: 0 }}>
        {mobile && (
          <Box>
            <FilterToggle
              expanded={filtersOpen}
              controls={filterId}
              onToggle={() => setFiltersOpen(!filtersOpen)}
            />
          </Box>
        )}
        {((mobile && filtersOpen) || (!mobile && !ready)) && (
          <Box id={filterId}>
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <FilterBar label={msg.filtersLabel} fieldHeight={44}>
              {fields}
            </FilterBar>
          </Box>
        )}
        {scope}
        {custom && (!mobile || filtersOpen) && (
          <CustomRange
            key={`${range.from}/${range.to}`}
            range={range}
            apply={({ from, to }) => update({ from, to })}
          />
        )}
      </Stack>
      <Stack sx={{ flex: 1, minHeight: { xs: 260, md: 160 } }}>
        {ready ? (
          <ReportResults
            key={service}
            filterControls={mobile ? undefined : fields}
            resultsRegion={resultsRegion}
            filters={{
              service,
              ...range,
              ...(activeServiceFilters as Omit<
                UseReportArgs,
                "service" | "from" | "to" | "search" | "sort" | "direction" | "limit"
              >),
              search,
              sort,
              direction,
            }}
            limit={limit}
            onLimitChange={(value) => update({ limit: String(value) })}
            onSearch={(value) => update({ search: value || null })}
            onSort={(sort, direction) => update({ sort, direction })}
            onFiltersChange={setServiceFilters}
          />
        ) : (
          <Box {...resultsRegion} />
        )}
      </Stack>
    </>
  );
}

export function Component() {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const session = useSession();
  const entitlements = session.status === "active" ? session.agent.entitlements : [];
  const entitled = (service: string) =>
    entitlements.some(({ serviceCode }) => serviceCode === service);

  return (
    <Stack
      data-reports-page
      data-testid="report-screen"
      spacing={2}
      sx={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: "auto" }}
    >
      {reportLayout}
      <PageHeader title={msg.reportsTitle} />
      {session.status === "active" && (
        <Reports
          available={reportServices.filter((service) => service === "credit" || entitled(service))}
        />
      )}
    </Stack>
  );
}
