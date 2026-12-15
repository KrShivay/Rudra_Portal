# Bank Settlement & Credit Request Parity Inventory (Legacy → Rudra)

- **Owner directive (14 Dec 2026):** "the bank settlement and Credit Request (of Rudra, not PG), check them from legacy too. Ensure they follow the same flow in Rudra as in legacy." Only UI and design follow Rudra; flows, steps, fields, validations, and reports follow legacy.
- **Scope & PG overlap:** This inventory covers Rudra's standalone **Bank Settlement** (`apps/settlement`, `bff/src/modules/settlement`, `:agent:settlement`) and **Credit Request** (`apps/credit`, `bff/src/modules/credit`, `:agent:credit`). Per [PG Parity §0](PG_PARITY.md#0-owner-scope-14-dec-2026), PG's own **Settle Account** and **Credit Request** live inside `apps/pg` / `:agent:pg` and are out of scope here, though shared concepts (e.g. TPIN on every money submit, server-driven limits, penny-drop account verification) are noted where relevant.
- **Legacy baseline (read-only, HEAD `f854cbc0e`):**
  - Bank Settlement: `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/bank_stlmnt_module/src`
  - Credit Request: `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/cr_module/src`
  - Portal entry points: `dashboard_module` and `login_module`
- **Rudra baseline (read-only):** `apps/settlement/src/*`, `apps/credit/src/*`, `bff/src/modules/settlement/*`, `bff/src/modules/credit/*`, `bff/src/core/contract/*`, `bff/src/core/simulator/settlement.ts`, `docs/CORE_CONTRACT.md`, `docs/core-handover/settlement.md`, `packages/history/src/*`, `mobile/android/agent/settlement/**`, `mobile/android/agent/credit/**`, and the project's standing product rules.
- **Unverified items:** Legacy backend-only validation rules, exact fee/GST formulas behind `getServiceFee` / `SERVICE_FEE`, dynamic report column schemas returned by `CRLOADF` / `CRLOADH` / `CREDITBANKREQ` / `CREDITBANKLIST` / `STLMNT_TRANSFER`, and exact cut-off times enforced by the Java backend are marked **unverified** where not visible in frontend source.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow the legacy flow, steps, fields and validation; only UI and design follow Rudra. This section wins over later recommendations.

- **Settlement, follow legacy:** manual account add (cancelled cheque upload, pending approval) next to Quick Add; account holder name input with an OTP when the penny-drop name does not match; bank picker and cascading IFSC search (state, district, branch).
- **Settlement, Rudra differs on purpose:** payout asks for TPIN (standing rule) instead of SMS OTP; payout uses only the saved, verified IFSC (no edit at payout); the wait before a new account can receive payouts comes from server config, default 24 hours (ops may set 0).
- **Credit request, follow legacy:** edit a PENDING request (amount locked; slip, UTR, branch editable); Branch name and Branch code fields; Remarks required; slip required; Remarks required on cancel.
- **Credit request, Rudra differs on purpose:** TPIN on submit and on edit (incoming money rule; remove the `tpin_setup` bypass); deposit date window from server config, default 30 days.

**Implementation status (SC-2):** The BFF contract and generated web and Android clients include the SC-1 settlement and credit operations. WP-S2 implements Quick add with name mismatch SMS verification, Manual add with a cancelled cheque and TPIN, the bank directory and payout availability. WP-C2 implements required deposit details, the configured date window, TPIN on create and edit, and cancellation remarks. The inventory below records the baseline that preceded SC-1 and SC-2.

# Part A: Bank Settlement (`bank_stlmnt_module` → Rudra Settlement)

## A.1 Who uses it and how it is reached

### A.1.1 Roles & Eligibility

- **Portal Agents** (all categories unless blocked by `REACT_APP_VAPT_RMN` env allowlist):
  - Dashboard tile visibility (`dashboard_module/src/app/components/serviceContainer/ServiceContainer.tsx:601-616`):
    - `landingPage.services.bankSettlement`: `!REACT_APP_VAPT_RMN?.includes(agentId) && payoutJson?.PAYOUTO == "Y"` → `/bankSettlement`
    - `landingPage.services.newBankSettlement`: `!REACT_APP_VAPT_RMN?.includes(agentId) && payoutJson?.PAYOUTN === "Y"` → `/bankSettlement`
- **Rudra today:** Gated by `entitlements` row `serviceCode = "settlement"` (`apps/settlement/src/SettlementPage.tsx:174-179`, `bff/src/modules/settlement/routes.ts:68-76`).

### A.1.2 Entry Points, Menus & Routes (in order)

1. **Dashboard Service Tile** (`ServiceContainer.tsx:601-616`) → navigates to `/bankSettlement`.
2. **Top Header Profile Dropdown** (`dashboard_module/src/app/components/NavComponent/Navbar/menuItemDropdown.tsx:105-109`) → label `adminlayoutpage.headerDropdown.bankSettlement` → navigates to `/addNewBankSettlement`.
3. **Router Configuration** (`login_module/src/routesConfig/routesData.js:490-497`):
   - `/bankSettlement` → `banksettlementConfig.modules.BankSettlement` (`bank_stlmnt_module/src/AppContent.tsx:9-20` → `bankSettlement/bankSettlement.tsx`)
   - `/addNewBankSettlement` → `banksettlementConfig.modules.AddNewBankSettlement` (`bank_stlmnt_module/src/bankSettlement/addNewBankSettlement/index.tsx` → `addnewBankSettlement.tsx`)
4. **In-page Cross-Links**:
   - Inside `/bankSettlement`, the right-hand **Settlement History** card header (`bankSettlement/bankSettlement.tsx:53-59`) has `isLink={true}`, `path="/addNewBankSettlement"` to jump to bank management.
   - Inside `/addNewBankSettlement`, the header left button (`addNewBankSettlement/addnewBankSettlement.tsx:54-62`) navigates back to `/bankSettlement`.

---

## A.2 Feature Inventory (Legacy `bank_stlmnt_module/src`)

### Unimported / Dead Files (Skipped)

