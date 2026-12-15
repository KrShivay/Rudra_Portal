# Web Parity Inventory: Network/S2S, Credit-to-Network, Cash Collection, Dashboard & Login (Legacy → Rudra)

- **Owner directive (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra.
- **Scope:**
  - **Legacy (read-only, HEAD `f854cbc0e`):** `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/{s2s_module,credit2Network_module,cc_module,dashboard_module,login_module}/src`
  - **Rudra (read-only):** `apps/network/src/*`, `apps/cms/src/*`, `apps/dashboard/src/*`, `apps/shell/src/*`, `bff/src/modules/*`, `bff/src/core/contract/*`, `docs/CORE_CONTRACT.md`, and the project's standing product rules.
  - **Excluded (already inventoried):** PG (`docs/PG_PARITY.md`), Bank Settlement & Credit Request (`docs/SETTLEMENT_CREDIT_PARITY.md`), and Recharge/BBPS/Insurance/Enkash (`docs/WEB_PARITY_BILLS.md`) / DMT/AePS/UPI (`docs/WEB_PARITY_MONEY.md`).
- **Intentional Rudra Standing Rules (the project rules, noted in gap tables instead of counting as gaps):**
  1. **TPIN on every money submit** (fresh 6-digit TPIN, including incoming money; replaces legacy 4-digit optional TPIN / SMS OTP on money submits).
  2. **Amount limits from server config** (never hardcoded client caps).
  3. **Field errors are specific and on the field** (validate all fields on Continue/Submit, scroll/focus first error, map BFF `fieldErrors` onto fields).
  4. **User-facing messages in one catalogue** per surface (`messages.ts` / BFF EN/HI catalogue).
  5. **APIs are English-only** (codes + Latin text; Hindi/regional only in UI labels/messages).
  6. **No database deletes** (status changes only).
  7. **Outside providers simulated** (Firebase push, SMS gateway, third-party iframes behind explicit config).
- **Unverified items:** Legacy backend-only validation rules, exact fee/GST formulas, dynamic `PARAM1..N` report column schemas, and server-side `nodeHeader` flag semantics are marked **unverified** where not visible in frontend source.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win (6-digit TPIN on every money submit, limits from server config, field errors on the field, simulated providers).

- **Follow legacy (owner default):** network and credit-to-network Reversal (TPIN) with SMS-OTP reversal consent; member balance for distributors; CMS Cash Pickup/Drop (7-digit employee ID, amount, SMS OTP, TPIN); device Subscription status and Dispatch-to-sub-agent; support tickets with service type + transaction lookup and a remarks thread; TPIN as an alternative proof to the current PIN on password recovery.
- **CMS:** Rudra's native biller flow (lookup → fetch → pay + TPIN, Core routes to the partner); no partner iframes (Airtel, FingPay) or Zupee form.
- **Registration:** build one **dynamic registration component** like legacy AirtelRegistration: the backend sends the flow (steps, form fields rendered from config, OTP, biometric capture), so new registration modules can be created without a release. Drop the fixed YesBank/MATM/IRCTC tabs, NYE, Axis CDM locations and bank challans.
- **Report row actions** (refund with OTP, re-initiate, DMT full KYC): skipped for launch.
- **Sign-in:** SMS OTP + 6-digit PIN, no Google Authenticator for now. Add a location-access check at sign-in (web and app): request permission, and if it is denied or unavailable show why it is needed and how to enable it; sign-in is not blocked (money services that need location keep their own gate).
- Classic S2S SMS OTP is replaced by TPIN (standing rule).

## Executive Summary: Parity Gap Counts

| Legacy Module                                                                  | Rudra Target                                                                                                                                            |   High | Medium |    Low |  Total |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -----: | -----: | -----: | -----: |
| `s2s_module` (S2S / Network Transfer)                                          | `apps/network` (`inter_network`, consent), `bff/src/modules/network`                                                                                    |      3 |      4 |      2 |      9 |
| `credit2Network_module` (Credit to Network)                                    | `apps/network` (`credit`), `bff/src/modules/network`                                                                                                    |      1 |      3 |      2 |      6 |
| `cc_module` (Cash Collection / CMS)                                            | `apps/cms`, `bff/src/modules/cms`                                                                                                                       |      3 |      3 |      2 |      8 |
| `dashboard_module` (Home, Profile, KYC, Reports, Sub-agents, Devices, Support) | `apps/dashboard`, `apps/shell/support`, `bff/src/modules/{dashboard,profile,kyc,reports,subagents,devices,support,downloads,refunds,commission,wallet}` |      6 |      7 |      4 |     17 |
| `login_module` (Login, 2FA, PIN/TPIN, Recovery, Device, Guards)                | `apps/shell/auth`, `apps/shell/support`, `bff/src/modules/auth`                                                                                         |      2 |      5 |      4 |     11 |
| **Total**                                                                      |                                                                                                                                                         | **15** | **22** | **14** | **51** |

---

# Part A: Network / S2S (`s2s_module` → `apps/network`)

## A.1 Mapping & Dead Files

- **Rudra target:** `apps/network` (`NetworkPage.tsx`, `SendTransfer.tsx`, `TransferHistory.tsx`, `TransferResult.tsx`), `apps/dashboard/src/NetworkConsent.tsx`, `bff/src/modules/network/routes.ts`, `bff/src/core/contract/network.ts`.
- **Legacy dual entry:** Both `S2SInterNetwork` (`/s2s`, `AppContent.tsx:9-19`) and `S2sNew` (`/s2sNew`, `AppContentNew.tsx:9-19`) are active in legacy. `S2sNew` is the newer 5-tab workspace (`InterTransfer`, `IntraTransfer`, `NetworkTransfer`, `History`, `ReversalConsent`).
- **Dead / unimported files in `s2s_module/src`:**
  - Standalone/boilerplate: `App.tsx`, `index.ts`, `index.d.ts`, `i18next.d.ts`, `routesConfig/routesData.js`, `routesConfig/system.js`.
  - Unused components/utils: `components/InvoiceModalComponents/printTxnReceipt.tsx`, `components/pagination.tsx`, `redux/authInterface.ts`, `services/auth/authService.ts`, `shared/components/NoBorderInput.tsx`, `utils/profileValidation.ts`, `utils/useEventListner.tsx`.
  - Partially wired dead modals: `S2SInterNetwork/nodeDetailsTable.tsx:69-73` renders `<InvoiceModal />` with `open` never set true; `S2sNew/components/History/TableComponent.tsx:192-200` has `<InvoiceModal />` with `invoiceModalState` never set true; `components/invoiceModal.tsx:24-72, 161-172` holds hardcoded sample receipt data and an unwired `Print` button.

## A.2 Who Uses It and How It Is Reached

- **Roles & Flags:**
  - `S2SInterNetwork` (`/s2s`): All portal agents unless `agentId` is in `env.REACT_APP_VAPT_RMN` (`ServiceContainer.tsx:510-516`).
  - `S2sNew` (`/s2sNew`): Agents not in `REACT_APP_VAPT_RMN` AND `localStorage.getItem("SAATHITWOSAATHINEW") === "Y"` (`ServiceContainer.tsx:585-600`, `AuthGaurd.tsx:161`).
  - **Rudra today:** Gated by entitlement `serviceCode === "network"`; only `role === "distributor"` sees `SendTransfer` (`NetworkPage.tsx:31-36, 72`), while retailers only see `TransferHistory` (`receivedOnly`) and `Profile → Network credit consent`.
- **Entry Points & Routes:**
  1. Dashboard tile `Saathi To Saathi Inter Network` → `/s2s` (`login_module/src/routesConfig/routesData.js:167-176, 414-417`).
  2. Dashboard tile `Saathi To Saathi New` → `/s2sNew` (`routesData.js:514-517`).

## A.3 Feature Inventory

### A.3.1 Classic S2S (`S2SInterNetwork/s2s.tsx:210-273`, `/s2s`)

- **Layout:** Left card **Saathi To Saathi Inter Network** (displays balance `getNumericValues(balanceAmount)` + `Back` button), Right card **Intra Transfer History**.
- **Step 0 — Select/Search Beneficiary (`getAgentDetailsForm.tsx`, `nodeDetailsTable.tsx`, `NDTableComponent.tsx`):**
  - `Search Filter`: `type="text"`, filters `NodeDetailsTable` across all row values (`nodeDetailsTable.tsx:28-44`).
  - `Beneficiary Number` (`beneficiaryNumber`): `type="number"`, required, `/^[0-9]{10}$/` (`Validation.ts:17-21`), blocks `e,E,+,-,.,ArrowUp,ArrowDown`, blocks leading `0-5`, max 10 digits (`getAgentDetailsForm.tsx:101-121`).
  - `Submit` button → `fetchAgentDetails(mobile)` → advances to Step 1 on `200`.
  - **Table (`NDTableComponent.tsx:121-206`):** Columns `Partner MB` (`mobileNo`), `Details` (`agentName (companyName)`), `Category` (`agentCategory`), `Transfer` button (auto-selects mobile and fetches details). Pagination `[5, 10, 20, 50, 100]` (default 5), no sorting, no CSV export.
- **Step 1 — Payment Form (`paymentForm.tsx`):**
  - Read-only: Agent detail (`agentDetailsList[0]`) + `mobileNumber`.
  - `Amount*`: `type="number"`, required, `/^[0-9]{1,6}$/` (max 6 digits, `> 0`), blocks `e,E,+,-,.,ArrowUp,ArrowDown`, displays amount in words (`withDecimal`).
  - `Remark*`: `type="text"`, required.
  - `Next` (debounced 1000ms) → `fetchServiceFee` + `fetchBalance`. Client-side balance check (`s2sSlice.ts:369-386`): if `UserBalance < txnAmount + fees`, shows Swal `"You have insufficient balance"`.
- **Step 2 — Confirmation & TPIN Modal (`s2sModal.tsx`):**
  - Displays `Agent Detail`, `Transfer Amount`, `Service Fee`, `CGST`, `IGST`, `SGST`.
  - `Enter PIN`: shown only if `localStorage.getItem("ENABLE_TPIN") === "Y"`, `type="password"`, 4 numeric digits, sent as `generateSHA256(pin)`.
  - `Transfer Money` → `fetchFundTransfer` → opens OTP modal on `200`.
- **Step 3 — OTP Modal (`otpModal.tsx`):**
  - `OTP*`: `type="number"`, required 6 digits (`/^[0-9]{6}$/`).
  - `Submit` → `fetchVerifyOtp`. On `200`: updates `UserBalance`, dispatches `BALANCE` event, shows `printSwal(..., "Success!", "success")`, refreshes history & resets `step = 0`. Non-200 shows inline `verifyOtpErrorMsg` or Swal error.
- **History (`s2sHistory.tsx`, `dateComponent.tsx`, `TableComponent.tsx`):**
  - `From Date` / `To Date` (`MM/DD/YYYY`, `minDate`: 6 months ago, `maxDate`: today, `readOnly`, auto-fetches on mount; `fromDate > toDate` disables Submit).
  - Client-side filter input, dynamic `PARAM1..N` columns (`PARAM6` numeric), pagination `[5..100]` (default 5), no sorting, no CSV export.

### A.3.2 New S2S (`S2sNew/index.tsx:72-95`, `/s2sNew`)

On mount calls `fundTransferInitDetailsApi` (`serviceList` tab headers) and renders 5 tabs:

1. **Tab 0 — Inter Transfer (`InterTransfer/index.tsx`, `InterTransferForm.tsx`):**
   - Step 1: `number` (10 digits, leading `6-9`, `numberFormValidation`) → `Submit` → `getUserDetails/GET_AGENT_DETAILS/{number}`.
   - Step 2: Read-only `Agent Name`, `Mobile No`; `amount` (`type="numeric"`, `/^[0-9]{1,6}$/`, `withDecimal` words); `remark` (required, `inputAlphaNumericSpace`, max 30 chars) → `Proceed` → `getServiceFee/INTER_FUND_TRANSFER`.
   - Step 3 (`IntraTransfer/ServiceFeeModal.tsx`): Displays `agentList`, `Transfer Amount`, `displayFeeDetails`, conditional 4-digit TPIN (`txnPinRequired === "Y"`, SHA-256) → `Transfer Money` → `verifyTpin/INTER_FUND_TRANSFER`.
2. **Tab 1 — Intra Transfer (`IntraTransfer/index.tsx`, `TableComponent.tsx`, `DetailsModal.tsx`):**
   - Mount calls `INTRANETWORK` report + `getUserConfigData`.
   - Table: Search input, `ACTION` (`Transfer` button) + `PARAM1..PARAM6`, pagination `[5..100]` (default 5).
   - Clicking `Transfer` → `getUserDetails` → `DetailsModal` (`amount` max 6 digits, `remark` alphanumeric) → client-side `UserBalance` check → `getServiceFee/INTRA_FUND_TRANSFER` → `ServiceFeeModal` (conditional 4-digit TPIN) → `verifyTpin/INTRA_FUND_TRANSFER`.
3. **Tab 2 — Network Transfer (`NetworkTransfer/index.tsx`, `TableComponent.tsx`, `DetailsModal.tsx`, `ReverseTransferMofdal.tsx`):**
   - Mount calls `NEARNETWORK` report + `getUserConfigData`.
   - Table: Search input, `ACTION` (`Transfer` always; `Reverse` only when `PARAM9?.toLowerCase() === "y"`), `PARAM1..PARAM10`, pagination `[5..100]` (default 5).
   - `Transfer`: `getUserDetails` → `DetailsModal` (also shows `Agent Balance`) → `getServiceFee/NETWORK_FUND_TRANSFER` → `NetworkTransfer/ServiceFeeModal` (button `"Next"`, no Cancel button, conditional 4-digit TPIN) → `verifyTpin/NETWORK_FUND_TRANSFER`.
   - `Reverse` (`ReverseTransferMofdal.tsx`): `getUserDetails` → `amount` (6 digits) + `remark` (alphanumeric) → `verifyTpin/REVERSE` directly (TPIN block is commented out in legacy at `L264-305`, sends `txnPin: ""`).
4. **Tab 3 — History (`History/index.tsx`, `DateComponent.tsx`, `TableComponent.tsx`, `totalTableComponent.tsx`):**
   - `Date From` / `Date To` (6 months min, today max) + required `Service Type` select: `INTERTRANSFER` (`RPFT_INWARD`), `INTRATRANSFER` (`INTERINTRA_FT`), `NETWORKTRANSFER` (`CR2NETWORK`), `REVERSALCONSENT` (`R2NETWORK`).
   - Table: Search, `PARAM1..PARAM9`, pagination `[5..100]` (default 5), plus **Summary Table** (`Success`, `Fail`, `Pending` counts & amounts) when `sType !== "REVERSALCONSENT"`.
5. **Tab 4 — Reversal Consent (`ReversalConsent/index.tsx`, `otpModal.tsx`):**
   - Mount calls `getmyparentdetails` → displays `consentMessage` checkbox (checked if `consentFlag === "Y"`).
   - `Next` (disabled if unchecked) → `generateOtpForConsetStatus` → `otpModal.tsx` (`otp` 6 digits, `Regenerate OTP` up to 3 times, SHA-512 hashed) → `verifyOtpForConsentApi` (`POST /rapipayft/consentStatus/REVERSALCONSENT/Y`).

### A.3.3 Legacy API Endpoints (`s2sService.ts`, `s2sNewService.ts`)

- **Classic S2S (`REACT_APP_COMMONS_URL`):** `GET /s2sgatewaycls/s2s/sathiToSathi/getNodeAgentData`, `GET .../getTransferHistory`, `GET /commonApis/getBalance`, `GET .../getAgentData`, `POST .../getServiceFee`, `POST .../fundTransfer`, `POST .../verifyOtp`.
- **S2sNew (`REACT_APP_MONEY_TRANSFER` / `REACT_APP_COMMON_REPORT_URL`):** `GET /rapipayft/fundTransferInitDetails`, `GET /report/{INTRANETWORK|INTERINTRA_FT|RPFT_INWARD|CR2NETWORK|R2NETWORK|NEARNETWORK}`, `GET /rapipayft/getUserDetails/{serviceType}/{number}`, `POST /rapipayft/getServiceFee/{INTER_FUND_TRANSFER|INTRA_FUND_TRANSFER|NETWORK_FUND_TRANSFER}`, `POST /rapipayft/verifyTpin/{type}`, `GET /rapipayft/getmyparentdetails`, `GET /rapipayft/generateOtpForConsetStatus`, `POST /rapipayft/consentStatus/REVERSALCONSENT/Y`, `GET /commonApis/getUserConfigData`.

## A.4 Gap Table vs Rudra

| Area / Step / Field                             | Legacy (`s2s_module`)                                                                                                                                              | Rudra (`apps/network`, `bff/src/modules/network`)                                                                                                       | Severity             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Intra-network vs Near-network tabs & tables** | `S2sNew` has separate `Inter Transfer` (mobile lookup), `Intra Transfer` (`INTRANETWORK` table), and `Network Transfer` (`NEARNETWORK` table with `Agent Balance`) | `apps/network` has `Credit to network` (own members dropdown) and `Inter-network transfer` (mobile/UUID lookup); no `INTRANETWORK`/`NEARNETWORK` tables | **High**             |
| **Reversal flow (`ReverseTransferModal`)**      | `NetworkTransfer` row action `Reverse` (`PARAM9 === "y"`) pulls funds back from consented agent                                                                    | No reversal flow in `apps/network`, BFF, or Core contract                                                                                               | **High**             |
| **Reversal Consent OTP gate**                   | `ReversalConsent` requires SMS OTP (`generateOtpForConsetStatus` → SHA-512 `verifyOtp`) to accept consent                                                          | `NetworkConsent.tsx` (`Profile` page) toggles consent with a single button click (`POST /network/consent`), no OTP                                      | **High**             |
| **History report types & summary bar**          | 4 report types (`RPFT_INWARD`, `INTERINTRA_FT`, `CR2NETWORK`, `R2NETWORK`) + `Success/Fail/Pending` summary bar                                                    | `TransferHistory` filters by `kind` + `direction` only; no summary totals bar                                                                           | **Medium**           |
| **Amount-in-words & integer cap**               | Integer up to 6 digits (`999,999`) with `withDecimal` words display                                                                                                | Decimal `PaymentAmountField` with server limits (standing rule); no words display                                                                       | **Medium**           |
| **Remarks required & mask**                     | Required on `InterTransferForm` (max 30 chars, alphanumeric + space)                                                                                               | Optional on `SendTransfer` (max 140 chars)                                                                                                              | **Medium**           |
| **Printable receipt / invoice**                 | Unused `invoiceModal.tsx` exists in legacy                                                                                                                         | `TransferResult.tsx` shows outcome summary; no printable/WhatsApp receipt                                                                               | **Medium**           |
| **Auth factor on transfer**                     | Classic `/s2s`: 4-digit TPIN + 6-digit SMS OTP; `S2sNew`: 4-digit conditional TPIN                                                                                 | Fresh 6-digit TPIN on every submit (the project rules standing rule)                                                                                    | **Intentional Rule** |
| **Step order & balance check**                  | Client-side `UserBalance` check before fee modal; 2-column classic / 5-tab new                                                                                     | 3-step `StepperForm` (Recipient → Amount → Review & TPIN) with server quote & live balance preview                                                      | **Low**              |
| **Pagination & search**                         | Client-side search + `[5..100]` pagination                                                                                                                         | Cursor pagination (25/page) + `/reports?service=network`                                                                                                | **Low**              |

## A.5 Contract Impact

1. **Reversal flow (`Reverse`):** Add `POST /v1/agents/:id/network/reversals` (or `direction/kind` on `/network/transfers`) in `bff/src/core/contract/network.ts` + simulator + BFF `/network/reversals` (with mandatory 6-digit TPIN per standing rule and consent check).
2. **Reversal Consent OTP:** Add `POST /network/consent/otp` and require `otpRefId` + `otp` on `POST /network/consent` (or TPIN if owner prefers).
3. **Intra/Near-network list with balances:** Extend `networkRecipientSchema` with optional `balance` (paise) and `reversible: z.boolean()` if `NEARNETWORK` table is brought to `apps/network`.

## A.6 Proposed Build Order

- **WP-N1 (Contract + Simulator + BFF):** Add Reversal endpoint + Consent OTP endpoint + `balance`/`reversible` fields on network members (`bff/src/core/contract/network.ts`, `simulator`, `bff/src/modules/network/routes.ts`).
- **WP-N2 (Web `apps/network` & `apps/dashboard/NetworkConsent.tsx`):** Depends on WP-N1. Add `Reverse` action & modal/stepper, add Consent OTP step, add summary bar + required remarks option + amount-in-words.

## A.7 Owner Questions

1. **Reversal (`ReverseTransferModal`)**: Legacy allows pulling funds back from consented network agents (with TPIN commented out in legacy). Should Rudra add Reversal with mandatory 6-digit TPIN? **Recommendation:** Follow legacy (add Reversal, with mandatory 6-digit TPIN per standing rule).
2. **Reversal Consent OTP**: Legacy gates reversal consent with SMS OTP (3 resends); Rudra uses a 1-click toggle. **Recommendation:** Follow legacy (require SMS OTP to accept reversal consent).
3. **Classic `/s2s` SMS OTP vs `S2sNew` TPIN**: **Recommendation:** Keep Rudra's 6-digit TPIN on every submit (standing rule) and do not re-introduce SMS OTP on transfer.

---

# Part B: Credit-to-Network (`credit2Network_module` → `apps/network`)

## B.1 Mapping & Dead Files

- **Rudra target:** `apps/network` (`NetworkPage.tsx` `Credit to network` tab, `SendTransfer.tsx` with `kind="credit"`, `TransferHistory.tsx`).
- **Dead / unimported files in `credit2Network_module/src`:** `App.tsx`, `index.ts`, `index.d.ts`, `i18next.d.ts`, `Images/index.ts`, `components/invoiceModal.tsx`, all 6 files in `components/InvoiceModalComponents/`, `components/pagination.tsx`, `redux/authInterface.ts`, `routesConfig/routesData.js`, `routesConfig/system.js`, `services/auth/authService.ts`, `services/bbps/bbpsService.ts` (leftover BBPS service), `utils/profileValidation.ts`, `utils/useWindowDimensions.ts`.

## B.2 Who Uses It and How It Is Reached

- **Roles & Flags:** Hidden from `Retailer` (`sessionStorage.getItem("category") !== "Retailer"`) and `REACT_APP_VAPT_RMN` (`ServiceContainer.tsx:502-508, 578-584`).
- **Rudra today:** `apps/network` allows `role === "distributor"` to send `credit` transfers; retailers only see received history.
- **Route:** Dashboard tile `Credit To Network` → `/creditToNetwork` (`login_module/src/routesConfig/routesData.js:75-83, 506-509`).

## B.3 Feature Inventory (`S2SInterNetwork/c2n.tsx`)

- **Two-column layout:**
  - **Left Card (`NetworkCreditTable.tsx`):** Subtitle `My Balance Rs <balanceAmount>`. Search `TextField` filters all columns. Columns:
    1. `Agent Details` (`${agentName} (${companyName})` + green `<FcApproval />` if `consentStatus == "Y"`).
    2. `Mobile Number` (`mobileNo`).
    3. `Agent Balance` (`getNumericValues(agentBalance)`, default `"0.00"`).
    4. Actions: `Transfer` (always) and `Reverse` (only if `consentStatus == "Y"`, `NetworkCreditTable.tsx:327-338`).
    - Pagination `[5, 10, 20, 50, 100]` (default 5), custom First/Prev/Next/Last buttons, no sorting.
  - **Transfer / Reverse Modal (`c2nModal.tsx`):**
    - Read-only summary: `Agent Detail`, `Mobile No`, `Agent Balance`.
    - `amount*`: `type="number"`, required, `/^[0-9]{1,6}$/` (max 6 digits), blocks `e,E,+,-,.,ArrowUp,ArrowDown`, shows amount in words (`withDecimal`).
    - `pin*`: shown **only** on `actionType === "transfer" && ENABLE_TPIN == "Y"`; `type="password"`, 4 digits, sent **plaintext** as `txnPin` (defaults to `"0000"` when hidden/reverse).
    - `remarks`: multiline `text`, required on `"transfer"`, optional on `"reverse"`, strips `/[^A-Za-z0-9 ]/g`.
    - Submit (debounced 1000ms) → `POST /crnf/fundTransfer` (`C2C_FUND_TRANSFER`) or `POST /crnf/fundReverse` (`C2C_FUND_REVERSE`).
    - Outcome (`c2nSlice.ts:250-303`): `status === "0"` shows `CustomSwalModal` (`Success!`, `${agentId}-->${agentNumber}` or reverse) and refreshes balance/node/history; `status === "1"` shows `Error!`. No OTP, no receipt modal.
  - **Right Card (`c2nHistory.tsx`, `dateComponent.tsx`, `SortTable.tsx`):**
    - `Date From` / `Date To` (`MM/DD/YYYY`, min 6 months ago, future disabled, auto-fetches on mount).
    - Filter `TextField` + **CSV Export** (`CSVLink` → `Network Credit History.csv` with headers `Transaction ID, Date, Transaction Details, Debit Amount, Credit Amount`).
    - Sortable table (`TableSortLabel`, default `createdOn` `desc`): `requestID`, `createdOn` (`d-MMM-yy h:mm:ss aa`), `sysRemarks`, `debitAmount`, `creditAmount`. Rows coloured `#58348c` (purple) for debit vs `#d42989` (pink) for credit. Pagination `[5..100]` (default 5).
- **Legacy API Endpoints (`c2nService.ts:11-61`):** `POST ${REACT_APP_WEBAPI_URL}/CommonAPI/getNodeDetails`, `POST .../reports/c2cFTHistory`, `GET ${REACT_APP_COMMONS_URL}/commonApis/getBalance`, `POST ${REACT_APP_BASE_URL}/crnf/fundTransfer`, `POST .../crnf/fundReverse`.

## B.4 Gap Table vs Rudra

| Area / Step / Field                     | Legacy (`credit2Network_module`)                                                                                       | Rudra (`apps/network` `credit` tab)                                                                      | Severity             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------- |
| **Reverse Money (`fundReverse`)**       | `Reverse` button on consented nodes (`consentStatus == "Y"`) opens `C2NModal` to pull funds back                       | Not implemented in `apps/network` or Core contract                                                       | **High**             |
| **Node table with Agent Balance**       | Left panel shows searchable table of all nodes with live `Agent Balance` + consent icon + `Transfer`/`Reverse` buttons | `SearchSelect` dropdown (`listNetworkMembers`) shows name, mobile, status/consent, **no member balance** | **Medium**           |
| **Fee quote step**                      | Direct submit (no separate quote step)                                                                                 | `StepperForm` calls `POST /network/quote` before `POST /network/transfers`                               | **Medium**           |
| **CSV export & Debit/Credit columns**   | Right-hand history card has `CSVLink` export (`Debit Amount` / `Credit Amount` columns)                                | `TransferHistory` has no CSV export (must open `/reports?service=network`)                               | **Medium**           |
| **6-digit TPIN vs 4-digit conditional** | 4-digit plaintext TPIN only on `transfer` when `ENABLE_TPIN == "Y"`                                                    | Mandatory 6-digit TPIN on every submit (standing rule)                                                   | **Intentional Rule** |
| **Amount-in-words & layout**            | 2-column layout; 6-digit integer cap with words display                                                                | `StepperForm` + below-form history; decimal `PaymentAmountField` with server limits                      | **Low**              |
| **Table sorting & paging**              | Client-side sort + `[5..100]` paging                                                                                   | Cursor paging (25/page)                                                                                  | **Low**              |

## B.5 Contract Impact & Build Order

- Shares **WP-N1 / WP-N2** with Part A: add `POST /v1/agents/:id/network/reversals`, add `balance` to `networkRecipientSchema`, and add CSV export or `Debit`/`Credit` columns in `TransferHistory`.

## B.6 Owner Questions

1. **Member Balance Visibility**: Should distributors see each sub-agent's current wallet balance in `Credit to network` (as in legacy `NetworkCreditTable`)? **Recommendation:** Follow legacy (include `balance` in `listNetworkMembers` for distributors).
2. **Reverse Money (`C2C_FUND_REVERSE`)**: Same as Part A Q1 — **Recommendation:** Follow legacy (add Reverse with mandatory 6-digit TPIN).

---

# Part C: Cash Collection (`cc_module` → `apps/cms`)

## C.1 Mapping & Dead Files

- **Rudra target:** `apps/cms` (`CmsPage.tsx`, `Collect.tsx`, `CmsReports.tsx`, `PaymentResult.tsx`), `bff/src/modules/cms/routes.ts`, `bff/src/core/contract/cms.ts`.
- **Dead / unimported files in `cc_module/src`:**
  - `routesConfig/routesData.js`, `routesConfig/system.js`, `utils/Validation.ts` (copied login/kyc schemas), `utils/profileValidation.ts`, `utils/helperFunctions.ts`, `utils/useWindowDimensions.ts`.
  - Dead code inside active files: `cmsTransactionContent.tsx:18-127` (`if (false)` 3-step Cash Drop form); `ccSlice.ts:20-27` (`getDocumentTypeApi` never dispatched); unused `open`/`handleOpen` in `txnHistoryTable.tsx:74-82` and `zupeeTxnHistoryTable.tsx:68-76`; duplicate `InvoiceModal.tsx` (`components/InvoiceModal.tsx` vs `zupeeCms/zupeeFormComponents/InvoiceModal.tsx`).

## C.2 Who Uses It and How It Is Reached

- **Roles & Flags:**
  - Dashboard tile `Cash Collection` → `/cashCollection` (or `/cashCollection?comp=zupee`), gated by `CMS === "Y"` or `ZUPEECMS === "Y"` (`ServiceContainer.tsx`, `AuthGaurd.tsx`).
  - Inside `CashCollection.tsx:28-60`:
    - `BCTRANSACTION` ("Airtel CMS"): always `"Y"`
    - `BCLIMIT` ("Cash Pickup/Drop"): always `"Y"`
    - `FINGPAY` ("FingPay CMS"): `sessionStorage.getItem("ICICI_ONBOARD_STATUS") == "Y"`
    - `ZUPEECMS` ("Zupee CMS"): `sessionStorage.getItem("ZUPEECMS") === "Y"`
    - `TXNHISTORY` ("Transfer History"): always `"Y"`
- **Rudra today:** Gated by entitlement `serviceCode === "cms"` (`CmsPage.tsx:26-30`); 2 tabs (`Collect` | `Today`, plus link to `/reports?service=cms`).

## C.3 Feature Inventory (`CashCollection.tsx`)

1. **Tab 1 — Airtel CMS (`BCTRANSACTION`):**
   - Default view: `TransactionHistory` (`txnHistoryDateComponent.tsx` + `txnHistoryTable.tsx`) auto-loads `CMSNW_DEPOSITE` report (date pickers `minDate`: today - 181 days, `maxDate`: today, `readOnly`, `fromDate <= toDate`), client-side search, `ACTION` (**Invoice** button → `getTxnSlip(CMS_DEPOSITE)` → `InvoiceModal.tsx`), dynamic `PARAM1..N` columns, `TablePagination` `[5..100]` (bug: `.slice` missing in `txnHistoryTable.tsx:174-175`).
   - Header button **Initiate Transaction** → `GET /cmsWebPlugin/getCmsRedirectionUrl` → switches to `CmsTransaction` rendering `<iframe src={iframUrl} height="600px" />` with **Transfer History** and **New Request** buttons.
2. **Tab 2 — Cash Pickup/Drop (`BCLIMIT`, `cashManagementDetailsContent.tsx`):**
   - **Step 0:** `Employee ID*` (`type="number"`, blocks `e,E,+,-,.,Arrows`, max 7 digits). Auto-calls `GET /cmsDeposition/getEmployeeDetails/{id}` at 7 digits. Shows Swal on `400`.
   - **Step 1:** Read-only `Employee Name`, `Branch Name`, `Hub Location`, `State`, `Employee Mobile Number`. `Amount` (`type="text"`, digits only, no leading `0`, max 8 digits, live `inWords` helper). **Back** resets to Step 0; **Proceed** → `POST /cmsDeposition/generateOtp` → Step 2 on `200`.
   - **Step 2:** `Enter OTP` (`type="password"`, digits only, max 6). **Submit** → `POST /cmsDeposition/verifyOtp`. `400` retries up to **3 attempts** (`OtpAttemps >= 3` resets to Step 0); `401` resets to Step 0.
3. **Tab 3 — FingPay CMS (`FINGPAY`, `Fingpay.tsx`):**
   - Calls `GET /fingPayCms/getSession`, AES-ECB-PKCS7 encrypts session/merchant/location payload with `saltData`, and embeds `https://fpcorp.tapits.in/UberCMSBC/#/login?data=...&skey=...` in an `<iframe>` (`height="500"`).
4. **Tab 4 — Zupee CMS (`ZUPEECMS`, `zupeeCmsForm.tsx`, `zupeeTpinModal.tsx`, `zupeeTxnHistory.tsx`):**
   - Left: `Zupee Registered Mobile Number` (10 digits, leading `6-9`), `Amount` (integer `1` to `localStorage.getItem("zupee_wallet_cms") || "1000"`, max 5 digits). `Submit` → `GET /zupeeCms/getServiceFee` → opens `ZupeeTpinModal`.
   - `ZupeeTpinModal`: Shows `Operator` (`Zupee`), `Mobile No.`, `displayFeeDetails`, `debit amount` (bold), and `Enter TPIN*` (4 digits, shown when `txnPinRequired === "Y"`, SHA-256 hashed). `Submit` → `POST /zupeeCms/transaction`. `200` opens Zupee `InvoiceModal`; `251` shows inline TPIN error.
   - Right: `ZupeeTxnHistory` auto-loads `CMS_ZUPEE` report (181-day lookback, search, `Invoice` button, properly sliced `[5..100]` pagination).
5. **Tab 5 — Transfer History (`TXNHISTORY`, `cmsTxnHistoryDateComponent.tsx`, `cmsTxnHistoryTable.tsx`):**
   - Date pickers (181-day lookback) + required Service `<select>` (`CMS1HIS` "CMS 1" [`CMS01`], `CMS2HIS` "Airtel CMS" [`CMS02`], `CMS3HIS` "Cash Pickup/Drop" [`CMS03`], `CMS4HIS` "Fingpay CMS" [`CMS04`], `CMS5HIS` "Zupee CMS" [`ZUPEECMS`]).
   - Table: `ACTION` (**Invoice** button → `getTxnSlip`) + dynamic `PARAM1..N`, pagination `[5..100]` (bug: `.slice` missing), no sort/CSV.
6. **Invoice Modals (`components/InvoiceModal.tsx`, `zupeeFormComponents/InvoiceModal.tsx`):**
   - Both display `line1..line14` / `slipdata` with status colours, **Print** (popup `window.print()`), **Close**, and **WhatsApp Share** (`web.whatsapp.com/send`). No file download.

## C.4 Gap Table vs Rudra

| Area / Step / Field                                                       | Legacy (`cc_module`)                                                                               | Rudra (`apps/cms`, `bff/src/modules/cms`)                                                                                                 | Severity                               |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| **Provider-specific flows (Airtel iframe, FingPay iframe, Zupee direct)** | 3 separate provider UXs (Airtel redirection iframe, FingPay AES iframe, Zupee mobile+amount+TPIN)  | Single generic biller flow (`listCmsBillers` → `fetchCmsReference` → `quoteCmsPayment` → `payCms`); no iframe providers or Zupee shortcut | **High**                               |
| **Cash Pickup / Drop (Employee Deposition)**                              | 3-step Employee ID (7-digit auto-lookup) → Amount (8-digit + words) → 6-digit SMS OTP (3 attempts) | No employee lookup or OTP-verified cash deposition flow                                                                                   | **High**                               |
| **Multi-provider CMS Transfer History (`CMS1HIS`–`CMS5HIS`)**             | Dedicated `TXNHISTORY` tab with per-provider dropdown + `txnSlip` modal                            | `Today` tab + `/reports?service=cms` lists generic `cmsPaymentSchema` rows only                                                           | **High**                               |
| **Invoice Print & WhatsApp Share**                                        | Popup **Print** + **WhatsApp Share** on every CMS invoice                                          | `PaymentResult.tsx` shows details & links to `/reports`; no WhatsApp share or dedicated print layout                                      | **Medium**                             |
| **History Date Range & Search**                                           | 181-day lookback + inline search on CMS tabs                                                       | `Today` tab is today-only; `/reports?service=cms` capped at 90 days                                                                       | **Medium**                             |
| **Zupee mobile/amount validation & TPIN**                                 | `[6-9]` 10-digit mobile, `1..zupee_wallet_cms` cap, 4-digit conditional TPIN                       | Generic biller field formats + server limits + mandatory 6-digit TPIN (standing rule)                                                     | **Intentional Rule** (for TPIN/limits) |
| **Step layout & amount-in-words**                                         | Separate tabs; `inWords` on Cash Pickup/Drop                                                       | `StepperForm` in `Collect.tsx` without amount-in-words                                                                                    | **Low**                                |
| **Pagination slicing**                                                    | `txnHistoryTable` & `cmsTxnHistoryTable` missing `.slice()`                                        | Cursor-based pagination cleanly implemented                                                                                               | **Low**                                |

## C.5 Contract Impact

1. **If Airtel/FingPay external iframe integrations are kept vs native biller API:** If native biller API (`cmsBillerSchema`) replaces iframes (recommended for Rudra architecture), no iframe endpoints needed; if iframes are kept, add `POST /cms/sessions/:provider` returning `{ url }`.
2. **Cash Pickup / Drop:** Add `GET /v1/agents/:id/cms/employees/:code`, `POST .../cms/deposition/otp`, `POST .../cms/deposition/verify` (plus TPIN per standing rule) to `bff/src/core/contract/cms.ts` and simulator.
3. **Invoice Print / Share:** Reuse `apps/upi` WhatsApp share pattern + print stylesheet in `PaymentResult.tsx` / `InvoiceDialog`.

## C.6 Proposed Build Order

- **WP-C1 (Contract + Simulator + BFF):** Decide Owner Questions C1–C2; if Cash Pickup/Drop is kept, add employee lookup + deposition OTP endpoints to Core contract, simulator, and `bff/src/modules/cms/routes.ts`.
- **WP-C2 (Web `apps/cms`):** Depends on WP-C1. Add Cash Pickup/Drop tab/flow (if approved), add Zupee-style direct biller preset if needed, and add Print + WhatsApp Share to `PaymentResult.tsx`.

## C.7 Owner Questions

1. **Airtel CMS & FingPay CMS Iframes**: Legacy embeds third-party iframes (`cmsWebPlugin`, `fpcorp.tapits.in`). Rudra `apps/cms` uses a unified native `biller` API (`fetch` → `quote` → `pay` + TPIN). **Recommendation:** Keep Rudra's unified native biller API (add Airtel/FingPay/Zupee as billers in `listCmsBillers` instead of embedding third-party iframes).
2. **Cash Pickup / Drop (`BCLIMIT`)**: Legacy has a dedicated 7-digit Employee ID + SMS OTP deposition flow. **Recommendation:** Follow legacy (add Cash Pickup/Drop as a tab or biller mode in `apps/cms` with TPIN + Employee OTP).

---

# Part D: Dashboard, Profile, KYC, Reports, Sub-agents, Devices, Support (`dashboard_module` → `apps/dashboard` + `apps/shell/support`)

## D.1 Mapping & Dead Files

- **Rudra targets:**
  - `apps/dashboard/src/*`: `DashboardPage.tsx` (Home), `ReportsPage.tsx`, `StatementPage.tsx`, `RefundsPage.tsx`, `CommissionPage.tsx`, `ProfilePage.tsx`, `ProfileDetailsPage.tsx`, `IibfPage.tsx`, `ReferralsPage.tsx`, `ProfileTermsPage.tsx`, `ProfilePrintPage.tsx`, `SecurityPage.tsx`, `ChangePasswordPage.tsx`, `ChangePinPage.tsx`, `ChangeTpinPage.tsx`, `KycPage.tsx` (`KycFlow.tsx`, `KycPartners.tsx`, `KycRecord.tsx`), `SubagentsPage.tsx` (`SubagentCreate.tsx`, `SubagentDetail.tsx`), `DevicesPage.tsx` (`DevicesBooking.tsx`, `DevicesOrders.tsx`), `DownloadsPage.tsx`.
  - `apps/shell/src/*`: `Layout.tsx`, `DesktopNavigation.tsx`, `MobileNavigation.tsx`, `Notifications.tsx`, `support/SupportPage.tsx`, `support/LegalPage.tsx`, `support/SupportFooter.tsx`.
- **Dead / unimported / mock files in `dashboard_module/src` (32 dead files):**
  - Entry/shell/utils: `App.tsx`, `index.ts`, `utils/useProfiler.tsx`.
  - Obsolete report shells: `dynaminReports/index copy.tsx`, `dynamicReports/{index,RenderComponent}.tsx`, `topBodyComponents/Pagination.tsx`, `dynaminReports/Charges/2FACharges/FACharges.tsx`, `dynaminReports/Pending&Refund/PendingReport/pendingReports.tsx`, `dynaminReports/shared/{invoiceModal,printTxnReceipt}.tsx`, `myCommission/monthlyCommission.tsx`.
  - 10 obsolete `comissionsEarned/` sub-screens (replaced by `DynamicRenderedReport`): `aepsMatmTransaction`, `allServices`, `bcFundTransfer`, `dthRecharge`, `indonepalFundTransfer`, `kycRefferals`, `mposTransaction`, `reachageBillPayment`, `referralsEarnings`, `walletFundTransfer`.
  - Obsolete credit sub-screens: `credit/creditRequestReport.tsx`, `credit/lien.tsx`, `credit/taxReport.tsx`.
  - Unused profile/registration/NYE/email: `covidLetter.tsx`, `bankSettlementData.ts`, `deviceRegistrationModal.tsx`, `pincodeModal.tsx`, `emailVerfication.tsx` (typo), `nye/.../paymentSuccess.tsx`, `nye/.../nyeSuccessPayment.tsx`.
  - Exposed mock-data screens (still wired in `webpack.config.js` but superseded): `Transactions.tsx`, `usageAccountSummary.tsx`, `creditRequest.tsx`.

## D.2 Who Uses It and How It Is Reached

- **Shell Frame (`Navbar`, `menuItemDropdown`, `ServiceContainer`):**
  - `Navbar` (`navbar.tsx:180-255`): Logo → `/dashboard`, 6-language selector (`i18nextLng`), category badge, live balance (`BALANCE` event), `MenuItemDropdown` (hidden for `REACT_APP_VAPT_RMN` / single-page mode), `UserMenu` (Logout + portal version/date).
  - `MenuItemDropdown` (`menuItemDropdown.tsx:49-116`): `My Profile` (`/newProfile`), `Manage Subagents` (`/manageSubagents`), `Credit Bank Details` (`/creditBankDetails`), `Registration` (`/registration?component=yesbank`), `Login Details` (`/loginDetails`), `My Commission Plan` (`/myCommisionPlan`, mobile-only), `Downloads` (`/downloadServices`), `Device Booking` (`/deviceBooking`), `Bank Settlement` (`/addNewBankSettlement`), `MATM Registration` (`/registration?component=device`).
  - `ServiceContainer` (`ServiceContainer.tsx:535-843`): Renders 30+ service tiles gated by `NEW_COMMON_SERVICE`, `COMMON_SERVICE`, `COMMON_SERVICE_NEW`, `NEW_SERVICE_STATUS`, `payoutJson`, `REACT_APP_VAPT_RMN`.
  - `MarqueeFooter` (`MarqueeFooter.tsx`) + Telegram `Feedback` FAB (`Feedback.tsx`) + `SaathiDetails` RM card/FAB (`SaathiDetails.tsx`, when `MYSAATHI === "Y"`).

## D.3 Feature Inventory (Excluding PG, Settlement, Credit Request, Bills, Money)

1. **Home / Dashboard (`Dashboard/index.tsx`, `topBody/TopBody.tsx`, `reports/Reports.tsx`):**
   - Post-login gates: `OBKYCSTATUS` → `<ReKyc />` blocking modal; `Tnc === "Y"` → `<MuiModal />` T&C accept/logout; `AIRTEL_DASHBOARD_POPUP === "Y"` → `<AirtelDialogBox />`; auto-redirects if `YESBANKREGISTRATIONKYC === "N"`, `EKYCICICI === "Y"`, or `MATM_CHECK === "N"`; prod geolocation check (`geoLocationData !== "INDIA"`).
   - `TopBody`: 6 KPI cards with Show/Hide toggle (`Closing Balance`, `Loading`, `Usage`, `My Commission`, `Lien Amount` [Retailer] / `My Network` [Non-Retailer], `Pending & Refund`).
   - `AepsSuccessRate`: polls `GET /report/aepsMetricsSummary/.../api/aeps/current` every 60s.
   - `EmailVerification` (`emailVerificationContent.tsx`): triggered when `EMAILVERIFIED === "N" && emailStatus === "Y"`; fields `email`, `workAddress`, `pincode` (6-digit lookup), `state`, `district`, `city`, draggable `MapMarker`, Resend Email.
   - `AadharSeeding`: info dialog linking to `myaadhaar.uidai.gov.in`.
   - `Insurance` redirects: `GIBL` (`RapInsurance/apiLogin`), `InsuranceDekho` (`getRedirectionInsuranceUrl`), `Zopper` (iframe with Refresh/Back).
2. **My Profile (`myProfile/profile.tsx` — 13 sidebar tabs):**
   - `myDetails` (`GET /commonApis/myProfileData`), `iibcCertificate` (`getbcDocument`, `uploadIibfDocument`), `changePassword` (`oldPassword`, `newPassword` min 8 + complexity, `confirmPassword` → `POST /auth/changePassword`), `transactionPin` (`otp` 6-digit, `isEnableTxnPin` toggle, 4-digit `tpin` + `confirmTpin` → `enableDisableTxnPin` + `verifyOtp/ENABLE_TXN_PIN`), `changePin` (`oldPin`, `newPin`, `confirmPin` 6-digit → `POST /auth/changeLpin`), `serviceId`, `certificate`, `exemptionLetter`, `yesBankCertificate`, `networkContent` (`agentConsentDetails`, `initiateAgentConsent`, `verifyAgentConsent`), `termsAndCondition`, `enableDisableOtp` (`POST /user-profile/updateTwoWaySec`), `uploadDownloadForm` (`POST /commonApis/uploadForm`).
3. **KYC (`eKyc/`, `reKyc/`, `addPartnerKyc/`):**
   - `eKyc` (ICICI): OTP (`sendOtp`, `validateOtp`, `resendOtp`) → 12-digit Verhoeff Aadhaar + finger select + consent → `submitBiometric`.
   - `reKyc`: Blocking modal prompting mobile app download + Logout.
   - `pendingAgentKYC`: Searchable/paginated table (5/page) of pending partner KYCs (`POST /kyc/PendingKycList`) → `GET /userregistration/kyc`.
4. **Registration (`registration/registration.tsx`):**
   - Tabs: `YesBank` (`gender`, `shopName`), `IRCTC` (`device`, `plan`, Luhn-checked `imei` or `macaddress`, `irctcForm` PDF, `shopAdProf` PDF), `Device/MATM` (`bluetoothId`, `pincode`, `deviceMakeModal`, `address`, `landmark`, `city`, `deviceNo`, `account`, `bank`, `accountHolder`, `ifsc`, `image`, `tandc`), plus dynamic tabs (`AirtelRegistration`).
5. **Login Details (`loginDetails.tsx`) & Downloads (`download.tsx`) & Commission Plan (`MyCommisionPlan.tsx`):**
   - `loginDetails`: `GET /auth/getLoginDetails`, `GET /auth/logoutAll`.
   - `Downloads`: Dynamic categories (`GetDownloadServices`, `GetDownloadServicesList`), inline preview or download.
   - `MyCommisionPlan`: 2 tabs (`Commission` | `Service Fee`) → `POST /reports/agentCommissionPlan`.
6. **Reports (`dynaminReports/`, `transactionLedgerReport.tsx`, `comissionsEarned/`, `creditReport/`, `lienHistoryReport.tsx`, `myCommission.tsx`):**
   - `ReportsComponent` (`dynaminReports`): Dynamic sidebar from `NODE_HEADER` + `Search By Mobile` (30-day max), `Search By Account` (30-day max), `Refund Transaction` (OTP claim), `Re-initiate BC Transaction`, `Full KYC DMT Refund`. Standard reports: 181-day date range, live search, sorting, `[10, 20, 50, 100, all]` paging, Summary bar, CSV export, Invoice modal.
   - `TransactionMaster` (Ledger): 30-day max range, Opening/CR/DR/Closing totals, CSV export.
   - `CreditReport`: 7 tabs (`Network Transfer`, `Lien`, `Network Balance`, `Network Credit Summary`, `Credit Request Report`, `Tax Report`, `Account Summary`).
7. **Sub-agents / Network (`manageFos.tsx`, `myNetwork.tsx`, `nye.tsx`):**
   - `ManageSubagents`: `CreateFos` (`firstName`, `lastName`, `mobileNo`, `address`, `state`, `pincode` → `POST /manageFos/createFos`), `MyFos` (list, status toggle, service permissions modal).
   - `MyNetwork`: Searchable/sortable/paginated table (`Partner Mobile`, `Detail`, `Type`, `Agent Balance`, CSV export) + `MyNetworkDetails` drill-down (Ledger, Commission, Tax Report, Plan Config, Service Setting).
   - `NYE` (`nye.tsx`): 3 tabs (PPI Card/Wallet Activation, Cash Loading, `PPICASHLOAD` History).
8. **Devices (`deviceBooking/`):**
   - 3 tabs: `MatmBooking`, `MatmSubscription`, `DispatchNdelivery` (`tpin`, `number` 10-digit mobile, `shippingDetails`, `quantity <= purchasedQuantity` + dispatch history).
9. **Support (`raiseTicket/`):**
   - `ViewRaiseTicket`: `Service Type` select + `Transaction ID` → `POST /raiseTicket/getDetails` → `POST /UpdateRaisedTickets/updateRaisedTickets`.
   - `ViewPendingTickets`: Date range (6 months) → `getAllRaisedTickets` table → `PendingTicketDetails` + `RemarksHistory` (`getMyRaisedTickets`).
10. **Credit Bank Details / Whitelist / Axis CDM / Challans (`creditBankDetails/`):**
    - `BankDetails`, `AxisBankDetails` (`getAxisCdmLocation`), `Whitelist` (`WhitelistForm` with penny-drop + document upload, `WhitelistAccounts` table with delete), `PnbChallan`, `IndianBankChallan`.

## D.4 Gap Table vs Rudra

| Area / Feature                                                             | Legacy (`dashboard_module`)                                                                | Rudra (`apps/dashboard`, `apps/shell/support`)                                                                          | Severity             |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Registration module (`YesBank`, `MATM`, `IRCTC`, `Airtel`)**             | Multi-tab `/registration` with login auto-redirect gates                                   | No equivalent in `apps/dashboard`                                                                                       | **High**             |
| **NYE PPI Activation & Cash Loading**                                      | 3-tab `/nye` module                                                                        | No equivalent in Rudra                                                                                                  | **High**             |
| **Device Subscriptions & Dispatch-to-Subagent**                            | 3 tabs (`Booking`, `Subscription`, `DispatchNdelivery` with TPIN + mobile + qty)           | `DevicesPage.tsx` has Booking + Orders only; no Subscription or Dispatch-to-Subagent                                    | **High**             |
| **Report Operations (`getRefund` OTP, `reinitTransaction`, `fullKycDmt`)** | Operational refund/re-init flows inside `ReportsComponent`                                 | `ReportsPage.tsx` & `RefundsPage.tsx` are read-only (noted as not planned in the project rules)                         | **High**             |
| **Support Ticket Lookup by Service + Txn ID & Remarks Thread**             | `Service Type` + `Transaction ID` lookup + `RemarksHistory`                                | `SupportPage.tsx` has free-text `Subject` + `Description` only (pre-filled via `/reports` query param)                  | **High**             |
| **Axis CDM Locator, Bank Challans (`PNB`/`Indian`), Whitelist**            | Dedicated `/creditBankDetails` tabs + challan routes                                       | No Axis CDM, no PNB/Indian Bank challans, no Whitelist tab                                                              | **High**             |
| **My Network Sub-agent Drill-down**                                        | `MyNetworkDetails` (sub-agent Ledger, Commission, Tax, Plan, Services)                     | `SubagentDetail.tsx` has profile, status toggle, and service toggles/limits only                                        | **Medium**           |
| **Email Verification + Map Pin on Address Update**                         | Blocking dialog (`EMAILVERIFIED === "N"`) with resend + Google Map draggable pin           | `ProfileDetailsPage.tsx` edits email/address/PIN code; no email OTP/link verification or map pin                        | **Medium**           |
| **Profile Certificates & Letters**                                         | ID Card, Agent Certificate, TDS Exemption Letter, YesBank Certificate, AEPS Challan upload | `ProfilePage` has IIBF Certificate & Print Profile; missing ID Card, Agent/YesBank certs, TDS Exemption, Challan upload | **Medium**           |
| **Enable/Disable 2FA & TPIN**                                              | Toggle 2FA OTP and enable/disable 4-digit TPIN                                             | Mandatory 2FA & 6-digit TPIN (the project rules standing rule)                                                          | **Intentional Rule** |
| **MySaathi RM Card, Jitsi Video Meeting, Telegram FAB**                    | Draggable RM card + Jitsi video modal + Telegram link                                      | Static `ContactChannels` on `SupportPage.tsx`                                                                           | **Medium**           |
| **Home KPI Cards (`TopBody`), AEPS Success Rate, `MarqueeFooter`**         | 6-card `TopBody` summary + live AEPS bank failure widget + bottom marquee                  | Wallet balance + 7-day volume chart + Service Mix + Notices panel/bell                                                  | **Medium**           |
| **Tax Report & Lien History & Commission Plan Split**                      | Dedicated `TaxReport`, `LienHistory`, and `Commission` vs `Service Fee` tabs               | `CommissionPage` (Earnings + Plan) & `StatementPage`; no Tax Report or Lien History                                     | **Medium**           |
| **T&C Acceptance Gate on Dashboard**                                       | `MuiModal` T&C gate on dashboard mount (`Tnc === "Y"`)                                     | Listed under "Next" in the project rules Legacy-gap features                                                            | **Low**              |
| **Language Switcher (6 langs vs EN/HI)**                                   | 6 languages (`en`, `hi`, `ta`, `tu`, `ml`, `kd`)                                           | EN + HI (the project rules standing rule)                                                                               | **Intentional Rule** |
| **Report Range (181d vs 90d), Client Sort & Summary Bar**                  | 181-day range + summary totals                                                             | 90-day server-driven paging + per-row Invoice                                                                           | **Low**              |
| **Portal Version / Deploy Date in User Menu**                              | Shown in `userMenu.tsx`                                                                    | Not shown in shell user menu                                                                                            | **Low**              |

## D.5 Contract Impact & Build Order

- **Contract Impact:**
  - `devices.ts`: add `listDeviceSubscriptions` and `dispatchDeviceToSubagent` if Dispatch/Subscription tabs are kept.
  - `support`: add `GET /support/transactions/:service/:id` lookup and `POST /support/tickets/:id/replies` for remarks thread.
  - `subagents.ts`: add `GET /subagents/:id/ledger` and `commission` if sub-agent drill-down is kept.
  - `profile`: add email verification OTP/link + certificate download endpoints (`agent-certificate`, `tds-exemption`, `service-id`).
- **Build Order:**
  - **WP-D1 (Support & Profile Gaps):** Add transaction lookup + remarks thread in `bff/src/modules/support` & `SupportPage.tsx`; add email verification & missing certificates in `bff/src/modules/profile` & `ProfilePage.tsx`.
  - **WP-D2 (Devices & Sub-agents):** Add device dispatch-to-subagent & subscriptions (`apps/dashboard/DevicesPage.tsx`), and sub-agent ledger/commission drill-down (`SubagentDetail.tsx`).
  - **WP-D3 (Dashboard Widgets & Reports):** Add `TopBody`-style summary KPIs, AEPS live bank status widget, Tax/Lien report views, and T&C first-login gate.
  - **WP-D4 (Optional / Legacy-specific):** Registration (`YesBank`/`MATM`/`IRCTC`), `NYE`, Axis CDM / Bank Challans (pending owner decision).

## D.6 Owner Questions

1. **Registration (`YesBank`, `MATM`, `IRCTC`), `NYE`, & Bank Challans (`PNB`/`Indian`)**: These are partner-specific legacy onboarding/PPI flows. Should Rudra build them in `apps/dashboard` or handle them in the new Onboarding SDK / partner portals? **Recommendation:** Drop `NYE` and legacy `YesBank`/`Airtel` registration tabs (superseded by P7/P8 KYC & Onboarding SDK); confirm whether `IRCTC` / `Axis CDM` / `Bank Challans` are still needed.
2. **Device Dispatch to Sub-agents & Subscriptions (`deviceBooking`)**: **Recommendation:** Follow legacy (add Subscription status & Dispatch-to-subagent tabs to `apps/dashboard/DevicesPage.tsx`).
3. **Operational Report Actions (`getRefund` OTP, `reinitTransaction`, `fullKycDmt`)**: the project rules currently notes these as "not planned". Confirm if still skipped or to be added later. **Recommendation:** Keep skipped for v2 launch per the project rules, revisit post-launch.
4. **Support Ticket Transaction Lookup & Remarks Thread**: **Recommendation:** Follow legacy (add `Service + Transaction ID` lookup and ticket reply thread in `SupportPage.tsx`).

---

# Part E: Login, First Login, PIN/TPIN, Recovery, Device (`login_module` → `apps/shell/auth`)

## E.1 Mapping & Dead Files

- **Rudra targets:**
  - `apps/shell/src/auth/*`: `screens.tsx` (`LoginPage`, `FactorPage`, `SetupPage`), `recovery/RecoveryPage.tsx`, `AuthFrame.tsx`, `useLoginCaptcha.ts`, `feedback.tsx`, `messages.ts`.
  - `apps/shell/src/support/*`: `LegalPage.tsx`, `SupportPage.tsx`, `SupportFooter.tsx`.
  - `bff/src/modules/auth/*`: `routes.ts`, `factor-routes.ts`, `service.ts`, `factors.ts`, `captcha.ts`, `otp.ts`, `proofs.ts`, `login-history.ts`.
- **Dead / unimported files in `login_module/src`:**
  - `routes/remoteRoutes.tsx` (0 bytes, empty).
  - `app/components/auth/login/loginComponents/formFos.tsx` (never imported; FOS login not wired).
  - `process.ts` (unimported).
  - Broken import note: `formAgent.tsx:36`, `formFos.tsx:11`, `authSlice.ts:23` import `getCaptcha` which is no longer exported from `authService.ts`.

## E.2 Who Uses It and How It Is Reached

- **Routes (`AppRoutes.tsx:69-201`):** `/login`, `/edu-login`, `/fn-login` (`RouteGaurd`), `/forgetPassword/`, `/resetPassword/`, `/invalidSession/` (`RouteGaurd`), `/grievance`, `/termcondition`, `/termsnconditions`, `/faq`, `/404/`, `/*` (`AuthGaurd` → `AppRouterComponent`).
- **Rudra today:** `/login`, `/factor`, `/setup`, `/recover/password`, `/recover/pin`, `/support`, `/terms`, `/privacy`, `/grievance`, `/faq`.

## E.3 Feature Inventory

1. **Main Login (`Login.tsx`, `formAgent.tsx`, `loginHeader.tsx`, `loginFooter.tsx`, `AepsSuccessRate.tsx`):**
   - Header: Logo, 6-language dropdown (`i18nextLng`), Social links, Phone `0120-6366034`, Email.
   - `AepsSuccessRate`: Live AEPS success % + progress bar + top failing bank (polled every 60s).
   - Fields (`formAgent.tsx:391-543`):
     - `registerMobileNo`: `type="number"`, required, `/^[6-9]\d{9}$/`, blocks `e,E,+,-,.,Arrows`, blocks leading `0-5`, max 10 digits.
     - `password`: `type="password"`/`"text"`, required, copy/paste blocked, hashed with 6x `SHA-256` → Base64.
     - `captcha`: `type="text"`, required, alphanumeric max 5 chars, uppercased, paired with image from `GET /captcha/V1/captcha-image`.
   - Pre-submit checks: requires `lat`/`long` in `localStorage` (else blocks with Swal); if `localStorage["rmn"] !== agentId`, prompts Swal `"Do you want to logout all?"` (`adl = "y"`).
   - Outcomes: `200` → `nodeHeaderApi` + `getMerchantStatus` → `/dashboard`; `201` → opens `OtpVerification` modal; `401` → Swal error + regenerate captcha.
2. **2FA Modal (`otpVerfication.tsx`):**
   - Radio methods: `pin` (6-digit, `generateSHA256`), `SMS` (`"otp"`, auto-sends `generateOtp/sms`, 6-digit `generateSha512`, max 4 resends; on `200` sets same-day `lct` cookie; on `403` opens `OtpLimit`), `Google Authentication` (`"gauth"`, 6-digit TOTP; `Generate OTP` opens `GAuthModal` → `2FA/register` → `QrModal` with QR code), `Email` (`disabled`).
   - `Forgot PIN` link (when `pin` selected) → `generateResetOtp` → opens `ResetPin` modal (`otp` 6 digits, `newPin` 6 digits, `confirmPin` 6 digits, max 4 OTP sends).
3. **Forgot Password (`forgetPassword.tsx`) → Reset Password (`resetPassword.tsx`):**
   - `forgetPassword.tsx`: `loginId` (10-digit `[6-9]`), `tPin` (optional 4-digit), proof radio (`PAN` `/^[A-Za-z]{5}[0-9]{4}[A-Za-z]{1}$/` | `DOB` `DD/MM/YYYY` | `Pincode` 6-digit), 2FA delivery (`SMS` checked, `Email`/`GAuth` disabled), `captcha` (5-char alphanumeric). Submits `POST /auth/V1/resetPassword` → navigates to `/resetPassword`.
   - `resetPassword.tsx`: `loginId` (disabled), `otp` (6-digit, SHA-512), `pwd` (8–31 chars, upper+lower+digit+special `$@$!%*?&`, max 20 input, paste blocked), `confirmPwd` (matches `pwd`, paste blocked), `captcha` (5-char). Resend OTP up to 3 times → `POST /auth/verifyOtp/RESET_PASSWORD_V1` → navigates to `/`.
4. **Device Fingerprint, Idle Timer & Firebase Push:**
   - `newFingerPrint.ts` + `authorization.ts`: `ClientJS().getFingerprint()` hashed with `SHA256` → `localStorage["commDeviceId"]`.
   - `AuthGaurd.tsx`: 15-minute `useIdleTimer` in prod → clears storage & redirects to `/invalidSession`; cross-tab `storage` event sync.
   - `firebase.ts` + `firebase-sw.js`: Registers FCM service worker (`ftoken` in `sessionStorage`), listens for `onMessage` toasts + `DYNAMIC_QR` custom events.
5. **Legal & Static Pages:** `termsNConditions.tsx` (EN/HI), `eduTermsNConditions.tsx` (College fee T&C), `faq.tsx`, `grievance.tsx` (escalation matrix + PDFs), `sessionExpired.tsx`, `notFound.tsx`.

## E.4 Gap Table vs Rudra

| Area / Step / Field                                           | Legacy (`login_module`)                                                                          | Rudra (`apps/shell/auth`, `bff/src/modules/auth`)                                              | Severity   |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ---------- |
| **Google Authenticator (GAuth) 2FA & QR registration**        | `otpVerfication.tsx` + `gAuthModal.tsx` + `qrModal.tsx` support TOTP 2FA & in-flow QR enrollment | `FactorPage` only supports `SMS OTP` and `6-digit Sign-in PIN`                                 | **High**   |
| **Forgot Password: TPIN & Pincode proof options**             | `forgetPassword.tsx` accepts optional 4-digit TPIN + `PAN` / `DOB` / `Pincode` proof             | `RecoveryPage.tsx` requires `Current Sign-in PIN` + `PAN` or `DOB` (no TPIN or Pincode option) | **High**   |
| **Image Captcha vs Arithmetic Captcha**                       | Server-rendered 5-char image captcha                                                             | Arithmetic text captcha (the project rules item 19: temporary until prod)                      | **Medium** |
| **Geolocation gate on Login**                                 | Requires `lat`/`long` (`navigator.geolocation` or IP-geo fallback) before login                  | `POST /auth/login` does not require browser geolocation                                        | **Medium** |
| **Concurrent RMN switch prompt ("Logout all?")**              | Prompts Swal confirmation when another `rmn` was logged in on the browser                        | Silently replaces session cookie (`SecurityPage` revokes other devices post-login)             | **Medium** |
| **Login AEPS Live Banner & `/edu-login`, `/fn-login` routes** | Displays live AEPS success-rate banner + alternate branded login routes                          | Standard `LoginPage` only; no AEPS banner or alternate login routes                            | **Medium** |
| **Firebase Web Push (`onMessage` alerts)**                    | Registers FCM SW & shows real-time push toasts                                                   | the project rules: blocked on placeholder Firebase config                                      | **Medium** |
| **Same-day PIN skip (`lct` cookie)**                          | Same-day repeat logins default to PIN via `lct` cookie                                           | `FactorPage` lets user pick OTP or PIN whenever enrolled                                       | **Low**    |
| **Password paste blocking & 6x SHA-256 client hash**          | Blocks paste on password fields; 6x SHA-256 client hash                                          | Standard TLS plaintext + paste allowed (better accessibility)                                  | **Low**    |
| **15-min Idle Timeout & Cross-tab Storage Sync**              | Client-side `useIdleTimer` (15 min) + `storage` event sync                                       | Server-side session TTL + `401` redirect                                                       | **Low**    |
| **Edu T&C & PDF policy links**                                | `/termsnconditions` + `KYC_Policy.pdf` / `loginHelp.pdf` / `Grievance.pdf`                       | `LegalPage` covers `/terms`, `/privacy`, `/grievance`, `/faq`                                  | **Low**    |

## E.5 Contract Impact & Build Order

- **Contract Impact:**
  - `bff/src/modules/auth`: If GAuth TOTP is kept, add `totp` factor enrollment (`POST /auth/factors/totp/setup`, `verify`) and `gauth` verification on `FactorPage`.
  - `bff/src/modules/auth/proofs.ts`: If `tpin` or `pincode` proof is added to Password Recovery, extend `recoverPassword` / `resetPassword` schema.
  - `bff/src/modules/auth/captcha.ts`: Swap arithmetic captcha for image/SVG captcha before production (the project rules item 19).
- **Build Order:**
  - **WP-L1 (Auth Parity):** Decide Owner Questions E1–E3; add image captcha (item 19), optional GAuth TOTP factor, and Password Recovery `tpin`/`pincode` proof if approved.
  - **WP-L2 (Shell Polish & Push):** Wire Firebase web push alerts (once placeholder/real config is set), idle timeout warning dialog, and optional login AEPS status strip.

## E.6 Owner Questions

1. **Google Authenticator (GAuth) 2FA**: Legacy supports GAuth TOTP + QR registration; Rudra supports SMS OTP + 6-digit PIN. **Recommendation:** Keep SMS OTP + 6-digit PIN for launch; add GAuth TOTP only if enterprise/high-value agents require it.
2. **Password Recovery Proof (`TPIN` / `Pincode` vs `Current PIN` + `PAN`/`DOB`)**: Legacy allows `PAN`/`DOB`/`Pincode` + optional `tPin`. **Recommendation:** Follow legacy by allowing `TPIN` as an alternative to `Current PIN` on password recovery (since new users or forgotten-PIN users may still know their TPIN).
3. **Geolocation Gate on Login**: Legacy blocks login if browser location is denied. **Recommendation:** Do **not** block web login on browser geolocation (keep location capture for AePS/money-risk rules, not login).
