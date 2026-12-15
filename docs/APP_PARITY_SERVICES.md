# Android Agent App Parity Inventory — Part C: Bills, Wallet, Settlement, Credit & PG (Legacy `androidcico` → Rudra)

- **Owner rule (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules (project rules) intentionally differ, they are marked **Intentional Standing Rule** rather than gaps.
- **Legacy baseline (read-only, `/Users/prateek_kumar/Documents/gitlabs/androidcico`):**
  - Part C modules: `rechargemodule`, `ottsubscription`, `bbpsmodule`, `yesbankbbpsmodule`, `enkashpaymentmodule`, `jrimodule`, `lic`, `cmsmodule`, `airtelcmsmodule`, `zupeecms`, `banksettlement`, `newbanksettlement`, `addaccountbanksettlement`, `newcreditrequestmodule`, `oldcreditrequest`, `creditbankwhitelist`, `slipmodule`, `apimodule` (endpoints used by Part C), plus `:app` entry points (`DashBoardFragmentNew.kt`, `MainActivity.kt`, `ProfileFragmentNew.kt`).
- **Rudra baseline (read-only):** `mobile/android/agent/{recharge,bbps,cms,settlement,credit,pg,common}/**`, `docs/P10_AGENT_APP.md`, `docs/P10_UI_AUDIT.md`, `docs/CORE_CONTRACT.md`, and the project's standing product rules.
- **Prior parity docs (not repeated here):**
  - [PG Parity](PG_PARITY.md) (§0 owner scope) — `pg_module` → `apps/pg` / `:agent:pg`.
  - [Settlement & Credit Parity](SETTLEMENT_CREDIT_PARITY.md) (§0 owner decisions, WP-S2/WP-C2) — `bank_stlmnt_module` & `cr_module` → `apps/settlement`, `apps/credit`, `:agent:settlement`, `:agent:credit`.
  - [Web Parity: Bills](WEB_PARITY_BILLS.md) (§0 owner decisions) — Recharge, OTT, BBPS, Enkash, LIC.
  - [Web Parity: Core](WEB_PARITY_CORE.md) (§0 owner decisions) — CMS, Airtel CMS, Zupee CMS, login location check.
  - This document applies those §0 owner decisions and records **Android-specific differences** (screens, legacy module pairs, device features: location, camera/gallery, `PrintManager`, `FileProvider` share, notifications, biometric/PIN/TPIN).
- **Unverified items:** Legacy backend-only validation rules, dynamic `PARAM1..N` / `DisplayTextL`/`DisplayTextR` schemas returned by `commonreportapi/report/*` and `commonreportapi/txnSlip/*`, server-driven `getServiceChargeFee` / `getServiceFee` GST formulas, and `agentLienList` backend rules are marked **unverified** where not statically typed in client code.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win. Section 0 of the web parity docs (`docs/WEB_PARITY_BILLS.md`, `docs/SETTLEMENT_CREDIT_PARITY.md`, `docs/PG_PARITY.md`, `docs/WEB_PARITY_CORE.md`) applies to the app too (plan-only prepaid, OTT, BBPS consent and complaints, settlement/credit parity, PG scope and server-driven reports, CMS native flow with cash pickup/drop).

- **LIC / insurance:** skipped on the app for now (web only). JRI utility payments stay inside BBPS.
- **Credit bank whitelist:** build it, as in legacy. **RemitX claim:** skipped.
- **Follow legacy (owner default):** location required before submitting recharge, BBPS and CMS (sign-in itself is not blocked); receipt Print action through Android `PrintManager` next to Share; Lien history under settlement/reports.

## 0. Owner Decisions & Standing Rules Applied

1. **Applied §0 Decisions from Web Parity Docs:**
   - **Prepaid Recharge ([WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026)):** Plan-only amount (no free amount entry for prepaid); OTT subscription included as a tab/kind in Recharge.
   - **BBPS ([WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026)):** BBPS consent gate (`Y`/`N`/`P`/`D` before opening BBPS); BBPS complaint raising & tracking (`messageList`, `raiseComplaint`, `complaintHistory`); non-LIC utility payments live in BBPS (Enkash/JRI are provider routing behind Core); **no LIC module on Android** ([P10 §1](P10_AGENT_APP.md#1-goal): `apps/insurance` contains only LIC, so `:agent:app` has no insurance module).
   - **CMS ([WEB_PARITY_CORE §0](WEB_PARITY_CORE.md#0-owner-decisions-14-dec-2026)):** Keep Rudra's native biller flow (lookup → fetch → pay + TPIN, Core routes to partner) AND add legacy CMS Cash Pickup/Drop (7-digit employee ID, amount, SMS OTP, TPIN); skip partner iframes (`airtelcmsmodule` WebView) and `zupeecms`.
   - **Settlement & Credit ([SETTLEMENT_CREDIT_PARITY §0](SETTLEMENT_CREDIT_PARITY.md#0-owner-decisions-14-dec-2026)):** Already implemented on `:agent:settlement` (Manual add with cancelled cheque + TPIN, Quick add with name-mismatch OTP, IFSC directory) and `:agent:credit` (edit PENDING, branch name/code, slip required, remarks required, cancel remarks, TPIN on create & edit). Android-only legacy additions (`LienHistoryFragment`, `RemitxClaimActivity`, `creditbankwhitelist`) are inventoried below.
   - **PG ([PG_PARITY §0](PG_PARITY.md#0-owner-scope-14-dec-2026)):** `androidcico` has no PG module; `:agent:pg` implements card/link collection + hosted WebView/Custom Tab and will follow PG Parity Step 2 (DMP, Vendor Transfer, Intra FT, Inter FT, Add Funds, Credit Request, Settle Account, server-driven reports).
2. **Intentional Standing Rules (project rules):**
   - Fresh **6-digit TPIN** on every money submit including incoming money (replaces legacy 4-digit optional `isTpinEnabled` / SMS OTP on payout).
   - **Amount limits** from server config (`ServiceConfig`), never hardcoded client caps.
   - **Field errors** specific and inline below each field (validate all, scroll/focus first, map BFF `fieldErrors`).
   - **Wallet balance masked** (`₹ ••••`) with reveal eye + refresh; **Reports show successful transactions only** (no pending/failed rows or status filter).
   - **Messages in one catalogue** (`KitStrings` / BFF EN/HI); **APIs English-only**; **no DB deletes**; **outside providers simulated**.

---

## Summary Table

| Legacy `androidcico` Module(s)                                        | Rudra Android Target        | Status in `androidcico`                                    |  High | Medium |   Low |
| --------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------- | ----: | -----: | ----: |
| `rechargemodule`, `ottsubscription`                                   | `:agent:recharge`           | Active (`RechargeBaseActivity`, `OttBaseActivity`)         |     2 |      2 |     2 |
| `bbpsmodule`, `yesbankbbpsmodule`, `enkashpaymentmodule`, `jrimodule` | `:agent:bbps`               | Active (`yesbankbbpsmodule` primary; others wired)         |     2 |      2 |     2 |
| `lic`                                                                 | — (No Rudra Android module) | Active Compose module in `androidcico`                     |     0 |      0 |     0 |
| `cmsmodule`, `airtelcmsmodule`, `zupeecms`                            | `:agent:cms`                | Active (`cmsmodule` native; Airtel WebView; Zupee Compose) |     1 |      1 |     2 |
| `newbanksettlement`, `banksettlement`, `addaccountbanksettlement`     | `:agent:settlement`         | `new*` + `addaccount*` active; `banksettlement` old dup    |     1 |      1 |     1 |
| `newcreditrequestmodule`, `oldcreditrequest`, `creditbankwhitelist`   | `:agent:credit`             | `new*` + `whitelist` active; `old*` old dup                |     1 |      1 |     0 |
| — (no `androidcico` module)                                           | `:agent:pg`                 | New in Rudra (see `PG_PARITY.md` Step 2)                   |     1 |      0 |     0 |
| `slipmodule`, `apimodule`                                             | `:agent:common`             | Shared receipts/printing & Retrofit/OkHttp                 |     0 |      2 |     1 |
| **Total**                                                             |                             |                                                            | **8** |  **9** | **8** |

---

# Part A: Recharge & OTT (`rechargemodule`, `ottsubscription` → `:agent:recharge`)

## A.1 Mapping & Dead/Duplicate Analysis

- **Legacy:**
  - `rechargemodule/src/main/java/com/rapi/rechargemodule/**` (`RechargeBaseActivity`, `RechargeFragment`, `DthRechargeFragment`, `PopularRechargeFragment`, `PushRechargeHistory`, `RechargeModuleVM`).
  - `ottsubscription/src/main/java/com/rapi/ottsubscription/**` (Compose AAR: `OttBaseActivity`, `RechargeScreen`, `ReceiptScreen`, `OttViewModel`).
- **Rudra:** `mobile/android/agent/recharge/**` (`RechargeModule`, `RechargeViewModel`, `RechargeModels`, `RechargeScreens`).
- **Dead / Duplicate Notes:** `:rechargemodule` depends directly on `:ottsubscription` (`AGENTS.md:20`, `RechargeBaseActivity.kt:236-241`), AND `DashBoardFragmentNew.kt:959-966` also exposes a direct dashboard tile for `OttBaseActivity`.

## A.2 Who Uses It and How It Is Reached

- **Legacy Entry Points (`DashBoardFragmentNew.kt:951-966`):**
  1. Dashboard tile `RECHARGE_AND_BILL_PAYMENT_RAPIPAY_RECHARGE_SERVICES` → `RechargeBaseActivity` (with `BaseDataModel`).
  2. Dashboard tile `RECHARGE_AND_BILL_PAYMENT_OTT_SUBSCRIPTION` → `OttBaseActivity` (with `BaseDataModel`).
  3. Inside `RechargeBaseActivity`, `GET pushRecharge/recharge/Category` returns active categories (`PREPAID`, `POSTPAID`, `DTH`, `OTT`). Top tabs switch between `Rapipay Recharge` and `Transaction History` (`PushRechargeHistory`).
- **Rudra:** Gated by `entitlements` `serviceCode = "recharge"`; `RechargeModule.register` mounts `recharge/home`, `recharge/plans`, `recharge/confirm`, `recharge/pending`.

## A.3 Feature Inventory (Android-Specific & Flow)

### A.3.1 Device Features & Entry Gate

- **Location Gate (`RechargeBaseActivity.kt:118-136,314-335`, `OttBaseActivity.kt:101-132`):** Both activities request `LocationHelper` on `onCreate`, show a blocking `CustomDialog` until GPS coordinates (`latitude`, `longitude`) resolve, and **pop back / exit** if location permission is denied (`onRequestPermissionsResult`).
- **Portrait Lock & Balance Header (`RechargeBaseActivity.kt:79,303-306`):** Locks `SCREEN_ORIENTATION_PORTRAIT`; displays unmasked `agentBalance` in toolbar.

### A.3.2 Prepaid & Postpaid Mobile (`RechargeFragment.kt:47-659`, `PopularRechargeFragment.kt:42-321`)

- **Shared Fragment:** `RechargeBaseActivity.kt:268-276` routes both `"PREPAID"` and `"POSTPAID"` to `RechargeFragment` (after fetching `GET pushRecharge/recharge/{category}` for operator & circle lists).
- **Fields:**
  1. `Mobile Number` (`edtTvContactNo`): 10 digits, cannot start with `0–5` (`RechargeFragment.kt:214-233`). On 10th digit, hides keyboard and calls `GET pushRecharge/checkOperator?mobileNumber=...` to auto-select `Operator` and `Circle`.
  2. `Operator` (`spinnerOperator`): `OperatorSpinnerAdapter` from `activeCategory`.
  3. `Circle` (`spinnerCity`): `StateSpinnerAdapter` from `stateList`. Changing both triggers `checkOperator` / loads plan tabs (`TabLayoutMediator` + `ViewPager2` of `PopularRechargeFragment` using `GET pushRecharge/getPlanDetails/?circleId=...&operatorId=...&planType=...`).
  4. `Amount` (`edtTvAmount`):
     - **Prepaid:** Tapping a plan row in `PopularRechargeFragment.kt:108-119` checks `plan.param1 >= agentBalance` (blocks if insufficient) and opens `rechargeDialog()` directly with the plan's amount (no free amount entry).
     - **Postpaid (`RechargeFragment.kt:247-282`):** Free amount entry validated via `ValidationBase.commonAmount` and `100 <= amount <= 10000` (`enter_valid_amount_between_hundred_to_thousand`), plus balance check.
- **Confirmation Dialog & Submit:** Displays Mobile, Operator, Circle, Amount; if `baseModel.tPin == "Y"`, requires ≥4-digit TPIN (SHA-256 hashed) → `POST pushRecharge/pushrecharge` → opens `ReceiptsActivityBCM` (`slipmodule`).

### A.3.3 DTH Recharge (`DthRechargeFragment.kt:45-526`)

- **Fields:** `Operator` (`spinnerOperator`, `DthSpinnerModel`), `VC / Subscriber Number` (`edtTvContactNo`, min 6 chars), `Search` button (`btnDthCustomerSearch` → `GET pushRecharge/getVcDetails?operator=...&vcNumber=...&type=DTH` rendering key-value customer details in `dthPlanRecycler`), `Amount` (`edtDthAmount`).
- **Validation (`DthRechargeFragment.kt:278-312`):** `Videocon` or `Dish TV` min ₹150; all other DTH operators min ₹50; balance check → `rechargeDialog()` (4-digit TPIN if `tPin == "Y"`) → `POST pushRecharge/pushrecharge` → `ReceiptsActivityBCM`.

### A.3.4 OTT Subscription (`ottsubscription`: `RechargeScreen.kt:53-282`, `OttConst.kt:31-35`)

- **Fields:**
  1. `Operator *` (`CustomSpinnerComponent`, `GET ottRecharge/ottOperatorList`) → selecting loads plans (`GET ottRecharge/fetchOttPlan?operatorCode=...`).
  2. `Mobile Number *` (`KeyboardType.NumberPassword`, max 10 digits, `[6-9]\d{9}`).
  3. `Email ID *` (`KeyboardType.Email`).
- **Flow:** Selecting a plan validates Mobile + Email + balance → calls `GET commonApis/getUserConfigData` → opens `ConfirmationDialog` (with 4-digit TPIN if `isTpinEnabled == "Y"`) → `POST ottRecharge/ottRecharge` → `ReceiptScreen` (`slipData`).

### A.3.5 Recharge History (`PushRechargeHistory.kt:36-412`)

- **Filters:** `From Date` / `To Date` (`DatePickerDialog`, `yyyy-MM-dd`, default today) + `Service Type` spinner (`MOBILE_RECHARGE`, `MOBILE_BILL_PAYMENT`, `DTH_RECHARGE`, `OTT_RECHARGE`, `PUSHALL`).
- **Endpoint:** `GET commonreportapi/report/{reqFor}?fromDate=...&toDate=...`.

## A.4 Gap Table vs Rudra (`:agent:recharge`)

| Screen / Step / Feature                        | Legacy `androidcico`                                                                                  | Rudra `:agent:recharge`                                                                                                                                                            | Severity                      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **OTT Subscription tab/kind**                  | `OTT` category in `RechargeBaseActivity` + `OttBaseActivity` (`Operator`, `Mobile`, `Email`, `Plans`) | `RechargeKind` has only `PREPAID`, `POSTPAID`, `DTH`; no `OTT` (`RechargeModels.kt:20-24`)                                                                                         | **High**                      |
| **Prepaid plan-only amount**                   | Prepaid amount comes only from selecting a plan row (`PopularRechargeFragment`)                       | `RechargeHomeScreen` allows free-form amount entry on `PREPAID` (`RechargeValidation.validate`); violates [WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026) | **High**                      |
| **DTH operator min limits & customer info**    | ₹150 min for Videocon/Dish TV, ₹50 others; `getVcDetails` customer info card                          | Generic ₹0.01–₹10,00,000; `lookupNumber` populates suggestions, no DTH customer info card                                                                                          | **Medium**                    |
| **Location check on entry**                    | `LocationHelper` captures `lat`/`long` on entry; exits if denied                                      | Not gated in `:agent:recharge` (check `WEB_PARITY_CORE §0` sign-in + money-service location rule)                                                                                  | **Medium**                    |
| **TPIN (4-digit optional vs 6-digit)**         | Conditional 4-digit TPIN                                                                              | Mandatory 6-digit TPIN via `AgentHost` money pipeline                                                                                                                              | **Intentional Standing Rule** |
| **Service Today / History filter**             | `PushRechargeHistory` tab with service-type spinner (`PREPAID`/`POSTPAID`/`DTH`/`OTT`/`ALL`)          | No Today tab inside `:agent:recharge` (AU21); reports live in `:agent:dashboard`                                                                                                   | **Low** (tracked in AU21)     |
| **Auto-clear stale plans on op/circle change** | Clears `viewPager2` and `tabs` on spinner change                                                      | Tracked in [P10_UI_AUDIT AU24](P10_UI_AUDIT.md#L33)                                                                                                                                | **Low** (AU24)                |

---

# Part B: BBPS, YesBank BBPS, Enkash, JRI & LIC (`bbpsmodule`, `yesbankbbpsmodule`, `enkashpaymentmodule`, `jrimodule`, `lic` → `:agent:bbps`)

## B.1 Mapping & Dead/Duplicate Analysis

- **Primary BBPS:** `yesbankbbpsmodule` (`YesBankBbpsActivity` + `DashBoardFragmentNew.kt:987-1015`) → `:agent:bbps`.
- **Legacy / Alternate Utility Modules (all still wired in `DashBoardFragmentNew.kt:975-1040`):**
  - `bbpsmodule` (`BbpsBaseActivity`, `superbbps/*`) — older BBPS module without consent gate or complaint raising.
  - `enkashpaymentmodule` (`EnkashMainActivity`, `enkash/*`, `commonreportapi/report/eNkashBBPS`) — alternate BBPS provider; per [WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026), Enkash is behind Core biller routing (not `:agent:cms`).
  - `jrimodule` (`JriMainActivity`, `jriUtility/*`, `commonreportapi/report/BBPS_UTILITY`) — legacy utility biller module; per [WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026), non-LIC utility payments consolidate into BBPS.
- **No Rudra Android Equivalent:** `lic` (`LicRenewalBaseActivity`, Compose, `lic/*`, `commonreportapi/report/BBPS_LIC`) — per [P10 §1](P10_AGENT_APP.md#1-goal), `:agent:app` has no insurance/LIC module.

## B.2 Who Uses It and How It Is Reached

- **Legacy Entry (`DashBoardFragmentNew.kt:987-1016, 1871-1953`):**
  1. Tile `YES_BANK_BBPS_PAYMENT_SERVICES` calls `mCallconsentStatusApi()` first.
  2. `getConsentStatus()` checks `consent`:
     - `"Y"` → launches `YesBankBbpsActivity` (with `BaseDataModel` + `bbpsYesChannelKey`).
     - `"N"` → shows `showBBPSConsentPopup(yesConsentMessage)` to accept and submit consent before launching.
     - `"P"` (Pending) or `"D"` (Denied) → shows `Consent` alert dialog and blocks entry.
  3. Inside `YesBankBbpsActivity`: 2 tabs — `Bill Payment` (`BbpsYesBankHomeFragment`) and `Transaction History` (`YesBankBbpsTransactionHistoryFragment`); toolbar displays `balanceText` and refreshes via `commonApis/getBalance`.
- **Rudra:** Gated by `entitlements` `serviceCode = "bbps"`; `BbpsModule.kt` mounts `bbps/home` (categories), `bbps/billers/{category}`, `bbps/pay/{billerId}`, `bbps/payer`, `bbps/confirm`, `bbps/pending`, `bbps/receipt/{txnId}`.

## B.3 Feature Inventory (Android-Specific & Flow)

- **Location Gate (`YesBankBbpsActivity.kt:59`, `BbpsBaseActivity.kt:50`, `EnkashMainActivity.kt:60`, `JriMainActivity.kt:55`):** All four request `LocationHelper` on `onCreate`, show blocking `CustomDialog`, and exit if permission is denied.
- **Bill Fetch & Pay (`BbpsYesBankHomeFragment.kt`, `BbpsYesBillerDetailFragment.kt`):**
  1. Category grid (`BbpsYesBillerCategoryAdapter`) → Biller search/picker dialog (`bbpsBillerCategoryDetailDialog`).
  2. Dynamic parameter inputs (`BbpsYesBillerDetailAdapter`) with regex/length validation (`validateAllFields`).
  3. `Quick Pay` / `Fetch Bill` → `POST superBbps/billFetchApi` (or `superbbps/billFetchApi`) → displays bill details (`billAmount`, `billDueDate`, `billDate`, `accountHolderName`, `paymentAmountExactness`, `minAmount`/`maxAmount`).
  4. Service fee check → `POST/GET getServiceChargeFee` → Confirmation dialog with conditional 4-digit TPIN → `POST superBbps/billPay` → `BbpsYesTransactionSlipFragment` (receipt + share).
- **Complaint Raising & Tracking (`YesTransactionIssueFragment.kt:40-315`, `YesBankBbpsTransactionHistoryFragment.kt`):**
  1. From Transaction History row, agent taps `Raise Complaint` → opens `YesTransactionIssueFragment` dialog for `TRANSACTION_ID`.
  2. Fetches disposition/issue reasons from `GET superBbps/messageList`.
  3. Agent selects reason + enters description → `POST superBbps/raiseComplaint`.
  4. History also includes **Complaint History** view (`YesComplaintHistoryAdapter`) showing complaint ID, status, and remarks.
- **History & Slip (`YesBankBbpsTransactionHistoryFragment.kt:146-644`):** Date range (`fromDate`, `toDate`) + `SearchView` client-side filter → `GET superBbps/bbpsHistory?fromDate=...&toDate=...` → row tap opens `GET superBbps/bbpsInvoice/{requestId}`.

## B.4 Gap Table vs Rudra (`:agent:bbps`)

| Screen / Step / Feature                | Legacy `androidcico` (`yesbankbbpsmodule`)                                                                            | Rudra `:agent:bbps`                                                                              | Severity                      |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------- |
| **BBPS Consent Gate**                  | `mCallconsentStatusApi` (`Y`/`N`/`P`/`D`) + consent popup before launching BBPS (`DashBoardFragmentNew.kt:1871-1928`) | Not implemented; `BbpsModule` opens categories directly                                          | **High** (Owner §0 Q-B1)      |
| **Complaint Raising & Tracking**       | `YesTransactionIssueFragment` (`messageList` + `raiseComplaint`) + `YesComplaintHistoryAdapter`                       | Not implemented in `:agent:bbps` or `:agent:dashboard`                                           | **High** (Owner §0 Q-B2)      |
| **Location check on entry**            | `LocationHelper` captures `lat`/`long` on entry; exits if denied                                                      | Not implemented in `:agent:bbps`                                                                 | **Medium**                    |
| **Editable fetched amount edge case**  | Enforces `paymentAmountExactness` (`EXACT`, `EXACT_AND_BELOW`, `EXACT_AND_ABOVE`)                                     | Tracked in [P10_UI_AUDIT AU32](P10_UI_AUDIT.md#L41) (fetched amount written into editable field) | **Medium** (AU32)             |
| **Payer KYC / PIN code step**          | Not in `yesbankbbpsmodule`; came from web `new_bbps_module`                                                           | Implemented in `:agent:bbps` (`BbpsRoutes.PAYER` + postal code lookup)                           | **Low** (superset from web)   |
| **TPIN (4-digit optional vs 6-digit)** | Conditional 4-digit TPIN                                                                                              | Mandatory 6-digit TPIN                                                                           | **Intentional Standing Rule** |

---

# Part C: CMS (`cmsmodule`, `airtelcmsmodule`, `zupeecms` → `:agent:cms`)

## C.1 Mapping & Dead/Duplicate Analysis

- **`cmsmodule` (`CMS3Activity`, `CMS3TransactionHistory`)** → `:agent:cms` (Cash Pickup & Drop).
- **`airtelcmsmodule` (`AirtelCMSHistoryActivity`, `AirtelCmsNewActivity`)** → **Dropped** per [WEB_PARITY_CORE §0](WEB_PARITY_CORE.md#0-owner-decisions-14-dec-2026) (partner WebView iframe `cmsWebPlugin/getCmsRedirectionUrl`).
- **`zupeecms` (`ZupeeCmsActivity`, Compose)** → **Dropped** per [WEB_PARITY_CORE §0](WEB_PARITY_CORE.md#0-owner-decisions-14-dec-2026) (`CMS_ZUPEE` form).

## C.2 Who Uses It and How It Is Reached

- **Legacy Entry (`DashBoardFragmentNew.kt:819-881`):**
  - `CASH_COLLECTION_CASH_PICKUP_DROP_SERVICES` → `CMS3Activity` (Cash Pickup & Drop).
  - `CASH_COLLECTION_AIRTEL_CMS_SERVICES` → `AirtelCMSHistoryActivity` → `AirtelCmsNewActivity` (WebView).
  - `CASH_COLLECTION_ZUPEE_CMS_SERVICES` → `ZupeeCmsActivity`.
- **Rudra:** Gated by `entitlements` `serviceCode = "cms"`; `CmsModule.kt` mounts `cms/home`, `cms/amount`, `cms/confirm`, `cms/pending`, `cms/receipt`, `cms/reports`.

## C.3 Feature Inventory (`cmsmodule`: `CMS3Activity.kt:57-479`, `CMS3TransactionHistory.kt`)

1. **Location Gate (`CMS3Activity.kt:95-108`):** `LocationHelper` captures `latitude`/`longitude` on `onCreate`.
2. **Employee Lookup (`CMS3Activity.kt:129-147,201-251`):**
   - `Employee ID` (`cmsEmpid`): 7-character input; on length 7, auto-calls `GET cmsDeposition/getEmployeeDetails/{employeeId}`.
   - Displays read-only `employeeName`, `hubLocation`, `employeeMobile`, `branchName`, `stateName`, locks `cmsEmpid`, and reveals `Amount` (`cmsAmount`) + `Proceed` button.
3. **Amount & Generate OTP (`CMS3Activity.kt:152-165,253-303`):**
   - `Amount`: validated via `ValidationBase.commonAmount`, `>= 1`, `< agentBalance`.
   - `Proceed` → `POST cmsDeposition/generateOtp` (`acqLat`, `acqLong`, `amount`, `employeeCode`) → returns `otpRefId`, locks `cmsAmount`, reveals `OTP` field (`cmsOtp`) and changes button to `Submit`.
4. **Verify OTP & Submit (`CMS3Activity.kt:167-189,310-350`):**
   - `OTP`: max **3 attempts** (`count <= 3`; exceeding 3 resets `CMS3Activity`), hashed via `getSHA512(otp)` → `POST cmsDeposition/verifyOtp` (`employeeCode`, `otp`, `otpRefId`).
5. **History (`CMS3TransactionHistory.kt:382`):** Date-range report `GET commonreportapi/report/{reqFor}?fromDate=...&toDate=...`.

## C.4 Gap Table vs Rudra (`:agent:cms`)

| Screen / Step / Feature                         | Legacy `androidcico` (`cmsmodule`)                                                    | Rudra `:agent:cms`                                                                                       | Severity             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------- |
| **Cash Pickup/Drop (Employee ID + OTP + TPIN)** | 7-digit Employee ID lookup → Amount → SMS OTP (`generateOtp`/`verifyOtp`, 3 attempts) | `:agent:cms` only has native biller flow (biller list → reference → fetch → amount → quote → TPIN → pay) | **High** (Owner §0)  |
| **Location check on entry**                     | `LocationHelper` captures `lat`/`long` on entry                                       | Not implemented in `:agent:cms`                                                                          | **Medium**           |
| **Today / Reports date & row Invoice**          | `CMS3TransactionHistory` with `fromDate`/`toDate`                                     | Tracked in [P10_UI_AUDIT AU22, AU35](P10_UI_AUDIT.md#L31)                                                | **Low** (AU22, AU35) |
| **Airtel CMS WebView & Zupee CMS**              | `airtelcmsmodule`, `zupeecms`                                                         | Intentionally dropped ([WEB_PARITY_CORE §0](WEB_PARITY_CORE.md#0-owner-decisions-14-dec-2026))           | — (Dropped)          |

---

# Part D: Bank Settlement — Android Differences (`newbanksettlement`, `banksettlement`, `addaccountbanksettlement` → `:agent:settlement`)

> Core flow, fields, validation, and web parity are already inventoried in [Settlement & Credit Parity §A](SETTLEMENT_CREDIT_PARITY.md#part-a-bank-settlement-bank_stlmnt_module--rudra-settlement). Only Android-specific differences are listed below.

- **Legacy Module Pairs (`MainActivity.kt:1203-1215, 1354-1411`):**
  - `newbanksettlement` (current, `s2sgatewaycls/payout/payoutSettlement/*` + `rs1.rapipay.com` OTP) vs `banksettlement` (old duplicate, `CASHOUTSETTLEMENT/SettlementAPI`). Both are still wired in `MainActivity.kt` via `UserInfo.getNewPayoutActiveStatus`.
  - `addaccountbanksettlement` (`AddAccountBankSettlementBaseFragment` + `LienHistoryFragment`) is wired from the navigation drawer (`head == 7` / `head == 6`).
- **Android-Specific Features & Differences vs `:agent:settlement`:**
  1. **Lien History (`LienHistoryFragment.kt:42-423`):** Separate drawer screen querying lien holds by date range (`yyyy-MM-dd`) and displaying `agentMobile`, `lienAmt`, `lienReason`, `approvalStatus`, `createdOn`, `createdBy`, `lienRemovalStatus`, `requestID`. **Missing** in `:agent:settlement` and `SETTLEMENT_CREDIT_PARITY.md` (**High** if ops/agents need it on mobile; confirm in Owner Q4).
  2. **Camera / Gallery / File Picker for Cancelled Cheque:** `AddAccountBankSettlementBaseFragment.kt` uses `PhotoCustomBaseActivity` / `CameraUtilBase`. Rudra `:agent:settlement` (`SettlementScreens.kt:1068-1085`) already implements **Camera (`TakePicturePreview`)**, **Gallery (`GetContent`)**, and **File (`OpenDocument` PNG/JPEG/PDF)** for Manual Add.
  3. **Pending Retry TPIN (AU39):** `SettlementViewModel.kt:1329` passes `tpinRequired = false` when resuming a pending payout, violating the standing TPIN rule (tracked in [P10_UI_AUDIT AU39](P10_UI_AUDIT.md#L48), **Medium/High**).
  4. **Location & Device Binding:** Legacy passes `LocationHelper` `lat`/`long` and `PAYOUT_*` RSA/AES signed tokens; Rudra BFF owns partner signing and `:agent:settlement` uses the app bearer session.

---

# Part E: Credit Request & Bank Whitelist — Android Differences (`newcreditrequestmodule`, `oldcreditrequest`, `creditbankwhitelist` → `:agent:credit`)

> Core flow, fields, validation, and web parity are already inventoried in [Settlement & Credit Parity §B](SETTLEMENT_CREDIT_PARITY.md#part-b-credit-request-cr_module--rudra-credit). Only Android-specific differences are listed below.

- **Legacy Module Pairs (`DashBoardFragmentNew.kt:1063-1097`, `ProfileFragmentNew.kt`):**
  - `newcreditrequestmodule` (`CreditFundingModActivity` + `RemitxClaimActivity`) is current; `oldcreditrequest` (`MainActivityOldCR`, `crnf/banklist`, `crnf/fundRequest`, `crnf/cancelFundRequest`) is the old duplicate, still wired on `QUICK_ACCESS_OLD_CREDIT_REQUEST_SERVICES`.
  - `creditbankwhitelist` (`CreditWhiteBankListActivity`) is wired from `ProfileFragmentNew.kt` (not in `cr_module` web!).
- **Android-Specific Features & Differences vs `:agent:credit`:**
  1. **Credit Bank Whitelist (`creditbankwhitelist/CreditWhiteBankListActivity.kt:97-1627`, `WhiteListViewModel.kt:237-245`):**
     - Purpose: Whitelist the agent's own source bank accounts (capped by `noOfWhiteListedAccount`) with `Bank Name`, `Account Holder Name`, `Account Number`, `IFSC Code`, `Document Type` spinner, and document image upload (`pennyDrop/*` + `rs1.rapipay.com/sbkbt/bad`, `tmc/pd`, `lst/dt` delete).
     - **No Rudra equivalent** in `:agent:credit` or `apps/credit` (**High** if source-account whitelisting is required; confirm in Owner Q5).
  2. **RemitX Claim (`newcreditrequestmodule/remitx_claim/RemitxClaimActivity.kt:30-122`):**
     - Two-tab screen (`ClaimedTransactionFragment`, `NonClaimedTransactionFragment`) to view and claim RemitX deposits into the agent wallet. **No Rudra equivalent** in `:agent:credit` (**Medium**, aligns with `remitx` tab in `cr_module` which had `activeStatus: "N"` by default).
  3. **Camera / Gallery for Deposit Slip:** `:agent:credit` (`CreditScreens.kt:149-160`) already implements Camera (`TakePicturePreview`) and Gallery (`GetContent`) for deposit slips, plus TPIN on create & edit (`CreditViewModel.kt:592,722`).

---

# Part F: PG (`:agent:pg`) & Shared Slip/API (`slipmodule`, `apimodule` → `:agent:common`)

## F.1 PG (`:agent:pg`) — Android-Specific Differences vs [PG Parity](PG_PARITY.md)

- `androidcico` has **no PG module** ([P10 §1](P10_AGENT_APP.md#1-goal)).
- `:agent:pg` (`PgModule.kt:21-283`) currently implements card/payment-link collection (`PgHomeScreen` method + BIN, `PgAmountScreen` wallet vs settlement account, `PgConfirmScreen` with TPIN, `PgHostedWebViewScreen` / `tryLaunchCustomTab` HTTPS-only WebView/Custom Tab closing on `/pg/return`, `PgStatusScreen`, `PgAccountsScreen`, `PgReportsScreen`).
- **Android-specific gap vs `PG_PARITY.md` §0:** `:agent:pg` does not yet include the full `PG_PARITY.md` §0 tab set (Customer onboarding + DigiLocker WebView/Custom Tab + OTP, DMP, Vendor Transfer, Intra FT, Inter FT push/pull, Add Funds, Credit Request, Settle Account, server-driven reports) (**High**, tracked under PG Parity Step 2 in the project rules).
- **Auto-refresh on return (AU33):** `PgViewModel.kt:339` stops pending auto-refresh after the initial burst (tracked in [P10_UI_AUDIT AU33](P10_UI_AUDIT.md#L42)).

## F.2 Shared Receipts & Printing (`slipmodule` → `:agent:common`)

- **Legacy (`slipmodule`):**
  - `ReceiptsActivityBCM.kt` & `TransactionReportHistorySlipActivity.kt`: render `ReceptData` key-value slip; `SlipUtils.kt:47` shares receipt image via `FileProvider` + `Intent.ACTION_SEND`.
  - `YesQrReceiptActivity.kt:325-379`: adds **system print** via Android `PrintManager` + `PrintedPdfDocument` (`ReceiptBitmapPrintAdapter`).
  - `FingerPrintDeviceListClass.kt`: fetches RD device list (`superAeps/app/{ver}/device/aeps/fingerprint`).
- **Rudra (`:agent:common`):**
  - `ReceiptShare.kt:26-63` shares receipt PNG via `FileProvider` + `Intent.ACTION_SEND`.
  - **Gap (Medium):** No `PrintManager` / PDF print action in `:agent:common` receipt viewer (only PNG share; also see [P10_UI_AUDIT AU14](P10_UI_AUDIT.md#L23) where Invoice shares immediately instead of opening preview).

## F.3 Shared Networking (`apimodule` → `:agent:common`)

- **Legacy (`apimodule`):** `RetrofitClientBase.kt` (singleton OkHttp, 3-min timeouts, `RefererInterceptor` adding `Referer: https://app.rapipay.com`), `MainRepositoryBaseM.kt` (generic `@Url` GET/POST/Multipart returning `JsonObject`), `ResourceBaseM` (`LOADING`/`SUCCESS`/`ERROR`).
- **Rudra (`:agent:common`):** Replaced by `AgentHost` + `KitHttpClient` + generated Kotlin clients (`pnpm app:generate`) calling Rudra BFF `/app/{domain}/v1/*` with bearer auth, device-key signatures, and `Idempotency-Key` (**Intentional Architecture**; no gap).

---

## Contract Impact Summary

1. **Recharge (`:agent:recharge` + BFF `/app/recharge/v1/*`):**
   - Add `OTT` kind/operators/plans/submit endpoints (`ottOperatorList`, `fetchOttPlan`, `ottRecharge` equivalent) and enforce plan-only amount on `PREPAID` in BFF + Core contract.
2. **BBPS (`:agent:bbps` + BFF `/app/bbps/v1/*`):**
   - Add BBPS consent status & submit endpoints (`GET /app/bbps/v1/consent`, `POST /app/bbps/v1/consent`) and complaint endpoints (`GET /app/bbps/v1/complaints/reasons`, `POST /app/bbps/v1/complaints`, `GET /app/bbps/v1/complaints`) per [WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026).
3. **CMS (`:agent:cms` + BFF `/app/cms/v1/*`):**
   - Add Cash Pickup & Drop endpoints (7-digit employee lookup, OTP generate/verify + TPIN submit) per [WEB_PARITY_CORE §0](WEB_PARITY_CORE.md#0-owner-decisions-14-dec-2026).
4. **Settlement & Credit (if Android-only features are kept):**
   - `GET /app/settlement/v1/liens` (for `LienHistoryFragment`).
   - `creditbankwhitelist` CRUD + document upload (`GET/POST/DELETE /app/credit/v1/whitelist-banks`).
   - `RemitxClaim` endpoints if RemitX is enabled.

---

## Proposed Build Order

1. **WP-C1 (Recharge Parity — `:agent:recharge` + BFF):** Enforce prepaid plan-only amount; add OTT subscription kind/flow (`Operator`, `Mobile`, `Email`, `Plans`, TPIN); add DTH operator min limits & customer info lookup.
2. **WP-C2 (BBPS Parity — `:agent:bbps` + BFF):** Add BBPS consent gate (`Y`/`N`/`P`/`D` + accept flow) and complaint raising + tracking; fix AU32 (amount editability).
3. **WP-C3 (CMS Cash Pickup/Drop — `:agent:cms` + BFF):** Add 7-digit Employee ID lookup → Amount → SMS OTP (3 attempts) → TPIN submit alongside existing native biller flow.
4. **WP-C4 (Common Print & Location — `:agent:common`):** Add `PrintManager` (`PrintedPdfDocument`) print action to receipt viewer (alongside `FileProvider` share, AU14) and wire location-permission helper for money services that require coordinates.
5. **WP-C5 (PG Parity Step 2 — `:agent:pg`):** Implement full `PG_PARITY.md` §0 tabs on `:agent:pg` after Core/BFF PG Step 2 lands.
6. **WP-C6 (Settlement/Credit Android Extras, pending Q4/Q5):** Add Lien History and/or Credit Bank Whitelist if approved.

---

## Owner Questions

1. **Location Gate on Recharge, BBPS & CMS Entry:** Legacy `androidcico` (`RechargeBaseActivity`, `OttBaseActivity`, `YesBankBbpsActivity`, `CMS3Activity`) blocks on GPS location at activity entry and exits if permission is denied. [WEB_PARITY_CORE §0](WEB_PARITY_CORE.md#0-owner-decisions-14-dec-2026) says sign-in checks location without blocking, while money services that need location keep their own gate. **Recommendation:** Follow legacy — require GPS location permission/coordinates before submitting Recharge, BBPS, and CMS transactions (with clear inline prompt + Settings deep-link if denied).
2. **Android Receipt Printing (`PrintManager`):** `YesQrReceiptActivity` (`slipmodule`) supports Android system printing (`PrintManager` + `PrintedPdfDocument`), whereas Rudra `:agent:common` (`ReceiptShare.kt`) only supports PNG share via `Intent.ACTION_SEND`. **Recommendation:** Follow legacy — add a `Print` action using Android `PrintManager` alongside `Share` in `:agent:common`'s receipt viewer.
3. **LIC & JRI Modules:** `androidcico` has `lic` (Compose) and `jrimodule`, while [P10 §1](P10_AGENT_APP.md#1-goal) excluded LIC from Android and [WEB_PARITY_BILLS §0](WEB_PARITY_BILLS.md#0-owner-decisions-14-dec-2026) consolidated non-LIC utility into BBPS. **Recommendation:** Keep JRI consolidated into `:agent:bbps` and keep LIC out of `:agent:app` unless `:agent:insurance` is added later.
4. **Lien History (`LienHistoryFragment`):** `addaccountbanksettlement` has a dedicated Lien History report (`agentLienList`) in the drawer, which is absent from `bank_stlmnt_module` web and `SETTLEMENT_CREDIT_PARITY.md`. **Recommendation:** Follow legacy — add Lien History as a tab or report view under `:agent:settlement` / `:agent:dashboard` Reports.
5. **Credit Bank Whitelist (`creditbankwhitelist`) & RemitX Claim (`RemitxClaimActivity`):** `androidcico` has agent source-bank whitelisting (`ProfileFragmentNew` → `CreditWhiteBankListActivity`) and RemitX Claim (`newcreditrequestmodule`), neither of which is in `SETTLEMENT_CREDIT_PARITY.md`. **Recommendation:** Follow legacy for `creditbankwhitelist` (add under `:agent:credit` or Profile) and defer `RemitxClaim` unless RemitX is active in Core.