- `bankSettlement/cashOutSettlement/cashOutSettlementServiceFeeModal.tsx` — not imported anywhere; superseded by `payoutSettlementOtpModal.tsx` (which combines the fee review table with Send OTP + Verify OTP).
- Older thunks in `redux/bankSettlementSlice.ts` (`fetchTxnHistoryDetailsByService`, `fetchServiceFee`, `fetchSettlementAmount`, `payoutTxnApi`) and their service functions in `services/bankStlmnt/bankSettlementService.ts` (`getTxnHistoryDetailsByService`, `serviceFee`, `settlementAmount`, `payoutTxn`) — superseded by `fetchPayoutTransferReport`, `getServiceFeeApi`, `generatePayoutOtpApi`, and `verifyPayoutOtpApi`.

### A.2.1 Bank Settlement Main Screen (`/bankSettlement`)

- **Files:** `bankSettlement/bankSettlement.tsx:15-73`, `bankSettlement/bankSettlementRequest.tsx:34-476`
- **Purpose:** Two-column layout: left card **Bank Settlement Request** (payout initiation against whitelisted settlement accounts); right card **Settlement History** (date-range report).
- **Mount calls:**
  - `getBalanceApi()` (`GET /commonApis/getBalance`)
  - `getUserStlmntBalanceApi()` (`GET /s2sgatewaycls/payout/payoutSettlement/getUserStlmntBalance`) — sets `getUserStlmntBalanceData` (`stlmntAmount`, displayed as `Transfer Amount (INR) : Rs <amount.toFixed(2)>` in left card subtitle, `bankSettlement.tsx:44-48`).
  - `fetchCashOutSettlement()` (`GET /s2sgatewaycls/payout/payoutSettlement/fetchBeneList`) — loads `transferBankList` (`bankSettlementRequest.tsx:103-116`).
- **Left Card — Beneficiary Bank List & Search** (`bankSettlementRequest.tsx:284-437`):
  - **Search input:** `Form.Control` (`type="text"`, `autoComplete="new-password"`), filters `transferBankList` client-side across all object values (`Object.values(val)`).
  - **Per-account card:** Displays `Bank Name`, `IFSC Code`, `Account Holder Name`, `Account Number` (full, unmasked) and two mode buttons:
    - `IMPS` (`#469408`): enabled when `cashOutSettlementData && Number(getUserStlmntBalanceData) > 0`.
    - `NEFT` (`#167EC1`): enabled when `getUserStlmntBalanceData && Number(getUserStlmntBalanceData) > 0`.

### A.2.2 Payout Flow (Amount Modal → Fee Review + OTP Modal → Result)

- **Files:** `cashOutSettlement/cashOutSettlementModal.tsx:44-239`, `cashOutSettlement/cashOutSettlementModalTable.tsx:39-155`, `cashOutSettlement/payoutSettlementOtpModal.tsx:55-248`, `utils/payoutFee.ts:1-58`, `redux/bankSettlementSlice.ts:609-686,1420-1584`
- **Step-by-step flow:**
  1. Agent clicks `IMPS` or `NEFT` on a bank card → opens `CashOutSettlementModal` (`cashOutSettlementModal.tsx`).
  2. **Pre-fill:** `amountVal` auto-populates with `getMaximumPayoutAmount(transferType, Number(getUserStlmntBalanceData))` (`bankSettlementRequest.tsx:70-82`), which deducts the slab fee from transferable balance (`utils/payoutFee.ts:37-58`).
  3. **Editable IFSC in modal:** `CashOutSettlementModalTable.tsx:101-134` renders `Account Holder Name`, `Account Number`, `Bank Name`, `Transfer Type` (read-only), and an **editable** `IFSC Code` input (`replace(/[^A-Za-z0-9]/g, "").slice(0, 11)`, must be 11 chars; error `"Enter Valid IFSC CODE"`).
  4. **Amount field:** `type="number"`, blocks `e, E, +, -, .` (integer rupees only), shows amount in words (`withDecimal(amountVal)`). Validation (`cashOutSettlementModal.tsx:131-149`):
     - `0` or blank → `"Amount is invalid or blank"`
     - `NEFT` > `10,00,000` → `"Limit for NEFT is Rs 10,00,000 for transfer"`
     - `IMPS` > `5,00,000` → `"Limit for IMPS is Rs 5,00,000 for transfer"`
     - `maximumPayoutAmount <= 0` → `"Transferable amount is insufficient to cover the transfer fee"`
     - Otherwise > `maximumPayoutAmount` → `"You can transfer maximum Rs. <maximumPayoutAmountText>"`
  5. **Submit** → calls `getServiceFeeApi` (`GET /s2sgatewaycls/payout/payoutSettlement/getServiceFee/bankSettlement` with headers `transfertype`, `amount`, `mid`, `smid`, `urn`, `loginId`, `requestFrom: "WEB"`, `checksum`).
  6. On `displayFeeDetails` received → closes `CashOutSettlementModal` and opens `PayoutSettlementOtpModal` (`Review settlement`, `payoutSettlementOtpModal.tsx:55-248`).
  7. **Review + OTP Step 1 (`!otpReady`):** Displays table (`Transfer Amount`, `Transfer Mode`, `IFSC`, `Receiver Bank`, `Account Holder Name`, `Receiver Account Number`, plus dynamic `displayFeeDetails` rows e.g. `SERVICE FEE`, `GST`, `CGST`, `IGST`). Clicking **Send OTP** calls `generatePayoutOtpApi` (`POST https://rs1.rapipay.com/pgate/cc/myPr/zxcv`, AES+RSA encrypted payload).
  8. **Review + OTP Step 2 (`otpReady`):** Shows 6-digit masked OTP input (`inputMode="numeric"`, `maxLength=6`, show/hide eye toggle). Clicking **Verify OTP** calls `verifyPayoutOtpApi` (`POST https://rs1.rapipay.com/pgate/cc/myPr/poqwrt`, AES+RSA encrypted payload with SHA-512, SHA-256, SHA-1 hashes of OTP + `otpRefId` + lat/long).
  9. **Outcomes (`handlePayoutTxnResponse`, `bankSettlementSlice.ts:609-646`):**
     - `responseCode === "200"` → `printSwal(..., "Success!", "success")`
     - `responseCode === "151"` → `printSwal(..., "Pending!", "warning")`
     - Other / HTTP error → `printSwal(..., "Error!", "error")`
     - `responseCode === "401"` → resets flow & shows `printSwal(payoutOtpUnauthorizedMessage, "Error!", "error")`.
     - `responseCode === "429"` → sets `payoutOtpLimitExceeded = true`, button shows `"OTP Limit Reached"`.
     - On completion, refreshes `fetchCashOutSettlement`, `fetchPayoutTransferReport` (today), `getBalanceApi`, and `getUserStlmntBalanceApi`.
