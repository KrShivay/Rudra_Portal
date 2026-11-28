import { Fragment, useId, useState, type ReactNode } from "react";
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
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { CopyButton, EmptyState, StatusBadge, tabularNumerals } from "@rd/ui";
import { statuses } from "./labels";
import { ReportToolbar, type RangeTools } from "./ReportToolbar";
import { SortSelect, type SortDirection } from "./SortSelect";
import { displayValue, downloadReportCsv, reportValue } from "./reportValues";
import {
  reportColumns,
  type ReportColumn,
  type ReportLimit,
  type ReportRow,
  type ReportService,
  type ReportState,
} from "./reportColumns";

export type ReportSort = "date" | "amount" | "status";
const sortColumns: Partial<Record<ReportColumn["key"], ReportSort>> = {
  createdAt: "date",
  amount: "amount",
  state: "status",
};
const sortOptions = [
  { field: "date", ascending: "Date, oldest first", descending: "Date, newest first" },
  { field: "amount", ascending: "Amount, low to high", descending: "Amount, high to low" },
  { field: "status", ascending: "Status, A to Z", descending: "Status, Z to A" },
] as const;

const cursorLimits = [10, 25, 50] as const satisfies readonly ReportLimit[];
const localLimits = [10, 20, 50] as const;
const states = ["success", "pending", "failed", "reversed"] as const;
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
const extraDetails = [
  { key: "senderMobile", label: "Sender mobile", format: "text" },
  { key: "billNumber", label: "Bill number", format: "text" },
  { key: "ifsc", label: "IFSC", format: "text" },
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
  fill?: boolean;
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
  return (
    <Stack direction="row" spacing={0.5} alignItems="center">
      <Tooltip title={id} describeChild>
        <Box component="span" tabIndex={0}>
          {id.length > 15 ? `${id.slice(0, 8)}…${id.slice(-6)}` : id}
        </Box>
      </Tooltip>
      <CopyButton text={id} label={`Copy ${label.toLowerCase()}`} />
    </Stack>
  );
}

function cellContent(column: ReportColumn, row: ReportRow) {
  if (column.key === "id") return <CopyId id={row.id} label={column.label} />;
  if (column.key === "state")
    return <StatusBadge status={row.state} label={statuses[row.state].label} />;
  const value = displayValue(column, row);
  if (column.format === "datetime" && row.createdAt)
    return <time dateTime={row.createdAt}>{value}</time>;
  return value;
}

function columnStyle({ hideBelow, key, format }: ReportColumn, header = false): SxProps<Theme> {
  return {
    ...(format === "money" && tabularNumerals),
    minWidth:
      key === "id"
        ? "11rem"
        : format === "money"
          ? "6rem"
          : format === "datetime"
            ? "10rem"
            : "7rem",
    display: hideBelow ? { xs: "none", [hideBelow]: "table-cell" } : undefined,
    ...(key === "invoice"
      ? {
          position: "sticky",
          right: 0,
          zIndex: header ? 3 : 1,
          bgcolor: header ? "var(--rd-fx-surface-raised)" : "var(--rd-fx-surface)",
          "tr.MuiTableRow-hover:hover &": { bgcolor: "var(--rd-fx-surface-raised)" },
          borderLeft: 1,
          borderLeftColor: "var(--rd-fx-border)",
          // Left-edge shadow: scrolling columns pass under the sticky Invoice cell.
          boxShadow: "-8px 0 8px -6px var(--rd-fx-muted)",
          width: "var(--rd-report-invoice-width)",
          minWidth: "var(--rd-report-invoice-width)",
          maxWidth: "var(--rd-report-invoice-width)",
          boxSizing: "border-box",
        }
      : {}),
  };
}

export function ReportTable(props: ReportTableProps) {
  return <ReportTableContent key={props.service} {...props} />;
}

function MobileReportRow({
  row,
  columns,
  actions,
}: {
  row: ReportRow;
  columns: readonly ReportColumn[];
  actions: ReactNode;
}) {
  const context = mobileContext[row.service].find((key) => row[key]);
  const amount = columns.find(({ key }) => key === "amount")!;
  const status = columns.find(({ key }) => key === "state")!;
  const time = columns.find(({ key }) => key === "createdAt")!;
  return (
    <>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) auto",
          gap: 1,
          alignItems: "start",
        }}
      >
        <Typography fontWeight={700} sx={{ ...tabularNumerals, overflowWrap: "anywhere" }}>
          {cellContent(amount, row)}
        </Typography>
        {cellContent(status, row)}
      </Box>
      {context && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
          {row[context]}
        </Typography>
      )}
      <Typography variant="caption" color="var(--rd-fx-muted)">
        {cellContent(time, row)}
      </Typography>
      <Box
        component="details"
        sx={{ mt: 0.5, "&[open] > summary svg": { transform: "rotate(180deg)" } }}
      >
        <Box
          component="summary"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            minHeight: 44,
            width: "fit-content",
            cursor: "pointer",
            color: "var(--rd-fx-brand-text)",
            "&::-webkit-details-marker": { display: "none" },
          }}
        >
          Details <ExpandMore fontSize="small" />
        </Box>
        <Box
          component="dl"
          sx={{
            m: 0,
            display: "grid",
            gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)",
            gap: 0.75,
          }}
        >
          {[...columns, ...extraDetails.filter(({ key }) => row[key])]
            .filter(({ key }) => !["invoice", "amount", "state", "createdAt"].includes(key))
            .map((column) => (
              <Fragment key={column.key}>
                <Typography component="dt" variant="caption" color="var(--rd-fx-muted)">
                  {column.label}
                </Typography>
                <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
                  {displayValue(column, row)}
                  {column.key === "id" && (
                    <CopyButton text={row.id} label={`Copy ${column.label.toLowerCase()}`} />
                  )}
                </Typography>
              </Fragment>
            ))}
        </Box>
        <Box sx={{ mt: 0.5 }}>{actions}</Box>
      </Box>
    </>
  );
}

