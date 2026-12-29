import { lazyMessages, useLanguage } from "./language";

export const english = {
  agentCode: "Agent code",
  mobile: "Mobile",
  app: "App",
  build: "Build",
  ref: "Ref",
  hours: "Support hours",
  dateTime: "Date and time",
  showDetails: "Show details",
  hideDetails: "Hide details",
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
  resendOtp: "Resend OTP",
  resendIn: (time: string) => `Resend in ${time}`,
  otpLimitReached: "No more codes can be sent",
  close: "Close",
  pasteBlocked: "Paste is off for passwords. Please type it.",
  passwordHintUnmet: "Not there yet: it needs 8–20 characters with a letter and a digit.",
  passwordHintShort: "Meets the rule. Longer is harder to guess; common passwords are refused.",
  passwordHintLong: "Meets the rule. Avoid names and dates; common passwords are still refused.",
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
