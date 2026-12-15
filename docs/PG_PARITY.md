# PG Parity Inventory: Legacy `pg_module` → Rudra

- **Legacy baseline:** `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/pg_module/src` (HEAD `f854cbc0e`), scope `components_new/**` and its imports (Redux slices, services, utils, types, authorization, `App.tsx`, `AppContent.tsx`, `i18n.js`). `components_new/index_old_component.tsx` and `components_new/tabs_old/tabComponent.tsx` are included because `AppContent.tsx:7,9,327-331` still routes vertical/single-page modes through them.
- **Rudra baseline:** `apps/pg/src/*`, `bff/src/modules/pg/routes.ts`, `bff/src/core/contract/pg.ts`, `docs/CORE_CONTRACT.md`, `contracts/core-api/openapi.json`, `docs/core-handover/pg.md`, `mobile/android/agent/pg/**`, and the project's standing product rules.
- **Note on unverified items:** Legacy backend response schemas for dynamic-header reports (`header: Record<string, string>`, `dataList: any[]`) and server-driven `getMerchantStatus` / `getConfigData` / `getCategoryLimit` payloads cannot be verified from frontend code alone and are marked **unverified** where exact backend column keys/rules are not statically typed.

## 0. Owner scope (14 Dec 2026)

This decides the rest of the document. Where a later section recommends something else (for example moving DMP to `apps/dmt` in section 7), this section wins.

**Build (same flows and steps as legacy, Rudra UI and design), as PG tabs on web `apps/pg` and app `:agent:pg`:**

| Legacy module                                      | Section | Note                                                                                                                                                       |
| -------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pgmodule` (PG payment, Settle Now)                | 2.1     | Customer lookup, OTP, KYC, bank account, BIN, category, fee slabs, gateway checkout                                                                        |
| `pgSummary` (Settle Later, PG wallet)              | 2.2     |                                                                                                                                                            |
| Settle account                                     | 2.2     | Full destination account per Java question 99                                                                                                              |
| Add bank account                                   | 2.1     |                                                                                                                                                            |
| DMP (`SENDER_TRANSFER`)                            | 2.3     | Lives under PG as in legacy; reuse `apps/dmt` parts where they fit                                                                                         |
| Vendor transfer (`VENDOR_TRANSFER`)                | 2.3     |                                                                                                                                                            |
| Intra FT                                           | 2.4     | Includes the agent-entered fee                                                                                                                             |
| Add funds                                          | 2.5     | Gateway wallet top-up (single-page `addFunds/`). Incoming money, so TPIN applies                                                                           |
| Credit request                                     | 2.6     | Incoming money, so TPIN applies                                                                                                                            |
| Inter FT (push/pull between parent and sub-agents) | 2.5     | `AddFundsModal` + `PullReport`; mapped-agent list or mobile search, then push, pull or pull-any capped by the balances, as in legacy; TPIN on every submit |

**Skip:** BBPS and sub-BBPS inside PG (2.7), school bill, FASTag, MMT wallet, IRCTC, insurance booking, fingerprint device lots (2.8).

**Amount limits** come from server config per category (standing rule), never hard-coded input caps.

**Reports are server-driven (owner).** The backend decides which reports exist and can add, remove or reorder them without an app release:

- A report catalogue call returns the list of reports (id, label, filter params such as date range, status, search field) for the agent.
- A report data call returns the table as rows of strings: row 1 holds the column headers, rows 2 onward hold the data. The UI renders whatever arrives (any number of columns), with paging and CSV export, and adds nothing of its own.
- Optional per-row actions (invoice, details) are named by the backend in the same response.
- Section 2.9 lists the legacy reports only as the initial catalogue for the simulator.

---

## 1. Who uses it and how it is reached

### 1.1 Roles & Eligibility

- **Portal Agents / Merchants** whose login/merchant status check succeeds (`login_module/src/app/components/auth/login/loginComponents/formAgent.tsx:269-275`):
  - After agent login and `NODEHEADERDATA`, `login_module` calls `getMerchantStatus()` (`pgModuleService.ts:216-227`). If `apiResponseData.responseCode === "200"`, `sessionStorage.setItem("pgmodulevisible", "Y")` is set; otherwise `"N"`.
  - Role/category is read from `localStorage.getItem("category")` (`leftSidebar.tsx:112`).
- **Single-page / vertical-locked agents** (`AppContent.tsx:351-502`): `REACT_APP_*` env allowlists (`REACT_APP_FASTAG`, `REACT_APP_EDUCATION`, `REACT_APP_BOOKING`, `REACT_APP_IRCTC`, `REACT_APP_BIOMETRIC`, `REACT_APP_INSURANCE_BOOKING`, `REACT_APP_BILL_PAYMENTS`, `REACT_APP_ADD_MONEY`) override `serviceList` by `localStorage.getItem("agentId")` to expose a single vertical (or Insurance pair) instead of the full PG workspace.
- **Special test/feature-flagged agents** (`AppContent.tsx:542-588`): hardcoded agent IDs (`9871463877`, `7827915711`) receive extra tabs (`MMTwallet`, `IRCTCBooking`, `InsuranceDekho`, `InsuranceBooking`, `FingerPrint`).

### 1.2 Entry Points & Routing

1. **Dashboard tile** (`dashboard_module/src/app/components/serviceContainer/ServiceContainer.tsx:200,452-456,642-646`):
   - Tile label: `"Merchant Transaction"`, visible when `sessionStorage.getItem("pgmodulevisible") === "Y"`.
   - Clicking generates `visitId = crypto.randomUUID()`, stores `sessionStorage.setItem("pgVisitId", visitId)`, and navigates to `#/${visitId}`.
2. **Router guard & gateway return** (`login_module/src/routesConfig/AppRouterComponent.js:39-74`):
   - `PgVisitRoute` (`#/<visitId>`) validates `visitId === sessionStorage.getItem("pgVisitId")`, then renders shared `header`, `pg` (`pg_module`), and `footer`.
   - `PgReturnRoute` (`#/Pg?requestId=...&status=...&scope=...`) handles backend-built gateway return URLs and redirects to `#/${visitId}`.
