import {
  brandName,
  KeyValueList,
  receiptShareText,
  ServicePaymentReceipt,
  useUiPaymentMessages,
} from "@rd/ui";
import { usePgMessages } from "./PgForm";
import { destinationLabel, methodLabel, money, type Payment } from "./pg";

export function PgReceipt({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const msg = usePgMessages();
  const receiptCopy = useUiPaymentMessages();
  if (payment.status !== "success" || !payment.completedAt) return null;
  const rows: [string, string][] = [
    [msg.method, methodLabel(payment, msg)],
    ...(payment.fee ? [[msg.fee, money(payment.fee)] as [string, string]] : []),
  ];
  if (payment.accountNumber || payment.accountLast4)
    rows.push([msg.destination, destinationLabel(payment, msg)]);
  if (payment.customerMobile) rows.push([msg.customerMobile, payment.customerMobile]);
  if (payment.holderName) rows.push([msg.holder, payment.holderName]);
  if (payment.bankName) rows.push([msg.bank, payment.bankName]);
  if (payment.ifsc) rows.push([msg.ifsc, payment.ifsc]);
  if (payment.accountType) rows.push([msg.accountType, msg[payment.accountType]]);
  const reference = payment.providerRef !== payment.id ? payment.providerRef : undefined;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      status="success"
      amount={payment.amount}
      id={payment.id}
      idLabel={msg.paymentId}
      timestamp={payment.completedAt}
      reference={reference ? { label: msg.gatewayRef, value: reference } : undefined}
      shareText={receiptShareText({
        brand: brandName,
        title: receiptCopy.paymentReceipt,
        rows: reference ? [...rows, [msg.gatewayRef, reference]] : rows,
        amount: payment.amount,
        reference: payment.id,
        completedAt: payment.completedAt,
        labels: receiptCopy,
      })}
    >
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
    </ServicePaymentReceipt>
  );
}
