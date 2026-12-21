import { useEffect, useState } from "react";
import { useStore } from "react-redux";
import {
  api,
  useGetNetworkTransferQuery,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import { useLanguage, useOutcomeSupport } from "@rd/platform";
import {
  brandName,
  Button,
  KeyValueList,
  receiptShareText,
  ServicePaymentReceipt,
  usePaymentReceiptTitle,
} from "@rd/ui";

import { networkMessages } from "./messages";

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
  const { language } = useLanguage();
  const msg = networkMessages[language];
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
    if (
      transfer.status !== "pending" &&
      (initial.status === "pending" || transfer.kind === "reversal")
    ) {
      setPolling(false);
      store.dispatch(
        api.util.invalidateTags([
          "NetworkTransfer",
          "NetworkMembers",
          { type: "Transaction", id: "LIST" },
        ]),
      );
    }
  }, [initial.status, transfer.status, transfer.kind, store]);

  const reversal = transfer.kind === "reversal";
  const title = reversal
    ? msg.reversal
    : transfer.kind === "credit"
      ? "Credit to network"
      : "Inter-network transfer";
  const receiptTitle = usePaymentReceiptTitle();
  const sent = transfer.direction === "sent";
  if (showInvoice && transfer.completedAt && transfer.status === "success") {
    const rows: [string, string][] = [
      [
        reversal ? msg.member : sent ? "Recipient" : "Sender",
        transfer.counterparty.name ?? transfer.counterparty.id,
      ],
      ...(!reversal
        ? [[sent ? "Recipient ID" : "Sender ID", transfer.counterparty.id] as [string, string]]
        : []),
      ...(transfer.counterparty.mobile
        ? [
            [reversal ? msg.mobile : "Mobile number", transfer.counterparty.mobile] as [
              string,
              string,
            ],
          ]
        : []),
      [reversal ? msg.amount : "Amount", money(transfer.amount)],
      ...(sent && transfer.fee ? [["Service fee", money(transfer.fee)] as [string, string]] : []),
      ...(transfer.remarks
        ? [[reversal ? msg.remarks : "Remarks", transfer.remarks] as [string, string]]
        : []),
    ];
    return (
      <ServicePaymentReceipt
        open
        onClose={onClose}
        status="success"
        amount={transfer.total}
        id={transfer.id}
        idLabel={reversal ? msg.reversalId : "Transfer ID"}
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
      testId={reversal ? "network-reversal-result" : `network-transfer-outcome-${transfer.status}`}
      onClose={onClose}
      status={transfer.status}
      title={title}
      amount={transfer.total}
      id={transfer.id}
      idLabel={reversal ? msg.reversalId : "Transfer ID"}
      timestamp={transfer.completedAt ?? transfer.createdAt}
      customerCollection={false}
      invoiceLabel={reversal ? msg.invoice : "Invoice"}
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
      actions={
        <Button
          data-testid={reversal ? "network-reversal-done" : "network-transfer-done"}
          onClick={onClose}
        >
          {reversal ? msg.done : "Done"}
        </Button>
      }
    />
  );
}
