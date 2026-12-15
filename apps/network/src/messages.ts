export const networkMessages = {
  en: {
    recipientRequired: "Select a network agent.",
    identifierRequired: "Enter agent ID or mobile number.",
    identifierInvalid: "Enter a valid agent ID or 10-digit mobile number.",
    agentInactive: "This agent is inactive.",
    amountRequired: "Enter transfer amount.",
    amountMin: "Enter at least ₹1, with up to two decimal places.",
    tpinInvalid: "Enter your six-digit TPIN.",
  },
  hi: {
    recipientRequired: "नेटवर्क एजेंट चुनें।",
    identifierRequired: "एजेंट आईडी या मोबाइल नंबर दर्ज करें।",
    identifierInvalid: "मान्य एजेंट आईडी या 10 अंकों का मोबाइल नंबर दर्ज करें।",
    agentInactive: "यह एजेंट निष्क्रिय है।",
    amountRequired: "ट्रांसफर राशि दर्ज करें।",
    amountMin: "कम से कम ₹1 दर्ज करें (अधिकतम दो दशमलव)।",
    tpinInvalid: "अपना छह अंकों का TPIN दर्ज करें।",
  },
} as const;
