import { lazyMessages, useLanguage } from "./language";

export const english = {
  agentCode: "Agent code",
  mobile: "Mobile",
  app: "App",
  build: "Build",
  ref: "Ref",
  hours: "Support hours",
  details: "Details",
  copySupportDetails: "Copy support details",
  copy: "Copy",
  copied: "Copied",
  copiedToClipboard: "Copied to clipboard",
  copyFailed: "Could not copy to clipboard",
  quickAmounts: "Quick amounts",
  paymentReceipt: "Payment receipt",
  successful: "Successful",
  retry: "Retry",
  retryIn: (seconds: number) => `Try again in ${seconds} s`,
  close: "Close",
  show: "Show",
  hide: "Hide",
  showField: (label: string) => `Show ${label}`,
  hideField: (label: string) => `Hide ${label}`,
};

const messages = lazyMessages(english, async () => (await import("./messages.hi")).hindi, "ui");

export function useUiMessages() {
  return messages.use(useLanguage().language);
}

export function usePaymentReceiptTitle() {
  return useUiMessages().paymentReceipt;
}
