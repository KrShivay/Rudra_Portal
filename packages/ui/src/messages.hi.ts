import type { english } from "./messages";

export const hindi: typeof english = {
  agentCode: "एजेंट कोड",
  mobile: "मोबाइल",
  app: "ऐप",
  build: "बिल्ड",
  ref: "संदर्भ",
  details: "विवरण",
  copySupportDetails: "सहायता विवरण कॉपी करें",
  copy: "कॉपी करें",
  copied: "कॉपी किया गया",
  copiedToClipboard: "क्लिपबोर्ड पर कॉपी किया गया",
  copyFailed: "क्लिपबोर्ड पर कॉपी नहीं हो सका",
  quickAmounts: "सुझाई गई राशियाँ",
  paymentReceipt: "भुगतान रसीद",
  successful: "सफल",
  retry: "फिर कोशिश करें",
  retryIn: (seconds) => `${seconds} सेकंड में फिर कोशिश करें`,
  close: "बंद करें",
};
