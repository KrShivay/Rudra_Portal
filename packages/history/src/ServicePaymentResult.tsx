import { useHistoryMessages } from "./i18n";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "react-redux";
import { api } from "@rd/api-client";
import {
  brandName,
  Button,
  KeyValueList,
  receiptShareText,
  ServicePaymentReceipt,
  type OutcomeSupport,
} from "@rd/ui";

export type ServicePaymentRecord = {
  id: string;
  status: "pending" | "success" | "failed";
  amount: number;
  fee: number;
  total: number;
  providerRef: string | null;
  // Core may send other bounded reason codes (draft.31).
  reason: string | null;
  createdAt: string;
  completedAt: string | null;
  message?: string;
};

export type ServicePaymentResultProps<T extends ServicePaymentRecord> = {
  testId?: string;
  initial: T;
  invoice?: boolean;
  onClose: () => void;
  tag: "Cms" | "Insurance";
  useGetQuery: (
    arg: { id: string },
    options: { skip: boolean; pollingInterval: number },
  ) => { currentData?: T; isError?: boolean; isFetching?: boolean; refetch?: () => unknown };
  paymentTitle: string;
  referenceLabel: string;
  declinedMessage: string;
  complaintService?: "cms";
  support?: OutcomeSupport;
  receiptRows: (payment: T) => Array<{ label: string; value: string }>;
};

/** Polls pending bill/premium payments, invalidates report caches on settlement, and toggles to the receipt. */
export function ServicePaymentResult<T extends ServicePaymentRecord>({
  testId,
  initial,
  invoice = false,
  onClose,
  tag,
  useGetQuery,
  paymentTitle,
  referenceLabel,
  declinedMessage,
  complaintService,
  support,
  receiptRows,
}: ServicePaymentResultProps<T>) {
  const msg = useHistoryMessages();
  const [showInvoice, setShowInvoice] = useState(invoice);
  const [polling, setPolling] = useState(initial.status === "pending" ? 2000 : 0);
  const query = useGetQuery(
    { id: initial.id },
    { skip: initial.status !== "pending", pollingInterval: polling },
  );
  const payment = query.currentData ?? initial;
  const { status } = payment;
  const store = useStore();
  useEffect(() => {
    if (initial.status !== "pending" || status === "pending") return;
    setPolling(0);
    store.dispatch(api.util.invalidateTags([tag, { type: "Transaction", id: "LIST" }]));
  }, [initial.status, status, store, tag]);

  if (showInvoice && status === "success" && payment.completedAt) {
    const rows = receiptRows(payment);
    const reference = payment.providerRef !== payment.id ? payment.providerRef : null;
    const pairs = rows.map(({ label, value }) => [label, value] as const);
    return (
      <ServicePaymentReceipt
        open
        onClose={onClose}
        status="success"
        amount={payment.total}
        id={payment.id}
        idLabel={msg.paymentId}
        timestamp={payment.completedAt}
        reference={reference ? { label: referenceLabel, value: reference } : undefined}
        customerCollection={false}
        shareText={receiptShareText({
          brand: brandName,
          title: msg.paymentReceipt,
          rows: reference ? [...pairs, [referenceLabel, reference]] : pairs,
          amount: payment.total,
          reference: payment.id,
          completedAt: payment.completedAt,
          labels: msg,
        })}
      >
        <KeyValueList rows={rows} />
        {complaintService && (
          <Button
            component={Link}
            to={`/support?service=${complaintService}&reference=${encodeURIComponent(payment.id)}`}
            onClick={onClose}
            data-testid="payment-receipt-complaint"
          >
            {msg.raiseComplaint}
          </Button>
        )}
      </ServicePaymentReceipt>
    );
  }
  const fallbackMessage =
    status === "pending"
      ? msg.processingInToday
      : payment.reason === "INSUFFICIENT_BALANCE"
        ? msg.insufficientAgentBalance
        : payment.reason === "PARTNER_DECLINED"
          ? declinedMessage
          : undefined;
  const message = payment.message ?? fallbackMessage;
  const outcomeId = testId && `${testId}-${status}`;
  return (
    <ServicePaymentReceipt
      testId={outcomeId}
      open
      onClose={onClose}
      status={status}
      title={paymentTitle}
      amount={payment.total}
      id={payment.id}
      idLabel={msg.paymentId}
      timestamp={payment.completedAt ?? payment.createdAt}
      customerCollection={false}
      invoiceLabel={msg.invoice}
      onInvoice={
        status === "success" && payment.completedAt ? () => setShowInvoice(true) : undefined
      }
      message={message}
      support={status !== "success" ? support : undefined}
      statusCheck={
        status === "pending" && query.refetch
          ? {
              failed: Boolean(query.isError),
              checking: Boolean(query.isFetching),
              onCheck: () => void query.refetch?.(),
            }
          : undefined
      }
      actions={
        <Button testId={outcomeId && `${outcomeId}-done`} onClick={onClose}>
          {msg.done}
        </Button>
      }
    />
  );
}