3. **Module bootstrap** (`AppContent.tsx:344-706`):
   - `AppContentWrapper` calls `getMerchantStatusApi()` on mount, stores `pgsmid` in `sessionStorage`, extracts `mdrPlans`, filters out `creditrequest`, `add funds`, `intraft`, and `SettleC` from `serviceList` (setting boolean flags `isCreditRequest`, `isAddFunds`, `isIntraFT` instead), pins `DMP Transaction` first and `Vender Transaction` second (`AppContent.tsx:636-643`), and renders:
     - `<PgAddFunds />` if `isAddAccount()` (`REACT_APP_ADD_MONEY` includes `agentId`, `AppContent.tsx:322-323`);
     - `<Components />` (`index_old_component.tsx`) if `isOnlySchoolBill(serviceList, value)` is true (`SchoolBill`, `FASTag`, `PgBill`, `MMTwallet`, `FingerPrint`, `IRCTCBooking`, `InsuranceBooking`, `InsuranceDekho`; `tabs_old/tabComponent.tsx:11-23`);
     - `<ComponentsNew />` (`components_new/index.tsx`) otherwise.
   - On return from payment (`sessionStorage.getItem("pgTxnId")` & `isPayment === "Y"`), `AppContentChild` waits `10s + 10s` (`handleFetchStatusDelay`, `AppContent.tsx:267-273`), calls `pg/getStatus`, shows `CustomSwalModal`, and if `pgBillPayload` exists in `sessionStorage`, auto-executes `billPay` and opens `BillInvoiceComponent`.
   - On return from DigiLocker (`digiLockerUrl` + `digilockerRequestId` + `documentsFetched !== "Y"` & `isPayment === "N"`), `AppContentChild` calls `fetchDocumentsApi` and dispatches `RECALLUSERDETAILS` (`AppContent.tsx:122-157,247-253`).

### 1.3 Left Sidebar (`leftSidebar.tsx:1-718`) & Top Tabs (`components_new/index.tsx:16-23`, `tabs/tabComponent.tsx`)

- **Left Sidebar (`leftSidebar.tsx`)** (hidden/minimal `isMinimal=true` in `PgAddFunds`):
  1. **Balance Card** (`leftSidebar.tsx:285-412`):
     - Displays `Available Balance` (`userWalletBalance` from `getAgentBalance`), agent first name.
     - Action buttons:
       - `Settle` (always shown unless `isMinimal`) → opens `NonDismissibleModal` with `SettleAccountForm` (`stype="PA"`).
       - `Inter FT` (shown if `isAddFunds`) → opens `AddFundsModal` (`AddFundsReport` / `AddFundSubmit`).
       - `{intraFTDisplayName}` (default `"FTI"`, shown if `isIntraFT`) → opens `IntraFTModal` (`IntraFTForm`).
       - `Request` (shown if `isCreditRequest`) → opens `CreditRequestModal` (`CreditRequestForm`).
  2. **Quick Stats Card** (`leftSidebar.tsx:417-545`):
     - Period toggle chips: `Daily` (`DAILY`) | `This Month` (`MONTHLY`), calling `GET /txnSummary` with `servicetype` header.
     - Displays category totals (`nkash` rendered as `BILL PAYMENTS`, camelCase split otherwise) + note: `"The shown data may vary from actual data."`.
  3. **Reports Card** (`leftSidebar.tsx:546-663`):
     - Heading `"Reports"` (clickable to open History tab if `Ledger` tab exists).
     - Fixed 6 quick-links (filtered by `serviceList` active status):
       1. `Settle Now Report` (`tabIndex: 0`, if `PgModule` active)
       2. `Ledger Report` (`tabIndex: 1`, always if any `ledger` tab exists)
       3. `Settle History` (`tabIndex: 2`, if `PaModule` active)
       4. `Payment History` (`tabIndex: 3`, if `PaModule` active)
       5. `Commission Report` (`tabIndex: 4`, always)
       6. `Bill Payment` (`tabIndex: 5`, if `MtrBill` active)
- **Main Tabs in `ComponentsNew`** (`components_new/index.tsx:16-23`, `AppContent.tsx:636-643`):
  1. `DMP Transaction` (`<Dmp />`, pinned 1st, display name from API or `"Transfer"`)
  2. `Vender Transaction` (`<VenderTransfer />`, pinned 2nd, display name from API or `"V Transfer"`)
  3. `PgModule` (`<PgModule />`, Settle Now / Customer-anchored PG)
  4. `PaModule` (`<PgSummary serviceType="PA" />`, Settle Later / Agent-anchored PG)
  5. `Ledger` (`<History />`, 11-tab Reports hub)
  6. `MtrBill` (`<Enkash />`, BBPS / sub-BBPS)
- **Tabs in `Components` (`index_old_component.tsx:19-27`)**:
  - `SchoolBill`, `FASTag`, `PgBill` (`<Enkash />` with `sessionStorage.setItem("pgbill", "Y")`), `MMTwallet` (`Transit`), `IRCTCBooking` (`IRCTC`), `InsuranceBooking` (`Insurance`), `InsuranceDekho` (external redirect), `FingerPrint` (Biometric bulk lot).

---

## 2. Feature Inventory (Legacy `pg_module/src`)

### 2.1 PG Payment — Customer-Anchored / Settle Now (`PgModule` + `AddAccountForm` + `PgSummary(PG)` + `DataModal`)

