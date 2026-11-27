import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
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
import { useListPgPaymentsQuery } from "@rd/api-client";
import { istToday } from "@rd/history";
import {
  Alert,
  Button,
  EmptyState,
  formatIst,
  Panel,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { destinationLabel, methodLabel, money, statuses, type Payment } from "./pg";
import { PgReceipt } from "./PgReceipt";

type Range = { from: string; to: string };
export function PgReports({
  todayOnly,
  range,
  setRange,
}: {
  todayOnly: boolean;
  range: Range;
  setRange: (range: Range) => void;
}) {
  const today = istToday();
  const [draft, setDraft] = useState(range);
  const [status, setStatus] = useState<Payment["status"]>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Payment>();
  const query = useListPgPaymentsQuery(
    {
      ...(todayOnly ? { from: today, to: today } : range),
      status,
      limit: 25,
      cursor: cursors.at(-1),
    },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const next = query.currentData?.nextCursor;

  function apply(event: FormEvent) {
    event.preventDefault();
    if (
      !draft.from ||
      !draft.to ||
      draft.to < draft.from ||
      Date.parse(draft.to) - Date.parse(draft.from) >= 31 * 86_400_000
    ) {
      setError("Enter an ordered date range of up to 31 days.");
      return;
    }
    setError("");
    setRange(draft);
    setCursors([]);
  }

  return (
    <Panel title={todayOnly ? "Today's payments" : "Payment reports"}>
      <Stack spacing={2}>
        <Stack component="form" onSubmit={apply} direction={{ xs: "column", sm: "row" }} gap={1}>
          {!todayOnly && (
            <>
              <TextField
                label="From date (IST)"
                type="date"
                size="small"
                value={draft.from}
                InputLabelProps={{ shrink: true }}
                onChange={(event) => setDraft({ ...draft, from: event.target.value })}
              />
              <TextField
                label="To date (IST)"
                type="date"
                size="small"
                value={draft.to}
                InputLabelProps={{ shrink: true }}
                onChange={(event) => setDraft({ ...draft, to: event.target.value })}
              />
              <Button type="submit">Apply dates</Button>
            </>
          )}
          <TextField
            select
            label="Status"
            size="small"
            value={status ?? ""}
            sx={{ minWidth: 170 }}
            onChange={(event) => {
              setStatus((event.target.value || undefined) as Payment["status"] | undefined);
              setCursors([]);
            }}
          >
            <MenuItem value="">All statuses</MenuItem>
            {Object.entries(statuses).map(([key, value]) => (
              <MenuItem key={key} value={key}>
                {value.label}
              </MenuItem>
            ))}
          </TextField>
          <Button onClick={() => void query.refetch()}>Refresh</Button>
        </Stack>
        {error && <Alert severity="error">{error}</Alert>}
        {query.isError && (
          <EmptyState title="Payments unavailable">
            <Button onClick={() => void query.refetch()}>Retry</Button>
          </EmptyState>
        )}
        {!query.currentData && query.isFetching && (
          <Typography role="status">Loading payments…</Typography>
        )}
        {query.currentData?.items.length === 0 && (
          <EmptyState title="No payments for this period" />
        )}
        {!!query.currentData?.items.length && (
          <TableContainer>
            <Table size="small" aria-label="Card payment reports">
              <TableHead>
                <TableRow>
                  <TableCell>Created</TableCell>
                  <TableCell>Method</TableCell>
                  <TableCell>Destination</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell align="right">Fee</TableCell>
                  <TableCell align="right">Net settlement</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Gateway reference</TableCell>
                  <TableCell>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {query.currentData.items.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell>{formatIst(payment.createdAt)}</TableCell>
                    <TableCell>{methodLabel(payment)}</TableCell>
                    <TableCell>{destinationLabel(payment)}</TableCell>
                    <TableCell align="right">{money(payment.amount)}</TableCell>
                    <TableCell align="right">{money(payment.fee)}</TableCell>
                    <TableCell align="right">{money(payment.settlementAmount)}</TableCell>
                    <TableCell>
                      <StatusBadge
                        status={statuses[payment.status].badge}
                        label={statuses[payment.status].label}
                      />
                    </TableCell>
                    <TableCell>{payment.providerRef ?? "—"}</TableCell>
                    <TableCell>
                      {payment.status === "success" ? (
                        <Button onClick={() => setSelected(payment)}>Invoice</Button>
                      ) : (
                        <Button component={Link} to={`/pg/return?id=${payment.id}`}>
                          Details
                        </Button>
                      )}
                    </TableCell>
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
        {selected && <PgReceipt payment={selected} onClose={() => setSelected(undefined)} />}
      </Stack>
    </Panel>
  );
}
