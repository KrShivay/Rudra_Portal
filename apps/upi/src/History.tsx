import { useState } from "react";
import { Link } from "react-router-dom";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import { useListUpiCollectionsQuery } from "@rd/api-client";
import { istToday } from "@rd/history";
import { Button, EmptyState, formatDate, formatDateTime, Panel, Stack, Typography } from "@rd/ui";
import { amountLabel, type Collection } from "./upi";
import { UpiReceipt } from "./UpiReceipt";

// Without `onOpen` (service switched off) a row that is not successful has nothing to resume.
export function History({ onOpen }: { onOpen?: (collection: Collection) => void }) {
  const today = istToday();
  const [cursors, setCursors] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<Collection>();
  const query = useListUpiCollectionsQuery(
    { from: today, to: today, limit: 10, cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true },
  );
  const rows = query.currentData?.items ?? [];
  const next = query.currentData?.nextCursor;

  return (
    <Panel
      testId="upi-history"
      title="UPI withdrawal history"
      dense
      actions={
        <Button
          testId="upi-history-reports"
          size="small"
          component={Link}
          to="/reports?service=upi"
        >
          All reports
        </Button>
      }
    >
      <Stack spacing={1.5}>
        <Typography variant="body2" color="var(--rd-fx-muted)">
          {formatDate(today)} (created date, IST)
        </Typography>
        {query.isError && !query.currentData ? (
          <EmptyState
            testId="upi-history-error"
            title="Withdrawals unavailable"
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        ) : !query.currentData ? (
          <Typography role="status" data-testid="upi-history-loading">
            Loading withdrawals…
          </Typography>
        ) : !rows.length ? (
          <EmptyState
            testId="upi-history-empty"
            title="No withdrawals today"
            description="Check Reports."
          />
        ) : (
          <TableContainer>
            <Table size="small" aria-label="UPI withdrawal history" data-testid="upi-history-list">
              <TableHead>
                <TableRow>
                  <TableCell>Date and time (IST)</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell align="right">Cash</TableCell>
                  <TableCell>UPI reference</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} data-testid={`upi-history-row-${row.id}`}>
                    <TableCell>{formatDateTime(row.createdAt)}</TableCell>
                    <TableCell>{row.customerMobile}</TableCell>
                    <TableCell align="right">{amountLabel(row.amount)}</TableCell>
                    <TableCell>{row.utr ?? "-"}</TableCell>
                    <TableCell align="right">
                      {(row.status === "success" || onOpen) && (
                        <Button
                          size="small"
                          testId={`upi-history-${row.status === "success" ? "receipt" : "open"}-${row.id}`}
                          onClick={() =>
                            row.status === "success" ? setReceipt(row) : onOpen?.(row)
                          }
                        >
                          {row.status === "pending"
                            ? "Open QR"
                            : row.status === "success"
                              ? "Receipt"
                              : "Details"}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <Stack direction="row" justifyContent="flex-end" gap={1}>
          <Button
            testId="upi-history-previous"
            disabled={!cursors.length}
            onClick={() => setCursors(cursors.slice(0, -1))}
          >
            Previous
          </Button>
          <Button
            testId="upi-history-next"
            disabled={!next}
            onClick={() => next && setCursors([...cursors, next])}
          >
            Next
          </Button>
        </Stack>
      </Stack>
      {receipt && <UpiReceipt collection={receipt} onClose={() => setReceipt(undefined)} />}
    </Panel>
  );
}
