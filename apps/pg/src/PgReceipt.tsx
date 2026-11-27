import { brandName, KeyValueList, receiptShareText, ServicePaymentReceipt } from "@rd/ui";
import { destinationLabel, methodLabel, money, type Payment } from "./pg";

export function PgReceipt({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  if (payment.status !== "success" || !payment.completedAt) return null;
  const title = "Card payments receipt";
  const rows = [
    ["Method", methodLabel(payment)],
    ["Gateway fee", money(payment.fee)],
    ["Net settlement", money(payment.settlementAmount)],
    ["Destination", destinationLabel(payment)],
    ...(payment.providerRef ? [["Gateway reference", payment.providerRef]] : []),
  ];
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={title}
      status="success"
      amount={payment.amount}
      id={payment.id}
      idLabel="Payment ID"
      timestamp={payment.completedAt}
      reference={
        payment.providerRef ? { label: "Gateway reference", value: payment.providerRef } : undefined
      }
      shareText={receiptShareText({
        brand: brandName,
        title,
        rows: rows.map(([label, value]) => [label!, value!]),
        amount: payment.amount,
        reference: payment.id,
        completedAt: payment.completedAt,
      })}
    >
      <KeyValueList
        rows={[
          { label: "Method", value: methodLabel(payment) },
          { label: "Gateway fee", value: money(payment.fee) },
          { label: "Net settlement", value: money(payment.settlementAmount) },
          { label: "Destination", value: destinationLabel(payment) },
        ]}
      />
    </ServicePaymentReceipt>
  );
}