- **Files:** `components_new/modules/pgmodule/index.tsx`, `addAccountForm/index.tsx`, `userProfile/index.tsx`, `modules/pgSummary/index.tsx`, `pgSummaryTxnForm/*`, `modules/modals/dataModal/index.tsx`, `utils/paymentUtils.ts`, `utils/validation.ts`, `utils/minMaxAmountValidation.ts`.
- **Purpose:** Onboard a customer (mobile, OTP, DigiLocker KYC, email, bank account with penny-drop + OTP/activation) and collect a card/PG payment settled directly to the customer's verified bank account.
- **Step-by-Step Flow:**
  1. **Customer Tab** (`pgmodule/index.tsx:278-441`):
     - Enter 10-digit customer `mobileNumber` → `Submit` calls `GET searchUser`.
     - If user exists (`responseData._id`): calls `GET getAccounts` (`serviceType: "PG"`). Shows `Digilocker` & `RMN Verified` chips + `Personal Details` (Registered Mobile, Email, Name; `Update Profile` button if email missing) + `Account Details` (masked account number `maskString`, holder name, bank name, IFSC) or `Add Account` button.
     - If user needs OTP (`responseData.otpRefId`): shows 6-digit `OTP` field (`type="password"`, SHA-512 hashed via `CryptoJS.SHA512`) → `POST verifyOtp` (`service: "ONBOARDING"`).
     - If `verifyOtp` returns `responseCode == "402"` (DigiLocker required, `pgmodule/index.tsx:215-242`): calls `GET getDigiLockerUrl` (`webhookUrl`), encrypts store to `sessionStorage("moduleData")`, sets `isPayment="N"`, and redirects `window.location.href = digiLockerUrl`. On return, `AppContentChild` calls `GET fetchDocuments` and reloads user.
  2. **Add Account** (`addAccountForm/index.tsx:44-357`):
     - Loads `getIfscBankList()` (`https://commoncls.rapipay.com/ifscLookUp/bankList`).
     - Fields: `Bank Name` (Autocomplete, auto-fills IFSC prefix), `Account Number` (6–40 chars alphanumeric), `IFSC Code` (`/^[A-Za-z]{4}[A-Za-z0-9]{7}$/`, uppercase), `Account Type` (`Savings` | `Current`).
     - Submit calls `POST addAccount` (penny drop) → opens `ConfirmationModal` → `Confirm` calls `GET activateBankAccount` → refreshes `getAccounts` and balance.
  3. **Transaction Tab** (`pgSummary/index.tsx:53-740`, `PaymentDetailsForm.tsx`, `PaymentSummaryCard.tsx`):
     - Renders `PgSummary` with `serviceType="PG"`.
     - Fields:
       - `Select Bank` (optional BBPS `CREDIT_CARD` biller Autocomplete from `billersByCategoryApi` + `"Other"`; when `lastDigits` (4), `mobileNumber` (10), and `selectedBiller` are present, auto-calls `billFetchApi`).
       - `Last 4 Digits of Card` (`/^\d{4}$/`, required).
       - `First 6 Digits of Card` (`/^\d{6}$/`, required; triggers `GET cardDetailsByBin` and displays card brand badge; rejects unsupported brands via `isCardBrandInCharges` + `CustomSwalModal`).
       - `Payment Category` cards (shown after valid 6-digit BIN; options from `cardDataByBin.TRANSACTION_TYPES`, e.g. `TRAVEL`, `UTILITY`, `FASTAG`, `FASTAGV1`, `EDUCATION`; selecting triggers `GET pg/getTransactionCharges` and renders `card_scheme` + `total_mdr%` grid).
       - `Amount` (`maxLength: 6`, regex `/^[1-9]\d*$/`, validated against `PAAMOUNT[transactionType]` min/max/multiples; if invalid/out-of-range, `generateSuggestions` renders 5 clickable suggestion chips).
       - `MarkUp (%)` (disabled, default `0.00`).
     - Summary card shows: `Amount`, `Processing Fee`, `Category`, `Card Type`, `Payable Amount` (`amount - processingFee`).
     - `Proceed to Payment`: if `searchedUserData.email` is missing, opens `UserProfileForm` modal (`POST updateProfile`) first (`pgSummary/index.tsx:499-506`); otherwise opens `DataModal`.
  4. **Transaction Confirmation + OTP + Gateway Launch** (`DataModal`, `modals/dataModal/index.tsx:42-318`):
     - Displays key-value summary table (masked account, holder name, bank, IFSC, transactionType, BIN, last 4, brand, category, issuer, type, amount, markUp, MDR, settlementAmount).
     - Step 1: `Send OTP` → `POST sendOtp` (`serviceType: "TRANSACTION"`, `service: "PG"`).
     - Step 2: Enter 6-digit OTP → `POST verifyOtp` (SHA-512 hashed).
     - On OTP success: `POST pg/createUrl` (`serviceType: "pgServiceSettleNow"`). Launches `RAZORPAY` (`checkout.razorpay.com`), `CASHFREE`, `BIZASSIST`, `WORLDLINE` (Paynimo), or auto-submits `formHtml`.
     - Return handling (`AppContent.tsx:159-206,267-273`): waits 20s (`10s + 10s`), calls `POST pg/getStatus`, shows `CustomSwalModal`.
  5. **History Tab** (`pgmodule/index.tsx:614-616`): embeds `<TabularReport sType="PG" />`.
- **Legacy Limits (`minMaxAmountValidation.ts:1-62`):**
  - `TRAVEL`: ₹1,000–₹15,000 | `UTILITY`: ₹1,000–₹2,00,000 | `FASTAG`/`FASTAGV1`: ₹1,000–₹15,000 | `EDUCATION`: ₹10,000–₹1,00,000 | `ADD_FUNDS`: ₹200–₹5,000 (multiples of 100).

### 2.2 PG Summary — Agent-Anchored / Settle Later (`PaModule` + `SettleAccountForm` + `SettlementModal`)

- **Files:** `components_new/modules/pgSummary/index.tsx` (`serviceType="PA"`), `settleAccountForm/index.tsx`, `modals/settlementDataModal/index.tsx`, `modals/settlementModal/index.tsx`.
- **Purpose:** Collect card payments into the agent's PG wallet (`pgServiceSettleLater`), and settle wallet funds to a bank account via penny-drop + charge quote + settlement payout.
- **Differences vs `PG` (`serviceType="PG"`):**
  - `PaymentDetailsForm.tsx:189-224` shows an editable 10-digit `Mobile Number` input (`/^[6-9]\d{9}$/`) directly on the form (no customer search/OTP/DigiLocker/email gate).
  - Confirmation uses `SettlementDataModal` (no customer OTP step; `Proceed` directly calls `POST pa/createUrl`).
- **Settle Account Flow** (`leftSidebar.tsx:669-679`, `settleAccountForm/index.tsx`, `modals/settlementModal/index.tsx`):
  1. Clicking `Settle` on Balance Card opens `SettleAccountForm`: fields `Bank Name` (Autocomplete), `Account Number` (6–40 alphanumeric), `IFSC Code`, `Account Type` (`Savings` | `Current`).
  2. Submit calls `POST pa/pennyDrop` (`stype="PA"`).
  3. Opens `SettlementModal` showing verified account details, available balance (`userWalletBalance - 5` penny-drop reserve), `Amount` input (`AmountInputWithMax`), and `settlement/charges` breakdown (`Service Fee`, `GST`).
  4. `Proceed` calls `POST pa/settlement` (`settlementAmount`, `charges`, account details) and refreshes balance.

### 2.3 DMP (`DMP Transaction`) & Vendor Transfer (`Vender Transaction`)

