import { useEffect, useState } from "react";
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
  initial: T;
  invoice?: boolean;
  onClose: () => void;
  tag: "Cms" | "Insurance";
  useGetQuery: (
    arg: { id: string },
    options: { skip: boolean; pollingInterval: number },
  ) => { currentData?: T; isError?: boolean; isFetching?: boolean; refetch?: () => unknown };
  paymentTitle: string;
  receiptTitle: string;
  referenceLabel: string;
  declinedMessage: string;
  support?: OutcomeSupport;
  receiptRows: (payment: T) => Array<{ label: string; value: string }>;
};

/** Polls pending bill/premium payments, invalidates report caches on settlement, and toggles to the receipt. */
export function ServicePaymentResult<T extends ServicePaymentRecord>({
  initial,
  invoice = false,
  onClose,
  tag,
  useGetQuery,
  paymentTitle,
  receiptTitle,
  referenceLabel,
  declinedMessage,
  support,
  receiptRows,
}: ServicePaymentResultProps<T>) {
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
    const pairs: [string, string][] = [
      ...rows.map(({ label, value }): [string, string] => [label, value]),
      [referenceLabel, payment.providerRef ?? "—"],
    ];
    return (
      <ServicePaymentReceipt
        open
        onClose={onClose}
        title={receiptTitle}
        status="success"
        amount={payment.total}
        id={payment.id}
        idLabel="Payment ID"
        timestamp={payment.completedAt}
        reference={
          payment.providerRef ? { label: referenceLabel, value: payment.providerRef } : undefined
        }
        customerCollection={false}
        shareText={receiptShareText({
          brand: brandName,
          title: receiptTitle,
          rows: pairs,
          amount: payment.total,
          reference: payment.id,
          completedAt: payment.completedAt,
        })}
      >
        <KeyValueList rows={rows} />
      </ServicePaymentReceipt>
    );
  }
  const fallbackMessage =
    status === "pending"
      ? "Payment is processing. You can also check its status in Today."
      : payment.reason === "INSUFFICIENT_BALANCE"
        ? "The agent wallet has insufficient available balance."
        : payment.reason === "PARTNER_DECLINED"
          ? declinedMessage
          : undefined;
  const message = payment.message ?? fallbackMessage;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      status={status}
      title={paymentTitle}
      amount={payment.total}
      id={payment.id}
      idLabel="Payment ID"
      timestamp={payment.completedAt ?? payment.createdAt}
      customerCollection={false}
      invoiceLabel="Invoice"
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
      actions={<Button onClick={onClose}>Done</Button>}
    />
  );
}
