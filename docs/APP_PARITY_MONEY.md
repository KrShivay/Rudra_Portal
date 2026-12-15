# Android Agent App Part B: Money Services Parity Inventory (Legacy `androidcico` → Rudra)

- **Owner rule (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules intentionally differ (the project rules: TPIN on every money submit including incoming money; amount limits from server config; field errors on the field; messages in one place; APIs English-only; no DB deletes; outside providers simulated), those differences are marked **Intentional Standing Rule** rather than gaps.
- **Legacy baseline (read-only, `/Users/prateek_kumar/Documents/gitlabs/androidcico`):**
  - **DMT group:** `dmtbcmodule`, `yesbankdmtmodule`, `bcservicelimitmodule`, `airtelaftmodule`
  - **AePS & Agent eKYC group:** `aepsm`, `flutter_aeps_module`, `iciciekyc`, `yesbankregistrationmodule`
  - **UPI / QR group:** `qr`, `yesbankupiqr` (+ Flutter AAR `com.rapipay.upi_qr_module:flutter_release:1.0.0` in `app/build.gradle:361`)
  - **Network group:** `mynetworkmodule`, `newsaathi2saathi`, `oldsaathi2saathi`, `credittonetwork`
  - **Shell wiring:** `app/src/main/java/com/rapipay/android/agent/new_ui/DashBoardFragmentNew.kt`, `StatementFragmentNew.kt`, `registration/BaseRegistrationActivity.kt`, `settings.gradle`, `app/build.gradle`
- **Rudra baseline (read-only, `/Users/prateek_kumar/Documents/REACT/Rudra`):**
  - `mobile/android/agent/dmt/**`, `mobile/android/agent/aeps/**` (stub), `mobile/android/agent/upi/**`, `mobile/android/agent/network/**`, `mobile/android/biometric/**` (empty shell)
  - `docs/P10_AGENT_APP.md`, `docs/P10_UI_AUDIT.md`, `docs/WEB_PARITY_MONEY.md`, `docs/WEB_PARITY_CORE.md`, the project rules
- **Excluded (already inventoried):** PG (`docs/PG_PARITY.md`), Bank Settlement & Credit Request (`docs/SETTLEMENT_CREDIT_PARITY.md`).
- **Unverified items:** Exact backend-enforced fee/GST formulas, dynamic `PARAM1..N` report column schemas (`commonreportapi/report/*`), and server-side flag values returned by `aepsInitGlobal`, `fundTransferInitDetails`, and `getSender` are marked **unverified** where not statically typed in Android source.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win. Section 0 of `docs/WEB_PARITY_MONEY.md` and `docs/WEB_PARITY_CORE.md` applies to the app too (DMT config-driven amount split with per-chunk outcomes, bank master picker, BcAFT/BCFund skipped; AePS cash deposit, customer OTP, per-transaction 2FA flag, L1 devices; UPI Dynamic QR; network reversal with consent OTP).

- **DMT sender registration is config-driven:** server config decides which sender fields are required (e.g. address, date of birth, pincode for partners that need them, as in legacy BC11/YesBank) on web and app.
- **DMT transfer:** IFSC and names stay read-only on transfer (verified beneficiary details), as with settlement payouts.
- **AePS agent eKYC:** one Core-driven `ekycRequired` step (biometric/OTP) inside AePS, not bank-specific modules. Consent read-aloud (TTS) as an optional speaker button.
- **TPIN everywhere:** UPI QR cash withdrawal and Dynamic QR ask for TPIN; restored pending network transfers ask for TPIN again on retry.
- **Network:** who may send on each tab comes from service config/entitlements, not a hard-coded distributor role (legacy lets retailers send inter-network when enabled).

## 0. Owner Decisions & Standing Rules (14 Dec 2026)

This section applies the owner decisions already recorded in `docs/WEB_PARITY_MONEY.md §0` and `docs/WEB_PARITY_CORE.md §0`, plus Rudra's the project rules standing rules, and highlights Android-specific differences:

- **DMT (`WEB_PARITY_MONEY.md §0`):** One DMT flow (Core picks partner, no provider tabs) with one 6-digit TPIN per transfer, **plus config-driven amount splitting** (e.g., ₹5,000 chunks, single TPIN confirmation, per-chunk outcomes with one receipt per successful chunk). Skip `Airtel AFT` (`airtelaftmodule`) and `BCFund` (`bcservicelimitmodule` limit/Paytm-fetch). Follow legacy bank master picker next to IFSC lookup.
  - **Android-specific:** Legacy `dmtbcmodule` and `yesbankdmtmodule` support RD-service fingerprint capture (USB `AutoConnect` + Bluetooth scanners) and UIDAI Face RD (`in.gov.uidai.facerd`) for sender eKYC, GPS `LocationHelper` (`acqlat`/`acqlong`), and `ReceiptsActivityBCM` receipt sharing/printing. `:agent:dmt` currently stubs the Fingerprint eKYC tab (blocked on P9 `:biometric`).
- **AePS (`WEB_PARITY_MONEY.md §0`):** Follow legacy for Cash Deposit, customer SMS OTP before Cash Withdrawal / Aadhaar Pay when server asks, per-transaction agent 2FA driven by `perTxn2faRequired` on top of daily 2FA, server-driven amount limits, and Mantra L1 / Startek L1 device profiles.
  - **Android-specific:** `:agent:aeps` is currently a 19-line `ModulePlaceholder` stub and P9 `:biometric` (`BiometricKit.kt`) is an empty shell. Legacy `aepsm` also includes `AutoConnect` USB/Bluetooth RD discovery, UIDAI Face RD (`in.gov.uidai.facerd`), `TextToSpeech` consent readout, `FLAG_SECURE`, AEPS-failure → UPI QR handoff, and `NewAeps3Slip` / `NewAepsSlipNew` receipts.
- **UPI / QR (`WEB_PARITY_MONEY.md §0`):** Add general merchant **Dynamic QR** (`qr` module: ₹100–₹10,000, fee from config, no customer mobile, push on payment, retry) alongside UPI QR Cash Withdrawal (`yesbankupiqr`), with **TPIN on submit** (standing incoming-money rule) and AePS failure → UPI QR handoff.
  - **Android-specific:** `:agent:upi` currently implements only UPI QR Cash Withdrawal (and skips TPIN — `tpinRequired = false` in `UpiViewModel.kt:299`); it lacks Dynamic QR (`qr`), expires QR UI locally without gating buttons (`AU30`), and does not normalize `+91`/leading-zero on paste (`AU31`).
- **Network (`WEB_PARITY_CORE.md §0`):** Follow legacy `newsaathi2saathi` (Inter, Intra, Network Transfer, History, Reversal Consent with OTP) and `credittonetwork` (Push + Reverse).
  - **Android-specific:** `:agent:network` uses `role == "distributor"` gating, lacks `INTRANETWORK` / `NEARNETWORK` tables, lacks Reversal (`Reverse` / `PULL_FUN_TRANSFER` / `fundReverse`), lacks in-module Reversal Consent OTP, lacks 4-type history + summary bar, and has `AU34` (missing `Invoice` row button) and `AU39` (retried pending transfer skips TPIN).

---

## Summary Table

| Legacy Module(s)                                                                            | Rudra Target                        |   High | Medium |   Low | Notes / Standing Rules                                                                                                                                                 |
| ------------------------------------------------------------------------------------------- | ----------------------------------- | -----: | -----: | ----: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Part A:** `dmtbcmodule`, `yesbankdmtmodule`, `bcservicelimitmodule`, `airtelaftmodule`    | `:agent:dmt`                        |      5 |      4 |     2 | `airtelaftmodule` & `bcservicelimitmodule` skipped per §0; `:agent:dmt` missing ₹5k splitter, bank picker, biometric eKYC (`A10`), full `Add` vs `Verify & Add` parity |
| **Part B:** `aepsm`, `flutter_aeps_module` (dead), `iciciekyc`, `yesbankregistrationmodule` | `:agent:aeps` (stub) + `:biometric` |      6 |      3 |     1 | `:agent:aeps` is a stub (`ModulePlaceholder`); `:biometric` is empty; missing CW/AP/BE/MS/CD, 2FA, RD/FaceAuth, TTS, eKYC                                              |
| **Part C:** `qr`, `yesbankupiqr` (+ Flutter `upi_qr_module` AAR)                            | `:agent:upi`                        |      3 |      2 |     2 | Dynamic QR (`qr`) missing; TPIN on incoming money missing (`UpiViewModel.kt:299`); `AU30` expired QR, `AU31` `+91` paste, AEPS→QR handoff                              |
| **Part D:** `mynetworkmodule`, `newsaathi2saathi`, `oldsaathi2saathi`, `credittonetwork`    | `:agent:network`                    |      4 |      4 |     2 | `oldsaathi2saathi` legacy duplicate; missing Intra/Near tables, Reversal, Consent OTP, History summary bar, `AU34`, `AU39`                                             |
| **Total**                                                                                   |                                     | **18** | **13** | **7** |                                                                                                                                                                        |

---

# Part A: DMT (`dmtbcmodule`, `yesbankdmtmodule`, `bcservicelimitmodule`, `airtelaftmodule` → `:agent:dmt`)

## A.1 Mapping & Dead / Duplicate Analysis

- **`dmtbcmodule`** → `:agent:dmt` (`mobile/android/agent/dmt`). Primary multi-BC DMT module (BC2 Airtel, BC7 Fino, BC11 Jio). Wired in `settings.gradle:39`, `app/build.gradle:348`.
- **`yesbankdmtmodule`** → `:agent:dmt` (consolidated into single DMT flow per `WEB_PARITY_MONEY.md §0`). Legacy Yes Bank KYC DMT (`YesBankDmtBaseActivity`). Wired in `settings.gradle:21`, `app/build.gradle:331`.
- **`bcservicelimitmodule`** → **No Rudra equivalent (Skip per §0).** Originally BC service limit + Paytm (`BC1`) beneficiary fetch; `BCServiceLimitBaseActivity.kt:63-64` commented out `BCServiceLimitFragment` and `setupTabLayout()` so it now renders only `BCServiceTransactionHistoryFragment` ("BC Transaction History"). Wired in `settings.gradle:34`, `app/build.gradle:345`.
- **`airtelaftmodule`** → **No Rudra equivalent (Skip per §0).** Airtel Aadhaar-based Fund Transfer launching third-party `com.apbl.aft.LauncherActivity` WebView SDK. Wired in `settings.gradle:45`, `app/build.gradle:355`.

## A.2 Who Uses It and How It Is Reached

- **Legacy Dashboard (`DashBoardFragmentNew.kt`):**
  1. `MONEY_TRANSFER_BC_TRANSFER` (`L895-908`) → `DmtBcBaseActivityMod` (passes `BaseDataModel`, `F_TYPE`, `getFaceAuthDMTSenderReg`).
  2. `BC_SENDER_REGISTRATION` (`L910-920`) → `BCSenderRegistrationActivity` (`IS_BENE_LIST = false`).
  3. `BC_BENEFICIARY_LIST` (`L921-928`) → `BCSenderRegistrationActivity` (`IS_BENE_LIST = true`).
  4. `MONEY_TRANSFER_YES_BANK_DMT` (`L886-893`) → `YesBankDmtBaseActivity` (passes `BaseDataModel`, `rblEkycAuth`).
  5. `MONEY_TRANSFER_BC_LIMIT_SERVICES` (`L939-948`) → `BCServiceLimitBaseActivity` (passes `BaseDataModel`, `bcPaytmBeneFetchKey`).
  6. `Airtel_AFT_SERVICE` (`L1042-1049`) → `AirtelAFTbaseActivity`.
- **Rudra `:agent:dmt` (`DmtModule.kt:20-120`):** Registered under `id = "dmt"`, gated by `ServiceConfig` entitlement; routes `dmt/home`, `dmt/beneficiaries`, `dmt/amount`, `dmt/confirm`, `dmt/pending`.

## A.3 Feature Inventory

### A.3.1 `dmtbcmodule` (`DmtBcBaseActivityMod`, `BCSenderRegistrationActivity`)

- **Sender Lookup & Limits (`DmtDashboardFrag.kt:192-464`):**
  - `inputMobiles` (10-digit mobile, `ValidationBase.mobileValidation`), auto-calls `GET ${MONEY_TRANSFER_CLS_BASE_URL}dmtbccls/bcServices/V4/getSender?senderMobile=...` (`DmtBcViewmodel.kt:159`).
  - Displays `senderName` (read-only) and multi-BC 5-segment progress bars (`getLimitShowProgressBarValue`, `DmtDashboardFrag.kt:265-415`) for `BC2`, `BC7`, `AFT` (`limitDisplayStatus == "Y"`, green/red by `onBoardingStatus`).
  - Two tabs (`mInItTabLayout`, `L113-176`): `Beneficiary List` (with `SearchView` filter, `IMPS`, `NEFT`, `Delete`) and `Recent Transaction` (calls today's report, `L178-189`, rendered via `DmtRecentTransactionHistoryAdapter`).
- **Multi-BC Sender Registration & eKYC (`BcSenderRegistrationFragment.kt`, `DmtSenderRegFragment.kt`, `FinoDmtRegFragment.kt`, `JioDmtRegFragment.kt`):**
  - Calls `GET dmtbccls/bcServices/V2/initializeRegistrationDetails?senderMobile=...` (`DmtBcViewmodel.kt:1222`) listing `BC2` (Airtel), `BC7` (Fino), `BC11` (Jio).
  - **BC2 (`DmtSenderRegFragment.kt`):** Aadhaar + Name + RMN + Consent → OTP (`POST newBcService/sendotpAirtel`, `verifyotpAirtel`) + Fingerprint RD-Service (`AutoConnect` USB / Bluetooth) or UIDAI Face RD (`in.gov.uidai.facerd`, `DmtBcConst.kt:35`) → `POST newBcService/ekycAirtel` / `addSender`.
  - **BC7 (`FinoDmtRegFragment.kt`):** Aadhaar + Name + RMN + Consent → RD-Service Fingerprint / Face RD (`POST finoBc/bioAuthV1`) → OTP (`POST finoBc/generateOtp`, `verifyotpRegistration`).
  - **BC11 (`JioDmtRegFragment.kt`):** Aadhaar + RMN + full address/DOB + pincode lookup (`GET https://webapi.rapipay.com/pincode/{pinCode}`) → OTP (`POST jio/V2/generateOtp`, `verifyOtp`) → Biometric (`POST jio/V2/ekyc`).
- **Beneficiary Management (`DmtBcAddBeneficiaryFragment.kt`):**
  - Modes: `Verify & Add` vs `Add Beneficiary`; fields: `bankName` (spinner), `accountNumber`, `ifscCode`, `nickName`, optional 4-digit TPIN (`tPin == "Y"`).
  - `Verify & Add` runs ₹1 penny-drop (`accountVerification`) → `POST dmtbccls/newBcService/addBeneficiary`; `Delete` calls `POST dmtbccls/newBcService/deleteBeneficiary`.
- **Money Transfer & Splitter (`DmtDashboardFrag.kt:582-689`, `DmtBcViewmodel.kt:740-840`):**
  - Modal fields: `tv_SenderFirstName` (editable), `tv_beneficaryNiceName` (editable), `tv_beneifsc` (editable), `edt_benetransfer_amount`, `tpinET` (4-digit if `baseData.tPin == "Y"`), `IMPS` / `NEFT` buttons.
  - Validates `tPin` via `dmtbccls/newBcService/validateTxnPin`, splits amounts > ₹5,000 into chunks (`SplitterAmountAdapter`), opens `TransactionDetailsDialogFragment` for fee/GST review + per-BC OTP (`newBcService/V1/txnVerifyOtpAirtel`, `finoBc/txnVerifyOtp`, `jio/V2/processTxn`).
  - **Android device features:** GPS `LocationHelper` on Activity launch, USB `AutoConnect` + Bluetooth RD scanners, `in.gov.uidai.facerd` Face RD intent, `ReceiptsActivityBCM` slip sharing/printing.

### A.3.2 `yesbankdmtmodule` (`YesBankDmtBaseActivity`, `YesBankDmtFragment`, `YesBankDtmKycFragment`)

- **Flow:** Sender mobile lookup (`GET kycdmt/bcGetSender?customerMobile=...`) → if unregistered, `YesBankDtmKycFragment` (Title, First/Last Name, DOB ≥ 21 yrs, Gender, Pincode lookup, Address 1/2, City/District/State, Document Type/Number, PAN, Declaration, Biometric via `YesBankKycFingerPrintActivtiy` + OTP `kycdmt/verifyKycOtp` + `kycdmt/addSender` / `kycdmt/verifyCustomerKyc`).
- **Beneficiaries & Transfer (`YesBankDmtFragment.kt:169-365,852-872`):** `kycdmt/getBeneficiary`, `kycdmt/verifyCustomerBene`, `kycdmt/delCustomerBene`, `GET dmt/serviceFee/moneyTransferYesBank`, `IMPS`/`NEFT` dialog with 4-digit TPIN (`edt_transactionTpin`, `L291-332`) → `POST kycdmt/moneyTransfer` → `ReceiptsActivityBCM`.

### A.3.3 `bcservicelimitmodule` & `airtelaftmodule` (Skipped per §0)

- **`bcservicelimitmodule`:** `BCServiceLimitBaseActivity.kt:63-64` launches only `BCServiceTransactionHistoryFragment` (From/To `DatePicker`, `YYYY-MM-DD`, validates `fromDate <= toDate`, `btnSearch` → `GET` report, `BCLimitTransactionHistoryAdapter`). Limit/Paytm-fetch fragments are commented out.
- **`airtelaftmodule`:** `AirtelAFTRegistrationFragment.kt:80-275` calls `commonApis/getBalance`, `GET dmtbccls/airtelAft/getSender?senderMobile=...` on 10 digits, 12-digit Verhoeff Aadhaar (`TripleDesCipher` encrypted) → `POST dmtbccls/airtelAft/validateUid` → launches `com.apbl.aft.LauncherActivity` WebView SDK.

## A.4 Gap Table vs Rudra (`:agent:dmt`)

| Area / Step / Field                                             | Legacy (`dmtbcmodule` / `yesbankdmtmodule`)                                               | Rudra Android (`:agent:dmt`)                                                                  | Severity                      |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------- |
| **Config-driven ₹5k amount splitting**                          | Splits transfers > ₹5,000 into chunks (`SplitterAmountAdapter`), shows per-chunk outcomes | Single transfer only (`DmtTransferScreens.kt`, `DmtViewModel.kt`); no chunk split             | **High**                      |
| **Biometric eKYC (RD fingerprint + Face RD)**                   | `AutoConnect` USB/BT RD capture + `in.gov.uidai.facerd` Face RD in BC2/BC7/BC11/YesBank   | `DmtKycTab.FINGERPRINT` (`DmtModels.kt:40`) is stubbed; blocked on P9 `:biometric` (`A10`)    | **High**                      |
| **Bank master picker on Add Beneficiary**                       | Searchable bank master spinner (`BankListSpinnerAdapter`) auto-filling IFSC prefix        | Raw `ifsc` text input only (`DmtScreens.kt`, `DmtModule.kt:109`)                              | **High**                      |
| **Account number validation (6–25 alnum vs 9–18 digits)**       | Alphanumeric 6–25 chars                                                                   | `DmtValidation.ACCOUNT_REGEX = Regex("^\\d{9,18}$")` (`DmtModels.kt:143`)                     | **High**                      |
| **Beneficiary `Verify & Add` vs `Add` name-mismatch UX**        | Clear name mismatch & duplicate handling (`DmtBcAddBeneficiaryFragment.kt:748-858`)       | `AU26`: `DmtScreens.kt:1097` headline overstates success on name mismatch                     | **High**                      |
| **Sender registration full KYC fields (DOB, address, pincode)** | Jio/YesBank collect DOB, gender, pincode lookup, address, doc/PAN                         | `DmtViewModel` only collects `registerName` + OTP (`DmtModels.kt:94-102`)                     | **Medium**                    |
| **Editable sender/beneficiary name & IFSC on transfer**         | Editable in `recyclerAmountTransferDialog` (`DmtDashboardFrag.kt:586-615`)                | Read-only from selected beneficiary/sender                                                    | **Medium**                    |
| **Sender Recent Transactions tab**                              | `DmtDashboardFrag` has `Beneficiary List` + `Recent Transaction` tabs                     | No recent transactions tab inside `:agent:dmt` (uses global Reports)                          | **Medium**                    |
| **Quote loading & Back guard**                                  | Disables actions during API call with `CustomDialog`                                      | `AU40`: `DmtTransferScreens.kt:87` greys out Review with no loading label; Back stays enabled | **Medium**                    |
| **Duplicate fee display**                                       | Single review dialog (`TransactionDetailsDialogFragment`)                                 | `AU27`: `DmtTransferScreens.kt:221` repeats fee on Amount and Confirm                         | **Low**                       |
| **Credential masking / reveal**                                 | `aadhaarMasking` toggle (`eyeIconImg`)                                                    | `AU11`: `DmtScreens.kt:517` missing default mask / labelled reveal                            | **Low**                       |
| **TPIN on submit & limits from config**                         | Optional 4-digit TPIN + per-chunk OTP; hardcoded ₹25,000 cap                              | Fresh 6-digit TPIN on every submit; limits from `ServiceConfig`                               | **Intentional Standing Rule** |

## A.5 Contract Impact (`:agent:dmt`)

- Align with `docs/WEB_PARITY_MONEY.md` Part A contract changes:
  1. **Config-driven amount splitting:** `POST /app/dmt/v1/quote` returns `chunks[]` when split enabled; `POST /app/dmt/v1/transfers` executes split with single TPIN + `Idempotency-Key` and returns per-chunk `status`, `txnId`, `receipt` (Core contract + simulator).
  2. **Bank master list:** `GET /app/dmt/v1/banks` returning bank list + IFSC prefixes for `SearchSelect` picker.
  3. **Biometric eKYC:** `POST /app/dmt/v1/sender/kyc/biometric` accepting PID XML block once P9 `:biometric` is ready.
  4. **Account number regex:** Relax `DmtValidation.ACCOUNT_REGEX` and BFF schema to 6–25 alphanumeric if required by partner banks.

## A.6 Proposed Build Order (`:agent:dmt`)

1. **WP-AD1 (BFF + Core Contract):** Add `GET /dmt/banks`, config-driven `chunks[]` in quote/transfer, and biometric eKYC endpoint; run `pnpm app:generate`.
2. **WP-AD2 (`:agent:dmt` UI & ViewModel fixes):** Fix `AU26` (name mismatch copy), `AU40` (quote busy state & Back guard), `AU11` (Aadhaar mask/reveal), `AU27` (deduplicate fee card), add bank master picker, and relax account validation.
3. **WP-AD3 (`:agent:dmt` Splitter & Biometric eKYC):** Implement ₹5k chunked confirm/result UI; wire `DmtKycTab.FINGERPRINT` to P9 `:biometric` once WP18 lands.

## A.7 Owner Questions (DMT)

1. **Full-address sender KYC (Jio/YesBank) vs minimal Name+Aadhaar:** Legacy BC11/YesBank collect full address, DOB, and pincode, whereas Rudra collects Name + OTP + Aadhaar. **Recommendation:** Follow legacy only if Core/partner requires address for BC11; otherwise keep Name + Aadhaar + OTP/Biometric.
2. **Editable IFSC / Sender Name on transfer:** Legacy allows editing IFSC/names in the transfer modal. **Recommendation:** Keep read-only (as in Settlement) to prevent mismatching verified accounts.

---

# Part B: AePS & Agent eKYC (`aepsm`, `flutter_aeps_module`, `iciciekyc`, `yesbankregistrationmodule` → `:agent:aeps`)

## B.1 Mapping & Dead / Duplicate Analysis

- **`aepsm`** → `:agent:aeps` (`mobile/android/agent/aeps`, currently a 19-line `ModulePlaceholder` stub).
- **`flutter_aeps_module`** → **Dead / Unwired.** Not in `settings.gradle` or `app/build.gradle`; `flutter_aeps_module/lib/` does not exist (only `.android`, `.dart_tool`, `build` remnants).
- **`iciciekyc`** → **Agent eKYC sub-flow** inside `:agent:aeps` (or `:agent:dashboard` KYC). Wired in `settings.gradle:31`, `app/build.gradle:341`. Note: `CASHOUT_RBLEKYC_SERVICES` in `DashBoardFragmentNew.kt:729-731` is empty/dead.
- **`yesbankregistrationmodule`** → **Agent eKYC sub-flow** inside `:agent:aeps`. Wired in `settings.gradle:32`, `app/build.gradle:342`.

## B.2 Who Uses It and How It Is Reached

- **Legacy Dashboard (`DashBoardFragmentNew.kt`):**
  1. `CASHOUT_AEPS0_SERVICES`, `CASHOUT_AEPS1_SERVICES`, `CASHOUT_AEPS2_SERVICES`, `CASHOUT_AEPS4_SERVICES`, `CASHOUT_AEPS_SERVICES_YES_AADHAAR`, `CASHOUT_AEPS_SERVICES_NEW` (`L657-690`) → `sendToAeps3Activity(...)` → `Aeps3BaseActivity` (`aepsm`), passing `TWOFATXNAUTH`, `YES_AADHAR`, `aepsAgentAuthKey`, `iciKyc`, `yesBKyc`, `airtelKYC`, `aadhaarMasking`, `aepsDeviceSelectedPosition`, `AEPS_NEW`.
  2. `QUICK_ACCESS_EKYC_SERVICES` (`L1140-1162`) → `EkycOptionListActivity` (`iciciekyc`). Also launched from `BaseRegistrationActivity`, `MatmRegistrationApi`, and `Aeps3BaseActivity` result callback (`kycFlag == "icici"` or `"yesbank"`, `DashBoardFragmentNew.kt:1567-1608`).
- **Rudra `:agent:aeps`:** Stub `AepsModule.kt:11-19` (`id = "aeps"`), blocked on P9 WP18 `:biometric`.

## B.3 Feature Inventory

### B.3.1 `aepsm` (`Aeps3BaseActivity`, `AEPSFragmentNewNewUi`, `AEPSFragmentNew`, `AEPSFragmentAadhaarPay`, `TwoFAuthAeps3FragNewUi`, `AepsTrxnHistoryFrag`)

- **Initialization & Provider Selection (`AEPS3ViewModel.kt:149-288`):**
  - Calls `GET ${SUPERAEPSAPI}superAeps/app/{ver}/aepsInitGlobal`, `frequentBankList`, `aepsConsent`, `deviceList/fingerPrint`, `commonApis/getBalance`.
  - Checks agent onboarding/2FA (`kycAuthService`); if pending, routes to `TwoFAuthAeps3FragNewUi` / `AEPSTwoFFragNewUI` or launches `iciciekyc` / `yesbankregistrationmodule` (`kycFlag`).
  - One-time consent bottom sheet (`mShowBottomSheetForOneTimeConsent`, `AEPSFragmentAadhaarPay.kt:2142`) + `TextToSpeech` consent readout (`initializeTextToSpeech`, `AEPSFragmentNewNewUi.kt:883-960`).
- **Transaction Types & Fields (`AEPSFragmentNewNewUi.kt`, `AEPSFragmentAadhaarPay.kt`):**
  - Services: **Cash Withdrawal (CW)**, **Balance Enquiry (BE)**, **Mini Statement (MS)**, **Aadhaar Pay (AP)** (`AEPSFragmentAadhaarPay`), **Cash Deposit (CD)** (via `WEB_PARITY_MONEY.md §0`).
  - Fields:
    1. `Bank`: Frequent banks horizontal list + searchable all-bank picker (`ShowAllBankAdapter`).
    2. `Aadhaar / VID` toggle (`AEPSFragmentNewNewUi.kt:773-777`): 12-digit Aadhaar or 16-digit VID, Verhoeff checksum (`validateVerhoeff`), show/hide eye toggle (`aadhaarMasking`).
    3. `Customer Mobile`: 10 digits (`^[6-9]\d{9}$`).
    4. `Amount` (CW / AP / CD): quick chips (e.g. `1000`), ₹100–₹10,000 (bank-specific multiples).
    5. `Consent` checkbox + TTS speaker button.
    6. `RD Device` selector: `AutoConnect` USB detection + Bluetooth scanner (`BluetoothFingerprintDialog`) + `BottomSheetDialog` device list (Mantra L0/L1, Mantra Iris `MIS100V2`, Morpho L0/L1, Startek L0/L1, Precision, Next, Aratek) + UIDAI Face RD (`in.gov.uidai.facerd`).
- **Customer OTP, Per-Txn 2FA & Execution (`AEPS3ViewModel.kt:214,383,910`):**
  - When `TWOFATXNAUTH == "Y"` / per-txn 2FA required, captures agent 2FA fingerprint (`TwoFAuthAeps3FragNewUi`) before customer capture.
  - When server requires customer OTP, calls `POST superAeps/app/{ver}/generateOtp` with resend timer/max-try limits (`AEPSFragmentNewNewUi.kt:160-162`).
  - Encrypts PID XML (`TripleDesCipher`) and submits `POST superAeps/app/{ver}/processTxn/`.
  - **AEPS Failure → UPI QR Handoff (`AEPSFragmentAadhaarPay.kt:1849`, `AEPS3ViewModel.kt:255`):** On CW failure, offers UPI QR Cash Withdrawal fallback (`wlbc.rapipay.com/qrTxn/qrService/app/{ver}/consent`).
  - **Receipts & Security:** `NewAeps3Slip` / `NewAepsSlipNew` (with Mini Statement table `NewMiniStatementlistingAdapter`); `disableScreenCapture(this)` (`FLAG_SECURE`, `Aeps3BaseActivity.kt:84`); `AepsTrxnHistoryFrag` for history.

### B.3.2 `iciciekyc` & `yesbankregistrationmodule`

- **`iciciekyc` (`EkycOptionListActivity`, `IciciEkycActivity`, `AadhaarVerificationFragment`, `IciciEkycValidateOtpFragment`):**
  - Fields: `etPanNumber`, `etMobileNumber`, `etAadhaarNumber` (Verhoeff), `checkBox` consent, GPS location check (`isLocationEnabled`).
  - Flow: `POST commonApis/iciciEkyc/sendOtp` → `IciciEkycValidateOtpFragment` (`GET iciciEkyc/validateOtp` / `resendOtp`) → RD fingerprint capture → `POST iciciEkyc/submitBiometric`.
- **`yesbankregistrationmodule` (`YesBankKycMainModActivity`, `YesBankKycModFragment`, `YesBankRegFingerPrintScannerModActivity`):**
  - Enforces GPS location (`isLocationEnabled`, `L41-45`). Checks `getYesBankEkycRedirect == "Y"` (already completed).
  - Calls `GET registration/getRegistrationDetail/yesbank` → `POST registration/apiRegistrationSubmitDetails/agent` (OTP) → `POST registration/verifyOtpForRegistration` → RD fingerprint capture → `POST registration/biometericForRegistration`.

## B.4 Gap Table vs Rudra (`:agent:aeps`)

| Area / Step / Field                                        | Legacy (`aepsm`, `iciciekyc`, `yesbankregistrationmodule`)                                | Rudra Android (`:agent:aeps` + `:biometric`)                                       | Severity   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- |
| **Entire AePS module**                                     | Full CW, BE, MS, AP flows, history, slips (`Aeps3BaseActivity`)                           | `:agent:aeps` is a 19-line `ModulePlaceholder` stub (`AepsModule.kt:11-19`)        | **High**   |
| **P9 `:biometric` RD-Service & Face RD**                   | USB `AutoConnect`, Bluetooth RD, Mantra/Morpho/Startek L0/L1/Iris + `in.gov.uidai.facerd` | `BiometricKit.kt` is an empty shell; blocked on P9 WP18                            | **High**   |
| **Daily + Per-Transaction Agent 2FA**                      | `TwoFAuthAeps3FragNewUi` daily & per-txn 2FA before CW/AP/BE/MS                           | Not implemented in Android                                                         | **High**   |
| **Customer SMS OTP on CW / AP**                            | `generateOtp` with resend/max-try before `processTxn`                                     | Not implemented in Android                                                         | **High**   |
| **Agent eKYC (`iciciekyc` / `yesbankregistrationmodule`)** | OTP + biometric eKYC triggered from Dashboard or AePS                                     | Not implemented in Android                                                         | **High**   |
| **AEPS Failure → UPI QR Handoff**                          | Offers UPI QR CW on CW failure (`mRecentTxnFailCWFields`)                                 | Not implemented in Android                                                         | **High**   |
| **Cash Deposit (CD) & Mini Statement slip**                | `NewMiniStatementlistingAdapter` + `NewAeps3Slip`; CD per `WEB_PARITY_MONEY.md §0`        | Not implemented in Android                                                         | **Medium** |
| **Frequent Banks & Searchable Bank Picker**                | Frequent bank chips + `ShowAllBankAdapter`                                                | Not implemented in Android                                                         | **Medium** |
| **TTS Consent Readout**                                    | `TextToSpeech` reads consent aloud (`AEPSFragmentNewNewUi.kt:883`)                        | Not implemented in Android                                                         | **Medium** |
| **Aadhaar/VID toggle & masking**                           | 12-digit Aadhaar / 16-digit VID + Verhoeff + `aadhaarMasking`                             | Not implemented in Android (the project rules: never show Aadhaar/PID on receipts) | **Low**    |

## B.5 Contract Impact (`:agent:aeps`)

- Mount `/app/aeps/v1/*` routes in BFF (reusing `bff/src/modules/aeps`) + run `pnpm app:generate`:
  - `GET /aeps/init` (banks, frequent banks, limits, `perTxn2faRequired`, `daily2faDone`, `ekycRequired`)
  - `POST /aeps/2fa`, `POST /aeps/ekyc/otp`, `POST /aeps/ekyc/biometric`
  - `POST /aeps/customer-otp`, `POST /aeps/transactions` (CW, BE, MS, AP, CD; returns `qrHandoffEligible` on CW failure)
  - Mantra L1 & Startek L1 RD profiles in P9 `:biometric` (WP18).

## B.6 Proposed Build Order (`:agent:aeps`)

1. **WP-AA1 (P9 WP18 `:biometric`):** Implement RD-Service Intent capture (Mantra L1, Startek L1, Morpho, Iris) + USB `AutoConnect` + Face RD hook.
2. **WP-AA2 (BFF `/app/aeps/v1` + Core):** Align AePS routes with `WEB_PARITY_MONEY.md §0` (CD, customer OTP, `perTxn2faRequired`, eKYC) and generate Kotlin client.
3. **WP-AA3 (`:agent:aeps` Core Flows):** Build Daily/Per-Txn 2FA, CW/BE/MS/AP/CD forms, frequent banks, customer OTP, and receipts (with `FLAG_SECURE` and no Aadhaar/PID on slips).
4. **WP-AA4 (`:agent:aeps` Handoff & Polish):** Add AEPS-failure → `:agent:upi` handoff via `AgentNavigator`, TTS consent readout, and optional agent eKYC sub-flow.

## B.7 Owner Questions (AePS)

1. **Agent eKYC (`iciciekyc` / `yesbankregistrationmodule`) in `:agent:aeps`:** Legacy launches separate eKYC modules when bank KYC is pending. **Recommendation:** Follow legacy by supporting a unified Core-driven `ekycRequired` biometric/OTP step inside `:agent:aeps` rather than bank-specific modules.
2. **TTS Consent Readout:** Legacy uses Android `TextToSpeech` for customer consent. **Recommendation:** Keep as an optional accessibility speaker button on the AePS consent checkbox.

---

# Part C: UPI / QR (`qr`, `yesbankupiqr` → `:agent:upi`)

## C.1 Mapping & Dead / Duplicate Analysis

- **`qr`** → `:agent:upi` (`mobile/android/agent/upi`). General Merchant **Dynamic QR** (`DynamicQrMainActivity`, no customer mobile). Wired in `settings.gradle:37`, `app/build.gradle:346`.
- **`yesbankupiqr`** → `:agent:upi`. Compose-based **UPI QR Cash Withdrawal** (`YesBankUPIQR`). Wired in `settings.gradle:44`, `app/build.gradle:354`.
  - **Note:** In `DashBoardFragmentNew.kt:733-746`, `YES_BANK_UPI_QR_CW` currently launches the Flutter AAR `UpiQrSdkActivity` (`com.rapipay.upi_qr_module:flutter_release:1.0.0`), while `YesBankUPIQR` (`onQrConsentApproved`, `L2702-2733`) is commented out. Both implement the same UPI QR CW flow.

## C.2 Who Uses It and How It Is Reached

- **Legacy Dashboard (`DashBoardFragmentNew.kt`):**
  1. `DYNAMIC_QR` (`L930-937`) → `DynamicQrMainActivity` (`qr`).
  2. `YES_BANK_UPI_QR_CW` (`L733-746`) → `UpiQrSdkActivity` (or `YesBankUPIQR` in `onQrConsentApproved`, `L2712`).
- **Rudra `:agent:upi` (`UpiModule.kt:18-160`):** `id = "upi"`, routes `upi/home` (Withdraw + History tabs), `upi/confirm`, `upi/qr`, `upi/receipt`.

## C.3 Feature Inventory

### C.3.1 `qr` (Dynamic QR — `DynamicQrMainActivity`, `DynamicQrAmountFragment`, `ShowQrFragment`, `DynamicQrTxnHistoryFragment`, `DynamicQrReceiptFragment`)

- **Amount Entry (`DynamicQrAmountFragment.kt:54-89`):**
  - `inputAmountET` (integer only, `BaseUtil.commonAmount`, no leading `0`, `100 <= amount <= 10000`). No customer mobile field.
  - `btnShowQr` → `POST https://rpqr.rapipay.com/qr/qrGeneration` (`QRShowViewModel.kt:32`).
- **QR Display (`ShowQrFragment.kt:41-120`):**
  - Displays `₹{amount}`, Base64 QR bitmap, countdown timer (`expiryTime`, `CountDownTimer`), and `Retry` button on expiry (enforces max retry counter `checkCounter()`, `L57-65`).
- **History & Receipt (`DynamicQrTxnHistoryFragment.kt:116`, `QRShowViewModel.kt:148`):**
  - Date-range filter (`FilterBottomSheetQR`) → `GET commonreportapi/report/{reqFor}?fromDate=...&toDate=...`; row tap → `GET commonreportapi/txnSlip/{reqfor}/{requestId}`.

### C.3.2 `yesbankupiqr` (UPI QR CW — `YesBankUPIQR`, `CreateQrScreen`, `QrScreen`, `HistoryScreen`, `ReceiptScreen`)

- **Create QR (`CreateQrScreen.kt:105-150`):**
  - Fields: `mobile` (10 digits, starts `6–9`), `amount` + quick chips `["100", "500", "1000", "2000", "5000"]`.
  - Calls `POST s2sgatewaycls/qrTxn/qrService/generateQr` (`ApiService.kt:21`).
- **QR & Status (`QrScreen.kt:107-120`, `ApiService.kt:30`):**
  - Generates ZXing QR bitmap, countdown timer, polls `POST qrService/checkStatus`, cancel confirmation dialog, timeout handling.
- **History & Receipt (`ApiService.kt:36-55`):**
  - `GET qrHistory/txnHistory?fromDate=...&toDate=...` and `GET qrHistory/txnSlip/{id}` with share/download.

## C.4 Gap Table vs Rudra (`:agent:upi`)

| Area / Step / Field                               | Legacy (`qr` / `yesbankupiqr`)                                               | Rudra Android (`:agent:upi`)                                                                           | Severity                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------ |
| **General Merchant Dynamic QR (`qr`)**            | Separate flow: amount only (₹100–₹10,000), no customer mobile, retry counter | Only UPI QR CW (requires `customerMobile`); no Dynamic QR tab/mode                                     | **High**                 |
| **TPIN on incoming money (QR CW & Dynamic QR)**   | No TPIN in legacy `qr` / `yesbankupiqr`                                      | `UpiViewModel.kt:299` sets `tpinRequired = false` (violates 14 Dec standing rule)                      | **High** (Standing Rule) |
| **Expired QR stays actionable (`AU30`)**          | `ShowQrFragment.kt:84,109` hides QR / shows `Retry` on timer finish          | `UpiScreens.kt:469-559` leaves copy/share active after `remainingSec == 0` until server status changes | **High**                 |
| **`+91` / leading-zero paste on mobile (`AU31`)** | Standard 10-digit validation                                                 | `UpiViewModel.kt:144` truncates pasted `+91`/`0` strings before validation                             | **Medium**               |
| **AePS failure → UPI QR handoff**                 | `aepsm` launches UPI QR CW on CW failure                                     | No `AgentNavigator` deep-link/prefill from `:agent:aeps` to `:agent:upi`                               | **Medium**               |
| **Duplicate fee display (`AU27`)**                | Fee shown once                                                               | `UpiScreens.kt:372-383` repeats `quote.fee` in rows and consent label                                  | **Low**                  |
| **Leave guard on live QR (`AU19`)**               | Cancel confirmation dialog (`QrScreen.kt:117`)                               | `UpiModule.kt:156` Back can leave live QR without app-level guard                                      | **Low**                  |

## C.5 Contract Impact (`:agent:upi`)

- Per `WEB_PARITY_MONEY.md §0`:
  1. **Dynamic QR:** Add `mode: "cw" | "dynamic"` (or `/app/upi/v1/dynamic-qr/*` routes) where `customerMobile` is omitted for Dynamic QR, fee/limits come from `ServiceConfig`, and push + polling update status.
  2. **TPIN on incoming money:** Enforce `verifyTpin` on `POST /app/upi/v1/collections` in BFF and set `tpinRequired = true` in `UpiViewModel.kt:299`.

## C.6 Proposed Build Order (`:agent:upi`)

1. **WP-AU1 (BFF + Client):** Enforce TPIN on `POST /app/upi/v1/collections` and add Dynamic QR routes/mode; run `pnpm app:generate`.
2. **WP-AU2 (`:agent:upi` Fixes & TPIN):** Enable `tpinRequired = true` in `UpiViewModel`, fix `AU30` (disable/expire QR UI at `remainingSec == 0` + Retry), `AU31` (strip `+91`/leading `0` on paste), `AU19` (leave guard), and `AU27`.
3. **WP-AU3 (`:agent:upi` Dynamic QR):** Add Dynamic QR tab/mode (amount-only, no customer mobile, retry counter, receipt/share).

## C.7 Owner Questions (UPI / QR)

1. **TPIN on UPI QR Collection & Dynamic QR:** `UpiViewModel.kt:299` currently sets `tpinRequired = false` (documented exception in `P10_UI_AUDIT.md:328`), whereas the 14 Dec 2026 standing rule requires TPIN on all incoming money. **Recommendation:** Enforce 6-digit TPIN on both UPI QR CW and Dynamic QR per the 14 Dec standing rule.

---

# Part D: Network (`mynetworkmodule`, `newsaathi2saathi`, `oldsaathi2saathi`, `credittonetwork` → `:agent:network`)

## D.1 Mapping & Dead / Duplicate Analysis

- **`newsaathi2saathi`** → `:agent:network` (`mobile/android/agent/network`). Current 5-tab S2S / Network Transfer module. Wired in `settings.gradle:23`, `app/build.gradle:333`.
- **`oldsaathi2saathi`** → **Legacy Duplicate** (older 2-tab Inter-Network Transfer + History on `INTER_SERVICES_RAPIPAY_BASE_URL/INTERINTRAFTAPP/*`). Still wired in `settings.gradle:24`, `app/build.gradle:334`, and `DashBoardFragmentNew.kt:1121-1127`. Superseded by `newsaathi2saathi`.
- **`mynetworkmodule`** → `:agent:network` (downline member list + network transfer history). Wired in `settings.gradle:33`, `app/build.gradle:344`.
- **`credittonetwork`** → `:agent:network` (Credit-to-Network push & reverse + consent + history). Wired in `settings.gradle:30`, `app/build.gradle:340`.

## D.2 Who Uses It and How It Is Reached

- **Legacy Dashboard (`DashBoardFragmentNew.kt`, `StatementFragmentNew.kt`):**
  1. `QUICK_ACCESS_NEW_SAATHI_2_SAATHI_SERVICES` (`DashBoardFragmentNew.kt:1111-1118`) → `NewSaathiTwoSaathiBaseActivity` (`newsaathi2saathi`).
  2. `QUICK_ACCESS_SAATHI_2_SAATHI_INTER_NETWORK_SERVICES` (`DashBoardFragmentNew.kt:1121-1127`) → `OldSaathiToSaathiBaseActivity` (`oldsaathi2saathi`).
  3. `QUICK_ACCESS_CREDIT_TO_NETWORK_SERVICES` (`DashBoardFragmentNew.kt:1099-1108`) → `CreditToNetworkBaseActivity` (`credittonetwork`).
  4. `StatementFragmentNew.kt:358-390` (`Const.MY_NETWORK`, `Const.NETWORK_BALANCE` → `MyNetworkActivity`; `Const.NETWORK_TRANSFER` → `MyNetworkTransHistoryActivity`).
- **Rudra `:agent:network` (`NetworkModule.kt:21-151`):** `id = "network"`, routes `network/home`, `network/confirm`, `network/pending`, `network/receipt/{id}`. Only `role == "distributor"` (`state.canSend`) can send; retailers see received history only and manage consent in Profile.

## D.3 Feature Inventory

### D.3.1 `newsaathi2saathi` (`NewSaathiTwoSaathiBaseActivity` + 5 Fragments)

- **Bootstrap (`Saathi2SaathiViewModel.kt:370`):** `GET rapipayft/fundTransferInitDetails` returns active tabs:
  1. **Inter Transfer (`NewInterTransferFragment`):** 10-digit mobile → `GET rapipayft/getUserDetails/GET_AGENT_DETAILS/{number}` → `amount` (no leading 0, `commonAmount`), `remark` (required) → `POST rapipayft/getServiceFee/INTER_FUND_TRANSFER` → Fee + 4-digit TPIN + 6-digit SMS OTP (`commonApis/generateOtp`, max 3 requests, `L343-374`) → `POST rapipayft/verifyTpin/INTER_FUND_TRANSFER`.
  2. **Intra Transfer (`NewIntraFundTransferFrag`):** Loads `GET commonreportapi/report/INTRANETWORK?fromDate=...&toDate=...` table (`L88`) → select member → `amount` + `remark` → `getServiceFee/INTRA_FUND_TRANSFER` → `verifyTpin/INTRA_FUND_TRANSFER`.
  3. **Network Transfer (`NewINFTNetworkTransferFragment`):** Loads `GET commonreportapi/report/NEARNETWORK?fromDate=...&toDate=...` table (`L181`) → row actions `Transfer` (`getServiceFee/NETWORK_FUND_TRANSFER` → `verifyTpin/NETWORK_FUND_TRANSFER`) and `Reverse` (`verifyTpin/PULL_FUN_TRANSFER`, `L383`).
  4. **History (`NewInftAllHistoryFragment`):** From/To DatePicker + Service Type (`RPFT_INWARD`, `INTERINTRA_FT`, `CR2NETWORK`, `R2NETWORK`) → `GET commonreportapi/report/{reqFor}?fromDate=...&toDate=...` (`L293`).
  5. **Reversal Consent (`NewReversalConsentFrag`):** `GET rapipayft/getmyparentdetails` → checkbox (`consentFlag`) → OTP (`rapipayft/generateOtpForConsetStatus`) → `POST rapipayft/consentStatus/REVERSALCONSENT/{Y|N}`.

### D.3.2 `oldsaathi2saathi` (Legacy Duplicate — `OldSaathiToSaathiBaseActivity`, `InftFragment`, `InftHistory`)

- 2 tabs: Transfer (`INTERINTRAFTAPP/mynodedetails`, `agentdetails`, `servicefee`, `fundtransfer`, `verifyfundotp`) and History (`INTERINTRAFTAPP/iifttxnhistory`). Superseded by `newsaathi2saathi`.

### D.3.3 `mynetworkmodule` (`MyNetworkActivity`, `MyNetworkTransHistoryActivity`)

- **`MyNetworkActivity.kt:45-95`:** Infinite-scroll (25/page) downline list via `POST webapi.rapipay.com/CommonAPI/getNodeDetails` (`MyNetworkViewModel.kt:24`).
- **`MyNetworkTransHistoryActivity.kt:210`:** Network transfer history via `POST webapi.rapipay.com/reports/networkTransferHistoryReport` (`MyNetworkViewModel.kt:42`).

### D.3.4 `credittonetwork` (`CreditToNetworkBaseActivity`, `CreditNetworkTransactionFragment`, `CreditNetworkTransactinHistoryFragment`)

- **Activity (`CreditToNetworkBaseActivity.kt:80-92`):** Enforces GPS (`isLocationEnabled`), has header `Consent` button (`consentApiCalling`).
- **Transaction Tab (`CreditNetworkTransactionFragment.kt:354-575`):** Lists network members (`CommonAPI/getNodeDetails`) with `Transfer` and `Reverse` actions. Modal fields: `editAmount` (`commonAmount`, > 0), `editRemarks` (required), `editTPIN` (4-digit if `baseModel.tPin == "Y"`, hidden on `reverse`, `L381`). Submits `POST crnf/fundTransfer` or `POST crnf/fundReverse`.
- **History Tab (`CreditNetworkViewModel.kt:106`):** `POST webapi.rapipay.com/reports/c2cFTHistory`.

## D.4 Gap Table vs Rudra (`:agent:network`)

| Area / Step / Field                                                      | Legacy (`newsaathi2saathi`, `mynetworkmodule`, `credittonetwork`)                                                              | Rudra Android (`:agent:network`)                                                                                         | Severity                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| **Intra-network (`INTRANETWORK`) & Near-network (`NEARNETWORK`) tables** | Dedicated tabs with searchable member tables & balances                                                                        | `NetworkKind.CREDIT` (own members) + `INTER_NETWORK` (manual ID/mobile); no separate `INTRANETWORK`/`NEARNETWORK` tables | **High**                      |
| **Reversal / Pull funds (`PULL_FUN_TRANSFER` / `crnf/fundReverse`)**     | `Reverse` action on consented downline members                                                                                 | No reversal flow in `:agent:network`, BFF, or Core                                                                       | **High**                      |
| **Reversal Consent with SMS OTP**                                        | `NewReversalConsentFrag` / `CreditToNetworkBaseActivity` with SMS OTP                                                          | Consent lives in Profile (`Dashboard`) as a single toggle without OTP                                                    | **High**                      |
| **Pending transfer retry skips TPIN (`AU39`)**                           | Fresh TPIN/OTP on every submit                                                                                                 | `NetworkViewModel.kt:420-441` sets `tpinRequired = false` on restored pending retry                                      | **High**                      |
| **4-type History + Summary totals**                                      | 4 report types (`RPFT_INWARD`, `INTERINTRA_FT`, `CR2NETWORK`, `R2NETWORK`)                                                     | `NetworkDirectionFilter` (`ALL`/`SENT`/`RECEIVED`) + `kind`; no summary bar                                              | **Medium**                    |
| **Remarks required**                                                     | Required on Inter/Intra/Network/CreditToNetwork (`NewInterTransferFragment.kt:246`, `CreditNetworkTransactionFragment.kt:406`) | Optional in `NetworkViewModel`                                                                                           | **Medium**                    |
| **History row `Invoice` vs `Details` action (`AU34`)**                   | Slip/receipt per row                                                                                                           | `NetworkScreens.kt:253` uses card tap only; lacks labelled `Invoice` action                                              | **Medium**                    |
| **Role gating (`distributor` vs all agents)**                            | Legacy exposes Inter Transfer to agents per `fundTransferInitDetails`                                                          | Only `role == "distributor"` sees send form (`NetworkViewModel`)                                                         | **Medium**                    |
| **Empty list next action (`AU25`)**                                      | Clear empty state                                                                                                              | Empty history/member list lacks contextual next action                                                                   | **Low**                       |
| **TPIN on submit & limits**                                              | Optional 4-digit TPIN (+ SMS OTP in Inter)                                                                                     | Fresh 6-digit TPIN on every submit; limits from `ServiceConfig`                                                          | **Intentional Standing Rule** |

## D.5 Contract Impact (`:agent:network`)

- Align with `docs/WEB_PARITY_CORE.md` Part A & B:
  1. **Reversal flow:** Add `POST /app/network/v1/reversals` (with TPIN + `Idempotency-Key`) and `reverseEligible` flag on member list.
  2. **Reversal Consent OTP:** Add `POST /app/network/v1/consent/otp` + `verify` in BFF/Core.
  3. **Near-network & Intra-network lists:** Support `scope=intra|near` on `GET /app/network/v1/members` (with `balance` where permitted).
  4. **History filter:** Support `reportType` (`inter`, `intra`, `credit`, `reversal`) + summary totals if kept.

## D.6 Proposed Build Order (`:agent:network`)

1. **WP-AN1 (Urgent Fix — `AU39` & `AU34`):** Fix `NetworkViewModel.kt:420-441` so pending retries prompt for fresh TPIN; add labelled `Invoice` / `Details` row action (`AU34`) and make `remarks` required.
2. **WP-AN2 (BFF + Core Contract):** Add `reversals`, `consent/otp`, and `scope=intra|near` on members; run `pnpm app:generate`.
3. **WP-AN3 (`:agent:network` Full Parity):** Add `Reverse` action on consented members, in-module Reversal Consent with OTP, `Intra`/`Near` member tabs, and 4-type history filter.

## D.7 Owner Questions (Network)

1. **Reversal (`Reverse` / `PULL_FUN_TRANSFER`) & Consent OTP:** Legacy allows pulling funds back from consented downline agents and gates consent with SMS OTP. **Recommendation:** Follow legacy (add Reversal with 6-digit TPIN + Consent with SMS OTP).
2. **Inter-Network Transfer for Retailers:** Legacy `NewInterTransferFragment` lets retailers send Inter-Network transfers when `fundTransferInitDetails` enables it, whereas Rudra restricts sending to `role == "distributor"`. **Recommendation:** Follow legacy by driving `canSend` per tab from `ServiceConfig`/entitlements rather than hardcoding `role == "distributor"`.
