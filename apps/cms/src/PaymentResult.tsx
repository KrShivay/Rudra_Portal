import { useGetCmsPaymentQuery } from "@rd/api-client";
import { ServicePaymentResult } from "@rd/history";
import { useLanguage, useOutcomeSupport } from "@rd/platform";
import { pickupMessages } from "./pickup-messages";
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
  const msg = pickupMessages[useLanguage().language];
  const pickup = initial.kind === "cash_pickup";
  const support = useOutcomeSupport();
  return (
    <ServicePaymentResult
      testId={pickup ? "cms-pickup-result" : "cms-outcome"}
      initial={initial}
      invoice={invoice}
      onClose={onClose}
      tag="Cms"
      useGetQuery={useGetCmsPaymentQuery}
      paymentTitle={pickup ? msg.title : "Cash collection payment"}
      complaintService={pickup ? "cms" : undefined}
      referenceLabel={msg.providerReference}
      declinedMessage={pickup ? msg.declined : "The biller declined this payment."}
      support={support(initial.completedAt ?? initial.createdAt)}
      receiptRows={(payment) => [
        ...(pickup
          ? [
              { label: msg.employeeId, value: payment.reference },
              { label: msg.amount, value: money(payment.amount) },
            ]
          : [
              { label: "Biller", value: payment.billerName },
              { label: "Customer reference", value: payment.reference },
              { label: "Collected amount", value: money(payment.amount) },
            ]),
        ...(payment.fee ? [{ label: msg.fee, value: money(payment.fee) }] : []),
      ]}
    />
  );
}
