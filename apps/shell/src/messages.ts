import type { Language } from "@rd/ui";

export const languageSwitchMessages = {
  label: { en: "Language", hi: "भाषा" },
  en: "English",
  hi: "हिंदी",
  short: { en: "EN", hi: "HI" },
} as const;

const chromeHindi: Readonly<Record<string, string>> = {
  Home: "होम",
  Reports: "रिपोर्ट",
  Statement: "स्टेटमेंट",
  Services: "सेवाएँ",
  Settlement: "सेटलमेंट",
  Account: "खाता",
  Profile: "प्रोफ़ाइल",
  Overview: "अवलोकन",
  Security: "सुरक्षा",
  Search: "खोजें",
  Navigation: "नेविगेशन",
  "Main navigation": "मुख्य नेविगेशन",
  "Bottom navigation": "नीचे का नेविगेशन",
  "Open navigation": "नेविगेशन खोलें",
  "Close navigation": "नेविगेशन बंद करें",
  "Send and collect": "भेजें और कलेक्शन करें",
  Cash: "नकद",
  "Bills and recharge": "बिल और रीचार्ज",
  "Cards, loans, cover": "कार्ड, लोन और बीमा",
  Other: "अन्य",
  "Wallet top-up": "वॉलेट टॉप-अप",
  "Loading balance": "बैलेंस लोड हो रहा है",
  "Balance unavailable": "बैलेंस उपलब्ध नहीं है",
  "Show balance": "बैलेंस दिखाएँ",
  "Hide balance": "बैलेंस छिपाएँ",
  "Refresh balance": "बैलेंस रीफ़्रेश करें",
  Held: "होल्ड पर",
  "Sign out": "साइन आउट करें",
  "Not enabled for your account": "आपके खाते के लिए चालू नहीं है",
  "Ask your distributor or support to enable it.":
    "इसे चालू कराने के लिए अपने डिस्ट्रीब्यूटर या सपोर्ट से कहें।",
  "Help & support": "सहायता और सपोर्ट",
};

export function chromeText(english: string, language: Language) {
  return language === "hi" && Object.hasOwn(chromeHindi, english) ? chromeHindi[english] : english;
}

export const shellMessages = {
  en: {
    subjectRequired: "Enter at least 3 characters.",
    descriptionRequired: "Enter at least 10 characters.",
    mobileRequired: "Enter your 10-digit mobile number.",
    passwordRequired: "Enter your password.",
    captchaRequired: "Enter the answer shown above.",
    currentPasswordRequired: "Enter your current password.",
    newPasswordRequired: "Enter a new password with at least 12 characters.",
    pinRequired: "Enter a 6-digit PIN.",
    tpinRequired: "Enter a 6-digit TPIN.",
    codeMismatch: "Enter the same code in both fields.",
    errorTitle: "This page could not load",
    errorRetry: "Try again",
    errorReference: "Reference",
    remoteError: "This service could not load. Try again in a moment.",
  },
  hi: {
    subjectRequired: "कम से कम 3 अक्षरों का विषय दर्ज करें।",
    descriptionRequired: "कम से कम 10 अक्षरों का विवरण दर्ज करें।",
    mobileRequired: "अपना 10 अंकों का मोबाइल नंबर दर्ज करें।",
    passwordRequired: "अपना पासवर्ड दर्ज करें।",
    captchaRequired: "ऊपर दिखाया गया उत्तर दर्ज करें।",
    currentPasswordRequired: "अपना वर्तमान पासवर्ड दर्ज करें।",
    newPasswordRequired: "कम से कम 12 अक्षरों का नया पासवर्ड दर्ज करें।",
    pinRequired: "6 अंकों का PIN दर्ज करें।",
    tpinRequired: "6 अंकों का TPIN दर्ज करें।",
    codeMismatch: "दोनों फ़ील्ड में एक ही कोड दर्ज करें।",
    errorTitle: "यह पेज लोड नहीं हो सका",
    errorRetry: "फिर कोशिश करें",
    errorReference: "संदर्भ",
    remoteError: "यह सेवा लोड नहीं हो सकी। कुछ देर बाद फिर कोशिश करें।",
  },
} as const;
