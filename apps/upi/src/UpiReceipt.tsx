import { useLanguage } from "@rd/platform";
import { upiMessages } from "./messages";
import {
  brandName,
  KeyValueList,
  receiptShareText,
  ServicePaymentReceipt,
  usePaymentReceiptTitle,
} from "@rd/ui";
import { amountLabel, type Collection } from "./upi";

export function UpiReceipt({
  collection,
  onClose,
  merchant = false,
}: {
  collection: Collection;
  merchant?: boolean;
  onClose: () => void;
}) {
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const title = usePaymentReceiptTitle();
  if (collection.status !== "success") return null;
  const reference = collection.utr && collection.utr !== collection.id ? collection.utr : undefined;
  const rows: [string, string][] = [];
  if (!merchant) rows.push([msg.customerMobile, collection.customerMobile]);
  if (collection.fee)
    rows.push([merchant ? msg.merchantFee : msg.customerFee, amountLabel(collection.fee)]);
  rows.push([msg.paidByCustomer, amountLabel(collection.payable)]);
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      status="success"
      amount={collection.amount}
      id={collection.id}
      timestamp={collection.completedAt ?? collection.updatedAt}
      reference={reference ? { label: msg.upiReference, value: reference } : undefined}
      customerCollection={false}
      shareText={receiptShareText({
        brand: brandName,
        title,
        amount: collection.amount,
        rows: reference ? [...rows, [msg.upiReference, reference]] : rows,
        reference: collection.id,
        completedAt: collection.completedAt ?? collection.updatedAt,
      })}
      wide
    >
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
    </ServicePaymentReceipt>
  );
}