- **Limits & Fee Slabs (`utils/payoutFee.ts:9-18`):**
  - `IMPS`: ₹1–₹25,000 (fee ₹6), ₹25,001–₹5,00,000 (fee ₹10).
  - `NEFT`: ₹1–₹25,000 (fee ₹3), ₹25,001–₹10,00,000 (fee ₹3).
  - Note: actual fees/GST charged come from server `getServiceFee`; `payoutFee.ts` is used client-side for max transferable calculation. Cut-off times: **unverified** (not in frontend code).

### A.2.3 Settlement History Card (`/bankSettlement` right column)

- **Files:** `bankSettlement/settlementHistory.tsx:120-499`
- **Filters:**
  - `Date From` (`DatePicker`, `M/D/YYYY`, `disableFuture`, `minDate`: 6 months ago, default today). Error if `fromDate > toDate` (`toDateValidation`).
  - `Date To` (`DatePicker`, `M/D/YYYY`, `disableFuture`, `minDate`: 6 months ago, default today).
  - `Submit` button → calls `fetchPayoutTransferReport` (`GET /report/commonreportapi/web/<ver>/report/STLMNT_TRANSFER?fromDate=yyyy-MM-dd&toDate=yyyy-MM-dd`).
  - Client-side `Filter` text search across all row values.
- **Table:**
  - Columns (sortable via `TableSortLabel`): `txnDateTime` (`M/d/yy hh:mm aa`), `userTxnId`, `accountNo` (full), `requestAmt` (`.toFixed(2)`), `txnStatus`.
  - Pagination: `TablePagination` with options `[5, 10, 20, 50, 100]` (default 5).
  - Export: `CSVLink` (`Bank_Settlement.csv`) exporting all `txnHistoryList` rows with those 5 headers.

### A.2.4 Manage Settlement Bank Accounts (`/addNewBankSettlement`)

- **Files:** `addNewBankSettlement/addnewBankSettlement.tsx:12-78`, `addBank.tsx:86-976`, `activeBank.tsx:23-114`, `deleteBank.tsx:13-42`, `addBankModal.tsx:4-40`, `bankSettlementOtpModal.tsx:26-278`, `ifscLookup/index.tsx:63-489`
- **Two-column layout:** Left: **Add Settlement Bank Account** form; Right: **Active Bank Account** (`accountStatus` `"1"` or `"0"`) & **Deleted Bank Account** (`accountStatus` `"2"` or `"3"`).
- **Add Account Modes (Radio):** `Quick Add` (default) | `Manual`. Switching mode clears the form and fetches bank list (`impsMaster` for Quick Add, `neftMaster` for Manual via `POST /bankSettlement/getBankList`).
- **Form Fields (`addBankFormValidation`, `utils/Validation.ts:130-144`):**
  1. `Select Bank *`: `Autocomplete` from `bankList` (`BANK`, `BANKCODE`). Required.
  2. `Account Number`: Alphanumeric 6–25 chars (`/^[a-zA-Z0-9]{6,25}$/`), maxLength 25, live digit counter (`Ac No Digits: N`). Required. Duplicate check against `activeAccounts` (`checkAccountInSystem`, `addBank.tsx:492-523`).
  3. `IFSC Code`: Alphanumeric 11 chars (`/^[a-zA-Z0-9]{11}$/`), maxLength 11, with inline `"Search IFSC Code"` link that opens `IfscLookupModal` (requires bank selected; cascades State → District → Branch → IFSC via `ifscLookupSlice.ts` + `commoncls.rapipay.com/ifscLookUp`). Required.
  4. `Account Holder Name` (`enterYourName`): Alphanumeric + space/dot/slash (`/^[A-Za-z0-9][A-Za-z0-9 ./]*$/`). Required.
  5. `Cancelled Cheque / Document` (`image`): File input (`image/png,image/jpg,image/jpeg`, validated with `checkImageFile`). **Required only in `Manual` mode** (`fileValidation`, `addBank.tsx:440-475`); optional/unused in `Quick Add`.
- **Quick Add Flow (`addBank.tsx:156-328,555-639`):**
  1. Submit → `SERVICE_FEE` (`POST /serviceFee/get-fee`) → opens Swal confirmation (`addBankModal.tsx`) showing Bank Name, Account Number, IFSC Code, Transaction Amount, Service Fee, GST.
  2. Confirm → `POST /auth/generate-token` → `POST /V1/post-pay-load/bankSettlement` (AES+RSA encrypted `serviceType: "pennyDrop"`, `amount: "1"`, `transferType: "IMPS"`).
  3. Checks `payLoadData.otpFlag`:
     - `otpFlag === 1` (Account Name Mismatch) → Swal prompt showing registered mobile `******XXXX` → `Proceed with OTP` → `GET /otp/V1/generateOtp` → opens `BankSettlementOtpModal` (6-digit OTP, 3 attempts, 3 resends with 30s timer) → `POST /otp/verifyOtp` (SHA-512 hashed OTP).
     - `otpFlag === 0` or `otpVerified` → opens Swal `"Confirm Beneficiary Details ?"` showing Bank Name, Account Number, IFSC Code, and `beneficiaryName` returned by penny-drop.
  4. Confirm → `POST /bankRegistration/QuickAddWhiteList` (`serviceType: "WHITELIST_QUICK_ADD"`, `subType: "DMT_BC_AC_VERIFICATION"`) → refreshes balance & `GET_AGENT_BANK_DETAILS`.
- **Manual Flow (`addBank.tsx:329-350`):**
  1. Submit → `POST /bankRegistration/SettlementBankAccount` (`multipart/form-data`, `serviceType: "ADD_AGENT_BANK_DETAILS"`, `subServiceType: "BANK_SETTLEMENT"`, includes `cancelChequeImg`) → refreshes `GET_AGENT_BANK_DETAILS` (lands with `accountStatus = "0"` Pending for back-office approval).
