import { useState } from "react";
import { Link } from "react-router-dom";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import { useListUpiCollectionsQuery } from "@rd/api-client";
import { istToday } from "@rd/history";
import { Button, Chip, EmptyState, formatIst, Panel, Stack, StatusBadge, Typography } from "@rd/ui";
import { amountLabel, statuses, type Collection, type Status } from "./upi";

const filters: (Status | undefined)[] = [undefined, ...(Object.keys(statuses) as Status[])];

export function History({ onOpen }: { onOpen: (collection: Collection) => void }) {
  const today = istToday();
  const [status, setStatus] = useState<Status>();
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useListUpiCollectionsQuery(
    { from: today, to: today, status, limit: 10, cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true },
  );
  const rows = query.currentData?.items ?? [];
  const next = query.currentData?.nextCursor;

  return (
    <Panel
      title="UPI withdrawal history"
      dense
      actions={
        <Button size="small" component={Link} to="/reports?service=upi">
          All reports
        </Button>
      }
    >
      <Stack spacing={1.5}>
        <Typography variant="body2" color="var(--rd-fx-muted)">
          {today} (created date, IST)
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1} role="group" aria-label="Filter by status">
          {filters.map((filter) => (
            <Chip
              key={filter ?? "all"}
              label={filter ? statuses[filter].label : "All"}
              color={filter === status ? "primary" : "default"}
              variant={filter === status ? "filled" : "outlined"}
              size="small"
              aria-pressed={filter === status}
              onClick={() => {
                setStatus(filter);
                setCursors([]);
              }}
            />
          ))}
        </Stack>
        {query.isError && !query.currentData ? (
          <EmptyState title="Withdrawals unavailable">
            <Button onClick={() => void query.refetch()}>Retry</Button>
          </EmptyState>
        ) : !query.currentData ? (
          <Typography role="status">Loading withdrawals…</Typography>
        ) : !rows.length ? (
          <EmptyState title="No withdrawals today" />
        ) : (
          <TableContainer>
            <Table size="small" aria-label="UPI withdrawal history">
              <TableHead>
                <TableRow>
                  <TableCell>Date and time (IST)</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell align="right">Cash</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>UPI reference</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{formatIst(row.createdAt)}</TableCell>
                    <TableCell>{row.customerMobile}</TableCell>
                    <TableCell align="right">{amountLabel(row.amount)}</TableCell>
                    <TableCell>
                      <StatusBadge
                        status={statuses[row.status].badge}
                        label={statuses[row.status].label}
                      />
                    </TableCell>
                    <TableCell>{row.utr ?? "-"}</TableCell>
                    <TableCell align="right">
                      <Button size="small" onClick={() => onOpen(row)}>
                        {row.status === "pending"
                          ? "Open QR"
                          : row.status === "success"
                            ? "Receipt"
                            : "Details"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>
            Previous
          </Button>
          <Button disabled={!next} onClick={() => next && setCursors([...cursors, next])}>
            Next
          </Button>
        </Stack>
      </Stack>
    </Panel>
  );
}
