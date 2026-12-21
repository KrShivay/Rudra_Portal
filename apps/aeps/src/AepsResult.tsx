import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useGetTransactionQuery, type TransactionView } from "@rd/api-client";
import { useLanguage, useOutcomeSupport } from "@rd/platform";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import { Amount, Button, Paper, ServicePaymentReceipt, Typography, formatDateTime } from "@rd/ui";
import {
  amountLabel,
  directionLabel,
  kindLabel,
  reasonText,
  statementDateLabel,
  takesAmount,
} from "./aeps";
import { aepsMessages } from "./messages";
import { getAepsReceipt, type AepsKind, type MiniStatementRow } from "./api";

const InvoiceDialog = lazy(() =>
  import("@rd/history").then(({ InvoiceDialog }) => ({ default: InvoiceDialog })),
);

export const waitForCashConfirmation = "Wait for confirmation before handing cash to the customer";

export type SubmissionError = { status: "failed" | "pending"; message: string };

function MiniStatement({ rows }: { rows: MiniStatementRow[] }) {
  if (rows.length === 0)
    return (
      <Typography data-testid="aeps-mini-statement-empty">
        No entries in the mini statement.
      </Typography>
    );
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small" aria-label="Mini statement" data-testid="aeps-mini-statement-list">
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>Narration</TableCell>
            <TableCell>Credit / debit</TableCell>
            <TableCell align="right">Amount</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index}>
              <TableCell>{statementDateLabel(row.date)}</TableCell>
              <TableCell>{row.narration}</TableCell>
              <TableCell>{directionLabel(row.direction)}</TableCell>
              <TableCell align="right">
                <Amount value={row.amount / 100} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function AepsResultDialog({
  kind,
  amount,
  initial,
  error,
  onClose,
  onNew,
}: {
  kind: AepsKind;
  amount: number;
  initial?: TransactionView;
  error?: SubmissionError;
  onClose: () => void;
  onNew: () => void;
}) {
  const { language } = useLanguage();
  const msg = aepsMessages[language];
  const [polling, setPolling] = useState(initial?.state === "pending");
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const support = useOutcomeSupport();
  const refreshedAt = useRef<string>();
  // The shell feeds transaction events into the same cache entry. Polling also covers MSW.
  const { currentData, fulfilledTimeStamp, isFetching, isError, refetch } = useGetTransactionQuery(
    { id: initial?.id ?? "" },
    {
      skip: !initial,
      pollingInterval: polling ? 3000 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const result = currentData ?? initial;
  const receipt = getAepsReceipt(result);
  const status = result?.state ?? error?.status ?? "pending";
  const missingReceiptAt =
    currentData?.state === "success" && !receipt ? currentData.updatedAt : undefined;

  useEffect(() => setPolling(status === "pending" && Boolean(initial)), [status, initial]);
  useEffect(() => {
    if (missingReceiptAt && !isFetching && !isError && refreshedAt.current !== missingReceiptAt) {
      refreshedAt.current = missingReceiptAt;
      void refetch();
    }
  }, [missingReceiptAt, isFetching, isError, refetch]);

  const pending = status === "pending";
  const title =
    (kind === "cash_deposit" ? msg.cashDeposit : kindLabel[kind]) +
    (status === "success" ? " successful" : pending && !initial ? " status unknown" : " " + status);
  const lastCheckedAt = fulfilledTimeStamp ?? (initial && Date.parse(initial.createdAt));
  const reference = receipt?.rrn ?? result?.partnerRef;
  const message =
    error?.message ??
    result?.message ??
    (status === "pending"
      ? "Check the transaction status before trying again."
      : (status === "failed" || status === "reversed") && result
        ? reasonText(result)
        : undefined);
  const showReceipt = status === "success" && initial;

  return (
    <>
      <ServicePaymentReceipt
        open={!invoiceOpen}
        status={status}
        title={title}
        amount={takesAmount(kind) ? amount : undefined}
        id={result?.id}
        timestamp={result?.completedAt ?? result?.createdAt}
        reference={reference ? { label: "RRN", value: reference } : undefined}
        customerCollection={false}
        message={message}
        support={
          status !== "success" ? support(result?.completedAt ?? result?.createdAt) : undefined
        }
        wide={kind === "mini_statement"}
        onClose={onClose}
        onInvoice={showReceipt ? () => setInvoiceOpen(true) : undefined}
        onNew={onNew}
        statusAction={
          pending &&
          (initial ? (
            <Button
              variant="contained"
              testId="aeps-result-check-status"
              disabled={isFetching}
              onClick={() => void refetch()}
              sx={{ flexBasis: "100%" }}
            >
              Check status
            </Button>
          ) : (
            <Button
              component={Link}
              testId="aeps-result-today"
              to="/aeps?tab=today"
              variant="contained"
              sx={{ flexBasis: "100%" }}
            >
              Check Today
            </Button>
          ))
        }
      >
        {pending && lastCheckedAt && (
          <Typography variant="caption" color="text.secondary">
            Last checked {formatDateTime(new Date(lastCheckedAt).toISOString())}
          </Typography>
        )}
        {pending && isError && (
          <Typography role="alert" data-testid="aeps-result-status-error">
            Couldn't get the latest status. Check again before retrying.
          </Typography>
        )}
        {pending && kind === "withdrawal" && (
          <Typography fontWeight={600}>{waitForCashConfirmation}</Typography>
        )}
        {status === "failed" &&
          kind === "withdrawal" &&
          result?.handoff?.service === "upi_cash_withdrawal" && (
            <Button
              component={Link}
              variant="contained"
              testId="aeps-result-upi"
              to={`/upi?amount=${result.handoff.amount}`}
            >
              {msg.upiHandoff}
            </Button>
          )}
        {status === "success" && (
          <>
            {takesAmount(kind) && (
              <Typography sx={{ "@media print": { display: "none" } }}>
                {kind === "cash_deposit"
                  ? msg.deposited(amountLabel(amount))
                  : `${amountLabel(amount)} credited to your wallet.`}
              </Typography>
            )}
            {kind === "withdrawal" && (
              <Typography>Pay {amountLabel(amount)} cash to the customer.</Typography>
            )}
            {kind === "balance" && receipt?.balance !== undefined && (
              <Typography>Customer's bank balance: {amountLabel(receipt.balance)}</Typography>
            )}
            {kind === "mini_statement" && receipt?.miniStatement && (
              <MiniStatement rows={receipt.miniStatement} />
            )}
            {!receipt && isFetching && (kind === "balance" || kind === "mini_statement") && (
              <Typography role="status" data-testid="aeps-result-loading">
                Loading transaction details…
              </Typography>
            )}
          </>
        )}
      </ServicePaymentReceipt>
      {showReceipt && invoiceOpen && (
        <Suspense
          fallback={
            <Typography role="status" data-testid="aeps-receipt-loading">
              Loading receipt…
            </Typography>
          }
        >
          <InvoiceDialog service="aeps" id={showReceipt.id} onClose={() => setInvoiceOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