- **Active & Deleted Bank Tables (`activeBank.tsx`, `deleteBank.tsx`, `tableWithAction.tsx`):**
  - Columns (sortable, paginated 5/10/20/50/100): `Account Holder Name` (`agentName`), `Bank Name` (`agentBankName`), `Account Number` (`agentAccountNO`), `Status` (`0`=Pending, `1`=Approved, `2`=Denied, `3`=Deactivated), `Remarks` (`remark`), `Action` (Active table only: `De-Activate` button → Swal confirmation → `POST /user-profile/DeactiveAgentBankDetail` with `serviceType: "DEACTIVATE_AGENT_BANK_DETAILS"`).

---

## A.3 Gap Table vs Rudra (Bank Settlement)

| Area / Step / Field                                      | Legacy Behaviour                                                                                                                  | Rudra Web (`apps/settlement`)                                                                                                            | Rudra BFF & Core Contract                                                                           | Rudra Android (`:agent:settlement`)                                              | Severity                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Payout flow order & step layout**                      | Single-screen 2-card page (Payout list + History) with 2 modals: Amount/IFSC modal → Review + OTP modal                           | 3-step `StepperForm`: Step 0 Account picker → Step 1 Amount & Mode → Step 2 Review & TPIN (`Payout.tsx:212-385`)                         | `POST /settlement/quote` then `POST /transactions` (`service: "settlement"`)                        | Single-screen Payout form (`SettlementScreens.kt:204-213`) → Review sheet → TPIN | **Low** (Stepper is Rudra UX; same logical steps)         |
| **Payout auth factor (OTP vs TPIN)**                     | Dynamic 6-digit SMS OTP (`generatePayoutOtp` + `verifyPayoutOtp`)                                                                 | Fresh 6-digit TPIN (`TpinDialog`, the project rules standing rule)                                                                       | BFF `verifyTpin` on `/transactions` & `DELETE /accounts/:id`                                        | Shared `money.submit` with `tpinRequired = true`                                 | **Intentional Rule** (See Owner Q1)                       |
| **Editable IFSC on payout modal**                        | `CashOutSettlementModalTable.tsx:101-134` allows editing 11-char IFSC before fee quote                                            | Not editable during payout; uses stored `account.ifsc`                                                                                   | `quoteSettlement` & `createTransaction` take `accountId` only                                       | Not editable during payout                                                       | **Medium**                                                |
| **Payout amount input & pre-fill**                       | Integer rupees only; pre-fills `getMaximumPayoutAmount` (balance minus fee)                                                       | Decimal rupees (`^\d+(\.\d{1,2})?$`); starts empty (standing rule), has `Use max` button (`Payout.tsx:322-332`)                          | `amount` in paise (`minPaise` to `impsMaxPaise`/`neftMaxPaise`)                                     | Decimal rupees; has `Use max` (`applyAvailableToSettle`)                         | **Low** (No-prefill is standing rule)                     |
| **Account cooldown (24h)**                               | No 24h cooldown enforced in `bank_stlmnt_module` UI                                                                               | 24h cooldown (`payoutAllowedAt`); cooling-down accounts disabled in picker (`Payout.tsx:93,268`)                                         | Core `addSettlementAccount` sets `payoutAllowedAt = addedAt + 24h` (`settlement.ts:74`)             | Cooling-down accounts disabled (`SettlementViewModel.kt:226`)                    | **High** (Intentional security rule? Confirm in Owner Q2) |
| **Add Account: Manual mode (cheque upload)**             | `Quick Add` (penny drop) AND `Manual` (bank + acc + IFSC + name + cancelled cheque image, no penny drop, pending approval)        | **Only Quick Add** (penny drop). No Manual mode, no cheque upload (`AddAccount.tsx`)                                                     | No `cancelChequeImg` / manual pending account endpoint                                              | **Only Quick Add** (`SettlementScreens.kt`)                                      | **High**                                                  |
| **Add Account: Name input & mismatch OTP**               | Agent enters `Account Holder Name`; if penny-drop name mismatches (`otpFlag === 1`), requires SMS OTP before confirm              | No name input; penny-drop returns `verifiedName` directly, no mismatch OTP (`AddAccount.tsx:64-67`)                                      | `settlementAddAccountSchema` has no `holderName`; Core `verified_name` used                         | No name input; no mismatch OTP                                                   | **Medium**                                                |
| **Add Account: Bank picker & IFSC lookup modal**         | `Select Bank` Autocomplete (`impsMaster`/`neftMaster`) + `"Search IFSC Code"` modal (State → District → Branch → IFSC)            | Raw `IFSC` text input only (`AddAccount.tsx:191-208`); auto-lookups bank/branch on valid 11-char IFSC                                    | `GET /settlement/ifsc/:ifsc` only; no bank list or State/District/Branch search                     | Raw `IFSC` text input only (`SettlementViewModel.kt:500-559`)                    | **Medium**                                                |
| **Add Account: Flow order (Quote vs Verify vs Confirm)** | Form → Fee Swal → Penny drop (Rs 1) → (optional OTP) → Confirm Beneficiary Swal → `QuickAddWhiteList`                             | Step 0 Account details (IFSC + Acc + Confirm Acc) → Step 1 Fee Quote + TPIN penny-drop → Step 2 Confirm & Add (`AddAccount.tsx:185-270`) | `POST /settlement/quote` (`verify`) → `POST /transactions` (`verify`) → `POST /settlement/accounts` | Same 3-step flow (`SettlementViewModel.kt:476-700`)                              | **Low** (Same sequence, Rudra stepper UI)                 |
| **Add Account: Account number validation**               | Alphanumeric 6–25 chars (`accountNoRegex`)                                                                                        | Digits only 9–18 chars (`AddAccount.tsx:113,220`), plus Confirm Account Number (paste disabled)                                          | `^[0-9]{9,18}$` (`schemas.ts`)                                                                      | Digits only 9–18 chars                                                           | **Medium**                                                |
| **Deactivate / Delete Account**                          | Swal confirm → `DeactiveAgentBankDetail` (no TPIN/OTP)                                                                            | Confirm dialog → `TpinDialog` → `DELETE /settlement/accounts/:id`                                                                        | Requires `tpin` + `idempotency-key` (`routes.ts:174-235`)                                           | Confirm dialog → TPIN → `appDeleteSettlementAccount`                             | **Low** (TPIN is standing rule)                           |
| **Active/Deleted Accounts table**                        | Side-by-side cards with sortable table, remarks column, pagination `[5..100]`                                                     | List of active cards + collapsible `<details>` for deleted accounts (`Accounts.tsx:143-200`)                                             | `GET /settlement/accounts` returns active + last 90 days deleted                                    | Cards + expandable deleted section (`SettlementScreens.kt:274-300`)              | **Low**                                                   |
| **Settlement History & CSV Export**                      | Right-hand card on same page; From/To DatePicker (up to 6 months), Search, Sort, Pagination, `Export CSV` (`Bank_Settlement.csv`) | `Today` tab (`TodayHistory` for today only) + global `/reports` page (`reportColumns.ts:65-81`, includes Fee/GST/Total/UTR/Invoice)      | `GET /reports` + `GET /transactions`                                                                | `Today` tab only on Settlement screen; full reports in Reports module            | **Low**                                                   |