- **Files:** `components_new/modules/dmp/*`, `services/dmp/dmpService.ts`, `redux/dmpSlice.ts`, `components_new/modules/venderTransfer/*`, `services/vender/venderService.ts`, `redux/venderSlice.ts`.
- **Purpose:** Send money from PG wallet (`serviceType: "pgServiceSettleLater"`, `settlementSource: "DMBSERVICE"`) to a sender/vendor's bank beneficiaries via IMPS. Both modules share identical flows and endpoints, differing only by `serviceName`: `"SENDER_TRANSFER"` (DMP) vs `"VENDOR_TRANSFER"` (Vendor).
- **Step-by-Step Flow:**
  1. **Search Sender/Vendor** (`dmp/index.tsx:78-124`): Enter 10-digit `rmn` (`/^[6-9]\d{9}$/`). Auto-triggers `POST /dmp/getSenderDetails`.
     - `200`: displays sender details, daily/remaining limits, beneficiary list, and `Verify & Add Beneficiary` form.
     - `201`: opens `SenderDetailsDialog` (view mode) → `Send OTP` (`POST /dmp/sendOtp`) → `OtpDialog` (`POST /dmp/verifyOtp`).
     - `202`: opens `SenderDetailsDialog` (register mode) → fields: `senderMobile` (10 digits), `firstName` (min 2 alpha), `lastName` (min 2 alpha, != firstName), `dob` (18–120 yrs), `gender`, `pincode` (6 digits, auto-fetches `REACT_APP_PINCODE_URL`), `stateName`, `address1`, `address2` (optional), `district`, `city`, `documentType` (`getDocumentType`), `idNumber` (12-digit Aadhaar or 10–15 char Voter ID) → `POST /dmp/registerSender`.
  2. **Add Beneficiary (Verify & Add)** (`AddBeneficiaryForm.tsx`, `dmp/index.tsx:184-237`):
     - Fields: `Bank Name` (Autocomplete), `Account Number` (min 6), `IFSC Code` (`/^[A-Za-z]{4}[A-Za-z0-9]{7}$/`), `Beneficiary Name` (`nickName`).
     - Calls `GET /dmp/pennyDropFee` → opens `VerifyAddConfirmDialog` (shows penny-drop fee + GST).
     - Confirm calls `POST /dmp/addBeneficiary` → opens `addBeneConfirmModal` with bank-returned `beneficiaryName` → Confirm calls `POST /dmp/verifyBeneAccount`.
  3. **Delete Beneficiary** (`dmp/index.tsx:239-271`): `Delete` button on beneficiary card → Swal confirm → `POST /dmp/deleteBeneAccount`.
  4. **Transfer (IMPS)** (`TransferDialog.tsx`, `dmp/index.tsx:273-363`):
     - `IMPS` button on verified beneficiary (`NEFT` button is rendered `disabled`, `BeneficiaryList.tsx:109-121`).
     - `TransferDialog` fields: `Account Holder Nick Name` (editable, max 50 chars), `Amount` (validated against `minAmount`..`min(txMax, dailyLimit - transactedAmount)`), `Merchant OTP` switch (`isMerchantotp: "Y" | "N"`).
     - Submit calls `GET /dmp/settlementCharges` (amount in header) → opens `TransactionConfirmDialog` showing fee breakdown.
     - Confirm sends OTP (`POST /dmp/sendOtp`, `serviceType: "VERIFY_TRANSACTION"`, `isMerchantOtp`) → `OtpDialog` (`POST /dmp/verifyOtp`, checks `verified !== false` and handles OTP exhaustion).
     - On OTP success: calls `POST /dmp/transferAmount` (`transferType: "IMPS"`).
     - Displays `DmpInvoiceModal` (`DmpReceipt`) whenever `slipData` is returned (success or failure), refreshes balance and `RecentTransaction` (`GET /dmp/history` with `LAST_FIVE` / `SEARCH`).

### 2.4 Intra FT (`IntraFTModal` / `IntraFTForm`)

- **Files:** `components_new/modules/IntraFT/index.tsx`, `IntraFTForm.tsx`, `services/intraFT/intraFTService.ts`.
- **Purpose:** Peer-to-peer PG wallet transfer to another agent/merchant by RMN with a fixed 0.2% fee + agent-entered custom charge %.
- **Step-by-Step Flow:**
  1. Opened from Balance Card button (`{intraFTDisplayName}`, default `"FTI"`).
  2. **Step 1 — Fetch Recipient:** Enter 10-digit RMN (`/^[6-9]\d{9}$/`), blocks self-transfer (`ownRmn` or `agentId === getPgSmid()`). Auto-triggers on 10 digits or via `Fetch` button → `POST /intraFt/getMerchantDetails` → displays `agentName`, `zone`, `rmn` + `Change` link.
  3. **Step 2 — Amount & Charges:**
     - Displays `Wallet Balance`.
     - `Amount` (`^\d{0,7}(\.\d{0,2})?$`, > 0, up to 7 digits + 2 decimals).
     - `Fixed charge`: `0.2%` (read-only).
     - `Custom charge (%)`: `0`–`100` (required).
     - Computes in integer paise: `finalPaise = amountPaise - fixedChargePaise - customChargePaise`; requires `finalPaise > 0` and `finalPaise <= walletBalancePaise`.
     - `Proceed` → Swal confirmation → `POST /intraFt/transfer` (`amount`, `appliedFee`, `remitterId`, `beneficiaryId`) → refreshes balance and closes.

### 2.5 Inter FT / Add Funds (`AddFundsModal` & `PgAddFunds`)

There are **two distinct** legacy "Add Funds" features:

1. **Inter FT Modal (`modules/AddFunds/index.tsx` → `reports/AddFundSubmit/index.tsx` + `modals/PullReport/index.tsx`)**:
   - Opened via `Inter FT` button on Balance Card (`isAddFunds === true`).
   - Lists mapped agents (`GET ${CR_API_URL}/fundtransfer/agentList`) or searches by 10-digit `mobileNumber` (`GET ${CR_API_URL}/fundtransfer/searchMerchant`).
   - Fetches each listed agent's balance and opens `PullModal` in `push`, `pull`, or `pull_any` mode to transfer funds between parent and sub-agent (`POST ${CR_API_URL}/fundtransfer/addFunds`), capping amount at `remaining` / `agentBal` / `userWalletBalance`.
2. **Single-Page Add Funds (`components_new/addFunds/index.tsx` & `component/index.tsx`)**:
   - Shown instead of `ComponentsNew` when `REACT_APP_ADD_MONEY` includes `agentId`.
   - `Amount` field (`/^[1-9]\d*$/`, `MIN: 200`, `MAX: 5000`, multiple of `100`).
   - `Proceed` → `TxnModal` confirmation → `POST pa/createUrl` (`transactionType: "TXN_RAZORPAY"`, `serviceType: "pgServiceSettleLater"`) → launches Razorpay/Cashfree/BizAssist/Worldline.
   - Includes quick-redirect cards to `Insurance` (`getInsuranceDekhoRedirectApi`), `IRCTC`, and `BBPS` (`/billpayment`).

### 2.6 Credit Request (`modules/creditRequest/index.tsx`)

