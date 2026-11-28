import { useId, useState, type ReactNode } from "react";
import {
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
} from "@mui/material";
import { Button, CopyButton, Paper, Stack, Typography, monoSx, tabularNumerals } from "@rd/ui";
import { QueryError } from "./forms";
import { messages as m } from "./messages";

type Column = string | { label: string; numeric: true };
type QueryState = { isError: boolean; error?: unknown; refetch: () => unknown };

export function AdminTable({
  title,
  columns,
  toolbar,
  actions,
  query,
  loading,
  empty,
  pagination,
  children,
}: {
  title: string;
  columns: readonly Column[];
  toolbar: ReactNode;
  actions?: ReactNode;
  query: QueryState;
  loading: boolean;
  empty?: string;
  pagination?: ReactNode;
  children: ReactNode;
}) {
  const [compact, setCompact] = useState(false);
  return (
    <Paper variant="outlined" sx={{ minWidth: 0, overflow: "hidden" }}>
      <Stack gap={1.5} sx={{ px: { xs: 2, sm: 2.5 }, py: 2 }}>
        <Stack
          direction="row"
          flexWrap="wrap"
          alignItems="center"
          gap={1.5}
          sx={{ minWidth: 0, "& > *": { maxWidth: "100%", minWidth: 0 } }}
        >
          {toolbar}
          <Stack
            direction="row"
            alignItems="center"
            flexWrap="wrap"
            gap={1}
            sx={{ marginInlineStart: { sm: "auto" } }}
          >
            <Button
              size="small"
              variant="outlined"
              aria-pressed={compact}
              onClick={() => setCompact((previous) => !previous)}
              sx={{ '&[aria-pressed="true"]': { bgcolor: "var(--rd-fx-brand-soft)" } }}
            >
              Compact rows
            </Button>
            {actions}
          </Stack>
        </Stack>
        {query.isError && <QueryError error={query.error} retry={() => void query.refetch()} />}
      </Stack>
      <TableContainer
        role="region"
        aria-label={title + " results"}
        tabIndex={0}
        aria-busy={loading}
        sx={{
          // Keep CopyButton's absolute live region inside the overflow clip.
          position: "relative",
          maxHeight: "max(250px, min(62vh, 680px))",
          overflowX: "auto",
          borderTop: 1,
          borderColor: "var(--rd-fx-border)",
          "&:focus-visible": {
            outline: "2px solid var(--rd-fx-brand-text)",
            outlineOffset: -2,
          },
        }}
      >
        <Table
          stickyHeader
          aria-label={title}
          size={compact ? "small" : "medium"}
          sx={{
            ...tabularNumerals,
            "& th, & td": { px: 1.5, py: compact ? 0.5 : 0.75 },
            "& thead th": {
              height: 36,
              bgcolor: "var(--rd-fx-surface-raised)",
              color: "var(--rd-fx-text-tertiary)",
              fontSize: "var(--rd-fx-type-caption)",
              fontWeight: 500,
              whiteSpace: "nowrap",
            },
            "& tbody tr": { height: compact ? 36 : 44 },
            "& tbody .MuiButton-sizeSmall": { minHeight: compact ? 28 : 32 },
            "& tbody tr:last-child > *": { borderBottom: 0 },
          }}
        >
          <TableHead>
            <TableRow>
              {columns.map((column) => {
                const label = typeof column === "string" ? column : column.label;
                return (
                  <TableCell
                    key={label}
                    scope="col"
                    align={typeof column === "string" ? "left" : "right"}
                  >
                    {label}
                  </TableCell>
                );
              })}
            </TableRow>
          </TableHead>
          <TableBody>
            {children}
            {loading && (
              <TableRow>
                <TableCell colSpan={columns.length}>
                  <Stack role="status" aria-label={m.loading} spacing={0.5}>
                    {[0, 1, 2].map((index) => (
                      <Skeleton key={index} animation={false} height={24} />
                    ))}
                  </Stack>
                </TableCell>
              </TableRow>
            )}
            {!loading && empty && (
              <TableRow>
                <TableCell colSpan={columns.length}>
                  <Typography
                    role="status"
                    color="text.secondary"
                    sx={{ py: 3, textAlign: "center" }}
                  >
                    {empty}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      {pagination}
    </Paper>
  );
}

export function StatusFilters<T extends string>({
  options,
  value,
  onChange,
  all = "All statuses",
}: {
  options: readonly { value: T; label: string }[];
  value: T | "";
  onChange: (value: T | "") => void;
  all?: string;
}) {
  return (
    <Stack
      direction="row"
      flexWrap="wrap"
      gap={0.5}
      role="group"
      aria-label="Filter by status"
      sx={{
        p: "2px",
        width: "fit-content",
        maxWidth: "100%",
        border: "1px solid var(--rd-fx-border)",
        borderRadius: "var(--rd-fx-radius-control)",
        bgcolor: "var(--rd-fx-surface-raised)",
      }}
    >
      {[{ value: "" as const, label: all }, ...options].map((option) => (
        <Button
          key={option.value}
          type="button"
          size="small"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          sx={{
            minHeight: 28,
            minWidth: 0,
            px: 1,
            py: 0,
            color: "text.secondary",
            border: "1px solid transparent",
            borderRadius: "calc(var(--rd-fx-radius-control) - 2px)",
            '&[aria-pressed="true"]': {
              bgcolor: "var(--rd-fx-surface)",
              color: "text.primary",
              borderColor: "var(--rd-fx-border-strong)",
            },
          }}
        >
          {option.label}
        </Button>
      ))}
    </Stack>
  );
}

export const activeFilters = [
  { value: "active", label: m.active },
  { value: "inactive", label: m.inactive },
];

export function CopyableId({
  value,
  label,
  maxWidth = "20ch",
}: {
  value: string;
  label: string;
  maxWidth?: string;
}) {
  return (
    <Stack direction="row" alignItems="center" sx={{ "& > button": { flexShrink: 0, px: 0.5 } }}>
      <Tooltip title={value}>
        <Typography component="span" noWrap sx={{ ...monoSx, maxWidth }}>
          {value}
        </Typography>
      </Tooltip>
      <CopyButton text={value} label={`Copy ${label}`} />
    </Stack>
  );
}

export function PagePagination({
  page,
  hasMore,
  onPageChange,
}: {
  page: number;
  hasMore?: boolean;
  onPageChange: (next: number) => void;
}) {
  if (page <= 1 && !hasMore) return null;
  return (
    <Stack direction="row" alignItems="center" gap={1} sx={{ p: 1.5 }}>
      <Button size="small" disabled={page === 1} onClick={() => onPageChange(page - 1)}>
        {m.previous}
      </Button>
      <Typography variant="body2">Page {page}</Typography>
      <Button size="small" disabled={!hasMore} onClick={() => onPageChange(page + 1)}>
        {m.next}
      </Button>
    </Stack>
  );
}

export function LocalAdminTable<T>({
  title,
  columns,
  rows,
  query,
  loading,
  empty,
  statuses,
  getStatus,
  getSearchText,
  search,
  renderRow,
}: {
  title: string;
  columns: readonly Column[];
  rows?: readonly T[];
  query: QueryState;
  loading: boolean;
  empty?: string;
  statuses: readonly { value: string; label: string }[];
  getStatus: (row: T) => string;
  getSearchText?: (row: T) => string;
  search?: ReactNode;
  renderRow: (row: T) => ReactNode;
}) {
  const searchId = useId();
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const needle = term.trim().toLowerCase();
  const matches = (rows ?? []).filter(
    (row) =>
      (!status || status === getStatus(row)) &&
      (!needle || getSearchText?.(row).toLowerCase().includes(needle)),
  );
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
  return (
    <AdminTable
      title={title}
      columns={columns}
      query={query}
      loading={loading}
      empty={
        !matches.length ? (rows?.length ? "No results match these filters." : empty) : undefined
      }
      toolbar={
        <>
          {search ?? (
            <TextField
              id={searchId}
              label={m.search}
              type="search"
              size="small"
              autoComplete="off"
              value={term}
              onChange={(event) => {
                setTerm(event.target.value);
                setPage(0);
              }}
              sx={{ width: "min(100%, 320px)" }}
            />
          )}
          <StatusFilters
            options={statuses}
            value={status}
            onChange={(next) => {
              setStatus(next);
              setPage(0);
            }}
          />
        </>
      }
      pagination={
        !!rows?.length && (
          <TablePagination
            component="div"
            count={matches.length}
            page={current}
            rowsPerPage={pageSize}
            rowsPerPageOptions={[10, 20, 50]}
            onPageChange={(_, next) => setPage(next)}
            onRowsPerPageChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(0);
            }}
            sx={{
              borderTop: 1,
              borderColor: "divider",
              "& .MuiTablePagination-toolbar": { px: { xs: 0, sm: 2 }, flexWrap: "wrap" },
            }}
          />
        )
      }
    >
      {matches.slice(current * pageSize, (current + 1) * pageSize).map(renderRow)}
    </AdminTable>
  );
}