---

## A.4 Contract Impact (Bank Settlement)

1. **If Manual Account Addition (cheque upload) is kept:**
   - **BFF (`bff/src/modules/settlement/routes.ts`):** Add `POST /settlement/accounts/slip` (PNG/JPEG/PDF, reuse `creditSlips` pattern) and `POST /settlement/accounts/manual` (`bankName`, `ifsc`, `accountNumber`, `holderName`, `slipId`, `tpin`), creating an account with `status: "pending"`.
   - **Core Contract (`bff/src/core/contract/schemas.ts`, `docs/CORE_CONTRACT.md`):** Extend `settlementAccountSchema.status` to `enum(["pending", "active", "deleted", "denied"])` + optional `remarks`; add `POST /v1/settlement/accounts/manual` (or `mode: "manual"` on `POST /v1/settlement/accounts`).
   - **Simulator (`bff/src/core/simulator/settlement.ts`):** Support pending manual accounts and an admin/sandbox approval hook.
2. **If IFSC Cascading Search (Bank → State → District → Branch) is kept:**
   - **BFF & Core:** Add `GET /settlement/banks` and `GET /settlement/ifsc/search?bankCode=&state=&district=&branch=` (currently only `GET /settlement/ifsc/:ifsc` exists).
3. **If Editable IFSC during Payout is dropped (recommended):** No contract change needed.
4. **If 24h Cooldown is removed or configurable:** Simulator `addSettlementAccount` (`settlement.ts:74`) currently hardcodes `+ 24 * 60 * 60_000`; move to server config if configurable.

---

## A.5 Proposed Build Order (Bank Settlement)

- **WP-S1 (Contract + Simulator + BFF):** Decide Owner Questions A1–A4; if Manual add / IFSC search are kept, add Core contract schemas, simulator endpoints, BFF routes (`manual` account + slip + IFSC search), and `pnpm core:generate` + `pnpm api:generate`.
- **WP-S2 (Web `apps/settlement`):** Depends on WP-S1. Add Manual mode tab/toggle + `holderName` + cheque upload in `AddAccount.tsx`, Bank/IFSC search picker if approved, and align account number rules (`6–25` alphanumeric vs `9–18` numeric).
- **WP-S3 (Android `:agent:settlement`):** Depends on WP-S1. Mirror WP-S2 in `SettlementViewModel.kt` and `SettlementScreens.kt` (Manual mode + camera/gallery slip upload, IFSC search if approved).

---

## A.6 Owner Questions (Bank Settlement)

1. **Payout Auth Factor (OTP vs TPIN):** Legacy uses SMS OTP (`generatePayoutOtp` / `verifyPayoutOtp`), while Rudra Standing Rules require a fresh 6-digit TPIN on every money submit. **Recommendation:** Keep Rudra's 6-digit TPIN (already implemented on Web, BFF, and Android) and do not re-introduce SMS OTP on payout.
2. **24-Hour Cooling Period on Newly Added Accounts:** Rudra Core enforces a 24h cooldown (`payoutAllowedAt = addedAt + 24h`), whereas legacy `bank_stlmnt_module` allows immediate payout after Quick Add. **Recommendation:** Keep the 24h cooldown as a fraud/risk control (or make duration server-configurable, e.g. 0h for low-risk or 24h default).
3. **Manual Account Addition (Cancelled Cheque Upload):** Legacy has `Manual` mode alongside `Quick Add` (penny drop) for banks/cases where penny drop fails or is unsupported. Rudra only has `Quick Add`. **Recommendation:** Add `Manual` mode (with cancelled cheque upload + TPIN + back-office approval) so agents are not blocked if penny drop fails.
4. **Editable IFSC on Payout & IFSC Cascading Lookup:** Legacy allows editing IFSC inside the payout modal and has a 4-level IFSC search modal when adding a bank. **Recommendation:** Drop editable IFSC during payout (security risk of mismatching verified account), and optionally add a simple bank+branch IFSC search if agents frequently don't know their IFSC.

---

---

# Part B: Credit Request (`cr_module` → Rudra Credit)

## B.1 Who uses it and how it is reached

### B.1.1 Roles & Eligibility

- **Portal Agents** (all categories unless blocked by `REACT_APP_VAPT_RMN`):
  - Dashboard tiles (`dashboard_module/src/app/components/serviceContainer/ServiceContainer.tsx:518-524,618-632`):
    - `landingPage.services.creditRequest` (`!REACT_APP_VAPT_RMN?.includes(agentId)`) → `/requestForCredit`
    - `landingPage.services.newCreditRequest` (`!REACT_APP_VAPT_RMN?.includes(agentId) && localStorage.getItem("CREDITREQUEST") === "Y"`) → `/creditRequestNew`
- **Rudra today:** Available to all authenticated agents with completed setup (not gated by a separate service entitlement in `bff/src/modules/credit/routes.ts:73-81`; shell links `/credit` as `"Wallet top-up"` on desktop and `"Load wallet"` on mobile).

### B.1.2 Entry Points & Routes (in order)

1. **Dashboard Tile (`Request for Credit` / `Credit Request`)** → `/requestForCredit` (`CrModule` → `cr_module/src/AppContent.tsx` → `RequestForCredit/requestForCredit.tsx`).
2. **Dashboard Tile (`New Credit Request`)** (when `CREDITREQUEST === "Y"`) → `/creditRequestNew` (`NewCreditRequestWrapper` → `app/components/index.js` → `app/components/newCreditRequest.tsx`, 6-tab workspace).
3. **Standalone History Route** → `/creditRequest` (`CreditRequestWrapper` → `credirRequest/index.js` → `RequestForCredit/creditRequest.tsx`), linked from `RequestForCredit/recentTransaction.tsx:251` (`"Credit Request History"` button) and `dashboard_module/.../creditReport/index.tsx:36`.

