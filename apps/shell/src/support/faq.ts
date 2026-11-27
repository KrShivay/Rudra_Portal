type FaqSection = {
  readonly service: string;
  readonly entries: readonly { question: string; answer: string }[];
};

// Adapted from the legacy wallet, recharge, send-money and security FAQs for the agent portal.
export const supportFaq: readonly FaqSection[] = [
  {
    service: "Wallet top-up",
    entries: [
      {
        question: "How do I add money to my wallet?",
        answer:
          "Open Wallet top-up and submit a request with your deposit details. Follow its status in your requests, then check your wallet statement for the credit.",
      },
      {
        question: "What if the deposit has been debited?",
        answer:
          "Check your request and statement before submitting again. If you need help, include the deposit reference and date in your complaint.",
      },
    ],
  },
  {
    service: "Recharge",
    entries: [
      {
        question: "How do I check a mobile or DTH recharge?",
        answer:
          "Confirm the number, operator and amount before authorizing a recharge. Use the service’s Today tab or Reports to check its status and find the transaction reference.",
      },
    ],
  },
  {
    service: "Bill payments",
    entries: [
      {
        question: "What if a bill payment is still pending?",
        answer:
          "Check the transaction in Reports before paying the bill again. Keep the transaction reference so support can check the payment if the status does not update.",
      },
    ],
  },
  {
    service: "Money transfer",
    entries: [
      {
        question: "What should I check before sending money?",
        answer:
          "Confirm the beneficiary’s bank account and the amount before authorizing the transfer. Check Reports for the status and use the transaction reference if you contact support.",
      },
    ],
  },
  {
    service: "Settlement",
    entries: [
      {
        question: "What if my settlement has not reached my bank?",
        answer:
          "Check the settlement status and bank reference in Reports before starting another settlement. If you contact support, include the portal transaction reference.",
      },
    ],
  },
  {
    service: "AePS",
    entries: [
      {
        question: "What if a withdrawal was debited and cash was not paid?",
        answer:
          "Check the withdrawal in Reports first. If you contact support, give the transaction reference and date. Leave Aadhaar numbers and fingerprint data out of your complaint.",
      },
    ],
  },
  {
    service: "Account security",
    entries: [
      {
        question: "What should I do if I suspect unauthorized activity?",
        answer:
          "Contact support promptly and keep any relevant transaction references. Keep your password, PIN, TPIN and one-time codes private.",
      },
    ],
  },
];
