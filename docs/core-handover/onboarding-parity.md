# Onboarding legacy parity fields and document types (draft 38)

Draft 38 extends the onboarding contract (`/v1/onboarding/applications`) and KYC review payloads with the legacy parity fields and document types:

## 1. Section and bank fields

- **`address.city`** (optional string, 1–80 chars): captured on the address section and included in `captured` (`address` section) for KYC review.
- **`business.areaType`** (`"urban" | "rural"`, optional in Core schema, required/optional controlled by BFF onboarding config): captured on the business section and included in `captured` (`business` section) for KYC review.
- **`bank.accountType`** (`"savings" | "current"`, optional in Core schema for backwards compatibility, required by BFF onboarding config): sent on `POST /v1/onboarding/applications/{applicationId}/bank-checks`, echoed on `OnboardingBankCheck`, and included in `captured` (`bank` section) for KYC review.

## 2. Document types and subtypes

`OnboardingDocumentType` adds three legacy uploadable document types:

- `aadhaar_photo` — Aadhaar photo (image/*)
- `business_goods_photo` — Business goods photo (image/*)
- `employee_photo_with_owner` — Employee photo with business owner (image/*)

`POST /v1/onboarding/applications/{applicationId}/documents` and `OnboardingDocument` also accept an optional `subtype` string (1–80 chars), used for `business_proof` document subtypes (e.g. `shop_establishment`, `village_administration`, `municipal_administration`, `labour_department`, `tax_registration`, `gst_certificate`). All uploaded documents are included in the submitted `kyc_reviews` payload.
