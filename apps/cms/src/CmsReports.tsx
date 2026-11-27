import { useState, type FormEvent } from "react";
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
import { useListCmsPaymentsQuery } from "@rd/api-client";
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
import { money, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

type Range = { from: string; to: string };
export function CmsReports({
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
  const query = useListCmsPaymentsQuery(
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
    <Panel title={todayOnly ? "Today’s collections" : "Cash collection reports"}>
      <Stack spacing={2}>
        <Stack component="form" onSubmit={apply} direction={{ xs: "column", sm: "row" }} gap={1}>
          {!todayOnly && (
            <>
              <TextField
                label="From date (IST)"
                type="date"
                autoComplete="off"
                size="small"
                value={draft.from}
                InputLabelProps={{ shrink: true }}
                onChange={(event) => setDraft({ ...draft, from: event.target.value })}
              />
              <TextField
                label="To date (IST)"
                type="date"
                autoComplete="off"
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
            <MenuItem value="pending">Pending</MenuItem>
            <MenuItem value="success">Successful</MenuItem>
            <MenuItem value="failed">Failed</MenuItem>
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
            <Table size="small" aria-label="Cash collection reports">
              <TableHead>
                <TableRow>
                  <TableCell>Created</TableCell>
                  <TableCell>Biller</TableCell>
                  <TableCell>Customer reference</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell align="right">Fee</TableCell>
                  <TableCell align="right">Total debit</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Provider reference</TableCell>
                  <TableCell>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {query.currentData.items.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell>{formatIst(payment.createdAt)}</TableCell>
                    <TableCell>{payment.billerName}</TableCell>
                    <TableCell>{payment.reference}</TableCell>
                    <TableCell align="right">{money(payment.amount)}</TableCell>
                    <TableCell align="right">{money(payment.fee)}</TableCell>
                    <TableCell align="right">{money(payment.total)}</TableCell>
                    <TableCell>
                      <StatusBadge status={payment.status} />
                    </TableCell>
                    <TableCell>{payment.providerRef ?? "—"}</TableCell>
                    <TableCell>
                      <Button onClick={() => setSelected(payment)}>
                        {payment.status === "success" ? "Invoice" : "Details"}
                      </Button>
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
        {selected && (
          <PaymentResult
            initial={selected}
            invoice={selected.status === "success"}
            onClose={() => {
              setSelected(undefined);
              void query.refetch();
            }}
          />
        )}
      </Stack>
    </Panel>
  );
}
