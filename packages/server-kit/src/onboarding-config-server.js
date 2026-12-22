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
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAMAAACu2siZAAAAElBMVEX6+vgEeFf///8YGBvU1Njk5OcC1VQ8AAADR0lEQVR42u3di3KjIBQAUFO2///LWxM1gGIwTyXnpuNYJSSc5Yo4du06IYQQQnw0TmJzAAS4L0DHsY3HPIAAdwf4T1SFHvi6FDa2Vo6+AAECBAgQIECAzQL+DNGvjVuu29MSafz8xHvieubb1+pZKhPXM/8sgO0Axl8oBiytp81eXs/rqq0nLlOqY3cpDLAhwLXvA7BVwPIBPG74+iCS15M2enlQKAOWBx2AbQLeTtvSF18+IXluCq8dJgACfC7gMpgUbhswPWiXpnIlwPIAsQy4dSp3iPNAgC5nAQQIUAAECBCgqAYU7lAFCBCgAAgQIEAB8IOA4S/Oy79F/+u4YdoZooJTyaj8dffS509vmt57XYZhe4i2z0smn7I/wDAt+4acfy7r0d6FklH5Ltq+AJjVFrKyIauzm5W9/nPuH3B4VQNO5eoBu+2A0afsNIXHxBleWQpnyZikeQQ4T/YshYf3jURDkZCn+QJgF/YMmPSovLeElb663JNKdXfV6RsK+xoD7EItYBduA8a1HQwwScwYMBolY8BuVr7qGJhk8nW1eAw8zigsAAIECFAABAgQoLgD8KD/nxBAgAABAjQKO40BKAACBAhQAAToasxR5xoAAa4A/vZRbN1vKQAC/BbATbH+Vdd3LFVVWylAgDUNqSAq/rr+3ju/FUCAAAECbAWwYg3gNwI29PwtgAABHjdeMYsDuPeLCbWT+oq1J15MAAgQ4OaT6+0nw885VT7QTAQgQIAAAQI85kwEIECAAL8ZcH2SeKA7Ex65eeORURggQIAAdzgT+Yr4HsAXnTEBBFgN+PgjWAACfATwJXUABAgQIECAAAE2CtjOHaUAAQIECHBs5Gloat/a07hh2nkyCq81/jQte7rzz2U92guwFnB4AdyYwmOqDq8shQHebHzc69K+pwcCfPkxMB5/Y8BLUhuFXUwACPDjM5Hnz04AAgQIEGAS8fNBQ82Dno3CqV+2DAABvvc8MH0mbwB4xyAS9ECAnzsGZsmbPrEboIsJAAECBAgQIECAAAECBHh8QH9sCPCzgP7gGmCDARAgQIAAAQIECBAgQIAAAQI8de08iuoNNx3rgVIYYGuAYmMABLgjQCGEEEK8Pf4DBOSy/J45vawAAAAASUVORK5CYII=",
      },
      {
        code: "village_administration",
        label: { en: "Village Administration Certificate", hi: "ग्राम प्रशासन प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAMAAACu2siZAAAAElBMVEX6+vgPdm7///8YGBvU1Njk5OeXVkCFAAADRUlEQVR42u3diXajIBQAUBLa///laRbjE9TgZFNzX3oMVWLkDoh47JCSEEIIIT4aB7E4AAJcF6Dz2MJzHkCAqwP8EU2hBr6uCetbG3tfgAABAgQIECDAnQIej/H9eI64vkzHPMP8XZSHUedp+d56PwC/AXC8AGPp0/tYuuabyt8vh/nqf0CAAOdB5go8B16uK7cBBDiW7ruCrhH271NdSJ+/BTA2bYAAX9WJtH8/wD0DlsUHCPD9NxMi39jQbKojiF3H1FCuvHje3VAOoNtZAAECFAABAgQoFgAKT6gCBAhQAAQIEKAA+EHA/Bfn5d/i9Gu34rYxDzLGnHfS4bNxTY5bq3Rc9vnzegHzbXk61PPPJR22ppiny5nycE21jJ8u95mLb07Fllzl2wbg9dUAeMtZFDmnnCYAUzNg2hLgoLFcXkUTrtr6pZbmPGjmXUPLoeFXgLc9FJxhzfDUkYtjWGknUjfANFED00TOutHN1cCx+rjdGvggYG4GDHvOaUfnwNj/xmJWPeDYGa/87GTdGTb/fms4XaS6lx+cEFwHupAGCBAgQIAAoQAEuB/Ajf5/QgABAgQIUC/sMgagAAgQIEABEKC7MVsdawAEOAP4e4rJ0v1OBUCA3wK4KOYPdX7D2K5adwoQYEtBGogmf53/7H8eFUCAAAEC3AtgQwrgNwLuaP4tgAABbjdeMYoDuPabCa2D+obUE28mAAQIcPHF9fKL4edcKm9oJAIQIECAAAFucyQCECBAgN8MOD9I3NCTCY88vPFILwwQIECAKxyJfEV8D+CLrpgAAmwGfHwKFoAAHwF8yT4AAgQIECBAgAB3CrifJ0oBAgQIEGBXyMO1qKfSHroVt40HvfBc4Q+35Ynu/HNJh60AWwGvL4ALm3DXVK+vogkDvFv4WOuGdU8NBPjyc2DsfyPgpVHrhd1MAAjw4yOR549OAAIECBDgIOL8oHEWT71wW+HraXgBAnzrdWCYUbufmhfgok4kq4EAP3cOrObVvjdbNkA3EwACBAgQIECAAAECBAhwW4D+2BDgZwH9wTXAHQZAgAABAgQIECBAgAABAgQI8JD2MxXVGx46VgM1YYB7AxQLAyDAFQEKIYQQ4u3xD0RLsuLdGdllAAAAAElFTkSuQmCC",
      },
      {
        code: "municipal_administration",
        label: { en: "Municipal Administration Certificate", hi: "नगर निगम प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAMAAACu2siZAAAAElBMVEX6+vgdTtj///8YGBvU1Njk5OfkyyM8AAADMklEQVR42u3dAXuiIAAGYI3b///LN1caqBjOWoHv151z6ijeA5GednadiIiIvDW97A5AgJ8F6Dy285wHEODHAf6TomiBr+vCxtbC0RcgQIAAAQIECLBRwMvl/jW3PiyHjFvW1i+X3Pbcy3tcTlomwFYBr1xLwBRgz9e19SXf43+4edkA2wRM/25tW6vMUcDy0wjA8wHeO3IJ4PLk/zvACkdhgC+/jCnvwrky93Thd3ddgDUAbsEev4x5dBEOsE3AtSlY+VRue1BYYmyXs4UPsCVAAQgQIEABCBDguQDFJ1QBAgQoAAECBCgA3wgYvvOz/F4M344bpp0hOnDc240/FGbHTIfGx4Rbyd1UQoiePS052VsDYJiWQxW6qbIhBomOve9Nj0wAZ0cOLOtlzp8rLJ6zLsDb43mA92XIAnZ1A6YdLax04RngomMmPXIJOJZ2P1Esjg/J9toAMy0q3wLX2uHjFhi3xVwLXHvOBgG70O0/B24ARsfU2AJDPP4mp/3FiLlse8tROBrTu0xnz47ClZ4DBSBAgAAFIECAAGU/YKX/nxBAgAABAjQKu4wBKAABAgQoAAF6N6bWuQZAgBuAX0OytfvKBSDAswDuyvZL3d6xVlRpoQABllSkgCj77fbP/vJVAQQIECDAVgAL1gCeEbCh+28BBAiw3rxiFgfw099MKJ3UF6w98c0EgAAB7r643n8x/JxL5YpmIgABAgQIEGCdMxGAAAECPDPg9iSxok8mHPnwxpFRGCBAgAA/cCZyipwH8EVXTAABFgMevwULQIBHAF9SBkCAAAECBAgQYKOA7XyiFCBAgAABjpXsb1UdatuPG6advVF4q/L9tBzofv5c16O9AEsBbw+AO7vw2FVvj1kXBviw8nGrS9ueFgjw5efAePyNAa+d2ijszQSAAN8+E3n+7AQgQIAAASaJ7w8a3fTXKFxY+eUNegEC/NPrwOjO2fdb8ALcNYgELRDg+86Bq/fYDgC9mQAQIECAAAECBAgQIECAzQD6ZUOA7wX0C9cAGwxAgAABAgQIECBAgAABAgQIsO/auRXVH3zoWAvUhQG2Big7AxDgBwGKiIjIn+c/pgeyeXStfQIAAAAASUVORK5CYII=",
      },
      {
        code: "labour_department",
        label: { en: "Labour Department Certificate", hi: "श्रम विभाग प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAMAAACu2siZAAAAElBMVEX6+vi0Uwn///8YGBvU1Njk5OfxxX2iAAADGUlEQVR42u3diXKrIAAFUA2v///Lr4lLAJdgsxj03HQyVpGWMyLipLVpREREZNe0sjkAAX4XoPPYxnMeQIBfB/hPiuIIfF8XNrYWjr4AAQIECBAgQIAHBbxc4l0ut9yXhq3x+vt+aZm8lrSevHy8HiDAdLlr7LblFHBaJl8/tx9AgAAB7gu4dMJfAlwaRObL5OUBAny+C88hPOrCAAG+chB51IUBAlwHjAeOpQHi8bSubCoHEKDbWQABAgQIECBAgOcGFJ9QBQgQoAAECBCgANwRMPzm9v77dv12WDFuDHnBsfz9PfTrQ7R+WrKr/15dk+wV/6yKAMP4fm3I7atbjrY2cZloOSUJSZmQ1d3Xn5We1lY3YP8qA2y2A477N0k9VQMmXal7ZV140tdD39GHJvdlQt7NZwCbkAFGddYKGB0z02MszJRqirtvWNg2PQKnP+2QgE14DNiEcsDoZ9V7BIZ4/I0bFY2tSZOTnpx3wJlzYMkoXPU5UAACBAhQAAIECFC2A1b6/4QAAgQIEKBR2GUMQAEIECBAAQjQ3Zha5xoAAa4A/lyz2LqfpQAEeBbATVn/Vdc3zFVVWilAgCUNKSBa/HZ93z/+VgABAgQI8CiABUsAzwh4oOdvAQQIsN68YxYH8NtvJpRO6guWXngzASBAgJsvrrdfDL/mUrmimQhAgAABAgRY50wEIECAAM8MuD5JrOiTCc98eOOZURggQIAAv3AmcoqcB/BNV0wAARYDPv8IFoAAnwF8Sx0AAQIECBAgQIAHBTzOJ0oBAgQIEODQyLZv6rW17bBi3Ngahdca347vV7rbV7ccbQVYCti/AG7swkNX7V9ZFwb4sPHxUZcee45AgG8/B8bjbwzYdWqjsJsJAAHuPhN5/ewEIECAAAEmiZ8PGuLHQxuFixo/fQg0QIAfvQ5Mn+QbAP5hEAmOQID7nQMnT9GOn9gN0M0EgAABAgQIECBAgAABAqwf0B8bAtwX0B9cAzxgAAIECBAgQIAAAQIECBAgQIBtc5xHUX3gQ8eOQF0Y4NEAZWMAAvwiQBEREfl4/gOSNbHxRzodXwAAAABJRU5ErkJggg==",
      },
      {
        code: "tax_registration",
        label: {
          en: "Sales / Service / Professional Tax Registration",
          hi: "बिक्री / सेवा / व्यावसायिक कर पंजीकरण",
        },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAMAAACu2siZAAAAElBMVEX6+vhtKNn///8YGBvU1Njk5OdLHuSKAAADGklEQVR42u3dDXeqIAAGYL1s//8v35Ufg0TDmqn4vG0dS3TjOSDiabNpREREZNe0sjoAAR4L0HFs5TEPIMDDAX5JUbTA7bqwsbVw9AUIECBAgAABAqwU8N+Y31fd0rA+3em09HTb3BaP5ef3A/BagDmsroJzgNMyy+Bl5Y+GB3BvwGmVy0Dmys8tAwQYVyI9mM8PCenB/xd0OhCkaPltAQJc14VzwM8GkdxyySEA4FUBl0HSk+3XT2Mq7sIAP3IivTQsPJvKmYkAFIAAAQIUgAABXg9QfEIVIECAAhAgQIACcEfA8JP788/T7eXwxrgyzJQc145lhuUwPg/77LZqxuIh2mX6008HOFb9Tnf/6pajtZmSD++MftmS6XeY/Py05JkB+8eWgM0s4MT2PF146Er946GT5ktGa/syISnTpF04Boz32YToQBFOeQyM2slC68qUjNeGpCGGpGztLXBDwLhwvcfAePyNqx+Np5mS2dE27rxp+5sbhSsAFIAAAQIUgAABApQXAE/6/4QAAgQIEKBR2GkMQAEIECBAAQjQ1ZizzjUAAlwA/L5ltnbfcwEI8CqAq7L8qy6vyO2qdKcAAZZUpIBo9uXyti/+VgABAgQIsBbAgiWAVwSs6P5bAAECPG+2mMUBPPrFhNJJfcHSH15MAAgQ4OqT6/Unw39zqnyimQhAgAABAgR4zpkIQIAAAV4ZcHmSeKJPJrzz4Y13RmGAAAECPOBM5BK5DuBGZ0wAARYDvn8LFoAA3wHcZB8AAQIECBAgQICVAtbziVKAAAECBDhUsu2reqttO7wxrmyNwkuVb8fnG939q1uO1gIsBewfAFd24aGr9o+HLgzwaeXjVpe2PS0Q4ObHwHj8jQG7Tm0UdjEBIMDdZyJ/PzsBCBAgQIBJ4vuDRncANQoXVj5/u2iAAD92Hvhwv22ALwwiQQsEuN8xcHK/7fTu2gBdTAAIECBAgAABAgQIECDAswP6Y0OA+wL6g2uAFQYgQIAAAQIECBAgQIAAAQIE2Db13IrqAx861gJ1YYC1AcrKAAR4IEARERH5eP4DJjOxwzgRF4sAAAAASUVORK5CYII=",
      },
      {
        code: "gst_certificate",
        label: { en: "GST Certificate", hi: "GST प्रमाणपत्र" },
        exampleImage:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAADICAMAAACu2siZAAAAElBMVEX6+vi+Ejz///8YGBvU1Njk5OdQKkgPAAADHUlEQVR42u3di3KqMBQFUDC3///Lt6jA4Wmo+CCsbctQQKasSTiEsaWqRERE5KOpZXMAAvwuQOexjec8gAC/DvCfZEULfF0XVlszqy9AgAABAgQIEGCxgJdr4nzz0+XSz8fEpcNt5rae3z9AgD1gf2j9/Hjd3LLx9nF5zvYAAU4PeA/A+e3b0wJAgHOAS4VguSQMi8h4P7G4DL8LLSIAdyoijwrCuOvmFZEIvN7dAQLMAxxOt1/GAAQ4HcrNneQfX8YslZQTjoUBup0FECBAAQgQIEDJABSfUAUIEKAABAgQoAD8IGD6zXX6O2l+bBd0K1PYst1+ujx1y7t3TebjNE33c0zA1E2bw7l+3ebD2ipuM3jfeHkK33EurkmT7coBvL+WAasFwCobsCoNcNChbq9RF+6hQmecAnb7GXGGJcPTQhrt/8BFJA06V5ppb9Viyxq3wLn2WHYL3AUwvCtVJzsHxvobKWarbRp10ulJIMCEU8Gg/kbA41dhAQgQIEABCBAgQPkD4EH/nxBAgAABAlSFXcYAFIAAAQIUgADdjTnqWAMgwBXAnyaLR/ezFIAAzwK4Keu/6vqKuV3l7hQgwJwDySBa/HH9vX/8rQACBAgQYCmAGXMAzwhY0PO3AAIEeNy8YhQH8NtvJuQO6jPmdryZABAgwM0X19svhve5VD7QSAQgQIAAAQI85kgEIECAAM8MuD5IPNAnE5758MYzVRggQIAAv3AkcoqcB/BFV0wAAWYDPv8IFoAAnwF8yT4AAgQIECBAgAALBSznE6UAAQIECLA9yPp+qM3R1u2CbmWtCq8dfN1NG7rr120+rAWYC3h/AdzYhduuen+NujDAhwcfW92w7WmBAF9+Doz1NwLeOrUq7GYCQIAfH4nsPzoBCBAgQICDxOeDxid9qsJ5Bz99VC9AgG+9DgxP3e4f3wtwUxFJWiDAz50DJ8/efvREbYBuJgAECBAgQIAAAQIECBDgsQD9sSHAzwL6g2uABQYgQIAAAQIECBAgQIAAAQIEWFflPIrqDR861gJ1YYClAcrGAAT4RYAiIiLy9vwHQJCxG1wJ3XkAAAAASUVORK5CYII=",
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
