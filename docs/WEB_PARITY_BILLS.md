# Web Portal Parity Inventory: Recharge, BBPS, Enkash, LIC & Insurance Renewal (Legacy → Rudra)

- **Owner rule (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules (project rules) intentionally differ (6-digit TPIN on every money submit including incoming money; amount limits from server config; field errors on the field; user-facing messages in one place; APIs English-only; no DB deletes; outside providers simulated), those differences are called out as **Intentional Rule** rather than gaps.
- **Legacy baseline (read-only, HEAD `f854cbc0e`):**
  - `modules/rapi_recharge_module/src/**`
  - `modules/new_bbps_module/src/**`
  - `modules/bbps_module/src/**`
  - `modules/enkash_module/src/**`
  - `modules/lic_jri_module/src/**`
  - `modules/insurance_renewal_module/src/**`
  - Portal entry points & route guards: `modules/dashboard_module/src/app/components/serviceContainer/ServiceContainer.tsx`, `modules/login_module/src/routesConfig/routesData.js`, `modules/login_module/src/app/authGaurd/AuthGaurd.tsx`
- **Rudra baseline (read-only):** `apps/recharge/src/**`, `apps/bbps/src/**`, `apps/insurance/src/**`, `apps/cms/src/**` (checked for Enkash mapping), `bff/src/modules/{recharge,bbps,insurance}/**`, `bff/src/core/contract/schemas.ts`, `mobile/android/agent/recharge/**`, `mobile/android/agent/bbps/**`, and the project's standing product rules.
- **Unverified items:** Legacy backend-only validation rules, dynamic report column schemas (`PARAM1..N` / `DisplayTextL`/`DisplayTextR`) returned by `commonreportapi/report/*` and `txnSlip/*`, server-driven `getServiceFee`/`getServiceChargeFee` GST formulas, and `getUserConfigData` TPIN toggle rules are marked **unverified** where not statically typed in frontend source.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win where they apply (6-digit TPIN on every money submit, limits from server config, field errors on the field, outside providers simulated).

- **Prepaid recharge: plan only, as in legacy** — the amount comes from the chosen plan; no free amount entry.
- Follow legacy (owner default): OTT subscription tab in recharge (Q-A1), BBPS consent gate (Q-B1), BBPS complaint raising and tracking (Q-B2), insurance renewal Renew action with partner redirect against simulated URLs (Q-C1).
- TPIN: Rudra's mandatory 6-digit TPIN stays (Q-A3, standing rule).
- Non-LIC utility payments live in `apps/bbps`; `apps/insurance` keeps LIC premium and renewals (Q-C2). Enkash card-detail fetch is provider behaviour behind bill fetch (Q-B3).

## Summary Table

| Legacy Module              | Rudra Target                                                   | Status                   | High  | Medium | Low   |
| -------------------------- | -------------------------------------------------------------- | ------------------------ | ----- | ------ | ----- |
| `rapi_recharge_module`     | `apps/recharge`, `bff/src/modules/recharge`, `:agent:recharge` | Active                   | 1     | 3      | 3     |
| `new_bbps_module`          | `apps/bbps`, `bff/src/modules/bbps`, `:agent:bbps`             | Active (primary BBPS)    | 2     | 1      | 3     |
| `enkash_module`            | `apps/bbps` (alternate BBPS provider; **not** `apps/cms`)      | Active (alternate BBPS)  | 0     | 1      | 0     |
| `bbps_module`              | — (superseded by `new_bbps_module`)                            | Dead / Unwired in router | 0     | 0      | 0     |
| `lic_jri_module`           | `apps/insurance`, `bff/src/modules/insurance` (+ `apps/bbps`)  | Active (LIC + utility)   | 1     | 1      | 2     |
| `insurance_renewal_module` | `apps/insurance` (`Renewals.tsx`), `bff/src/modules/insurance` | Active                   | 1     | 0      | 1     |
| **Total**                  |                                                                |                          | **5** | **6**  | **9** |

---

# Part A: Recharge (`rapi_recharge_module` → Rudra Recharge)

## A.1 Mapping

- **Legacy:** `/Users/prateek_kumar/Documents/temp/agentportal-react/modules/rapi_recharge_module/src/**`
- **Rudra:** `apps/recharge/src/*`, `bff/src/modules/recharge/*`, `:agent:recharge` (`mobile/android/agent/recharge/**`).
- **Dead / unimported:** No dead submodules; all 5 tabs (`PREPAID`, `DTH`, `POSTPAID`, `OTT`, `RECHARGEHISTORY`) are wired in `RapipayRecharge.tsx:97-115`.

## A.2 Who uses it and how it is reached

- **Roles & Eligibility:**
  - Portal agents with `localStorage.getItem("PUSHRECHARGE") === "Y"` (`ServiceContainer.tsx:575,841`, `AuthGaurd.tsx:158`). Also visible in `temp` fallback list for `REACT_APP_VAPT_RMN` allowlisted agents (`ServiceContainer.tsx:838-842`).
  - **Rudra today:** Gated by `entitlements` row `serviceCode = "recharge"` (`apps/recharge/src/RechargeAccess.tsx`, `bff/src/modules/recharge/routes.ts:62-70`).
- **Entry Points, Menus & Routes (in order):**
  1. **Dashboard Service Tile** (`ServiceContainer.tsx:572-576,838-842`) → label `landingPage.services.rapipayRecharge` → navigates to `/rapiRecharge` (`ServiceContainer.tsx:424-425`).
  2. **Router Configuration** (`routesData.js:158-166,410-413`): `/rapiRecharge` → `scope: "rapirechargemodule"`, `module: "./RapiRecharge"` (`rapi_recharge_module/src/AppContent.tsx` → `RapipayRecharge.tsx`).
  3. **Top Service Tabs** (`RapipayRecharge.tsx:34-75,97-115`, `TabComponent.tsx:88-140`): driven by `GET /pushRecharge/recharge/Category` (`activeStatus === "Y"`):
     - `PREPAID` (`Prepaid Mobile`) → `<PrepaidMobile />`
     - `DTH` (`DTH Recharge`) → `<DthRecharge />`
     - `POSTPAID` (`Postpaid Mobile`) → `<PostpaidMobile />`
     - `OTT` (`OTT Subscription`) → `<OttSubscription />`
     - `RECHARGEHISTORY` (`Transaction History`) → `<TransactionHistory />`

## A.3 Feature Inventory (Legacy `rapi_recharge_module/src`)

### A.3.1 Prepaid Mobile (`PrepaidMobile.tsx`, `RechargeYourMobile.tsx`, `Plans.tsx`, `PlanTable.tsx`, `PrepaidHistory.tsx`)

- **Mount calls (`RapipayRecharge.tsx:87-92`, `PrepaidMobile.tsx:82-84`):**
  - `GET /commonApis/getBalance`
  - `GET /pushRecharge/recharge/Category`
  - `GET /pushRecharge/recharge/PREPAID` (returns `prepaidData` operators and `stateData` circles)
- **Form Fields (`RechargeYourMobile.tsx:343-479`, `validation.js:8-24`):**
  1. `Mobile Number *` (`remitterMobileNumber`): `type="number"`, `autoComplete="new-password"`, blocks `e, E, +, -, ., ArrowUp, ArrowDown`, strips leading `0-5` and non-digits, max 10 digits, regex `/^[6-9]\d{9}$/`. At 10 digits, auto-calls `GET /pushRecharge/checkOperator?mobileNumber=...` (`PrepaidMobile.tsx:86-92`), which auto-populates `Operator` and `Circle`.
  2. `Operator *` (`operatorType`): `Form.Select` from `prepaidData` (`operatorName`). Selecting fetches `GET /pushRecharge/recharge/planType/{operatorName}` (`PrepaidMobile.tsx:125-139`).
  3. `Circle *` (`operatorCircle`): `Form.Select` from `stateData` (`circleName`). When both `operatorId`, `operatorCircle`, and `planTypeData` exist, auto-calls `GET /pushRecharge/getPlanDetails/?circleId=...&operatorId=...&planType=...` (`PrepaidMobile.tsx:151-178`).
  4. `Amount *` (`amount`): `type="number"`, **`disabled`** (`RechargeYourMobile.tsx:467`) — populated only by clicking a plan row's amount button in `PlanTable.tsx:74-88`.
- **Actions & Right Column:**
  - `View Plans` button: opens `Plans` card in right column (`PlanTabs.tsx` + `PlanTable.tsx` with search input `"Search plan here"` and clickable amount buttons); otherwise right column shows `PrepaidHistory` (`MOBILE_RECHARGE` report).
  - Reload icon (`IoReloadCircleOutline`): clears form, operator, circle, plans.
  - `Recharge` button: enabled when 10-digit mobile + operator + circle + amount are set. Checks `getOperativeBalance - Number(amount) < 0` → Swal `"Insufficient Balance"` (`RechargeYourMobile.tsx:295-309`); else calls `GET /commonApis/getUserConfigData` + `getBalance` and opens `PaymentDialog`.
- **Confirmation & TPIN Dialog (`PaymentDialog.tsx:48-106`, `RechargeYourMobile.tsx:24-136`):**
  - Displays table: `Mobile / VC No.`, `Operator Name`, `Circle`, `Amount`.
  - If `isTpinEnabled === "Y"`, shows 4-digit `Transaction Pin` (`type="password"`, `autoComplete="new-password"`, numeric max 4, hashed with `SHA-256` on submit).
  - `Submit` → `POST /pushRecharge/pushrecharge` (`amount`, `circleId`, `latitude`, `longitude`, `operatorCode`, `operatorName`, `operatorState`, `rechargeType: "PREPAID"`, `tPin`, `transactingFor: "mobile"`, `transactingId`).
  - Outcome: opens `InvoiceModal` (`InvoiceModal.tsx:20-141`) with `Print` (`window.print`), `Close`, and `Share on WhatsApp` (`https://web.whatsapp.com/send?text=...`), and refreshes balance.

### A.3.2 DTH Recharge (`DthRecharge.tsx`, `RechargeYourDth.tsx`, `Customer.tsx`, `DthHistory.tsx`)

- **Mount calls (`DthRecharge.tsx:61-63`):** `GET /pushRecharge/recharge/DTH`.
- **Form Fields (`RechargeYourDth.tsx`, `validation.js:26-53`):**
  1. `VC / Subscriber Number *` (`vcNumberData`): min 6 chars (`dthNoMinlength`).
  2. `Operator *` (`operatorType`): `Form.Select` from `dthData`.
  3. `Amount *` (`amountData`): editable numeric input. Validation (`validation.js:30-53`):
     - If `operatorType` is `"Videocon"` or `"Dish TV"`: `150 <= amount <= 9999` (`"Please enter a recharge amount between Rs 150 and Rs 9999."`).
     - Otherwise: 2–4 digits matching `/[5-9][0-9]|[1-9][0-9][0-9]|[1-9][0-9][0-9][0-9]/` (₹50–₹9,999).
- **Actions & Right Column:**
  - `View Plans` / Customer Info button (`DthRecharge.tsx:65-75`): when `operatorType` is selected and `vcNumber.length >= 6`, calls `GET /pushRecharge/getVcDetails?operator=...&vcNumber=...&type=DTH` and renders `Customer.tsx` table in right column (dynamic header row `getVcDetailsData[0]` + body rows); otherwise shows `DthHistory` (`DTH_RECHARGE` report).
  - `Recharge` → balance check → `PaymentDialog` (Mobile/VC No, Operator Name, Amount, 4-digit TPIN if `isTpinEnabled === "Y"`) → `POST /pushRecharge/pushrecharge` (`rechargeType: "DTH"`, `transactingFor: "dth"`) → `InvoiceModal`.

### A.3.3 Postpaid Mobile (`PostpaidMobile.tsx`, `PayMobileBill.tsx`, `PostpaidHistory.tsx`)

- **Mount calls (`postpaidMobileService.ts:22-41`):** `GET /pushRecharge/recharge/POSTPAID`.
- **Form Fields (`PayMobileBill.tsx`, `validation.js:8-24`):**
  1. `Mobile Number *` (`remitterMobileNumber`): 10 digits `/^[6-9]\d{9}$/`, auto-detects operator via `checkOperator` (no circle required).
  2. `Operator *` (`operatorType`): `Form.Select` from `postpaidData`.
  3. `Amount *` (`amountValue`): editable integer rupees, `min(3)` (₹100+), `/^[1-9][0-9]*$/`.
- **Flow:** `Pay` → balance check → `PaymentDialog` (Mobile/VC No, Operator Name, Amount, 4-digit TPIN if `isTpinEnabled === "Y"`) → `POST /pushRecharge/pushrecharge` (`rechargeType: "POSTPAID"`, `transactingFor: "mobile"`) → `InvoiceModal`. Right column shows `PostpaidHistory` (`MOBILE_BILL_PAYMENT` report).

### A.3.4 OTT Subscription (`ottSubscription/index.tsx`, `ottForm.tsx`, `ottPlanTable.tsx`, `modalComponent.tsx`, `ottHistory/index.tsx`)

- **Mount calls (`ottService.ts:18-40`):** `GET /ottRecharge/ottOperatorList`.
- **Form Fields (`ottForm.tsx:221-359`, `validation.js:55-69`):**
  1. `Operator *` (`operatorType`): `Form.Select` from `operatorList`; selecting calls `GET /ottRecharge/fetchOttPlan?operatorCode=...`.
  2. `Mobile Number *` (`remitterMobileNumber`): 10 digits `/^[6-9]\d{9}$/`.
  3. `Email *` (`emailId`): max 100 chars, `/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/`.
  4. `Amount *` (`amount`): **`disabled`** (`ottForm.tsx:310`), populated by selecting a plan in `ottPlanTable.tsx`.
- **Flow:** `View Plans` shows OTT plans table in right column; `Recharge` opens `ModalComponent` + `ModalData` (confirm + 4-digit TPIN if `isTpinEnabled === "Y"`) → `POST /ottRecharge/ottRecharge` → `InvoiceModal`. Right column default shows `ottHistory` (`OTT_RECHARGE` report + `txnSlip/OTT_RECHARGE/{txn_id}`).

### A.3.5 History & Reports (`PrepaidHistory.tsx`, `DthHistory.tsx`, `PostpaidHistory.tsx`, `ottHistory`, `TransactionHistory.tsx`)

- **Endpoints:** `GET /commonreportapi/report/{MOBILE_RECHARGE|DTH_RECHARGE|MOBILE_BILL_PAYMENT|OTT_RECHARGE|PUSHALL}?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD` and `GET /commonreportapi/txnSlip/{MOBILE_RECHARGE|OTT_RECHARGE}/{txn_id}`.
- **Filters (`dateComponent.tsx:48-120`):** `Date From` & `Date To` (`DesktopDatePicker`, `MM/DD/YYYY`, `disableFuture`, `minDate`: 6 months ago, default today; `Submit` disabled if `fromDate > toDate`), plus client-side `Filter` text search across all row values.
- **Table (`prepaidHistoryTable.tsx`, `TransactionHistoryTable.tsx`):** Dynamic JSON-parsed header row `[0]` + data rows `[1..]` (exact backend column keys **unverified**), `TablePagination` `[5, 10, 20, 50, 100]` (default 10), per-row `Invoice` button opening `InvoiceModal` (Print + WhatsApp share). No CSV export button on these tables.

## A.4 Gap Table vs Rudra (Recharge)

| Area / Step / Field                                          | Legacy Behaviour                                                                                                                                 | Rudra Web (`apps/recharge`)                                                                                                | Rudra BFF & Core Contract                                                    | Rudra Android (`:agent:recharge`)                                       | Severity                                               |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------ |
| **OTT Subscription tab**                                     | 4th tab `OTT Subscription` (`ottForm.tsx`): Operator, Mobile, Email, `fetchOttPlan`, disabled Amount, TPIN, `ottRecharge`, `OTT_RECHARGE` report | **Not implemented** (`kinds` only has `prepaid`, `postpaid`, `dth` in `recharge.ts:21-24`)                                 | No OTT operator/plan/recharge endpoints or schema                            | **Not implemented** (`RechargeKind` only `PREPAID`, `POSTPAID`, `DTH`)  | **High**                                               |
| **DTH Customer / VC Info lookup**                            | `getVcDetails` button fetches DTH subscriber/plan info and displays `Customer.tsx` table                                                         | **Not implemented** (`useListRechargePlansQuery` skipped when `!prepaid`, `RechargePage.tsx:187`)                          | No DTH `getVcDetails` / customer info endpoint                               | **Not implemented**                                                     | **Medium**                                             |
| **DTH operator-specific min/max limits**                     | `Videocon`/`Dish TV`: ₹150–₹9,999; other DTH: ₹50–₹9,999 (`validation.js:30-53`)                                                                 | Fixed ₹0.01–₹10,00,000 (`MAX_TRANSACTION_PAISE`, `recharge.ts:44`)                                                         | `POST /transactions` accepts any `amount >= 1` up to `MAX_TRANSACTION_PAISE` | Fixed ₹0.01–₹10,00,000 (`RechargeModels.kt:42,88`)                      | **Medium** (Standing rule: server config limits)       |
| **Postpaid minimum amount**                                  | ₹100 minimum (`min(3)`, `validation.js:16`)                                                                                                      | ₹0.01–₹10,00,000 (`recharge.ts:44`)                                                                                        | No per-kind min amount in `rechargeDetailsSchema`                            | ₹0.01–₹10,00,000 (`RechargeModels.kt:88`)                               | **Medium** (Standing rule: server config limits)       |
| **Prepaid amount editability & suggestions**                 | Amount input is `disabled` (`RechargeYourMobile.tsx:467`); must pick from `PlanTable`                                                            | Editable `PaymentAmountField` + `Browse plans` (`PlansDialog`) + `last`/`popular` suggestions (`RechargePage.tsx:169-212`) | `GET /recharge/suggestions` + `GET /recharge/plans`                          | Editable amount + `Plans` screen + suggestions (`RechargeViewModel.kt`) | **Low** (Rudra UX improvement; see Owner Q-A2)         |
| **Auth factor (4-digit optional vs 6-digit mandatory TPIN)** | 4-digit TPIN only if `isTpinEnabled === "Y"` (`SHA-256`)                                                                                         | Mandatory 6-digit `TpinDialog` on every money submit (`RechargePage.tsx`)                                                  | BFF `verifyTpin` on `POST /transactions`                                     | Mandatory 6-digit TPIN via `MoneyAction`                                | **Intentional Rule** (the project rules standing rule) |
| **History & Receipts**                                       | 4 per-tab History cards + 5th `Transaction History` tab (`PUSHALL`), 6-month DatePicker, `InvoiceModal` (Print + WhatsApp)                       | `Today` tab (`TodayHistory`) + global `/reports?service=recharge` + `InvoiceDialog` (Print + WhatsApp)                     | `GET /reports` + `GET /transactions`                                         | `Today` tab + global Reports + Receipt                                  | **Low** (except `OTT_RECHARGE` missing)                |

## A.5 Contract Impact (Recharge)

1. **If OTT Subscription is kept:**
   - **Core & BFF (`bff/src/core/contract/schemas.ts`, `bff/src/modules/recharge/routes.ts`):** Add `kind: "ott"` to `rechargeOperatorsQuerySchema` (or `/ott/operators` & `/ott/plans`), add `email` and `planId` to `ott` variant of `rechargeDetailsSchema`, and add `ott` simulator responses.
2. **If DTH VC/Customer Info lookup is kept:**
   - **Core & BFF:** Add `POST /v1/recharge/dth/customer-info` (`operatorCode`, `number`) returning subscriber name, balance, next due date, and plan details.
3. **Per-kind / per-operator limits from server config:**
   - Extend `GET /recharge/operators` (or `GET /config/limits`) to return `minAmountPaise` / `maxAmountPaise` per operator/kind so Web & Android validate against server config instead of hardcoded `MAX_TRANSACTION_PAISE`.

## A.6 Proposed Build Order (Recharge)

- **WP-R1 (Contract + Simulator + BFF):** Add server-driven `minAmountPaise`/`maxAmountPaise` to `listRechargeOperators`, DTH customer-info lookup endpoint, and (if approved in Owner Q-A1) `ott` kind + plans + transaction variant; run `pnpm core:generate` & `pnpm api:generate`.
- **WP-R2 (Web `apps/recharge`):** Depends on WP-R1. Wire server-driven min/max limits in `prepareRecharge`, add DTH `Customer Info` lookup card/dialog, and add `OTT` tab (Operator, Mobile, Email, Plans, Submit) if approved.
- **WP-R3 (Android `:agent:recharge`):** Depends on WP-R1. Mirror WP-R2 in `RechargeViewModel.kt` and `RechargeScreens.kt`.

## A.7 Owner Questions (Recharge)

1. **Q-A1 (OTT Subscription):** Legacy `rapi_recharge_module` has an `OTT Subscription` tab (`ottOperatorList`, `fetchOttPlan`, `ottRecharge` with Mobile + Email + Plan). Rudra has only `prepaid`, `postpaid`, `dth`. **Recommendation:** Follow legacy and add `OTT` to `apps/recharge`, BFF, Core, and `:agent:recharge` (or confirm if OTT is out of scope for v2 launch).
2. **Q-A2 (Prepaid Manual Amount vs Plan-Only):** Legacy disables the Prepaid amount field so agents must pick a plan; Rudra allows both plan selection and manual amount entry plus recent/popular suggestions. **Recommendation:** Keep Rudra's editable amount + plan picker + suggestions (strictly more capable; server still validates plan/amount).
3. **Q-A3 (TPIN 4-digit optional vs 6-digit mandatory):** Legacy uses 4-digit TPIN only when `isTpinEnabled === "Y"`. **Recommendation:** Keep Rudra's mandatory 6-digit TPIN (the project rules standing rule).

---

# Part B: BBPS & Enkash (`new_bbps_module`, `enkash_module`, `bbps_module` → Rudra BBPS)

## B.1 Mapping

- **`new_bbps_module` (Active, primary)** → `apps/bbps`, `bff/src/modules/bbps`, `:agent:bbps`.
- **`enkash_module` (Active, alternate BBPS provider)** → `apps/bbps`, `bff/src/modules/bbps`, `:agent:bbps` (**Note:** `enkash_module` is BBPS bill payment via Enkash, **not** Cash Collection `apps/cms`). It shares the same flow as `new_bbps_module` (without `ConsentDialog`, `HelpAndSupport`, or `PaymentSuccessDialog`), plus a `CREDIT_CARD` 4-digit `getCardDetails` lookup.
- **`bbps_module` (Dead / Superseded):** Old IDFC BBPS module (`/bbps/*`, `IDFC_BBPS` reports). Although `ServiceContainer.tsx:715,834` and `AuthGaurd.tsx:157` still reference `/bbps`, **`login_module/src/routesConfig/routesData.js` has no `bbps` route and no `bbpsConfig`**, so `/bbps` cannot load any module. Superseded by `new_bbps_module`.

## B.2 Who uses it and how it is reached

- **Roles & Eligibility:**
  - `new_bbps_module`: `commonServices.find(item => item.catoegyrID === "yesBbps")?.activeStatus === "Y"` (`ServiceContainer.tsx:141-143,719-723`).
  - `enkash_module`: `NEW_COMMON_SERVICE` has `SERVICE_NAME === "ENKASH_KEY"` with `STATUS === "Y"` (`ServiceContainer.tsx:145-147,819-823`, `AuthGaurd.tsx:140`).
  - **Rudra today:** Gated by `entitlements` row `serviceCode = "bbps"` (`apps/bbps/src/BbpsAccess.tsx`, `bff/src/modules/bbps/routes.ts:46-52`).
- **Entry Points & Routes:**
  1. `new_bbps_module`: Dashboard tile `landingPage.services.bharatBillPaymentSystem` → `/newbbps` (`routesData.js:15-23,426-429`).
  2. `enkash_module`: Dashboard tile `"Bill Payment"` → `/billpayment` (`routesData.js:277-285,598-601`).

## B.3 Feature Inventory (Legacy `new_bbps_module/src` & `enkash_module/src`)

### B.3.1 BBPS Consent Gate (`new_bbps_module/src/bbps/Bbps.tsx:73-142`, `ConsentDialog.tsx:22-182`)

- **Mount check (`new_bbps_module` only):** Calls `GET /superBbps/consentStatus`.
  - If `consent === "Y"` (`200`): proceeds to `getBalance` + `getBillerCategory`.
  - Otherwise opens non-dismissible `ConsentDialog` (`disableEscapeKeyDown`): if `consent === "N"`, renders checkbox with `yesConsentMessage` + `Submit` (`POST /superBbps/submitConsent` `{ consent: "Y" }`) and `Cancel` (navigates to `/dashboard`); otherwise shows message + `Go to Dashboard`.

### B.3.2 Category Tabs & Dynamic Biller Form (`Bbps.tsx`, `TabComponent.tsx`, `SubBpps.tsx`, `SubBbpsDynamicForm.tsx`)

- **Categories:** `GET /superBbps/billerCategory` (or `/enkash/billerCategory`) renders scrollable category tabs + `Transaction History` tab.
- **Left Card — Biller & Parameters (`SubBbpsDynamicForm.tsx:153-524`):**
  1. `Select Biller *`: `Autocomplete` populated by `GET /superBbps/billerList/{billerCategory}` (or `/enkash/billerList/...`). Selecting a biller loads `customerParams` (`paramName`, `ISRequired`/`mandatory`, `regex`/`paramRegex`, `minLength`, `maxLength`, `paramKey`, `invalidParamError`, and optional `paramValues` array).
  2. **Dynamic Parameter Fields:**
     - If `paramValues` is a non-empty array → renders `Autocomplete` dropdown (`SubBbpsDynamicForm.tsx:167-205`).
     - Otherwise → renders `TextField` with `maxLength`/`minLength` and regex validation on blur/change (`SubBbpsDynamicForm.tsx:207-232`). Date hints generated if `paramKey` contains `yyyy` and `mm`.
     - **Enkash `CREDIT_CARD` special case (`enkash_module/src/bbps/subBbps/SubBbpsDynamicForm.tsx:305-312`):** When `type === "CREDIT_CARD"` and `field.paramKey === "ad1"` reaches 4 digits, calls `GET /enkash/getCardDetails`.
  3. `Fetch Bill` / `Quick Pay` button: calls `POST /superBbps/billFetch` (`acqLat`, `acqLong`, `localDateTime`, `customerMobile`, `billerCategory`, `customerParams`, `bbpsChannel: "06"`, `billerId`, `deviceCommunicationId`). If fetched bill amount is `0`, shows Swal `"No bill due"` (`SubBbpsDynamicForm.tsx:109-119`).

### B.3.3 Bill Review, Amount Exactness, Fee Quote & TPIN (`QuickPayModal.tsx`, `OtpDialog.tsx`)

- **Step 1 — `QuickPayModal.tsx:32-354`:**
  - Displays `billDisplay` key-value rows (`Customer Name`, `Bill Date`, `Due Date`, etc.).
  - `Amount *`: enforces `paymentAmountExactness` (`"Exact"` = locked; `"Exact and below"` = whole-number integer `minLimit..billAmount`; `"Exact and above"` = whole-number `>= billAmount`; `""`/`"NA"` = decimal up to 2 places, `minLimit..maxLimit`, max 8 integer digits). Shows amount in words (`withDecimal`).
  - `Proceed` → calls `GET /superBbps/getServiceChargeFee` (`txnAmount`, `billercategory`).
- **Step 2 — `OtpDialog.tsx:62-275`:**
  - Displays parameter value, `Account Holder Name`, `Bill Number` (`refId`), and all `serviceChargeFeeData` rows (e.g. `Transaction Amount`, `Service Fee`, `Debit Amount`).
  - If `isTpinShow` is true, renders 4-digit `Transaction Pin*` (`type="password"`, numeric max 4, `SHA-256` hashed).
  - `Submit`: checks `Debit Amount <= UserBalance` → if sufficient, calls `POST /superBbps/billPay` (`bbpsChannel: "06"`, `billRequestForm: "WEB"`, `tPin`, `refId`, `customerParams`, etc.) and refreshes balance.
- **Step 3 — Success Animation & Invoice (`SubBbpsDynamicForm.tsx:324-344`, `PaymentSuccessDialog.tsx`, `InvoiceModal.tsx`):**
  - `new_bbps_module` shows 3-second `PaymentSuccessDialog` with audio chime, then opens `InvoiceModal` (`txnSlipData`: Print, Close, **WhatsApp Share**, and **Help & Support** button).

### B.3.4 Transaction History, Help & Support, and Track & Status (`TransactionHistory.tsx`, `HelpAndSupport.tsx`, `TrackAndStatus.tsx`)

- **History (`dateComponent.tsx:79-120`, `TransactionHistoryTable.tsx`):** `From Date` / `To Date` (max 181 days ago, `disableFuture`), `Submit` calls `GET /superBbps/bbpsHistory?fromDate=...&toDate=...`, client search `"Search By TxnID/Mobile No."`, pagination, per-row `Invoice` (`GET /superBbps/bbpsInvoice/{requestId}`) and `Help & Support` action.
- **Complaint Raising (`HelpAndSupport.tsx:32-191`):** Fetches `GET /superBbps/messageList` (list of complaint `disposition` + `description` radio options) and submits `POST /superBbps/raiseComplaint` (`txnReferenceId`, `description`, `disposition`).
- **Track & Status (`TrackAndStatus.tsx:155-366`):** Modal listing complaint/transaction status history with search text + status dropdown filters.

## B.4 Gap Table vs Rudra (BBPS & Enkash)

| Area / Step / Field                                          | Legacy Behaviour                                                                                                 | Rudra Web (`apps/bbps`)                                                                                                          | Rudra BFF & Core Contract                                     | Rudra Android (`:agent:bbps`)                                          | Severity                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------ |
| **BBPS Consent Gate**                                        | `new_bbps_module` checks `consentStatus` on mount and blocks with `ConsentDialog` (`submitConsent`) until `"Y"`  | **Not implemented** (`BbpsPage.tsx` loads categories directly)                                                                   | No `consentStatus` / `submitConsent` endpoints                | **Not implemented**                                                    | **High**                                               |
| **Complaint / Help & Support + Track Status**                | `HelpAndSupport.tsx` (`messageList` + `raiseComplaint` from Invoice & History) + `TrackAndStatus.tsx` modal      | **Not implemented**                                                                                                              | No BBPS complaint or status-tracking endpoints                | **Not implemented**                                                    | **High**                                               |
| **Dynamic parameter dropdown (`paramValues`)**               | Renders `Autocomplete` when `field.paramValues` is non-empty (`SubBbpsDynamicForm.tsx:167-205`)                  | Only renders `TextField` (`PaymentForm.tsx`)                                                                                     | `bbpsParamSchema` has no `options` / `paramValues` field      | Only renders text input (`BbpsScreens.kt`)                             | **Medium**                                             |
| **Enkash `CREDIT_CARD` `getCardDetails`**                    | `enkash_module` auto-calls `getCardDetails` when `ad1` reaches 4 digits                                          | Standard biller params + `billFetch` only                                                                                        | No `getCardDetails` endpoint                                  | Standard biller params only                                            | **Medium** (if Enkash card lookup is needed)           |
| **Stepper vs Modals & `PaymentSuccessDialog`**               | Category tabs + 1-card form → `QuickPayModal` → `OtpDialog` → 3s `PaymentSuccessDialog` (audio) → `InvoiceModal` | 4/5-step `StepperForm` (Category → Biller & Details → Amount & Quote → [Payer KYC] → TPIN & Confirm) → Receipt + `InvoiceDialog` | `quoteBbpsPayment` + `POST /transactions` (`service: "bbps"`) | Multi-screen flow (`HOME` → `BILLERS` → `PAY` → [`PAYER`] → `CONFIRM`) | **Low** (Rudra UX; same logical steps)                 |
| **Auth factor (4-digit optional vs 6-digit mandatory TPIN)** | 4-digit TPIN only when `isTpinShow` is true (`SHA-256`)                                                          | Mandatory 6-digit `TpinDialog` (`PaymentForm.tsx`)                                                                               | BFF `verifyTpin` on `POST /transactions`                      | Mandatory 6-digit TPIN via `MoneyAction`                               | **Intentional Rule** (the project rules standing rule) |
| **History & Receipts**                                       | `TransactionHistory` tab (`bbpsHistory`, max 181 days), client search, `InvoiceModal` (Print + WhatsApp)         | `Today` tab (`TodayHistory`) + global `/reports?service=bbps` + `InvoiceDialog` (Print + WhatsApp)                               | `GET /reports` + `GET /transactions`                          | `Today` tab + global Reports + Receipt                                 | **Low**                                                |

## B.5 Contract Impact (BBPS)

1. **BBPS Consent (`consentStatus` / `submitConsent`):**
   - **Core & BFF (`bff/src/core/contract/schemas.ts`, `bff/src/modules/bbps/routes.ts`):** Add `GET /v1/bbps/consent` (`{ status: "accepted" | "pending", message: string }`) and `POST /v1/bbps/consent` (`{ accepted: true }`), plus simulator state.
2. **BBPS Complaints (`HelpAndSupport` & `TrackAndStatus`):**
   - **Core & BFF:** Add `GET /v1/bbps/complaints/reasons` (`messageList`), `POST /v1/bbps/complaints` (`transactionId`, `disposition`, `description`), and `GET /v1/bbps/complaints` (status list for `TrackAndStatus`).
3. **Parameter `options` (`paramValues`):**
   - Extend `bbpsParamSchema` in `bff/src/core/contract/schemas.ts` with optional `options: z.array(z.object({ key: z.string(), value: z.string() })).optional()`.

## B.6 Proposed Build Order (BBPS)

- **WP-B1 (Contract + Simulator + BFF):** Add BBPS consent endpoints, complaint reasons/raise/list endpoints, and optional `options` on `bbpsParamSchema`; run `pnpm core:generate` & `pnpm api:generate`.
- **WP-B2 (Web `apps/bbps`):** Depends on WP-B1. Add `ConsentDialog` gate on `BbpsPage`, `SearchSelect` for `param.options` in `PaymentForm.tsx`, and `Raise complaint` + `Track complaints` actions in `TodayHistory` / `InvoiceDialog` (or `BbpsPage`).
- **WP-B3 (Android `:agent:bbps`):** Depends on WP-B1. Mirror consent gate, param dropdowns, and complaint raising/tracking in `BbpsViewModel.kt` and `BbpsScreens.kt`.

## B.7 Owner Questions (BBPS)

1. **Q-B1 (BBPS Consent Gate):** Legacy `new_bbps_module` blocks BBPS until the agent accepts a one-time consent (`consentStatus` / `submitConsent`). **Recommendation:** Follow legacy and add the consent check + dialog to `apps/bbps` and `:agent:bbps`.
2. **Q-B2 (BBPS Complaint Raising & Tracking):** Legacy `new_bbps_module` has `HelpAndSupport` (`messageList` + `raiseComplaint`) and `TrackAndStatus`. **Recommendation:** Follow legacy and add BBPS complaint raising & tracking to `apps/bbps`, BFF, Core, and `:agent:bbps`.
3. **Q-B3 (Enkash `CREDIT_CARD` `getCardDetails`):** Only `enkash_module` auto-fetches card details on 4-digit `ad1`. **Recommendation:** Treat as provider-specific backend behaviour under `billFetch` unless Enkash is retained as a separate UI flow.

---

# Part C: LIC & Insurance Renewal (`lic_jri_module`, `insurance_renewal_module` → Rudra Insurance)

## C.1 Mapping

- **`lic_jri_module`** → `apps/insurance` (`LicPremium.tsx`, `LicReports.tsx`) and `bff/src/modules/insurance/routes.ts` for `Life Insurance`; non-`Life Insurance` utility categories (`/utilitypayments` → `Electricity.tsx`) map conceptually to `apps/bbps`.
- **`insurance_renewal_module`** → `apps/insurance` (`Renewals.tsx`) and `bff/src/modules/insurance/routes.ts`.
- **Android note:** Android `:agent:insurance` is not in current scope (no `:agent:insurance` module exists yet).

## C.2 Who uses it and how it is reached

- **Roles & Eligibility:**
  - `lic_jri_module` (`/licPayment`): `!REACT_APP_VAPT_RMN?.includes(agentId) && sessionStorage.getItem("licPayment") === "Y"` (`ServiceContainer.tsx:780-786`, `AuthGaurd.tsx:152`).
  - `lic_jri_module` (`/utilitypayments`): `NEW_COMMON_SERVICE` `SERVICE_NAME === "Utility Payment"` `STATUS === "Y"` (`ServiceContainer.tsx:169-171,789-793`, `AuthGaurd.tsx:142`).
  - `insurance_renewal_module` (`/insuranceRenewal`): `!REACT_APP_VAPT_RMN?.includes(agentId) && sessionStorage.getItem("insuranceRenewal") === "Y"` (`ServiceContainer.tsx:772-778`, `AuthGaurd.tsx:153-154`).
  - **Rudra today:** Gated by `entitlements` row `serviceCode = "insurance"` (`apps/insurance/src/InsurancePage.tsx:24-46`, `bff/src/modules/insurance/routes.ts:63`).
- **Entry Points & Routes:**
  1. Dashboard tiles → `/licPayment`, `/utilitypayments` (`routesData.js:195-203,558-561,606-609`), and `/insuranceRenewal` (`routesData.js:186-194,554-557`).
  2. **Rudra today:** `/insurance` with `SegmentedTabs`: `LIC premium` (`lic`), `Renewals` (`renewals`), `Today` (`today`), plus `All reports` link to `/reports?service=insurance`.

## C.3 Feature Inventory

### C.3.1 LIC Premium (`lic_jri_module/src/licJri/licForm/index.tsx`, `payModal.tsx`, `serviceCharge.tsx`, `jriService.ts`)

- **Mount calls (`licJri/index.tsx:64-77`):** `POST /lic/billlerCategoryDetails` → `POST /lic/billlerDetails` (auto-selects `newBillerByCategory[0]`, e.g. `LI309`).
- **Form Fields (`licForm/index.tsx:83-127,215-250`):**
  1. `Policy Number *`: `type="number"`, max 20 digits, regex `/^[0-9]{1,20}$/`.
  2. `Email Id *`: `type="text"`, max 50 chars, regex `/^(?=.{1,50}$)[^\s@]+@[^\s@]+\.[^\s@]+$/`.
  3. `Date of Birth (dd/mm/yyyy) *`: `type="text"`, placeholder `"dd/mm/yyyy"`, regex `/^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/`.
- **Step-by-Step Flow:**
  1. `Fetch Bill` → `POST /lic/utilityBillFetch` (`billerRequestData`, `operatorId`, `billerCategory`, `channel: "03"`).
  2. Opens `PayModal` (`licComponents/payModal.tsx`) showing fetched policy/premium details → `Proceed` checks `Number(UserBalance) < Number(amount)` → calls `GET /lic/getServiceChargeFee` (`txnamount`, `operatorid: "LI309"`, `channel: "03"`).
  3. Opens `ServiceCharge` (`licComponents/serviceCharge.tsx`) showing fee breakdown + 4-digit TPIN (when `isTpinShow`) → `POST /lic/billPayment` (`SHA-256` TPIN) → `InvoiceModal` + refreshes balance.
- **Non-`Life Insurance` Utility Categories (`licForm/Electricity.tsx`, `QuickPayModal.tsx`, `OtpDialog.tsx`):**
  - Reached via `/utilitypayments` (or non-LIC category tabs): `GET /jriUtility/billerCatDetails` → `GET /jriUtility/billerList/{billerType}` → dynamic fields (with `billerParameterGroupingData` dropdown or regex `TextField`) → `POST /jriUtility/utilityBillFetch` → `QuickPayModal` → `GET /jriUtility/getServiceChargeFee` → `OtpDialog` (4-digit TPIN) → `POST /jriUtility/billPayment` → `NewInvoiceModal`.
- **History (`licJri/transactionHistory/*`):** `GET /commonreportapi/report/BBPS_UTILITY?fromDate=...&toDate=...` + `GET /commonreportapi/txnSlip/BBPS_UTILITY/{txnId}`.

### C.3.2 Insurance Renewal (`insurance_renewal_module/src/components/index.tsx`, `InsuranceRenewalTable.tsx`, `insuranceRenewalService.ts`)

- **Mount calls (`components/index.tsx:20`):** `GET /commonreportapi/report/INSURANCE_RENEWAL`.
- **Table & Filters (`InsuranceRenewalTable.tsx:34-480`):**
  - Search input (`Search` across all row values), `Last updated` timestamp, `S.No.` column + dynamic `txnHistoryHeader` columns (`PARAM1` shows vehicle/product icon: `commercial vehicle`, `shop insurance`, `two-wheeler`, `four-wheeler`, `hospicash`), plus `Action` column with **`Renew`** button (`PARAM8` = partner type). Pagination: `[5, 10, 25, 50, 100]` (default 5).
- **Renew Flow (`InsuranceRenewalTable.tsx:260-343`):**
  1. Clicking `Renew` opens a **5-second countdown popup** displaying the policy's `Vehicle No.` with a `Copy` button (`navigator.clipboard.writeText`).
  2. When countdown reaches `0`, redirects based on `PARAM8`:
     - `"zopper"` → `navigate("/zopper")`
     - `"insurancedekho"` → `GET /insuranceDekho/getRedirectionInsuranceUrl` (external redirect)
     - `"gibl"` → `POST /RapInsurance/apiLogin` (external redirect)

## C.4 Gap Table vs Rudra (Insurance)

| Area / Step / Field                                          | Legacy Behaviour                                                                                                                         | Rudra Web (`apps/insurance`)                                                                                                                      | Rudra BFF & Core Contract                                                       | Severity                                                                |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Renewals `Renew` action & partner redirect**               | `Renew` button per row → 5s countdown popup with `Copy Vehicle No.` → redirects to `Zopper` / `InsuranceDekho` / `GIBL`                  | Table is **read-only** (`Renewals.tsx:156-185`); no `Renew` button, no countdown popup, no partner redirect                                       | `POST /insurance/renewals/search` returns list only (`insuranceRenewalsSchema`) | **High**                                                                |
| **Utility Payments in `lic_jri_module`**                     | `/utilitypayments` serves non-`Life Insurance` categories (`Electricity.tsx`, `jriUtility/*`)                                            | `apps/insurance` only handles `LIC premium` + `Renewals`; utility bills live in `apps/bbps`                                                       | `bff/src/modules/insurance` has only LIC + renewals                             | **High** (if JRI utility is separate from BBPS)                         |
| **LIC form & modal flow**                                    | Fixed/parameterized 3 fields (`Policy Number` 1–20 digits, `Email Id` ≤50, `DOB` `dd/mm/yyyy`) → `PayModal` → `ServiceCharge` TPIN modal | 3-step `StepperForm`: Step 0 Policy details (`policyNumber`, `email`, native `date` DOB) → Step 1 Review & Quote → Step 2 TPIN (`LicPremium.tsx`) | `fetchLicPolicy` → `quoteLicPremium` → `payLicPremium`                          | **Medium** (same logical steps; native date input vs `dd/mm/yyyy` text) |
| **Auth factor (4-digit optional vs 6-digit mandatory TPIN)** | 4-digit TPIN only when `isTpinShow` is true (`SHA-256`)                                                                                  | Mandatory 6-digit `SensitiveInput` TPIN on Step 2 (`LicPremium.tsx:168-180`)                                                                      | BFF `verifyTpin` on `POST /insurance/lic/payments`                              | **Intentional Rule** (the project rules standing rule)                  |
| **Renewals pagination & mobile layout**                      | `S.No.` + dynamic `PARAM*` columns, client `TablePagination` `[5..100]`                                                                  | Typed columns (`Policy number`, `Policyholder`, `Product`, `Due date`, `Premium`, `Status`), cursor paging (25/page), mobile card list            | `POST /insurance/renewals/search` (`cursor`, `limit`, `search`, `status`)       | **Low** (Rudra UX improvement)                                          |
| **LIC History & Receipts**                                   | `BBPS_UTILITY` date-range report + `InvoiceModal` (Print + WhatsApp)                                                                     | `Today` tab (`LicReports.tsx`) + `/reports?service=insurance` + `InvoiceDialog` (Print + WhatsApp)                                                | `GET /insurance/lic/payments` + `GET /reports`                                  | **Low**                                                                 |

## C.5 Contract Impact (Insurance)

1. **If Renewals `Renew` redirect is kept:**
   - **Core & BFF (`bff/src/core/contract/insurance.ts`, `bff/src/modules/insurance/routes.ts`):** Add `partner` (`zopper` | `insurancedekho` | `gibl`) and `vehicleNumber` (optional) to `insuranceRenewalItemSchema`, and add `POST /v1/insurance/renewals/:id/redirect` returning `{ redirectUrl }` (simulated in dev/sandbox).
2. **If `/utilitypayments` (`jriUtility`) is consolidated into `apps/bbps` (recommended):** No `apps/insurance` contract change needed.

## C.6 Proposed Build Order (Insurance)

- **WP-I1 (Contract + Simulator + BFF):** If `Renew` action is kept (Owner Q-C1), add `partner`/`vehicleNumber` to `insuranceRenewalItemSchema` and `POST /insurance/renewals/:id/redirect`; run `pnpm core:generate` & `pnpm api:generate`.
- **WP-I2 (Web `apps/insurance`):** Depends on WP-I1. Add `Renew` button per row in `Renewals.tsx` with countdown/copy dialog and partner redirect.

## C.7 Owner Questions (Insurance)

1. **Q-C1 (Insurance Renewals `Renew` Action):** Legacy `insurance_renewal_module` has a `Renew` button per row that shows a 5-second countdown with `Copy Vehicle No.` and redirects to `Zopper`, `InsuranceDekho`, or `GIBL`. Rudra `Renewals.tsx` is currently read-only. **Recommendation:** Follow legacy and add the `Renew` button + copy/countdown dialog (against simulated redirect URLs per standing rule).
2. **Q-C2 (`lic_jri_module` Non-LIC Utility Categories `/utilitypayments`):** Legacy `lic_jri_module` also serves general utility categories (`Electricity.tsx` via `/jriUtility/*`). **Recommendation:** Consolidate all non-LIC utility bill payments into `apps/bbps` and keep `apps/insurance` focused on LIC Premium and Insurance Renewals.
