# Agent Onboarding & eKYC Android Parity Inventory (Legacy `android-mobi` → Rudra)

- **Owner directive (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules (project rules) or approved owner decisions (`P7_KYC_ONBOARDING.md`, `ONBOARDING_SDK_UX.md`) intentionally differ, call that out instead of marking it a gap.
- **Legacy baseline (read-only):** `~/Documents/gitlabs/android-mobi/app/src/main/**` (Kotlin/Java + layouts + strings; `build/` ignored).
- **Rudra baseline (read-only):** `mobile/onboarding-sdk/**` (Compose AAR + `:demo`), `bff/src/modules/onboarding/**`, `bff/src/core/contract/onboarding.ts`, `docs/P7_KYC_ONBOARDING.md`, `docs/p8-onboarding-flow.md`, `docs/ONBOARDING_SDK_UX.md`, and the project's standing product rules.
- **Unverified items:** Legacy server-driven `pageData` JSON payloads returned by `GET loadContent/getPageContent`, `GET signUp/loadSignUp`, `GET reKyc/loadSignUp`, `GET reKyc/getPageContent`, and exact backend error codes/messages inside `postData/postKycData` and `signUp/validateAgent` are server-defined and not statically typed in `android-mobi`; they are marked **unverified** where not visible in client models (`DataModel.kt`) or fragment code.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win.

- **Keep Rudra:** sign-up with agent/distributor + optional employee code (no FOS mobile + OTP, no "do business as" / "monthly potential"); automatic penny-drop check (no manual RRN / ₹1 confirmation).
- **eSign:** in-app agreement PDF preview before eSign, as in legacy; no post-eSign selfie.
- **Follow legacy (owner default):** GPS-off prompt to open location settings; `bank.accountType` (Savings/Current) and `business.areaType` (Urban/Rural); `address.city` optional; business goods photo and business-proof subtype picker with example photo, driven by onboarding config (SDK UX batch 0); per-field errors with scroll to first (batch 8); Back confirmation (batch 7); clear re-KYC corrections (batch 6).

## Summary Table

| #   | Legacy Module (`android-mobi`)                            | Rudra Target (`mobile/onboarding-sdk` & `bff/src/modules/onboarding`)                                    | High  | Medium | Low    |
| --- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----- | ------ | ------ |
| 1   | Entry, Language, Location & Host Contract                 | `OnboardingContract`, `LegacyLaunchAdapter`, `OnboardingActivity`, `GET_STARTED`, `LocationDisclosure`   | 1     | 1      | 2      |
| 2   | Mobile / PAN Signup, OTP, Email & Agent Type / Plan       | `MOBILE_PAN`, `MOBILE_OTP`, `EMAIL`, `EMAIL_OTP`, `AGENT_TYPE`, `PAN_CHECK`                              | 2     | 3      | 2      |
| 3   | PAN Mismatch, Personal Details, Aadhaar / eKYC & Address  | `NAME_DECLARATION`, `PERSONAL_DETAILS`, `AADHAAR_METHOD`/`OTP`/`WALLET`, `ADDRESS`, `DECLARATIONS`       | 1     | 4      | 2      |
| 4   | Business Details & Document / Selfie Camera Capture       | `BUSINESS_DETAILS`, `DOCUMENTS`, `FullScreenCameraDestination`, `FullScreenPreviewDestination`           | 2     | 4      | 2      |
| 5   | Bank Account Verification (Manual, Cheque OCR, PennyDrop) | `BANK_ACCOUNT`, `BANK_MANUAL`, `BANK_PROOF`, `PENNY_DROP`, `BANK_NAME_MISMATCH`, `BANK_MISMATCH_CONSENT` | 1     | 3      | 1      |
| 6   | Review, Terms/Consent, eSign, Submit & Status / Resume    | `REVIEW`, `TERMS`, `ESIGN`, `APPLICATION_RECEIVED`, `UNDER_REVIEW`, `ALREADY_REGISTERED`                 | 1     | 2      | 2      |
| 7   | Re-KYC & Rejection / Resubmission                         | `REKYC_REQUIREMENTS`, `REKYC_CORRECTIONS`, `REKYC_REVIEW`, `REKYC_SUBMIT`, `REKYC_RECEIVED`              | 1     | 2      | 1      |
| 8   | Dropped / Out-of-Scope Modules (Lending, Device, eNach)   | Intentionally excluded per 23 Nov 2026 owner decision (`P7_KYC_ONBOARDING.md`)                           | 0     | 0      | 0      |
|     | **Total**                                                 |                                                                                                          | **9** | **19** | **12** |

---

## 0. Standing Rules & Intentional Divergences

Per the rules, `docs/P7_KYC_ONBOARDING.md` (23 Nov 2026), and `docs/ONBOARDING_SDK_UX.md` (11 & 14 Dec 2026), the following differences are **intentional** and are not treated as parity defects:

1. **Field errors on the field:** Every missing/invalid field turns red with its own message directly below it, scrolling to and focusing the first error; BFF returns `fieldErrors`. Legacy uses `EditText.error` on some fields and `Toast` on others (`UiUtils.kt`, `EnterOTPFragment.kt`).
2. **Messages in one place:** User-facing strings live in the BFF EN/HI catalogue and SDK `rd_onboarding_strings.xml` / language packs, not inline in ViewModels or server HTML.
3. **APIs English-only:** All BFF/Core payloads use English codes, Latin-script text, and English geocoding (`business.shopAddress` transliteration in legacy `BusinessVerificationFragment.kt:94-96` is enforced server/client-side in English). Hindi is for UI labels/messages only.
4. **Outside providers simulated:** Aadhaar OTP, DigiLocker/hosted wallet, eSign, PAN verification, GSTIN verification, penny drop, and SMS OTP run against simulated providers behind config flags (`OnboardingBackend.SIMULATED` / Core simulator).
5. **No DB deletes:** Retention marks status (`onboarding_request_context` marked after 1 month).
6. **Dropped legacy verticals (23 Nov 2026):** Lending / FinBit / `LoanAcceptRejectFragment` / `LoanNoGoFragment` / `LoanStatusFragment` / `LendingCallBackWaitFragment`, POS Device Purchase / Plan Selection / eNach (`DEVICE_*` constants), and `LoanReject` outcome semantics are intentionally excluded from Rudra first release.
7. **Agreement + eSign in first release:** Consent checkbox **and** hosted eSign (reused in Re-KYC when a signed agreement is already on file).
8. **Agent types simplified:** Legacy server-driven multi-select `UserTypeFragment` (POS/Agent + `DO_BUSINESS_AS` + `MONTHLY_POTENTIAL` + `FOS_ID`) is simplified in Rudra to two agent types (`agent`, `distributor`). See Owner Question 2.1.
9. **Security & Privacy hardening:** Rudra masks Aadhaar/bank account numbers, disables `FLAG_SECURE` only in debug test fixtures, uses HTTPS-only origins (`HostedPolicy.kt`), and removes legacy hardcoded Basic auth/HMAC secrets (`Constant.kt:62-65,78,143-144,194-195`) and plaintext `SHA-512` client OTP hashing.

---

## 1. Entry, Language, Location & Host Contract

### 1.1 Mapping

- **Legacy:** `MobiMainActivity.kt` (host entry activity), `HomeMasterFragment.kt` (root container), `GetStartedFragment.kt` (landing + language + optional prefill), `SelectLanguageFrag.kt` (language popup), `MainScreenMasterFragment.kt` (top-tab stepper container), `DeeplinkParserManager.kt` (server-driven `rapipay://deeplink?p=...` router).
- **Rudra:** `OnboardingContract.kt`, `OnboardingModels.kt`, `LegacyLaunchAdapter.kt`, `OnboardingActivity.kt`, `OnboardingNavigation.kt` (`GET_STARTED` / `LanguageScreen`), `LocationAndMockScreens.kt` (`LocationDisclosureScreen`, `MockLocationBlockedScreen`, `SdkUpdateRequiredScreen`).

### 1.2 Who uses it and how it is reached

- **Host app launch:** Host app starts `MobiMainActivity` via `startActivityForResult` with optional extras (`Constant.kt:128-134,189-192`):
  - `agentID` (employee/FOS ID), `mobileNoEta`, `panNoEta`, `deeplinkString`, `sessionRefString`, `isRekycJourney`, `userName`.
- **Landing routing (`HomeMasterFragment.kt:54-67`):** If `deeplinkString` extra is empty, loads `GetStartedFragment`; otherwise resolves fragment via `DeeplinkParserManager.getFragment(...)`.
- **Result codes returned to host (`MobiMainActivity.kt:319,346,499-526`, `Constant.kt:113-117`):**
  - `REQUEST_RESULT`: `"Completed"`, `"Pending"`, `"LoanReject"`, `"loactionPermissionDenied"`, or `RESULT_CANCELED`.

### 1.3 Feature Inventory (Legacy)

- **Location gate (`MobiMainActivity.kt:267-360,387-438`):**
  - Requests `ACCESS_FINE_LOCATION` + `ACCESS_COARSE_LOCATION` on start and `onResume`.
  - If denied once: shows `AlertDialog` (`title_permission_denied` / `Allow` / `Cancel` → returns `loactionPermissionDenied`).
  - If permanently denied: shows `AlertDialog` (`title_permission_permanently_denied` / `Settings` / `Not Now` → returns `loactionPermissionDenied`).
  - If GPS/Location Service is OFF (`!AppUtils.isLocationEnabled`): shows non-cancelable `AlertDialog` `"Your Location Service is OFF, Kindly enable your Location?"` (`Yes` → `ACTION_LOCATION_SOURCE_SETTINGS`, `No` → `RESULT_CANCELED`).
- **Get Started (`GetStartedFragment.kt:55-205`):**
  - Language selector (`langTv` → `SelectLanguageFrag` with `English` / `हिन्दी`); changing language restarts `MobiMainActivity`. Hidden when `sessionrefno` is non-empty.
  - Debug/manual entry fields (`typeEdt` mobile, `sessionEdt` session ref, `panEdt` PAN) visible when `mobileNumber` and `panNumber` extras are empty.
  - Primary CTA (`getstartedLayout` / `txtGetStarted`): routes to `NewUserSignupScreenFragment` if `sessionrefno` is empty, else `RekycGetStartedFragment`.
- **Top Tab Stepper (`MainScreenMasterFragment.kt:86-156`):**
  - Fetches `GET loadContent/getPageContent` (`deeplink = "mainScreen"`).
  - Horizontal `RecyclerView` of `MainMenuItemData` tabs (`Personal`, `Bank`, `Business`, `Device`, `Review` — `MenuConstants.kt:45-55`). Tabs are clickable only when `!isWorkflowCompleted && isClickable`.
- **Exit confirmation (`MobiMainActivity.kt:194-203,464-473`):**
  - System back once resets to `HomeMasterFragment` with toast `press_again_to_exit`; second back or header back/CTA opens `"Alert: Are you sure to exit?"` (`Yes` / `No`).
- **Status check on exit (`MobiMainActivity.kt:457-459,487-536`):**
  - Calls `GET signUp/getKycCompletionStatus` and maps `kycCompletionStatus`: `"1"` → `Completed`, `"2"` → `LoanReject`, else → `Pending`.

### 1.4 Gap Table vs Rudra

| Item                                  | Legacy                                                                                                                     | Rudra (`mobile/onboarding-sdk` & BFF)                                                                                                                                                                                                        | Severity                                  |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------- |
| **GPS / Location Service OFF dialog** | `MobiMainActivity.kt:403-405,420-438` prompts user to turn on device Location Services (`ACTION_LOCATION_SOURCE_SETTINGS`) | `OnboardingActivity` checks runtime location permission (`LocationDisclosureScreen`) and mock location (`MockLocationBlockedScreen`), but has no explicit "Location Service OFF → Settings" prompt when permission is granted yet GPS is off | **Medium**                                |
| **Legacy host result compatibility**  | `REQUEST_RESULT` extras (`Pending`, `Completed`, `LoanReject`, `loactionPermissionDenied`)                                 | `LegacyLaunchAdapter.kt` translates all extras and results cleanly (`LoanReject` mapped to `OnboardingResult.Rejected`)                                                                                                                      | **Low** (Parity achieved)                 |
| **Language switcher & Welcome**       | `GetStartedFragment` has EN/HI dropdown + animation + CTA                                                                  | `LanguageScreen` (`GET_STARTED`) has EN/HI radios; `ONBOARDING_SDK_UX.md` Batch 2 upgrades it to Welcome + checklist + EN/HI toggle                                                                                                          | **Low**                                   |
| **Back / Exit confirmation**          | Header back opens `"Are you sure to exit?"` dialog; system back requires double press                                      | `ONBOARDING_SDK_UX.md` Batch 7 (14 Dec owner rule) specifies exact Back confirmation dialogs for data-entry vs first step                                                                                                                    | **High** (Pending Batch 7 implementation) |

---

## 2. Mobile / PAN Signup, OTP, Email & Agent Type

### 2.1 Mapping

- **Legacy:** `NewUserSignupScreenFragment.kt`, `EnterOTPFragment.kt`, `EmailVerificationFragment.kt`, `UserTypeFragment.kt`, `ListOfDocumentsFragment.kt`, `CapturePanImageFragment.kt`, `CapturePanImagePreviewFragment.kt`.
- **Rudra:** `ContactScreens.kt` (`MobilePanScreen`, `ResumeIdentifierScreen`, `OtpScreen`), `ApplicationScreens.kt` (`EmailScreen`, `AgentTypeScreen`, `PanScreen`), `DocumentCapture.kt` (`PAN_CARD`), `bff/src/modules/onboarding/routes.ts` (`/sessions`, `/resume-sessions`, `/sessions/:id/otp/*`, `/application/email-otp*`).

### 2.2 Who uses it and how it is reached

- Reached from `GetStartedFragment` CTA (`NewUserSignupScreenFragment`) → `EnterOTPFragment` (modal popup) → `EmailVerificationFragment` (if required) → `UserTypeFragment` → `MainScreenMasterFragment`.

### 2.3 Feature Inventory (Legacy)

- **Signup (`NewUserSignupScreenFragment.kt:115-298,367-473`):**
  - On mount: `GET signUp/loadSignUp` (headers: `language`, `deeplink: "getStarted"`, `urn`, `agentType`, `mobileNo`, `appVersionName`). Shows `ListOfDocumentsFragment` popup if `isDocPopShown == true`.
  - **Fields:**
    1. `Phone Number` (`phoneNumerEdt`): 10-digit mobile, regex `(0|91)?[6-9][0-9]{9}` (`UiUtils.isNumberValid`, line 250). Disabled if prefilled via `mobileNumber` or server `editable == false`.
    2. `PAN Number` (`panNumerEdt`): 10-char PAN, regex `[A-Z]{5}[0-9]{4}[A-Z]{1}` (`UiUtils.isValidPan`, line 204).
    3. `Employee Mobile Number` (`empPhoneNumerEdt`): shown only if server `titleHintThird` is non-empty; validated with `isNumberValid`.
  - **Submit:** `POST signUp/validateAgent` (body includes `latitude`, `longitude`, `ip`, `deviceType: "android"`, `currentDeeplink`, `deviceCommunicationId` (`ANDROID_ID`), `currentPage`, plus fields).
  - **Special responses:** `responseCode == "407"` sets `changeMobileRequest = 1`; `"401"` shows alert and navigates to `response.deeplink`.
- **OTP Modal (`EnterOTPFragment.kt:93-235,350-650`):**
  - 6 separate 1-digit `EditText` boxes (`otpOne`..`otpSix`) with auto-advance, backspace-to-previous, and `SmsRetriever` auto-read (`SMSReceiver`).
  - Masked target display: `XXXXXXXX` + last 2 digits for mobile; `maskEmailAddress(email)` for email.
  - Resend countdown timer (`otpValidationTime ?: 30` seconds). Hidden when `isCallCenterVerification == true`.
  - **APIs:**
    - Mobile OTP verify: `GET otp/validateOtp` (SHA-512 hashed OTP in `otp` header, `otpRefId`).
    - Call center OTP verify: `GET otp/epaValidateOtp` (when `isCallCenterVerification == true`).
    - Email OTP verify: `POST otp/verifyOtp` (`otphash`, `refid`, `email`).
    - Resend: `GET otp/reSendOtp`.
- **Email Verification (`EmailVerificationFragment.kt:109-229`):**
  - Field: `Email ID` (`edtEmail`), validated via `Patterns.EMAIL_ADDRESS`.
  - Calls `GET otp/generateOtp` (with `email` header) → opens `EnterOTPFragment` with `TYPE = "EMAIL_DATA"`.
- **User Type & Business Profile (`UserTypeFragment.kt:127-374`, `Constant.kt:25-29`):**
  - Calls `GET loadContent/getPageContent` (`deeplink: "userType"`).
  - Server-driven `OnBoardingAdapter` sections:
    - `WANT_TO_APPLY_FOR` (multi-select e.g. Agent / POS),
    - `DO_BUSINESS_AS` (Individual / Sole Prop / etc.),
    - `MONTHLY_POTENTIAL` (transaction volume slab),
    - `WANT_TO_APPLY_FOR_WITH_FOS` (shows FOS employee mobile input + `Verify` CTA triggering `POST postData/postKycData` + OTP),
    - `PAN_IMAGE_CAPTURE_VIEW_TYPE` (inline PAN card capture via `CapturePanImageFragment` + `CapturePanImagePreviewFragment` + `POST postData/postImageData` with `serviceType: "PAN_PDF"`).

### 2.4 Gap Table vs Rudra

| Item                                                          | Legacy                                                                                                                                              | Rudra (`mobile/onboarding-sdk` & BFF)                                                                                                                 | Severity                                                                        |
| :------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| **Signup + Resume split**                                     | Single `NewUserSignupScreenFragment` takes Mobile + PAN (+ optional Emp Mobile)                                                                     | `GET_STARTED` → `MOBILE_PAN` (new) or `ResumeIdentifierScreen` (resume by mobile or PAN) → `MOBILE_OTP`                                               | **Low** (Cleaner UX; same BFF session)                                          |
| **Employee Mobile / FOS OTP on Signup & UserType**            | `NewUserSignupScreenFragment` has optional `empPhoneNumerEdt`; `UserTypeFragment` has `WANT_TO_APPLY_FOR_WITH_FOS` with FOS mobile verification OTP | `PersonalForm` has `personal.employeeCode` (3–100 alphanumeric), but no Employee/FOS mobile number field or FOS OTP verification at signup/agent-type | **High**                                                                        |
| **User Type options (`DO_BUSINESS_AS`, `MONTHLY_POTENTIAL`)** | `UserTypeFragment` captures `WANT_TO_APPLY_FOR`, `DO_BUSINESS_AS`, `MONTHLY_POTENTIAL`                                                              | `AgentTypeScreen` only asks `agent` vs `distributor` (`OnboardingRepository.kt:20-24`)                                                                | **Medium**                                                                      |
| **Call-center OTP (`epaValidateOtp`)**                        | `EnterOTPFragment` supports `isCallCenterVerification` mode                                                                                         | Not present in Rudra BFF/SDK                                                                                                                          | **Medium**                                                                      |
| **PAN card capture timing**                                   | Captured inside `UserTypeFragment` (`PAN_IMAGE_CAPTURE_VIEW_TYPE` via `CapturePanImageFragment`)                                                    | Captured later in `DOCUMENTS` step (`pan_card`)                                                                                                       | **Low** (Step order difference; BFF accepts `pan_card` once application exists) |
| **SMS Retriever auto-fill**                                   | `SmsRetriever` + `SMSReceiver` auto-populates 6-digit OTP                                                                                           | Manual 6-digit OTP input (`OtpScreen`)                                                                                                                | **Low**                                                                         |
| **Email verification step**                                   | `EmailVerificationFragment` → `EnterOTPFragment`                                                                                                    | `EMAIL` → `EMAIL_OTP` (`/application/email-otp` + `/verify`)                                                                                          | **Low** (Parity achieved; also configurable via `steps.email`)                  |

---

## 3. PAN Check, Name Declaration, Personal Details, Aadhaar / eKYC & Address

### 3.1 Mapping

- **Legacy:** `PersonalDetailsFragment.kt`, `NameDeclarationFragment.kt`, `PanInfoMismatchFrag.kt`, `ConsentApprovalFragment.kt`, `WebViewFragment.kt`, `AdharConfirmationFragment.kt`, `AddressProofFragment.kt`, `AddressDetailFragment.kt`, `SelectAddressFragment.kt`, `SelectStateFragment.kt`, `PoliticallyExposedFragment.kt`, `GSTINverificationFragment.kt`.
  - **Dead / Unimported legacy files:** `EnterAadharFragment.kt`, `EnterAadharOtpFragment.kt`, `AadharSuccessFragment.kt`, `PanDataDetailFragment.kt` (not routed in `DeeplinkParserManager.kt` or any active fragment; replaced by `ConsentApprovalFragment` + `WebViewFragment`).
- **Rudra:** `ApplicationScreens.kt` (`PAN_CHECK`, `NAME_DECLARATION`, `AADHAAR_METHOD`, `AADHAAR_OTP`, `AADHAAR_WALLET`), `HostedWebViewScreen.kt`, `ApplicationForms.kt` (`PersonalForm`, `AddressForm`, `DeclarationsForm`), `bff/src/modules/onboarding/routes.ts` (`/pan-check`, `/pan-declaration`, `/aadhaar-otp*`, `/wallet*`, `/lookups/pincodes/:pincode`, `/sections/personal`, `/sections/address`, `/sections/declarations`).

### 3.2 Who uses it and how it is reached

- Reached via `MainScreenMasterFragment` tab 1 (`Personal`) or backend `deeplink` chain: `personalDetails` → `consentPage` (Aadhaar consent) → `nsdlWebview` (DigiLocker/NSDL WebView) → `aadharConfirmation` / `adressProof` / `verifyDetails` (Address Detail popup) → `nameDeclarationPage` (on mismatch) → `politicallyExposed` / `Business`.

### 3.3 Feature Inventory (Legacy)

- **Personal Details (`PersonalDetailsFragment.kt:127-468,796-844`):**
  - Calls `GET loadContent/getPageContent` (`deeplink: "personalDetails"`).
  - **Fields:**
    1. `Name` (prefilled, `editable` server-driven)
    2. `DOB` (`DatePickerDialog`, `dd/MM/yyyy`, min `01/01/1900`, max `today - 18 years`, rejects < 18 yrs with toast `age_18_suggestion`)
    3. `Gender` (text/editable)
    4. `PAN Number`, `Aadhaar Number` (masked/read-only), `Mobile Number`
    5. `Email Address` (`UiUtils.validateEmail`, info icon opens email info popup; can trigger email OTP if unverified)
    6. `Education` (mandatory dropdown via `OpenPopupFragment`), `Marital Status` (dropdown), `Religion` (dropdown)
    7. `Aadhaar Address` (read-only: address, pincode, city, district, state)
    8. `Display Address Toggle` ("Same as Aadhaar address" — hides/shows `Present Address`, `Pincode`, `City`, `District`, `State` via `SelectStateFragment`)
    9. `Employee Code` (regex `^[a-zA-Z0-9]{3,100}`, prefilled & disabled if `agentID` intent extra is set)
    10. `Referral Code` (toggle `referalToggleBtn` shows/hides input; regex `^[a-zA-Z0-9]{5,6}`)
    11. `Politically Exposed` toggle (`Y`/`N`) + opens `PoliticallyExposedFragment` self-declaration modal.
  - Submits via `POST postData/postKycData`.
- **PAN Mismatch & Name Declaration (`PanInfoMismatchFrag.kt`, `NameDeclarationFragment.kt:80-199`):**
  - `NameDeclarationFragment` loads `nameDeclarationPage` options (`NameDeclarationAdapter` radio list of PAN vs Aadhaar vs Bank name) and submits `selectedName` via `POST postData/postKycData`.
- **Aadhaar / eKYC (`ConsentApprovalFragment.kt`, `WebViewFragment.kt`, `AdharConfirmationFragment.kt`):**
  - `ConsentApprovalFragment`: bottom sheet with Aadhaar consent text, `Agree` (`aadharConsent = true`) / `Cancel` (`aadharConsent = false`) → `POST postData/postKycData`.
  - `WebViewFragment` (`nsdlWebview`): hosts DigiLocker/NSDL URL with `JSBridge.showMessageInNative` (`Constant.kt:158-170`).
  - `AdharConfirmationFragment`: confirms Aadhaar fetch; for `AGENT_USER`, can trigger `cameraCapture` (`aadharFrontCapture` / `aadharBackCapture` in `AddressProofFragment.kt:97`).
- **Address Proof & Detail (`AddressProofFragment.kt`, `AddressDetailFragment.kt:129-178`):**
  - `AddressProofFragment`: displays Aadhaar front/back images (`adharCardFrontImagePath`, `adharCardBackImagePath`) and checklist; `location_img` in `AddressDetailFragment` looks up 6-digit `pinCode` via `GET <pincode_url>` and opens `SelectAddressFragment` (`PostOffice` → sets `district`, `state`, `city`, `subDistrict`, `pinCode`).

### 3.4 Gap Table vs Rudra

| Item                                              | Legacy                                                                                                                   | Rudra (`mobile/onboarding-sdk` & BFF)                                                                                                                                       | Severity                                      |
| :------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------- |
| **Step order (Personal vs PAN vs Aadhaar)**       | `PersonalDetails` → `ConsentApproval` → `WebView` → `AddressDetail` → `NameDeclaration`                                  | `PAN_CHECK` → (`NAME_DECLARATION`) → `PERSONAL_DETAILS` → `AADHAAR_METHOD` (`AADHAAR_OTP` / `AADHAAR_WALLET`) → `ADDRESS` → `DECLARATIONS`                                  | **Low** (Approved in `p8-onboarding-flow.md`) |
| **Aadhaar front/back upload fallback**            | `AddressProofFragment` + `DeeplinkParserManager` support `aadharFrontCapture` / `aadharBackCapture`                      | `flow.ts:171-172` only marks `aadhaar_front`/`aadhaar_back` required if already uploaded; SDK `DOCUMENTS` does not offer Aadhaar front/back capture when wallet/OTP is used | **Low** (Simulated OTP + Wallet cover eKYC)   |
| **Aadhaar address vs Present address toggle**     | `PersonalDetailsFragment:546-564` has `"Same as Aadhaar"` toggle that hides/copies Aadhaar address                       | `AddressForm` prefills from Aadhaar and lets user edit via pincode lookup or manual mode; no explicit "Same as Aadhaar" reset toggle                                        | **Low**                                       |
| **Personal `city` field**                         | `PersonalDetailsFragment` & `AddressDetailFragment` capture `city` alongside `district`, `subDistrict`/`tehsil`, `state` | `AddressForm` has `line1`, `line2`, `pincode`, `state`, `district`, `tehsil` (no separate `city` field)                                                                     | **Medium**                                    |
| **PEP / Self-declaration as separate modal**      | Toggle on `PersonalDetails` + `PoliticallyExposedFragment` modal                                                         | Dedicated `DECLARATIONS` step (`DeclarationsForm`) with PEP boolean + self-declaration checkbox                                                                             | **Low** (Cleaner in Rudra)                    |
| **`GSTINverificationFragment` standalone screen** | Standalone stub screen (`GSTINverificationFragment.kt`) with Udyam toggle                                                | Integrated into `BusinessForm` (`business.gstin`, verified via `POST /application/gstin-check`)                                                                             | **Low**                                       |
| **Field-level validation on Continue**            | `EditText.error` on some fields, `Toast` on others                                                                       | `ONBOARDING_SDK_UX.md` Batch 8 (14 Dec owner rule): per-field red border + message + scroll-to-first                                                                        | **High** (Pending Batch 8 implementation)     |

---

## 4. Business Details & Document / Selfie Camera Capture

### 4.1 Mapping

- **Legacy:** `BusinessVerificationFragment.kt`, `BusinessVeriDocUploadFragment.kt`, `BusinessVeriDocUploadedFragment.kt`, `BusinessProofFragment.kt`, `BusinessProofUploadedFragment.kt`, `BusinessSelfieWithStoreFragment.kt`, `BusinessSelfieWithStoreUploadedFragment.kt`, `BusinessDocUploadSuccess.kt`, `SelectBusinessDocFragment.kt`, `ListOfDocumentFragment.kt`, `DocumentUploadFragment.kt`, `CaptureImageFragment.kt`, `CaptureImagePreviewFragment.kt`, `SelfieCameraCaptureFragment.kt`, `ViewExampleFragment.kt`, `TehsilPopupFragment.kt`.
  - **Dead / Unimported legacy files:** `SelfDeclarationFragment.kt` (never instantiated; `BusinessVerificationFragment.kt:597` opens `PoliticallyExposedFragment` instead).
- **Rudra:** `ApplicationForms.kt` (`BusinessForm`), `ApplicationScreens.kt` (`DOCUMENTS`), `DocumentCapture.kt` (`DocumentCaptureList`, `FullScreenCameraDestination`, `FullScreenPreviewDestination`), `bff/src/modules/onboarding/routes.ts` (`/sections/business`, `/application/gstin-check`, `/application/documents`).

### 4.2 Who uses it and how it is reached

- Reached via `MainScreenMasterFragment` tab 3 (`Business`) or deeplinks: `businessVerification` → `businessDocUpload` / `business_veri_doc_upload` → `business_proof` → `busin_selfi_w_s_up` → camera deeplinks (`cameraDocumentForBusinessProofCapture`, `cameraPhotoWithShopCapture`, `cameraPhotoBusinessGoodsCapture`, `cameraSelfieWithBusinessOwnerCapture`).

### 4.3 Feature Inventory (Legacy)

- **Business Details (`BusinessVerificationFragment.kt`, `DataModel.kt:672-702`):**
  - **Fields:**
    1. `Shop Name` (`shopName`), plus `"Is shop name same as..."` toggle (`toogleButton` / `isshopNameSame`)
    2. `Shop Address` (`shopAddress`) — supports **Voice-to-Text** (`speechToTextLauncher`, `RecognizerIntent`), **GPS Geocoder** auto-fill (`Geocoder`, line 1469), and **Transliteration** to Latin ASCII (`shopAddressTransliterator`, line 94)
    3. `Pincode` (`pincode`) — auto-fetches post office list + `GET getTahsil` (`districtname`, `statename`)
    4. `Tehsil` (`tehsil`) — dropdown via `TehsilPopupFragment`
    5. `Area Type` (`areaType` + `areaTypeData`, e.g., Urban/Rural)
    6. `City` / `Village` / `District` / `SubDistrict` / `State` (`SelectStateFragment`)
    7. `Business Category` (`businessCategory` + `businessCategoryData`) + Sub-category
    8. `GSTIN Number` (`gstinNumber`, optional; regex `[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9]Z[A-Z0-9]` via `UiUtils.validateGSTN`)
    9. `Name as per Bank Account` (`nameAsPerBankAccountUserInput`, min 3 chars)
    10. `Terms & Conditions` checkbox + `Self Declaration` link (`PoliticallyExposedFragment`).
- **Business Documents & Selfie (`BusinessVeriDocUploadFragment.kt`, `DeeplinkParserManager.kt:78-82`):**
  - Document types captured:
    1. Business Proof (`cameraDocumentForBusinessProofCapture` + `SelectBusinessDocFragment` document type picker + `ListOfDocumentFragment` accepted docs list)
    2. Photo with Shop (`cameraPhotoWithShopCapture`)
    3. Photo of Business Goods (`cameraPhotoBusinessGoodsCapture`)
    4. Selfie with Business Owner / Store (`cameraSelfieWithBusinessOwnerCapture` → `SelfieCameraCaptureFragment`)
  - Example viewer: `ViewExampleFragment` shows sample photo instructions.
- **Camera Capture (`CaptureImageFragment.kt`, `SelfieCameraCaptureFragment.kt`):**
  - CameraX `Preview` + `ImageCapture` (back camera default; `SelfieCameraCaptureFragment` supports front/back toggle and `flip()` for front camera).
  - **Watermark (`UiUtils.addWatermark`, `UiUtils.kt:273-365`):** Stamps timestamp/location watermark onto captured bitmap before JPEG compression (quality 70).
  - Preview screen (`CaptureImagePreviewFragment`) → Retake or Upload (`POST postData/postImageData`, multipart with `currentPage`, `serviceType`, `docReuploadFlag`).

### 4.4 Gap Table vs Rudra

| Item                                                                       | Legacy                                                                                                            | Rudra (`mobile/onboarding-sdk` & BFF)                                                                                                                                                                 | Severity                                                                     |
| :------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------- |
| **Required documents per agent type**                                      | Server-driven list including `business_proof`, `shop_photo`, `business_goods`, `selfie_with_store`                | `flow.ts:169-170` hardcodes `pan_card`, `shop_photo`, `selfie_with_store`, `bank_proof` (+ `business_proof` for `distributor` only); no `business_goods` photo and not yet in admin onboarding config | **High** (Batch 0 of `ONBOARDING_SDK_UX.md` moves required docs into config) |
| **Business fields (`areaType`, `city`/`village`, `nameAsPerBankAccount`)** | `BusinessVerificationModel` includes `areaType` (Urban/Rural), `city`, `village`, `nameAsPerBankAccountUserInput` | `BusinessForm` has only `name`, `category`, `gstin` (address/location are in `AddressForm`)                                                                                                           | **Medium**                                                                   |
| **Business proof document subtype selector & accepted-docs modal**         | `SelectBusinessDocFragment` + `ListOfDocumentFragment`                                                            | Single `business_proof` upload slot with static instruction text; no document subtype picker                                                                                                          | **Medium**                                                                   |
| **Photo watermark (timestamp/lat-long)**                                   | `UiUtils.addWatermark` stamps timestamp on captured photos                                                        | `DocumentCapture.kt` uploads EXIF-oriented JPEG without visual watermark (location is sent in `X-Device-Context` / capture headers)                                                                   | **Low** (Server-side audit metadata replaces visual stamp)                   |
| **Voice-to-text & Geocoder on Shop Address**                               | `speechToTextLauncher` + `Geocoder` in `BusinessVerificationFragment`                                             | Standard text input + pincode lookup in `AddressForm`                                                                                                                                                 | **Low**                                                                      |
| **View Example photo modal**                                               | `ViewExampleFragment` shows sample document/shop photo                                                            | Textual framing guide in `FullScreenCameraDestination` (`DocumentCapture.kt`); no sample image modal                                                                                                  | **Medium**                                                                   |

---

## 5. Bank Account Verification (Manual, Cheque OCR, Penny Drop, Name Mismatch)

### 5.1 Mapping

- **Legacy:** `BankProofSelectionFragment.kt`, `BankProofCaptureFragment.kt`, `BankChequeDetailsFragment.kt`, `BankAddManuallyFragment.kt`, `SelectBankFragment.kt`, `VerifyTransactionFragment.kt`, `TransactionConfirmationFragment.kt`, `BankNameMismatchFragment.kt`, `BankFinalStepFragment.kt`.
- **Rudra:** `ApplicationScreens.kt` (`BANK_ACCOUNT`, `BANK_PROOF`, `PENNY_DROP`, `BANK_NAME_MISMATCH`, `BANK_MISMATCH_CONSENT`), `ApplicationForms.kt` (`BankForm` for `BANK_MANUAL`), `bff/src/modules/onboarding/routes.ts` (`/lookups/ifsc/:ifsc`, `/application/bank-checks*`, `/application/bank-ocr`, `/application/bank-mismatch-consent`).

### 5.2 Who uses it and how it is reached

- Reached via `MainScreenMasterFragment` tab 2 (`Bank`) or deeplink `bankProofSelection` / `bankProof` → either `BankProofCaptureFragment` (camera) → `BankChequeDetailsFragment` (OCR-prefilled fields) OR `BankAddManuallyFragment` (manual entry) → `VerifyTransactionFragment` (penny drop) → `TransactionConfirmationFragment` (RRN / ₹1 amount confirm) / `BankNameMismatchFragment` (name mismatch consent) → `BankFinalStepFragment`.

### 5.3 Feature Inventory (Legacy)

- **Proof Selection (`BankProofSelectionFragment.kt:78-134`):**
  - Lists bank proof options (Cancelled Cheque, Bank Passbook, Bank Statement) with `View Example` link and `Add Manually` option.
- **Cheque / Passbook OCR (`BankChequeDetailsFragment.kt:111-200`):**
  - After capturing cheque/passbook (`cameraCheckCapture` / `cameraBankPassbookCapture` / `cameraBankStatementCapture`), loads `BankChequeDetailsFragment` with OCR-populated editable/locked fields: `Account Holder Name`, `Account Number`, `Bank Name`, `IFSC Code`, `Account Type` (`Savings` / `Current` spinner).
- **Manual Bank Entry (`BankAddManuallyFragment.kt:119-200`):**
  - `Bank Name` picker (`SelectBankFragment` searchable list), `Account Number`, `IFSC Code` (regex `^[A-Z]{4}[A-Z0-9]{7}$`), `Account Holder Name`, `Account Type`.
- **Penny Drop & Transaction Confirmation (`VerifyTransactionFragment.kt`, `TransactionConfirmationFragment.kt`):**
  - Calls `POST postData/postKycData` to initiate penny drop (`₹1` credit).
  - `VerifyTransactionFragment` offers two CTAs (`firstCta` / `secondCta`); `TransactionConfirmationFragment` asks user to confirm `RRN Number` and `Amount Received` (reverse penny-drop / confirmation).
- **Name Mismatch Consent (`BankNameMismatchFragment.kt:90-150`):**
  - Displays registered name vs bank-returned name, terms checkbox (`checkTermsConditionImg`), and `Submit` → `POST postData/postKycData` (or re-enter bank).

### 5.4 Gap Table vs Rudra

| Item                                                                         | Legacy                                                                                        | Rudra (`mobile/onboarding-sdk` & BFF)                                                                            | Severity                                                      |
| :--------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| **Account Type (`Savings` / `Current`)**                                     | `BankChequeDetailsFragment` & `BankAddManuallyFragment` include `Account Type` spinner        | `BankForm` (`ApplicationForms.kt:1414`) only has `accountNumber`, `ifsc`, `holderName` (no `accountType`)        | **Medium**                                                    |
| **Searchable Bank Name picker**                                              | `SelectBankFragment` searchable bank list                                                     | `BankForm` auto-resolves bank/branch from 11-char IFSC (`GET /lookups/ifsc/:ifsc`); no bank list picker          | **Low** (IFSC lookup is faster; bank name returned by lookup) |
| **Penny drop RRN / Amount confirmation (`TransactionConfirmationFragment`)** | Optional modal asking user to confirm RRN & amount received                                   | `PENNY_DROP` polls `GET /application/bank-checks/:attemptId` automatically without user RRN entry                | **Medium**                                                    |
| **Cheque/Passbook OCR + Manual toggle**                                      | `BankProofSelectionFragment` → OCR (`BankChequeDetailsFragment`) or `BankAddManuallyFragment` | `BANK_ACCOUNT` choice → `BANK_MANUAL` (`BankForm`) or `BANK_PROOF` (`POST /application/bank-ocr`) → `PENNY_DROP` | **Low** (Parity achieved)                                     |
| **Bank Name Mismatch consent**                                               | `BankNameMismatchFragment` with checkbox + submit                                             | `BANK_NAME_MISMATCH` choice (accept with consent or change account) → `BANK_MISMATCH_CONSENT`                    | **Low** (Parity achieved)                                     |
| **IFSC regex**                                                               | `^[A-Z]{4}[A-Z0-9]{7}$` (`UiUtils.kt:122`)                                                    | `^[A-Z]{4}0[A-Z0-9]{6}$` (`Validators.kt:79`, stricter 5th char `0`)                                             | **Low** (Standard RBI IFSC format)                            |

---

## 6. Review, Terms/Consent, eSign, Submit & Status / Resume

### 6.1 Mapping

- **Legacy:** `ReviewDetailsFragment.kt`, `ReviewESignStartFragment.kt`, `ReviewESignConsentFragment.kt`, `ReviewESignPdfViewerFragment.kt`, `ReviewESignWebViewFragment.kt`, `ReviewESignSelfImageFragment.kt`, `ReviewSignedFragment.kt`, `ReviewApplicationReceivedFragment.kt`, `SuccessFailFragment.kt`, `SuccessFragment.kt`.
- **Rudra:** `ApplicationScreens.kt` (`REVIEW`, `TERMS`, `ESIGN`, `APPLICATION_RECEIVED`, `UNDER_REVIEW`, `ALREADY_REGISTERED`), `HostedWebViewScreen.kt`, `bff/src/modules/onboarding/routes.ts` (`/application/agreement*`, `/application/esign*`, `/application/submit`, `/application/status`).

### 6.2 Who uses it and how it is reached

- Reached via `MainScreenMasterFragment` tab 4 (`Review`) or deeplink `reviewDetails` → `reviewEsign` (`ReviewESignStartFragment`) → `eSignDocPreview` (`ReviewESignPdfViewerFragment`) → `review_Esign` (`ReviewESignConsentFragment`) → `reviewWebview` (`ReviewESignWebViewFragment`) → `review_success` (`ReviewSignedFragment`) → `reviewAppReceived` (`ReviewApplicationReceivedFragment`).

### 6.3 Feature Inventory (Legacy)

- **Review Details (`ReviewDetailsFragment.kt:85-120`):**
  - Displays `Application No` + collapsible/list sections (`ReviewDetailsAdapter`) + CAF form PDF link (`cafFormUrlTV`) + `Proceed` (`POST postData/postKycData`).
- **eSign Start & PDF Preview (`ReviewESignStartFragment.kt:92-120`, `ReviewESignPdfViewerFragment.kt`):**
  - Displays step checklist (`steps`), up to **two** consent checkboxes (`checkbox` + `checkboxSecond`) and two clickable T&C links (`termClickableLink`, `termClickableLinkSecond`).
  - `ReviewESignPdfViewerFragment` renders generated CAF/agreement PDF before signing.
- **eSign Consent & WebView (`ReviewESignConsentFragment.kt`, `ReviewESignWebViewFragment.kt`):**
  - Checkbox `"I have read and I accept the terms and conditions and I agree to e-sign..."` + `"eSign with Aadhaar / Virtual ID (VID)"`.
  - `ReviewESignWebViewFragment` opens NSDL/eSign WebView and listens for callback.
  - `ReviewESignSelfImageFragment` (`photoCaptureSuccess`): captures/shows selfie after signing if required.
  - `ReviewSignedFragment` (`review_success`) → `ReviewApplicationReceivedFragment` (`reviewAppReceived`): displays application number, status image, and returns `Pending` / `Completed` to host.

### 6.4 Gap Table vs Rudra

| Item                                                   | Legacy                                                                                   | Rudra (`mobile/onboarding-sdk` & BFF)                                                                                                                      | Severity                                  |
| :----------------------------------------------------- | :--------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------- |
| **Agreement PDF preview before eSign**                 | `ReviewESignPdfViewerFragment` renders the generated agreement PDF inside the app        | `TERMS` generates agreement (`POST /application/agreement`) and shows a link/status, but does not render an in-app PDF viewer before `ESIGN`               | **Medium**                                |
| **Post-eSign selfie (`ReviewESignSelfImageFragment`)** | `photoCaptureSuccess` deeplink captures a post-sign selfie                               | Not present in Rudra (`ESIGN` → `submit` directly)                                                                                                         | **Medium**                                |
| **Review Edit links**                                  | `ReviewDetailsFragment` is read-only summary + CAF link                                  | Rudra `REVIEW` includes direct **Edit** links per section (kept per `ONBOARDING_SDK_UX.md` §C)                                                             | **Low** (Rudra improvement)               |
| **Status / Resume handling**                           | Resume via `validateAgent` + `mainScreen` tabs; exit status via `getKycCompletionStatus` | `ResumeIdentifierScreen` (mobile or PAN) → `MOBILE_OTP` → resumes at server `currentStep` (`UNDER_REVIEW`, `ALREADY_REGISTERED`, or first incomplete step) | **Low** (Parity achieved)                 |
| **Submit button clarity & loading state**              | `ReviewSignedFragment` → `ReviewApplicationReceivedFragment`                             | `ONBOARDING_SDK_UX.md` Batch 4 updates post-sign Continue to `"Submit application"` with explicit loading state                                            | **High** (Pending Batch 4 implementation) |

---

## 7. Re-KYC & Rejection / Resubmission

### 7.1 Mapping

- **Legacy:** `RekycGetStartedFragment.kt`, `ReKycInitiatePage.kt`, `ReKycBusinessVeriDocUploadFragment.kt`, `ReKycCaptureImageFragment.kt`, `ReKycSuccessPageFragment.kt`, `ReKycSuccessFragment.kt`, `CorrectionRequireFragment.kt`.
- **Rudra:** `ApplicationScreens.kt` (`REKYC_REQUIREMENTS`, `REKYC_CORRECTIONS`, `REKYC_REVIEW`, `REKYC_SUBMIT`, `REKYC_RECEIVED`), `bff/src/modules/onboarding/routes.ts` (`/rekyc-sessions`, `/application` with `sourceReviewId` + `corrections`).

### 7.2 Who uses it and how it is reached

- Reached when host launches with `sessionRefString` / `isRekycJourney` extras (`GetStartedFragment` → `RekycGetStartedFragment`), or via deeplink `reKycInitiatePage` (`ReKycInitiatePage`).

### 7.3 Feature Inventory (Legacy)

- **Re-KYC Get Started (`RekycGetStartedFragment.kt:86-120`):**
  - Calls `GET reKyc/loadSignUp` (with `sessionrefno`, `panNo`, `mobileNo`).
  - Shows `CorrectionPopUpData` / `CorrectionRequireFragment` listing what needs correction.
  - Submits via `POST reKyc/initiateKyc` (`INITIATE_RE_KYC_DATA`).
- **Re-KYC Initiate (`ReKycInitiatePage.kt:75-120`):**
  - Displays `rekycUserName` and `"Start Re-KYC"` CTA → `POST reKyc/postReKycData` (`POST_RE_KYC_DATA`).
- **Re-KYC Document Upload (`ReKycBusinessVeriDocUploadFragment.kt:91-150`, `ReKycCaptureImageFragment.kt`):**
  - Calls `GET reKyc/getPageContent` (`GET_REKYC_PAGE_CONTENT`).
  - Lists only the rejected/flagged documents (`ReKycBusinessDocUploadAdapter`), opens `ReKycCaptureImageFragment` (or `SelectBusinessDocFragment` / `ListOfDocumentFragment`), and uploads via `POST reKyc/postImageData` (`REKYC_POST_IMAGE_DATA`).
  - Tracks uploaded docs in `reKycDocUploadList`; CTA submits via `POST reKyc/postReKycData`.
- **Re-KYC Success (`ReKycSuccessPageFragment.kt:50-100`, `ReKycSuccessFragment.kt`):**
  - Shows HTML-formatted title/subtitle and returns `STATUS_COMPLETED` (`Completed`) to host.

### 7.4 Gap Table vs Rudra

| Item                                            | Legacy                                                                                            | Rudra (`mobile/onboarding-sdk` & BFF)                                                                                                                               | Severity                                                        |
| :---------------------------------------------- | :------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------- |
| **Corrections card duplication & Saved status** | `ReKycBusinessVeriDocUploadFragment` shows one row per flagged document with upload status        | `REKYC_CORRECTIONS` currently renders reviewer reason and capture card separately and does not clear "needs correction" after save (`ONBOARDING_SDK_UX.md` Batch 6) | **High** (Pending Batch 6 implementation)                       |
| **Re-KYC agreement reuse**                      | Re-KYC flow goes straight from `ReKycBusinessVeriDocUploadFragment` to `ReKycSuccessPageFragment` | Rudra `flow.ts:200-204,237-240` reuses inherited signed agreement if on file, else asks `TERMS` + `ESIGN`                                                           | **Low** (Approved 23 Nov owner decision)                        |
| **Host return status on Re-KYC submit**         | `ReKycSuccessPageFragment:94` returns `STATUS_COMPLETED`                                          | Rudra `REKYC_RECEIVED` returns `OnboardingResult.Pending` (awaiting KYC officer review in P7 portal)                                                                | **Medium** (Intentional P7 rule: review is never auto-approved) |
| **Re-KYC without `sessionrefno` (by mobile)**   | Requires `sessionrefno` from host                                                                 | Rudra `OnboardingMode.ReKyc(reference = null)` supports launching re-KYC by mobile without a review ID (`p8-onboarding-flow.md:67`)                                 | **Low** (Rudra improvement)                                     |

---

## 8. Dropped / Out-of-Scope Legacy Modules (Reference Only)

Per `docs/P7_KYC_ONBOARDING.md` and `docs/p8-onboarding-flow.md` (23 Nov 2026 owner decisions), the following legacy modules in `android-mobi` are **intentionally excluded** from Rudra:

- **Lending & FinBit:** `LoanAcceptRejectFragment.kt`, `LoanNoGoFragment.kt`, `LoanStatusFragment.kt`, `LendingCallBackWaitFragment.kt`, `FinBitWebview.kt`, `FinBitStatusFragment.kt`, `CREATE_ORDER`, `PAYMENT_STATUS`, `STATUS_NOGO` (`"LoanReject"`).
- **POS Device & eNach:** `MenuConstants` `DEVICE_*` actions (`6`–`11`, `20`–`24`), `DeviceENachRecyclerAdapter.kt`, `QRScannerFragment.kt` (device serial scan).
- **Dead / Unused Fragments:** `EnterAadharFragment.kt`, `EnterAadharOtpFragment.kt`, `AadharSuccessFragment.kt`, `PanDataDetailFragment.kt`, `SelfDeclarationFragment.kt`, `DashBoardFragment.kt` (legacy placeholder).

---

## 5. Contract Impact (Core & BFF)

1. **Required documents in Onboarding Config (`bff/src/modules/onboarding/config-schema.ts`, `flow.ts`):**
   - Move `requiredDocumentTypes` per `agentType` into `OnboardingConfig` (admin-editable, validated in `config-validation.ts`), and optionally add `business_goods` if retained (see Owner Question 4.1).
2. **FOS / Employee Mobile & OTP on Signup (if retained per Owner Question 2.1):**
   - **BFF (`routes.ts`, `schemas.ts`):** Add optional `employeeMobile` on `POST /sessions` and/or `AGENT_TYPE` step with optional FOS OTP verification.
   - **Core (`onboarding.ts`):** Add `employeeMobile` / `fosVerified` to `onboardingCreateSchema`.
3. **Additional Business & Bank Fields (if retained per Owner Questions 3.1, 4.2, 5.1):**
   - **Core & BFF:** Add optional `address.city`, `business.areaType` (`urban` | `rural`), and `bank.accountType` (`savings` | `current`) to `onboardingUpdateSectionSchema` and `onboardingBankStartSchema`.
4. **No new Core endpoints needed** for `ONBOARDING_SDK_UX.md` Batches 1–8 (all UI/validation/config-driven).

---

## 6. Proposed Build Order

All work packages are sized for one agent each and respect the existing `ONBOARDING_SDK_UX.md` queue:

1. **WP-OB0 (BFF Config & Contract):** Decide Owner Questions below; implement `ONBOARDING_SDK_UX.md` Batch 0 (required document types per `agentType` in `onboarding_config`) + any approved optional fields (`city`, `areaType`, `bank.accountType`, `employeeMobile`). Run `pnpm core:generate` & `pnpm api:generate`.
2. **WP-OB1 (SDK Entry, Launcher & Welcome — UX Batches 1–3):** Neutral launcher/splash mark, `LanguageScreen` → Welcome with enabled step groups + EN/HI toggle, `DemoActivity` realistic host + Developer settings.
3. **WP-OB2 (SDK Loading, Form Shell & Field Errors — UX Batches 4, 5, 7, 8):** Depends on WP-OB0. In-flight button spinners, `StepPage` header/support row cleanup, Back confirmation dialogs (Batch 7), and per-field red border + message + scroll-to-first + `fieldErrors` mapping (Batch 8).
4. **WP-OB3 (SDK Re-KYC & Remaining Parity Gaps — UX Batch 6 + Approved Gaps):** Depends on WP-OB0. Unified `REKYC_CORRECTIONS` card (Batch 6), GPS-off → Settings prompt, and any approved legacy fields (`accountType`, `areaType`, `city`, PDF agreement preview, post-eSign selfie, RRN confirm).

---

## 7. Owner Questions

Each question reflects a real product decision where legacy `android-mobi` and Rudra currently differ. Default recommendation is **"follow legacy"** unless an approved standing rule applies.

1. **GPS / Location Service OFF prompt (`MobiMainActivity.kt:420-438`):** Legacy blocks and prompts the user to open `ACTION_LOCATION_SOURCE_SETTINGS` if Location permission is granted but device GPS is turned off. Rudra checks permission + mock location, but not GPS-off. **Recommendation:** Follow legacy — add the GPS-off dialog before starting onboarding.
2. **Employee / FOS Mobile & OTP on Signup and User Type (`NewUserSignupScreenFragment`, `UserTypeFragment`):** Legacy allows capturing an Employee/FOS mobile number with OTP verification and asks `DO_BUSINESS_AS` + `MONTHLY_POTENTIAL`, whereas Rudra only asks `Agent` vs `Distributor` and optional `employeeCode` in Personal Details. **Recommendation:** Keep Rudra's `agent` / `distributor` + `employeeCode` unless field-assisted (FOS) onboarding with OTP is required in v2; if required, follow legacy.
3. **Personal/Address `city`, Business `areaType`, and Bank `accountType` (`Savings` / `Current`):** Legacy collects `city`, `areaType` (Urban/Rural), and `bank.accountType` (`Savings` / `Current`). Rudra omits all three. **Recommendation:** Follow legacy — add `bank.accountType` (`Savings`/`Current`) and `business.areaType` (`Urban`/`Rural`) as config-driven fields; keep `address.city` optional if `tehsil` + `district` already suffice.
4. **Business Goods Photo & Document Subtype Picker (`BusinessVeriDocUploadFragment`, `SelectBusinessDocFragment`):** Legacy asks for a `business_goods` photo and lets the agent pick the `business_proof` document subtype (e.g., Shop Act, Udyam, GST cert) plus view example photos. Rudra has `pan_card`, `shop_photo`, `selfie_with_store`, `bank_proof`, and `business_proof` (distributor only) with no subtype picker or example image modal. **Recommendation:** Follow legacy — support `business_goods` and `business_proof` subtypes via the server-driven onboarding config (Batch 0).
5. **In-App Agreement PDF Preview & Post-eSign Selfie (`ReviewESignPdfViewerFragment`, `ReviewESignSelfImageFragment`):** Legacy renders the generated CAF/agreement PDF in-app before eSign consent and can capture a post-eSign selfie. Rudra skips the PDF preview screen and post-eSign selfie. **Recommendation:** Follow legacy on **in-app PDF preview** (important for informed consent); drop post-eSign selfie since `selfie_with_store` is already captured.
6. **Penny-Drop RRN / Amount Confirmation (`TransactionConfirmationFragment`):** Legacy shows a modal asking the agent to confirm RRN / ₹1 received after penny drop; Rudra polls `GET /application/bank-checks/:attemptId` automatically. **Recommendation:** Keep Rudra's automatic polling (more reliable than manual RRN entry).
