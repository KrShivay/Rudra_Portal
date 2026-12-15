import { useLanguage } from "@rd/platform";
import { upiMessages } from "./messages";
import { brandName, KeyValueList, receiptShareText, ServicePaymentReceipt } from "@rd/ui";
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
  const title = merchant ? msg.dynamic : "UPI cash withdrawal";
  if (collection.status !== "success") return null;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={title}
      status="success"
      amount={collection.amount}
      id={collection.id}
      timestamp={collection.completedAt ?? collection.updatedAt}
      reference={collection.utr ? { label: "UPI reference", value: collection.utr } : undefined}
      customerCollection={false}
      shareText={receiptShareText({
        brand: brandName,
        title,
        amount: collection.amount,
        rows: [
          ...(!merchant ? [["Customer mobile", collection.customerMobile] as const] : []),
          [merchant ? msg.merchantFee : "Customer fee", amountLabel(collection.fee)],
          ["Paid by customer", amountLabel(collection.payable)],
          ...(collection.utr ? ([["UPI reference", collection.utr]] as const) : []),
        ],
        reference: collection.id,
        completedAt: collection.completedAt ?? collection.updatedAt,
      })}
      wide
    >
      <KeyValueList
        rows={[
          ...(!merchant ? [{ label: "Customer mobile", value: collection.customerMobile }] : []),
          {
            label: merchant ? msg.merchantFee : "Customer fee",
            value: amountLabel(collection.fee),
          },
          { label: "Paid by customer", value: amountLabel(collection.payable) },
          ...(!merchant
            ? [{ label: "Commission", value: amountLabel(collection.commission) }]
            : []),
          { label: "Wallet credit", value: amountLabel(collection.walletCredit ?? 0) },
        ]}
      />
    </ServicePaymentReceipt>
  );
}