---

## B.2 Feature Inventory (Legacy `cr_module/src`)

### Unimported / Dead Files (Skipped)

- `components/styledTableComponnetsCreditReqHistory.tsx`, `components/styledTableComponnetsLedger.tsx` — not imported anywhere.
- `utils/confirmPopUp.ts`, `utils/profileValidation.ts`, `utils/useWindowDimensions.ts` — not imported anywhere.
- `services/cr/crService.ts` (`getDomainDetails`, `transactionLedger`) — legacy helpers; `transactionLedger` is not used by `RequestForCredit` or `NewCreditRequest`.

Legacy has **two** co-existing UIs in `cr_module/src`:

- **Classic (`/requestForCredit` + `/creditRequest`)**: Single-page form (`RequestForCredit/credit.tsx`) + Recent Transactions table (`recentTransaction.tsx`) + dedicated History page (`RequestForCredit/creditRequest.tsx`).
- **New 6-Tab Workspace (`/creditRequestNew`)**: `TabComponent.tsx` with tabs:
  1. `Credit Request` (`app/components/creditRequest/creditRequest.tsx`)
  2. `Credit Bank Details` (`app/components/creditBankDetails/creditBankDetails.tsx`)
  3. `Axis Bank CDMs` (`app/components/axisCdmLocation/axisCdmLocation.tsx`)
  4. `Download Challans` (`app/components/downloadChallan/downloadChallan.tsx`)
  5. `Transaction History` (`app/components/transactionHistory/transactionHistory.tsx`)
  6. `Remitx` (`app/components/remitx/remitx.tsx`, `activeStatus: "N"` by default)

### B.2.1 Credit Request Form (`/requestForCredit` & `/creditRequestNew` Tab 0)

- **Files:** `RequestForCredit/credit.tsx:65-865`, `app/components/creditRequest/creditRequestForm.tsx:42-871`, `utils/Validation.ts:17-107`
- **Purpose:** Submit a wallet top-up (credit) request after depositing funds into a company bank account, or **edit** an existing `PENDING` request.
- **Mount calls:**
  - Classic: `banklistApi` (`POST /crnf/banklist`, `serviceType: "GET_MY_CREDIT_BANKS"`) + `creditRequestReoprtApi` (`POST /reports/creditRequestReoprt`, `fromIndex: "1"`, `toIndex: "50"`).
  - New: `CREDITBANKREQApi` (`GET /report/CREDITBANKREQ`), `getBalanceApi` (`GET /commonApis/getBalance`), `CRLOADApi` (`GET /report/CRLOADF?fromDate=...&toDate=...`).
- **Fields:**
  1. `Amount *`: Text input (`amountRegex`: `/^(0|[1-9]\d*)(\.\d{0,2})?$/`), capped at `localStorage.getItem("creditLimit")` (`parseFloat(localVal) + 0.01 >= parseFloat(val)`). Displays amount in words (`withDecimal`). **Disabled when editing** a pending request (`Object.keys(isButton).length > 0`).
  2. `Select Bank *`: `Autocomplete` of company banks (`bankListData` / `CREDITBANKREQData`). Selecting a bank populates available `Payment Mode` radio options (`bank2bankLimit.split("-")` in Classic, `PARAM6` JSON array in New) and resets `pmode` / `transactionId`. Disabled when editing in Classic.
  3. `Date of Deposit *`: `DatePicker` (`disableFuture`, `readOnly` input). Classic: `minDate` = 12 months ago (`calculatePriorDate(12)`), format `M/D/YYYY`. New: `minDate` = 18 years ago (`subYears(new Date(), 18)`), format `MM/dd/yyyy`.
  4. `Branch Name *`: Text input. Classic: letters & spaces only, `maxLength=55` (`alphaRegex`). New: letters & spaces only, required.
  5. `Branch Code *`: Alphanumeric (`/[^A-Za-z0-9]/g`), Classic `maxLength=15`. Required.
  6. `Payment Mode *`: Radio group dynamically populated from selected bank (e.g., `CASH`, `NEFT`, `RTGS`, `IMPS`, `CDM`, `CHEQUE` — server-driven).
  7. `Transaction Id` / UTR: Alphanumeric (`/[^A-Za-z0-9]/g`), Classic `maxLength=25`. Required in Classic unless `pmode === "CASH"`; required in New (`NewcreditRequest` schema).
  8. `Transaction Slip`: File input (`image/png,image/jpg,image/jpeg`, validated via `checkImageFile`). Optional in Classic; **required** in New (`imageError` check on submit, `creditRequestForm.tsx:311-317`, with image preview and `old` vs `update` image status when editing).
  9. `Remarks *`: Textarea/multiline input. Classic: `/[^A-Za-z0-9,. ]/g`, required. New: required.
- **Submit / Update Flow:**
  - Classic: `POST /crnf/fundRequest` (`multipart/form-data`, `serviceType: "CREDIT_FUND_REQUEST"` or `"CREDIT_FUND_REQUEST_EDIT"` with `reqId`).
  - New: `POST /crnf/credit/updateFundRequest` (`multipart/form-data`, includes `bankID`, `requestId`, `imageStatus: "old" | "update"`, `oldImage` on edit).
  - Note: **No OTP or TPIN** in legacy. Banner note: `"Remark: Credit Approval takes upto 30 mins"`.
  - Outcomes: `responseCode == 200` → `printSwal(..., "success")` and refreshes report; `500` or other → `printSwal(..., "info")`.

### B.2.2 Recent / Pending Requests, Edit & Cancel

- **Files:** `RequestForCredit/recentTransaction.tsx:123-445`, `app/components/creditRequest/creditRequestHistory.tsx:15-175`, `remarksModal.tsx:16-152`
- **Table:**
  - Classic columns (sortable, client search, pagination `[5..100]`): `requestId`, `amount`, `depositeDate`, `bankName`, `status`, `remark`, `Action`.
  - New columns (server-driven header row `CRLOADData[0]`, data rows `CRLOADData.slice(1)`): `ACTION` + dynamic columns.