- **Files:** `components_new/modules/creditRequest/index.tsx`, `modals/creditRequestModal/index.tsx`.
- **Purpose:** Request wallet credit against a bank deposit slip.
- **Fields (`NewcreditRequest` schema, `validation.ts:510-535`):**
  - `Amount*` (numeric, `maxLength: 7`, i.e. 7-digit cap, no leading zeros).
  - `Date of Deposit*` (`DatePicker`, `YYYY-MM-DD`, min 1 year ago, max today, read-only input).
  - `Bank Name*` (Autocomplete from `POST ${env.REACT_APP_WEBAPI_URL}/crnf/banklist`, `serviceType: "GET_MY_CREDIT_BANKS"`).
  - `Branch Name*` (alpha + spaces, max 56).
  - `Branch Code*` (alphanumeric, max 15).
  - `Payment Mode*` (RadioGroup parsed from `selectedBankObj.bank2bankLimit.split("-")`).
  - `Transaction Id*` (alphanumeric, max 25, disabled until bank & payment mode selected; resets when mode is `NETBANKING`).
  - `Transaction Slip*` (`File`, `.jpg`/`.jpeg`/`.png` only, validated via `Image.onload`, preview & delete icons).
  - `Remarks*` (max 250 chars, `[A-Za-z0-9., ]`).
- **Flow:** `Submit` → Swal confirm (`"Are you sure?"`) → `POST ${CR_API_URL}/credit/request` (`multipart/form-data`, `serviceType: "CREDIT"`, `state`). Note: `"Remark: Credit Approval takes up to 30 mins"`.

### 2.7 BBPS & Sub-BBPS (`modules/bbps/*`)

- **Files:** `Bbps.tsx`, `subBbps/SubBpps.tsx`, `SubBppsForm.tsx`, `SubBbpsDynamicForm.tsx`, `shared/QuickPayModal.tsx`, `shared/OtpDialog.tsx`, `shared/InvoiceModal.tsx`, `transactionHistory/*`, `services/bbps/bbpsService.ts`.
- **Purpose:** Enkash BBPS bill fetch & payment (`GET /enkash/Mer/V1/billerCategory`, `billersByCategory`, `POST billFetch`, `GET getServiceFee`, `POST billPay`) with dynamic regex-validated biller parameters (`InputParams`), `QuickPayModal` (amount in words, `EXACT_AND_BELOW` validation, max 6 digits before decimal), `OtpDialog` (6-digit TPIN hashed via `SHA-256`!), and `TransactionHistory` date-range table + `InvoiceModal`.
- **PG-Specific Mode (`pgbill === "Y"`):** When opened from the `PgBill` tab (`ComponentsNew` or `Components`), `OtpDialog.tsx:123-187` saves `pgBillPayload` to `sessionStorage` and routes payment through `POST pa/createUrl` (card-only Razorpay/Cashfree/BizAssist/Worldline checkout); upon gateway return (`AppContent.tsx:177-180,208-233`), `AppContentChild` automatically executes `billPay(pgBillPayload)` and opens `BillInvoiceComponent`.

### 2.8 Single-Page / Vertical Modules (`tabs_old` / `index_old_component.tsx`)

1. **School Bill / College Fee (`modules/schoolBill/*`):**
   - Tabs: `College Fee` | `Payment History` (`TabularReport sType="PA"`).
   - Fields: `schoolName` (college dropdown/text), `rollNo`, `studentName`, `branch`, `semester` (`Semester 1`–`8`), `tuitionFee`, `libraryFee`, `labFee`, `examFee`, `totalFee`. Calls `POST /config/education`, opens `SchoolTxnModal` → `POST pa/createUrl`.
2. **FASTag (`modules/fastTag/*`):**
   - Tabs: `Activate Fast Tag` | `Recharge Fast Tag` | `Payment History` (`TabularReport sType="PA"`).
   - `Activate Fast Tag` (`fastTagSearch.tsx`): fields `fastTagId`, `vehicleNumber`, `vehicleType` (`CAR`/`BUS`/`TRUCK`), `ownerName`, `mobileNumber`, `documentFile`. Currently a legacy stub that shows `"Please provide Tag Id generated by RapiPay"` after 2s (`fastTagSearch.tsx:53-65`).
   - `Recharge Fast Tag` (`fastTagBill.tsx`): mutually exclusive `vehicleNumber` (max 12) or `chasisNumber` (max 20), `amount` (positive, max 500), `paymentMethod` (`Credit Card`) → `TxnModal` → `POST pa/createUrl`.
3. **MMT Wallet / IRCTC / Insurance Booking (`modules/mmtWallet/*`):**
   - Single tab `{type} Booking` (`Transit`, `IRCTC`, `Insurance`) rendering `MmtHistory` (date-range search + `TabularReport`-style table with PG pay action via `TxnModal` → `pa/createUrl`).
4. **Fingerprint Device Bulk Sale (`modules/fingerprintDevice/*`):**
   - Displays 4 UIDAI-certified L1/E3 biometric scanners (`MANTRA` ₹3,100, `MORPHO` ₹3,800, `STARTEK` ₹3,260, `EVOLUTE` ₹3,000), sold strictly in **lots of 50 devices** (₹1,50,000–₹1,90,000).
   - `SELECT THIS LOT` → `DeviceTxnModal` → `POST pa/createUrl` (`serviceType: "pgServiceSettleLater"`).

### 2.9 Reports Hub (`modules/reports/history/index.tsx` + 11 Report Views)

All reports under `History` (`history/index.tsx:48-106`, up to 6 visible tabs + `More` dropdown) use dynamic backend-supplied `header: Record<string, string>` and `dataList: any[]`, MUI `TablePagination` (default 10 rows/page, `5/10/25/50` where configured), and `CSVLink` export (fetching `pagesize: totalRecords` on export):

