import { useState, type ReactNode } from "react";
import {
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import { Button, EmptyState, Panel, Stack, Typography } from "@rd/ui";
import { istToday } from "./dates";

export type PaymentReportColumn<T> = {
  key: string;
  label: string;
  align?: "right";
  render: (item: T) => ReactNode;
};

export type PaymentReportStatusOption<TStatus extends string> = {
  value: TStatus;
  label: string;
};

export type PaymentReportQueryResult<T> = {
  currentData?: { items: readonly T[]; nextCursor: string | null };
  isError: boolean;
  isFetching: boolean;
  refetch: () => unknown;
};

export type PaymentReportsProps<T extends { id: string }, TStatus extends string> = {
  title: string;
  tableLabel: string;
  statuses: readonly PaymentReportStatusOption<TStatus>[];
  columns: readonly PaymentReportColumn<T>[];
  useQuery: (
    arg: { from: string; to: string; status?: TStatus; limit: number; cursor?: string },
    options: { refetchOnMountOrArgChange: boolean; refetchOnFocus: boolean },
  ) => PaymentReportQueryResult<T>;
  renderAction: (item: T, open: (item: T) => void) => ReactNode;
  renderDetail: (item: T, actions: { close: () => void; refetch: () => void }) => ReactNode;
  emptyTitle?: string;
  unavailableTitle?: string;
  loadingText?: string;
};

/** Shared Today payment list with status filter, cursor paging, and detail dialog. */
export function PaymentReports<T extends { id: string }, TStatus extends string>({
  title,
  tableLabel,
  statuses,
  columns,
  useQuery,
  renderAction,
  renderDetail,
  emptyTitle = "No payments today",
  unavailableTitle = "Payments unavailable",
  loadingText = "Loading payments…",
}: PaymentReportsProps<T, TStatus>) {
  const today = istToday();
  const [status, setStatus] = useState<TStatus>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<T>();
  const query = useQuery(
    {
      from: today,
      to: today,
      status,
      limit: 25,
      cursor: cursors.at(-1),
    },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const next = query.currentData?.nextCursor;

  return (
    <Panel title={title}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", sm: "row" }} gap={1}>
          <TextField
            select
            label="Status"
            size="small"
            value={status ?? ""}
            sx={{ minWidth: 170 }}
            onChange={(event) => {
              setStatus((event.target.value || undefined) as TStatus | undefined);
              setCursors([]);
            }}
          >
            <MenuItem value="">All statuses</MenuItem>
            {statuses.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
          <Button onClick={() => void query.refetch()}>Refresh</Button>
        </Stack>
        {query.isError && (
          <EmptyState title={unavailableTitle}>
            <Button onClick={() => void query.refetch()}>Retry</Button>
          </EmptyState>
        )}
        {!query.currentData && query.isFetching && (
          <Typography role="status">{loadingText}</Typography>
        )}
        {query.currentData?.items.length === 0 && <EmptyState title={emptyTitle} />}
        {!!query.currentData?.items.length && (
          <TableContainer>
            <Table size="small" aria-label={tableLabel}>
              <TableHead>
                <TableRow>
                  {columns.map((column) => (
                    <TableCell key={column.key} align={column.align}>
                      {column.label}
                    </TableCell>
                  ))}
                  <TableCell>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {query.currentData.items.map((payment) => (
                  <TableRow key={payment.id}>
                    {columns.map((column) => (
                      <TableCell key={column.key} align={column.align}>
                        {column.render(payment)}
                      </TableCell>
                    ))}
                    <TableCell>{renderAction(payment, setSelected)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {(cursors.length > 0 || next) && (
          <Stack direction="row" justifyContent="flex-end">
            <Button disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>
              Previous
            </Button>
            <Button disabled={!next} onClick={() => next && setCursors([...cursors, next])}>
              Next
            </Button>
          </Stack>
        )}
        {selected &&
          renderDetail(selected, {
            close: () => setSelected(undefined),
            refetch: () => void query.refetch(),
          })}
      </Stack>
    </Panel>
  );
}
