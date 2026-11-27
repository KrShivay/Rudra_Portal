import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStore } from "react-redux";
import { createTransaction, useGetTransactionQuery, type createApiStore } from "@rd/api-client";
import { InvoiceDialog } from "@rd/history";
import { useMoneyForm } from "@rd/platform";
import { ResultDialog, TpinDialog, useToast, type ResultDialogProps } from "@rd/ui";
import { amountLabel, QUOTE_EXPIRED, reasonText, type Payment, type Quote } from "./dmt";

type Store = ReturnType<typeof createApiStore>;
type Failure = {
  status?: number | string;
  originalStatus?: number;
  data?: { code?: string };
};

function failureKind(failure: Failure | undefined) {
  const code = failure?.data?.code;
  const status = failure?.originalStatus ?? failure?.status;
  if (status === 503 || code === "REQUEST_IN_PROGRESS") return "processing";
  if (code === "QUOTE_INVALID") return "quote";
  if (code === "TPIN_LOCKED") return "locked";
  if (code === "MONEY_COOLDOWN" || status === 429 || typeof status !== "number" || status >= 500)
    return "retryable";
  return "failed";
}

export function useDmtPayment(onSuccess: () => void) {
  const store = useStore() as Store;
  const { notify } = useToast();
  const [attempt, setAttempt] = useState<Payment>();
  const [failure, setFailure] = useState<Failure>();
  const [dismissed, setDismissed] = useState(false);
  const [invoiceId, setInvoiceId] = useState<string>();
  const sent = useRef(false);
  const money = useMoneyForm<Payment>((args) => {
    sent.current = true;
    return store.dispatch(createTransaction(args)).catch((error: unknown) => {
      setFailure(error as Failure);
      throw error;
    });
  });

  const id = money.result?.id;
  const [observed, setObserved] = useState<{ id: string; awaiting: boolean }>();
  const awaiting = id === observed?.id ? observed?.awaiting : money.result?.state === "pending";
  // The shell updates this same RTK Query entry from its transaction SSE stream.
  const query = useGetTransactionQuery(
    { id: id ?? "" },
    {
      skip: !id,
      pollingInterval: awaiting ? 3000 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const result = query.currentData ?? money.result;
  const receiptRefresh = useRef<string>();
  const missingReceipt =
    attempt?.details.kind === "transfer" && result?.state === "success" && !result.dmtReceipt
      ? result.id
      : undefined;
  const { isFetching, isError, refetch } = query;
  useEffect(() => {
    if (missingReceipt && !isFetching && !isError && receiptRefresh.current !== missingReceipt) {
      receiptRefresh.current = missingReceipt;
      void refetch();
    }
  }, [missingReceipt, isFetching, isError, refetch]);
  useEffect(() => {
    if (result)
      setObserved({
        id: result.id,
        // SSE can announce success before the account verification receipt is fetched.
        awaiting:
          result.state === "pending" ||
          (attempt?.details.account !== undefined &&
            result.state === "success" &&
            !result.dmtReceipt?.verificationRef),
      });
  }, [result, attempt]);

  const done = useRef<string>();
  useEffect(() => {
    if (result?.state === "success" && done.current !== result.id) {
      done.current = result.id;
      onSuccess();
    }
  }, [result, onSuccess]);

  const error = money.dialogProps.open ? undefined : money.error;
  const kind = error ? failureKind(failure) : undefined;
  const failureStatus = failure?.originalStatus ?? failure?.status;
  const unknownSubmission =
    attempt?.details.kind === "transfer" &&
    kind === "retryable" &&
    failure?.data?.code !== "MONEY_COOLDOWN" &&
    (typeof failureStatus !== "number" || failureStatus >= 500);
  const reported = useRef<Failure>();
  useEffect(() => {
    if (
      error &&
      failure &&
      (kind === "locked" || kind === "retryable") &&
      reported.current !== failure
    ) {
      reported.current = failure;
      notify({ message: error });
    }
  }, [error, failure, kind, notify]);

  const outcome: "success" | "pending" | "failed" | undefined =
    result?.state === "success"
      ? "success"
      : (result && result.state !== "failed" && result.state !== "reversed") ||
          kind === "processing"
        ? "pending"
        : result?.state === "failed" ||
            result?.state === "reversed" ||
            kind === "failed" ||
            kind === "quote"
          ? "failed"
          : undefined;

  function reset() {
    setAttempt(undefined);
    setFailure(undefined);
    setDismissed(false);
    setInvoiceId(undefined);
    sent.current = false;
    money.reset();
  }

  return {
    money,
    attempt,
    result,
    outcome,
    error: kind === "quote" ? QUOTE_EXPIRED : error,
    quoteInvalid: kind === "quote",
    unknownSubmission,
    lastCheckedAt: query.fulfilledTimeStamp ?? (result && Date.parse(result.createdAt)),
    checkingStatus: isFetching,
    statusCheckFailed: isError,
    checkStatus() {
      setDismissed(false);
      if (id && !isFetching) void refetch();
    },
    resultOpen: Boolean(outcome && !dismissed && !invoiceId),
    invoiceId,
    setInvoiceId,
    showResult: () => setDismissed(false),
    closeResult: () => setDismissed(true),
    start(payment: Payment) {
      setAttempt(payment);
      setDismissed(false);
      money.start(payment);
    },
    cancelTpin() {
      money.dialogProps.onCancel();
      if (!sent.current) reset();
    },
    reset,
  };
}

export function PaymentStatus({
  payment,
  quote,
  verification,
  children,
  onNew,
  onClose = payment.closeResult,
  actions,
}: {
  payment: ReturnType<typeof useDmtPayment>;
  quote: Quote | undefined;
  verification?: boolean;
  children?: ReactNode;
  onNew?: () => void;
  onClose?: () => void;
  actions?: ResultDialogProps["actions"];
}) {
  const { money, attempt, result, outcome, error, invoiceId, setInvoiceId } = payment;
  const noun = verification ? "Verification" : "Transfer";
  const title =
    result?.state === "reversed"
      ? `${noun} reversed`
      : outcome === "success"
        ? `${noun} successful`
        : outcome === "pending"
          ? `${noun} pending`
          : `${noun} failed`;
  const reference = result?.dmtReceipt?.bankRef ?? result?.partnerRef;
  const amount = verification ? quote?.fee : quote?.amount;
  const message =
    outcome === "pending"
      ? "Still processing — we will update this"
      : outcome === "failed"
        ? (error ?? (result && reasonText(result)))
        : quote && !verification
          ? `Customer fee ${amountLabel(quote.fee)}`
          : undefined;

  return (
    <>
      <TpinDialog
        {...money.dialogProps}
        onCancel={payment.cancelTpin}
        amountLabel={attempt && amountLabel(attempt.amount)}
      />
      {outcome && (
        <ResultDialog
          open={payment.resultOpen}
          status={outcome}
          title={title}
          amount={amount === undefined ? undefined : amount / 100}
          reference={reference ? { label: "Bank ref / RRN", value: reference } : undefined}
          message={message}
          actions={
            actions ?? [
              ...(outcome === "success" && result
                ? [{ label: "View receipt", onClick: () => setInvoiceId(result.id) }]
                : []),
              ...(onNew ? [{ label: "New transaction", onClick: onNew }] : []),
              { label: "Close", onClick: onClose, variant: "text" },
            ]
          }
          onClose={onClose}
        >
          {outcome !== "success" &&
            quote &&
            !verification &&
            `Customer fee ${amountLabel(quote.fee)}`}
          {children}
        </ResultDialog>
      )}
      {invoiceId && (
        <InvoiceDialog service="bc" id={invoiceId} onClose={() => setInvoiceId(undefined)} />
      )}
    </>
  );
}