- **Actions on `PENDING` rows:**
  - **Edit:** Populates the Credit Request form with the row's values (`amount` locked, `bankName` locked in Classic, slip preview shown in New) and changes Submit button to `Update`.
  - **Cancel:** Opens confirmation modal requiring **Remarks\*** (`RemarksModal` in New, `Swal.fire` text input in Classic) → `POST /crnf/cancelFundRequest` (Classic) or `POST /crnf/credit/cancelFundRequest` (New, with `requestId` + `remarks`).

### B.2.3 Credit Bank Details (`/creditRequestNew` Tab 1)

- **Files:** `app/components/creditBankDetails/creditBankDetails.tsx:11-128`
- **API:** `GET /report/CREDITBANKLIST`
- **Displays:** Cards per company bank showing: `Name of Account` (`PARAM3`), `Account Number` (`PARAM4`, **full**), `IFSC Code` (`PARAM5`), and `Deposit Type` (`PARAM6`/`PARAM7`/`PARAM8` with max ₹ limit per mode).

### B.2.4 Axis Bank CDM Locations (`/creditRequestNew` Tab 2)

- **Files:** `app/components/axisCdmLocation/axisCdmLocation.tsx:108-334`
- **API:** `GET /crnf/credit/getAxisCdmLocation`
- **Displays:** Searchable, paginated (`[5, 10, 25, all]`) table of Axis CDM locations (`Branch Name`, `State`, `City`, `Address`, `Locate At`, `Pincode`). Note: line 262 has a hardcoded `.filter((item) => item.CDM_STATE.toLowerCase() === "delhi")` quirk in legacy!

### B.2.5 Download Challans (`/creditRequestNew` Tab 3)

- **Files:** `app/components/downloadChallan/downloadChallan.tsx:9-139`
- **Displays:** Links & preview thumbnails for **Punjab National Bank Challan** (`/pnbChallan`) and **Indian Bank Challan** (`/indianBankChallan`) hosted in `dashboard_module`.

### B.2.6 Credit Request History & Transaction History (`/creditRequest` & `/creditRequestNew` Tab 4)

- **Files:** `RequestForCredit/creditRequest.tsx:28-429`, `app/components/transactionHistory/transactionHistory.tsx:24-274`
- **Classic `/creditRequest`:** Date range (`fromDate`–`toDate`, max 3 months prior, `disableFuture`), Submit → `CREDIT_REQUEST_REPORT`, client search, sortable table (`requestId`, `amount`, `transferId`, `depositeDate`, `bankName`, `status`, `remark`), pagination `[5..100]`, **Export CSV** (`Credit_Request_Report.csv`).
- **New Tab 4 `Transaction History`:** Date range (`DateComponent`), Submit → `GET /report/CRLOADH?fromDate=MM/dd/yyyy&toDate=MM/dd/yyyy`, dynamic header row (`CRLOADHData[0]`) + data rows (`CRLOADHData.slice(1)`), client search, pagination `[5..100]`.

### B.2.7 Remitx (`/creditRequestNew` Tab 5, `activeStatus: "N"`)

- **Files:** `app/components/remitx/{remitx,claimHistory,nonClaimHistory}.tsx`
- **Purpose:** Disabled by default (`activeStatus: "N"` in `TabComponent.tsx:51`). Sub-tabs `Claim History` (`GET /crnf/remitix/checkStatus/verified`) and `Non - Claim History` (`GET /crnf/remitix/checkStatus/unverified`) with date range & search.

---

## B.3 Gap Table vs Rudra (Credit Request)

