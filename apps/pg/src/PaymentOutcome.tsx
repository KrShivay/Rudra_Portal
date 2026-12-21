import { useState } from "react";
import { useOutcomeSupport } from "@rd/platform";
import { KeyValueList, ResultDialog } from "@rd/ui";
import { PgReceipt } from "./PgReceipt";
import { usePgMessages } from "./PgForm";
import { destinationLabel, methodLabel, money, type Payment } from "./pg";

export function PaymentOutcome({
  payment,
  title,
  message,
  loading,
  onClose,
}: {
  payment?: Payment;
  title?: string;
  message?: string;
  loading?: boolean;
  onClose: () => void;
}) {
  const msg = usePgMessages();
  const support = useOutcomeSupport();
  const [receipt, setReceipt] = useState(false);
  const status = payment?.status;
  const canReceipt = payment?.status === "success" && payment.completedAt;
  if (receipt && canReceipt)
    return <PgReceipt payment={payment} onClose={() => setReceipt(false)} />;
  return (
    <ResultDialog
      testId={`pg-payment-outcome-${status ?? "loading"}`}
      open
      status={
        status === "success" ? "success" : status === "pending" || loading ? "pending" : "failed"
      }
      title={title ?? (status ? msg[status] : msg.status)}
      amount={payment?.amount}
      message={payment?.message ?? message}
      reference={payment && { label: msg.paymentId, value: payment.id }}
      support={support(payment?.completedAt ?? payment?.createdAt)}
      onClose={onClose}
      actions={[
        ...(canReceipt
          ? [{ id: "receipt", label: msg.receipt, onClick: () => setReceipt(true) }]
          : []),
        { id: "close", label: msg.close, onClick: onClose },
      ]}
    >
      {payment && (
        <KeyValueList
          rows={[
            { label: msg.method, value: methodLabel(payment, msg) },
            { label: msg.destination, value: destinationLabel(payment, msg) },
            { label: msg.fee, value: money(payment.fee) },
            { label: msg.net, value: money(payment.settlementAmount) },
            ...(payment.providerRef
              ? [
                  {
                    label: msg.gatewayRef,
                    value: payment.providerRef,
                    copyText: payment.providerRef,
                    copyTestId: "pg-payment-copy-reference",
                  },
                ]
              : []),
          ]}
        />
      )}
    </ResultDialog>
  );
}
