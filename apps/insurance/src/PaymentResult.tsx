import { useGetLicPaymentQuery } from "@rd/api-client";
import { ServicePaymentResult } from "@rd/history";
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
  return (
    <ServicePaymentResult
      initial={initial}
      invoice={invoice}
      onClose={onClose}
      tag="Insurance"
      useGetQuery={useGetLicPaymentQuery}
      paymentTitle="LIC premium payment"
      receiptTitle="LIC premium receipt"
      referenceLabel="LIC reference"
      declinedMessage="LIC declined this payment."
      receiptRows={(payment) => [
        { label: "Policy number", value: payment.policyNumber },
        { label: "Premium", value: money(payment.amount) },
        { label: "Service fee", value: money(payment.fee) },
      ]}
    />
  );
}
