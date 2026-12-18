import { useGetPgImpsTransferQuery, type GetPgImpsTransferApiResponse } from "@rd/api-client";
import { useOutcomeSupport } from "@rd/platform";
import { KeyValueList, ServicePaymentReceipt } from "@rd/ui";
import { usePgMessages } from "../PgForm";
import { PaymentOutcome } from "../PaymentOutcome";
import { money } from "../pg";

export function ImpsReceipt({
  receipt,
  onClose,
}: {
  receipt: GetPgImpsTransferApiResponse;
  onClose: () => void;
}) {
  const msg = usePgMessages();
  const support = useOutcomeSupport();
  return (
    <ServicePaymentReceipt
      open
      status={receipt.status}
      amount={receipt.amount}
      id={receipt.id}
      idLabel={msg.transferId}
      timestamp={receipt.createdAt}
      customerCollection={false}
      message={receipt.message ?? msg[receipt.status]}
      support={support(receipt.createdAt)}
      onClose={onClose}
    >
      <KeyValueList
        rows={[
          { label: msg.verifiedName, value: receipt.beneficiary.holderName },
          { label: msg.nickname, value: receipt.nickname },
          { label: msg.bank, value: receipt.beneficiary.bankName },
          { label: msg.accountNumber, value: receipt.beneficiary.accountNumber },
          { label: msg.ifsc, value: receipt.beneficiary.ifsc },
          ...(receipt.fee ? [{ label: msg.serviceFee, value: money(receipt.fee) }] : []),
          ...(receipt.gst ? [{ label: msg.gst, value: money(receipt.gst) }] : []),
          ...(receipt.totalCharges
            ? [{ label: msg.charges, value: money(receipt.totalCharges) }]
            : []),
        ]}
      />
    </ServicePaymentReceipt>
  );
}

export function OwnedImpsReceipt({ id, onClose }: { id: string; onClose: () => void }) {
  const msg = usePgMessages();
  const query = useGetPgImpsTransferQuery({ id }, { refetchOnMountOrArgChange: true });
  return query.currentData ? (
    <ImpsReceipt receipt={query.currentData} onClose={onClose} />
  ) : (
    <PaymentOutcome
      title={msg.transferReceipt}
      message={query.isError ? msg.loadFailed : msg.loading}
      loading={!query.isError}
      onClose={onClose}
    />
  );
}
