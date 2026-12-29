import { validationMessages } from "@rd/server-kit/validation-fields";
import type { CoreErrorCode } from "../../core/contract/schemas.js";
import { appDeviceRevocationMessages } from "./app-device.js";

export type MessageLanguage = "en" | "hi";

export const bbpsCategoryNames: ReadonlyMap<string, Record<MessageLanguage, string>> = new Map([
  ["electricity", { en: "Electricity", hi: "बिजली" }],
  ["water", { en: "Water", hi: "पानी" }],
  ["gas", { en: "Gas", hi: "गैस" }],
  ["broadband", { en: "Broadband", hi: "ब्रॉडबैंड" }],
  ["credit_card", { en: "Credit card", hi: "क्रेडिट कार्ड" }],
]);

const schemaMessages = {
  ...validationMessages,
  FIELD_TOO_SHORT: { en: "Enter a longer value", hi: "थोड़ी लंबी जानकारी डालें" },
  FIELD_TOO_LONG: { en: "Enter a shorter value", hi: "थोड़ी छोटी जानकारी डालें" },
  FIELD_LENGTH: { en: "Check the required length", hi: "ज़रूरी लंबाई जाँचें" },
  FIELD_PATTERN: { en: "Match the requested format", hi: "बताए गए फ़ॉर्मैट में जानकारी डालें" },
  FIELD_OUT_OF_RANGE: {
    en: "Enter a value within the allowed range",
    hi: "तय सीमा के भीतर जानकारी डालें",
  },
};