| Area / Step / Field                     | Legacy Behaviour                                                                         | Rudra Web (`apps/credit`)                                                                                                                           | Rudra BFF & Core Contract                                                                 | Rudra Android (`:agent:credit`)                                     | Severity                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **TPIN on credit request submit**       | No TPIN / OTP on credit request                                                          | **Missing** — submits without `TpinDialog` (`RequestForm.tsx:234-284`)                                                                              | **Missing** — `POST /credit/requests` does not require/verify TPIN (`routes.ts:172-206`)  | **Missing** — `tpinRequired = false` (`CreditViewModel.kt:432`)     | **High** (Violates 14 Dec Standing Rule: TPIN required on incoming money) |
| **Edit `PENDING` credit request**       | `Edit` button on `PENDING` rows loads request into form (amount locked) & submits update | **Missing** — only `Cancel` is available on `PENDING` rows (`LoadWalletPage.tsx:38-44`)                                                             | **Missing** — no `PATCH /credit/requests/:id` or update operation                         | **Missing** — only `Cancel` on `PENDING` rows                       | **High**                                                                  |
| **Cancel with required remarks**        | `Cancel` opens modal requiring `Remarks *` (`remarksModal.tsx:94-129`)                   | Simple confirmation dialog with **no remarks input** (`LoadWalletPage.tsx:46-68`)                                                                   | `POST /credit/requests/:id/cancel` takes no body (`routes.ts:240-261`)                    | Simple confirmation dialog, no remarks (`CreditScreens.kt:262-277`) | **Medium**                                                                |
| **Branch Name & Branch Code fields**    | Both `Branch Name *` and `Branch Code *` are **required** for all modes                  | Single `Branch (optional)` field shown **only for `cash`**, no `Branch Code` (`RequestForm.tsx:437-444`)                                            | `branch` optional on `cash` only; no `branchCode` (`types.ts:46-54`)                      | Single `Branch (optional)` on `cash` only; no `branchCode`          | **High**                                                                  |
| **Remarks field requirement**           | `Remarks *` is **required**                                                              | `Remarks (optional)` (`RequestForm.tsx:502-507`)                                                                                                    | `remarks` optional (`types.ts:39`)                                                        | `Remarks (optional)`                                                | **Medium**                                                                |
| **Slip upload requirement & formats**   | Required in New UI (`jpg/jpeg/png`), optional in Classic; no PDF                         | `Deposit slip (optional)` (`PNG, JPEG, PDF`, max 1 MB) (`RequestForm.tsx:453-501`)                                                                  | `slipId` optional (`types.ts:40`)                                                         | `Deposit slip (optional)` (camera/gallery/file)                     | **Medium** (Confirm if slip should be required or optional)               |
| **Deposit date window**                 | Classic: last 12 months; New: last 18 years (`disableFuture`)                            | Last **30 days** in IST (`istDay(30)` to `istDay()`, `RequestForm.tsx:424`)                                                                         | Enforces 30 days in IST (`service.ts:157-165`)                                            | Last 30 days in IST                                                 | **Medium**                                                                |
| **Company bank account number display** | `Credit Bank Details` shows full account number; `Credit Request` form shows bank name   | `LoadWalletPage` / `RequestForm` shows `accountLast4` (standing rule); `DepositBanksPage` shows full `accountNumber` (`DepositBanksPage.tsx:50-54`) | `accounts` returns `accountLast4`; `deposit-banks` returns `depositDetails.accountNumber` | Same (`accountLast4` on form, full on `Where to deposit`)           | **Low** (Matches standing rule)                                           |
| **Amount in words**                     | Displays `withDecimal(amount)` in uppercase below Amount                                 | Not shown in `RequestForm.tsx`                                                                                                                      | N/A (UI)                                                                                  | `amountInWords` helper exists in `:agent:common`                    | **Low**                                                                   |
| **Axis CDM Locations & Challans**       | Dedicated tabs (`Axis Bank CDMs`, `Download Challans`)                                   | Both integrated inside `/credit/deposit-banks` (`CashBranches.tsx`, `DepositChallan.tsx` PDF)                                                       | `GET /credit/deposit-banks` + `GET /credit/deposit-banks/:id/branches`                    | Both integrated inside `Where to deposit` (`CreditScreens.kt`)      | **Low** (Note: Rudra fixes legacy's hardcoded `"delhi"` CDM filter)       |
| **Credit Request History & CSV**        | `Transaction History` tab (server-driven headers) + `/creditRequest` with CSV export     | `Today` tab + global `/reports` page (`reportColumns.ts:155-165`, CSV export)                                                                       | `GET /credit/requests` + `GET /reports`                                                   | `Today` tab + Reports module                                        | **Low**                                                                   |
| **Remitx tab**                          | Disabled (`activeStatus: "N"`)                                                           | Not present                                                                                                                                         | Not present                                                                               | Not present                                                         | **Low** (Dead/disabled in legacy)                                         |

---

## B.4 Contract Impact (Credit Request)

1. **TPIN on Credit Request Submit (Mandatory Standing Rule):**
   - **BFF (`bff/src/modules/credit/routes.ts`, `types.ts`):** Require `tpin` (6-digit string) on `POST /credit/requests` and call `factors.verifyTpin(session, r.body.tpin, ...)` before `service.create(...)` (note: the project rules §11 item 6 notes Core contract & simulator are unchanged because TPIN is verified in the BFF).
   - **BFF `authorize` hook (`routes.ts:77`):** Currently filters out `"tpin_setup"` (`profile.required.filter((item) => item !== "tpin_setup")`). Remove that filter so agents without TPIN setup are prompted to set up TPIN first.
2. **Edit `PENDING` Credit Request (if kept):**
   - **BFF:** Add `PATCH /credit/requests/:id` (with `tpin` + `idempotency-key`, allowing updates to `depositDate`, `utr`, `branch`, `branchCode`, `remarks`, `slipId` while `state === "pending"`).
   - **Core Contract & Simulator:** Add `PATCH /v1/transactions/:id` or `updateCreditRequest` if Core holds pending credit metadata; otherwise BFF + Core sync.
3. **Cancel Remarks & Missing Form Fields:**
   - **BFF (`types.ts`, `routes.ts`, `decisions.ts`):**
     - Add `remarks: z.string().min(1).max(140)` to `POST /credit/requests/:id/cancel` body and persist to `creditDecisions.note`.
     - Add `branchCode` (string, required or per-mode) and make `branchName` / `remarks` required if matching legacy strictly.
     - Adjust `30 days` deposit date window if legacy 12-month window is required.

---

## B.5 Proposed Build Order (Credit Request)

- **WP-C1 (BFF + Core Contract + Simulator):** Add mandatory TPIN verification on `POST /credit/requests` (and remove `tpin_setup` bypass), add `remarks` to `cancel`, add `branchCode` / `branch` / `remarks` schema updates, and add `PATCH /credit/requests/:id` (edit pending) if approved in Owner Q2. Run `pnpm core:generate` + `pnpm api:generate`.
- **WP-C2 (Web `apps/credit`):** Depends on WP-C1. Wire `TpinDialog` (via `useMoneyForm` or TPIN prompt) into `RequestForm.tsx`, add `Branch Name` & `Branch Code` fields, make `Remarks` required, add `Remarks` input to cancel dialog in `LoadWalletPage.tsx`, and add `Edit` action on `PENDING` rows if WP-C1 includes it.
- **WP-C3 (Android `:agent:credit`):** Depends on WP-C1. Set `tpinRequired = true` in `CreditViewModel.kt:432`, add `Branch Name` / `Branch Code` / required `Remarks` / cancel remarks dialog, and `Edit` pending flow if approved.

---

## B.6 Owner Questions (Credit Request)

1. **TPIN on Credit Request Submit:** Legacy has no TPIN/OTP on credit request, but the 14 Dec 2026 Standing Rule mandates TPIN on every money submit including incoming money (credit requests). **Recommendation:** Enforce TPIN on `POST /credit/requests` in BFF, Web, and Android (and remove the `tpin_setup` exemption in `bff/src/modules/credit/routes.ts:77`).
2. **Edit `PENDING` Credit Request:** Legacy lets agents edit a `PENDING` credit request (amount locked). Rudra only supports `Cancel`. **Recommendation:** Keep `Edit` for `PENDING` requests (with TPIN) so agents can fix a typo in UTR, slip, or branch without losing their queue position.
3. **Branch Name, Branch Code, Remarks & Slip Requirement:** Legacy requires `Branch Name`, `Branch Code`, and `Remarks` for all modes (and slip in New UI), whereas Rudra makes `Branch` cash-only/optional and `Remarks` + `Slip` optional. **Recommendation:** Make `Remarks` required (including on Cancel) and `Slip` required for `cash`/cheque (or all modes, matching New UI); confirm whether `Branch Name` + `Branch Code` are needed for non-cash modes (NEFT/RTGS/IMPS).
4. **Deposit Date Window:** Legacy allows 12 months (Classic) / 18 years (New); Rudra restricts to 30 days IST. **Recommendation:** Keep 30 days IST (or 90 days max) to limit stale reconciliation.
