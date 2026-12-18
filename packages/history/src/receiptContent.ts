import type { HistoryMessages } from "./i18n";
import type { GetTransactionApiResponse } from "@rd/api-client";
import { brandName, formatDate, receiptShareText, type ReceiptDialogProps } from "@rd/ui";
import { amountLabel, fieldLabel, kindLabels, modeLabels } from "./labels";

type Detail = GetTransactionApiResponse;
type Rows = [string, string][];
type Content = Omit<ReceiptDialogProps, "open" | "onClose">;

function content({
  id,
  title,
  amount,
  rows,
  completedAt,
  labels,
  shareRows = rows,
  reference,
}: {
  id: string;
  title: string;
  amount: number;
  rows: Rows;
  completedAt: string;
  labels: HistoryMessages;
  shareRows?: Rows;
  reference?: string;
}): Content {
  return {
    amountPaise: amount,
    rows: rows.map(([label, value]) => ({ label, value })),
    transactionId: id,
    completedAt,
    shareText: receiptShareText({
      brand: brandName,
      title,
      amount,
      rows: shareRows,
      reference,
      completedAt,
      labels,
    }),
  };
}

function rechargeReceiptContent(detail: Detail, msg: HistoryMessages) {
  const receipt = detail.receipt;
  if (!receipt) return;
  const rows: Rows = [
    [msg.rechargeType, kindLabels(msg)[receipt.kind]],
    [msg.operator, receipt.operatorName],
  ];
  if (receipt.circleName) rows.push([msg.circle, receipt.circleName]);
  rows.push([receipt.kind === "dth" ? msg.subscriberId : msg.mobileNumber, receipt.number]);

  return content({
    id: detail.id,
    title: msg.paymentReceipt,
    labels: msg,
    amount: receipt.amount,
    rows:
      receipt.operatorRef === detail.id
        ? rows
        : [...rows, [msg.operatorReference, receipt.operatorRef]],
    shareRows: rows,
    reference: receipt.operatorRef,
    completedAt: receipt.completedAt,
  });
}

function bbpsReceiptContent(detail: Detail, msg: HistoryMessages, categoryName?: string) {
  const receipt = detail.bbpsReceipt;
  if (!receipt) return;
  const rows: Rows = [
    [msg.biller, receipt.billerName],
    [msg.category, categoryName ?? fieldLabel(receipt.category)],
    ...Object.entries(receipt.params).map(([name, value]): [string, string] => [
      fieldLabel(name),
      value,
    ]),
  ];
  if (receipt.customerName) rows.push([msg.customer, receipt.customerName]);
  if (receipt.card)
    rows.push([msg.card, `${receipt.card.network.toUpperCase()} · ••••${receipt.card.last4}`]);
  if (receipt.billAmount !== undefined)
    rows.push([msg.billAmount, amountLabel(receipt.billAmount)]);
  if (receipt.fee) rows.push([msg.convenienceFee, amountLabel(receipt.fee)]);
  const displayRows = [...rows];
  if (receipt.billNumber) displayRows.push([msg.billNumber, receipt.billNumber]);
  if (receipt.bbpsRef !== detail.id) displayRows.push([msg.bbpsReference, receipt.bbpsRef]);
  if (
    receipt.approvalRef &&
    receipt.approvalRef !== receipt.bbpsRef &&
    receipt.approvalRef !== detail.id
  )
    displayRows.push([msg.approvalReference, receipt.approvalRef]);

  return content({
    id: detail.id,
    title: msg.paymentReceipt,
    labels: msg,
    amount: receipt.amount,
    rows: displayRows,
    shareRows: rows,
    reference: receipt.bbpsRef,
    completedAt: receipt.completedAt,
  });
}

function dmtReceiptContent(detail: Detail, msg: HistoryMessages) {
  const receipt = detail.dmtReceipt;
  if (!receipt) return;
  const transfer = receipt.kind === "transfer";
  const total = receipt.amount + receipt.fee;
  const rows: Rows = [
    [msg.senderMobile, receipt.senderMobile],
    [msg.beneficiary, receipt.beneficiaryName],
    [msg.bank, receipt.bankName],
    [msg.accountNumber, receipt.accountNumber],
    [msg.ifsc, receipt.ifsc],
  ];
  if (receipt.mode) rows.push([msg.mode, modeLabels(msg)[receipt.mode]]);
  rows.push(
    [transfer ? msg.transferAmount : msg.verificationAmount, amountLabel(receipt.amount)],
    ...(receipt.fee ? [[msg.fee, amountLabel(receipt.fee)] as [string, string]] : []),
    [msg.total, amountLabel(total)],
  );
  if (receipt.bankRef !== receipt.utr && receipt.bankRef !== detail.id)
    rows.push([msg.bankReference, receipt.bankRef]);
  if (receipt.utr && receipt.utr !== detail.id) rows.push([msg.utr, receipt.utr]);

  return content({
    id: detail.id,
    title: msg.paymentReceipt,
    labels: msg,
    amount: total,
    rows,
    completedAt: receipt.completedAt,
  });
}

function aepsReceiptContent(detail: Detail, msg: HistoryMessages) {
  const receipt = detail.aepsReceipt;
  if (!receipt) return;
  const rows: Rows = [
    [msg.bank, receipt.bankName],
    [msg.customerMobile, receipt.customerMobile],
  ];
  if (receipt.rrn !== detail.id) rows.push([msg.rrn, receipt.rrn]);
  const shareRows = [...rows];
  if (receipt.balance !== undefined) rows.push([msg.bankBalance, amountLabel(receipt.balance)]);
  if (receipt.miniStatement?.length === 0) rows.push([msg.miniStatement, msg.noEntries]);
  receipt.miniStatement?.forEach(({ date, narration, direction, amount }, index) => {
    rows.push([
      msg.statementEntry(index + 1),
      `${formatDate(date)} · ${narration} · ${direction === "credit" ? msg.credit : msg.debit} · ${amountLabel(amount)}`,
    ]);
  });

  return content({
    id: detail.id,
    title: msg.paymentReceipt,
    labels: msg,
    amount: receipt.amount,
    rows,
    shareRows,
    completedAt: receipt.completedAt,
  });
}

function settlementReceiptContent(detail: Detail, msg: HistoryMessages) {
  const receipt = detail.settlementReceipt;
  if (!receipt) return;
  const rows: Rows = [
    [msg.accountHolder, receipt.verifiedName ?? receipt.holderName],
    [msg.bank, receipt.bankName],
    [msg.accountNumber, receipt.accountNumber],
    [msg.ifsc, receipt.ifsc],
  ];
  if (receipt.mode) rows.push([msg.mode, modeLabels(msg)[receipt.mode]]);
  if (receipt.kind === "payout") rows.push([msg.payoutAmount, amountLabel(receipt.amount)]);
  rows.push(
    ...(receipt.fee ? [[msg.fee, amountLabel(receipt.fee)] as [string, string]] : []),
    ...(receipt.gst ? [[msg.gst, amountLabel(receipt.gst)] as [string, string]] : []),
    [msg.total, amountLabel(receipt.total)],
  );
  if (receipt.bankRef !== receipt.utr && receipt.bankRef !== detail.id)
    rows.push([msg.bankReference, receipt.bankRef]);
  if (receipt.utr && receipt.utr !== detail.id) rows.push([msg.utr, receipt.utr]);
  return content({
    id: detail.id,
    title: msg.paymentReceipt,
    labels: msg,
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