| #   | Report Name               | Component (`modules/reports/...`)        | Legacy API Endpoint                                                                   | Filters & Features                                                                                           |
| --- | ------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 1   | **Settle Now Report**     | `tabularReport/index.tsx` (`sType="PG"`) | `GET pg/reports`, `GET searchTransaction/PG`                                          | `fromDate`, `toDate`, `searchValue` (mobile), `status` (`ALL`/etc.), field search (`txnId`/etc.), CSV export |
| 2   | **Ledger Report**         | `ledgerReport/index.tsx`                 | `GET ledgerData`                                                                      | `from`, `to` (max 31-day range, last 30 days), CSV export                                                    |
| 3   | **Settle History**        | `paLedgerReport/index.tsx`               | `GET pa/settlementReport` (`ALL`) / `pa/pendingSettlement`, `GET searchSettlement/PA` | `fromDate`, `toDate`, `status`, field search, CSV export, row action to `SettlementModal`                    |
| 4   | **Payment History**       | `tabularReport/index.tsx` (`sType="PA"`) | `GET pa/reports`, `GET searchTransaction/PA`                                          | `fromDate`, `toDate`, `status`, field search, CSV export                                                     |
| 5   | **Commission Report**     | `commissionReport/index.tsx`             | `GET /commisionReport`                                                                | `fromDate`, `toDate`, CSV export                                                                             |
| 6   | **Bill Payment**          | `billPayemntReport/index.tsx`            | `GET /enkash/Mer/V1/...` (via `bbpsSlice`)                                            | `fromDate`, `toDate`, client search, `InvoiceModal` per row                                                  |
| 7   | **Credit Request Report** | `creditRequestReport/index.tsx`          | `GET ${CR_API_URL}/credit/getCreditReports`                                           | `fromDate`, `toDate`, slip preview modal (`VisibilityIcon`), CSV export                                      |
| 8   | **Inter FT**              | `PullReport/index.tsx`                   | `GET ${CR_API_URL}/fundtransfer/report`                                               | `fromDate`, `toDate`, CSV export, row action opening `PullModal`                                             |
| 9   | **Intra FT History**      | `IntraFtReport/index.tsx`                | `GET ${DMP_URL}/intraFt/history`                                                      | `fromDate`, `toDate` (default last 7 days), server pagination                                                |
| 10  | **Ecollect Report**       | `EcollectReport/index.tsx`               | `GET /eCollectReport`                                                                 | `fromDate`, `toDate`, CSV export                                                                             |
| 11  | **DMP Report**            | `DmpReport/index.tsx`                    | `GET ${DMP_URL}/dmp/history` (`SEARCH`)                                               | `fromDate`, `toDate` (default last 7 days), server pagination, `DmpInvoiceModal` slip per row                |

_(Exact backend column keys in `header` for reports 1–11 are **unverified** from frontend code alone because columns are rendered dynamically from `Object.keys(reportHeaders)`.)_

---

## 3. Which of these belong to PG in Rudra

| Legacy Feature                                                                       | Rudra Placement                                    | Rationale                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PG Payment — Settle Now (`pgmodule` + `pgSummary(PG)` + `DataModal`)**             | **PG remote** (`apps/pg`)                          | Core customer-anchored PG collection flow (customer lookup, OTP, DigiLocker KYC, email, bank account, BIN + category + fee slabs + gateway checkout).                                                                                                                     |
| **PG Payment — Settle Later (`PaModule` / `pgSummary(PA)` + `SettlementDataModal`)** | **PG remote** (`apps/pg`)                          | Core agent-anchored PG collection into PG wallet.                                                                                                                                                                                                                         |
| **Settle Account (`SettleAccountForm` + `SettlementModal`)**                         | **Already in Rudra `settlement` (gaps)**           | Rudra `apps/settlement` + `bff/src/modules/settlement` handles bank settlement, but PG's `PaModule` balance settlement and full destination account display need alignment.                                                                                               |
| **PG Balance Card & Quick Stats (`leftSidebar.tsx`)**                                | **PG remote** (`apps/pg`)                          | PG wallet balance, Daily/Monthly stats, and PG quick actions belong in PG Today/Collect header & summary.                                                                                                                                                                 |
| **DMP (`SENDER_TRANSFER`) & Vendor Transfer (`VENDOR_TRANSFER`)**                    | **Already in Rudra `dmt` (gaps) or PG remote**     | Rudra `apps/dmt` covers BC DMT (sender/beneficiary/Verify&Add/IMPS/receipt), but lacks PG-wallet-backed `VENDOR_TRANSFER`, `isMerchantotp` toggle, and PG DMP Report. Decide whether Vendor Transfer lives in `apps/pg` or `apps/dmt`.                                    |
| **Intra FT (`IntraFTModal` + `IntraFtReport`)**                                      | **Already in Rudra `network` (gaps)**              | Rudra `apps/network` (`bff/src/modules/network/routes.ts`) already has `lookupNetworkRecipient`, `quoteNetworkTransfer`, `createNetworkTransfer`, `listNetworkTransfers`, but lacks custom agent-entered % fee (`appliedFee`).                                            |
| **Inter FT (`AddFundsModal` / `PullReport`)**                                        | **New capability in Rudra `network` or PG remote** | Parent/sub-agent push & pull fund transfers (`fundtransfer/addFunds`, `report`) are not in Rudra `network` or `pg` yet.                                                                                                                                                   |
| **Single-Page Add Funds (`addFunds/`)**                                              | **PG remote** (`apps/pg`)                          | Wallet top-up via PG gateway (Razorpay/Cashfree/etc.) in multiples of ₹100.                                                                                                                                                                                               |
| **Credit Request (`creditRequest` + Report)**                                        | **Already in Rudra `credit` (parity ok)**          | Rudra `apps/credit` + `bff/src/modules/credit/routes.ts` already implements deposit banks, branches, slip upload, create/list/cancel credit request (needs TPIN per 14 Dec standing rule).                                                                                |
| **BBPS / Sub-BBPS (`bbps` + `Bill Payment` report)**                                 | **Already in Rudra `bbps` (gaps: `pgbill=Y`)**     | Rudra `apps/bbps` covers bill fetch/pay/history; only the `pgbill=Y` (PG-funded bill pay) bridge is missing.                                                                                                                                                              |
| **Fingerprint Device Bulk Sale (`fingerprintDevice`)**                               | **Already in Rudra `devices` (gaps)**              | Rudra `bff/src/modules/devices/routes.ts` has single-device booking (`createDeviceBooking`), not 50-unit bulk PG checkout.                                                                                                                                                |
| **School Bill (`schoolBill`), FASTag (`fastTag`), MMT/IRCTC (`mmtWallet`)**          | **New Rudra service(s) or drop**                   | Vertical-locked single-page PG checkout flows; not part of core PG collection. (`FASTag` recharge is already in Rudra `bbps`/`recharge`.)                                                                                                                                 |
| **Reports (`Ledger`, `Commission`, `Ecollect`, PG/PA/DMP/IntraFT/Pull)**             | **Rudra `reports` + PG remote**                    | `Ledger` → `wallet`/`reports`; `Commission` → `commission`; `Bill Payment` → `bbps`; `Credit Request` → `credit`. PG-specific reports (`Settle Now`, `Settle History`, `Payment History`, `Ecollect`, `DMP`, `IntraFT`, `Pull`) belong in `apps/pg` + unified `/reports`. |

---

## 4. Gap Table vs Rudra PG

