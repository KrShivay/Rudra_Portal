import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStore } from "react-redux";
import {
  createTransaction,
  useGetTransactionQuery,
  type CreateTransactionApiArg,
  type QuoteSettlementApiResponse,
  type TransactionView,
  type createApiStore,
} from "@rd/api-client";
import { useMoneyForm, useOutcomeSupport } from "@rd/platform";
import {
  Button,
  ServicePaymentReceipt,
  useRemainingSeconds,
  useToast,
  type ResultDialogProps,
} from "@rd/ui";
import { errorCode } from "./settlement";

type Body = CreateTransactionApiArg["body"];
type Store = ReturnType<typeof createApiStore>;

export function useSettlementPayment(quote?: QuoteSettlementApiResponse) {
  const store = useStore() as Store;
  const { notify } = useToast();
  const [quoteInvalid, setQuoteInvalid] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const money = useMoneyForm<Body>(async (args) => {
    try {
      const result = await store.dispatch(createTransaction(args));
      setUncertain(false);
      setAwaiting(
        result.state === "pending" || (result.state === "success" && !result.settlementReceipt),
      );
      return result;
    } catch (error) {
      const status = (error as { status?: unknown })?.status;
      const code = errorCode(error);
      setQuoteInvalid(code === "QUOTE_INVALID");
      if (typeof status !== "number" || status >= 500 || code === "REQUEST_IN_PROGRESS")
        setUncertain(true);
      throw error;
    }
  });

  const deadline = quote ? Date.parse(quote.expiresAt) : 0;
  const remaining = useRemainingSeconds(money.result ? 0 : deadline);
  const expired = quoteInvalid || remaining === 0;
  const { open, busy, onCancel, onSubmit } = money.dialogProps;
  useEffect(() => {
    if (expired && open && !busy) onCancel();
  }, [expired, open, busy, onCancel]);

  const id = money.result?.id;
  // The shell writes SSE updates into this cache. Fetch the full receipt after a success event.
  const query = useGetTransactionQuery(
    { id: id ?? "" },
    {
      skip: !id,
      pollingInterval: awaiting ? 3000 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const detail = query.currentData;
  const result =
    detail && money.result && Date.parse(detail.updatedAt) >= Date.parse(money.result.updatedAt)
      ? detail
      : money.result;
  const needsReceipt = result?.state === "success" && !result.settlementReceipt;
  const refreshed = useRef<string>();
  const { refetch, isFetching, isError } = query;
  useEffect(() => {
    if (result) setAwaiting(result.state === "pending" || needsReceipt);
    if (needsReceipt && !isFetching && !isError && refreshed.current !== result.updatedAt) {
      refreshed.current = result.updatedAt;
      void refetch();
    }
  }, [result, needsReceipt, isFetching, isError, refetch]);

  const error = money.error;
  useEffect(() => {
    if (error && !money.dialogProps.open && !quoteInvalid) notify({ message: error });
  }, [error, money.dialogProps.open, notify, quoteInvalid]);

  return {
    ...money,
    result,
    remaining: expired ? 0 : remaining,
    expired,
    uncertain,
    isError,
    isFetching,
    refetch,
    dialogProps: {
      ...money.dialogProps,
      open: open && (!expired || busy),
      onSubmit(tpin: string) {
        if (!quoteInvalid && Date.now() < deadline) void onSubmit(tpin);
        else onCancel();
      },
    },
    reset() {
      setQuoteInvalid(false);
      setUncertain(false);
      setAwaiting(false);
      money.reset();
    },
  };
}

const reasons: Partial<Record<NonNullable<TransactionView["reason"]>["code"], string>> = {
  INSUFFICIENT_BALANCE: "Your wallet balance is too low for this transaction.",
  LIMIT_EXCEEDED: "This payout exceeded the daily limit.",
  PARTNER_DECLINED: "The bank declined the transaction.",
  PARTNER_TIMEOUT: "The bank did not respond in time.",
  PARTNER_REVERSED: "The bank reversed the transaction.",
  DEADLINE_EXCEEDED: "The request expired.",
  CORE_REJECTED: "The wallet service rejected the transaction.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
};

export function PaymentResult({
  result,
  kind,
  amount,
  actions,
  statusCheck,
  onClose,
  onInvoice,
  onNew,
  children,
}: {
  result: TransactionView;
  kind: "Payout" | "Verification";
  amount: number;
  actions?: ResultDialogProps["actions"];
  statusCheck?: { failed?: boolean; checking?: boolean; onCheck: () => void };
  onInvoice?: () => void;
  onNew?: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const support = useOutcomeSupport();
  const receipt = result.settlementReceipt;
  const reference = receipt?.utr ?? receipt?.bankRef ?? result.partnerRef;
  const state = result.state === "success" && !receipt ? "pending" : result.state;
  const label = state === "success" ? "successful" : state;

  return (
    <ServicePaymentReceipt
      testId={`settlement-${kind.toLowerCase()}-outcome-${state}`}
      open
      status={state}
      title={`${kind} ${label}`}
      amount={amount}
      id={result.id}
      timestamp={result.completedAt ?? result.createdAt}
      customerCollection={false}
      invoiceLabel="Invoice"
      onInvoice={onInvoice}
      onNew={onNew}
      newLabel="New payout"
      statusCheck={statusCheck}
      reference={
        reference ? { label: receipt?.utr ? "UTR" : "Bank reference", value: reference } : undefined
      }
      message={
        result.message ??
        (state === "pending"
          ? "We’ll update this result when bank details are available."
          : state === "failed" || state === "reversed"
            ? (result.reason && reasons[result.reason.code]) ||
              "The transaction could not be completed."
            : undefined)
      }
      support={state !== "success" ? support(result.completedAt ?? result.createdAt) : undefined}
      actions={actions?.map(({ label, onClick, variant }, index) => (
        <Button
          key={label}
          testId={`settlement-${kind.toLowerCase()}-action-${index}`}
          onClick={onClick}
          variant={variant ?? (index === 0 ? "contained" : "outlined")}
        >
          {label}
        </Button>
      ))}
      onClose={onClose}
    >
      {children}
    </ServicePaymentReceipt>
  );
}
