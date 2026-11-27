import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import { useListUpiCollectionsQuery } from "@rd/api-client";
import { istRange, type IstPeriod } from "@rd/history";
import {
  Box,
  Button,
  Chip,
  EmptyState,
  formatIst,
  Panel,
  SegmentedTabs,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { amountLabel, statuses, type Collection, type Status } from "./upi";

const filters: (Status | undefined)[] = [undefined, ...(Object.keys(statuses) as Status[])];
const periods = {
  today: "Today",
  yesterday: "Yesterday",
  last7: "Last 7 days",
  thisMonth: "This month",
  custom: "Custom",
} satisfies Record<IstPeriod | "custom", string>;
type Period = keyof typeof periods;

export function History({ onOpen }: { onOpen: (collection: Collection) => void }) {
  const [params, setParams] = useSearchParams();
  const period =
    (Object.keys(periods) as Period[]).find((value) => value === params.get("period")) ?? "today";
  const preset = istRange(period === "custom" ? "today" : period);
  const range =
    period === "custom"
      ? { from: params.get("from") ?? preset.from, to: params.get("to") ?? preset.to }
      : preset;
  const [error, setError] = useState<string>();
  const days = (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000;
  const validRange =
    [range.from, range.to].every(
      (date) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date,
    ) &&
    days >= 0 &&
    days < 31;
  const [status, setStatus] = useState<Status>();
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useListUpiCollectionsQuery(
    { ...range, status, limit: 10, cursor: cursors.at(-1) },
    { skip: !validRange, refetchOnMountOrArgChange: true },
  );
  const rows = query.currentData?.items ?? [];
  const next = query.currentData?.nextCursor;

  function updatePeriod(next: Period, dates = range) {
    const updated = new URLSearchParams(params);
    updated.set("period", next);
    if (next === "custom") {
      updated.set("from", dates.from);
      updated.set("to", dates.to);
    } else {
      updated.delete("from");
      updated.delete("to");
    }
    setCursors([]);
    setError(undefined);
    setParams(updated, { preventScrollReset: true });
  }

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get("from"));
    const to = String(data.get("to"));
    const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (!event.currentTarget.checkValidity() || !(span >= 0 && span < 31)) {
      setError("Enter an ordered date range of up to 31 days.");
      return;
    }
    updatePeriod("custom", { from, to });
  }

  return (
    <Panel title="UPI withdrawal history" dense>
      <Stack spacing={1.5}>
        <SegmentedTabs
          revealOptions
          label="Date range"
          value={period}
          tabs={(Object.keys(periods) as Period[]).map((value) => ({
            value,
            label: periods[value],
          }))}
          onChange={updatePeriod}
        />
        {period === "custom" && (
          <Box
            key={`${range.from}/${range.to}`}
            component="form"
            autoComplete="off"
            noValidate
            onSubmit={applyDates}
          >
            <Stack direction={{ xs: "column", sm: "row" }} gap={1} alignItems="start">
              <TextField
                name="from"
                type="date"
                label="From date (IST)"
                size="small"
                required
                defaultValue={range.from}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                name="to"
                type="date"
                label="To date (IST)"
                size="small"
                required
                defaultValue={range.to}
                InputLabelProps={{ shrink: true }}
              />
              <Button type="submit" variant="outlined">
                Apply dates
              </Button>
            </Stack>
          </Box>
        )}
        {(error || !validRange) && (
          <Typography role="alert" color="var(--rd-danger)">
            {error ?? "Enter an ordered date range of up to 31 days."}
          </Typography>
        )}
        <Typography variant="body2" color="var(--rd-fx-muted)">
          {range.from} to {range.to} (created date, IST)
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
        {!validRange ? null : query.isError && !query.currentData ? (
          <EmptyState title="Withdrawals unavailable">
            <Button onClick={() => void query.refetch()}>Retry</Button>
          </EmptyState>
        ) : !query.currentData ? (
          <Typography role="status">Loading withdrawals…</Typography>
        ) : !rows.length ? (
          <EmptyState title="No withdrawals in this date range" />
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
