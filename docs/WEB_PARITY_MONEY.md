# Money Services Parity Inventory: DMT/BC, AePS, UPI/QR (Legacy → Rudra)

- **Owner rule (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules intentionally differ (the project rules: TPIN on every money submit including incoming money; amount limits from server config; field errors on the field; messages in one place; APIs English-only; no DB deletes; outside providers simulated), those differences are marked **Intentional Standing Rule** rather than gaps.
- **Legacy baseline (read-only, HEAD `f854cbc0e`):**
  - DMT / BC: `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/bc2_module/src/**` (`newbc_module` is empty — only `node_modules/`)
  - AePS (current wired): `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/newAeps_module/src/**` and `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/aeps_aadhar_pay/src/**`
  - AePS (older / unwired reference): `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/aeps_module/src/**` and `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/aeps_transition_new/src/**`
  - UPI / QR: `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/upi_qr_module/src/**` and `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/dynamic_qr/src/**`
  - Shell & Dashboard wiring: `login_module/src/routesConfig/routesData.js`, `login_module/src/app/authGaurd/AuthGaurd.tsx`, `dashboard_module/src/app/components/serviceContainer/ServiceContainer.tsx`
- **Rudra baseline (read-only):**
  - Web: `apps/dmt/src/**`, `apps/aeps/src/**`, `apps/upi/src/**`, `packages/history/src/**`, `packages/platform/src/biometric/**`
  - BFF & Core: `bff/src/modules/dmt/**`, `bff/src/modules/aeps/**`, `bff/src/modules/upi/**`, `bff/src/core/contract/**`, `bff/src/core/simulator/**`, `docs/CORE_CONTRACT.md`
  - Android: `mobile/android/agent/dmt/**`, `mobile/android/agent/upi/**`, `mobile/android/agent/aeps/**`
- **Unverified items:** Legacy backend-only validation rules, exact fee/GST slab formulas behind `/serviceFee/get-fee` and `getInitBcDetails`, dynamic report column schemas returned by `reportData` (`BC_TXN_HISTORY`, `BC_TRANSFER`, `AEPS_CASHOUT`, `AEPS_CASH_DEPOSIT`, `QR_DYNAMIC`), and partner-side aggregator/bank rules are marked **unverified** where not statically visible in frontend code.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win (6-digit TPIN on every money submit incl. incoming money, limits from server config, field errors on the field, simulated providers).

- **DMT:** one DMT flow (Core picks the partner, no provider tabs) and one TPIN per transfer, **plus a config-driven amount split like legacy**: server config says whether splitting is on and the chunk amount (e.g. ₹5,000). When on, the confirm screen shows the split (chunk count and amounts), the agent confirms once with TPIN, and the result shows each chunk's outcome (success, pending with Check status, failed) with one receipt per successful chunk. Indo-Nepal can be a separate service later.
- **DMT sender registration is config-driven:** server config decides which sender fields are required (address, date of birth, pincode for partners that need them, as in legacy BC11/YesBank).
- **DMT skip:** `BcAFT` (Airtel AFT iframe) and `BCFund` (cross-BC limits, Paytm beneficiary fetch).
- **DMT follow legacy:** bank master picker next to IFSC lookup.
- **AePS follow legacy (all three):** Cash Deposit; customer SMS OTP before cash withdrawal and Aadhaar Pay when the server asks for it; per-transaction agent fingerprint 2FA driven by a server flag (`perTxn2faRequired`), on top of daily 2FA. Amount rules (₹100–₹10,000, multiples per bank) from server limits. Mantra L1 and Startek L1 device profiles.
- **UPI:** add general merchant **Dynamic QR** as in legacy (₹100–₹10,000, fee from config, no customer mobile, push on payment, retry), with TPIN on submit (incoming-money rule). TPIN also on QR cash withdrawal collection. AePS failure → UPI QR handoff as in legacy.

## Summary Table

| Legacy Module(s)                                                                                | Rudra Target                                                            |  High | Medium |   Low | Notes / Standing Rules                                                                                      |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----: | -----: | ----: | ----------------------------------------------------------------------------------------------------------- |
| **Part A:** `bc2_module` (`newbc_module` empty)                                                 | `apps/dmt`, `bff/src/modules/dmt`, `:agent:dmt`                         |     4 |      3 |     1 | `BcAFT` & `BCFund` missing; multi-BC ₹5k chunking + per-chunk OTP; Android biometric e-KYC stubbed (A10).   |
| **Part B:** `newAeps_module` + `aeps_aadhar_pay` (`aeps_module`, `aeps_transition_new` unwired) | `apps/aeps`, `bff/src/modules/aeps`, `mobile/android/agent/aeps` (stub) |     4 |      2 |     4 | Missing `mantra-l1`/`startek-l1` RD profiles; CW/AP customer OTP; per-txn 2FA; Android `:agent:aeps` empty. |
| **Part C:** `upi_qr_module` (`/qrcw`) + `dynamic_qr` (`/dynamicQr`)                             | `apps/upi`, `bff/src/modules/upi`, `:agent:upi`                         |     1 |      1 |     3 | `/dynamicQr` missing; AEPS→QRCW handoff missing; **TPIN on incoming money** pending in BFF/Web/Android.     |
| **Total**                                                                                       |                                                                         | **9** |  **6** | **8** |                                                                                                             |

---

# Part A: DMT / BC (`bc2_module` → Rudra `dmt`)

## A.1 Mapping & Dead / Duplicate Analysis

- **Primary mapping:** `bc2_module` (`/bc2`, exposed as `bcservicemodule/./BC2` in `bc2_module/webpack.config.js:115-118`) maps to Rudra `apps/dmt` (`/dmt`), `bff/src/modules/dmt`, and Android `:agent:dmt`.
- **Secondary exposed routes in `bc2_module`:**
  - `./BcAFT` (`/BcAFT`) — Airtel Aadhaar-based Fund Transfer. **No Rudra equivalent.**
  - `./BCFund` (`/bcLimit`) — Cross-BC sender limit lookup & Paytm (`BC1`) beneficiary fetch. **No Rudra equivalent.**
- **Dead / Empty / Duplicate modules:**
  - `modules/newbc_module` — **Empty** (contains only `node_modules/`). Still referenced by `login_module/src/routesConfig/routesData.js:35-44,386-397` (`/newbc2`, `/NewBcLimit`, `/NEWBCAFT`) and `ServiceContainer.tsx:544-549` (hidden on `https://agent.rapipay.com`).
- **Unimported / Standalone-only files in `bc2_module/src`:**
  - `src/App.tsx:1-69` (standalone 404 shell, not exposed by federation).
  - `src/app/auth/404/notFound.tsx`, `src/app/auth/authGaurd/AuthGaurd.tsx`, `src/app/auth/authGaurd/LogoModal.tsx` (host `login_module` owns auth guard).
  - `src/app/components/bc2/bc2Components/InvoiceModalComponents/printTxnReceipt.tsx`, `receipt.tsx`, `invoiceDescriptionTable.tsx`, `invoiceDescriptionTableHeading.tsx`, `invoiceModalLeftContent.tsx`, `invoiceModalRightContent.tsx` (superseded by `*copy.tsx` imported by `invoiceModal.tsx:13-16`).

## A.2 Who Uses It and How It Is Reached

### Legacy Eligibility & Flags

- **`isNewBcEnabled`**: Set from login `DisplayData` where `headerValue === "ISNEWBC"` (`login_module/src/redux/authSlice.ts:1536-1540`, `dashboard_module/src/redux/topBodySlice.ts:364,1312`). Required by `AuthGaurd.tsx:162` (`"/bc2": () => sessionStorage.getItem("isNewBcEnabled") === "Y"`) and `ServiceContainer.tsx:541-542`.
- **`REACT_APP_VAPT_RMN`**: Blocks agent IDs in env list from `/BC2` and `/BcLimit` (`ServiceContainer.tsx:498,541,567`).
- **`aft` (`commonService`)**: `ServiceContainer.tsx:191-197,556-561` shows `/BcAFT` tile when `catoegyrID === "aft"` has `activeStatus === "Y"`.
- **`BCLIMIT`**: `ServiceContainer.tsx:499,568` checks `env?.REACT_APP_MODULE_CHECK?.BCLIMIT === "Y"`.
- **`ENABLE_TPIN`**: Stored in `localStorage`/`sessionStorage` (`authSlice.ts:1108-1111`), gates 4-digit TPIN prompt in transfer & penny-drop (`defaultData.tsx:133,715`, `addBeneficiary.tsx:234`).
- **`bcLimit`**: Stored in `localStorage.getItem("bcLimit")` from `serviceAmountLimit` (`authSlice.ts:1120-1124`) for the 5-segment progress bar (`bcProgressBar.js:7`).

### Entry Points & Routes (in order)

1. **Dashboard Service Tiles** (`ServiceContainer.tsx:493-569`):
   - `landingPage.services.BCTransfer` → `/BC2`
   - `aftCategoryDisplayName` → `/BcAFT`
   - `landingPage.services.BCLimitService` → `/BcLimit`
2. **Router Config** (`login_module/src/routesConfig/routesData.js:398-409`):
   - `/bc2` → `bcservicesConfig.modules.BC2` (`bc2_module/src/AppContent.tsx` → `bc2.tsx`)
   - `/BcAFT` → `bcservicesConfig.modules.BcAFT` (`BcAft.tsx`)
   - `/bcLimit` → `bcservicesConfig.modules.BCFund` (`BcLimit/index.tsx`)
3. **Internal Tabs in `/bc2`** (`bc2.tsx:98-124`), driven by `getInitBcDetails` (`catoegyrID` with `activeStatus === "Y"`):
   - `BCTRANSACTIONREFACTOR` / `BCTRANSACTION` → `<BcTransaction />`
   - `BENELIST` → `<FinoTransaction />`
   - `YESBANK` → `<YesBank />`
   - `BCLIMIT` → `<BcFund />`
   - `TXNHISTORY` → `<TransactionHistory />`
   - `INDONEPAL` → `<IndoNepal />`
   - `BCAFTTRANSITION` → `<AirtelAFT />`

### Rudra Access

- **Web:** `/dmt` (`DmtPage`) and `/dmt/history` (redirects to `/reports?service=bc`) in `apps/dmt/src/routes.ts:3-22`. Gated by `entitlements` `serviceCode === "bc"` (`DmtAccess.tsx:8-11`).
- **BFF:** `bff/src/modules/dmt/routes.ts:93-99` (`403 SERVICE_NOT_ENABLED`) + Redis rate limits (`otp-send` 5/10m, `otp-verify` 10/10m, `kyc` 5/10m, `quote` 30/1m, `general` 120/1m; lines `67-71`).
- **Android:** `:agent:dmt` (`DmtModule.kt:19-253`, routes `dmt/home`, `dmt/beneficiaries`, `dmt/amount`, `dmt/confirm`, `dmt/pending`).

## A.3 Feature Inventory (Legacy `bc2_module/src`)

### A.3.1 Sender Lookup, Registration, Multi-BC eKYC & Limits (`BcTransaction`)

- **Files:** `bcTransferFormComponent.tsx:117-749`, `bcProgressBar.js:5-104`, `bc2Tabs.tsx:76-86`, `allSenderDetailsDialog.tsx:22-210`, `senderList.tsx:8-90`, `senderRegistrationDialog.tsx:60-650`
- **Step-by-step flow:**
  1. **Sender Mobile** (`bcTransferFormComponent.tsx:564-618`): `type="number"`, `maxLength=10`, strips `^[0-5]` and non-digits, blocks `e/E/+/-/./ArrowUp/ArrowDown`. Auto-calls `GET /dmtbccls/bcServices/V4/getSender?senderMobile=...` on 10 digits (`242-266`).
  2. **Sender Info & Limit Bar** (`639-684`): Read-only Sender Name + action button to open `SenderDetailModal` or `AllSenderDetailsDialog` (auto-opens if `isSenderRegistered === "N"`). Renders 5-segment progress bar (green/white/red) per `bcID` where `limitBarDisplayStatus === "Y"` (or single bar for `AFT` out of `50000`).
  3. **Multi-BC Registration / eKYC Dialog**: Calls `GET /dmtbccls/bcServices/V2/initializeRegistrationDetails?senderMobile=...` listing `BC2` (Airtel), `BC7` (Fino), `BC11` (Jio) with status, limit, and `Proceed with eKYC` / `Onboarding` (`/registration?component=jioEkyc`):
     - **BC2 (Airtel):** Aadhaar + Name + RMN + Consent → OTP (`POST /newBcService/sendotpAirtel`, verify `POST /newBcService/verifyotpAirtel`) → RD-Service Biometric Capture (`http://127.0.0.1:11100-11120`: Mantra L0/L1/Iris, Morpho L0/L1, Aratek, Startek L0/L1, Precision L1, Next L1) → `POST /newBcService/ekycAirtel`.
     - **BC7 (Fino):** Aadhaar + Name + RMN + Consent → RD-Service Biometric (`POST /finoBc/bioAuthV1`) → OTP (`POST /finoBc/generateOtp`, verify `POST /finoBc/verifyotpRegistration`).
     - **BC11 (Jio):** Aadhaar + RMN + full address/DOB (`jioCustomerSchema`: `firstName`, `lastName`, `dob` DD-MM-YYYY age ≥ 18, `pincode` 6 digits, `postoffice`, `houseNumber`, `locality`, `district`, `state`, `country`, `addressType` Permanent/Temporary) → `POST /jio/V2/generateOtp` → inline OTP `POST /jio/V2/verifyOtp` → Biometric `POST /jio/V2/ekyc`.
- **YesBank Tab (`YESBANK`):** Separate KYC DMT flow (`yesBank.tsx`, `addSenderForm.tsx`, `confirmOtp.tsx`) using `/kycdmt/bcGetSender`, `/kycdmt/addSender`, `/kycdmt/verifyCustomerKyc`, `/kycdmt/verifyKycOtp`, `/post-pay-load/fullKycDmt`.

### A.3.2 Beneficiary Management (`addBeneficiary.tsx`, `defaultData.tsx`)

- **Add Beneficiary Modes (Radio):** `Verify & Add` (default) vs `Add Beneficiary` (`bcTransferFormComponent.tsx:693-749`).
- **Fields** (`bc2Validation.ts:326-337`, `addBeneficiary.tsx:118-123,406-586`):
  1. `bankName` *: `Autocomplete` from `POST /CommonAPI/getBankMasterAll`; selecting auto-fills IFSC prefix.
  2. `accountNumber` *: Alphanumeric (`[^A-Za-z0-9]` stripped), min 6, max 25, live digit counter (`accNoDigits`). No confirm account field.
  3. `ifscCode` *: `/^[A-Za-z]{4}[A-Za-z0-9]{7}$/` (11 chars, uppercase).
  4. `nickName` *: `/^[A-Za-z0-9][A-Za-z0-9 ./]*$/`, max 50.
- **Verify & Add Flow:** `POST /serviceFee/get-fee` (`SERVICE_FEE`) → confirmation modal with 4-digit TPIN (`SecurePasswordField`, if `txnPinRequired === "Y"`) → `POST /bcService/bcTransaction/accountVerification` (₹1 penny drop) → `POST /dmtbccls/newBcService/addBeneficiary`. If unverified account already exists, prompts to delete & re-add (`addBeneficiary.tsx:275-350`).
- **Beneficiary List** (`defaultData.tsx:861-955`): Client search filter, Verified/Not Verified badge, `IMPS`, `NEFT`, and `Delete` (`POST /dmtbccls/newBcService/deleteBeneficiary`). No standalone Re-verify button.

### A.3.3 Money Transfer (`defaultData.tsx:544-793`, `TPinModalContent.tsx:37-558`, `invoiceModal.tsx`)

- **Transfer Modal Fields:**
  - Editable `beneficaryAccountName`, `accountiFSC`, `remitterName` (controlled by `updateBeneName` / `updateSenderName` flags).
  - `amount` *: `amountRegex`, `100` to `25000`, displays `amountInWords`.
  - `tPin` *: 4 digits if `ENABLE_TPIN === "Y"`, validated via `GET /newBcService/validateTxnPin` (SHA-256).
- **Chunking & Multi-BC Execution** (`TPinModalContent.tsx:37-79,241-263,431-558`):
  - Splits transfer amount into chunks of **≤ ₹5,000** across sorted `limitData` BCs by `priorityBC`, computing slab fee + GST per chunk.
  - For each chunk sequentially, sends OTP (`POST /finoBc/initiateTxn/BC7` | `/newBcService/initiateTxn/BC2` | `/jio/V2/initiateTxn`) and verifies OTP (`POST /finoBc/txnVerifyOtp` | `/newBcService/V1/txnVerifyOtpAirtel` | `/jio/V2/processTxn`).
- **Receipt (`invoiceModal.tsx`):** `GET /commonreportapi/txnSlip/BC_TRANSFER/{txnId}`, supports **1/4 & 1/2 page print** and **WhatsApp Web share**.

### A.3.4 `BcAFT` (`/BcAFT` & `BCAFTTRANSITION` Tab)

- **Files:** `AirtelAFT.tsx`, `AirtelInputComponent.tsx`, `AirtelIFrameComponent.tsx`
- **Fields:** `mobileNumber` (`^[6-9]\d{9}$`), conditional `aadharNumber` (12 digits, Verhoeff validated, masked with hold-to-reveal eye icon, **3DES-CBC encrypted** with last 24 chars of `loginId`).
- **APIs & Flow:** `GET /dmtbccls/airtelAft/getSender?senderMobile=...` → `POST /dmtbccls/airtelAft/validateUid` → renders `redirectionLink` in `<iframe>` (or redirects to `/registration?component=airtelAft` if not onboarded).

### A.3.5 `BCFund` (`/bcLimit` & `BCLIMIT` Tab)

- **Files:** `BcLimit/index.tsx`, `BcFund.tsx`, `bcLimitValidation.ts`, `paytmBeneFetchList.tsx`
- **Fields:** `bcBank` (from `GET /dmt/getactivebcbank`), `mobile` (`^[6-9]\d{9}$`).
- **Actions:**
  1. Search → `GET /dmt/getSelectedBcLimit/{bcBank}/{number}` → displays `"BC Limit: Rs. {limit}"`.
  2. Paytm Bene Fetch (when `bcBank === "BC1"`) → `GET /validatesender/prevalidatesender?sender=...&bcsi=BC1` → `PaytmBeneFetchList` with `Verify & Add` (`GET /bcService/serviceFee/accountVerification` → `POST /bcService/bcTransaction/accountVerification`).

### A.3.6 History & Reports

- **Today (`recentTransaction.tsx`):** `GET /commonreportapi/report/BC_TXN_HISTORY?fromDate=...&toDate=...` (`KYC_BC_TXN_HISTORY` in YesBank); search, column sort, pagination (`5/10/20`), Total footer, Invoice modal.
- **History Tab (`transactionHistory.tsx`, `txnHistoryTable.tsx`, `txnHistoryDateComponent.tsx`):** Date range up to 181 days back → `GET /commonreportapi/report/BC_TRANSFER?fromDate=...&toDate=...`, search, pagination, Invoice modal.
- **No CSV export** and **no Refund OTP** inside `bc2_module`.

## A.4 Gap Table vs Rudra (DMT / BC)

| Area / Step / Field                        | Legacy Behaviour                                                                                | Rudra Web (`apps/dmt`)                                                                            | Rudra BFF & Core Contract                                                                                     | Rudra Android (`:agent:dmt`)                                                     | Severity                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------- |
| **BcAFT (`/BcAFT`, `BCAFTTRANSITION`)**    | Airtel AFT with 3DES Aadhaar validation + `<iframe>` redirection                                | Not implemented                                                                                   | Not in `bff/src/modules/dmt` or Core contract                                                                 | Not implemented                                                                  | **High**                      |
| **BCFund (`/bcLimit`, `BCLIMIT`)**         | Cross-BC limit lookup & Paytm (`BC1`) beneficiary fetch/verify                                  | Not implemented                                                                                   | Not in `bff/src/modules/dmt` or Core contract                                                                 | Not implemented                                                                  | **High**                      |
| **Multi-BC routing & ₹5k chunking + OTP**  | Splits transfers > ₹5,000 into ≤ ₹5,000 chunks across `BC2`/`BC7`/`BC11` with per-chunk txn OTP | Single transfer submit (`Transfer.tsx`, `DmtPayment.tsx`)                                         | Single `POST /portal/transactions/v1/transactions` (`service: "bc"`); open question #81 in `CORE_CONTRACT.md` | Single transfer submit (`DmtTransferScreens.kt`)                                 | **High** (Core architecture)  |
| **Sender biometric e-KYC**                 | Multi-BC Aadhaar OTP + RD-Service fingerprint (`BC2`, `BC7`, `BC11`)                            | `KycPanel.tsx` supports Aadhaar OTP + Web RD-Service Fingerprint                                  | `POST /senders/kyc/otp`, `/kyc/otp/verify`, `/kyc/biometric`                                                  | Fingerprint tab shows `"arrives with A10"` placeholder (`DmtScreens.kt:579-585`) | **High** (Android parity)     |
| **Multi-provider tabs inside `/bc2`**      | `YESBANK`, `BENELIST` (Fino), `INDONEPAL` tabs inside `/bc2`                                    | Unified domestic BC only (`DmtPage.tsx`)                                                          | Single Core `bc` service                                                                                      | Unified domestic BC only                                                         | **Medium**                    |
| **Bank picker vs IFSC lookup**             | `getBankMasterAll` bank dropdown auto-fills IFSC prefix                                         | Raw 11-char IFSC input with `GET /ifsc/:ifsc` lookup (`Beneficiaries.tsx`)                        | `GET /dmt/ifsc/:ifsc` (24h Redis cache); no bank list endpoint                                                | Raw 11-char IFSC input                                                           | **Medium**                    |
| **Editable names/IFSC on transfer modal**  | Transfer modal allows editing `beneficaryAccountName`, `accountiFSC`, `remitterName`            | Uses saved sender & beneficiary details                                                           | `transfer` details take `senderMobile` & `beneficiaryId` only                                                 | Uses saved sender & beneficiary details                                          | **Medium**                    |
| **Receipt print layout & WhatsApp share**  | 1/4 & 1/2 page thermal/A4 print + direct WhatsApp Web button (`invoiceModal.tsx`)               | Standard `InvoiceDialog` + `receiptShareText` (`packages/history`)                                | `dmtReceipts` projection                                                                                      | Standard `ReceiptScreen`                                                         | **Low**                       |
| **Account number & confirm field**         | 6–25 alphanumeric, no confirm field                                                             | 9–18 digits (`^\d{9,18}$`) + mandatory confirm field (`Beneficiaries.tsx`)                        | `schemas.ts:468-476`                                                                                          | 9–18 digits + confirm field                                                      | **Intentional Standing Rule** |
| **Transfer auth factor (TPIN vs Txn OTP)** | 4-digit TPIN (optional via `ENABLE_TPIN`) + per-chunk SMS OTP                                   | Fresh 6-digit TPIN (`useMoneyForm` / `TpinDialog`)                                                | BFF `verifyTpin` on `/transactions`                                                                           | `tpinRequired = true`                                                            | **Intentional Standing Rule** |
| **Re-verify & Pending Cooldown & CSV**     | Must delete & re-add unverified bene; no pending cooldown; no CSV export                        | In-place `Re-verify`, 10-min pending cooldown (`DmtPage.tsx:35`), CSV export (`packages/history`) | `verificationRef` (30m), `reconcile`, `/reports`                                                              | In-place `Re-verify`, `PendingMoneyRecord` resume                                | **Rudra Ahead**               |

## A.5 Contract Impact (DMT / BC)

1. **If `BcAFT` / `BCFund` are kept:** Add Core endpoints `POST /v1/dmt/aft/sender`, `POST /v1/dmt/aft/validate`, `GET /v1/dmt/bc-limits`, `GET /v1/dmt/bc1/beneficiaries`, corresponding BFF routes under `bff/src/modules/dmt/routes.ts`, and simulator handlers in `bff/src/core/simulator/bc.ts`.
2. **If Bank Master Dropdown is kept:** Add `GET /v1/dmt/banks` to Core contract, simulator, and BFF.
3. **If Multi-BC Chunking is handled in Core (recommended per `CORE_CONTRACT.md` question #81):** Core owns splitting/routing transparently behind `POST /v1/transactions` (`service: "bc"`), or returns sub-receipts if needed; no BFF/Web UI chunking loop required unless product requires per-chunk OTP.

## A.6 Proposed Build Order (DMT / BC)

- **WP-D1 (Owner Decisions + Contract/BFF):** Resolve Owner Questions A1–A4; add `GET /v1/dmt/banks` (and `BcAFT` / `BCFund` if approved) to Core contract, simulator, BFF, and regenerate clients (`pnpm core:generate && pnpm api:generate`).
- **WP-D2 (Android `:agent:dmt` Biometric e-KYC):** Depends on P9 WP18 (`:biometric`). Replace the A10 placeholder in `DmtScreens.kt:579-585` with real RD-Service fingerprint capture wired to `POST /app/dmt/senders/kyc/biometric`.
- **WP-D3 (Web `apps/dmt` & `:agent:dmt` Parity Polish):** Depends on WP-D1. Add bank master picker (if approved), `BcAFT` / `BCFund` routes/tabs (if approved), and compact receipt print option if needed.

## A.7 Owner Questions (DMT / BC)

1. **Keep `BcAFT` (Airtel AFT iframe) and `BCFund` (`/bcLimit` + Paytm `BC1` fetch)?** Legacy exposes both as separate routes and `/bc2` tabs. **Recommendation:** Confirm whether `BcAFT` and `BCFund` are still active business requirements; if yes, add them to `apps/dmt` / `:agent:dmt`, otherwise explicitly mark deprecated.
2. **Multi-BC Chunking (> ₹5,000 split) & Per-Chunk Transaction OTP:** Legacy splits transfers > ₹5,000 into ₹5,000 chunks with an SMS OTP per chunk. Rudra sends one transfer with 6-digit TPIN. **Recommendation:** Keep Rudra's single-submit TPIN flow on Web/App/BFF and let Java Core handle any partner-level chunking transparently (closes Core question #81).
3. **Multi-Provider Tabs (`YesBank`, `Fino`, `Indo-Nepal`) inside `/bc2`:** Legacy bundles multiple BC providers and Indo-Nepal as tabs in `/bc2`. **Recommendation:** Keep domestic BC unified under `/dmt` (Core selects provider) and treat Indo-Nepal as a separate service if needed.
4. **Bank Master Dropdown vs Raw IFSC Input:** Legacy lets agents pick a bank from `getBankMasterAll` (auto-filling IFSC prefix) rather than typing a full 11-char IFSC. **Recommendation:** Follow legacy by adding a `SearchSelect` bank picker alongside IFSC lookup.

---

# Part B: AePS (`newAeps_module` + `aeps_aadhar_pay` → Rudra `apps/aeps`)

## B.1 Mapping & Dead / Duplicate Analysis

- **Current wired legacy modules** (`login_module/src/routesConfig/routesData.js:286-303,602-625`):
  - `newAeps_module` (`newaepsmodule/./newAeps`, routes `/newaeps` & `/aepsnew`) → **Current AePS module** (Balance Enquiry, Cash Withdrawal, Mini Statement, Aadhaar Pay, Cash Deposit, Daily 2FA, eKYC). Maps to Rudra `apps/aeps`, `bff/src/modules/aeps`, and `mobile/android/agent/aeps` (currently an empty stub).
  - `aeps_aadhar_pay` (`aepspay/./aepspay`, routes `/aepspay` & `/aepspaynew`) → **Current Aadhaar Pay module** (subset of `newAeps_module` defaulting to `aadhaarPay`). Maps to the `aadhaar_pay` tab in Rudra `apps/aeps`.
- **Unwired / Dead legacy AePS modules:**
  - `aeps_module` (`/aeps` tile in `ServiceContainer.tsx:648-652`) — **Not wired in `login_module/src/routesConfig/routesData.js`** (navigating hits `<NotFound />`). Reference only (had an embedded `SettlementAccount` tab later moved to `bank_stlmnt_module`).
  - `aeps_transition_new` (`/aepsTransitionnew` tile in `ServiceContainer.tsx:679-684`) — **Not wired in `login_module/src/routesConfig/routesData.js`**. Intermediate migration reference only (had an `errorCodeApi` tab).
- **Unimported / Dead files inside `newAeps_module/src` (12 of 59 files):** `App.tsx`, `index.ts`, `aeps/aeps/aepsForm/AgentAuthenticationModal.tsx`, `aeps/shared/Pagination.tsx`, `aeps/shared/loaderScreen.tsx`, `aeps/transactionHistory/TransactionHistory.tsx`, `routesConfig/routesData.js`, `routesConfig/system.js`, `services/aeps/aepsService.ts`, `services/newAeps/NewAuthInterface.tsx`, `utils/profileValidation.ts`, `utils/useWindowDimensions.ts`.
- **Unimported / Dead files inside `aeps_aadhar_pay/src` (14 of 58 files):** Same 11 above (excluding `AgentAuthenticationModal.tsx`), plus `aeps/aeps/aepsTransaction/AepsTransaction.tsx`, `aeps/settlementAccount/S2sModal.tsx`, `aeps/settlementAccount/SettlementAccount.tsx`.

## B.2 Who Uses It and How It Is Reached

### Legacy Flags, Guards & Gates

- **Dashboard Tile Flags** (`ServiceContainer.tsx:158-180,648-684`):
  - `AEPS_NEW === "Y"` → `/newaeps` and `/aepsnew`
  - `YES_AADHAR === "Y"` → `/aepspay` and `/aepspaynew`
  - `AEPS_DISPLAY_ICON_TEXT` (`isOn === "T"`) → `/aeps` (broken/unwired)
  - `AEPS_TRANSITION_NEW === "Y"` → `/aepsTransitionnew` (broken/unwired)
- **Route AuthGuard** (`AuthGaurd.tsx:144-147`): Guards `/newaeps`, `/aepstransitionnew`, `/aepspay` (`/aepsnew` and `/aepspaynew` omit guard).
- **Mobile Browser Block** (`ServiceContainer.tsx:438-441`): Blocks `/aeps`, `/newaeps`, `/aepspay` when `window.innerWidth <= 480` with Swal `"For AEPS Transactions, Kindly Use Mobile or Web App"`.
- **VAPT RMN & 2FA Bypass:** `REACT_APP_VAPT_RMN` blocks navigation (`ServiceContainer.tsx:427`); `env.REACT_APP_MODULE_CHECK.ATFAS` bypasses per-txn 2FA (`newAepsSlice.ts:569-573`).
- **Pre-Transaction Gates inside `NewAeps.tsx`:**
  1. `aepsConsentStatus === "N"` → blocking `NewAgentConsent` modal (`NewAeps.tsx:372-378`, `POST /superAeps/{ver}/aepsConsent`).
  2. `AEPSQRFLAG === "N"` → blocking `NewAepsQr` modal (`NewAeps.tsx:398`, polls `/superAeps/{ver}/getQr` every 10s for 120s until scanned in Android app).
  3. **Aggregator Tabs (`AEPS01`..`AEPS9`) & Daily 2FA / eKYC Gate** (`BankTabComponent.tsx:43-84`, `NewAeps.tsx:115-123`, `NewAgentAuthModal.tsx:958-1035`): Red = bank down or `ekycFlag === "1"` (redirects to `/registration?component=...` or `/eKyc`), Amber = `validateStatus === "N"` (opens Daily 2FA modal), Green = ready.
  4. **ATO Business Details Gate (`aepsAtoFlag !== "0"`):** `BusinessDetailsForm.tsx` captured inside `NewAgentAuthModal.tsx:866-869`.

### Rudra Access

- **Web:** `/aeps` and `/aeps/history` (`apps/aeps/src/routes.ts:3-18`), gated by `entitlements` `serviceCode === "aeps"` (`AepsAccess.tsx:8-19`).
- **BFF:** `bff/src/modules/aeps/routes.ts:50-150` (`aeps` entitlement, Redis rate limits: 5/10m for `POST /authenticate`, 120/1m for `GET`).
- **Android:** `mobile/android/agent/aeps/` is an empty Gradle stub (`build.gradle.kts:1-16`).

## B.3 Feature Inventory (Legacy `newAeps_module` & `aeps_aadhar_pay`)

### B.3.1 Daily Agent 2FA (`NewAgentAuthModal.tsx`)

- **Fields** (`Validation.ts:113-166`, `NewAgentAuthModal.tsx:1159-1379`):
  1. `aadhaar` (if `isAadharRequired === 1`): Masked (`type="password"`, hold-to-reveal eye icon), `XXXX-XXXX-XXXX` (`maxLength: 14`), **Verhoeff checksum**.
  2. `fingerprintDevice` *: `Autocomplete` (`readOnly`) from `/deviceList/fingerPrint`.
  3. `check` *: Required checkbox (`oneOf([true])`), label from `priorityObj[0].twoFaConsentMessage`.
- **Flow:** Capture PID XML via RD Service → (if `aepsAtoFlag !== "0"`, fill `BusinessDetailsForm`) → `POST /superAeps/{ver}/kycAuthService`.

### B.3.2 Customer Transaction Form (`NewAepsForm.tsx` & `aeps_aadhar_pay/.../NewAepsForm.tsx`)

- **Service Types:** `Balance Enquiry` (`BE`, default in `newAeps_module`), `Cash Withdrawal` (`CW`), `Mini statement` (`MS`), `Aadhaar Pay` (`AP`, default in `aeps_aadhar_pay`), `Cash Deposit` (`CD`).
- **Fields** (`Validation.ts:168-338`, `NewAepsForm.tsx:2460-2822`):
  1. `docType`: `<select>` `"aadhar"` (default) | `"vid"` (`disabled` at `2477`).
  2. `activeDevice`: `<select>` from `deviceList` (persisted in `sessionStorage.activeDevice`).
  3. `aadhar` *: Masked (`type="password"`, hold-to-reveal unless `adharmask === "Y"`), `XXXX-XXXX-XXXX` (`maxLength: 14` Aadhaar / `19` VID), **Verhoeff checksum**.
  4. `customerMobile` *: `maxLength: 10`, strips `0-5` leading and non-digits, regex `/^[6-9]\d{9}$/`.
  5. `bankName` *: `Autocomplete` from `aepsBankMasterList` (or `aepsBankMasterListCashDeposit` for CD), with refresh button.
  6. `amount` * (for `CW`, `CD`, `AP`): Numeric only, `maxLength: 5`, quick-fill chips `[500, 1000, 2000, 3000, 5000]`. Validation: **min ₹100, max ₹10,000, multiple of 50** (or **multiple of 100** if `bankName` includes `"baroda"`). `CD` also checks `amount <= UserBalance`.
  7. `consent` *: Required checkbox, text in `"english"` or `"hindi"` with Web Speech API `Speak` button (`1323-1357,2794-2815`).

### B.3.3 OTP Challenge, Per-Txn 2FA, Failover & Chaining (`newAeps_module` only)

1. **CW / AP Customer OTP (`NewAepsForm.tsx:1456-1490`, `CashWithdrawalOtpDialog.tsx`):** Calls `POST /superAeps/{ver}/generateOtp`. On `201`, opens OTP dialog (`4–6` digits, 30s resend timer, max 5 tries) and injects `otp` into `<Opts otp="..."/>`.
2. **Per-Txn Agent 2FA (`twoFaRequired === "Y"`, `AgentAuthenticationModal.tsx`):** Captures customer PID → opens modal (`agentAadhaar` 14-char Verhoeff + `agentConsent`, encrypted in cookie `acwds` until 23:59:59 same day) → captures agent PID → calls `/superAeps/V1/{ver}/processTxn/{serviceType}`.
3. **413 Auto-Failover (`2186-2211`):** Automatically switches to next eligible aggregator tab on `413`.
4. **Post-Txn Chaining & UPI QR Fallback (`InvoiceModal.tsx:153-257`):** Offers `Withdraw Cash` after BE, `Mini Statement` after CW, `Repeat Transaction` on failure, and `Generate UPI QR` (navigates to `/qrcw` with `location.state`) on failed CW with `qrConsent === "Y"`.

### B.3.4 Biometric RD Service (`NewAepsForm.tsx:1501-2048`, `RDService.tsx`)

- **10 devices:** `Mantra L0`, `Morpho L0`, `Startek L0`, `Aratek L0`, `Mantra L1`, `Morpho L1`, `Startek L1`, `Next L1`, `Precision L1`, `Mantra Iris`.
- **Port scan:** Synchronous `$.ajax` across `11100..11120` (`RDSERVICE`), `DEVICEINFO` `dpId` check, `CAPTURE` XHR (`Resp@errCode === "0"`).

### B.3.5 Receipts, History & APIs

- **Receipts (`InvoiceModal.tsx`):** Separate layouts for BE, MS (table: Date, Narration, Amount), and CW/AP/CD; `window.print()`; WhatsApp share on history slips.
- **History (`NewTransactionTab.tsx`):** Today (`History.tsx`, sort + paging `5/10/20`), Cash Deposit (`AepsCDTxnHistory.tsx`, 6-month picker), All History (`TranstionHistory.tsx`, 6-month picker, search, paging `5/10/20/50/100`), `RDService` test tab, `DownloadDriver` tab. **No CSV export, no Dispute flow.**
- **Key Legacy APIs (`NewAepsService.tsx`):** `GET /superAeps/{ver}/serviceListForAEPS`, `GET /superAeps/{ver}/aepsInitGlobal`, `GET /superAeps/{ver}/providerMasterService`, `GET /superAeps/{ver}/deviceList/fingerPrint`, `GET /superAeps/{ver}/getQr`, `POST /superAeps/{ver}/aepsConsent`, `POST /superAeps/{ver}/kycAuthService`, `GET /superAeps/{ver}/atoFormData`, `POST /superAeps/{ver}/generateOtp`, `POST /superAeps/{V1/}{ver}/processTxn/{serviceType}`, `GET /report/commonreportapi/{ver}/report/AEPS_CASHOUT`, `GET /report/commonreportapi/{ver}/report/AEPS_CASH_DEPOSIT`, `GET /report/commonreportapi/{ver}/txnSlip/AEPS_CASHOUT/{txnId}`.

## B.4 Gap Table vs Rudra (AePS)

| Area / Step / Field                          | Legacy Behaviour                                                                              | Rudra Web (`apps/aeps`)                                                                        | Rudra BFF & Core Contract                                                          | Rudra Android (`:agent:aeps`) | Severity                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------- | ----------------------------- |
| **RD Device Coverage (L1)**                  | Supports `Mantra L1` (`MFS110`) and `Startek L1` (`NewAepsForm.tsx:1559-1596`)                | `packages/platform/src/biometric/registry.ts:109-119` **missing `mantra-l1` and `startek-l1`** | N/A (client RD capture)                                                            | Empty stub                    | **High**                      |
| **CW / AP Customer OTP (`generateOtp`)**     | Pre-capture `generateOtp`; if `201`, prompts OTP & injects `<Opts otp="..."/>`                | Not implemented                                                                                | `schemas.ts` has no OTP pre-check or `otp` field                                   | Empty stub                    | **High**                      |
| **Per-Txn Agent 2FA (`twoFaRequired`)**      | Supports per-txn agent biometric + Aadhaar in addition to daily 2FA                           | Daily 2FA only (`validUntil` midnight IST, `AgentAuthentication.tsx`)                          | `POST /portal/aeps/v1/authenticate` daily only                                     | Empty stub                    | **High**                      |
| **Android Native AePS**                      | N/A (Web repo)                                                                                | Full Web app (`apps/aeps`)                                                                     | BFF `/app` routes not yet wired for AePS                                           | **Empty Gradle stub**         | **High**                      |
| **Cash Deposit (`CD`)**                      | Supported when enabled in `schemeStatus` + `AepsCDTxnHistory`                                 | Not implemented                                                                                | `aepsKindSchema` only has `withdrawal`, `balance`, `mini_statement`, `aadhaar_pay` | Empty stub                    | **Medium**                    |
| **Amount Validation & Quick-Fill Chips**     | ₹100–₹10,000, multiple of 50 (100 for BoB), chips `[500, 1000, 2000, 3000, 5000]`             | `> ₹0`, 2 decimals, cap ₹10L (`aeps.ts:6-12`); no multiple-of-50/100 or chips                  | `schemas.ts:696`                                                                   | Empty stub                    | **Medium**                    |
| **Customer Mobile Regex**                    | `/^[6-9]\d{9}$/`                                                                              | `/^\d{10}$/` (`AepsTransactionForm.tsx:228`)                                                   | `schemas.ts:656`                                                                   | Empty stub                    | **Low**                       |
| **Hindi Consent & TTS (`Speak`)**            | English/Hindi consent text + Web Speech API `Speak` button                                    | English-only `customerConsent` (`aeps.ts:41-42`), no TTS                                       | N/A                                                                                | Empty stub                    | **Low**                       |
| **Post-Txn Chaining & UPI QR Fallback**      | `Withdraw Cash` after BE, `Mini Statement` after CW, `Repeat`, `Generate UPI QR` on failed CW | `New transaction` + `View invoice` only (`AepsResult.tsx:131-132`)                             | N/A                                                                                | Empty stub                    | **Low**                       |
| **RD Test Tool & Driver Downloads**          | `RDService` test tab + `DownloadDriver` tab                                                   | `installHref` link to UIDAI doc (`biometric.tsx:6-7,41`)                                       | N/A                                                                                | Empty stub                    | **Low**                       |
| **Multi-Aggregator Tabs & 413 Failover**     | 10 bank tabs (`AEPS01`..`AEPS9`) with per-bank eKYC/2FA                                       | Single Core-backed bank catalogue (`BankField.tsx`)                                            | Core owns aggregator routing                                                       | Empty stub                    | **Intentional Standing Rule** |
| **Agent Aadhaar in 2FA / ATO / QR App-Link** | Agent Aadhaar input (`isAadharRequired`), `BusinessDetailsForm`, `NewAepsQr`                  | Server resolves agent from session; onboarding handled separately                              | `POST /portal/aeps/v1/authenticate`                                                | Empty stub                    | **Intentional Standing Rule** |
| **Mobile Viewport Block & TPIN**             | Blocks `innerWidth <= 480`; no TPIN on AePS                                                   | Responsive on all viewports; `TpinDialog` enforced (`AepsTransactionForm.tsx:459-467`)         | `verifyTpin` on `/transactions`                                                    | Empty stub                    | **Intentional Standing Rule** |

## B.5 Contract Impact (AePS)

1. **RD Device Profiles (`packages/platform/src/biometric/registry.ts`):** Add `mantra-l1` and `startek-l1` device definitions & regexes (already listed in the project rules §11 item 6).
2. **If CW/AP Customer OTP is kept:** Add `POST /v1/aeps/otp` (or `otpRequired` response on pre-check) and optional `customerOtp` field in `aepsDetailsSchema`.
3. **If Per-Txn Agent 2FA is kept:** Add optional `agentPidData` / `agentDeviceInfo` to `aepsDetailsSchema` (or `perTxn2faRequired` flag on `/authentication`).
4. **If Cash Deposit (`CD`) is kept:** Add `"cash_deposit"` to `aepsKindSchema` and `cash_deposit` simulator handler in `bff/src/core/simulator/aeps.ts`.
5. **Amount Limits from Server Config (the project rules standing rule):** Add `GET /v1/aeps/limits` (min, max, step, BoB step) to Core contract, simulator, and BFF.

## B.6 Proposed Build Order (AePS)

- **WP-A1 (Platform RD Profiles):** Add `mantra-l1` and `startek-l1` to `packages/platform/src/biometric/registry.ts` and unit tests.
- **WP-A2 (Contract + Simulator + BFF):** Resolve Owner Questions B1–B4; add `/v1/aeps/limits` (and CW OTP / per-txn 2FA / Cash Deposit if approved) to Core contract, simulator, BFF, and regenerate clients.
- **WP-A3 (Web `apps/aeps`):** Depends on WP-A1 & WP-A2. Enforce server-driven amount limits/step, `^[6-9]\d{9}$` mobile validation, quick-fill chips, and any approved OTP/2FA/CD flows.
- **WP-A4 (Android `:agent:aeps`):** Depends on P9 WP18 (`:biometric`) and WP-A2. Implement full Jetpack Compose `:agent:aeps` module (Daily 2FA, CW, BE, MS, AP, Receipt, Today).

## B.7 Owner Questions (AePS)

1. **CW / Aadhaar Pay Customer OTP (`generateOtp`):** Legacy calls `generateOtp` before biometric capture and prompts for SMS OTP on `201`. **Recommendation:** Follow legacy if NPCI/partner mandates customer OTP on high-risk CW/AP; confirm with Java team.
2. **Per-Transaction Agent 2FA (`twoFaRequired`):** Legacy supports per-txn agent biometric capture (with same-day encrypted cookie cache) in addition to daily 2FA. **Recommendation:** Follow legacy by supporting a server-driven `perTxn2faRequired` flag (since NPCI rules increasingly require per-CW 2FA).
3. **Cash Deposit (`CD`):** Legacy includes `Cash Deposit` alongside `CW`, `BE`, `MS`, `AP`. **Recommendation:** Follow legacy and add `cash_deposit` if bank partners support it; otherwise confirm skip.
4. **Amount Rules (₹100–₹10,000, Multiple of 50 / 100 for BoB):** **Recommendation:** Follow legacy via server-driven `/v1/aeps/limits` config (per Standing Rule).

---

# Part C: UPI / QR (`upi_qr_module` + `dynamic_qr` → Rudra `apps/upi`)

## C.1 Mapping & Dead / Duplicate Analysis

- **`upi_qr_module` (`/qrcw`, "UPI QR Cash Withdrawal") → `apps/upi`, `bff/src/modules/upi`, `:agent:upi`:** Direct functional successor. Both implement dynamic single-use UPI QR Cash Withdrawal (customer scans QR, pays amount, agent hands over cash, wallet is credited).
- **`dynamic_qr` (`/dynamicQr`, "Dynamic QR") → No Rudra equivalent:** Older, simpler general merchant Dynamic QR payment collection (Paytm FCM callback, no customer mobile, ₹100–₹10,000, ₹5 flat fee, immediate wallet settlement). Rudra has no separate `/dynamicQr` app.
- **Unimported / Dead files in `upi_qr_module/src` (14 files copied from `bc2`/`bcAFT`):** `app/shared/validation/bc2Validation.ts`, `assets/componentStyles/bc2Component/*` (9 files), `assets/componentStyles/bcAFT/bcAFT.styles.ts`, `utils/NoRecordFound.tsx`, `utils/otpTransactionProcessor.ts`, `utils/serviceFeeCalculator.ts`.
- **Unimported / Dead files in `dynamic_qr/src` (4 files):** `dynamicQr/shared/InvoiceOldDesign.tsx`, `shared/components/popUpModal.tsx`, `shared/components/stylesTableComponents.tsx`, `utils/inputHelper.ts`. (Note: `InvoiceModal.tsx:47-73` also has `shareOnWhatsapp` and `printDiv` commented out.)

## C.2 Who Uses It and How It Is Reached

### Legacy `/qrcw` (`upi_qr_module`)

- **Dashboard Tile:** `sessionStorage.getItem("COMMON_SERVICE_NEW")` parsed for `catoegyrID === "yesqr"` with `activeStatus === "Y"` (`ServiceContainer.tsx:133-139,551-555`). Blocked for `REACT_APP_VAPT_RMN` in `navigateComponent` (`ServiceContainer.tsx:427`).
- **Pre-Navigation Consent Gate (`handleQrCwNavigation`):** `ServiceContainer.tsx:395-418` calls `getQrConsent()`. Navigates to `/qrcw` only if `responseCode === "200"` or `(responseCode === "400" && qrConsent === "N")`.
- **Route:** `/qrcw` (`routesData.js:46-54,614-617` → `UPIQRConfig.modules.qrcw`). Note: `AuthGaurd.tsx` does not guard `/qrcw`.
- **Inbound AEPS Handoff:** `newAeps_module` can navigate to `/qrcw` with `location.state = { autoGenerateQr: true, mobile, amount }` (`QrcwComponent.tsx:81-102`).

### Legacy `/dynamicQr` (`dynamic_qr`)

- **Flag & Guard:** `localStorage.getItem("DYNAMIC_QR_AGENT") === "Y"` (`authSlice.ts:1211-1215`, `ServiceContainer.tsx:758-764`, `AuthGaurd.tsx:155`), excluding `REACT_APP_VAPT_RMN`.
- **Route:** `/dynamicQr` (`routesData.js:177-185,534-537` → `dynamicQrConfig.modules.DynamicQr`).

### Rudra Access

- **Web:** `/upi` (`UpiPage`) in `apps/upi/src/UpiPage.tsx` (redirects `tab=reports` or multi-day history params to `/reports?service=upi`). Gated by `entitlements` `serviceCode === "upi"`.
- **BFF:** `bff/src/modules/upi/routes.ts:112-125` (`403 SERVICE_NOT_ENABLED`, Redis rate limits: `write` = `MONEY_AGENT_LIMIT`/m, `read` = `240`/m).
- **Standing Rule Note (TPIN on incoming money):** Owner directive (14 Dec 2026, the project rules §11 item 6) requires TPIN on UPI QR collection too. Currently `bff/src/modules/upi/routes.ts:114-115` still strips `"tpin_setup"` and `UpiViewModel.kt:299` sets `tpinRequired = false` — queued for update.
- **Android:** `:agent:upi` (`UpiModule.kt`, routes `upi/home`, `upi/confirm`, `upi/qr`, `upi/receipt`).

## C.3 Feature Inventory (Legacy `upi_qr_module` & `dynamic_qr`)

### C.3.1 `upi_qr_module` (`/qrcw`)

1. **Agent Consent (`Qrcw.tsx:19-27`, `Consent.tsx:14-94`):** On mount, calls `GET .../consent`. If `400` + `qrConsent === "N"`, displays bilingual (`english` + `hindi`) consent dialog; checkbox enables `"I Agree and Continue"` (`POST .../submitConsent`); `"Decline"` navigates to `/dashboard`.
2. **Generate QR Form (`QrcwComponent.tsx:215-240`, `QrcwFormFields.tsx`, `QuickSelectAmounts.tsx`, `qrcwValidation.ts:6-28`):**
   - Quick-select chips: `100`, `500`, `1K` (`1000`), `2K` (`2000`), `5K` (`5000`).
   - `mobile` *: Numeric, prefix `+91`, `maxLength: 10`, strips `\D`, blocks `0-5` first char, regex `/^[6-9]\d{9}$/`.
   - `amount` *: Numeric, prefix `Rs`, `maxLength: 4`, strips `\D`, blocks leading `0`, regex `/^[0-9]+$/`, min `100`, max `5000`, multiple of `100`.
   - Auto-generate mode: if `location.state.autoGenerateQr`, caps at `5000`, floors to `100`, passes `via: "AEPS"` to `POST .../generateQr`.
3. **QR Payment & Two-Phase Polling (`QrPaymentView.tsx:1-311`, `qrcwSlice.ts:254-315`):**
   - Renders `QRCode` from `qrString`, parses `pa` (UPI ID) and `pn` (Receiver Name), shows `supportedAppCount` (`UpiApps.tsx`), transfer info (`mobile`, `amount`, `orderID`, `txnTime`).
   - Phase `"qr"` (`qrTxnTime` default 60s): polls `POST .../checkStatus` at `[0, 10, 20, 30, 40, 45, 50, 52, 54, 56, 58, 59]s`.
   - Phase `"waiting"` (`waitingTime` default 30s): polls at `[0, 5, 10, 15, 20, 25]s`; on expiry shows Swal `"Transaction Pending"` and calls `onCancel`.
   - Outcomes: `200` → `SUCCESS` + `slip` + balance refresh; `151` → pending; other with `slip` → `FAILED`; other without `slip` → Swal + reset.
4. **Receipt & History (`TransactionReceipt.tsx:1-307`, `TransactionHistory.tsx:1-359`):**
   - Receipt: `SUCCESS`/`FAILED`/`EXPIRED`/`FAIL`/`REJECT`, RapiPay + YES Bank logo (`Provider Name === "YBL"`), **Print** (`window.open` + `print()`), **New**, **Share** (WhatsApp `https://web.whatsapp.com/send?text=...`), **Done** (returns to form or `/newaeps`).
   - History: Today-only (`GET .../txnHistory?fromDate=today&toDate=today`), filterable stat cards (`ALL`, `SUCCESS`, `FAILED`), row click fetches `GET .../txnSlip/{orderId}`. **No CSV export.**

### C.3.2 `dynamic_qr` (`/dynamicQr`)

1. **Generate QR Form (`DynamicQrForm.tsx:53-240`, `validation.js:3-14`):**
   - Single field `amount` *: Numeric, `maxLength: 5`, blocks `e/E/+/-/./ArrowUp/ArrowDown`, regex `/^([1-9][0-9][0-9]|[1-9][0-9][0-9][0-9]|[1][0][0][0][0])$/` (`100`–`10000`, no step-of-100). UI notes: ₹5 flat service charge, immediate wallet settlement.
   - Submit calls `POST /qr/qrGeneration`.
2. **QR Modal & FCM Push (`DynamicQrForm.tsx:86-137,242-332`, `Timer.tsx:1-47`):**
   - Displays base64 PNG (`qrData.qrCode`), stores cookie `qrId = qrData.urn` (2-min expiry).
   - **No HTTP polling:** `login_module/src/AppContent.tsx:57-61` listens for FCM `PAYTM_QR_CALLBACK` and dispatches `window` `CustomEvent("DYNAMIC_QR", { detail: { txnId } })`. Matching `qrId` closes modal and fetches `GET .../txnSlip/QR_INVOICE/{txnId}`.
   - On `Timer` expiry, allows up to 3 `Retry` calls or `New Transaction`.
3. **History & Receipt (`TransactionHistory.tsx`, `TxnHistoryTable.tsx`, `InvoiceModal.tsx`):**
   - Date range picker (default today, min 6 months ago, `disableFuture`), client-side search, pagination (`5/10/20/50/100`), `View Receipt` (`GET .../txnSlip/QR_INVOICE/{txnId}`). **No Print/WhatsApp (commented out), no CSV export.**

## C.4 Gap Table vs Rudra (UPI / QR)

| Area / Step / Field                        | Legacy Behaviour                                                                              | Rudra Web (`apps/upi`)                                                                       | Rudra BFF & Core Contract                                                          | Rudra Android (`:agent:upi`)                                     | Severity                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------- |
| **Dynamic QR (`/dynamicQr`) module**       | Separate merchant Dynamic QR (`DYNAMIC_QR_AGENT`), ₹100–₹10k, ₹5 flat fee, FCM push, 3x retry | Not implemented (only QRCW `apps/upi` exists)                                                | No `/dynamicQr` routes or schemas                                                  | Not implemented                                                  | **High**                                |
| **AEPS → QRCW auto-generate handoff**      | `/newaeps` navigates to `/qrcw` with `autoGenerateQr`, `mobile`, `amount`, `via: "AEPS"`      | No AEPS handoff in `apps/upi`                                                                | N/A                                                                                | No AEPS handoff                                                  | **Medium**                              |
| **QR screen metadata (`pa`, `pn`, apps)**  | `QrPaymentView.tsx` displays parsed `pa` (UPI ID), `pn` (Receiver Name), and `UpiApps` icons  | `QrPanel.tsx` shows QR, payable amount, timer, instructions (no `pa`/`pn` or app icons)      | `qrPayload` returned by Core                                                       | Same as Web (`UpiScreens.kt`)                                    | **Low**                                 |
| **Receipt WhatsApp deep-link (Web)**       | Explicit `web.whatsapp.com/send?text=...` button (`TransactionReceipt.tsx:121-136`)           | `UpiReceipt.tsx:23-35` passes `shareText` to `ServicePaymentReceipt`                         | N/A                                                                                | Shares receipt image (`UpiScreens.kt:836`)                       | **Low**                                 |
| **One-time consent vs per-txn consent**    | Persistent bilingual `getConsent`/`submitConsent` once per agent                              | Per-transaction `consent` checkbox on Step 1 (`Withdraw.tsx:303-317`)                        | `consent: true` on `POST /collections`                                             | Per-transaction consent checkbox                                 | **Low**                                 |
| **TPIN on incoming money (Standing Rule)** | No TPIN in `/qrcw` or `/dynamicQr`                                                            | Currently no TPIN prompt in `Withdraw.tsx` (pending the project rules §11 item 6)            | `bff/src/modules/upi/routes.ts:115` currently strips `tpin_setup` (pending update) | `UpiViewModel.kt:299` currently `tpinRequired = false` (pending) | **Intentional Standing Rule** (pending) |
| **Cancel QR, Quote, Late States & CSV**    | No server cancel; no pre-QR quote; 3 states; no CSV export                                    | Server `Cancel QR`, pre-QR quote, 7 states (`late_refunded`/`late_credited`), `/reports` CSV | `POST /collections/:id/cancel`, `POST /quote`, 7 statuses                          | Full parity with Web                                             | **Rudra Ahead**                         |

## C.5 Contract Impact (UPI / QR)

1. **TPIN on Incoming Money (the project rules §11 item 6):** No Core contract or simulator change needed; BFF `bff/src/modules/upi/routes.ts` removes the `tpin_setup` filter and verifies TPIN on `POST /upi/collections`, while Web `apps/upi` and Android `:agent:upi` prompt for TPIN.
2. **If `/dynamicQr` is kept:** Add `GET /v1/agents/:agentId/upi/dynamic-qr/limits`, `POST /v1/agents/:agentId/upi/dynamic-qr`, and `GET /v1/agents/:agentId/upi/dynamic-qr` (or a `mode: "merchant_qr"` option on `upi/collections`) to Core contract, simulator, and BFF.

## C.6 Proposed Build Order (UPI / QR)

- **WP-U1 (TPIN on UPI Collection — Standing Rule):** Update `bff/src/modules/upi/routes.ts` (enforce `tpin_setup` + `verifyTpin`), `apps/upi/src/Withdraw.tsx` (TPIN dialog on submit), and `mobile/android/agent/upi` (`tpinRequired = true`).
- **WP-U2 (Dynamic QR & AEPS Handoff — if approved):** Resolve Owner Questions C1–C2; if `/dynamicQr` is kept, extend Core contract/simulator/BFF/Web/Android; wire `apps/aeps` → `/upi?mobile=...&amount=...` handoff if approved.
- **WP-U3 (QR Metadata Polish):** Parse `pa`/`pn` from `qrPayload` in `QrPanel.tsx` and Android `UpiScreens.kt` if desired.

## C.7 Owner Questions (UPI / QR)

1. **Keep `/dynamicQr` (General Merchant Dynamic QR)?** Legacy has `/dynamicQr` (`DYNAMIC_QR_AGENT`, ₹100–₹10,000, ₹5 flat fee, no customer mobile) separate from `/qrcw` (`apps/upi`). **Recommendation:** Confirm whether general merchant Dynamic QR is still needed alongside `apps/upi` Cash Withdrawal; if yes, add it as a mode/tab in `apps/upi` and `:agent:upi`.
2. **Keep AEPS → QRCW Handoff?** Legacy `newAeps_module` offers `"Generate UPI QR"` on failed Cash Withdrawal, pre-filling `/qrcw`. **Recommendation:** Follow legacy and support `/upi?mobile=...&amount=...` handoff from `apps/aeps` failure receipts.
3. **TPIN on UPI QR Collection (Already Decided 14 Dec 2026):** Standing rule requires TPIN on incoming-money submits (the project rules §11 item 6). **Recommendation:** Implement WP-U1 as already queued.
