import { createHash } from "node:crypto";
import { CORE_REQUIRED_FIELD_KEYS, onboardingConfigSchema } from "./onboarding-config.js";

/** @typedef {import("./onboarding-config.js").OnboardingConfig} OnboardingConfig */

export const SEED_ONBOARDING_CONFIG_VERSION = 1;

/** @type {OnboardingConfig} */
const rawDefaultOnboardingConfig = {
  steps: [
    { id: "language", enabled: true },
    { id: "mobile_pan", enabled: true },
    { id: "mobile_otp", enabled: true },
    { id: "agent_type", enabled: true },
    { id: "email", enabled: true },
    { id: "pan", enabled: true },
    { id: "pan_declaration", enabled: true },
    { id: "personal", enabled: true },
    { id: "aadhaar", enabled: true },
    { id: "address", enabled: true },
    { id: "declarations", enabled: true },
    { id: "business", enabled: true },
    { id: "documents", enabled: true },
    { id: "bank", enabled: true },
    { id: "bank_mismatch", enabled: true },
    { id: "corrections", enabled: true },
    { id: "review", enabled: true },
    { id: "esign", enabled: true },
    { id: "submit", enabled: true },
    { id: "submitted", enabled: true },
  ],
  fields: {
    "personal.name": {
      visible: true,
      required: true,
      label: { en: "Full name", hi: "पूरा नाम" },
      placeholder: { en: "e.g. Ramesh Kumar", hi: "उदा. Ramesh Kumar" },
      minLength: 1,
      maxLength: 100,
    },
    "personal.dob": {
      visible: true,
      required: true,
      label: { en: "Date of birth (YYYY-MM-DD)", hi: "जन्म तिथि (YYYY-MM-DD)" },
      minAgeYears: 18,
    },
    "personal.email": {
      visible: true,
      required: true,
      label: { en: "Email address", hi: "ईमेल पता" },
      maxLength: 50,
    },
    "personal.gender": {
      visible: true,
      required: false,
      label: { en: "Gender (optional)", hi: "लिंग (वैकल्पिक)" },
      options: [
        { code: "male", label: { en: "Male", hi: "पुरुष" } },
        { code: "female", label: { en: "Female", hi: "महिला" } },
        { code: "other", label: { en: "Other", hi: "अन्य" } },
      ],
    },
    "personal.education": {
      visible: true,
      required: true,
      label: { en: "Education", hi: "शिक्षा" },
      maxLength: 80,
      options: [
        { code: "Below 10th", label: { en: "Below 10th", hi: "10वीं से कम" } },
        { code: "10th pass", label: { en: "10th pass", hi: "10वीं पास" } },
        { code: "12th pass", label: { en: "12th pass", hi: "12वीं पास" } },
        { code: "Diploma", label: { en: "Diploma", hi: "डिप्लोमा" } },
        { code: "Graduate", label: { en: "Graduate", hi: "स्नातक" } },
        { code: "Postgraduate", label: { en: "Postgraduate", hi: "स्नातकोत्तर" } },
      ],
      allowOther: true,
      otherMaxLength: 80,
    },
    "personal.maritalStatus": {
      visible: true,
      required: false,
      label: { en: "Marital status (optional)", hi: "वैवाहिक स्थिति (वैकल्पिक)" },
      maxLength: 80,
      options: [
        { code: "Single", label: { en: "Single", hi: "अविवाहित" } },
        { code: "Married", label: { en: "Married", hi: "विवाहित" } },
        { code: "Divorced", label: { en: "Divorced", hi: "तलाकशुदा" } },
        { code: "Widowed", label: { en: "Widowed", hi: "विधवा/विधुर" } },
      ],
      allowOther: true,
      otherMaxLength: 80,
    },
    "personal.religion": {
      visible: true,
      required: false,
      label: { en: "Religion (optional)", hi: "धर्म (वैकल्पिक)" },
      maxLength: 80,
    },
    "personal.referralCode": {
      visible: true,
      required: false,
      label: {
        en: "Referral code (optional, 5–6 letters or digits)",
        hi: "रेफ़रल कोड (वैकल्पिक, 5–6 अक्षर या अंक)",
      },
      minLength: 5,
      maxLength: 6,
      pattern: "^[A-Za-z0-9]{5,6}$",
    },
    "personal.employeeCode": {
      visible: true,
      required: false,
      label: {
        en: "Employee code (optional, 3–100 letters or digits)",
        hi: "कर्मचारी कोड (वैकल्पिक, 3–100 अक्षर या अंक)",
      },
      minLength: 3,
      maxLength: 100,
      pattern: "^[A-Za-z0-9]{3,100}$",
    },
    "address.line1": {
      visible: true,
      required: true,
      label: { en: "Address line 1", hi: "पता पंक्ति 1" },
      placeholder: { en: "e.g. 12 MG Road", hi: "उदा. 12 MG Road" },
      minLength: 1,
      maxLength: 160,
    },
    "address.line2": {
      visible: true,
      required: false,
      label: { en: "Address line 2 (optional)", hi: "पता पंक्ति 2 (वैकल्पिक)" },
      maxLength: 160,
    },
    "address.pincode": {
      visible: true,
      required: true,
      label: { en: "Pincode", hi: "पिन कोड" },
      minLength: 6,
      maxLength: 6,
      pattern: "^[1-9][0-9]{5}$",
    },
    "address.state": {
      visible: true,
      required: true,
      label: { en: "State", hi: "राज्य" },
      minLength: 1,
      maxLength: 80,
    },
    "address.district": {
      visible: true,
      required: true,
      label: { en: "District", hi: "ज़िला" },
      minLength: 1,
      maxLength: 80,
    },
    "address.tehsil": {
      visible: true,
      required: true,
      label: { en: "Tehsil", hi: "तहसील" },
      minLength: 1,
      maxLength: 80,
    },
    "address.city": {
      visible: true,
      required: false,
      label: { en: "City / Village (optional)", hi: "शहर / गाँव (वैकल्पिक)" },
      maxLength: 80,
    },
    "address.entryMode": {
      visible: true,
      required: false,
      label: { en: "Address entry mode", hi: "पता दर्ज करने का तरीका" },
      options: [
        { code: "lookup", label: { en: "Use pincode lookup", hi: "पिन कोड खोज का उपयोग करें" } },
        { code: "manual", label: { en: "Enter manually", hi: "मैन्युअल दर्ज करें" } },
      ],
    },
    "declarations.politicallyExposed": {
      visible: true,
      required: true,
      label: {
        en: "Are you a politically exposed person?",
        hi: "क्या आप राजनीतिक रूप से प्रभावशाली व्यक्ति हैं?",
      },
    },
    "declarations.selfDeclared": {
      visible: true,
      required: true,
      label: {
        en: "I declare that the information I provided is correct.",
        hi: "मैं घोषणा करता/करती हूँ कि मेरी दी गई जानकारी सही है।",
      },
    },
    "business.name": {
      visible: true,
      required: true,
      label: { en: "Shop or business name", hi: "दुकान या व्यवसाय का नाम" },
      minLength: 1,
      maxLength: 100,
    },
    "business.category": {
      visible: true,
      required: true,
      label: { en: "Business category", hi: "व्यवसाय की श्रेणी" },
      maxLength: 80,
      options: [
        { code: "retail", label: { en: "Retail", hi: "खुदरा" } },
        { code: "services", label: { en: "Services", hi: "सेवाएँ" } },
        { code: "wholesale", label: { en: "Wholesale", hi: "थोक" } },
        { code: "distribution", label: { en: "Distribution", hi: "वितरण" } },
      ],
      allowOther: true,
      otherMaxLength: 80,
    },
    "business.areaType": {
      visible: true,
      required: true,
      label: { en: "Area type", hi: "क्षेत्र का प्रकार" },
      options: [
        { code: "urban", label: { en: "Urban", hi: "शहरी" } },
        { code: "rural", label: { en: "Rural", hi: "ग्रामीण" } },
      ],
    },
    "business.gstin": {
      visible: true,
      required: false,
      label: { en: "GSTIN (optional)", hi: "GSTIN (वैकल्पिक)" },
      minLength: 15,
      maxLength: 15,
      pattern: "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9]Z[A-Z0-9]$",
    },
    "bank.accountType": {
      visible: true,
      required: true,
      label: { en: "Account type", hi: "खाते का प्रकार" },
      options: [
        { code: "savings", label: { en: "Savings", hi: "बचत" } },
        { code: "current", label: { en: "Current", hi: "चालू" } },
      ],
    },
    "bank.accountNumber": {
      visible: true,
      required: true,
      label: { en: "Account number", hi: "खाता संख्या" },
      minLength: 5,
      maxLength: 18,
      pattern: "^[0-9]{5,18}$",
      masked: true,
      revealSeconds: 5,
    },
    "bank.ifsc": {
      visible: true,
      required: true,
      label: { en: "IFSC", hi: "IFSC" },
      minLength: 11,
      maxLength: 11,
      pattern: "^[A-Z]{4}0[A-Z0-9]{6}$",
    },
    "bank.holderName": {
      visible: true,
      required: true,
      label: { en: "Account holder name", hi: "खाताधारक का नाम" },
      placeholder: { en: "e.g. Ramesh Kumar", hi: "उदा. Ramesh Kumar" },
      minLength: 1,
      maxLength: 35,
    },
  },
  documents: {
    requiredByAgentType: {
      agent: ["pan_card", "shop_photo", "selfie_with_store", "bank_proof"],
      distributor: ["pan_card", "shop_photo", "selfie_with_store", "bank_proof", "business_proof"],
    },
    businessProofSubtypes: [
      {
        code: "shop_establishment",
        label: { en: "Shop Establishment Certificate", hi: "दुकान स्थापना प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApUlEQVR4nO3ZwQmAMAxAUbdxD2d0A5dwEmcR8eDNk4ho0dg8+AOkr4cU2rTdpJOazycIHqDLQPOyag8QIECAAAUOUFGgzx8j718hIECAAAEClAUoYYAAAQIEKHCAAAEKBNQPY00BAgToZ0AJAwQIECBAgUux5gEBAlQJUMIAAQIE6M55Sv30AwIECBAgQICiBAgQIEBVBQgQIECAAncApMMAAXrWBg3d7KGYD4w9AAAAAElFTkSuQmCC",
      },
      {
        code: "village_administration",
        label: { en: "Village Administration Certificate", hi: "ग्राम प्रशासन प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApUlEQVR4nO3ZwQmAMAxAUbdxD2d0A5dwEmcR8eDNk4ho0dg8+AOkr4cU2rTdpJOazycIHqDLQPOyag8QIECAAAUOUFGgzx8j718hIECAAAEClAUoYYAAAQIEKHCAAAEKBNQPY00BAgToZ0AJAwQIECBAgUux5gEBAlQJUMIAAQIE6M55Sv30AwIECBAgQICiBAgQIEBVBQgQIECAAncApMMAAXrWBg3d7KGYD4w9AAAAAElFTkSuQmCC",
      },
      {
        code: "municipal_administration",
        label: { en: "Municipal Administration Certificate", hi: "नगर निगम प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApUlEQVR4nO3ZwQmAMAxAUbdxD2d0A5dwEmcR8eDNk4ho0dg8+AOkr4cU2rTdpJOazycIHqDLQPOyag8QIECAAAUOUFGgzx8j718hIECAAAEClAUoYYAAAQIEKHCAAAEKBNQPY00BAgToZ0AJAwQIECBAgUux5gEBAlQJUMIAAQIE6M55Sv30AwIECBAgQICiBAgQIEBVBQgQIECAAncApMMAAXrWBg3d7KGYD4w9AAAAAElFTkSuQmCC",
      },
      {
        code: "labour_department",
        label: { en: "Labour Department Certificate", hi: "श्रम विभाग प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApUlEQVR4nO3ZwQmAMAxAUbdxD2d0A5dwEmcR8eDNk4ho0dg8+AOkr4cU2rTdpJOazycIHqDLQPOyag8QIECAAAUOUFGgzx8j718hIECAAAEClAUoYYAAAQIEKHCAAAEKBNQPY00BAgToZ0AJAwQIECBAgUux5gEBAlQJUMIAAQIE6M55Sv30AwIECBAgQICiBAgQIEBVBQgQIECAAncApMMAAXrWBg3d7KGYD4w9AAAAAElFTkSuQmCC",
      },
      {
        code: "tax_registration",
        label: {
          en: "Sales / Service / Professional Tax Registration",
          hi: "बिक्री / सेवा / व्यावसायिक कर पंजीकरण",
        },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApUlEQVR4nO3ZwQmAMAxAUbdxD2d0A5dwEmcR8eDNk4ho0dg8+AOkr4cU2rTdpJOazycIHqDLQPOyag8QIECAAAUOUFGgzx8j718hIECAAAEClAUoYYAAAQIEKHCAAAEKBNQPY00BAgToZ0AJAwQIECBAgUux5gEBAlQJUMIAAQIE6M55Sv30AwIECBAgQICiBAgQIEBVBQgQIECAAncApMMAAXrWBg3d7KGYD4w9AAAAAElFTkSuQmCC",
      },
      {
        code: "gst_certificate",
        label: { en: "GST Certificate", hi: "GST प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApUlEQVR4nO3ZwQmAMAxAUbdxD2d0A5dwEmcR8eDNk4ho0dg8+AOkr4cU2rTdpJOazycIHqDLQPOyag8QIECAAAUOUFGgzx8j718hIECAAAEClAUoYYAAAQIEKHCAAAEKBNQPY00BAgToZ0AJAwQIECBAgUux5gEBAlQJUMIAAQIE6M55Sv30AwIECBAgQICiBAgQIEBVBQgQIECAAncApMMAAXrWBg3d7KGYD4w9AAAAAElFTkSuQmCC",
      },
    ],
  },
  deepLinks: {
    personal: "personal",
    address: "address",
    declarations: "declarations",
    business: "business",
    documents: "documents",
    bank: "bank",
    review: "review",
    esign: "esign",
  },
  meta: {},
};

/** @type {OnboardingConfig} */
export const defaultOnboardingConfig = onboardingConfigSchema.parse(rawDefaultOnboardingConfig);

/**
 * Config for a field key a stored version predates: the default, but optional unless Core
 * requires it, since that version never collected the field.
 * @param {import("./onboarding-config.js").OnboardingFieldKey} key
 */
export function missingFieldDefault(key) {
  const field = defaultOnboardingConfig.fields[key];
  return CORE_REQUIRED_FIELD_KEYS.has(key) ? field : { ...field, required: false };
}

/**
 * Fills what was added after a config was saved (e.g. address.city, business.areaType,
 * documents) so stored versions still parse under the current strict schema.
 * @template T
 * @param {T} body
 * @returns {T}
 */
export function withDefaultFields(body) {
  if (!body || typeof body !== "object" || !("fields" in body) || !body.fields) return body;
  const fields = /** @type {Record<string, unknown>} */ (body.fields);
  const missing = Object.fromEntries(
    Object.keys(defaultOnboardingConfig.fields)
      .filter((key) => !(key in fields))
      .map((key) => [key, missingFieldDefault(/** @type {any} */ (key))]),
  );
  return { ...defaultOnboardingConfig, ...body, fields: { ...missing, ...fields } };
}

/** @param {OnboardingConfig} config */
export function onboardingConfigChecksum(config) {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex");
}

export const defaultOnboardingConfigChecksum = onboardingConfigChecksum(defaultOnboardingConfig);

// All version writers acquire this transaction-scoped PostgreSQL lock.
export const ONBOARDING_CONFIG_WRITE_LOCK = "onboarding_configs";

/** @param {string} deployEnv */
export function onboardingConfigChannel(deployEnv) {
  return `bff:${deployEnv}:onboarding:config-updated`;
}
