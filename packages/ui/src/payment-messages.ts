import { useLanguage } from "./language";
import { useUiMessages } from "./messages";
import { paymentHindi } from "./payment-messages.hi";

// Keep payment-only copy out of bundles that use only the shared outcome dialog.
export const paymentEnglish = {
  confirmTpin: "Confirm with TPIN",
  tpin: "TPIN",
  tpinAttempts: (count: number) => `${count} ${count === 1 ? "attempt" : "attempts"} left.`,
  tpinHelp: "Enter your 6-digit transaction PIN.",
  cancel: "Cancel",
  sending: "Sending…",
  confirm: "Confirm",
  print: "Print",
  shareOnWhatsApp: "Share on WhatsApp",
  amount: "Amount",
  reference: "Reference",
  completed: "Completed",
  transactionId: "Transaction ID",
  viewReceipt: "View receipt",
  newTransaction: "New transaction",
  checkStatus: "Check status",
  collectedFromCustomer: "Collected from customer",
  collectFromCustomer: "Collect from customer",
  shareTo: "To",
  receiptTo: "to",
  tellCustomer: "Tell the customer",
  paymentStillProcessing: "The payment is still processing. Check Today before trying again.",
  statusCheckFailed: "Couldn't get the latest status. Check again before retrying.",
  statusCheckFailedToday:
    "Couldn't get the latest status. The payment may have gone through — check Today before trying again.",
};

export function useUiPaymentMessages() {
  const { language } = useLanguage();
  const msg = useUiMessages();
  return { ...msg, ...(language === "hi" ? paymentHindi : paymentEnglish) };
}
