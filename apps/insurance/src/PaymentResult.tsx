import { useGetLicPaymentQuery } from "@rd/api-client";
import { ServicePaymentResult } from "@rd/history";
import { useOutcomeSupport } from "@rd/platform";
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
  const support = useOutcomeSupport();
  return (
    <ServicePaymentResult
      testId="insurance-outcome"
      initial={initial}
      invoice={invoice}
      onClose={onClose}
      tag="Insurance"
      useGetQuery={useGetLicPaymentQuery}
      paymentTitle="LIC premium payment"
      referenceLabel="LIC reference"
      declinedMessage="LIC declined this payment."
      support={support(initial.completedAt ?? initial.createdAt)}
      receiptRows={(payment) => [
        { label: "Policy number", value: payment.policyNumber },
        { label: "Premium", value: money(payment.amount) },
        ...(payment.fee ? [{ label: "Service fee", value: money(payment.fee) }] : []),
      ]}
    />
  );
}
