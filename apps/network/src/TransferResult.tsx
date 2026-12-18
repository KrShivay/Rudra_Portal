import { useEffect, useState } from "react";
import { useStore } from "react-redux";
import {
  api,
  useGetNetworkTransferQuery,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import { useOutcomeSupport } from "@rd/platform";
import {
  brandName,
  Button,
  KeyValueList,
  receiptShareText,
  ServicePaymentReceipt,
  usePaymentReceiptTitle,
} from "@rd/ui";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const money = (paise: number) => currency.format(paise / 100);

export function TransferResult({
  initial,
  invoice = false,
  onClose,
}: {
  initial: Transfer;
  invoice?: boolean;
  onClose: () => void;
}) {
  const [showInvoice, setShowInvoice] = useState(invoice);
  const [polling, setPolling] = useState(initial.status === "pending");
  const support = useOutcomeSupport();
  const store = useStore();
  const query = useGetNetworkTransferQuery(
    { id: initial.id },
    {
      skip: initial.status !== "pending",
      pollingInterval: polling ? 2000 : 0,
      refetchOnMountOrArgChange: true,
    },
  );
  const transfer = query.currentData ?? initial;
  useEffect(() => {
    if (initial.status === "pending" && transfer.status !== "pending") {
      setPolling(false);
      store.dispatch(
        api.util.invalidateTags(["NetworkTransfer", { type: "Transaction", id: "LIST" }]),
      );
    }
  }, [initial.status, transfer.status, store]);

  const title = transfer.kind === "credit" ? "Credit to network" : "Inter-network transfer";
  const receiptTitle = usePaymentReceiptTitle();
  const sent = transfer.direction === "sent";
  if (showInvoice && transfer.completedAt && transfer.status === "success") {
    const rows: [string, string][] = [
      [sent ? "Recipient" : "Sender", transfer.counterparty.name ?? transfer.counterparty.id],
      [sent ? "Recipient ID" : "Sender ID", transfer.counterparty.id],
      ...(transfer.counterparty.mobile
        ? [["Mobile number", transfer.counterparty.mobile] as [string, string]]
        : []),
      ["Amount", money(transfer.amount)],
      ...(sent && transfer.fee ? [["Service fee", money(transfer.fee)] as [string, string]] : []),
      ...(transfer.remarks ? [["Remarks", transfer.remarks] as [string, string]] : []),
    ];
    return (
      <ServicePaymentReceipt
        open
        onClose={onClose}
        status="success"
        amount={transfer.total}
        id={transfer.id}
        idLabel="Transfer ID"
        timestamp={transfer.completedAt}
        customerCollection={false}
        shareText={receiptShareText({
          brand: brandName,
          title: receiptTitle,
          rows,
          amount: transfer.total,
          reference: transfer.id,
          completedAt: transfer.completedAt,
        })}
      >
        <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
      </ServicePaymentReceipt>
    );
  }

  const fallbackMessage =
    transfer.status === "pending"
      ? "The transfer is processing. Check Today for its latest status."
      : transfer.reason === "INSUFFICIENT_BALANCE"
        ? "Insufficient available wallet balance."
        : transfer.reason === "PARTNER_DECLINED"
          ? "The transfer was declined."
          : undefined;
  const message = transfer.message ?? fallbackMessage;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      status={transfer.status}
      title={title}
      amount={transfer.total}
      id={transfer.id}
      idLabel="Transfer ID"
      timestamp={transfer.completedAt ?? transfer.createdAt}
      customerCollection={false}
      invoiceLabel="Invoice"
      onInvoice={transfer.status === "success" ? () => setShowInvoice(true) : undefined}
      message={message}
      support={
        transfer.status !== "success"
          ? support(transfer.completedAt ?? transfer.createdAt)
          : undefined
      }
      statusCheck={
        transfer.status === "pending"
          ? {
              failed: query.isError,
              checking: query.isFetching,
              onCheck: () => void query.refetch(),
            }
          : undefined
      }
      actions={<Button onClick={onClose}>Done</Button>}
    />
  );
}
