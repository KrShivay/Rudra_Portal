export const aepsMessages = {
  en: {
    amountRange: (min: string, max: string, step: string) =>
      `Enter an amount from ${min} to ${max} in steps of ${step}.`,
    amountLimits: (min: string, max: string, step: string) =>
      `${min} to ${max} in steps of ${step}`,
    limitsLoading: "Loading bank limits…",
    limitsUnavailable: "Bank limits unavailable",
    retry: "Retry",
    cashDeposit: "Cash deposit",
    walletDebit: (amount: string) => `Wallet debit: ${amount}`,
    deposited: (amount: string) => `${amount} debited from your wallet.`,
    sendOtp: "Send customer OTP",
    verifyOtp: "Verify customer OTP",
    otp: "Customer SMS OTP",
    otpRequired: "Enter the six-digit customer OTP.",
    agentCapture: "Agent fingerprint for this transaction",
    ekyc: "Agent eKYC fingerprint",
    customerCapture: "Customer fingerprint",
    expired: "This AePS request expired. Go back and start again.",
    upiHandoff: "Collect via UPI QR",

    bankRequired: "Choose the customer's bank.",
    mobileRequired: "Enter the 10-digit customer mobile number.",
    amountInvalid: "Enter an amount greater than ₹0 with up to two decimal places.",
    consentRequired: "Consent is required to continue.",
  },
  hi: {
    amountRange: (min: string, max: string, step: string) =>
      `${min} से ${max} तक ${step} के गुणज में राशि दर्ज करें।`,
    amountLimits: (min: string, max: string, step: string) =>
      `${min} से ${max} तक, ${step} के गुणज में`,
    limitsLoading: "बैंक की सीमाएँ लोड हो रही हैं…",
    limitsUnavailable: "बैंक की सीमाएँ उपलब्ध नहीं हैं",
    retry: "फिर कोशिश करें",
    cashDeposit: "नकद जमा",
    walletDebit: (amount: string) => `वॉलेट से कटौती: ${amount}`,
    deposited: (amount: string) => `वॉलेट से ${amount} काटे गए।`,
    sendOtp: "ग्राहक OTP भेजें",
    verifyOtp: "ग्राहक OTP सत्यापित करें",
    otp: "ग्राहक का SMS OTP",
    otpRequired: "ग्राहक का छह अंकों का OTP दर्ज करें।",
    agentCapture: "इस लेनदेन के लिए एजेंट का फ़िंगरप्रिंट",
    ekyc: "एजेंट ई-केवाईसी फ़िंगरप्रिंट",
    customerCapture: "ग्राहक का फ़िंगरप्रिंट",
    expired: "इस AePS अनुरोध की समय सीमा समाप्त हो गई। वापस जाकर फिर शुरू करें।",
    upiHandoff: "UPI QR से कलेक्शन करें",

    bankRequired: "ग्राहक का बैंक चुनें।",
    mobileRequired: "ग्राहक का 10 अंकों का मोबाइल नंबर दर्ज करें।",
    amountInvalid: "₹0 से अधिक की राशि दर्ज करें (अधिकतम दो दशमलव)।",
    consentRequired: "आगे बढ़ने के लिए सहमति आवश्यक है।",
  },
} as const;
