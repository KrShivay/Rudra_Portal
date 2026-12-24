# KYC Back-Office Portal Parity Inventory (Legacy → Rudra)

- **Owner directive (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules or prior owner decisions intentionally differ, this document notes them as **intentional differences** rather than gaps.
- **Legacy baseline (read-only):** `~/Documents/gitlabs/EPA_PORTALS/PORTALS/kycportal/src` (ignoring `dist/` and `node_modules/`).
- **Rudra baseline (read-only):** `kyc/web/src/**`, `admin/api/src/modules/kyc/**`, `bff/src/core/contract/kyc.ts`, `docs/P7_KYC_ONBOARDING.md`, and the project's standing product rules.
- **Unverified items:** Legacy backend-only validation rules, exact dynamic-header table schemas (`getOfficerDataForStatus`, `employeeWiseKycCount`, `viewEmployeeActivity`, `kycStatusList`, `searchStatusList`, `getAgentProfile`, `getMerchantProfile`, `getLoanProfile`), and exact `getKycDetail` section keys/fields returned by the legacy Node/Java APIs cannot be verified from frontend source alone and are marked **unverified**.

---

## 0. Owner decisions (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra.

- **Case review:** show document thumbnails inline as in legacy, and keep Rudra's gate: Approve stays disabled until each document has been opened (Q1).
- **Update agent quick upload: add it, as in legacy** — a separate page to replace one image (employee photo, bank proof, PAN) with required remarks; it is audited (Q2).
- **Document types: add the 3 legacy types** (Aadhaar photo, business goods photo, employee photo with business owner) to onboarding capture and KYC review (Q4).
- Follow legacy (owner default): SMID / 8-digit agent code search alongside mobile and PAN (Q3), manager dashboard date range and officer search, officer drill-down, report filters kept on Back, clickable stat cards, case review section links, T&C checkbox and Print.

## Summary Table

| Legacy Module                                          | Rudra Target                                                                                            |  High | Medium |   Low |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----: | -----: | ----: |
| 1. Auth, Roles & Navigation                            | `kyc/web/src/{auth,App,Frame}.tsx`, `admin/api/src/modules/auth`                                        |     0 |      0 |     1 |
| 2. KYC Officer Queue & Case Review                     | `kyc/web/src/Worklists.tsx` (`Queue`), `CaseReview.tsx`, `DocumentViewer.tsx`                           |     0 |      4 |     2 |
| 3. KYC Officer Report                                  | `kyc/web/src/Reports.tsx` (`/officer/report`)                                                           |     0 |      1 |     2 |
| 4. KYC Manager Dashboard, Employee Overview & Reassign | `kyc/web/src/Worklists.tsx` (`Dashboard`, `Officers`, `OpenCases`), `CaseReview.tsx` (`ReassignDialog`) |     2 |      2 |     1 |
| 5. KYC Manager Report                                  | `kyc/web/src/Reports.tsx` (`/manager/report`)                                                           |     0 |      1 |     1 |
| 6. Update Agent Details & Update Agent KYC             | `kyc/web/src/ProfileEdit.tsx` (`/agent-profile`)                                                        |     1 |      2 |     0 |
| 7. KYC Document Verification                           | `kyc/web/src/Tools.tsx` (`/document-verification`), `CaseReview.tsx` (`ClassificationDialog`)           |     0 |      1 |     0 |
| 8. CRM Data (Agent & Merchant)                         | `kyc/web/src/Tools.tsx` (`/agent-crm`)                                                                  |     0 |      2 |     0 |
| **Total**                                              |                                                                                                         | **3** | **13** | **7** |

---

## Standing rules (intentional differences)

Per the project rules (Standing Product Rules) and `docs/P7_KYC_ONBOARDING.md` (23 Nov & 2 Dec 2026):

1. **Own sign-in page & RBAC (`P7_KYC_ONBOARDING.md:14,20`):** Rudra uses its own email/password login (`POST /admin/auth/v1/login`) with forced password change (`POST /admin/auth/v1/password/change`), two roles (`kyc_officer`, `kyc_manager`), and three grants (`kyc_crm_agent`, `kyc_profile_edit`, `kyc_document_verification`) managed in `admin-api`. Legacy Microsoft SSO (`microsoft/signin`), browser geolocation gate at login, and `getManagerAccessPageData` tab-string arrays are intentionally replaced.
2. **No silent profile edits (`P7_KYC_ONBOARDING.md:29`):** Every staff edit in `ProfileEdit` requires a `reasonCode` + `reason`, is audited, and opens a **new pending KYC review** (`409 KYC_REVIEW_OPEN` if one is already pending). Approved records never mutate silently.
3. **No late image edits on completed cases (`P7_KYC_ONBOARDING.md:22`):** Completed cases (`APPROVED`/`REJECTED`) are read-only; document classification (`Change document type`) works only on open cases (`PENDING`/`ASSIGNED`).
4. **Manager-only CSV export (`P7_KYC_ONBOARDING.md:23`):** Rudra adds audited CSV export (`POST /kyc/cases/v1/reports/export`, max 10,000 rows, 7-day range, no Aadhaar/PAN) on `/manager/report`, which legacy lacked.
5. **Merchant CRM & Loan Profile dropped (`P7_KYC_ONBOARDING.md:28`):** `/merchantCrmData` and `LoanProfile` (`getLoanProfile`) are intentionally out of scope.
6. **Field errors & message catalogue (`the project rules:32-33`):** Field errors belong inline on each field (`fieldErrors` from `admin-api`); all user-facing messages live in `kyc/web/src/messages.ts`. APIs are English-only; no DB deletes; outside providers simulated.
7. **PAN lookup (`P7_KYC_ONBOARDING.md:29`):** Rudra adds PAN search alongside 10-digit mobile across queue, report, CRM, and profile edit (`POST /v1/agents/lookup`), exposing only `agentPanMasked` in summaries/details.

---

## 1. Auth, Roles & Navigation

### 1.1 Mapping

- **Legacy:** `app/main/login/Login.jsx`, `app/main/login/tabs/Login1.jsx`, `app/services/jwtService/jwtService.js`, `app/routes/PrivateRoute.jsx`, `app/routes/RouteArray.jsx`, `app/main/components/sidebar/Sidebar.jsx`, `app/main/components/navbar/{Navbar,ToolbarLayout1,UserMenu}.jsx`.
- **Rudra:** `kyc/web/src/auth.tsx` (`AuthCard`, `AuthForm`), `kyc/web/src/App.tsx`, `kyc/web/src/Frame.tsx`, `admin/api/src/modules/auth/routes.ts`.
- **Dead / unimported legacy files:**
  - `app/main/login/tabs/JWTLoginTab.js` — unimported email/password login tab; `Login.jsx:1-11` only renders `Login1.jsx`.
  - `app/pages/**` — Jumbo React template demo pages (dashboards, apps, metrics, widgets, etc.); zero imports from `routes/` or `main/`.
  - `app/main/components/overview/{Overview.js,OverviewConfig.js,store/*}` — unimported template leftover.
  - `app/services/{auth0Service,firebaseService,notificationsService}/` — unused template/stub services.

### 1.2 Who Uses It and How It Is Reached

- **Legacy:**
  1. Unauthenticated users hitting any `PrivateRoute` are redirected to `${VITE_REACT_APP_BASE_API_URL}manager/login` (`PrivateRoute.jsx:13-16`). Users with `localStorage.role === "MANAGER"` are redirected to `manager/overview` (`PrivateRoute.jsx:18-21`).
  2. `/login` (`Login1.jsx:33-120`): Captures browser geolocation (`getLocation`), then opens `${VITE_REACT_APP_MOBILE_API_URL}microsoft/signin` (`loginType = "MICROSOFT"`).
  3. On SSO callback (`jwtService.js:139-227`): calls `GET ${afterSsoUrl}success` → `GET ${ssoLogin}webAuthentication` (sets `sid`, `role`) → `GET ${apiUrlVTwo}getManagerAccessPageData` (returns `accessData[0].accessPage[]` lowercased into `allowedPages`).
  4. `PrivateRoute` checks `allowedTabsForRoute` against `state.user.allowedPages`: `kycmanagerdashboard`, `kycmanagerreport`, `kycofficerdashboard`, `kycofficerreport`, `updateagent`, `updateagentkyc`, `agentcrm`, `merchantcrm`, `kycverification`. If unauthorized for the current route, redirects to the first matching route or `/invalid-route` (`PrivateRoute.jsx:43-59`).
  5. `Sidebar.jsx:18-106` renders 3 collapsible groups filtered by `allowed`:
     - **KYC MANAGER:** `Kyc Manager Dashboard` (`/kycManagerDashboard`), `Kyc Manager Report` (`/kycManagerReport`).
     - **KYC OFFICER:** `KYC Officer Dashboard` (`/kycOfficerDashboard`), `KYC Officer Report` (`/kycOfficerReport`), `Update Agent Details` (`/update-agent`), `Update Agent KYC Details` (`/update-agent-kyc`).
     - **USER DATA:** `Agent User Data` (`/agentCrmData`), `Merchant User Data` (`/merchantCrmData`).
     - **Back to Home:** external link to `${homeUrl}manager/login`.
- **Rudra:**
  - `App.tsx:47-120` restores session via `GET /admin/auth/v1/me` or shows `AuthForm` (`POST /admin/auth/v1/login` email + password; forced `POST /admin/auth/v1/password/change` if `mustChange`).
  - Role `kyc_officer` sees `My queue` (`/officer/queue`) and `My report` (`/officer/report`).
  - Role `kyc_manager` sees `Dashboard` (`/manager/dashboard`), `Open cases` (`/manager/open`), `Report` (`/manager/report`), and `Officers activity` (`/manager/officers`).
  - Grants (`kyc_crm_agent`, `kyc_profile_edit`, `kyc_document_verification`) appear under the `Tools` menu in `Frame.tsx:102-112`.

### 1.3 Gap Table vs Rudra

| Screen / Step     | Legacy                                                   | Rudra                                                                        | Severity | Notes                                                                                                                  |
| ----------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| Sign-in & RBAC    | Microsoft SSO + geolocation + `getManagerAccessPageData` | Email/password + 2 roles + 3 grants (`auth.tsx`, `App.tsx`)                  | —        | **Intentional difference** (P7 decision)                                                                               |
| Top bar / Sidebar | Collapsible left sidebar + dark mode toggle + user menu  | Sticky top bar (`Frame.tsx`) + `Tools` menu + `ThemeModeSwitch` + `Sign out` | Low      | UI/design follows Rudra; `Officers activity` is a separate nav pill even though it duplicates the table on `Dashboard` |

---

## 2. KYC Officer Queue & Case Review

### 2.1 Mapping

- **Legacy:**
  - `app/main/components/kycOfficer/kycOfficerDashboard/{kycOfficerDashboard,kycOfficerDashboardContent,detailsPage,fullscreenModal}.jsx`
  - `app/main/components/kycManager/kycManagerDashboard/StickyNavbar.jsx`
  - `app/main/components/kycOfficer/store/kycOfficerSlice.js`
  - `app/services/kycOfficerService/kycOfficerService.js`
- **Rudra:**
  - `kyc/web/src/Worklists.tsx` (`Queue`, `CountCards`)
  - `kyc/web/src/CaseReview.tsx` (`CaseReview`, `Review`, `ReasonSelect`)
  - `kyc/web/src/DocumentViewer.tsx` (`DocumentViewer`)
  - `admin/api/src/modules/kyc/routes.ts` (`GET /kyc/queue`, `GET /kyc/queue/counts`, `GET /kyc/reviews/:reviewId`, `GET /kyc/reviews/:reviewId/documents/:documentId`, `GET /kyc/reasons`, `POST /kyc/reviews/:reviewId/decision`)

### 2.2 Who Uses It and How It Is Reached

- **Legacy:** Users with `kycofficerdashboard` permission → Sidebar `KYC OFFICER` → `KYC Officer Dashboard` (`/kycOfficerDashboard`). Clicking `Get Details` on a row navigates to `/kycOfficerDashboard/kycDetails?from=dashboard` with `state: { viewType: "update", data: val }`.
- **Rudra:** Users with role `kyc_officer` → `My queue` (`/officer/queue`). Clicking `Review case` / `View case` navigates to `/officer/cases/:caseId` (`CaseReview` in `mode="queue"`).

### 2.3 Feature Inventory

#### A. Officer Queue (`/kycOfficerDashboard`)

- **Mount APIs (`kycOfficerDashboardContent.jsx:66-74`):**
  1. `GET ${apiUrl}getRequestedKyc` (`kycOfficerService.ts:10-30`) → returns `responseData: [{ _id, agentMobileNumber, requestedDate }]`.
  2. `GET ${apiUrl}getKycCountForOfficer` (`kycOfficerService.ts:32-39`) → returns `responseData: { rejectedKyc, approvedKyc, totalKyc }`.
- **Stat Cards (`kycOfficerDashboardContent.jsx:76-95,117-168`):**
  - 3 cards: `Rejected KYC` (`id: "rejected"`), `Approved KYC` (`id: "approved"`), `Total KYC` (`id: "total"`).
  - Clicking any card (when `user.role.includes("kycofficerreport")`) navigates to `/kycOfficerReport?from=dashboard` with `state: { kyc: val.id }`.
- **Queue Table (`kycOfficerDashboardContent.jsx:181-247`):**
  - Title: `KYC Request Details`.
  - Columns: `Agent Mobile No`, `Request Date`, `Action` (`Get Details` button).
  - No search, sort, or pagination on the legacy queue table.

#### B. Case Review (`/kycOfficerDashboard/kycDetails`)

- **Mount APIs (`detailsPage.jsx:443-465`):**
  - From dashboard (`?from=dashboard`): `GET ${apiUrl}getKycDetail` with headers `category: "formSubmit"`, `documentId: data._id`, `agentMobileNumber`, `requestedDate`.
  - From report (`?from=report`): `GET ${apiUrl}getKycDetail` with headers `category: "dataDisplay"`, `documentId: documentId[0]`.
  - Response (`kycOfficerSlice.js:305-315`): `data` (sectioned object, exact keys **unverified**), `kycReasons` (string array), `status.kycSatus`, `status.rejectRemarkData` (`[{ rejectionTag, rejectionRemarks, rejectionType }]`). If `responseCode === "403"`, sets `leadTransfer = true` and shows Swal `"Info!"` → redirects to `/kycOfficerDashboard` (`detailsPage.jsx:421-430`).
- **Top Sticky Bar (`detailsPage.jsx:599-620`):**
  - Back arrow button (`backBtn()` returns to `/kycOfficerDashboard` or `/kycOfficerReport?from=kycDetails` with preserved state).
  - `StickyNavbar`: horizontal section tabs generated from `Object.keys(kycDetail)` for smooth scrolling.
- **Data Sections (`detailsPage.jsx:624-707`):**
  - Every key other than `documentImages` renders a 3-column (`lg={4}`) key-value grid of `SentenceCase(key)` and value (or `"-"`).
- **Document Images Grid (`detailsPage.jsx:39-294,644-663`):**
  - 2-column (`lg={6}`) cards for each entry in `documentImages`.
  - Header: `SentenceCase(field[0])` + `View In Fullscreen` button → opens `FullscreenModal` (`fullscreenModal.jsx:7-128`: `Rotate Image` 90° button, `zoomCheck` 2× scale checkbox, PDF rendering via `FileConverter`, close button).
  - Inline preview: `<img>` for `.jpg/.jpeg/.png` or `<embed type="application/pdf">` for `.pdf` (`400x300`), else `"No Image Available"`.
  - Per-document controls (`viewType === "update"`):
    - `Reject` button (sets `status[key] = "reject"`, clears `reasonRemark[key]`).
    - `Approve` button (sets `status[key] = "approve"`, sets `reasonRemark[key] = "Approved"`).
    - `Select` dropdown (`---Select Remarks---`, `required`, populated from `reasonList`, disabled when `viewType === "view"` or `status === "approve"`).
    - Note: In `view` mode, displays `"Approved"` / `"Rejected"` + disabled reason dropdown from `rejectRemarkData`.
- **Decision Footer (`detailsPage.jsx:709-804`):**
  - Checkbox: `"I have read and I accept terms & conditions"` (`defaultChecked = true`, disabled in `view` mode).
  - Textarea: `Final Remarks / Previous Remarks *` (`minRows=3`, `maxRows=4`, required in `update` mode).
  - Enablement rules (`detailsPage.jsx:387-415`):
    - `Deny` enabled when: all `documentImages` have a `status` AND a `reasonRemark`, `checkbox === true`, and `remarks.length > 0`.
    - `Approve` enabled when: all of the above AND `status` does **not** include `"reject"`.
  - Confirmation (`detailsPage.jsx:508-553`):
    - `Deny` → `AreYouSureSwal("Are you sure you want to deny? (As all the documemts are approved!)" [suffix shown if `!approveBtn`], "error", ...)`
    - `Approve` → `AreYouSureSwal("Are you sure you want to accept?", "info", ...)`
    - Calls `POST ${apiUrl}statusUpdate` with `{ status: "APPROVED"|"REJECTED", rejectionRemarks: { rejectRemarkData: [...] }, documentId, agentMobileNumber, requestedDate, request: kycDetail }`.
    - On `200`: `ShowSwalMsg("success", ...)` → navigates to `/kycOfficerDashboard`. On `403`: `leadTransfer` Swal → redirects to `/kycOfficerDashboard`.

### 2.4 Gap Table vs Rudra

| Screen / Step                               | Legacy                                                                                                                             | Rudra                                                                                                                                                                                           | Severity | Notes                                                                                                                    |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------ |
| Officer Queue stat cards                    | 3 cards (`Rejected`, `Approved`, `Total`), clickable to `/kycOfficerReport` pre-filtered                                           | 4 cards (`Pending`, `Assigned`, `Approved`, `Rejected` in `Worklists.tsx:341-384`), **not clickable**                                                                                           | Medium   | Add click-through from stat cards to `/officer/report` with pre-selected status                                          |
| Case Review sticky section navbar           | `StickyNavbar` jumps to each section (`detailsPage.jsx:614-619`)                                                                   | Missing (`CaseReview.tsx`)                                                                                                                                                                      | Medium   | Add sticky section jump-nav for long cases                                                                               |
| Document card inline preview & approve gate | Inline `<img>`/`<embed>` thumbnail; `Approve` clickable immediately (`detailsPage.jsx:150-229`)                                    | No inline thumbnail in card grid; `Approve` is **disabled until officer opens document** (`CaseReview.tsx:610`, `viewed` state), plus confirmation warns if unviewed (`CaseReview.tsx:840-845`) | Medium   | Step order differs: Rudra blocks `Approve` until document is opened; legacy allows immediate approve with inline preview |
| Terms & conditions checkbox                 | `"I have read and I accept terms & conditions"` (`defaultChecked`, required to enable `Approve`/`Deny`, `detailsPage.jsx:710-723`) | Missing (`CaseReview.tsx:698-797`)                                                                                                                                                              | Medium   | Add T&C acceptance checkbox to decision footer                                                                           |
| Deny confirmation when all docs approved    | Warns `"(As all the documemts are approved!)"` (`detailsPage.jsx:511-512`)                                                         | Generic `"Reject this case?"` (`CaseReview.tsx:833`)                                                                                                                                            | Low      | Add warning note when rejecting a case whose documents are all marked approved                                           |
| Case Review capture context & version lock  | No capture context; no `expectedVersion`/`clientRef`                                                                               | Shows `Captured at` (device, geo, IP) + `expectedVersion` + `clientRef` (`CaseReview.tsx:171-234,441-442`)                                                                                      | Low      | Rudra enhancement (intentional)                                                                                          |

---

## 3. KYC Officer Report

### 3.1 Mapping

- **Legacy:** `app/main/components/kycOfficer/kycOfficerReport/{kycOfficerReport,kycOfficerReportContent}.jsx`.
- **Rudra:** `kyc/web/src/Reports.tsx` (`Reports` with `manager={false}`, route `/officer/report`), `admin/api/src/modules/kyc/routes.ts` (`POST /kyc/reports`).

### 3.2 Who Uses It and How It Is Reached

- **Legacy:** `kycofficerreport` permission → Sidebar `KYC OFFICER` → `KYC Officer Report` (`/kycOfficerReport`), or clicking a stat card on `/kycOfficerDashboard` (`/kycOfficerReport?from=dashboard`).
- **Rudra:** `kyc_officer` role → `My report` (`/officer/report`).

### 3.3 Feature Inventory

- **Header (`kycOfficerReportContent.jsx:186-198`):** Back arrow when `?from=dashboard` → `/kycOfficerDashboard`. Title: `${SentenceCase(kycType)} KYC Details`.
- **Filters (`kycOfficerReportContent.jsx:200-324`):**
  - `Search` (`type="number"`, max 10 digits, regex `/^[6-9]\d{4,9}$/`, Swal warning on invalid/empty).
  - `Filter` select: `approved`, `rejected`, `total` (default `total` unless passed via `location.state.kyc`).
  - `From` & `To` DatePickers (`disableFuture`, `allowSameDateSelection`, `maxDate: addDays(from, 6)` — max 7-day range, default `[today, today]`).
  - `Submit` button.
- **APIs (`kycOfficerService.js:41-57`):**
  - Date mode: `GET ${apiUrl}getOfficerDataForStatus` with headers `{ serviceType: "ALL"|"APPROVED"|"REJECTED", startDate, endDate, limit, currentPage }`.
  - Search mode: `GET ${apiUrl}searchDataForKycStatus` with headers `{ agentNumber, userId, limit, currentPage, serviceType }`.
- **Table & Pagination (`kycOfficerReportContent.jsx:326-426`):**
  - Dynamic columns from `officerDataForStatus[0]` (excluding index 0 `_id`, exact columns **unverified**) + `Action` (`Get Details` → `/kycOfficerDashboard/kycDetails?from=report`, passing filter/page state and restoring on Back via `?from=kycDetails`).
  - Numbered `TablePagination` with `rowsPerPageOptions={[5, 10, 25]}` (default `5`).

### 3.4 Gap Table vs Rudra

| Screen / Step                           | Legacy                                                                                                        | Rudra                                                                             | Severity | Notes                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------- |
| Preserve filters on Back from case view | Restores `searched`, `kycType`, `selectedDate`, `page`, `rowsPerPage` (`kycOfficerReportContent.jsx:154-165`) | Resets to default 7-day range on Back (`Reports.tsx:41-49`, `CaseReview.tsx:323`) | Medium   | Persist report filters + cursor in URL search params like `Queue` and `OpenCases` |
| Default date range                      | `[today, today]` (`kycOfficerReportContent.jsx:56`)                                                           | Last 7 days (`Reports.tsx:42-43`)                                                 | Low      | Align default range or keep 7-day default per owner preference                    |
| Pagination                              | Numbered pages `[5, 10, 25]` (`kycOfficerReportContent.jsx:417-425`)                                          | Cursor pagination (fixed 25, `Reports.tsx:251`)                                   | Low      | Rudra uses cursor pagination across all worklists                                 |

---

## 4. KYC Manager Dashboard, Employee Overview & Reassign

### 4.1 Mapping

- **Legacy:**
  - `app/main/components/kycManager/kycManagerDashboard/{kycManagerDashboard,kycManagerDashboardContent,employeeKycOverview,viewKycDetails,reassignKycModal,fileConverter}.jsx`
  - `app/main/components/kycManager/store/kycManagerSlice.js`
  - `app/services/kycManagerService/kycManagerService.js`
- **Rudra:**
  - `kyc/web/src/Worklists.tsx` (`Dashboard`, `Officers`, `OpenCases`, `OfficerTable`)
  - `kyc/web/src/CaseReview.tsx` (`CaseReview` in `mode="manager"`, `ReassignDialog`)
  - `admin/api/src/modules/kyc/routes.ts` (`GET /kyc/dashboard`, `GET /kyc/open`, `GET /kyc/officers`, `POST /kyc/reviews/:reviewId/reassign`)

### 4.2 Who Uses It and How It Is Reached

- **Legacy:** `kycmanagerdashboard` permission → Sidebar `KYC MANAGER` → `Kyc Manager Dashboard` (`/kycManagerDashboard`) → `View Activity` → `/kycManagerDashboard/employeeKycOverview?from=dashboard` → `Get Details` → `/kycManagerDashboard/viewKycDetails?from=employeeKycOverview` → `Reassign KYC` modal.
- **Rudra:** `kyc_manager` role → `Dashboard` (`/manager/dashboard`), `Open cases` (`/manager/open`), `Officers activity` (`/manager/officers`). Case view at `/manager/cases/:caseId`.

### 4.3 Feature Inventory

#### A. Manager Dashboard (`/kycManagerDashboard`)

- **Mount APIs (`kycManagerDashboardContent.jsx:136-164`):**
  1. `GET ${apiUrl}getKycCountForAll` → `{ rejectedKyc, approvedKyc, pendingKyc }`.
  2. `GET ${apiUrl}employeeWiseKycCount` with headers `{ startDate, endDate }` (default `[today, today]`) → `dataForEmployee` (row 0 = headers, rows 1..N = employee rows, exact columns **unverified**; `item[0]` = `empId`, `object[5]` = total count summed into `Total KYC Count - N`).
- **Stat Cards (`kycManagerDashboardContent.jsx:115-134,232-273`):** `Rejected KYC`, `Approved KYC`, `Pending KYC`; clicking navigates to `/kycManagerReport?from=dashboard` with `{ kyc: val.id }` (if `kycmanagerreport` permission).
- **Employee Overview Table (`kycManagerDashboardContent.jsx:283-485`):**
  - Client-side `Search` text input across all row values.
  - `From` & `To` DatePickers (max 7 days, `disableFuture`) + `Submit` button.
  - Table + `View Activity` button → `/kycManagerDashboard/employeeKycOverview?from=dashboard` (`state: { empId, ...dashboardState }`).
  - `TablePagination` `[5, 10, 25]`.

#### B. Employee KYC Overview (`/kycManagerDashboard/employeeKycOverview`)

- **Mount & Filter APIs (`employeeKycOverview.jsx:143-200`):**
  - Date mode: `GET ${apiUrl}viewEmployeeActivity` with headers `{ employeeId, startDate, endDate, limit, currentPage }`.
  - Search mode: `GET ${apiUrl}searchActivityByNumber` with headers `{ employeeId, agentNumber, limit, currentPage }` (10-digit mobile regex `/^[6-9]\d{9}$/`).
- **Controls:** Back arrow (`?from=employeeKycOverview`), `employeeName` heading, `Search` by 10-digit mobile, `From`/`To` DatePickers (max 7 days), `Submit`, dynamic-header table + `Get Details` → `/kycManagerDashboard/viewKycDetails?from=employeeKycOverview`, `TablePagination` `[5, 10, 25]`.

#### C. Manager Case View, Print & Reassign (`/kycManagerDashboard/viewKycDetails`, `reassignKycModal.jsx`)

- **Mount (`viewKycDetails.jsx:303-321`):**
  - From CRM (`?from=crm`): `GET ${apiUrl}agentkycDetail` (`{ agentData, panNum }`).
  - From Report / Employee Overview: `GET ${apiUrl}getKycDetail` (`{ category: "dataDisplay", documentId }`).
- **Features (`viewKycDetails.jsx:436-570`, `reassignKycModal.jsx:28-207`):**
  - `StickyNavbar`, `Print` button (`printReceipt` opens print window for `#printKyc`), read-only sections + `documentImages` (`View In Fullscreen` + optional `Edit` icon when `?from=crm` and `kycverification` permission).
  - `Reassign KYC` button → opens `ReassignKycModal`:
    - Loads `GET ${apiUrl}getListOfOfficers` → `Select Officer` dropdown (`_id`, `employeeName`, required).
    - `Submit` → `POST ${apiUrl}reassignKyc` with `{ employeeId, kycStatusId }`. No reason field. Navigates back on success.

### 4.4 Gap Table vs Rudra

| Screen / Step                          | Legacy                                                                                                                                           | Rudra                                                                                                      | Severity | Notes                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Manager Dashboard date filter & search | `From`/`To` DatePickers (7-day max) + employee `Search` + `TablePagination` (`kycManagerDashboardContent.jsx:283-474`)                           | Fixed 7-day IST window (`Worklists.tsx:393-395`), no date picker, no search, no paging                     | High     | Add date range filter (`submittedFrom`/`submittedTo`, up to 31 days already supported by `GET /kyc/dashboard`) and employee search |
| Employee KYC Overview drill-down       | `View Activity` → `/kycManagerDashboard/employeeKycOverview` (per-officer case list with date & mobile filter, `employeeKycOverview.jsx:47-200`) | Missing (`OfficerTable` rows are not clickable; `/manager/open` only filters open cases, not decided ones) | High     | Add per-officer drill-down view or link to `/manager/report` filtered by `officerId`                                               |
| Manager Dashboard stat cards           | Clickable to `/kycManagerReport` pre-filtered (`kycManagerDashboardContent.jsx:244-254`)                                                         | Non-clickable `StatCard`s (`Worklists.tsx:341-384`)                                                        | Medium   | Make stat cards link to `/manager/report` pre-filtered by status                                                                   |
| Case Review `Print` button             | `Print` button (`viewKycDetails.jsx:436-452,513-527`)                                                                                            | Missing (`CaseReview.tsx`)                                                                                 | Medium   | Add print/summary action on `CaseReview`                                                                                           |
| Reassign reason field                  | `Select Officer` only (`reassignKycModal.jsx:143-203`)                                                                                           | `Officer` + required `Reason` (max 500 chars, `CaseReview.tsx:987-995`)                                    | Low      | Rudra adds required audit reason (keep unless owner asks to drop)                                                                  |

---

## 5. KYC Manager Report

### 5.1 Mapping

- **Legacy:** `app/main/components/kycManager/kycManagerReport/{kycManagerReport,kycManagerReportContent}.jsx`.
- **Rudra:** `kyc/web/src/Reports.tsx` (`Reports` with `manager={true}`, route `/manager/report`), `admin/api/src/modules/kyc/routes.ts` (`POST /kyc/reports`, `POST /kyc/reports/export`).

### 5.2 Who Uses It and How It Is Reached

- **Legacy:** `kycmanagerreport` permission → Sidebar `KYC MANAGER` → `Kyc Manager Report` (`/kycManagerReport`), or clicking a stat card on `/kycManagerDashboard`.
- **Rudra:** `kyc_manager` role → `Report` (`/manager/report`).

### 5.3 Feature Inventory

- **Filters (`kycManagerReportContent.jsx:191-309`):** `Search` (10-digit mobile `/^[6-9]\d{4,9}$/`), `Filter` (`approved`, `rejected`, `pending`; default `approved`), `From`/`To` DatePickers (max 7 days, `disableFuture`, default `[today, today]`), `Submit`.
- **APIs (`kycManagerService.js:47-63`):**
  - Date mode: `POST ${apiUrl}kycStatusList` (`{ kycType: "APPROVED"|"REJECTED"|"PENDING", startDate, endDate, limit, currentPage }`).
  - Search mode: `POST ${apiUrl}searchStatusList` (`{ kycType, limit, currentPage, agentNumber }`).
- **Table & Export (`kycManagerReportContent.jsx:310-425`):** Dynamic-header table + `Get Details` → `/kycManagerDashboard/viewKycDetails?from=report` (restores state on Back). `TablePagination` `[5, 10, 25]`. **No CSV export** in legacy.

### 5.4 Gap Table vs Rudra

| Screen / Step                           | Legacy                                                          | Rudra                                                                    | Severity | Notes                                                |
| --------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------ | -------- | ---------------------------------------------------- |
| Preserve filters on Back from case view | Restores filters & page (`kycManagerReportContent.jsx:146-157`) | Resets to default 7-day range (`Reports.tsx:41-49`)                      | Medium   | Persist report filters + cursor in URL search params |
| CSV Export                              | None                                                            | `Export CSV` (`POST /kyc/reports/export`, max 10,000 rows, manager-only) | —        | **Intentional addition** (P7 decision)               |
| Default status & date range             | `approved`, `[today, today]`                                    | `All statuses`, last 7 days                                              | Low      | Minor default difference                             |

---

## 6. Update Agent Details & Update Agent KYC

### 6.1 Mapping

- **Legacy (two separate screens):**
  1. `app/main/components/kycOfficer/updateAgent/UpdateAgent.jsx` (`/update-agent`)
  2. `app/main/components/updateAgentKyc/UpdateAgentKyc.jsx` + `store/updateAgentKycSlice.js` + `app/services/updateAgentKycService/updateAgentKycService.js` (`/update-agent-kyc`)
- **Rudra:** `kyc/web/src/ProfileEdit.tsx` (`/agent-profile`, grant `kyc_profile_edit`), `admin/api/src/modules/kyc/routes.ts` (`POST /kyc/profile/lookup`, `GET /kyc/profile/reviews/:reviewId/documents/:documentId`, `PATCH /kyc/profile`).

### 6.2 Who Uses It and How It Is Reached

- **Legacy:**
  - `updateagent` permission → Sidebar `KYC OFFICER` → `Update Agent Details` (`/update-agent`).
  - `updateagentkyc` permission → Sidebar `KYC OFFICER` → `Update Agent KYC Details` (`/update-agent-kyc`), OR from Agent CRM `Edit KYC` button (`AgentProfile.jsx:100-105`, pre-fills `inputAgentNumber` with `Virtual ID`).
- **Rudra:** `kyc_profile_edit` grant → Top bar `Tools` → `Agent profile edit` (`/agent-profile`).

### 6.3 Feature Inventory

#### A. Update Agent Details (`/update-agent`, `UpdateAgent.jsx:20-198`)

- **Fields (`updateAgentSchema`, `kycvalidation.js:373-403`):**
  1. `Contact Number*` (`type="number"`, 10-digit `/^[6-9]\d{9}$/`, required).
  2. `Image Type*` (`Select`: `EMPLOYEE` = "Employee photo with business owner", `BANK` = "Bank photo for verification", `panCardImage` = "PAN Card Image", required).
  3. `Image` (`<input type="file" accept=".jpeg, .png, .jpg">`, ≤ 3 MB, required).
  4. `Remarks*` (`TextareaAutosize`, required).
- **Submit:** `AreYouSureSwal` → `POST ${mobileUrl}uploadAgentDetails` (`FormData`: `agentRMN`, `file`, `category`, `remarks`).

#### B. Update Agent KYC Details (`/update-agent-kyc`, `UpdateAgentKyc.jsx:31-551`)

- **Step 1 — Search:** `SMID` text field + `Search` button → `GET ${apiUrl}agentDetails` (header `agentData: val`) → returns `agentData`, `documentImages`, `agentMobile`, `updateDocId`.
- **Step 2 — Edit Fields (each locked by default with `MdEdit`/`MdEditOff` toggle):**
  1. `Name` (`agentName`, text, required).
  2. `Email Id` (`agentEmail`, text, required, regex `/^[\w-\.]+@([\w-]+\.)+[\w-]{2,4}$/`).
  3. `Date of Birth` (`dob`, `DatePicker` `dd/mm/yyyy`, `maxDate: subYears(new Date(), 18)`, required).
  4. `Shop Name` (`shopName`, text, optional).
  5. `Shop Address` (`shopAddress`, text, required).
  6. `POA Address` (`poaAddress`, text, required).
- **Step 3 — Document Cards:** For each key in `documentImages`:
  - `View` button → modal (`iframe` for `.pdf`, `<img>` otherwise).
  - `Update` button → modal with `<input type="file" accept=".jpeg, .png, .jpg, .pdf">` (`updateImageSchema`, ≤ 3 MB) → `AreYouSureSwal` → `POST ${mobileUrl}uploadAgentDetails` (`identityType: "getPath"`).
- **Step 4 — Submit:** `AreYouSureSwal` → `POST ${apiUrl}updateAgentKyc` (`{ agentData, documentImages, agentMobile, updateDocId }`).

### 6.4 Gap Table vs Rudra

| Screen / Step                                    | Legacy                                                                                                                           | Rudra                                                                                                  | Severity | Notes                                                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------ |
| `/update-agent` standalone quick-upload          | Dedicated form (`Contact Number`, `Image Type` [`EMPLOYEE`/`BANK`/`panCardImage`], `Image`, `Remarks`, `UpdateAgent.jsx:59-195`) | **No Rudra equivalent**                                                                                | High     | Decide whether `/update-agent` is merged into `ProfileEdit` (with `kyc_profile_edit` + new review) or needs its own tool |
| Lookup by SMID / agent code                      | Searches by `SMID` (`UpdateAgentKyc.jsx:491-512`)                                                                                | Searches by `Mobile or PAN` (`ProfileEdit.tsx:311-369`)                                                | Medium   | Rudra uses 8-digit numeric agent code (the project plan:30`); `ProfileEdit` lookup does not accept 8-digit agent code         |
| Immediate document upload vs bundled replacement | Uploads each image immediately (`uploadAgentDetails`)                                                                            | Stages replacements (max 5 MiB each, 10 MiB total) and submits all in `PATCH /kyc/cases/v1/profile`    | Medium   | Different UX step; functionally equivalent once submitted                                                                |
| Reason code + reason & new pending review        | No reason field; mutates directly                                                                                                | Required `Reason code` + `Correction reason`; opens new pending review (`409 KYC_REVIEW_OPEN` if open) | —        | **Intentional difference** (P7 decision, 23 Nov 2026)                                                                    |

---

## 7. KYC Document Verification

### 7.1 Mapping

- **Legacy:** `app/main/components/kycDocumentVerification/KycDocumentVerification.jsx` (`/kycDocumentVerification`), `app/services/kycOfficerService/kycOfficerService.js` (`getKycImages`, `saveKycImages`).
- **Rudra:** `kyc/web/src/Tools.tsx` (`/document-verification`, grant `kyc_document_verification`) + `kyc/web/src/CaseReview.tsx` (`ClassificationDialog`, `PUT /kyc/reviews/:reviewId/documents/:documentId/type`).

### 7.2 Who Uses It and How It Is Reached

- **Legacy:** `kycverification` permission (not in `Sidebar.jsx`; reached via Agent CRM `View KYC` when `getApprovedKycImages === true` [`?from=crm`], or `viewKycDetails` edit icon [`?from=crmDetails`], or direct URL `/kycDocumentVerification`).
- **Rudra:** `kyc_document_verification` grant → Top bar `Tools` → `Document verification` (`/document-verification`), or `Change document type` button inside `CaseReview` on open cases.

### 7.3 Feature Inventory

- **Search (`KycDocumentVerification.jsx:247-289`):** Input accepts `SMID` or 10-digit mobile (`^[6-9]\d{9}$`). Calls `GET ${apiUrl}getKycImage` (headers `agentMobileNumber` or `smid`).
- **Image Grid & Controls (`KycDocumentVerification.jsx:54-67,304-465`):**
  - `Select all` checkbox + per-image checkbox.
  - Per-image `Document Type` select (10 options: `Pan_Image`, `Aadhar_Photo`, `Aadhar_Pdf`, `Bank_Proof_Image`, `Aadhar_Back_Image`, `Aadhar_Front_image`, `Person_Photo_Capture`, `Photo_of_shop_sign_board_image`, `Photo_business_goods_image`, `Employee_photo_with_business_owner`). Enforces uniqueness across selected images.
  - `Preview` modal with zoom in/out/reset, rotate 90°, PDF support.
  - `Approve` (when `?from=crm`, `serviceType: "PurgedKyc"`) or `Update` (otherwise, `serviceType: "UpdateKyc"`) → Swal confirm → `POST ${apiUrl}approveKycImage` (`{ smid, kycImageData: [{ [documentType]: url, approved }] }`).

### 7.4 Gap Table vs Rudra

| Screen / Step                | Legacy                                                                                                                | Rudra                                                                                                                                     | Severity | Notes                                                                                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lookup & bulk classification | Search by `SMID`/mobile (`getKycImage`), select multiple images, assign 10 doc types, bulk submit (`approveKycImage`) | `/document-verification` asks for `Review reference` and opens `CaseReview`, where `Change document type` edits 1 doc at a time (7 types) | Medium   | Add mobile/PAN lookup on `/document-verification` to jump to the open review; 3 legacy doc types (`Aadhar_Photo`, `Photo_business_goods_image`, `Employee_photo_with_business_owner`) not in Rudra's 7-type map |
| Completed case image edits   | Allowed (`UpdateKyc` on approved/purged KYC)                                                                          | Blocked on completed cases (`isOpen(current.status)` only)                                                                                | —        | **Intentional difference** (P7 decision, 23 Nov 2026)                                                                                                                                                           |

---

## 8. CRM Data (Agent & Merchant)

### 8.1 Mapping

- **Legacy:** `app/main/components/CrmData/tabs/{Agent,Merchant,SearchNumber}.jsx`, `agentTabs/{AgentProfile,LoanProfile}.jsx`, `merchantTabs/MerchantProfile.jsx`, `store/crmDataSlice.js`. (`CrmData.jsx` and `CrmDataContent.jsx` are **dead/unimported**.)
- **Rudra:** `kyc/web/src/Tools.tsx` (`ToolPage` at `/agent-crm`, grant `kyc_crm_agent`), `admin/api/src/modules/kyc/routes.ts` (`POST /kyc/crm/agents`).

### 8.2 Who Uses It and How It Is Reached

- **Legacy:** `agentcrm` / `merchantcrm` permissions → Sidebar `USER DATA` → `Agent User Data` (`/agentCrmData`) or `Merchant User Data` (`/merchantCrmData`).
- **Rudra:** `kyc_crm_agent` grant → Top bar `Tools` → `Agent CRM` (`/agent-crm`).

### 8.3 Feature Inventory

- **Agent CRM (`/agentCrmData`):**
  - `SearchNumber`: `SMID / Agent Mobile No.` input + `Get Details` → `GET ${apiUrl}getAgentProfile` (header `agentNumber`, `serviceType: "admin"`). Response fields **unverified** (rendered as dynamic key-value HTML table).
  - Left sub-tabs: `Profile Details` (`AgentProfile`) and `Loan Profile` (`LoanProfile` → `GET ${apiUrl}getLoanProfile` by PAN).
  - `AgentProfile` action buttons:
    - `Edit KYC` → navigates to `/update-agent-kyc` with `inputAgentNumber = agentProfile["Virtual ID"]`.
    - `View KYC` → calls `GET ${apiUrl}agentkycDetail`; if `getApprovedKycImages && kycverification && hasImages`, opens `/kycDocumentVerification?from=crm`, else `/agentCrmData/viewKycDetails?from=crm`.
- **Merchant CRM (`/merchantCrmData`):** `SearchNumber` (10-digit mobile) → `GET ${apiUrl}getMerchantProfile`, with `Profile Details` (`MerchantProfile`) and `Loan Profile` (`LoanProfile`).

### 8.4 Gap Table vs Rudra

| Screen / Step                  | Legacy                                                                  | Rudra                                                                                  | Severity | Notes                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `Edit KYC` button in Agent CRM | Navigates to `/update-agent-kyc` pre-filled (`AgentProfile.jsx:97-108`) | Missing (`Tools.tsx:156-178` only links to `View KYC details` and `Search KYC report`) | Medium   | Add `Edit profile` link to `/agent-profile` when user also has `kyc_profile_edit` grant                           |
| Agent Profile fields shown     | Dynamic full profile table from `getAgentProfile`                       | Fixed 5 fields + business block (`Tools.tsx:137-155`)                                  | Medium   | Verify whether additional agent CRM fields (e.g. `Virtual ID`/agent code, email, DOB, onboarding date) are needed |
| Merchant CRM & Loan Profile    | `/merchantCrmData` + `LoanProfile`                                      | Dropped                                                                                | —        | **Intentional difference** (P7 decision, 23 Nov 2026)                                                             |

---

## 9. Contract Impact (Core, `admin-api`, Simulator)

1. **`GET /kyc/cases/v1/dashboard` (`admin/api`):** Already accepts `submittedFrom`/`submittedTo` up to 31 days (`routes.ts:364`); no Core change needed to expose the date picker in `kyc/web`.
2. **Per-officer activity drill-down (`admin/api`):** `POST /kyc/cases/v1/reports` currently filters by `officerId` only when the caller is `kyc_officer` (`routes.ts:390`). Add optional `officerId` to `reportInput`/`filtersSchema` for `kyc_manager` so managers can drill down from `Dashboard` → `Employee Overview` (or `/manager/report?officerId=...`).
3. **8-digit agent code lookup (`admin-api` + Core contract):** `ProfileEdit` / `Agent CRM` / `Queue` / `Reports` accept 10-digit mobile or PAN; per the project plan:30` (8-digit numeric agent code), `POST /v1/agents/lookup` and `admin-api` `profileSubject` can optionally accept `agentCode` (`^\d{8}$`) if legacy `SMID` search parity is required.
4. **`/update-agent` (`UpdateAgent.jsx`) & 3 extra document types (`Core contract`):** Only needed if the owner decides to keep `/update-agent` as a separate quick-upload flow or add `Aadhar_Photo`, `Photo_business_goods_image`, `Employee_photo_with_business_owner` to Core's document type enum.

---

## 10. Proposed Build Order

Each work package is sized for one agent and touches disjoint or cleanly layered files:

1. **WP-K1: Manager Dashboard Date Filter & Officer Drill-Down (`admin/api` + `kyc/web`)**
   - Add optional `officerId` filter for managers on `POST /kyc/cases/v1/reports` (`admin/api/src/modules/kyc/{schemas,routes,repository}.ts`).
   - Add `From`/`To` date pickers, officer search, clickable stat cards, and `View activity` drill-down on `Worklists.tsx` (`Dashboard`).
   - _Dependencies:_ None.
2. **WP-K2: Reports Filter Persistence & Officer Stat Card Links (`kyc/web`)**
   - Persist `Reports.tsx` filters and cursor in URL search params so `Back to report` from `CaseReview` restores state; wire `Queue` stat cards to `/officer/report` pre-filtered by status.
   - _Dependencies:_ None (can run in parallel with WP-K1).
3. **WP-K3: Case Review Parity Polish (`kyc/web`)**
   - Add `StickyNavbar` section jump-links, T&C confirmation checkbox, `Print` summary action, and "all documents approved" warning on Reject in `CaseReview.tsx`.
   - _Dependencies:_ None (can run in parallel with WP-K1/K2).
4. **WP-K4: Tools Cross-Links & Lookup Polish (`kyc/web` + optional `admin/api`)**
   - Add `Edit profile` link from `Agent CRM` (`/agent-crm`) to `/agent-profile` (pre-filled); add mobile/PAN lookup on `/document-verification` to jump to the agent's open review; add 8-digit `agentCode` lookup if approved by owner.
   - _Dependencies:_ Owner answers on Q1–Q4 below.

---

## 11. Owner Questions

1. **Q1 (`CaseReview` document view gate vs legacy):** Legacy shows inline document thumbnails and lets officers click `Approve` immediately (`detailsPage.jsx:150-229`). Rudra hides the image until clicked and disables `Approve` until the officer opens the document (`CaseReview.tsx:610`). **Recommendation:** Keep Rudra's view-before-approve gate for compliance, or add inline thumbnails while keeping the gate.
2. **Q2 (`/update-agent` standalone quick-upload):** Legacy has `/update-agent` (`UpdateAgent.jsx` — single upload of `EMPLOYEE`/`BANK`/`panCardImage` with `Remarks*`) separate from `/update-agent-kyc` (`UpdateAgentKyc.jsx`). Rudra only has `/agent-profile` (`ProfileEdit.tsx`), which replaces documents on a completed review and opens a new pending review. **Recommendation:** Follow Rudra's prior P7 decision (all corrections go through `ProfileEdit` → new pending review); add `Update Agent Details` only if ops still need ad-hoc single-image uploads without a full profile edit.
3. **Q3 (`SMID` / 8-digit agent code in KYC search):** Legacy `UpdateAgentKyc`, `KycDocumentVerification`, and `Agent CRM` search by `SMID` or mobile. Rudra searches by 10-digit mobile or PAN. **Recommendation:** Follow legacy / `the project rules:30` by also supporting 8-digit numeric agent code in `Agent CRM` and `ProfileEdit` lookup.
4. **Q4 (`Agent CRM` displayed fields & extra document types):** Confirm whether `Agent CRM` needs additional fields beyond the current 5 + business block (`Tools.tsx:137-155`) and whether the 3 legacy document types not in Rudra (`Aadhar_Photo`, `Photo_business_goods_image`, `Employee_photo_with_business_owner`) are still needed. **Recommendation:** Keep Rudra's current 7 document types unless legacy onboarding/re-KYC still captures those 3 types.