| Feature / Screen / Field                                          | Legacy Behaviour (`pg_module`)                                                                                  | Rudra Web (`apps/pg`)                                                                             | Rudra BFF / Core Contract                                                                           | Rudra Android (`:agent:pg`)       | Severity   |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------- | ---------- |
| **Customer-anchored PG (`PgModule`)**                             | Customer mobile search → OTP → DigiLocker KYC → Email update → Customer bank account add/penny-drop/activate    | Missing (agent-only)                                                                              | Missing (`/pg/*` has no customer, OTP, DigiLocker, or profile endpoints)                            | Missing                           | **High**   |
| **PG Mode split (`Settle Now` vs `Settle Later`)**                | Two tabs (`PgModule` = `PG`, `PaModule` = `PA`)                                                                 | Single `Collect` flow (`wallet` vs `bank` destination)                                            | Single `createPgSession` with `accountId \| null`                                                   | Same single flow                  | **Medium** |
| **Card Details & BBPS CC Biller (`PaymentDetailsForm`)**          | `lastDigits` (4), `bin` (6), optional `CREDIT_CARD` biller select + `billFetch`                                 | Only `bin` (6–8 digits) for card; no `lastDigits`, no CC biller fetch                             | `lookupPgBin` takes `bin` only; no `last4` or `billFetch`                                           | Same (`bin` only)                 | **Medium** |
| **Payment Categories & MDR Grid**                                 | `TRANSACTION_TYPES` cards (`TRAVEL`, `UTILITY`, `FASTAG`, `EDUCATION`) + `card_scheme` MDR% grid                | Static `feeSlabs` list in sidebar                                                                 | `PgConfig.feeSlabs` has `method`, `cardType`, `minAmount`, `maxAmount`, `basisPoints` (no category) | Same (`feeSlabs`)                 | **Medium** |
| **Amount Suggestions & Category Limits**                          | Per-category min/max + 5 clickable suggested amounts                                                            | Global `minAmount`–`maxAmount` only                                                               | Global `PgConfig.minAmount`/`maxAmount`                                                             | Same                              | **Low**    |
| **OTP before PG Settle Now (`DataModal`)**                        | Customer OTP (`sendOtp`/`verifyOtp`) before `createUrl`                                                         | TPIN only (no customer OTP)                                                                       | `createPgSession` verifies agent TPIN in BFF                                                        | TPIN only                         | **Medium** |
| **Destination Account Details on Payouts/Reports**                | Full account number (`beneficiaryAcount`), holder name, bank name, IFSC                                         | `accountLast4` + `ifsc` on accounts; `accountLast4` only on payments/receipts                     | `PgPayment` & `PgAccount` return `accountLast4` only (Java Q99)                                     | `accountLast4` only               | **High**   |
| **Add Account — Bank Name, Account Type, Penny Drop**             | `Bank Name` (IFSC lookup), `Account Number`, `IFSC`, `Account Type` (`Savings`/`Current`), penny-drop + confirm | `holderName`, `accountNumber`, `ifsc` + OTP verify (no bank name, no account type, no penny-drop) | `pgAddAccountSchema` (`holderName`, `accountNumber`, `ifsc`) + OTP verify                           | Same                              | **Medium** |
| **PG Wallet Settle (`SettleAccountForm` + `SettlementModal`)**    | Penny-drop + `settlement/charges` + `pa/settlement`                                                             | In separate `apps/settlement`, not linked from PG                                                 | Separate `/settlement/*` module                                                                     | Separate `:agent:settlement`      | **Medium** |
| **Quick Stats Card (Daily / Monthly)**                            | `GET /txnSummary` (`DAILY` / `MONTHLY`)                                                                         | Missing                                                                                           | Missing                                                                                             | Missing                           | **Medium** |
| **DMP & Vendor Transfer (`SENDER_TRANSFER` / `VENDOR_TRANSFER`)** | Full sender KYC/OTP, Verify&Add bene, IMPS, `isMerchantotp`, slip, history                                      | Missing in `apps/pg` (`apps/dmt` covers BC DMT)                                                   | Missing in `pg` (`/dmt/*` exists separately)                                                        | Missing in `:agent:pg`            | **High**   |
| **Intra FT & Inter FT (Pull/Push)**                               | `IntraFTModal` (0.2% + custom % fee) + `AddFundsModal` (`PullReport` + `PullModal`)                             | Missing in `apps/pg` (`apps/network` has basic transfer)                                          | Missing custom fee & pull-fund request                                                              | Missing in `:agent:pg`            | **High**   |
| **Single-Page Add Funds (`addFunds/`)**                           | ₹200–₹5,000 (multiples of 100) via PG gateway                                                                   | Missing                                                                                           | Missing                                                                                             | Missing                           | **Medium** |
| **Ecollect Report & PG/PA Reports**                               | 11 report tabs + CSV export + slip modals                                                                       | Single `Today` tab + `/reports?service=pg`                                                        | `listPgPayments` only                                                                               | `PgReportsScreen` (payments only) | **High**   |
| **BBPS `pgbill=Y` & Verticals (School, FASTag, MMT, Devices)**    | PG-funded BBPS + 4 vertical modules                                                                             | Missing                                                                                           | Missing                                                                                             | Missing                           | **Medium** |
| **Standing Rules (TPIN, Field Errors, MSG-1)**                    | Legacy uses Swal, no TPIN on PG, no `fieldErrors`                                                               | Has TPIN, `ResultDialog`, `useLeaveGuard`                                                         | Has TPIN, `outcomeMessage`, idempotency                                                             | Has TPIN, `AgentOutcomeDialog`    | **Low**    |

---

## 5. Contract Impact (Core Contract + BFF)

1. **PG Destination Account Fields (Java Question 99 — `docs/CORE_CONTRACT.md:1612`):**
   - Extend `PgAccount` and `PgPayment` / `PgSession` / `PgHistory` in `contracts/core-api/openapi.json` & `bff/src/core/contract/pg.ts` to include:
     - `accountNumber` (full destination account number, agent-scoped),
     - `holderName` (account holder name),
     - `bankName` (bank name),
     - `ifsc` (IFSC code),
     - `accountType` (`"savings" | "current"` on `PgAccount` & `pgAddAccountSchema`).
   - Add `bankName` and `accountType` to `POST /v1/agents/{agentId}/pg/accounts` (`addPgAccount`) and optionally return penny-drop holder name.
2. **Customer-Anchored PG (`PgModule`):**
   - `POST /v1/agents/{agentId}/pg/customers/lookup` (`mobile`) → customer status (`verified` / `otp_required` / `kyc_required`), `email`, `name`, `digiLockerVerified`.
   - `POST /v1/agents/{agentId}/pg/customers/{customerId}/otp` & `/verify` (or reuse onboarding OTP pattern).
   - `POST /v1/agents/{agentId}/pg/customers/{customerId}/digilocker/start` & `GET .../digilocker/status` (hosted DigiLocker return).
   - `PUT /v1/agents/{agentId}/pg/customers/{customerId}/profile` (`email`).
   - `GET/POST /v1/agents/{agentId}/pg/customers/{customerId}/accounts` + penny-drop & activation.