function ReportTableContent({
  fill,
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
  mobileStatusFilter = false,
}: ReportTableProps) {
  const pageSizeId = useId();
  const xs = useMediaQuery(useTheme().breakpoints.down("sm"));
  const columns = reportColumns(service);
  const today = variant === "today";
  const [search, setSearch] = useState("");
  const [state, setState] = useState<ReportState>();
  const [columnVisibility, setColumnVisibility] = useState<
    Partial<Record<ReportColumn["key"], boolean>>
  >({});
  const [compact, setCompact] = useState(today);
  const [localLimit, setLocalLimit] = useState<(typeof localLimits)[number]>(20);
  const [localPage, setLocalPage] = useState(1);

  const visible = columns.filter(({ key }) => key === "invoice" || columnVisibility[key] !== false);
  // Status stays in the leading viewport when wide reference fields scroll under Invoice.
  const desktopColumns = [
    ...visible.filter(({ key }) => key === "state"),
    ...visible.filter(({ key }) => key !== "state"),
  ];
  const searchable = [...columns, ...extraDetails].filter(({ format }) => format === "text");
  const pageState = xs && mobileStatusFilter ? undefined : state;
  const term = search.trim().toLowerCase();
  const matches = term
    ? rows.filter((row) =>
        searchable.some((column) => {
          const value = reportValue(column, row);
          return typeof value === "string" && value.toLowerCase().includes(term);
        }),
      )
    : rows;
  const filtered = pageState ? matches.filter((row) => row.state === pageState) : matches;
  const page =
    pagination?.page ?? Math.min(localPage, Math.max(1, Math.ceil(filtered.length / localLimit)));
  const limit = pagination?.limit ?? localLimit;
  const offset = (page - 1) * limit;
  const pageRows = pagination ? filtered : filtered.slice(offset, offset + limit);
  const hasNext = pagination?.hasNext ?? offset + limit < filtered.length;
  const total = pagination
    ? (pagination.total ?? (hasNext ? undefined : offset + rows.length))
    : filtered.length;
  const cursorFiltered = pagination && (term || pageState);
  const range = pageRows.length === 0 ? "0" : `${offset + 1}–${offset + pageRows.length}`;
  const fillBody = fill ? { flex: 1, minHeight: 0, overflow: "auto" } : undefined;

  const actions = (row: ReportRow) => (
    <Stack direction="row" flexWrap="wrap" gap={0.5} alignItems="center">
      <Button size="small" onClick={() => onInvoice(row)}>
        Invoice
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
          columns={columns}
          visible={visible}
          search={rangeTools?.search ?? search}
          onSearch={(value) => {
            setSearch(value);
            setLocalPage(1);
          }}
          states={
            service === "credit" ||
            service === "pg" ||
            service === "insurance" ||
            service === "cms" ||
            service === "network"
              ? states.slice(0, 3)
              : states
          }
          state={state}
          onState={(value) => {
            setState(value);
            setLocalPage(1);
          }}
          onToggleColumn={(key) => {
            setColumnVisibility({
              ...columnVisibility,
              [key]: !visible.some((column) => column.key === key),
            });
            setLocalPage(1);
          }}
          matches={matches}
          compact={compact}
          onToggleDensity={() => setCompact(!compact)}
          onExport={rangeTools?.onExport ?? (() => downloadReportCsv(service, columns, pageRows))}
          canExport={
            !loading &&
            !failed &&
            (rangeTools
              ? !rangeTools.exporting && Object.values(rangeTools.counts ?? {}).some(Boolean)
              : pageRows.length > 0)
          }
          cursorPaged={Boolean(pagination)}
          mobile={xs}
          mobileStatusFilter={mobileStatusFilter}
        />
      )}
      {xs && rangeTools && (
        <Box sx={{ p: 1.5 }}>
          <SortSelect
            options={sortOptions}
            sort={rangeTools.sort}
            direction={rangeTools.direction}
            onSort={rangeTools.onSort}
          />
        </Box>
      )}
      {loading && xs ? (
        <Stack spacing={1} p={2} role="status" aria-label="Loading report" sx={fillBody}>
          {skeletonRows.map((index) => (
            <Skeleton key={index} height={48} variant="rounded" />
          ))}
        </Stack>
      ) : !loading && (failed || pageRows.length === 0) ? (
        <Stack alignItems="center" sx={{ ...fillBody, pb: failed ? 2 : 0 }}>
          <EmptyState
            title={
              failed
                ? "Report unavailable"
                : term || pageState || rangeTools?.search
                  ? "No matching records"
                  : "No records found"
            }
          />
          {failed && retry && (
            <Button onClick={retry} size="small" variant="outlined">
              Retry
            </Button>
          )}
        </Stack>
      ) : xs ? (
        <Box component="ul" aria-label="Report" sx={{ ...fillBody, p: 0, m: 0, listStyle: "none" }}>
          {pageRows.map((row) => (
            <Box
              component="li"
              key={row.id}
              sx={{ p: compact ? 1 : 1.5, "& + &": { borderTop: 1, borderColor: "divider" } }}
            >
              <MobileReportRow row={row} columns={columns} actions={actions(row)} />
            </Box>
          ))}
        </Box>
      ) : (
        <TableContainer
          role="region"
          aria-label="Report rows"
          tabIndex={0}
          sx={fillBody ?? { maxHeight: 480, overflowX: "auto" }}
        >
          <Table
            stickyHeader
            size="small"
            aria-label="Report"
            aria-busy={loading}
            sx={{
              "--rd-report-invoice-width": renderActions ? "11rem" : "6rem",
              width: "max-content",
              minWidth: "100%",
              "& th, & td": { whiteSpace: "nowrap", py: compact ? 0.25 : 0.75, px: 1.5 },
              "& tbody tr": { height: compact ? 36 : 44 },
            }}
          >
            <TableHead>
              <TableRow>
                {desktopColumns.map((column) => {
                  const sort = sortColumns[column.key];
                  const active = Boolean(rangeTools && sort && rangeTools.sort === sort);
                  return (
                    <TableCell
                      key={column.key}
                      scope="col"
                      align={column.format === "money" ? "right" : "left"}
                      sortDirection={active ? rangeTools?.direction : false}
                      sx={columnStyle(column, true)}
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
            <TableBody>
              {loading
                ? skeletonRows.map((index) => (
                    <TableRow key={index} aria-hidden>
                      {desktopColumns.map((column) => (
                        <TableCell key={column.key} sx={columnStyle(column)}>
                          <Skeleton width={56} />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                : pageRows.map((row) => (
                    <TableRow key={row.id} hover>
                      {desktopColumns.map((column) => (
                        <TableCell
                          key={column.key}
                          component={column.key === "id" ? "th" : "td"}
                          scope={column.key === "id" ? "row" : undefined}
                          align={column.format === "money" ? "right" : "left"}
                          sx={columnStyle(column)}
                        >
                          {column.key === "invoice" ? actions(row) : cellContent(column, row)}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <Stack
        component="nav"
        aria-label="Report pagination"
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        justifyContent="flex-end"
        gap={1}
        sx={{ flexShrink: 0, p: 1.5, borderTop: 1, borderColor: "divider" }}
      >
        <TextField
          id={pageSizeId}
          select
          SelectProps={{ native: true }}
          label="Rows per page"
          size="small"
          value={limit}
          onChange={(event) => {
            const size = Number(event.target.value);
            if (pagination) {
              const next = cursorLimits.find((value) => value === size);
              if (next !== undefined) pagination.onLimitChange(next);
            } else {
              const next = localLimits.find((value) => value === size);
              if (next !== undefined) {
                setLocalLimit(next);
                setLocalPage(1);
              }
            }
          }}
          sx={{ minWidth: 112, mr: "auto" }}
        >
          {(pagination ? cursorLimits : localLimits).map((limit) => (
            <option key={limit} value={limit}>
              {limit}
            </option>
          ))}
        </TextField>
        {pagination && (
          <Typography variant="body2" sx={tabularNumerals}>
            Page {page}
          </Typography>
        )}
        {!loading && !failed && (
          <Typography variant="body2" aria-live="polite" sx={tabularNumerals}>
            {cursorFiltered
              ? `${pageRows.length} of ${rows.length} on this page`
              : total === undefined
                ? range
                : `${range} of ${total}`}
          </Typography>
        )}
        <Button
          size="small"
          disabled={page <= 1}
          onClick={pagination?.onPrevious ?? (() => setLocalPage(page - 1))}
        >
          Previous
        </Button>
        <Button
          size="small"
          disabled={loading || failed || !hasNext}
          onClick={pagination?.onNext ?? (() => setLocalPage(page + 1))}
        >
          Next
        </Button>
      </Stack>
    </Paper>
  );
}
