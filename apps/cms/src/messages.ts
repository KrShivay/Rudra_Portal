export const cmsMessages = {
  en: {
    billerRequired: "Select a biller.",
    fieldRequired: "This field is required.",
    fieldFormat: (length: string | number, format: "digits" | "alphanumeric" | "mobile") =>
      `Enter ${length} ${
        format === "digits"
          ? "digits"
          : format === "alphanumeric"
            ? "letters or digits"
            : "digits, starting with 6–9"
      }.`,
    amountRequired: "Enter collection amount.",
    amountRange: (min: string, max: string) => `Enter an amount from ${min} to ${max}.`,
    tpinInvalid: "Enter your six-digit TPIN.",
  },
  hi: {
    billerRequired: "बिलर चुनें।",
    fieldRequired: "यह फ़ील्ड आवश्यक है।",
    fieldFormat: (length: string | number, format: "digits" | "alphanumeric" | "mobile") =>
      `${length} ${
        format === "digits"
          ? "अंक"
          : format === "alphanumeric"
            ? "अक्षर या अंक"
            : "अंक (6–9 से शुरू)"
      } दर्ज करें।`,
    amountRequired: "कलेक्शन राशि दर्ज करें।",
    amountRange: (min: string, max: string) => `${min} से ${max} के बीच राशि दर्ज करें।`,
    tpinInvalid: "अपना छह अंकों का TPIN दर्ज करें।",
  },
} as const;
