import { useState, type ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
} from "@mui/material";
import { Button, Paper, Stack, StatusBadge, Typography, tabularNumerals } from "@rd/ui";
import type { CaseStatus } from "./api";
import { Loading, RequestError } from "./forms";
import { messages as m, statuses } from "./messages";

const tones = {
  PENDING: "pending",
  ASSIGNED: "info",
  APPROVED: "success",
  REJECTED: "failed",
} as const;

export function CaseBadge({ status }: { status: CaseStatus }) {
  return <StatusBadge status={tones[status]} label={statuses[status]} />;
}

export function DataTable({
  title,
  columns,
  children,
  toolbar,
  pagination,
  loading,
  error,
  retry,
  empty,
  sorting,
}: {
  title: string;
  columns: string[];
  sorting?: Record<string, { direction: "asc" | "desc" | false; change: () => void }>;
  children?: ReactNode;
  toolbar?: ReactNode;
  pagination?: ReactNode;
  loading?: boolean;
  error?: unknown;
  retry?: () => void;
  empty?: string;
}) {
  return (
    <Paper variant="outlined" sx={{ minWidth: 0, overflow: "hidden" }}>
      {toolbar && <Stack sx={{ p: { xs: 2, sm: 2.5 } }}>{toolbar}</Stack>}
      <TableContainer
        role="region"
        aria-label={title + " results"}
        tabIndex={0}
        aria-busy={loading}
        sx={{
          // Contain table overflow and any absolutely positioned content.
          position: "relative",
          maxHeight: "min(65vh, 680px)",
          overflow: "auto",
          "&:focus-visible": { outline: "2px solid var(--rd-fx-brand-text)", outlineOffset: -2 },
        }}
      >
        <Table
          stickyHeader
          aria-label={title}
          size="small"
          sx={{
            ...tabularNumerals,
            "& th": {
              bgcolor: "var(--rd-fx-surface-raised)",
              color: "var(--rd-fx-text-tertiary)",
              whiteSpace: "nowrap",
            },
            "& td": { whiteSpace: "nowrap", height: 44 },
          }}
        >
          <TableHead>
            <TableRow>
              {columns.map((column) => (
                <TableCell key={column} scope="col" sortDirection={sorting?.[column]?.direction}>
                  {sorting?.[column] ? (
                    <TableSortLabel
                      active={!!sorting[column].direction}
                      direction={sorting[column].direction || "asc"}
                      onClick={sorting[column].change}
                    >
                      {column}
                    </TableSortLabel>
                  ) : (
                    column
                  )}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {children}
            {(loading || !!error || empty) && (
              <TableRow>
                <TableCell colSpan={columns.length} sx={{ whiteSpace: "normal !important" }}>
                  {loading ? (
                    <Loading />
                  ) : error ? (
                    <RequestError error={error} retry={retry} />
                  ) : (
                    <Typography role="status" color="text.secondary" sx={{ py: 2 }}>
                      {empty ?? m.noCases}
                    </Typography>
                  )}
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

const submitted = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
export const dateTime = (date: string) => submitted.format(new Date(date));

export function caseAge(date: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(date)) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

export function useCursor() {
  const [pages, setPages] = useState<string[]>([]);
  return {
    current: pages.at(-1),
    number: pages.length + 1,
    previous: () => setPages(pages.slice(0, -1)),
    next: (cursor: string) => setPages([...pages, cursor]),
    reset: () => setPages([]),
  };
}

export function CursorNav({
  cursor,
  next,
}: {
  cursor: ReturnType<typeof useCursor>;
  next: string | null;
}) {
  if (cursor.number === 1 && !next) return null;
  return (
    <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ p: 1.5 }}>
      <Button onClick={cursor.previous} disabled={cursor.number === 1}>
        Previous page
      </Button>
      <Typography variant="body2">Page {cursor.number}</Typography>
      <Button onClick={() => next && cursor.next(next)} disabled={!next}>
        Next page
      </Button>
    </Stack>
  );
}
