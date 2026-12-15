import { brandName, KeyValueList, receiptShareText, ServicePaymentReceipt } from "@rd/ui";
import { usePgMessages } from "./PgForm";
import { destinationLabel, methodLabel, money, type Payment } from "./pg";

export function PgReceipt({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const msg = usePgMessages();
  if (payment.status !== "success" || !payment.completedAt) return null;
  const rows: [string, string][] = [
    [msg.method, methodLabel(payment, msg)],
    [msg.fee, money(payment.fee)],
    [msg.net, money(payment.settlementAmount)],
    [msg.destination, destinationLabel(payment, msg)],
    ...(payment.providerRef ? [[msg.gatewayRef, payment.providerRef] as [string, string]] : []),
  ];
  if (payment.customerMobile) rows.push([msg.customerMobile, payment.customerMobile]);
  if (payment.holderName) rows.push([msg.holder, payment.holderName]);
  if (payment.bankName) rows.push([msg.bank, payment.bankName]);
  if (payment.ifsc) rows.push([msg.ifsc, payment.ifsc]);
  if (payment.accountType) rows.push([msg.accountType, msg[payment.accountType]]);
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={msg.receiptTitle}
      status="success"
      amount={payment.amount}
      id={payment.id}
      idLabel={msg.paymentId}
      timestamp={payment.completedAt}
      reference={
        payment.providerRef ? { label: msg.gatewayRef, value: payment.providerRef } : undefined
      }
      shareText={receiptShareText({
        brand: brandName,
        title: msg.receiptTitle,
        rows,
        amount: payment.amount,
        reference: payment.id,
        completedAt: payment.completedAt,
      })}
    >
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
    </ServicePaymentReceipt>
  );
}
