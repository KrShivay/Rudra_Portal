export const overdueMessages = {
  OVERDUE_IMPORT_HEADER_EMPTY: {
    en: "CSV header row is empty.",
    hi: "CSV हेडर पंक्ति खाली है।",
  },
  OVERDUE_IMPORT_INVALID_HEADERS: {
    en: "CSV headers do not match the overdue template.",
    hi: "CSV हेडर ओवरड्यू टेम्पलेट से मेल नहीं खाते।",
  },
  OVERDUE_IMPORT_MALFORMED_CSV: {
    en: "The CSV file has broken quotes.",
    hi: "CSV फ़ाइल में उद्धरण चिह्न गलत हैं।",
  },
  OVERDUE_IMPORT_EMPTY_FILE: {
    en: "The CSV file is empty.",
    hi: "CSV फ़ाइल खाली है।",
  },
  OVERDUE_IMPORT_NO_ROWS: {
    en: "The CSV file contains no overdue loan rows.",
    hi: "CSV फ़ाइल में कोई ओवरड्यू लोन पंक्ति नहीं है।",
  },
  OVERDUE_IMPORT_TOO_MANY_ROWS: {
    en: "The CSV file exceeds the maximum allowed rows.",
    hi: "CSV फ़ाइल में अनुमत अधिकतम पंक्तियों से अधिक हैं।",
  },
  OVERDUE_IMPORT_DIGEST_MISMATCH: {
    en: "Preview the file again before importing.",
    hi: "आयात से पहले फ़ाइल फिर जाँचें।",
  },
  OVERDUE_IMPORT_VALIDATION_FAILED: {
    en: "Overdue import validation failed.",
    hi: "ओवरड्यू आयात जाँच विफल रही।",
  },
  OVERDUE_IMPORT_OLDER_AS_OF_DATE: {
    en: "An as_of_date older than the last committed upload is not allowed.",
    hi: "पिछले अपलोड से पुरानी as_of_date की अनुमति नहीं है।",
  },
  OVERDUE_IMPORT_CONFIRM_REQUIRED: {
    en: "More than half of the listed loans would leave the list. Explicit confirmation is required.",
    hi: "आधे से अधिक सूचीबद्ध लोन सूची से हट जाएंगे। स्पष्ट पुष्टि आवश्यक है।",
  },
  OVERDUE_IMPORT_CONFLICT: {
    en: "Another overdue upload is already in progress. Try again.",
    hi: "एक अन्य ओवरड्यू अपलोड पहले से चल रहा है। दोबारा कोशिश करें।",
  },
  OVERDUE_BATCH_NOT_FOUND: {
    en: "Overdue upload batch not found.",
    hi: "ओवरड्यू अपलोड बैच नहीं मिला।",
  },
  FIELD_INVALID_CSV_HEADERS: {
    en: "Check the CSV column headers.",
    hi: "CSV कॉलम हेडर जाँचें।",
  },
  FIELD_INVALID_CSV: {
    en: "Check the CSV file format.",
    hi: "CSV फ़ाइल फ़ॉर्मैट जाँचें।",
  },
  FIELD_NO_ROWS: {
    en: "Add at least one overdue loan row.",
    hi: "कम से कम एक ओवरड्यू लोन पंक्ति जोड़ें।",
  },
  FIELD_TOO_MANY_ROWS: {
    en: "Reduce the number of rows in the CSV file.",
    hi: "CSV फ़ाइल में पंक्तियों की संख्या कम करें।",
  },
  FIELD_DIGEST_MISMATCH: {
    en: "Preview the file again before importing.",
    hi: "आयात से पहले फ़ाइल फिर जाँचें।",
  },
  FIELD_IMPORT_VALIDATION_FAILED: {
    en: "Fix the row errors shown in the preview.",
    hi: "पूर्वावलोकन में दिखाए गए पंक्ति दोष ठीक करें।",
  },
  FIELD_OVERDUE_OLDER_AS_OF_DATE: {
    en: "Use an as_of_date on or after the last committed upload.",
    hi: "पिछले अपलोड की तारीख या उसके बाद की तारीख चुनें।",
  },
  FIELD_OVERDUE_CONFIRM_REQUIRED: {
    en: "Confirm removing more than half of the listed loans.",
    hi: "आधे से अधिक सूचीबद्ध लोन हटाने की पुष्टि करें।",
  },
  FIELD_OVERDUE_DUPLICATE_LOAN_ID: {
    en: "Duplicate loan_id in this file.",
    hi: "इस फ़ाइल में loan_id दोहराया गया है।",
  },
  FIELD_OVERDUE_CUSTOMER_TYPE_INVALID: {
    en: "Customer type must be agent or merchant.",
    hi: "ग्राहक प्रकार agent या merchant होना चाहिए।",
  },
  FIELD_OVERDUE_AMOUNT_INVALID: {
    en: "Enter an amount above 0 with at most 2 decimals.",
    hi: "0 से अधिक राशि दर्ज करें (अधिकतम 2 दशमलव स्थान)।",
  },
  FIELD_OVERDUE_DPD_INVALID: {
    en: "DPD must be a whole number of 0 or more.",
    hi: "DPD 0 या उससे अधिक एक पूर्ण संख्या होनी चाहिए।",
  },
  FIELD_OVERDUE_EMPLOYEE_NOT_FOUND: {
    en: "Assigned employee code was not found.",
    hi: "दिया गया कर्मचारी कोड नहीं मिला।",
  },
  FIELD_OVERDUE_EMPLOYEE_INACTIVE: {
    en: "Assigned employee is inactive.",
    hi: "दिया गया कर्मचारी निष्क्रिय है।",
  },
  FIELD_OVERDUE_MIXED_AS_OF_DATE: {
    en: "All rows in a file must share the same as_of_date.",
    hi: "फ़ाइल की सभी पंक्तियों में एक ही as_of_date होनी चाहिए।",
  },
  FIELD_OVERDUE_FUTURE_AS_OF_DATE: {
    en: "as_of_date cannot be after today.",
    hi: "as_of_date आज के बाद की नहीं हो सकती।",
  },
  FIELD_OVERDUE_COORDINATE_INVALID: {
    en: "Coordinate is outside the valid range.",
    hi: "निर्देशांक मान्य सीमा से बाहर है।",
  },
  WARNING_UNKNOWN_AGENT_CODE: {
    en: "Agent code does not match any known agent.",
    hi: "एजेंट कोड किसी ज्ञात एजेंट से मेल नहीं खाता।",
  },
} as const;
