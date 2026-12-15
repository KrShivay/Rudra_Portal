import { useGetCmsPaymentQuery } from "@rd/api-client";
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
      initial={initial}
      invoice={invoice}
      onClose={onClose}
      tag="Cms"
      useGetQuery={useGetCmsPaymentQuery}
      paymentTitle="Cash collection payment"
      receiptTitle="Cash collection receipt"
      referenceLabel="Provider reference"
      declinedMessage="The biller declined this payment."
      support={support(initial.completedAt ?? initial.createdAt)}
      receiptRows={(payment) => [
        { label: "Biller", value: payment.billerName },
        { label: "Customer reference", value: payment.reference },
        { label: "Collected amount", value: money(payment.amount) },
        { label: "Service fee", value: money(payment.fee) },
      ]}
    />
  );
}
