import { useHistoryMessages, type HistoryMessages } from "./i18n";
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import ExpandMore from "@mui/icons-material/ExpandMore";
import type { SxProps, Theme } from "@mui/material/styles";
import {
  Box,
  Button,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { CopyButton, EmptyState, KeyValueList, PaginationBar, tabularNumerals } from "@rd/ui";
import { CursorPaginationBar } from "./CursorPaginationBar";
import { ReportToolbar, type RangeTools } from "./ReportToolbar";
import { SortSelect, type SortDirection } from "./SortSelect";
import { displayValue, downloadReportCsv, reportValue } from "./reportValues";
import {
  reportColumns,
  type ReportColumn,
  type ReportLimit,
  type ReportRow,
  type ReportService,
} from "./reportColumns";

export type ReportSort = "date" | "amount";
const sortColumns: Partial<Record<ReportColumn["key"], ReportSort>> = {
  createdAt: "date",
  amount: "amount",
};
const sortOptionsFor = (msg: HistoryMessages) =>
  [
    { field: "date", ascending: msg.oldestFirst, descending: msg.newestFirst },
    { field: "amount", ascending: msg.amountAscending, descending: msg.amountDescending },
  ] as const;

const cursorLimits = [10, 25, 50] as const satisfies readonly ReportLimit[];
const localLimits = [10, 20, 50] as const;
const mobileContext = {
  recharge: ["number", "operator"],
  bbps: ["customerName", "account", "biller"],
  bc: ["beneficiaryName", "accountNumber", "senderName"],
  settlement: ["holderName", "accountNumber"],
  aeps: ["customerMobile", "bankName"],
  upi: ["customerMobile", "utr"],
  pg: ["cardNetwork", "reference"],
  insurance: ["policyNumber", "reference"],
  cms: ["biller", "account"],
  network: ["counterpartyName", "counterpartyMobile"],
  credit: ["companyAccount"],
} as const satisfies Record<ReportService, readonly (keyof ReportRow)[]>;
const extraDetailsFor = (msg: HistoryMessages) =>
  [
    { key: "senderMobile", label: msg.senderMobile, format: "text" },
    { key: "billNumber", label: msg.billNumber, format: "text" },
    { key: "ifsc", label: msg.ifsc, format: "text" },
  ] as const satisfies readonly ReportColumn[];
const skeletonRows = [0, 1, 2];

export type ReportPagination = {
  page: number;
  /** Known row count for the cursor query, when provided by the caller. */
  total?: number;
  hasNext: boolean;
  onNext: () => void;
  onPrevious: () => void;
  limit: ReportLimit;
  onLimitChange: (limit: ReportLimit) => void;
};

export type ReportTableProps = {
  testId?: string;
  fill?: boolean;
  filters?: ReactNode;
  resultsRegion?: Pick<
    HTMLAttributes<HTMLDivElement>,
    "id" | "role" | "aria-label" | "aria-labelledby"
  >;
  range?: RangeTools & {
    search: string;
    onExport: () => void;
    sort: ReportSort;
    direction: SortDirection;
    onSort: (sort: ReportSort, direction: SortDirection) => void;
  };
  service: ReportService;
  rows: readonly ReportRow[];
  loading: boolean;
  failed?: boolean;
  retry?: () => void;
  onInvoice: (row: ReportRow) => void;
  renderActions?: (row: ReportRow) => ReactNode;
  /** Supply cursor controls when rows holds one API page. Omit for local pagination. */
  pagination?: ReportPagination;
  variant?: "report" | "today";
  /** The caller already exposes the query's status filter on small screens. */
  mobileStatusFilter?: boolean;
};

function CopyId({ id, label }: { id: string; label: string }) {
  const msg = useHistoryMessages();
  return (
    <Stack direction="row" spacing={0.5} alignItems="center">
      <Tooltip title={id} describeChild>
        <Box component="span" tabIndex={0}>
          {id.length > 15 ? `${id.slice(0, 8)}…${id.slice(-6)}` : id}
        </Box>
      </Tooltip>
      <CopyButton text={id} label={msg.copyField(label)} />
    </Stack>
  );
}

function cellContent(column: ReportColumn, row: ReportRow, msg: HistoryMessages) {
  if (column.key === "id") return <CopyId id={row.id} label={column.label} />;
  const value = displayValue(column, row, msg);
  if (column.format === "datetime" && row.createdAt)
    return <time dateTime={row.createdAt}>{value}</time>;
  if (column.format === "text") {
    const text = (
      <Box sx={{ maxWidth: "14rem", whiteSpace: "normal", overflowWrap: "anywhere" }}>{value}</Box>
    );
    if (value !== "—" && (column.key === "reference" || column.key === "utr"))
      return (
        <Tooltip title={String(value)} describeChild>
          <Box tabIndex={0}>{text}</Box>
        </Tooltip>
      );
    return text;
  }
  return value;
}

function columnStyle(
  { hideBelow, key, format }: ReportColumn,
  header = false,
  scrolledRight = false,
): SxProps<Theme> {
  return {
    ...(format === "money" && tabularNumerals),
    minWidth:
      key === "id"
        ? "10rem"
        : format === "money"
          ? "6rem"
          : format === "datetime"
            ? "10rem"
            : "6rem",
    display: hideBelow ? { xs: "none", [hideBelow]: "table-cell" } : undefined,
    ...(key === "invoice"
      ? {
          position: "sticky",
          right: 0,
          zIndex: header ? 3 : 1,
          bgcolor: header ? "var(--rd-fx-surface-raised)" : "var(--rd-fx-surface)",
          "tr.MuiTableRow-hover:hover &": { bgcolor: "var(--rd-fx-surface-raised)" },
          borderLeft: "1px solid var(--rd-fx-border)",
          // Subtle elevation only when columns are scrolled behind the sticky Invoice cell.
          ...(scrolledRight && {
            boxShadow: "-6px 0 8px -6px var(--rd-fx-scrim)",
          }),
          minWidth: "var(--rd-report-invoice-width)",
          boxSizing: "border-box",
        }
      : {}),
  };
}

export function ReportTable(props: ReportTableProps) {
  return <ReportTableContent key={props.service} {...props} />;
}

function MobileReportRow({
  testId,
  row,
  columns,
  actions,
}: {
  testId?: string;
  row: ReportRow;
  columns: readonly ReportColumn[];
  actions: ReactNode;
}) {
  const msg = useHistoryMessages();
  const [expanded, setExpanded] = useState(false);
  const context = mobileContext[row.service].find((key) => row[key]);
  const amount = columns.find(({ key }) => key === "amount")!;
  const time = columns.find(({ key }) => key === "createdAt")!;
  return (
    <>
      <Typography fontWeight={700} sx={{ ...tabularNumerals, overflowWrap: "anywhere" }}>
        {cellContent(amount, row, msg)}
      </Typography>
      {context && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
          {row[context]}
        </Typography>
      )}
      <Typography variant="caption" color="var(--rd-fx-muted)">
        {cellContent(time, row, msg)}
      </Typography>
      <Box
        sx={{
          "&:has(> details[open])": { display: "block" },
          display: "flex",
          justifyContent: "space-between",
          alignItems: "start",
          flexWrap: "wrap",
          columnGap: 0.5,
        }}
      >
        <Box
          component="details"
          onToggle={(event: React.SyntheticEvent<HTMLDetailsElement>) =>
            setExpanded(event.currentTarget.open)
          }
          sx={{ "&[open] > summary svg": { transform: "rotate(180deg)" } }}
        >
          <Box
            component="summary"
            data-testid={testId && `${testId}-details-${row.id}`}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.25,
              minHeight: 44,
              width: "fit-content",
              cursor: "pointer",
              color: "var(--rd-fx-brand-text)",
              "&::-webkit-details-marker": { display: "none" },
            }}
          >
            {expanded ? msg.hideFields : msg.showFields} <ExpandMore fontSize="small" />
          </Box>
          <KeyValueList
            rows={[...columns, ...extraDetailsFor(msg).filter(({ key }) => row[key])]
              .filter(({ key }) => !["invoice", "amount", "state", "createdAt"].includes(key))
              .map((column) => ({
                label: column.label,
                value: displayValue(column, row, msg),
                copyText: column.key === "id" ? row.id : undefined,
              }))}
          />
        </Box>
        {actions}
      </Box>
    </>
  );
}

