import type { GetTransactionApiResponse } from "@rd/api-client";
import { brandName, formatDate, receiptShareText, type ReceiptDialogProps } from "@rd/ui";
import { amountLabel, fieldLabel, kindLabels, modeLabels } from "./labels";

type Detail = GetTransactionApiResponse;
type Rows = [string, string][];
type Content = Omit<ReceiptDialogProps, "open" | "onClose">;

function content({
  id,
  title,
  ariaLabel,
  amount,
  rows,
  completedAt,
  shareRows = rows,
  reference,
}: {
  id: string;
  title: string;
  ariaLabel?: string;
  amount: number;
  rows: Rows;
  completedAt: string;
  shareRows?: Rows;
  reference?: string;
}): Content {
  return {
    title,
    ariaLabel,
    amountPaise: amount,
    rows: rows.map(([label, value]) => ({ label, value })),
    transactionId: id,
    completedAt,
    shareText: receiptShareText({
      brand: brandName,
      title: ariaLabel ?? title,
      amount,
      rows: shareRows,
      reference,
      completedAt,
    }),
  };
}

function rechargeReceiptContent(detail: Detail) {
  const receipt = detail.receipt;
  if (!receipt) return;
  const rows: Rows = [
    ["Recharge type", kindLabels[receipt.kind]],
    ["Operator", receipt.operatorName],
  ];
  if (receipt.circleName) rows.push(["Circle", receipt.circleName]);
  rows.push([receipt.kind === "dth" ? "Subscriber ID" : "Mobile number", receipt.number]);

  return content({
    id: detail.id,
    title: "Payment receipt",
    ariaLabel: "Recharge receipt",
    amount: receipt.amount,
    rows: [...rows, ["Operator reference", receipt.operatorRef]],
    shareRows: rows,
    reference: receipt.operatorRef,
    completedAt: receipt.completedAt,
  });
}

function bbpsReceiptContent(detail: Detail, categoryName?: string) {
  const receipt = detail.bbpsReceipt;
  if (!receipt) return;
  const rows: Rows = [
    ["Biller", receipt.billerName],
    ["Category", categoryName ?? fieldLabel(receipt.category)],
    ...Object.entries(receipt.params).map(([name, value]): [string, string] => [
      fieldLabel(name),
      value,
    ]),
  ];
  if (receipt.customerName) rows.push(["Customer", receipt.customerName]);
  if (receipt.card)
    rows.push(["Card", `${receipt.card.network.toUpperCase()} · ••••${receipt.card.last4}`]);
  if (receipt.billAmount !== undefined) rows.push(["Bill amount", amountLabel(receipt.billAmount)]);
  if (receipt.fee !== undefined) rows.push(["Convenience fee", amountLabel(receipt.fee)]);
  const displayRows = [...rows];
  if (receipt.payerDocumentMasked)
    displayRows.push(["Payer ID document", receipt.payerDocumentMasked]);
  if (receipt.billNumber) displayRows.push(["Bill number", receipt.billNumber]);
  displayRows.push(["BBPS reference", receipt.bbpsRef]);
  if (receipt.approvalRef) displayRows.push(["Approval reference", receipt.approvalRef]);

  return content({
    id: detail.id,
    title: "Payment receipt",
    ariaLabel: "Bill payment receipt",
    amount: receipt.amount,
    rows: displayRows,
    shareRows: rows,
    reference: receipt.bbpsRef,
    completedAt: receipt.completedAt,
  });
}

function dmtReceiptContent(detail: Detail) {
  const receipt = detail.dmtReceipt;
  if (!receipt) return;
  const transfer = receipt.kind === "transfer";
  const total = receipt.amount + receipt.fee;
  const title = transfer ? "Money transfer receipt" : "Account verification receipt";
  const rows: Rows = [
    ["Sender mobile", receipt.senderMobile],
    ["Beneficiary", receipt.beneficiaryName],
    ["Bank", receipt.bankName],
    ["Account number", receipt.accountNumber],
    ["IFSC", receipt.ifsc],
  ];
  if (receipt.mode) rows.push(["Mode", modeLabels[receipt.mode]]);
  rows.push(
    [transfer ? "Transfer amount" : "Verification amount", amountLabel(receipt.amount)],
    ["Fee", amountLabel(receipt.fee)],
    ["Total", amountLabel(total)],
    ["Bank reference", receipt.bankRef],
  );
  if (receipt.utr) rows.push(["UTR", receipt.utr]);

  return content({
    id: detail.id,
    title,
    ariaLabel: title,
    amount: total,
    rows,
    reference: receipt.bankRef,
    completedAt: receipt.completedAt,
  });
}

function aepsReceiptContent(detail: Detail) {
  const receipt = detail.aepsReceipt;
  if (!receipt) return;
  const title = `AePS ${kindLabels[receipt.kind].toLowerCase()} receipt`;
  const lastFour = receipt.aadhaarMasked.replace(/\D/g, "").slice(-4);
  const rows: Rows = [
    ["Bank", receipt.bankName],
    ["Customer mobile", receipt.customerMobile],
    ["Aadhaar", lastFour.length === 4 ? `XXXX XXXX ${lastFour}` : "XXXX XXXX XXXX"],
    ["RRN", receipt.rrn],
  ];
  if (receipt.balance !== undefined) rows.push(["Bank balance", amountLabel(receipt.balance)]);
  if (receipt.miniStatement?.length === 0) rows.push(["Mini statement", "No entries"]);
  receipt.miniStatement?.forEach(({ date, narration, direction, amount }, index) => {
    rows.push([
      `Statement entry ${index + 1}`,
      `${formatDate(date)} · ${narration} · ${direction === "credit" ? "Credit" : "Debit"} · ${amountLabel(amount)}`,
    ]);
  });

  return content({
    id: detail.id,
    title,
    amount: receipt.amount,
    rows,
    shareRows: rows.slice(0, 4),
    completedAt: receipt.completedAt,
  });
}

function settlementReceiptContent(detail: Detail) {
  const receipt = detail.settlementReceipt;
  if (!receipt) return;
  const title =
    receipt.kind === "payout" ? "Settlement payout receipt" : "Settlement verification receipt";
  const rows: Rows = [
    ["Account holder", receipt.verifiedName ?? receipt.holderName],
    ["Bank", receipt.bankName],
    ["Account number", receipt.accountNumber],
    ["IFSC", receipt.ifsc],
  ];
  if (receipt.mode) rows.push(["Mode", modeLabels[receipt.mode]]);
  if (receipt.kind === "payout") rows.push(["Payout amount", amountLabel(receipt.amount)]);
  rows.push(
    ["Fee", amountLabel(receipt.fee)],
    ["GST", amountLabel(receipt.gst)],
    ["Total", amountLabel(receipt.total)],
    ["Bank reference", receipt.bankRef],
  );
  if (receipt.utr) rows.push(["UTR", receipt.utr]);
  return content({
    id: detail.id,
    title,
    amount: receipt.total,
    rows,
    completedAt: receipt.completedAt,
  });
}

export const receiptContent = {
  settlement: settlementReceiptContent,
  recharge: rechargeReceiptContent,
  bbps: bbpsReceiptContent,
  bc: dmtReceiptContent,
  aeps: aepsReceiptContent,
};