export const messages = {
  REGISTRATION_NOT_FOUND: {
    en: "Registration option unavailable.",
    hi: "पंजीकरण का विकल्प उपलब्ध नहीं है।",
  },
  REGISTRATION_STEP_STALE: {
    en: "This step changed. Reopen the registration to continue.",
    hi: "यह चरण बदल गया है। जारी रखने के लिए पंजीकरण फिर खोलें।",
  },
  REGISTRATION_RETRY_REFUSED: {
    en: "This registration cannot be retried.",
    hi: "इस पंजीकरण के लिए दोबारा प्रयास नहीं किया जा सकता।",
  },
  REGISTRATION_OTP_COOLDOWN: {
    en: "Wait before requesting another OTP.",
    hi: "दूसरा ओटीपी माँगने से पहले प्रतीक्षा करें।",
  },
  REGISTRATION_OTP_EXPIRED: {
    en: "The OTP expired. Request a new one.",
    hi: "ओटीपी की समय सीमा समाप्त हो गई है। नया ओटीपी माँगें।",
  },
  REGISTRATION_OTP_INVALID: { en: "Enter the correct OTP.", hi: "सही ओटीपी दर्ज करें।" },
  REGISTRATION_INPUT_INVALID: {
    en: "Check the registration details and try again.",
    hi: "पंजीकरण का विवरण जाँचें और दोबारा प्रयास करें।",
  },
  REGISTRATION_FORM_INVALID: {
    en: "Check the highlighted registration fields.",
    hi: "चिह्नित पंजीकरण फ़ील्ड जाँचें।",
  },
  REGISTRATION_FIELD_REQUIRED: { en: "This field is required.", hi: "यह फ़ील्ड ज़रूरी है।" },
  REGISTRATION_FIELD_UNKNOWN: {
    en: "Submit only the fields shown in this step.",
    hi: "केवल इस चरण में दिखाए गए फ़ील्ड भरें।",
  },
  REGISTRATION_FIELD_VALUE_INVALID: { en: "Enter a valid value.", hi: "सही मान दर्ज करें।" },
  REGISTRATION_EXAMPLE_BANK: { en: "Example bank", hi: "उदाहरण बैंक" },
  REGISTRATION_BUSINESS_DETAILS: { en: "Business details", hi: "व्यवसाय का विवरण" },
  REGISTRATION_RD_MISSING: {
    en: "Connect your registered device and try again.",
    hi: "अपना पंजीकृत डिवाइस कनेक्ट करें और दोबारा प्रयास करें।",
  },
  REGISTRATION_CAPTURE_FAILED: {
    en: "Biometric capture failed. Try again.",
    hi: "बायोमेट्रिक कैप्चर विफल रहा। दोबारा प्रयास करें।",
  },
  REGISTRATION_REJECTED: {
    en: "The registration was rejected.",
    hi: "पंजीकरण अस्वीकार कर दिया गया।",
  },
  REGISTRATION_REQUIRED: {
    en: "Complete the required registration.",
    hi: "ज़रूरी पंजीकरण पूरा करें।",
  },

  DEVICE_DISPATCH_FORBIDDEN: {
    en: "Only distributors can dispatch devices.",
    hi: "केवल वितरक डिवाइस भेज सकते हैं।",
  },
  DEVICE_DISPATCH_RECIPIENT_NOT_FOUND: {
    en: "No active sub-agent was found for these details.",
    hi: "इन विवरणों से कोई सक्रिय उप-एजेंट नहीं मिला।",
  },
  DEVICE_DISPATCH_ORDER_NOT_FOUND: {
    en: "The purchased order is unavailable for dispatch.",
    hi: "यह खरीदा हुआ ऑर्डर भेजने के लिए उपलब्ध नहीं है।",
  },
  DEVICE_DISPATCH_QUANTITY_UNAVAILABLE: {
    en: "The order has fewer devices available. Check the remaining quantity.",
    hi: "ऑर्डर में कम डिवाइस उपलब्ध हैं। बाकी संख्या देखें।",
  },
  FIELD_DEVICE_DISPATCH_QUANTITY_AVAILABLE: {
    en: "Enter a quantity within the remaining stock.",
    hi: "बाकी स्टॉक के भीतर संख्या डालें।",
  },
  DEVICE_DISPATCH_NOT_FOUND: { en: "Dispatch receipt not found.", hi: "डिस्पैच रसीद नहीं मिली।" },
  DEVICE_DISPATCH_CREATED: { en: "Device dispatch recorded.", hi: "डिवाइस डिस्पैच दर्ज हो गया।" },
  DEVICE_DISPATCH_PENDING: {
    en: "Dispatch confirmation is pending. Check the status before retrying.",
    hi: "डिस्पैच की पुष्टि बाकी है। दोबारा कोशिश करने से पहले स्थिति देखें।",
  },
  AEPS_INTENT_REQUIRED: {
    en: "Start a new AePS transaction.",
    hi: "नया AePS लेन-देन शुरू करें।",
  },
  AEPS_EKYC_REQUIRED: {
    en: "Complete agent eKYC to continue.",
    hi: "आगे बढ़ने के लिए एजेंट eKYC पूरी करें।",
  },
  AEPS_OTP_REQUIRED: {
    en: "Verify the customer's SMS OTP to continue.",
    hi: "आगे बढ़ने के लिए ग्राहक का SMS OTP सत्यापित करें।",
  },
  AEPS_AGENT_CAPTURE_REQUIRED: {
    en: "Capture the agent's fingerprint for this transaction.",
    hi: "इस लेन-देन के लिए एजेंट का फ़िंगरप्रिंट कैप्चर करें।",
  },
  FIELD_CUSTOMER_MOBILE: {
    en: "Enter a valid 10-digit customer mobile number.",
    hi: "ग्राहक का मान्य 10 अंकों वाला मोबाइल नंबर दर्ज करें।",
  },
  PG_PINCODE_NOT_FOUND: {
    en: "Enter a postal code in the directory.",
    hi: "निर्देशिका में मौजूद पिन कोड दर्ज करें।",
  },
  PG_IMPS_AGE: {
    en: "Enter a date of birth for an age from 18 to 120.",
    hi: "18 से 120 वर्ष की आयु के लिए जन्मतिथि दर्ज करें।",
  },
  PG_RECIPIENT_INVALID: {
    en: "This agent is unavailable for the transfer.",
    hi: "यह एजेंट ट्रांसफर के लिए उपलब्ध नहीं है।",
  },
  PG_SELF_TRANSFER: { en: "Choose another agent.", hi: "दूसरा एजेंट चुनें।" },
  PG_CUSTOM_CHARGE_INVALID: {
    en: "Reduce the custom charge to leave a positive amount.",
    hi: "कस्टम शुल्क कम करें ताकि राशि शून्य से अधिक रहे।",
  },
  PG_ORIGINAL_TRANSFER_INVALID: {
    en: "Choose a push transfer you made to this agent.",
    hi: "इस एजेंट को किया गया अपना पुश ट्रांसफर चुनें।",
  },
  PG_IMPS_SENDER_REGISTERED: { en: "Registration complete.", hi: "पंजीकरण पूरा हुआ।" },
  PG_IMPS_BENEFICIARY_REMOVED: { en: "Beneficiary removed.", hi: "लाभार्थी हटाया गया।" },
  PG_IMPS_TRANSFER_SUCCESS: { en: "IMPS transfer successful.", hi: "IMPS ट्रांसफर सफल रहा।" },
  PG_WALLET_TRANSFER_SUCCESS: {
    en: "PG wallet transfer successful.",
    hi: "PG वॉलेट ट्रांसफर सफल रहा।",
  },
  FIELD_PG_SERVICE: { en: "Choose a PG transfer service.", hi: "PG ट्रांसफर सेवा चुनें।" },
  PG_BILLER_NOT_FOUND: {
    en: "Choose a valid credit card biller.",
    hi: "सही क्रेडिट कार्ड बिलर चुनें।",
  },
  PG_BILL_FETCH_INVALID: {
    en: "The card or mobile number changed after the bill was fetched. Fetch the bill again.",
    hi: "बिल प्राप्त करने के बाद कार्ड या मोबाइल नंबर बदल गया है। बिल दोबारा प्राप्त करें।",
  },
  PG_BILL_FETCH_EXPIRED: {
    en: "The fetched bill has expired. Fetch the bill again.",
    hi: "प्राप्त किए गए बिल की समय सीमा खत्म हो गई है। बिल दोबारा प्राप्त करें।",
  },
  FIELD_PG_BILLER: {
    en: "Choose a credit card biller or Other.",
    hi: "क्रेडिट कार्ड बिलर या अन्य चुनें।",
  },
  FIELD_PG_FETCH_REF: {
    en: "Fetch the credit card bill again before continuing.",
    hi: "आगे बढ़ने से पहले क्रेडिट कार्ड बिल दोबारा प्राप्त करें।",
  },
  FIELD_PG_FIRST_NAME: {
    en: "Enter a first name with at least two letters.",
    hi: "कम से कम दो अक्षरों वाला पहला नाम दर्ज करें।",
  },
  FIELD_PG_LAST_NAME: {
    en: "Enter a different last name with at least two letters.",
    hi: "कम से कम दो अक्षरों वाला अलग उपनाम दर्ज करें।",
  },
  FIELD_PG_DOB: {
    en: "Enter a date of birth for an age from 18 to 120.",
    hi: "18 से 120 वर्ष की आयु के लिए जन्मतिथि दर्ज करें।",
  },
  FIELD_PG_GENDER: { en: "Choose a gender.", hi: "लिंग चुनें।" },
  FIELD_PG_PINCODE: { en: "Enter a six-digit PIN code.", hi: "छह अंकों का पिन कोड दर्ज करें।" },
  FIELD_PG_STATE: { en: "Enter a state.", hi: "राज्य दर्ज करें।" },
  FIELD_PG_ADDRESS: { en: "Enter a valid address.", hi: "मान्य पता दर्ज करें।" },
  FIELD_PG_DISTRICT: { en: "Enter a district.", hi: "ज़िला दर्ज करें।" },
  FIELD_PG_CITY: { en: "Enter a city.", hi: "शहर दर्ज करें।" },
  FIELD_PG_DOCUMENT: { en: "Choose Aadhaar or Voter ID.", hi: "आधार या मतदाता पहचान पत्र चुनें।" },
  FIELD_PG_DOCUMENT_NUMBER: {
    en: "Enter a 12-digit Aadhaar or a 10–15 character Voter ID.",
    hi: "12 अंकों का आधार या 10–15 वर्णों की मतदाता पहचान संख्या दर्ज करें।",
  },
  FIELD_PG_NICKNAME: {
    en: "Enter a nickname of up to 50 characters.",
    hi: "50 वर्णों तक का छोटा नाम दर्ज करें।",
  },
  FIELD_PG_CREDIT_MODE: {
    en: "Choose a payment mode enabled for this bank.",
    hi: "इस बैंक के लिए उपलब्ध भुगतान तरीका चुनें।",
  },
  FIELD_PG_CREDIT_SLIP: {
    en: "Choose a valid PNG or JPEG file.",
    hi: "सही PNG या JPEG फ़ाइल चुनें।",
  },
  PG_CREDIT_UNSUPPORTED_FILE: {
    en: "Upload a PNG or JPEG file.",
    hi: "PNG या JPEG फ़ाइल अपलोड करें।",
  },
  FIELD_PG_BANK: { en: "Choose the beneficiary bank.", hi: "लाभार्थी का बैंक चुनें।" },
  FIELD_PG_BENEFICIARY: { en: "Choose an active beneficiary.", hi: "सक्रिय लाभार्थी चुनें।" },
  FIELD_PG_RECIPIENT: { en: "Choose an eligible agent.", hi: "पात्र एजेंट चुनें।" },
  FIELD_PG_SELF_TRANSFER: {
    en: "Enter another agent’s mobile number.",
    hi: "किसी दूसरे एजेंट का मोबाइल नंबर दर्ज करें।",
  },
  FIELD_PG_CUSTOM_CHARGE: {
    en: "Enter a charge from 0% to 100% that leaves a positive amount.",
    hi: "0% से 100% के बीच ऐसा शुल्क दर्ज करें जिससे राशि शून्य से अधिक रहे।",
  },
  FIELD_PG_INTER_MODE: { en: "Choose push, pull or pull-any.", hi: "पुश, पुल या पुल-एनी चुनें।" },
  FIELD_PG_ORIGINAL_TRANSFER: {
    en: "Choose the original push transfer.",
    hi: "मूल पुश ट्रांसफर चुनें।",
  },

  ...schemaMessages,
  ...appDeviceRevocationMessages,
  ACCOUNT_EXISTS: {
    en: "This bank account has already been added.",
    hi: "यह बैंक खाता पहले से जोड़ा गया है।",
  },
  ACCOUNT_LIMIT: {
    en: "You can have up to 3 active settlement accounts.",
    hi: "आप सेटलमेंट के लिए अधिकतम 3 सक्रिय खाते रख सकते हैं।",
  },
  ACCOUNT_LOCKED: {
    en: "Your account is locked for this action. Contact support for help.",
    hi: "इस काम के लिए आपका खाता लॉक है। मदद के लिए सहायता टीम से संपर्क करें।",
  },
  ACCOUNT_NOT_FOUND: {
    en: "We couldn't find that settlement account. Choose another account.",
    hi: "सेटलमेंट के लिए चुना गया खाता नहीं मिला। दूसरा खाता चुनें।",
  },
  ACCOUNT_NOT_READY: {
    en: "This account isn't ready to receive payments yet. Try again later or choose another account.",
    hi: "इस खाते में अभी भुगतान नहीं भेज सकते। बाद में कोशिश करें या दूसरा खाता चुनें।",
  },
  AGENT_AUTH_FAILED: {
    en: "We couldn't verify your fingerprint. Scan it again.",
    hi: "आपके फिंगरप्रिंट की पुष्टि नहीं हो सकी। दोबारा स्कैन करें।",
  },
  AGENT_AUTH_REQUIRED: {
    en: "Verify your fingerprint before making an AePS transaction.",
    hi: "AePS लेन-देन से पहले अपने फिंगरप्रिंट की पुष्टि करें।",
  },
  APP_CHALLENGE_INVALID: {
    en: "This sign-in challenge is unavailable. Start sign-in again.",
    hi: "यह साइन-इन चुनौती उपलब्ध नहीं है। फिर से साइन इन करें।",
  },
  APP_DEVICE_PROOF_INVALID: {
    en: "We couldn't verify this device. Try again.",
    hi: "इस डिवाइस की पुष्टि नहीं हो सकी। फिर से कोशिश करें।",
  },
  APP_KEY_INVALID: {
    en: "This device key is invalid.",
    hi: "इस डिवाइस की कुंजी अमान्य है।",
  },
  APP_PIN_INVALID: {
    en: "The app PIN is incorrect. Try again.",
    hi: "ऐप पिन गलत है। फिर से कोशिश करें।",
  },
  APP_PIN_LOCKED: {
    en: "Your app PIN is locked. Sign in again to reset it.",
    hi: "आपका ऐप पिन लॉक है। इसे रीसेट करने के लिए फिर से साइन इन करें।",
  },
  APP_PIN_SAME_AS_TPIN: {
    en: "Choose an app PIN that's different from your TPIN.",
    hi: "ऐप पिन अपने टीपिन से अलग रखें।",
  },
  APP_SIM_BINDING_UNAVAILABLE: {
    en: "SIM verification is temporarily unavailable. Try again later.",
    hi: "सिम की पुष्टि अभी उपलब्ध नहीं है। बाद में कोशिश करें।",
  },
  APP_SMS_SIGNATURE_INVALID: {
    en: "The SMS request could not be verified.",
    hi: "एसएमएस अनुरोध की पुष्टि नहीं हो सकी।",
  },
  APP_TOKEN_WRONG_SURFACE: {
    en: "This sign-in token can only be used in the agent app.",
    hi: "यह साइन-इन टोकन केवल एजेंट ऐप में इस्तेमाल किया जा सकता है।",
  },
  ALREADY_ACTIVE: {
    en: "You're already signed in.",
    hi: "आप पहले से साइन इन हैं।",
  },
  ALREADY_DECIDED: {
    en: "A decision has already been recorded. Refresh to see it.",
    hi: "इस अनुरोध पर पहले ही फ़ैसला हो चुका है। उसे देखने के लिए पेज रीफ़्रेश करें।",
  },
  ALREADY_SET: {
    en: "This PIN or TPIN is already set. Open your account settings to change it.",
    hi: "यह PIN या TPIN पहले से सेट है। इसे बदलने के लिए खाते की सेटिंग खोलें।",
  },
  AMOUNT_NOT_ALLOWED: {
    en: "Review the payment and enter an allowed amount.",
    hi: "भुगतान की जानकारी देखें और स्वीकार्य रकम डालें।",
  },
  AMOUNT_OUT_OF_RANGE: {
    en: "Enter an amount within the allowed limits.",
    hi: "तय सीमा के अंदर की रकम डालें।",
  },
  APPLICANT_REQUIRED: {
    en: "Verify your mobile number to continue your application.",
    hi: "आवेदन जारी रखने के लिए अपना मोबाइल नंबर सत्यापित करें।",
  },
  APPLICANT_TOKEN_NOT_ACCEPTED: {
    en: "Sign in to the agent portal to continue.",
    hi: "आगे बढ़ने के लिए एजेंट पोर्टल में साइन इन करें।",
  },
  BAD_REQUEST: {
    en: "Check your details and try again.",
    hi: "अपनी जानकारी जाँचें और फिर कोशिश करें।",
  },
  BENEFICIARY_EXISTS: {
    en: "This beneficiary has already been added.",
    hi: "यह लाभार्थी पहले से जोड़ा गया है।",
  },
  BENEFICIARY_NOT_FOUND: {
    en: "We couldn't find that beneficiary. Select a beneficiary again.",
    hi: "वह लाभार्थी नहीं मिला। दोबारा लाभार्थी चुनें।",
  },
  BILL_NOT_FOUND: {
    en: "We couldn't find a bill. Check the bill details and try again.",
    hi: "बिल नहीं मिला। बिल की जानकारी जाँचें और फिर कोशिश करें।",
  },
  CAPTCHA_INVALID: {
    en: "The CAPTCHA is incorrect or has expired. Try a new one.",
    hi: "CAPTCHA गलत है या उसकी समय सीमा खत्म हो गई है। नया CAPTCHA भरें।",
  },
  CMS_ALREADY_PAID: {
    en: "This collection has already been paid.",
    hi: "इस कलेक्शन का भुगतान पहले ही हो चुका है।",
  },
  CMS_AMOUNT_MISMATCH: {
    en: "Check the collection details and use the amount shown before paying.",
    hi: "भुगतान से पहले कलेक्शन की जानकारी जाँचें और दिखाई गई रकम भरें।",
  },
  CMS_BILLER_NOT_FOUND: {
    en: "We couldn't find that biller. Choose a biller again.",
    hi: "वह बिलर नहीं मिला। दोबारा बिलर चुनें।",
  },
  CMS_PAYMENT_IN_PROGRESS: {
    en: "A payment is already pending for this collection. Check its status before paying again.",
    hi: "इस कलेक्शन का भुगतान पहले से लंबित है। दोबारा भुगतान से पहले उसकी स्थिति देखें।",
  },
  CMS_EMPLOYEE_NOT_FOUND: {
    en: "Employee not found. Check the employee ID.",
    hi: "कर्मचारी नहीं मिला। कर्मचारी आईडी जाँचें।",
  },
  CMS_EMPLOYEE_INACTIVE: { en: "This employee is inactive.", hi: "यह कर्मचारी सक्रिय नहीं है।" },
  CMS_DEPOSITION_AMOUNT_LIMIT: {
    en: "The amount is outside the cash pickup limits.",
    hi: "राशि नकद पिकअप की सीमा से बाहर है।",
  },
  CMS_DEPOSITION_RESEND_EARLY: {
    en: "Wait before requesting another employee OTP.",
    hi: "कर्मचारी का OTP दोबारा मँगाने से पहले प्रतीक्षा करें।",
  },
  CMS_DEPOSITION_RESEND_LIMIT: {
    en: "No employee OTP resends remain.",
    hi: "कर्मचारी का OTP दोबारा भेजने की सीमा पूरी हो गई है।",
  },
  CMS_DEPOSITION_SMS_FAILED: {
    en: "The employee SMS could not be sent. Try again or check the employee ID.",
    hi: "कर्मचारी को SMS नहीं भेजा जा सका। फिर कोशिश करें या कर्मचारी आईडी जाँचें।",
  },
  CMS_DEPOSITION_OTP_INVALID: {
    en: "The employee OTP is incorrect.",
    hi: "कर्मचारी का OTP गलत है।",
  },
  CMS_DEPOSITION_RESTART: {
    en: "The employee OTP can no longer be verified. Start a new cash pickup.",
    hi: "कर्मचारी का OTP अब सत्यापित नहीं किया जा सकता। नया नकद पिकअप शुरू करें।",
  },
  CMS_DEPOSITION_PENDING: {
    en: "We are checking the cash pickup status.",
    hi: "हम नकद पिकअप की स्थिति जाँच रहे हैं।",
  },
  CMS_DEPOSITION_SUCCESS: { en: "Cash pickup completed.", hi: "नकद पिकअप पूरा हुआ।" },
  CMS_DEPOSITION_FAILED: {
    en: "Cash pickup could not be completed.",
    hi: "नकद पिकअप पूरा नहीं हो सका।",
  },
  FIELD_CMS_EMPLOYEE_CODE: {
    en: "Enter a seven-digit employee ID.",
    hi: "सात अंकों की कर्मचारी आईडी दर्ज करें।",
  },
  FIELD_CMS_DEPOSITION_AMOUNT_LIMIT: {
    en: "Enter an amount within the cash pickup limits.",
    hi: "नकद पिकअप की सीमा के भीतर राशि दर्ज करें।",
  },
  CMS_PAYMENT_NOT_FOUND: {
    en: "We couldn't find that collection payment.",
    hi: "इस कलेक्शन का भुगतान नहीं मिला।",
  },
  CMS_REFERENCE_NOT_FOUND: {
    en: "No collection matches these details. Check them and try again.",
    hi: "इन जानकारियों से कोई कलेक्शन नहीं मिला। जानकारी जाँचकर फिर कोशिश करें।",
  },
  CONFIG_INVALID: {
    en: "This service is unavailable right now. Contact support for help.",
    hi: "यह सेवा अभी उपलब्ध नहीं है। मदद के लिए सहायता टीम से संपर्क करें।",
  },
  CONFLICT: {
    en: "We couldn't complete this action. Refresh and try again.",
    hi: "यह काम पूरा नहीं हो सका। पेज रीफ़्रेश करके फिर कोशिश करें।",
  },
  CONSENT_TIMESTAMP_INVALID: {
    en: "Review the consent and confirm it again.",
    hi: "सहमति की शर्तें पढ़ें और दोबारा सहमति दें।",
  },
  CREDIT_REQUEST_NOT_FOUND: {
    en: "We couldn't find that credit request.",
    hi: "वह क्रेडिट अनुरोध नहीं मिला।",
  },
  CSRF_INVALID: {
    en: "Refresh the page and try again.",
    hi: "पेज रीफ़्रेश करें और फिर कोशिश करें।",
  },
  DELIVERY_FAILED: {
    en: "We couldn't send the SMS. Please try again later.",
    hi: "SMS नहीं भेज सके। कृपया बाद में फिर कोशिश करें।",
  },
  DEVICE_BOOKING_NOT_FOUND: {
    en: "We couldn't find that device booking.",
    hi: "उस डिवाइस की बुकिंग नहीं मिली।",
  },
  DEVICE_NOT_FOUND: {
    en: "We couldn't find that device. Choose a device again.",
    hi: "वह डिवाइस नहीं मिला। दोबारा डिवाइस चुनें।",
  },
  DEVICE_PRICE_CHANGED: {
    en: "The price has changed. Refresh the device list and check the new price.",
    hi: "कीमत बदल गई है। डिवाइस की सूची रीफ़्रेश करें और नई कीमत देखें।",
  },
  DEVICE_UNAVAILABLE: {
    en: "This device is unavailable right now. Choose another device or try again later.",
    hi: "यह डिवाइस अभी उपलब्ध नहीं है। दूसरा डिवाइस चुनें या बाद में कोशिश करें।",
  },
  DUPLICATE_UTR: {
    en: "This UTR has already been used for this account. Check the transfer receipt.",
    hi: "इस खाते के लिए यह UTR पहले इस्तेमाल हो चुका है। ट्रांसफ़र की रसीद जाँचें।",
  },
  EMAIL_NOT_VERIFIED: {
    en: "Verify your email address before continuing.",
    hi: "आगे बढ़ने से पहले अपना ईमेल पता सत्यापित करें।",
  },
  FIELD_BILL_AMOUNT: {
    en: "Enter an amount allowed by the biller",
    hi: "बिलर की तय सीमा के अंदर की रकम डालें",
  },
  FIELD_BILLER: { en: "Choose a valid biller", hi: "सही बिलर चुनें" },
  FIELD_BILLER_DETAILS: {
    en: "Check the biller's account details",
    hi: "बिल के लिए दी गई खाते की जानकारी जाँचें",
  },
  FIELD_CURRENT_BILL: {
    en: "Fetch the current bill before paying",
    hi: "भुगतान से पहले नया बिल देखें",
  },
  FIELD_CURRENT_QUOTE: {
    en: "Review the payment again for a current quote",
    hi: "भुगतान के लिए नई रकम और शुल्क देखें",
  },
  FIELD_CORRECT_TOTAL: {
    en: "Review the payment again for the correct total",
    hi: "भुगतान के लिए सही कुल रकम देखें",
  },
  FIELD_CREDIT_ACCOUNT: {
    en: "This account or payment mode is unavailable. Choose another account or mode.",
    hi: "यह खाता या भुगतान का तरीका उपलब्ध नहीं है। दूसरा खाता या तरीका चुनें।",
  },
  FIELD_CREDIT_AMOUNT: {
    en: "The amount is outside the current request limits.",
    hi: "रकम इस अनुरोध की तय सीमा से बाहर है।",
  },
  FIELD_CREDIT_DATE: {
    en: "Choose a deposit date from the last {days} days through today (IST).",
    hi: "आज से पिछले {days} दिनों के बीच की जमा तारीख चुनें (IST)।",
  },
  CREDIT_EDIT_EMPTY: {
    en: "Change at least one deposit detail.",
    hi: "जमा की कम से कम एक जानकारी बदलें।",
  },
  FIELD_BRANCH_NAME: {
    en: "Enter a branch name using letters and spaces.",
    hi: "शाखा का नाम अक्षरों और स्पेस में लिखें।",
  },
  FIELD_BRANCH_CODE: {
    en: "Enter a branch code of up to 15 letters or digits.",
    hi: "15 अक्षरों या अंकों तक का शाखा कोड डालें।",
  },
  FIELD_CREDIT_REMARKS: {
    en: "Enter remarks using English letters, digits, spaces, commas or periods.",
    hi: "टिप्पणी में अंग्रेज़ी अक्षर, अंक, स्पेस, कॉमा या पूर्णविराम इस्तेमाल करें।",
  },
  FIELD_CANCEL_REMARKS: {
    en: "Enter a cancellation reason using English letters, digits, spaces or commas.",
    hi: "रद्द करने का कारण अंग्रेज़ी अक्षरों, अंकों, स्पेस या कॉमा में लिखें।",
  },
  FIELD_CREDIT_UTR: {
    en: "Enter a UTR of 6 to 22 letters or digits.",
    hi: "6 से 22 अक्षरों या अंकों का UTR डालें।",
  },
  FIELD_DUPLICATE_UTR: {
    en: "Enter a UTR that has not been used for this account.",
    hi: "इस खाते के लिए पहले इस्तेमाल न हुआ UTR डालें।",
  },
  FIELD_ENTER_TPIN: { en: "Enter your six-digit TPIN.", hi: "अपना छह अंकों का TPIN डालें।" },
  FIELD_SMS_OTP: {
    en: "Enter the six-digit OTP sent to your registered mobile.",
    hi: "पंजीकृत मोबाइल पर भेजा गया छह अंकों का OTP डालें।",
  },
  FIELD_OTP_CHALLENGE: { en: "Request a new OTP.", hi: "नया OTP मँगाएँ।" },
  FIELD_SLIP_REQUIRED: {
    en: "Upload a slip to continue.",
    hi: "आगे बढ़ने के लिए स्लिप अपलोड करें।",
  },
  FIELD_SLIP_FILE: {
    en: "Choose a valid PNG, JPEG or PDF file.",
    hi: "सही PNG, JPEG या PDF फ़ाइल चुनें।",
  },
  FIELD_SLIP_SIZE: { en: "Choose a file of 1 MB or less.", hi: "1 MB या उससे छोटी फ़ाइल चुनें।" },
  FIELD_SETTLEMENT_BANK: { en: "Choose the bank for this account.", hi: "इस खाते का बैंक चुनें।" },
  FIELD_SETTLEMENT_ACCOUNT_NUMBER: {
    en: "Enter an account number of 6 to 25 letters or digits.",
    hi: "6 से 25 अक्षरों या अंकों का खाता नंबर डालें।",
  },
  FIELD_SETTLEMENT_IFSC: {
    en: "Enter a valid 11-character IFSC.",
    hi: "11 अक्षरों या अंकों का सही IFSC डालें।",
  },
  FIELD_SETTLEMENT_HOLDER_NAME: {
    en: "Enter the account holder's name as shown by the bank.",
    hi: "बैंक में दर्ज खाताधारक का नाम डालें।",
  },
  FIELD_SETTLEMENT_BANK_IFSC: {
    en: "Choose an IFSC for the selected bank.",
    hi: "चुने गए बैंक का IFSC डालें।",
  },
  BANK_IFSC_MISMATCH: {
    en: "The IFSC belongs to a different bank.",
    hi: "यह IFSC किसी दूसरे बैंक का है।",
  },
  SETTLEMENT_NAME_MISMATCH: {
    en: "The account holder name differs from the bank record. Send an OTP to your registered mobile to continue.",
    hi: "खाताधारक का नाम बैंक रिकॉर्ड से अलग है। आगे बढ़ने के लिए पंजीकृत मोबाइल पर OTP भेजें।",
  },
  SETTLEMENT_NAME_OTP: {
    en: "The account holder name differs from the bank record. Enter the OTP sent to your registered mobile.",
    hi: "खाताधारक का नाम बैंक रिकॉर्ड से अलग है। पंजीकृत मोबाइल पर भेजा गया OTP डालें।",
  },
  CREDIT_EDIT_NOT_PENDING: {
    en: "Only a pending credit request can be edited.",
    hi: "केवल लंबित क्रेडिट अनुरोध में बदलाव कर सकते हैं।",
  },
  CREDIT_EDIT_PENDING: {
    en: "A credit request update is still processing. Try again shortly.",
    hi: "क्रेडिट अनुरोध में बदलाव हो रहा है। थोड़ी देर बाद फिर कोशिश करें।",
  },
  FIELD_DEVICE_CONTEXT: {
    en: "Check your device details and try again",
    hi: "अपने डिवाइस की जानकारी जाँचें और फिर कोशिश करें",
  },
  FIELD_DEVICE_CONTEXT_MISMATCH: {
    en: "Close and reopen the app, then try again",
    hi: "ऐप बंद करके दोबारा खोलें और फिर कोशिश करें",
  },
  FIELD_DISABLED: {
    en: "Leave this field blank",
    hi: "इस फ़ील्ड को खाली छोड़ें",
  },
  FIELD_LATIN_SCRIPT: { en: "Use English letters", hi: "अंग्रेज़ी अक्षरों में लिखें" },
  FIELD_MAX_AGE: {
    en: "You must be {max} years old or younger",
    hi: "आपकी उम्र {max} साल या उससे कम होनी चाहिए",
  },
  FIELD_MIN_AGE: {
    en: "You must be at least {min} years old",
    hi: "आपकी उम्र कम से कम {min} साल होनी चाहिए",
  },
  FIELD_NEW_QUOTE: {
    en: "Get a new quote before paying",
    hi: "भुगतान से पहले नई रकम और शुल्क देखें",
  },
  FIELD_PAYER_REMOVE: {
    en: "Remove payer details for this payment",
    hi: "इस भुगतान से भुगतानकर्ता की जानकारी हटाएँ",
  },
  FIELD_PAYER_REQUIRED: {
    en: "Enter the payer details required for this payment",
    hi: "इस भुगतान के लिए भुगतानकर्ता की ज़रूरी जानकारी भरें",
  },
  FIELD_UNSUPPORTED: {
    en: "Remove the extra fields and try again",
    hi: "अतिरिक्त फ़ील्ड हटाएँ और फिर कोशिश करें",
  },
  FIELD_PASSWORD_LENGTH: {
    en: "Use 8–20 characters.",
    hi: "8–20 अक्षर रखें।",
  },
  FIELD_PASSWORD_COMPOSITION: {
    en: "Use at least one letter and one digit.",
    hi: "कम से कम एक अंग्रेज़ी अक्षर और एक अंक रखें।",
  },
  FIELD_WEAK_PASSWORD: {
    en: "Choose a less predictable password.",
    hi: "ऐसा पासवर्ड चुनें जिसका अंदाज़ा लगाना मुश्किल हो।",
  },
  FILE_TOO_LARGE: {
    en: "This file is too large. Upload a smaller file.",
    hi: "यह फ़ाइल बहुत बड़ी है। इससे छोटी फ़ाइल अपलोड करें।",
  },
  IDEMPOTENCY_CONFLICT: {
    en: "The details of this request have changed. Check the status of the earlier request before trying again.",
    hi: "इस अनुरोध की जानकारी बदल गई है। फिर कोशिश करने से पहले पिछले अनुरोध की स्थिति देखें।",
  },
  IIBF_APPROVED: {
    en: "Your IIBF certificate has already been approved.",
    hi: "आपका IIBF प्रमाणपत्र पहले ही मंज़ूर हो चुका है।",
  },
  INTEGRITY_FAILED: {
    en: "This device or app could not be verified. Install the app from Google Play on a supported device.",
    hi: "इस डिवाइस या ऐप की पुष्टि नहीं हो सकी। समर्थित डिवाइस पर Google Play से ऐप इंस्टॉल करें।",
  },
  INTEGRITY_REQUIRED: {
    en: "Verify this device and try the transaction again.",
    hi: "इस डिवाइस की पुष्टि करें और लेन-देन फिर से आज़माएँ।",
  },
  INTEGRITY_UNAVAILABLE: {
    en: "We could not verify this device right now. Please try again in a few minutes.",
    hi: "हम अभी इस डिवाइस की पुष्टि नहीं कर सके। कृपया कुछ मिनट बाद फिर कोशिश करें।",
  },
  INTERNAL_ERROR: {
    en: "Something went wrong. Please try again later.",
    hi: "कुछ गड़बड़ हुई। कृपया बाद में फिर कोशिश करें।",
  },
  INVALID_CREDENTIALS: {
    en: "Check your sign-in details and try again.",
    hi: "साइन इन की जानकारी जाँचें और फिर कोशिश करें।",
  },
  INVALID_POSTAL: {
    en: "Choose a post office for this PIN code.",
    hi: "इस PIN कोड के लिए डाकघर चुनें।",
  },
  INVALID_SLIP: {
    en: "We couldn't attach the receipt. Check the file and upload it again.",
    hi: "रसीद नहीं जोड़ सके। फ़ाइल जाँचें और दोबारा अपलोड करें।",
  },
  KYC_AADHAAR_INVALID: {
    en: "We couldn't verify Aadhaar with these details. Check them and try again.",
    hi: "इन जानकारियों से Aadhaar सत्यापित नहीं हो सका। जानकारी जाँचकर फिर कोशिश करें।",
  },
  KYC_ALREADY_VERIFIED: { en: "KYC is already verified.", hi: "KYC पहले ही सत्यापित हो चुकी है।" },
  KYC_BIOMETRIC_MISMATCH: {
    en: "The fingerprint didn't match. Scan it again.",
    hi: "फिंगरप्रिंट का मिलान नहीं हुआ। दोबारा स्कैन करें।",
  },
  KYC_DEVICE_NOT_REGISTERED: {
    en: "Use a registered device to scan the fingerprint.",
    hi: "फिंगरप्रिंट स्कैन करने के लिए रजिस्टर किया हुआ डिवाइस इस्तेमाल करें।",
  },
  KYC_DOCUMENT_NOT_FOUND: {
    en: "We couldn't find that KYC document.",
    hi: "वह KYC दस्तावेज़ नहीं मिला।",
  },
  KYC_FAILED: {
    en: "Aadhaar verification failed. Check the details and try again.",
    hi: "Aadhaar सत्यापित नहीं हो सका। जानकारी जाँचें और फिर कोशिश करें।",
  },
  KYC_OTP_COOLDOWN: {
    en: "Wait a moment before requesting another Aadhaar OTP.",
    hi: "नया Aadhaar OTP माँगने से पहले थोड़ी देर रुकें।",
  },
  KYC_OTP_EXPIRED: {
    en: "The Aadhaar OTP has expired. Request a new one.",
    hi: "Aadhaar OTP की समय सीमा खत्म हो गई है। नया OTP मँगाएँ।",
  },
  KYC_OTP_INVALID: {
    en: "Check the Aadhaar OTP and try again.",
    hi: "Aadhaar OTP जाँचें और फिर कोशिश करें।",
  },
  KYC_OTP_LIMIT: {
    en: "You've reached the Aadhaar OTP limit. Start verification again later.",
    hi: "Aadhaar OTP की सीमा पूरी हो गई है। बाद में फिर से सत्यापन शुरू करें।",
  },
  KYC_PARTNER_NOT_ALLOWED: {
    en: "You can't complete KYC for this account.",
    hi: "आप इस खाते की KYC पूरी नहीं कर सकते।",
  },
  KYC_RECORD_NOT_FOUND: {
    en: "We couldn't find that KYC record.",
    hi: "वह KYC रिकॉर्ड नहीं मिला।",
  },
  KYC_REVIEW_CLOSED: {
    en: "A decision has already been made on this KYC review.",
    hi: "इस KYC समीक्षा पर पहले ही फ़ैसला हो चुका है।",
  },
  KYC_REVIEW_NOT_FOUND: {
    en: "We couldn't find that KYC review.",
    hi: "वह KYC समीक्षा नहीं मिली।",
  },
  KYC_REVIEW_OPEN: {
    en: "A KYC review is already pending for this agent.",
    hi: "इस एजेंट की KYC समीक्षा पहले से लंबित है।",
  },
  KYC_REVIEW_VERSION_MISMATCH: {
    en: "Refresh and open the latest KYC review.",
    hi: "पेज रीफ़्रेश करें और सबसे नई KYC समीक्षा खोलें।",
  },
  KYC_REASON_CODE_EXISTS: {
    en: "A rejection reason with this code already exists.",
    hi: "इस कोड के साथ अस्वीकृति कारण पहले से मौजूद है।",
  },
  KYC_REASON_NOT_FOUND: {
    en: "We couldn't find that rejection reason.",
    hi: "वह अस्वीकृति कारण नहीं मिला।",
  },
  KYC_REASON_VERSION_MISMATCH: {
    en: "Refresh and try updating the rejection reason again.",
    hi: "पेज रीफ़्रेश करें और अस्वीकृति कारण को फिर से अपडेट करें।",
  },
  KYC_REASON_PROTECTED: {
    en: "The OTHER rejection reason cannot be retired.",
    hi: "OTHER अस्वीकृति कारण को हटाया नहीं जा सकता।",
  },
  KYC_REASON_UNKNOWN: {
    en: "The selected rejection reason was not found.",
    hi: "चुना गया अस्वीकृति कारण नहीं मिला।",
  },
  KYC_REASON_RETIRED: {
    en: "The selected rejection reason has been retired.",
    hi: "चुना गया अस्वीकृति कारण अब सक्रिय नहीं है।",
  },
  KYC_REASON_SCOPE_INVALID: {
    en: "The selected rejection reason cannot be used here.",
    hi: "चुना गया अस्वीकृति कारण यहाँ उपयोग नहीं किया जा सकता।",
  },
  KYC_SESSION_NOT_FOUND: {
    en: "Start Aadhaar verification again.",
    hi: "Aadhaar सत्यापन दोबारा शुरू करें।",
  },
  KYC_SESSION_STATE: {
    en: "This step isn't available right now. Open KYC and check which step is next.",
    hi: "यह चरण अभी उपलब्ध नहीं है। KYC खोलें और अगला चरण देखें।",
  },
  LIC_ALREADY_PAID: {
    en: "This LIC premium has already been paid.",
    hi: "इस LIC प्रीमियम का भुगतान पहले ही हो चुका है।",
  },
  LIC_PAYMENT_IN_PROGRESS: {
    en: "A payment is pending for this LIC premium. Check its status before paying again.",
    hi: "इस LIC प्रीमियम का भुगतान लंबित है। दोबारा भुगतान से पहले उसकी स्थिति देखें।",
  },
  LIC_PAYMENT_NOT_FOUND: {
    en: "We couldn't find that LIC payment.",
    hi: "वह LIC भुगतान नहीं मिला।",
  },
  LIC_POLICY_NOT_FOUND: {
    en: "No LIC policy matches these details. Check them and try again.",
    hi: "इन जानकारियों से कोई LIC पॉलिसी नहीं मिली। जानकारी जाँचकर फिर कोशिश करें।",
  },
  LOCATION_REQUIRED: {
    en: "Allow location access and try again.",
    hi: "लोकेशन की अनुमति दें और फिर कोशिश करें।",
  },
  LOCATION_STALE: {
    en: "Get your current location and try again.",
    hi: "अपनी मौजूदा लोकेशन लेकर फिर कोशिश करें।",
  },
  LOCATION_MOCKED: {
    en: "Turn off simulated location before making this transaction.",
    hi: "इस लेन-देन से पहले नकली लोकेशन बंद करें।",
  },
  LOCATION_UNTRUSTED: {
    en: "We could not confirm your location. Move to open sky or turn off any location-changing app, then retry.",
    hi: "हम आपकी लोकेशन की पुष्टि नहीं कर सके। खुले स्थान पर जाएँ या कोई भी लोकेशन बदलने वाला ऐप बंद करें, फिर कोशिश करें।",
  },
  MOCK_LOCATION_BLOCKED: {
    en: "Turn off simulated location and share your current location.",
    hi: "नकली लोकेशन बंद करें और अपनी मौजूदा लोकेशन शेयर करें।",
  },
  PASSWORD_RESET_COOL_OFF: {
    en: "Payments are blocked until {until} IST after your password reset.",
    hi: "पासवर्ड रीसेट के बाद {until} IST तक पैसों का लेन-देन बंद है।",
  },
  MONEY_COOLDOWN: {
    en: "Payments are temporarily blocked. Please try again later.",
    hi: "भुगतान कुछ समय के लिए बंद हैं। कृपया बाद में फिर कोशिश करें।",
  },
  NETWORK_CONSENT_CHANGED: {
    en: "Review the updated network consent terms.",
    hi: "नेटवर्क की सहमति की नई शर्तें पढ़ें।",
  },
  NETWORK_LIMIT_EXCEEDED: {
    en: "Enter an amount within your transfer limit.",
    hi: "अपनी ट्रांसफ़र सीमा के अंदर की रकम डालें।",
  },
  NETWORK_NOT_CONSENTED: {
    en: "The recipient needs to accept the network credit terms first.",
    hi: "रकम पाने वाले एजेंट को पहले नेटवर्क क्रेडिट की शर्तें स्वीकार करनी होंगी।",
  },
  NETWORK_MEMBER_BALANCE_INSUFFICIENT: {
    en: "The member has insufficient available wallet balance.",
    hi: "सदस्य के वॉलेट में पर्याप्त उपलब्ध बैलेंस नहीं है।",
  },
  NETWORK_NOT_DIRECT_MEMBER: {
    en: "Select a member of your direct network.",
    hi: "अपने सीधे नेटवर्क का सदस्य चुनें।",
  },
  NETWORK_REVERSAL_SUCCESS: {
    en: "Network reversal completed.",
    hi: "नेटवर्क रिवर्सल पूरा हुआ।",
  },
  NETWORK_REVERSAL_PENDING: {
    en: "Network reversal is processing. Check its status before starting another reversal.",
    hi: "नेटवर्क रिवर्सल की प्रक्रिया जारी है। नया रिवर्सल शुरू करने से पहले उसकी स्थिति जाँचें।",
  },
  NETWORK_REVERSAL_FAILED: {
    en: "Network reversal failed.",
    hi: "नेटवर्क रिवर्सल विफल रहा।",
  },
  NETWORK_REVERSAL_NOT_CONSENTED: {
    en: "This member has not accepted reversal consent.",
    hi: "इस सदस्य ने रिवर्सल की सहमति नहीं दी है।",
  },
  NETWORK_REVERSAL_OTP_REQUIRED: {
    en: "Verify the SMS OTP to accept reversal consent.",
    hi: "रिवर्सल की सहमति देने के लिए SMS OTP सत्यापित करें।",
  },
  FIELD_NETWORK_REVERSAL_REMARKS: {
    en: "Use up to 30 English letters, digits or spaces.",
    hi: "अधिकतम 30 अंग्रेज़ी अक्षर, अंक या स्पेस का उपयोग करें।",
  },
  NETWORK_NOT_SENDER: {
    en: "Your account can't send network transfers.",
    hi: "आपके खाते से नेटवर्क ट्रांसफ़र नहीं भेज सकते।",
  },
  NETWORK_RECIPIENT_INACTIVE: {
    en: "Choose an active recipient for the transfer.",
    hi: "ट्रांसफ़र के लिए सक्रिय एजेंट चुनें।",
  },
  NETWORK_RECIPIENT_NOT_FOUND: {
    en: "We couldn't find that recipient. Check the details and try again.",
    hi: "रकम पाने वाला एजेंट नहीं मिला। जानकारी जाँचें और फिर कोशिश करें।",
  },
  NETWORK_TRANSFER_NOT_FOUND: {
    en: "We couldn't find that transfer.",
    hi: "वह ट्रांसफ़र नहीं मिला।",
  },
  NOT_CANCELLABLE: {
    en: "You can no longer cancel this credit request.",
    hi: "अब आप यह क्रेडिट अनुरोध रद्द नहीं कर सकते।",
  },
  NOT_FOUND: { en: "We couldn't find what you requested.", hi: "माँगी गई जानकारी नहीं मिली।" },
  NOT_READY: {
    en: "This service is temporarily unavailable. Please try again later.",
    hi: "यह सेवा कुछ समय के लिए उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें।",
  },
  ONBOARDING_CONFIG_MISSING: {
    en: "We couldn't open the application form. Contact support for help.",
    hi: "आवेदन फ़ॉर्म नहीं खुल सका। मदद के लिए सहायता टीम से संपर्क करें।",
  },
  ONBOARDING_INCOMPLETE: {
    en: "Complete the required steps before continuing.",
    hi: "आगे बढ़ने से पहले ज़रूरी चरण पूरे करें।",
  },
  ONBOARDING_NOT_ELIGIBLE: {
    en: "We couldn't continue with these details. Check them or contact support.",
    hi: "इन जानकारियों के साथ आगे नहीं बढ़ सके। जानकारी जाँचें या सहायता टीम से संपर्क करें।",
  },
  ONBOARDING_NOT_FOUND: {
    en: "We couldn't reopen this step. Return to the application and try again.",
    hi: "यह चरण दोबारा नहीं खुल सका। आवेदन पर लौटें और फिर कोशिश करें।",
  },
  // Owner OB-06 (3 Dec): shown only after mobile OTP; never reveals the other mobile.
  ONBOARDING_PAN_IN_USE: {
    en: "This PAN is already in use. Contact support.",
    hi: "यह PAN पहले से उपयोग में है। सहायता टीम से संपर्क करें।",
  },
  ONBOARDING_REDIRECT_FORBIDDEN: {
    en: "We couldn't open the next step. Return to the app and try again.",
    hi: "अगला चरण नहीं खुल सका। ऐप में लौटें और फिर कोशिश करें।",
  },
  ONBOARDING_STATE_CONFLICT: {
    en: "Reopen your application to see which step is next.",
    hi: "अगला चरण देखने के लिए अपना आवेदन दोबारा खोलें।",
  },
  ONBOARDING_STEP_UNAVAILABLE: {
    en: "Reopen your application to see which step is next.",
    hi: "अगला चरण देखने के लिए अपना आवेदन दोबारा खोलें।",
  },
  ONBOARDING_VERSION_MISMATCH: {
    en: "Your application has changed. Reopen it to see the latest details.",
    hi: "आपके आवेदन में बदलाव हुआ है। नई जानकारी देखने के लिए आवेदन दोबारा खोलें।",
  },
  ORIGIN_FORBIDDEN: {
    en: "Open the official portal and try again.",
    hi: "आधिकारिक पोर्टल खोलें और फिर कोशिश करें।",
  },
  OTP_EXPIRED: {
    en: "This verification has expired. Request a new OTP.",
    hi: "सत्यापन की समय सीमा खत्म हो गई है। नया OTP मँगाएँ।",
  },
  OTP_INVALID: {
    en: "The OTP is incorrect or has expired. Check it or request a new one.",
    hi: "OTP गलत है या उसकी समय सीमा खत्म हो गई है। OTP जाँचें या नया OTP मँगाएँ।",
  },
  OTP_LIMIT_REACHED: {
    en: "You've reached the OTP limit. Start again later.",
    hi: "OTP की सीमा पूरी हो गई है। बाद में फिर से शुरू करें।",
  },
  OTP_RESEND_COOLDOWN: {
    en: "You can request another OTP in {seconds} sec.",
    hi: "आप {seconds} सेकंड बाद नया OTP मँगा सकते हैं।",
  },
  OUTCOME_UNKNOWN: {
    en: "The payment may have gone through. Check its status before trying again.",
    hi: "हो सकता है भुगतान हो गया हो। फिर कोशिश करने से पहले उसकी स्थिति देखें।",
  },
  PAYLOAD_TOO_LARGE: {
    en: "This request is too large. Try again with a smaller file or fewer details.",
    hi: "इस अनुरोध में बहुत ज़्यादा डेटा है। छोटी फ़ाइल या कम जानकारी के साथ फिर कोशिश करें।",
  },
  PG_CUSTOMER_NOT_FOUND: { en: "Customer not found.", hi: "ग्राहक नहीं मिला।" },
  PG_CUSTOMER_STATE: {
    en: "Complete the required customer verification step.",
    hi: "ग्राहक के सत्यापन का ज़रूरी चरण पूरा करें।",
  },
  PG_EMAIL_REQUIRED: {
    en: "Add the customer’s email before requesting payment.",
    hi: "भुगतान का अनुरोध करने से पहले ग्राहक का ईमेल जोड़ें।",
  },
  PG_OTP_REQUIRED: {
    en: "Verify a new customer OTP for these payment details.",
    hi: "इन भुगतान विवरणों के लिए ग्राहक का नया OTP सत्यापित करें।",
  },
  PG_OTP_COOLDOWN: {
    en: "Wait before asking for another OTP.",
    hi: "दूसरा OTP माँगने से पहले थोड़ा इंतज़ार करें।",
  },
  PG_IFSC_NOT_FOUND: {
    en: "We couldn’t find a bank for this IFSC.",
    hi: "इस IFSC का बैंक नहीं मिला।",
  },
  PG_PENNY_DROP_FAILED: {
    en: "The bank couldn’t verify this account.",
    hi: "बैंक इस खाते को सत्यापित नहीं कर सका।",
  },
  PG_VERIFICATION_EXPIRED: {
    en: "Account verification expired. Verify the bank account again.",
    hi: "खाते के सत्यापन की समय-सीमा खत्म हो गई। बैंक खाते को दोबारा सत्यापित करें।",
  },
  PG_CATEGORY_UNAVAILABLE: {
    en: "This payment category is unavailable.",
    hi: "यह भुगतान श्रेणी उपलब्ध नहीं है।",
  },
  PG_METHOD_UNAVAILABLE: {
    en: "This payment method is unavailable for the selected category and amount.",
    hi: "चुनी गई श्रेणी और राशि के लिए यह भुगतान तरीका उपलब्ध नहीं है।",
  },
  PG_REPORT_NOT_FOUND: { en: "This report is unavailable.", hi: "यह रिपोर्ट उपलब्ध नहीं है।" },
  PG_REPORT_EXPORT_LIMIT: {
    en: "Choose a shorter date range to export this report.",
    hi: "यह रिपोर्ट डाउनलोड करने के लिए छोटी तारीख सीमा चुनें।",
  },
  PG_REPORT_CURSOR_INVALID: {
    en: "Reload the report from its first page.",
    hi: "रिपोर्ट का पहला पेज फिर से खोलें।",
  },
  PG_REPORT_SEARCH_INVALID: {
    en: "Choose a search field and enter a value.",
    hi: "खोज फ़ील्ड चुनें और जानकारी डालें।",
  },
  PG_ACCOUNT_VERIFIED: {
    en: "Bank account verified. Confirm the details to add it.",
    hi: "बैंक खाता सत्यापित है। जोड़ने के लिए विवरण की पुष्टि करें।",
  },
  PG_ACCOUNT_ADDED: { en: "Bank account added.", hi: "बैंक खाता जुड़ गया।" },
  PG_CUSTOMER_OTP_SENT: { en: "OTP sent to the customer.", hi: "ग्राहक को OTP भेजा गया।" },
  PG_CUSTOMER_OTP_VERIFIED: { en: "Customer OTP verified.", hi: "ग्राहक का OTP सत्यापित हो गया।" },
  PG_CUSTOMER_EMAIL_UPDATED: { en: "Customer email updated.", hi: "ग्राहक का ईमेल अपडेट हो गया।" },
  PG_SETTLEMENT_SUCCESS: {
    en: "The PG wallet payout was successful.",
    hi: "PG वॉलेट से भुगतान सफल हुआ।",
  },
  FIELD_PG_TPIN_INVALID: { en: "The TPIN you entered is incorrect.", hi: "आपने गलत TPIN डाला है।" },
  FIELD_PG_BIN: {
    en: "Enter the first six digits of the card.",
    hi: "कार्ड के पहले छह अंक डालें।",
  },
  FIELD_PG_LAST4: {
    en: "Enter the last four digits of the card.",
    hi: "कार्ड के आखिरी चार अंक डालें।",
  },
  FIELD_PG_MOBILE: {
    en: "Enter a valid 10-digit mobile number.",
    hi: "10 अंकों का सही मोबाइल नंबर डालें।",
  },
  FIELD_PG_IFSC: {
    en: "Enter a valid 11-character IFSC.",
    hi: "11 अक्षरों और अंकों वाला सही IFSC डालें।",
  },
  FIELD_PG_ACCOUNT_NUMBER: {
    en: "Enter an account number with 6 to 40 letters or digits.",
    hi: "6 से 40 अक्षरों या अंकों वाला खाता नंबर डालें।",
  },
  FIELD_PG_ACCOUNT_TYPE: {
    en: "Choose savings or current account.",
    hi: "बचत या चालू खाता चुनें।",
  },
  FIELD_PG_CATEGORY: {
    en: "Choose an available payment category.",
    hi: "उपलब्ध भुगतान श्रेणी चुनें।",
  },
  FIELD_PG_EMAIL: { en: "Enter a valid email address.", hi: "सही ईमेल पता डालें।" },
  FIELD_PG_VERIFICATION: {
    en: "Verify the bank account first.",
    hi: "पहले बैंक खाते को सत्यापित करें।",
  },
  FIELD_PG_OTP_INVALID: { en: "The OTP you entered is incorrect.", hi: "आपने गलत OTP डाला है।" },
  FIELD_PG_AMOUNT_RANGE: {
    en: "Enter an amount within the displayed limits.",
    hi: "दिखाई गई सीमा के अंदर की राशि डालें।",
  },
  FIELD_PG_FEE_CHANGED: {
    en: "Get a new quote and review the updated fee.",
    hi: "नया शुल्क लें और बदला हुआ शुल्क देखें।",
  },
  FIELD_PG_BANK_NOT_FOUND: {
    en: "We couldn’t find a bank for this IFSC.",
    hi: "इस IFSC का बैंक नहीं मिला।",
  },
  FIELD_PG_BANK_REJECTED: {
    en: "The bank couldn’t verify this account number.",
    hi: "बैंक इस खाता नंबर को सत्यापित नहीं कर सका।",
  },
  FIELD_PG_BALANCE: {
    en: "Enter an amount the PG wallet can cover, including charges.",
    hi: "शुल्क सहित ऐसी राशि डालें जो PG वॉलेट में उपलब्ध हो।",
  },
  FIELD_PG_SEARCH_FIELD: {
    en: "Choose an available search field.",
    hi: "उपलब्ध खोज फ़ील्ड चुनें।",
  },
  FIELD_PG_CURSOR_INVALID: {
    en: "Reload the report from its first page.",
    hi: "रिपोर्ट का पहला पेज फिर से खोलें।",
  },
  FIELD_PG_REPORT_RANGE: {
    en: "Choose an end date within 31 days of the start date.",
    hi: "शुरुआत की तारीख से 31 दिन के अंदर की अंतिम तारीख चुनें।",
  },
  FIELD_PG_EXPORT_RANGE: {
    en: "Choose a shorter date range to export this report.",
    hi: "यह रिपोर्ट डाउनलोड करने के लिए छोटी तारीख सीमा चुनें।",
  },
  FIELD_PG_METHOD_UNAVAILABLE: {
    en: "Choose a supported payment method and amount.",
    hi: "उपलब्ध भुगतान तरीका और राशि चुनें।",
  },
  PG_ACCOUNT_LIMIT: {
    en: "You've reached the limit for beneficiaries.",
    hi: "लाभार्थियों की सीमा पूरी हो गई है।",
  },
  PG_ACCOUNT_NOT_ACTIVE: {
    en: "Choose an active, verified beneficiary.",
    hi: "सक्रिय और सत्यापित लाभार्थी चुनें।",
  },
  PG_ACCOUNT_NOT_FOUND: { en: "We couldn't find that beneficiary.", hi: "वह लाभार्थी नहीं मिला।" },
  PG_BIN_UNSUPPORTED: {
    en: "This card isn't supported. Try another card.",
    hi: "यह कार्ड इस्तेमाल नहीं किया जा सकता। दूसरा कार्ड आज़माएँ।",
  },
  PG_OTP_EXPIRED: {
    en: "The OTP has expired. Restart verification.",
    hi: "OTP की समय सीमा खत्म हो गई है। सत्यापन फिर से शुरू करें।",
  },
  PG_OTP_LIMIT: {
    en: "You've reached the OTP limit. Try again later.",
    hi: "OTP की सीमा पूरी हो गई है। बाद में फिर कोशिश करें।",
  },
  PG_PAYMENT_NOT_FOUND: {
    en: "We couldn't find that card payment.",
    hi: "वह कार्ड भुगतान नहीं मिला।",
  },
  PIN_INVALID: { en: "Check your PIN and try again.", hi: "अपना PIN जाँचें और फिर कोशिश करें।" },
  PIN_LOCKED: {
    en: "Your PIN is locked. Contact support to unlock it.",
    hi: "आपका PIN लॉक है। उसे अनलॉक कराने के लिए सहायता टीम से संपर्क करें।",
  },
  PIN_TOO_WEAK: {
    en: "Choose a PIN or TPIN that's harder to guess.",
    hi: "ऐसा PIN या TPIN चुनें जिसका अंदाज़ा लगाना मुश्किल हो।",
  },
  PROOF_INVALID: {
    en: "Check the details you entered and try again.",
    hi: "आपने जो जानकारी भरी है उसे जाँचें और फिर कोशिश करें।",
  },
  PROVIDER_UNAVAILABLE: {
    en: "We couldn't send the SMS right now. Please try again later.",
    hi: "अभी SMS नहीं भेज सके। कृपया बाद में फिर कोशिश करें।",
  },
  QUOTE_INVALID: {
    en: "Get a new quote and check the amount and fees before continuing.",
    hi: "आगे बढ़ने से पहले नई रकम और शुल्क देखें।",
  },
  RATE_LIMITED: {
    en: "You've reached a limit. Try again later or contact support if this continues.",
    hi: "तय सीमा पूरी हो गई है। बाद में फिर कोशिश करें। समस्या बनी रहे तो सहायता टीम से संपर्क करें।",
  },
  REQUEST_IN_PROGRESS: {
    en: "This request is still being processed. Check its status before trying again.",
    hi: "इस अनुरोध पर अभी काम हो रहा है। फिर कोशिश करने से पहले उसकी स्थिति देखें।",
  },
  SENDER_EXISTS: {
    en: "This sender has already been added.",
    hi: "यह भेजने वाला पहले से जोड़ा गया है।",
  },
  SENDER_NOT_ACTIVE: {
    en: "Verify the sender before making a transfer.",
    hi: "ट्रांसफ़र से पहले भेजने वाले का सत्यापन करें।",
  },
  SENDER_NOT_FOUND: {
    en: "We couldn't find that sender. Check the sender's details.",
    hi: "भेजने वाले का रिकॉर्ड नहीं मिला। उनकी जानकारी जाँचें।",
  },
  SERVICE_NOT_ENABLED: {
    en: "This service isn't enabled for your account.",
    hi: "यह सेवा आपके खाते के लिए चालू नहीं है।",
  },
  SERVICE_UNAVAILABLE: {
    en: "This service is temporarily unavailable. Please try again later.",
    hi: "यह सेवा कुछ समय के लिए उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें।",
  },
  SESSION_EXPIRED: {
    en: "Your session has expired. Sign in again to continue.",
    hi: "आपके सत्र की समय सीमा खत्म हो गई है। आगे बढ़ने के लिए दोबारा साइन इन करें।",
  },
  SESSION_REPLACED: {
    en: "You were signed out because your account signed in on another device.",
    hi: "आपका खाता किसी अन्य डिवाइस पर साइन इन होने के कारण आपको साइन आउट कर दिया गया है।",
  },
  SETUP_REQUIRED: {
    en: "Finish setting up your account to continue.",
    hi: "आगे बढ़ने के लिए अपने खाते का सेटअप पूरा करें।",
  },
  SUBAGENT_LIMIT_TOO_HIGH: {
    en: "Set a limit no higher than your own.",
    hi: "अपनी सीमा के बराबर या उससे कम सीमा तय करें।",
  },
  SUBAGENT_MOBILE_REGISTERED: {
    en: "This mobile number is already registered. Check the number before adding the agent.",
    hi: "यह मोबाइल नंबर पहले से रजिस्टर है। एजेंट जोड़ने से पहले नंबर जाँचें।",
  },
  SUBAGENT_NOT_FOUND: { en: "We couldn't find that sub-agent.", hi: "वह सब-एजेंट नहीं मिला।" },
  SUBAGENT_NOT_MANAGER: {
    en: "Your account can't manage sub-agents.",
    hi: "आपके खाते से सब-एजेंट मैनेज नहीं किए जा सकते।",
  },
  SUBAGENT_PIN_INVALID: { en: "Enter a valid PIN code.", hi: "सही PIN कोड डालें।" },
  SUBAGENT_SERVICE_NOT_ALLOWED: {
    en: "Choose a service that's enabled for your own account.",
    hi: "वह सेवा चुनें जो आपके अपने खाते के लिए चालू है।",
  },
  SUBAGENT_STATE_INVALID: { en: "Select a valid state.", hi: "सही राज्य चुनें।" },
  SUBAGENT_STATUS_LOCKED: {
    en: "Wait for the sub-agent's approval before changing their status.",
    hi: "स्थिति बदलने से पहले सब-एजेंट को मंज़ूरी मिलने का इंतज़ार करें।",
  },
  TEMPORARY_PASSWORD_EXPIRED: {
    en: "Your temporary password has expired. Ask support for a new one.",
    hi: "आपके अस्थायी पासवर्ड की समय सीमा खत्म हो गई है। नए पासवर्ड के लिए सहायता टीम से संपर्क करें।",
  },
  TERMS_NOT_ACCEPTED: {
    en: "Accept the terms of use to continue.",
    hi: "आगे बढ़ने के लिए उपयोग की शर्तें स्वीकार करें।",
  },
  TERMS_VERSION_CHANGED: {
    en: "The terms have changed. Review and accept the latest terms.",
    hi: "शर्तें बदल गई हैं। नई शर्तें पढ़ें और स्वीकार करें।",
  },
  // Owner 4 Dec: show the real reason. Only reachable with TEST_AUTH_ENABLED (local/test deploys).
  TEST_MODE_NUMBER: {
    en: "Local test mode: only 99991xxxxx numbers receive SMS codes.",
    hi: "लोकल टेस्ट मोड: SMS कोड केवल 99991xxxxx नंबरों पर आते हैं।",
  },
  TPIN_INVALID: { en: "Check your TPIN and try again.", hi: "अपना TPIN जाँचें और फिर कोशिश करें।" },
  TPIN_LOCKED: {
    en: "Your TPIN is locked. Contact support to unlock it.",
    hi: "आपका TPIN लॉक है। उसे अनलॉक कराने के लिए सहायता टीम से संपर्क करें।",
  },
  TPIN_REQUIRED: { en: "Enter your TPIN to continue.", hi: "आगे बढ़ने के लिए अपना TPIN डालें।" },
  TPIN_SAME_AS_PIN: {
    en: "Choose a TPIN that's different from your PIN.",
    hi: "अपने PIN से अलग TPIN चुनें।",
  },
  TPIN_SETUP_REQUIRED: {
    en: "Set up your TPIN to continue.",
    hi: "आगे बढ़ने के लिए अपना TPIN सेट करें।",
  },
  TRANSACTION_NOT_FOUND: {
    en: "We couldn't find that transaction. Check your transaction history.",
    hi: "वह लेन-देन नहीं मिला। अपना लेन-देन इतिहास देखें।",
  },
  TWO_FACTOR_REQUIRED: {
    en: "Complete the sign-in verification to continue.",
    hi: "आगे बढ़ने के लिए साइन इन का सत्यापन पूरा करें।",
  },
  UNSUPPORTED_FILE: {
    en: "Upload a PNG, JPEG or PDF file.",
    hi: "PNG, JPEG या PDF फ़ाइल अपलोड करें।",
  },
  UNSUPPORTED_MEDIA_TYPE: {
    en: "Choose a supported file type and try again.",
    hi: "समर्थित फ़ाइल फ़ॉर्मैट चुनें और फिर कोशिश करें।",
  },
  UPI_COLLECTION_NOT_FOUND: {
    en: "We couldn't find that UPI collection.",
    hi: "वह UPI कलेक्शन नहीं मिला।",
  },
  UPI_DUPLICATE_COLLECTION: {
    en: "A QR for this customer and amount is already waiting for payment. Use the existing QR.",
    hi: "इस ग्राहक और रकम के लिए एक QR पहले से भुगतान का इंतज़ार कर रहा है। उसी QR का इस्तेमाल करें।",
  },
  UPI_LIMIT_EXCEEDED: {
    en: "You've reached the daily UPI cash withdrawal limit.",
    hi: "UPI से नकद निकासी की आज की सीमा पूरी हो गई है।",
  },
  UPI_MOBILE_INVALID: {
    en: "Enter the customer's valid mobile number.",
    hi: "ग्राहक का सही मोबाइल नंबर डालें।",
  },
  UPI_QR_EXPIRED: {
    en: "This QR has expired. Create a new one to continue.",
    hi: "इस QR की समय सीमा खत्म हो गई है। आगे बढ़ने के लिए नया QR बनाएँ।",
  },
  UPI_SERVICE_DISABLED: {
    en: "UPI cash withdrawal isn't enabled for your account.",
    hi: "आपके खाते के लिए UPI से नकद निकासी चालू नहीं है।",
  },
  UPI_STATE_INVALID: {
    en: "You can no longer cancel this UPI collection. Check its current status.",
    hi: "अब आप यह UPI कलेक्शन रद्द नहीं कर सकते। इसकी मौजूदा स्थिति देखें।",
  },
  UPSTREAM_INVALID: {
    en: "We couldn't load the requested KYC details. Try again later.",
    hi: "माँगी गई KYC जानकारी नहीं खुल सकी। बाद में फिर कोशिश करें।",
  },
  FIELD_SUPPORT_SERVICE: {
    en: "Choose an enabled payment service.",
    hi: "कोई चालू भुगतान सेवा चुनें।",
  },
  FIELD_SUPPORT_TRANSACTION_REQUIRED: {
    en: "Enter the transaction ID.",
    hi: "लेनदेन आईडी दर्ज करें।",
  },
  FIELD_SUPPORT_TRANSACTION_NOT_FOUND: {
    en: "No transaction with this ID was found for the selected service.",
    hi: "चुनी गई सेवा में इस आईडी का कोई लेनदेन नहीं मिला।",
  },
  SUPPORT_TICKET_RESOLVED: {
    en: "This complaint is resolved. You can no longer add remarks.",
    hi: "यह शिकायत हल हो चुकी है। अब आप टिप्पणी नहीं जोड़ सकते।",
  },
  VALIDATION_ERROR: {
    en: "Check the information you submitted and try again.",
    hi: "आपने जो जानकारी भरी है उसे जाँचें और फिर कोशिश करें।",
  },
  VERIFICATION_INVALID: {
    en: "We couldn't confirm the bank account verification. Verify it again.",
    hi: "बैंक खाते के सत्यापन की पुष्टि नहीं हो सकी। दोबारा सत्यापन करें।",
  },
  WALLET_NOT_FOUND: {
    en: "We couldn't find your wallet. Contact support for help.",
    hi: "आपका वॉलेट नहीं मिला। मदद के लिए सहायता टीम से संपर्क करें।",
  },
  WEAK_PASSWORD: {
    en: "Choose a less predictable password.",
    hi: "ऐसा पासवर्ड चुनें जिसका अंदाज़ा लगाना मुश्किल हो।",
  },
  RECHARGE_SUCCESS: {
    en: "Recharge completed.",
    hi: "रीचार्ज पूरा हो गया है।",
  },
  RECHARGE_PENDING: {
    en: "Recharge is processing. Check Today for the latest status.",
    hi: "रीचार्ज प्रोसेस हो रहा है। ताज़ा स्थिति देखने के लिए टुडे जाँचें।",
  },
  RECHARGE_FAILED: {
    en: "Recharge failed.",
    hi: "रीचार्ज पूरा नहीं हो सका।",
  },
  RECHARGE_REVERSED: {
    en: "Recharge was reversed. Check your wallet for the refund.",
    hi: "रीचार्ज वापस कर दिया गया है। रिफंड के लिए अपना वॉलेट देखें।",
  },
  BBPS_SUCCESS: {
    en: "Bill payment completed.",
    hi: "बिल भुगतान पूरा हो गया है।",
  },
  BBPS_PENDING: {
    en: "Bill payment is processing. Check Today for the latest status.",
    hi: "बिल भुगतान प्रोसेस हो रहा है। ताज़ा स्थिति देखने के लिए टुडे जाँचें।",
  },
  BBPS_FAILED: {
    en: "Bill payment failed.",
    hi: "बिल भुगतान पूरा नहीं हो सका।",
  },
  BBPS_REVERSED: {
    en: "Bill payment was reversed. Check your wallet for the refund.",
    hi: "बिल भुगतान वापस कर दिया गया है। रिफंड के लिए अपना वॉलेट देखें।",
  },
  DMT_SUCCESS: {
    en: "Transfer completed.",
    hi: "ट्रांसफ़र पूरा हो गया है।",
  },
  DMT_PENDING: {
    en: "Transfer is processing. We will update this status shortly.",
    hi: "ट्रांसफ़र प्रोसेस हो रहा है। हम जल्द ही स्थिति अपडेट करेंगे।",
  },
  DMT_FAILED: {
    en: "Transfer failed.",
    hi: "ट्रांसफ़र पूरा नहीं हो सका।",
  },
  DMT_REVERSED: {
    en: "Transfer was reversed. Check your wallet for the refund.",
    hi: "ट्रांसफ़र वापस कर दिया गया है। रिफंड के लिए अपना वॉलेट देखें।",
  },
  AEPS_SUCCESS: {
    en: "AePS transaction completed.",
    hi: "AePS लेन-देन पूरा हो गया है।",
  },
  AEPS_PENDING: {
    en: "AePS transaction is processing. Check the status before trying again.",
    hi: "AePS लेन-देन प्रोसेस हो रहा है। दोबारा कोशिश करने से पहले स्थिति जाँचें।",
  },
  AEPS_FAILED: {
    en: "AePS transaction failed.",
    hi: "AePS लेन-देन पूरा नहीं हो सका।",
  },
  AEPS_REVERSED: {
    en: "AePS transaction was reversed.",
    hi: "AePS लेन-देन वापस कर दिया गया है।",
  },
  SETTLEMENT_SUCCESS: {
    en: "Settlement completed.",
    hi: "सेटलमेंट पूरा हो गया है।",
  },
  SETTLEMENT_PENDING: {
    en: "Settlement is processing. We'll update this when bank details are ready.",
    hi: "सेटलमेंट प्रोसेस हो रहा है। बैंक की जानकारी मिलने पर हम इसे अपडेट करेंगे।",
  },
  SETTLEMENT_FAILED: {
    en: "Settlement failed.",
    hi: "सेटलमेंट पूरा नहीं हो सका।",
  },
  SETTLEMENT_REVERSED: {
    en: "Settlement was reversed. Check your wallet for the refund.",
    hi: "सेटलमेंट वापस कर दिया गया है। रिफंड के लिए अपना वॉलेट देखें।",
  },
  CREDIT_SUCCESS: {
    en: "Credit request approved. Your wallet has been updated.",
    hi: "क्रेडिट अनुरोध मंज़ूर हो गया है। आपका वॉलेट अपडेट कर दिया गया है।",
  },
  CREDIT_PENDING: {
    en: "Credit request submitted. We'll update your wallet after it is approved.",
    hi: "क्रेडिट अनुरोध जमा हो गया है। मंज़ूरी के बाद आपका वॉलेट अपडेट होगा।",
  },
  CREDIT_FAILED: {
    en: "Credit request could not be completed.",
    hi: "क्रेडिट अनुरोध पूरा नहीं हो सका।",
  },
  UPI_SUCCESS: {
    en: "UPI collection completed. Your wallet has been credited.",
    hi: "UPI कलेक्शन पूरा हो गया है। राशि आपके वॉलेट में जोड़ दी गई है।",
  },
  UPI_PENDING: {
    en: "Waiting for the customer to complete the UPI payment.",
    hi: "ग्राहक द्वारा UPI भुगतान पूरा करने का इंतज़ार है।",
  },
  UPI_FAILED: {
    en: "UPI collection failed.",
    hi: "UPI कलेक्शन पूरा नहीं हो सका।",
  },
  UPI_EXPIRED: {
    en: "The UPI QR expired before payment was completed.",
    hi: "भुगतान पूरा होने से पहले UPI QR की समय सीमा खत्म हो गई।",
  },
  UPI_CANCELLED: {
    en: "The UPI collection was cancelled.",
    hi: "UPI कलेक्शन रद्द कर दिया गया है।",
  },
  UPI_LATE_REFUNDED: {
    en: "Payment arrived after the QR expired and was refunded to the customer.",
    hi: "QR की समय सीमा खत्म होने के बाद भुगतान आया, जिसे ग्राहक को वापस कर दिया गया।",
  },
  UPI_LATE_CREDITED: {
    en: "Payment arrived after the QR expired and was credited to your wallet.",
    hi: "QR की समय सीमा खत्म होने के बाद भुगतान आया और आपके वॉलेट में जोड़ दिया गया।",
  },
  PG_SUCCESS: {
    en: "Payment completed. View the receipt here or in Today.",
    hi: "भुगतान पूरा हो गया है। रसीद यहाँ या टुडे में देखें।",
  },
  PG_PENDING: {
    en: "Payment is processing. Check this screen or Today before trying again.",
    hi: "भुगतान प्रोसेस हो रहा है। दोबारा कोशिश से पहले यह स्क्रीन या टुडे जाँचें।",
  },
  PG_FAILED: {
    en: "Payment did not complete. Check Today before trying again.",
    hi: "भुगतान पूरा नहीं हो सका। दोबारा कोशिश से पहले टुडे जाँचें।",
  },
  PG_EXPIRED: {
    en: "The payment session expired without confirmation. Check Today before trying again.",
    hi: "पुष्टि के बिना भुगतान सत्र की समय सीमा खत्म हो गई। दोबारा कोशिश से पहले टुडे जाँचें।",
  },
  INSURANCE_SUCCESS: {
    en: "LIC premium payment completed.",
    hi: "LIC प्रीमियम भुगतान पूरा हो गया है।",
  },
  INSURANCE_PENDING: {
    en: "LIC premium payment is processing. Check Today for the latest status.",
    hi: "LIC प्रीमियम भुगतान प्रोसेस हो रहा है। ताज़ा स्थिति के लिए टुडे जाँचें।",
  },
  INSURANCE_FAILED: {
    en: "LIC premium payment failed.",
    hi: "LIC प्रीमियम भुगतान पूरा नहीं हो सका।",
  },
  CMS_SUCCESS: {
    en: "Cash collection payment completed.",
    hi: "कलेक्शन भुगतान पूरा हो गया है।",
  },
  CMS_PENDING: {
    en: "Cash collection payment is processing. Check Today for the latest status.",
    hi: "कलेक्शन भुगतान प्रोसेस हो रहा है। ताज़ा स्थिति के लिए टुडे जाँचें।",
  },
  CMS_FAILED: {
    en: "Cash collection payment failed.",
    hi: "कलेक्शन भुगतान पूरा नहीं हो सका।",
  },
  NETWORK_SUCCESS: {
    en: "Network transfer completed.",
    hi: "नेटवर्क ट्रांसफ़र पूरा हो गया है।",
  },
  NETWORK_PENDING: {
    en: "Network transfer is processing. Check Today for the latest status.",
    hi: "नेटवर्क ट्रांसफ़र प्रोसेस हो रहा है। ताज़ा स्थिति के लिए टुडे जाँचें।",
  },
  NETWORK_FAILED: {
    en: "Network transfer failed.",
    hi: "नेटवर्क ट्रांसफ़र पूरा नहीं हो सका।",
  },
  DEVICE_BOOKING_PENDING: {
    en: "Device booking is processing. Its status will update shortly.",
    hi: "डिवाइस बुकिंग प्रोसेस हो रही है। इसकी स्थिति जल्द ही अपडेट होगी।",
  },
  DEVICE_BOOKING_FAILED: {
    en: "Device booking failed.",
    hi: "डिवाइस बुकिंग पूरी नहीं हो सकी।",
  },
  DEVICE_BOOKING_BOOKED: {
    en: "Device booked.",
    hi: "डिवाइस बुक हो गया है।",
  },
  DEVICE_BOOKING_DISPATCHED: {
    en: "Device has been dispatched.",
    hi: "डिवाइस भेज दिया गया है।",
  },
  DEVICE_BOOKING_DELIVERED: {
    en: "Device has been delivered.",
    hi: "डिवाइस डिलीवर हो गया है।",
  },
  DEVICE_BOOKING_CANCELLED: {
    en: "Device booking was cancelled.",
    hi: "डिवाइस बुकिंग रद्द कर दी गई है।",
  },
  DEVICE_BOOKING_REFUNDED: {
    en: "Device booking was refunded.",
    hi: "डिवाइस बुकिंग का रिफंड कर दिया गया है।",
  },
  SUBAGENT_CREATED: {
    en: "Sub-agent added.",
    hi: "सब-एजेंट जोड़ दिया गया है।",
  },
  SUBAGENT_UPDATED: {
    en: "Sub-agent details updated.",
    hi: "सब-एजेंट की जानकारी अपडेट हो गई है।",
  },
  INSUFFICIENT_BALANCE: {
    en: "Your wallet balance is too low for this transaction. Add funds and try again.",
    hi: "इस लेन-देन के लिए आपके वॉलेट में पर्याप्त बैलेंस नहीं है। बैलेंस जोड़ें और दोबारा कोशिश करें।",
  },
  LIMIT_EXCEEDED: {
    en: "This transaction exceeds the allowed limit. Try a smaller amount or try again later.",
    hi: "यह लेन-देन तय सीमा से अधिक है। कम रकम डालें या बाद में कोशिश करें।",
  },
  PARTNER_DECLINED: {
    en: "The partner bank or operator declined this request. Check the details or try again later.",
    hi: "पार्टनर बैंक या ऑपरेटर ने यह अनुरोध अस्वीकार कर दिया है। विवरण जाँचें या बाद में कोशिश करें।",
  },
  PARTNER_TIMEOUT: {
    en: "The partner did not respond in time. Check Today for the final status before trying again.",
    hi: "पार्टनर से समय पर जवाब नहीं मिला। दोबारा कोशिश करने से पहले टुडे में अंतिम स्थिति जाँचें।",
  },
  PARTNER_REVERSED: {
    en: "The transaction was reversed by the partner and the amount has been returned to your wallet.",
    hi: "पार्टनर द्वारा यह लेन-देन रिवर्स कर दिया गया है और राशि आपके वॉलेट में वापस कर दी गई है।",
  },
  DEADLINE_EXCEEDED: {
    en: "This request expired before it could be processed. Try again.",
    hi: "प्रोसेस होने से पहले इस अनुरोध की समय-सीमा समाप्त हो गई। दोबारा कोशिश करें।",
  },
  UTR_NOT_FOUND: {
    en: "The deposit UTR could not be matched. Check the reference and submit a new request.",
    hi: "जमा किया गया UTR मिलान नहीं हो सका। संदर्भ जाँचें और नया अनुरोध भेजें।",
  },
  AMOUNT_MISMATCH: {
    en: "The deposit amount did not match the credit request. Check the receipt and submit a new request.",
    hi: "जमा राशि क्रेडिट अनुरोध से मेल नहीं खाती। रसीद जाँचें और नया अनुरोध भेजें।",
  },
  CANCELLED: {
    en: "The request was cancelled.",
    hi: "अनुरोध रद्द कर दिया गया है।",
  },
  CONFIG_VERSION_STALE: {
    en: "A newer form configuration is available. Refresh and try again.",
    hi: "फ़ॉर्म का नया संस्करण उपलब्ध है। रीफ़्रेश करके दोबारा कोशिश करें।",
  },
  SDK_TOKEN_REQUIRED: {
    en: "A valid SDK bearer token is required.",
    hi: "मान्य SDK टोकन आवश्यक है।",
  },
  SDK_CLIENT_AUTH_FAILED: {
    en: "Client authentication failed.",
    hi: "क्लाइंट प्रमाणीकरण विफल रहा।",
  },
  SDK_CLIENT_DISABLED: {
    en: "This SDK client is disabled.",
    hi: "यह SDK क्लाइंट अक्षम है।",
  },
  SDK_JOURNEY_FORBIDDEN: {
    en: "You do not have access to this journey.",
    hi: "आपको इस जर्नी की अनुमति नहीं है।",
  },
  SDK_JOURNEY_NOT_FOUND: {
    en: "Journey configuration was not found.",
    hi: "जर्नी कॉन्फ़िगरेशन नहीं मिला।",
  },
  SDK_BRAND_NOT_FOUND: {
    en: "Brand configuration is unavailable.",
    hi: "ब्रांड कॉन्फ़िगरेशन उपलब्ध नहीं है।",
  },
  SDK_CONFIG_CORRUPT: {
    en: "Configuration could not be loaded. Contact support.",
    hi: "कॉन्फ़िगरेशन लोड नहीं हो सका। सहायता टीम से संपर्क करें।",
  },
  SDK_OPTION_SOURCE_NOT_FOUND: {
    en: "The requested option list was not found.",
    hi: "अनुरोधित विकल्प सूची नहीं मिली।",
  },
  SDK_FILE_UNSUPPORTED: {
    en: "Upload a valid JPEG, PNG, or PDF file.",
    hi: "मान्य JPEG, PNG या PDF फ़ाइल अपलोड करें।",
  },
  SDK_FILE_TOO_LARGE: {
    en: "File exceeds the 5 MiB size limit.",
    hi: "फ़ाइल 5 MiB की सीमा से बड़ी है।",
  },
  SDK_FILE_INVALID: {
    en: "One or more attached files are invalid or already used.",
    hi: "संलग्न फ़ाइलों में से एक या अधिक अमान्य हैं या पहले से उपयोग हो चुकी हैं।",
  },
  SDK_IDEMPOTENCY_CONFLICT: {
    en: "This Idempotency-Key was already used with a different request.",
    hi: "यह Idempotency-Key पहले ही किसी अलग अनुरोध के साथ उपयोग की जा चुकी है।",
  },
  SDK_VALIDATION_FAILED: {
    en: "Check the highlighted fields and try again.",
    hi: "चिह्नित फ़ील्ड जाँचें और दोबारा कोशिश करें।",
  },
  SDK_SUBMISSION_ACCEPTED: {
    en: "Your submission has been recorded.",
    hi: "आपका विवरण सफलतापूर्वक दर्ज हो गया है।",
  },
  SDK_TRAIL_INVALID: {
    en: "One or more location points are invalid.",
    hi: "एक या अधिक लोकेशन बिंदु अमान्य हैं।",
  },
  SALES_PUNCH_OPEN: {
    en: "You have already punched in. Punch out first.",
    hi: "आप पहले ही पंच इन कर चुके हैं। पहले पंच आउट करें।",
  },
  SALES_PUNCH_REQUIRED: {
    en: "Punch in before you punch out.",
    hi: "पंच आउट करने से पहले पंच इन करें।",
  },
  SALES_NO_PUNCH_OUT: { en: "No punch out", hi: "पंच आउट नहीं किया गया" },
  SALES_ATTENDANCE_NOT_FOUND: { en: "Attendance not found.", hi: "उपस्थिति नहीं मिली।" },
  SALES_TRAIL_NOT_FOUND: { en: "Location trail not found.", hi: "लोकेशन ट्रेल नहीं मिला।" },
  SDK_ATTENDANCE_CHECKIN_RECORDED: {
    en: "Check-in recorded successfully.",
    hi: "चेक-इन सफलतापूर्वक दर्ज हो गया है।",
  },
  SDK_ATTENDANCE_CHECKOUT_RECORDED: {
    en: "Check-out recorded successfully.",
    hi: "चेक-आउट सफलतापूर्वक दर्ज हो गया है।",
  },
  SDK_ATTENDANCE_ALREADY_RECORDED: {
    en: "Attendance is already recorded for today.",
    hi: "आज की उपस्थिति पहले ही दर्ज की जा चुकी है।",
  },
  SDK_ATTENDANCE_LIVENESS_REQUIRED: {
    en: "Live selfie verification is required to mark attendance.",
    hi: "उपस्थिति दर्ज करने के लिए लाइव सेल्फी सत्यापन आवश्यक है।",
  },
  ATTENDANCE_OUTSIDE_GEOFENCE: {
    en: "You are outside the allowed attendance location.",
    hi: "आप अनुमत उपस्थिति स्थान से बाहर हैं।",
  },
  SDK_TOKEN_WRONG_SURFACE: {
    en: "SDK tokens cannot be used on this endpoint.",
    hi: "इस एंडपॉइंट पर SDK टोकन का उपयोग नहीं किया जा सकता।",
  },
  BBPS_CONSENT_REQUIRED: {
    en: "Accept the BBPS terms before making bill payments.",
    hi: "बिल भुगतान करने से पहले BBPS की शर्तें स्वीकार करें।",
  },
  COMPLAINT_ALREADY_EXISTS: {
    en: "A complaint has already been raised for this transaction.",
    hi: "इस लेन-देन के लिए पहले ही शिकायत दर्ज की जा चुकी है।",
  },
  COMPLAINT_NOT_ALLOWED: {
    en: "Complaints can only be raised for completed BBPS payments.",
    hi: "शिकायत केवल पूरे हो चुके BBPS भुगतानों के लिए ही दर्ज की जा सकती है।",
  },
  CUSTOMER_NOT_FOUND: {
    en: "We couldn't find subscriber details for that number.",
    hi: "इस नंबर के लिए ग्राहक विवरण नहीं मिला।",
  },
  RENEWAL_NOT_FOUND: {
    en: "We couldn't find that insurance renewal.",
    hi: "वह बीमा नवीनीकरण रिकॉर्ड नहीं मिला।",
  },
  APP_UPDATE_REQUIRED: {
    en: "A newer version of the app is required. Update the app to continue.",
    hi: "ऐप का नया वर्ज़न ज़रूरी है। जारी रखने के लिए ऐप अपडेट करें।",
  },
  SALES_CHALLENGE_INVALID: {
    en: "That sign-in request is no longer valid. Start again.",
    hi: "यह साइन-इन अनुरोध अब मान्य नहीं है। फिर से शुरू करें।",
  },
  FIELD_TOKEN_WRONG_SURFACE: {
    en: "This token cannot be used on this service.",
    hi: "यह टोकन इस सेवा पर उपयोग नहीं किया जा सकता।",
  },
  LEAD_RMN_EXISTS: {
    en: "This mobile number already exists.",
    hi: "यह मोबाइल नंबर पहले से मौजूद है।",
  },
  SALES_LEAD_NOT_FOUND: {
    en: "Lead not found.",
    hi: "लीड नहीं मिली।",
  },
  SALES_LEAD_NOT_EDITABLE: {
    en: "This lead can no longer be edited.",
    hi: "इस लीड में अब बदलाव नहीं किया जा सकता।",
  },
  SALES_LEAD_TRANSITION_FORBIDDEN: {
    en: "This lead status change is not allowed.",
    hi: "लीड की स्थिति में यह बदलाव अनुमत नहीं है।",
  },
  SALES_LEAD_REMAP_REJECTED: {
    en: "One or more selected leads cannot be remapped.",
    hi: "चुनी गई एक या अधिक लीड को रीमैप नहीं किया जा सकता।",
  },
  SALES_LEAD_FORBIDDEN: {
    en: "You do not have permission for this lead action.",
    hi: "आपको इस लीड कार्रवाई की अनुमति नहीं है।",
  },
  FIELD_LEAD_CUSTOMER_TYPE: {
    en: "Choose agent or merchant.",
    hi: "एजेंट या मर्चेंट चुनें।",
  },
  FIELD_LEAD_OUTCOME: {
    en: "Choose prospect, onboarding, or not interested.",
    hi: "प्रॉस्पेक्ट, ऑनबोर्डिंग, या रुचि नहीं चुनें।",
  },
  FIELD_LEAD_CUSTOMER_NAME: {
    en: "Enter a valid customer name.",
    hi: "मान्य ग्राहक नाम दर्ज करें।",
  },
  FIELD_LEAD_SHOP_NAME: {
    en: "Enter a valid shop name.",
    hi: "मान्य दुकान का नाम दर्ज करें।",
  },
  FIELD_LEAD_RMN: {
    en: "Enter a valid 10-digit mobile number starting with 6 to 9.",
    hi: "6 से 9 से शुरू होने वाला 10 अंकों का मान्य मोबाइल नंबर दर्ज करें।",
  },
  FIELD_LEAD_SHOP_PHOTO: {
    en: "Upload a valid shop photo.",
    hi: "दुकान की मान्य फ़ोटो अपलोड करें।",
  },
  FIELD_LEAD_SHOP_ADDRESS: {
    en: "Enter a valid shop address.",
    hi: "दुकान का मान्य पता दर्ज करें।",
  },
  FIELD_LEAD_PINCODE: {
    en: "Enter a valid 6-digit pincode.",
    hi: "6 अंकों का मान्य पिनकोड दर्ज करें।",
  },
  FIELD_LEAD_CITY: {
    en: "Enter a valid city.",
    hi: "मान्य शहर दर्ज करें।",
  },
  FIELD_LEAD_DISTRICT: {
    en: "Enter a valid district.",
    hi: "मान्य ज़िला दर्ज करें।",
  },
  FIELD_LEAD_STATE: {
    en: "Enter a valid state.",
    hi: "मान्य राज्य दर्ज करें।",
  },
  FIELD_LEAD_BUSINESS_TYPE: {
    en: "Choose a valid business type.",
    hi: "मान्य व्यवसाय प्रकार चुनें।",
  },
  FIELD_LEAD_BUSINESS_POTENTIAL: {
    en: "Choose a valid business potential.",
    hi: "मान्य व्यवसाय क्षमता चुनें।",
  },
  FIELD_LEAD_REMARKS: {
    en: "Enter valid remarks.",
    hi: "मान्य टिप्पणी दर्ज करें।",
  },
  FIELD_LEAD_NEXT_VISIT_AT: {
    en: "Enter a valid next visit date and time.",
    hi: "अगली विज़िट की मान्य तारीख और समय दर्ज करें।",
  },
  FIELD_LEAD_EMAIL: {
    en: "Enter a valid email address.",
    hi: "मान्य ईमेल पता दर्ज करें।",
  },
  FIELD_LEAD_ALTERNATE_MOBILE: {
    en: "Enter a valid 10-digit alternate mobile number.",
    hi: "10 अंकों का मान्य वैकल्पिक मोबाइल नंबर दर्ज करें।",
  },
  FIELD_LEAD_PRODUCTS_INTERESTED: {
    en: "Choose valid products.",
    hi: "मान्य उत्पाद चुनें।",
  },
  FIELD_LEAD_COMPETITOR: {
    en: "Enter a valid competitor name.",
    hi: "मान्य प्रतिस्पर्धी का नाम दर्ज करें।",
  },
  FIELD_LEAD_SEARCH_CRITERIA: {
    en: "Enter a mobile number or submission date to search.",
    hi: "खोजने के लिए मोबाइल नंबर या सबमिशन तारीख दर्ज करें।",
  },
  FIELD_NEW_OWNER_INVALID: {
    en: "Choose an active employee in your visible line.",
    hi: "अपनी दृश्य रेखा में एक सक्रिय कर्मचारी चुनें।",
  },
  FIELD_LEAD_REMAP_BATCH: {
    en: "Select between 1 and 100 leads to remap.",
    hi: "रीमैप करने के लिए 1 से 100 लीड चुनें।",
  },
  FIELD_LEAD_REMAP_NOT_FOUND: {
    en: "Lead not found or not visible.",
    hi: "लीड नहीं मिली या दृश्य नहीं है।",
  },
  FIELD_LEAD_REMAP_CLOSED: {
    en: "Closed leads cannot be remapped.",
    hi: "बंद लीड को रीमैप नहीं किया जा सकता।",
  },
  SALES_LEAD_TAIL_READ_ONLY: {
    en: "Tail-mapped leads are read-only.",
    hi: "टेल-मैप्ड लीड केवल देखने के लिए हैं।",
  },
  FIELD_LEAD_RMN_LOCKED: {
    en: "Mobile number can only be changed while the lead is new.",
    hi: "मोबाइल नंबर केवल तब बदला जा सकता है जब लीड नई हो।",
  },
  SALES_DSR_FORBIDDEN: {
    en: "You do not have permission to view daily sales activity.",
    hi: "आपको दैनिक बिक्री गतिविधि देखने की अनुमति नहीं है।",
  },
  SALES_DSR_NOT_FOUND: { en: "Employee not found.", hi: "कर्मचारी नहीं मिला।" },
  SALES_REPORTS_FORBIDDEN: {
    en: "You do not have permission to view reports.",
    hi: "आपको रिपोर्ट देखने की अनुमति नहीं है।",
  },
  SALES_REPORT_NOT_FOUND: {
    en: "This report is not available to you.",
    hi: "यह रिपोर्ट आपके लिए उपलब्ध नहीं है।",
  },
  SALES_REPORT_CHANGED: {
    en: "This report was updated. Open it again.",
    hi: "यह रिपोर्ट बदल गई है। इसे फिर से खोलें।",
  },
  SALES_REPORT_FILE_ONLY: {
    en: "This report is available only as a file.",
    hi: "यह रिपोर्ट केवल फ़ाइल के रूप में मिलती है।",
  },
  SALES_REPORT_TOO_LARGE: {
    en: "This report took too long. Choose fewer days or more filters.",
    hi: "रिपोर्ट में बहुत समय लगा। कम दिन या ज़्यादा फ़िल्टर चुनें।",
  },
  SALES_REPORT_NO_FILE: {
    en: "This report cannot be downloaded this way.",
    hi: "यह रिपोर्ट इस तरह डाउनलोड नहीं हो सकती।",
  },
  SALES_REPORT_FILE_TOO_LONG: {
    en: "There are too many rows to download at once. Choose fewer days or more filters.",
    hi: "एक साथ डाउनलोड के लिए पंक्तियाँ बहुत ज़्यादा हैं। कम दिन या ज़्यादा फ़िल्टर चुनें।",
  },
  SALES_REPORT_EXPORT_BUSY: {
    en: "Your last file is still being prepared. Try again when it is ready.",
    hi: "आपकी पिछली फ़ाइल अभी तैयार हो रही है। उसके बाद फिर कोशिश करें।",
  },
  SALES_REPORT_EXPORT_NOT_FOUND: {
    en: "This file is not available to you.",
    hi: "यह फ़ाइल आपके लिए उपलब्ध नहीं है।",
  },
  SALES_REPORT_EXPORT_NOT_READY: {
    en: "This file is not ready.",
    hi: "यह फ़ाइल तैयार नहीं है।",
  },
  SALES_REPORT_EXPORT_EXPIRED: {
    en: "This file has expired. Prepare it again.",
    hi: "इस फ़ाइल का समय खत्म हो गया है। इसे फिर से तैयार करें।",
  },
  FIELD_REPORT_REQUIRED: { en: "Choose a value.", hi: "एक मान चुनें।" },
  FIELD_REPORT_VALUE: { en: "Choose a valid value.", hi: "मान्य मान चुनें।" },
  FIELD_REPORT_DATE: { en: "Choose valid dates.", hi: "मान्य तारीखें चुनें।" },
  FIELD_REPORT_RANGE: {
    en: "Choose at most {days} days, with the start date first.",
    hi: "अधिकतम {days} दिन चुनें, शुरुआती तारीख पहले हो।",
  },
  FIELD_DSR_DATE: { en: "Choose a valid date up to today.", hi: "आज तक की मान्य तारीख चुनें।" },
  FIELD_DSR_RANGE: {
    en: "Choose an end date on or after the start date, within 31 days including both dates.",
    hi: "अंतिम तारीख शुरुआती तारीख से पहले नहीं हो सकती। दोनों तारीखें मिलाकर अधिकतम 31 दिन चुनें।",
  },
  DSR_PUNCH_IN: { en: "Punch in", hi: "पंच इन" },
  DSR_PUNCH_OUT: { en: "Punch out", hi: "पंच आउट" },
  DSR_LEAD_CREATED: { en: "Lead created", hi: "लीड बनाई गई" },
  DSR_LEAD_STATUS_CHANGE: { en: "Lead status changed", hi: "लीड की स्थिति बदली" },
  DSR_LEAD_VISIT: { en: "Lead visit", hi: "लीड विज़िट" },
  DSR_AGENT_VISIT: { en: "Agent visit", hi: "एजेंट विज़िट" },
  DSR_OVERDUE_CALL: { en: "Overdue call", hi: "बकाया ऋण कॉल" },
  DSR_OVERDUE_VISIT: { en: "Overdue visit", hi: "बकाया ऋण विज़िट" },
  DSR_NEW: { en: "New", hi: "नई" },
  DSR_ONBOARDING_IN_PROGRESS: { en: "Onboarding in progress", hi: "ऑनबोर्डिंग जारी है" },
  DSR_KYC_SUBMITTED: { en: "KYC submitted", hi: "केवाईसी जमा हुई" },
  DSR_APPROVED: { en: "Approved", hi: "स्वीकृत" },
  DSR_REJECTED: { en: "Rejected", hi: "अस्वीकृत" },
  DSR_NOT_INTERESTED: { en: "Not interested", hi: "रुचि नहीं है" },
  SALES_TEAM_FORBIDDEN: {
    en: "You do not have permission to view the sales team.",
    hi: "आपको सेल्स टीम देखने की अनुमति नहीं है।",
  },
  SALES_TEAM_MANAGER_NOT_FOUND: {
    en: "Manager not found.",
    hi: "मैनेजर नहीं मिला।",
  },
  SALES_ASSIST_NOT_OWNER: {
    en: "Only the lead owner can start assisted onboarding.",
    hi: "केवल लीड का मालिक ही असिस्टेड ऑनबोर्डिंग शुरू कर सकता है।",
  },
  SALES_ASSIST_STATUS_UNAVAILABLE: {
    en: "Assisted onboarding is not available for this lead status.",
    hi: "इस लीड स्थिति के लिए असिस्टेड ऑनबोर्डिंग उपलब्ध नहीं है।",
  },
  SALES_ASSIST_EMPLOYEE_RMN_FORBIDDEN: {
    en: "This mobile number belongs to an employee and cannot be onboarded.",
    hi: "यह मोबाइल नंबर एक कर्मचारी का है और इसे ऑनबोर्ड नहीं किया जा सकता।",
  },
  SALES_ASSIST_AGENT_ALREADY_EXISTS: {
    en: "An agent is already registered with this mobile number.",
    hi: "इस मोबाइल नंबर से पहले से एक एजेंट पंजीकृत है।",
  },
  SALES_LEAD_APPLICATION_CONFLICT: {
    en: "This lead is already linked to another application.",
    hi: "यह लीड पहले से किसी अन्य आवेदन से जुड़ी हुई है।",
  },
  VERSION_CONFLICT: {
    en: "This record was updated elsewhere. Refresh and try again.",
    hi: "यह रिकॉर्ड कहीं और अपडेट हो गया है। रिफ़्रेश करके फिर कोशिश करें।",
  },
  ASSIST_TICKET_INVALID: {
    en: "This assisted onboarding ticket is invalid or expired.",
    hi: "यह असिस्टेड ऑनबोर्डिंग टिकट अमान्य या समाप्त हो गया है।",
  },
  ASSIST_TICKET_RMN_MISMATCH: {
    en: "The mobile number does not match the lead.",
    hi: "मोबाइल नंबर लीड से मेल नहीं खाता।",
  },
  ASSIST_APPLICATION_SUBMITTED: {
    en: "Submitted application details cannot be viewed in an assisted session.",
    hi: "सबमिट किए गए आवेदन का विवरण असिस्टेड सत्र में नहीं देखा जा सकता।",
  },
  SALES_JOINER_FORBIDDEN: {
    en: "You do not have permission to view joiners.",
    hi: "आपको जॉइनर देखने की अनुमति नहीं है।",
  },
  SALES_JOINER_NOT_FOUND: {
    en: "Joiner not found.",
    hi: "जॉइनर नहीं मिला।",
  },
  SALES_OVERDUE_FORBIDDEN: {
    en: "You cannot perform this action on this loan.",
    hi: "आप इस ऋण पर यह कार्रवाई नहीं कर सकते।",
  },
  SALES_OVERDUE_NOT_FOUND: {
    en: "This loan or photo is no longer available to you. Refresh the list.",
    hi: "यह ऋण या फ़ोटो अब आपके लिए उपलब्ध नहीं है। सूची रीफ़्रेश करें।",
  },
  SALES_OVERDUE_CHANGED: {
    en: "This loan left the list or moved to another employee. Refresh the list.",
    hi: "यह ऋण सूची से हट गया है या किसी दूसरे कर्मचारी को सौंप दिया गया है। सूची रीफ़्रेश करें।",
  },
  FIELD_OVERDUE_DPD: {
    en: "Maximum DPD must be at least the minimum.",
    hi: "अधिकतम डीपीडी न्यूनतम से कम नहीं हो सकता।",
  },
  FIELD_OVERDUE_OUTCOME: {
    en: "Select an active outcome.",
    hi: "सक्रिय परिणाम चुनें।",
  },
  FIELD_OVERDUE_NEXT: {
    en: "Enter the next follow-up date and time.",
    hi: "अगले फ़ॉलो-अप की तारीख़ और समय दर्ज करें।",
  },
  FIELD_OVERDUE_AMOUNT: {
    en: "Enter an amount above zero.",
    hi: "शून्य से अधिक राशि दर्ज करें।",
  },
  FIELD_OVERDUE_PROOF: {
    en: "Upload a valid payment proof photo.",
    hi: "भुगतान के प्रमाण की सही फ़ोटो अपलोड करें।",
  },
  FIELD_OVERDUE_PAID: {
    en: "Remove the non-payment reason for a payment.",
    hi: "भुगतान होने पर भुगतान न करने का कारण हटाएँ।",
  },
  FIELD_OVERDUE_UNPAID: {
    en: "Remove the amount and proof if no payment was made.",
    hi: "भुगतान न होने पर राशि और प्रमाण हटाएँ।",
  },
  FIELD_OVERDUE_REASON: {
    en: "Select a reason for non-payment.",
    hi: "भुगतान न करने का कारण चुनें।",
  },
  FIELD_OVERDUE_REMARKS: {
    en: "Enter remarks for non-payment.",
    hi: "भुगतान न करने पर टिप्पणी दर्ज करें।",
  },
  SALES_VISIT_FORBIDDEN: {
    en: "You do not have permission for this visit action.",
    hi: "आपको इस विज़िट कार्रवाई की अनुमति नहीं है।",
  },
  SALES_VISIT_NOT_FOUND: {
    en: "Visit or subject not found.",
    hi: "विज़िट या विषय नहीं मिला।",
  },
  SALES_VISIT_TAIL_READ_ONLY: {
    en: "Tail-mapped subjects are read-only.",
    hi: "टेल-मैप्ड विषय केवल देखने के लिए हैं।",
  },
  SALES_VISIT_SUBJECT_CLOSED: {
    en: "Visits can only be recorded on open leads or joiners.",
    hi: "विज़िट केवल खुले लीड या जॉइनर पर ही दर्ज की जा सकती है।",
  },
  FIELD_JOINER_CURSOR: {
    en: "Invalid paging cursor.",
    hi: "अमान्य पेजिंग कर्सर।",
  },
  FIELD_JOINER_OWNER: {
    en: "Select a valid owner.",
    hi: "सही मालिक चुनें।",
  },
  FIELD_VISIT_SUBJECT_TYPE: {
    en: "Select a valid subject type.",
    hi: "सही विषय प्रकार चुनें।",
  },
  FIELD_VISIT_SUBJECT_ID: {
    en: "Select a valid subject.",
    hi: "सही विषय चुनें।",
  },
  FIELD_VISIT_SHOP_PHOTO: {
    en: "Upload a valid shop photo.",
    hi: "सही दुकान की फ़ोटो अपलोड करें।",
  },
  FIELD_VISIT_OUTCOME: {
    en: "Select a valid visit outcome.",
    hi: "सही विज़िट परिणाम चुनें।",
  },
  FIELD_VISIT_REMARKS: {
    en: "Remarks must be 500 characters or fewer.",
    hi: "टिप्पणी 500 अक्षरों या उससे कम की होनी चाहिए।",
  },
  FIELD_VISIT_NEXT_VISIT_AT: {
    en: "Enter a valid next visit date and time.",
    hi: "अगली विज़िट की सही तारीख़ और समय दर्ज करें।",
  },
  FIELD_VISIT_CURSOR: {
    en: "Invalid paging cursor.",
    hi: "अमान्य पेजिंग कर्सर।",
  },
} satisfies Record<CoreErrorCode, Record<MessageLanguage, string>> &
  Record<string, Record<MessageLanguage, string>>;