function ReportTableContent({
  testId,
  fill,
  filters,
  resultsRegion,
  range: rangeTools,
  service,
  rows,
  loading,
  failed,
  retry,
  onInvoice,
  renderActions,
  pagination,
  variant = "report",
}: ReportTableProps) {
  const msg = useHistoryMessages();
  const xs = useMediaQuery(useTheme().breakpoints.down("sm"));
  const columns = reportColumns(service, msg);
  const today = variant === "today";
  const [search, setSearch] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<
    Partial<Record<ReportColumn["key"], boolean>>
  >({});
  const [compact, setCompact] = useState(today);
  const [localLimit, setLocalLimit] = useState<(typeof localLimits)[number]>(xs ? 10 : 20);
  const [localPage, setLocalPage] = useState(1);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [scrolledRight, setScrolledRight] = useState(false);

  useEffect(() => {
    const element = tableContainerRef.current;
    if (!element) {
      setScrolledRight(false);
      return;
    }
    const update = () => {
      const overflow = element.scrollWidth - element.clientWidth;
      setScrolledRight(
        overflow > 1 && element.scrollLeft + element.clientWidth < element.scrollWidth - 1,
      );
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [xs, rows.length, columnVisibility]);

  const visible = columns.filter(({ key }) => key === "invoice" || columnVisibility[key] !== false);
  const searchable = [...columns, ...extraDetailsFor(msg)].filter(
    ({ format }) => format === "text",
  );
  const term = search.trim().toLowerCase();
  const filtered = term
    ? rows.filter((row) =>
        searchable.some((column) => {
          const value = reportValue(column, row, msg);
          return typeof value === "string" && value.toLowerCase().includes(term);
        }),
      )
    : rows;
  const page =
    pagination?.page ?? Math.min(localPage, Math.max(1, Math.ceil(filtered.length / localLimit)));
  const limit = pagination?.limit ?? localLimit;
  const offset = (page - 1) * limit;
  const pageRows = pagination ? filtered : filtered.slice(offset, offset + limit);
  const hasNext = pagination?.hasNext ?? offset + limit < filtered.length;
  const total = pagination
    ? (pagination.total ?? (hasNext ? undefined : offset + rows.length))
    : filtered.length;
  const cursorFiltered = pagination && Boolean(term);
  const fillBody = fill ? { flex: 1, minHeight: 0, overflow: "auto" } : undefined;

  const actions = (row: ReportRow) => (
    <Stack
      direction="row"
      flexWrap="wrap"
      gap={0.5}
      alignItems="center"
      sx={xs ? { "& > .MuiButton-root": { minHeight: 44 } } : undefined}
    >
      <Button
        size="small"
        data-testid={testId && `${testId}-invoice-${row.id}`}
        onClick={() => onInvoice(row)}
      >
        {msg.invoice}
      </Button>
      {renderActions?.(row)}
    </Stack>
  );

  return (
    <Paper
      variant="outlined"
      sx={{
        minWidth: 0,
        ...(today && { border: 0 }),
        ...(fill && { display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }),
      }}
    >
      {!today && (
        <ReportToolbar
          range={rangeTools}
          filters={filters}
          columns={columns}
          visible={visible}
          search={rangeTools?.search ?? search}
          onSearch={(value) => {
            setSearch(value);
            setLocalPage(1);
          }}
          onToggleColumn={(key) => {
            setColumnVisibility({
              ...columnVisibility,
              [key]: !visible.some((column) => column.key === key),
            });
            setLocalPage(1);
          }}
          compact={compact}
          onToggleDensity={() => setCompact(!compact)}
          onExport={
            rangeTools?.onExport ?? (() => downloadReportCsv(service, columns, pageRows, msg))
          }
          canExport={
            !loading &&
            !failed &&
            (rangeTools
              ? !rangeTools.exporting && Object.values(rangeTools.counts ?? {}).some(Boolean)
              : pageRows.length > 0)
          }
          cursorPaged={Boolean(pagination)}
          mobile={xs}
        />
      )}
      <Stack {...resultsRegion} sx={fill ? { flex: 1, minHeight: 0 } : undefined}>
        {xs && rangeTools && (
          <Box sx={{ p: 1.5 }}>
            <SortSelect
              options={sortOptionsFor(msg)}
              sort={rangeTools.sort}
              direction={rangeTools.direction}
              onSort={rangeTools.onSort}
            />
          </Box>
        )}
        {loading && xs ? (
          <Stack
            spacing={1}
            p={2}
            role="status"
            aria-label={msg.loadingReport}
            sx={fillBody}
            data-testid={testId && `${testId}-loading`}
          >
            {skeletonRows.map((index) => (
              <Skeleton key={index} height={48} variant="rounded" />
            ))}
          </Stack>
        ) : !loading && (failed || pageRows.length === 0) ? (
          <Stack alignItems="center" sx={{ ...fillBody, pb: failed ? 2 : 0 }}>
            <EmptyState
              testId={testId && `${testId}-${failed ? "error" : "empty"}`}
              title={
                failed
                  ? msg.reportUnavailable
                  : term || rangeTools?.search
                    ? msg.noMatchingRecords
                    : msg.noRecords
              }
              description={failed ? msg.retryReport : msg.tryAnotherFilter}
              action={
                failed && retry ? (
                  <Button onClick={retry} data-testid={testId && `${testId}-retry`}>
                    {msg.retry}
                  </Button>
                ) : term || rangeTools?.search ? (
                  <Button
                    onClick={() => {
                      setSearch("");
                      setLocalPage(1);
                      rangeTools?.onSearch("");
                    }}
                  >
                    {msg.clearSearch}
                  </Button>
                ) : retry ? (
                  <Button onClick={retry} data-testid={testId && `${testId}-refresh-empty`}>
                    {msg.refresh}
                  </Button>
                ) : pagination && page > 1 ? (
                  <Button onClick={pagination.onPrevious}>{msg.previousResults}</Button>
                ) : undefined
              }
            />
          </Stack>
        ) : xs ? (
          <Box
            component="ul"
            data-testid={testId && `${testId}-list`}
            aria-label={msg.report}
            tabIndex={0}
            sx={{
              ...fillBody,
              maxHeight: "min(28rem, 55dvh)",
              overflowY: "auto",
              p: 0,
              m: 0,
              listStyle: "none",
            }}
          >
            {pageRows.map((row) => (
              <Box
                component="li"
                key={row.id}
                data-testid={testId && `${testId}-row-${row.id}`}
                data-status={testId ? row.state : undefined}
                sx={{ px: 1.25, pt: 0.75, "& + &": { borderTop: 1, borderColor: "divider" } }}
              >
                <MobileReportRow
                  testId={testId}
                  row={row}
                  columns={columns}
                  actions={actions(row)}
                />
              </Box>
            ))}
          </Box>
        ) : (
          <TableContainer
            ref={tableContainerRef}
            onScroll={(event) => {
              const el = event.currentTarget;
              const overflow = el.scrollWidth - el.clientWidth;
              setScrolledRight(overflow > 1 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
            }}
            role="region"
            aria-label={msg.reportRows}
            tabIndex={0}
            sx={{
              ...(fillBody ?? { maxHeight: 480, overflowX: "auto" }),
              scrollPaddingInlineEnd: "var(--rd-report-invoice-width)",
              "--rd-report-invoice-width": renderActions ? "11rem" : "6rem",
            }}
          >
            <Table
              data-testid={testId && `${testId}-list`}
              stickyHeader
              size="small"
              aria-label={msg.report}
              aria-busy={loading}
              sx={{
                width: "max-content",
                minWidth: "100%",
                "& th, & td": { whiteSpace: "nowrap", py: compact ? 0.25 : 0.75, px: 1 },
                "& tbody tr": { height: compact ? 36 : 44 },
              }}
            >
              <TableHead>
                <TableRow>
                  {visible.map((column) => {
                    const sort = sortColumns[column.key];
                    const active = Boolean(rangeTools && sort && rangeTools.sort === sort);
                    return (
                      <TableCell
                        key={column.key}
                        scope="col"
                        align={column.format === "money" ? "right" : "left"}
                        sortDirection={active ? rangeTools?.direction : false}
                        sx={columnStyle(column, true, scrolledRight)}
                      >
                        {rangeTools && sort ? (
                          <TableSortLabel
                            active={active}
                            direction={active ? rangeTools.direction : "asc"}
                            onClick={() =>
                              rangeTools.onSort(
                                sort,
                                active && rangeTools.direction === "asc" ? "desc" : "asc",
                              )
                            }
                          >
                            {column.label}
                          </TableSortLabel>
                        ) : (
                          column.label
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              </TableHead>
              <TableBody data-testid={testId && loading ? `${testId}-loading` : undefined}>
                {loading
                  ? skeletonRows.map((index) => (
                      <TableRow key={index} aria-hidden>
                        {visible.map((column) => (
                          <TableCell
                            key={column.key}
                            sx={columnStyle(column, false, scrolledRight)}
                          >
                            <Skeleton width={56} />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  : pageRows.map((row) => (
                      <TableRow
                        key={row.id}
                        hover
                        data-testid={testId && `${testId}-row-${row.id}`}
                        data-status={testId ? row.state : undefined}
                      >
                        {visible.map((column) => (
                          <TableCell
                            key={column.key}
                            component={column.key === "id" ? "th" : "td"}
                            scope={column.key === "id" ? "row" : undefined}
                            align={column.format === "money" ? "right" : "left"}
                            sx={columnStyle(column, false, scrolledRight)}
                          >
                            {column.key === "invoice"
                              ? actions(row)
                              : cellContent(column, row, msg)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <Box
          sx={{
            flexShrink: 0,
            px: 1.5,
            borderTop: 1,
            borderColor: "divider",
            "& nav .MuiIconButton-root": { minWidth: 44, minHeight: 44 },
          }}
        >
          {pagination ? (
            <CursorPaginationBar
              testId={testId && `${testId}-pagination`}
              page={page}
              limit={limit}
              rows={pageRows.length}
              total={total}
              filteredPageSize={cursorFiltered ? rows.length : undefined}
              hasNext={!loading && !failed && hasNext}
              onNext={pagination.onNext}
              onPrevious={pagination.onPrevious}
              onLimitChange={(size) => {
                const next = cursorLimits.find((value) => value === size);
                if (next !== undefined) pagination.onLimitChange(next);
              }}
            />
          ) : (
            <PaginationBar
              label={msg.reportPagination}
              page={page - 1}
              rowsPerPage={limit}
              total={filtered.length}
              rowsPerPageOptions={localLimits}
              onPageChange={(nextPage) => setLocalPage(nextPage + 1)}
              onRowsPerPageChange={(size) => {
                const next = localLimits.find((value) => value === size);
                if (next !== undefined) {
                  setLocalLimit(next);
                  setLocalPage(1);
                }
              }}
            />
          )}
        </Box>
      </Stack>
    </Paper>
  );
}
