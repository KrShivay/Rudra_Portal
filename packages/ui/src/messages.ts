import { lazyMessages, useLanguage } from "./language";

export const english = {
  agentCode: "Agent code",
  mobile: "Mobile",
  app: "App",
  build: "Build",
  ref: "Ref",
  details: "Details",
  copySupportDetails: "Copy support details",
  copy: "Copy",
  copied: "Copied",
  copiedToClipboard: "Copied to clipboard",
  copyFailed: "Could not copy to clipboard",
  quickAmounts: "Quick amounts",
  paymentReceipt: "Payment receipt",
};

const messages = lazyMessages(english, async () => (await import("./messages.hi")).hindi);

export function useUiMessages() {
  return messages.use(useLanguage().language);
}

export function usePaymentReceiptTitle() {
  return useUiMessages().paymentReceipt;
}
