import { useEffect, useState } from "react";
import { useStore } from "react-redux";
import { api, useGetCmsPaymentQuery } from "@rd/api-client";
import { brandName, Button, KeyValueList, receiptShareText, ServicePaymentReceipt } from "@rd/ui";
import { money, type Payment } from "./payment";

export function PaymentResult({
  initial,
  invoice = false,
  onClose,
}: {
  initial: Payment;
  invoice?: boolean;
  onClose: () => void;
}) {
  const [showInvoice, setShowInvoice] = useState(invoice);
  const [polling, setPolling] = useState(initial.status === "pending" ? 2000 : 0);
  const query = useGetCmsPaymentQuery(
    { id: initial.id },
    { skip: initial.status !== "pending", pollingInterval: polling },
  );
  const payment = query.currentData ?? initial;
  const { status } = payment;
  const store = useStore();
  useEffect(() => {
    if (initial.status !== "pending" || status === "pending") return;
    setPolling(0);
    store.dispatch(api.util.invalidateTags(["Cms", { type: "Transaction", id: "LIST" }]));
  }, [initial.status, status, store]);

  if (showInvoice && status === "success" && payment.completedAt) {
    const title = "Cash collection receipt";
    const pairs: [string, string][] = [
      ["Biller", payment.billerName],
      ["Customer reference", payment.reference],
      ["Collected amount", money(payment.amount)],
      ["Service fee", money(payment.fee)],
      ["Provider reference", payment.providerRef ?? "—"],
    ];
    return (
      <ServicePaymentReceipt
        open
        onClose={onClose}
        title={title}
        status="success"
        amount={payment.total}
        id={payment.id}
        idLabel="Payment ID"
        timestamp={payment.completedAt}
        reference={
          payment.providerRef
            ? { label: "Provider reference", value: payment.providerRef }
            : undefined
        }
        customerCollection={false}
        shareText={receiptShareText({
          brand: brandName,
          title,
          rows: pairs,
          amount: payment.total,
          reference: payment.id,
          completedAt: payment.completedAt,
        })}
      >
        <KeyValueList
          rows={[
            { label: "Biller", value: payment.billerName },
            { label: "Customer reference", value: payment.reference },
            { label: "Collected amount", value: money(payment.amount) },
            { label: "Service fee", value: money(payment.fee) },
          ]}
        />
      </ServicePaymentReceipt>
    );
  }
  const message =
    status === "pending"
      ? "Payment is processing. You can also check its status in Today."
      : payment.reason === "INSUFFICIENT_BALANCE"
        ? "The agent wallet has insufficient available balance."
        : payment.reason === "PARTNER_DECLINED"
          ? "The biller declined this payment."
          : undefined;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      status={status}
      title="Cash collection payment"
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
      actions={<Button onClick={onClose}>Done</Button>}
    />
  );
}
