import type { paymentEnglish } from "./payment-messages";

export const paymentHindi: typeof paymentEnglish = {
  confirmTpin: "टीपिन से पुष्टि करें",
  tpin: "टीपिन",
  tpinAttempts: (count) => (count === 1 ? `${count} प्रयास बाकी है।` : `${count} प्रयास बाकी हैं।`),
  tpinHelp: "अपना 6 अंकों का लेन-देन पिन दर्ज करें।",
  cancel: "रद्द करें",
  sending: "भेज रहे हैं…",
  confirm: "पुष्टि करें",
  print: "प्रिंट करें",
  shareOnWhatsApp: "WhatsApp पर शेयर करें",
  amount: "राशि",
  reference: "संदर्भ",
  completed: "पूरा हुआ",
  transactionId: "लेन-देन आईडी",
  viewReceipt: "रसीद देखें",
  newTransaction: "नया लेन-देन",
  checkStatus: "स्थिति जाँचें",
  collectedFromCustomer: "ग्राहक से प्राप्त राशि",
  collectFromCustomer: "ग्राहक से राशि लें",
  shareTo: "प्राप्तकर्ता",
  receiptTo: "प्राप्तकर्ता",
  tellCustomer: "ग्राहक को बताएं",
  paymentStillProcessing: "भुगतान अभी जारी है। दोबारा कोशिश करने से पहले आज का टैब देखें।",
  statusCheckFailed: "ताज़ा स्थिति नहीं मिल सकी। दोबारा कोशिश करने से पहले स्थिति जाँचें।",
  statusCheckFailedToday:
    "ताज़ा स्थिति नहीं मिल सकी। भुगतान हो सकता है पूरा हो गया हो — दोबारा कोशिश करने से पहले आज का टैब देखें।",
};