3. **PG Categories, Card Last-4, & Quick Stats:**
   - Extend `PgConfig` / `PgCard` (`lookupPgBin`) to return `categories` (`TRAVEL`, `UTILITY`, `FASTAG`, `EDUCATION`, per-category `minAmount`/`maxAmount`) and per-scheme MDR slabs.
   - Extend `PgQuoteRequest` & `CreatePgSession` with optional `category`, `last4` (`^\d{4}$`), `customerId`, `customerMobile`.
   - Add `GET /v1/agents/{agentId}/pg/stats?period=daily|monthly` → category totals for Quick Stats.
4. **Vendor Transfer / PG-DMP (if hosted in PG):**
   - Either reuse `/dmt/*` with `source: "pg_wallet"` + `serviceMode: "sender" | "vendor"` + `otpTarget: "customer" | "merchant"`, or add `/v1/agents/{agentId}/pg/transfers/*`.
5. **Intra FT Custom Fee & Inter FT (Pull/Push):**
   - Extend `network` transfer quote/create with optional `customFeeBps` (if Intra FT maps to `network`), and add `GET /v1/agents/{agentId}/pg/fund-transfers` + `POST .../fund-transfers` for parent/sub-agent pull/push.
6. **Ecollect Report:**
   - Add `GET /v1/agents/{agentId}/pg/ecollect` (date-range paginated list) in Core + BFF `/api/v1/pg/ecollect`.
7. **BFF Standing Rules:**
   - All new/updated BFF routes must return EN/HI `message` from `bff/src/platform/messages/catalogue.ts`, `fieldErrors` on 422 schema failures, and enforce fresh 6-digit TPIN on all money submits (including incoming PG sessions). Run `pnpm api:generate` + `pnpm api:check` and `pnpm core:generate` + `pnpm core:check`.

---

## 6. Proposed Build Order

Sized for one agent per work package, respecting dependencies:

1. **WP-PG1: Core Contract, Simulator & Handover (Backend/Contract Agent)**
   - Add Java Q99 fields (`accountNumber`, `holderName`, `bankName`, `ifsc`, `accountType`) to `PgAccount` & `PgPayment`.
   - Add customer lookup/OTP/DigiLocker/email/account endpoints, category-aware `PgConfig`/`PgCard`/`PgQuote`, `last4`, `GET /pg/stats`, and `GET /pg/ecollect`.
   - Update simulator, `core:conformance`, and `pnpm core:generate` / `pnpm core:check`.
2. **WP-PG2: BFF PG Routes & Messages (BFF Agent — depends on WP-PG1)**
   - Update `bff/src/modules/pg/routes.ts` for all new Core operations, EN/HI message catalogue entries, `fieldErrors`, TPIN enforcement, and `pnpm api:generate` / `pnpm api:check`.
3. **WP-PG3: Web `apps/pg` Parity (Frontend Agent — depends on WP-PG2)**
   - Rebuild `apps/pg/src/*` with Rudra `@rd/ui` / `var(--rd-*)` tokens to match legacy `components_new`:
     - PG `Quick Stats` + `Settle` shortcut (linking to `settlement` or inline modal);
     - `Settle Now` (`PgModule`: Customer search/OTP/DigiLocker/email/account + `PaymentDetailsForm` with `last4`, `bin`, CC biller fetch, category cards, MDR grid, amount suggestions + `DataModal` customer OTP + TPIN);
     - `Settle Later` (`PaModule`: agent mobile + card/netbanking);
     - `PG Reports` (`Settle Now`, `Settle History`, `Payment History`, `Ecollect`) with full destination account details & CSV export.
4. **WP-PG4: Android `:agent:pg` Parity (Android Agent — depends on WP-PG2)**
   - Update `PgModels.kt`, `PgViewModel.kt`, `PgScreens.kt` for customer-anchored Settle Now vs Settle Later, `last4`, categories/MDR, full destination account display on receipts/reports, and Quick Stats.
5. **WP-PG5: Cross-Service Decisions (after Owner answers §7)**
   - Wire `Vendor Transfer` (into `apps/pg` or `apps/dmt`), `Intra FT` custom fee / `Inter FT` pull-push (into `apps/network` or `apps/pg`), `pgbill=Y` (into `apps/bbps`), and any retained verticals (`SchoolBill`, `FASTag`, `MMT`, `FingerPrint` bulk).

---

## 7. Owner Questions (Product Decisions Only)

1. **DMP & Vendor Transfer (`SENDER_TRANSFER` / `VENDOR_TRANSFER`) inside PG vs `apps/dmt`:**
   - _Decision:_ Should PG keep its own `Transfer` (`DMP`) and `V Transfer` (`Vendor Transfer`) tabs, or should `DMP` stay in `apps/dmt` and only `Vendor Transfer` (or neither) be added?
   - _Recommendation:_ Keep `DMP` in `apps/dmt` (avoid duplicating DMT in two remotes) and add **Vendor Transfer** either as a mode in `apps/dmt` or a PG-wallet payout tab in `apps/pg` if business requires separate vendor limits/reporting.
2. **Intra FT & Inter FT (Pull/Push) inside PG vs `apps/network`:**
   - _Decision:_ Legacy PG has `Intra FT` (with custom % fee) and `Inter FT` (parent/sub-agent pull & push). Should these live in `apps/network` or inside `apps/pg`?
   - _Recommendation:_ Consolidate into `apps/network` (add optional custom fee % and pull-fund request there) and link to it from PG's balance card if needed.
3. **BBPS (`pgbill=Y`) & Legacy Verticals (`SchoolBill`, `FASTag` activation, `MMTwallet`/`IRCTC`, `FingerPrint` 50-unit bulk):**
   - _Decision:_ Which of these legacy single-page verticals should be built in Rudra vs dropped?
   - _Recommendation:_ Drop `FASTag` activation stub (keep FASTag recharge in `apps/bbps`); drop `MMTwallet`/`IRCTC` unless an active partner contract exists; add a **"Pay via Card/PG"** funding option in `apps/bbps` (`pgbill=Y`) and a bulk-lot option in `devices` only if ops still sells 50-unit lots. Defer `SchoolBill` to a dedicated education vertical if needed.
4. **Legacy 6-digit (`PaymentSummaryCard.tsx:251`) vs 7-digit (`creditRequest/index.tsx:190`, `IntraFTForm.tsx:403`) Amount Caps:**
   - _Decision:_ Confirm whether PG collection max amount should come solely from server `PgConfig` / per-category limits (`UTILITY` ₹2,00,000, `EDUCATION` ₹1,00,000, etc.) rather than a hardcoded 6-digit input cap.
   - _Recommendation:_ Drive all min/max caps from server `PgConfig` per category (standing rule: per-service amount checks from server config).
