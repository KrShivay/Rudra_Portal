# P10 agent app UI audit (14 Dec 2026)

Static audit by Codex 6.2-sol against the owner device review (DR1–DR7 in [P10](P10_AGENT_APP.md)) and [UI_ISSUES](UI_ISSUES.md). Fix batches and status are in P10 "Review fix batches". Archive this file when all AU items are closed.
Branch `v2/plan`, owner review dated 14 Dec 2026. Static review of the requested Kotlin/Compose sources, web service counterparts and BFF `/app` routes. The audit used source inspection. Device rendering and deployed endpoint behavior are unverified. Gradle was not run. Findings describe the checked-out source. G refers to the numbered UI guidelines, and O refers to the Round 3 owner points in `docs/UI_ISSUES.md`.

## Summary

| ID   | Module                                 | Screen                                           | Issue                                                                                   | Rule / finding                                                 | Severity | File:line                                                                                                                                       |
| ---- | -------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| AU1  | app                                    | Sign-in / device binding                         | SIM-binding branch is a dead end                                                        | DR2, G7, G11                                                   | High     | [SignInViewModel.kt:201](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/signin/SignInViewModel.kt#L201)                    |
| AU2  | app                                    | Splash / sign-in / unlock / frame                | Tenant logo is never rendered                                                           | DR5, G11                                                       | Medium   | [SignInScreens.kt:215](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/signin/SignInScreens.kt#L215)                        |
| AU3  | dashboard                              | Home / pre-auth sign-in                          | Published promotions have no placement                                                  | DR3                                                            | Medium   | [DashboardScreens.kt:404](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L404)         |
| AU4  | dashboard                              | Reports, debug backend                           | Service, status and date selections return fixture rows that do not match               | DR4, R22                                                       | High     | [FakeAppTransport.kt:896](../mobile/android/agent/app/src/debug/kotlin/com/application/rdagent/FakeAppTransport.kt#L896)                        |
| AU5  | dashboard                              | Reports filter / refresh                         | Results can revert after an overlapping request                                         | DR4, R22, R23                                                  | High     | [DashboardViewModels.kt:247](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardViewModels.kt#L247)   |
| AU6  | dashboard                              | Reports navigation / filters                     | Service groups are buried and service-specific filters are missing                      | DR4, R17, G11                                                  | Medium   | [DashboardScreens.kt:817](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L817)         |
| AU7  | dashboard                              | Reports / Statement date ranges                  | Date choices can reset when leaving the frame tab, and overlong ranges reach the server | R4, R22, standing report rule                                  | Medium   | [DashboardModule.kt:149](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardModule.kt#L149)           |
| AU8  | dashboard                              | Profile                                          | Identity, details, terms, factors and sign-out share the same scrolling screen          | DR6, #14, O14, R18, G11                                        | Medium   | [DashboardScreens.kt:1296](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L1296)       |
| AU9  | dashboard                              | Profile / account tools                          | Multiple mapped tools are absent from the Android profile hub                           | DR2, DR6, P10 §3, R25/R27                                      | Medium   | [DashboardModule.kt:30](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardModule.kt#L30)             |
| AU10 | common/ui                              | TPIN and other modal/sheet surfaces              | Outside tap, Back or swipe can abandon modal work                                       | DR2, #4, O13, G2                                               | High     | [TpinSheet.kt:62](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/ui/TpinSheet.kt#L62)                            |
| AU11 | app/common/DMT/settlement/PG/BBPS      | Credentials, KYC and bank account entry          | Missing default masks or labelled reveal                                                | #2, O15, G4                                                    | High     | [DmtScreens.kt:517](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtScreens.kt#L517)                                 |
| AU12 | ui/common                              | Details, confirmation, receipts and empty states | Key/value text reverses emphasis; shared descriptive copy is centred                    | #6/#7, G5                                                      | Medium   | [KitDisplay.kt:198](../mobile/android/ui/src/main/kotlin/dev/rd/kit/ui/components/KitDisplay.kt#L198)                                           |
| AU13 | common/dashboard/services              | Report and Today rows                            | Date is not first and full decision fields can be clipped or hidden                     | #12, R8, R14, G10                                              | Medium   | [ReportList.kt:164](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/ui/ReportList.kt#L164)                        |
| AU14 | dashboard                              | Reports / Home recent / receipt viewer           | Invoice action shares immediately and some report rows open unsupported details         | R16, O12, R34, G10, parity                                     | High     | [DashboardModule.kt:174](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardModule.kt#L174)           |
| AU15 | common/dashboard/services              | Dates, status labels and amount fields           | Mixed visible date/status formats and amount treatment                                  | R4–R6, O1, G10                                                 | Medium   | [DashboardMapping.kt:38](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardMapping.kt#L38)           |
| AU16 | app/common/services                    | English / Hindi and theme tokens                 | Locale packs are not wired and rendered text bypasses string catalogues                 | UX_FINTECH, standing language rule, R2/R29 (visual unverified) | Medium   | [AppStrings.kt:5](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/AppStrings.kt#L5)                                         |
| AU17 | common/services                        | Pending and final money states                   | Final-success messages skip support; several pending routes use plain banners           | MSG-1, standing rule, G8                                       | Medium   | [AgentOutcomeDialog.kt:53](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/ui/AgentOutcomeDialog.kt#L53)          |
| AU18 | common/app/services                    | Submit, pending and receipt navigation           | Terminal actions can land back on the old entry or payment step                         | #10, O13, R33, G8                                              | High     | [AppAgentHost.kt:66](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/AppAgentHost.kt#L66)                                   |
| AU19 | app/services                           | Live QR, OTP, quotes and money submission        | Leaving can close a live workflow without an app-level guard                            | O11, R23, R33, G8                                              | High     | [UpiModule.kt:156](../mobile/android/agent/upi/src/main/kotlin/com/application/rdagent/upi/UpiModule.kt#L156)                                   |
| AU20 | recharge/BBPS/DMT/settlement/network   | Pending status                                   | Manual checks only where the portal auto-updates                                        | Parity, R23, G8                                                | Medium   | [RechargeModule.kt:159](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeModule.kt#L159)               |
| AU21 | recharge/BBPS/DMT/CMS/PG               | Service landing and Today                        | Missing or indirect service Today controls                                              | DR2, O7, R15, UX_FINTECH, parity                               | Medium   | [RechargeModule.kt:37](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeModule.kt#L37)                 |
| AU22 | settlement/CMS/PG                      | Today / service reports                          | Real BFF requests omit mandatory dates                                                  | DR4, R22, parity                                               | High     | [SettlementViewModel.kt:195](../mobile/android/agent/settlement/src/main/kotlin/com/application/rdagent/settlement/SettlementViewModel.kt#L195) |
| AU23 | credit                                 | Today requests                                   | Today shows up to 31 days and saved cursor has no paging action                         | DR4, R8, R26, parity                                           | Medium   | [CreditViewModel.kt:599](../mobile/android/agent/credit/src/main/kotlin/com/application/rdagent/credit/CreditViewModel.kt#L599)                 |
| AU24 | recharge                               | Entry / plans                                    | Recharge suggestions can remain tied to an old operator or circle                       | O3, R23, standing no-prefill                                   | Medium   | [RechargeViewModel.kt:217](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeViewModel.kt#L217)         |
| AU25 | BBPS/CMS/PG/credit/network/common      | Empty and filtered lists                         | Several states offer no relevant next action                                            | R11, R36, G7                                                   | Medium   | [BbpsScreens.kt:123](../mobile/android/agent/bbps/src/main/kotlin/com/application/rdagent/bbps/BbpsScreens.kt#L123)                             |
| AU26 | DMT                                    | Sender / Beneficiaries / Verify and add          | Verification success headline overstates a name mismatch                                | R19, #6, G5, standing DMT rule                                 | High     | [DmtScreens.kt:1097](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtScreens.kt#L1097)                               |
| AU27 | DMT/UPI                                | Fee review and amount entry                      | The same fee is repeated before authorization                                           | #9, O5, R30, G6                                                | Medium   | [DmtTransferScreens.kt:221](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtTransferScreens.kt#L221)                 |
| AU28 | settlement                             | Add account, payout and Today                    | Ordinary account UI exposes technical detail and Today lacks an explicit Invoice action | #6, R16, R20, O10, G5, parity                                  | Medium   | [SettlementScreens.kt:402](../mobile/android/agent/settlement/src/main/kotlin/com/application/rdagent/settlement/SettlementScreens.kt#L402)     |
| AU29 | credit                                 | Deposit form / bank mode selection               | Single account or mode still requires an extra tap                                      | R31, R35                                                       | Low      | [CreditViewModel.kt:179](../mobile/android/agent/credit/src/main/kotlin/com/application/rdagent/credit/CreditViewModel.kt#L179)                 |
| AU30 | UPI                                    | QR panel                                         | Expired QR and its copy/share link stay usable until server status changes              | R1, O11, G8                                                    | High     | [UpiScreens.kt:469](../mobile/android/agent/upi/src/main/kotlin/com/application/rdagent/upi/UpiScreens.kt#L469)                                 |
| AU31 | UPI                                    | Withdraw customer details                        | Pasted +91/leading-zero values can enter the wrong number                               | R24, R21                                                       | High     | [UpiViewModel.kt:144](../mobile/android/agent/upi/src/main/kotlin/com/application/rdagent/upi/UpiViewModel.kt#L144)                             |
| AU32 | BBPS/CMS                               | Amount after bill/reference fetch                | Fetched fixed amount is written into an editable new-entry field                        | O3/R31 interaction, standing no-prefill                        | Medium   | [CmsViewModel.kt:143](../mobile/android/agent/cms/src/main/kotlin/com/application/rdagent/cms/CmsViewModel.kt#L143)                             |
| AU33 | PG                                     | Hosted return / payment status                   | Pending auto-refresh stops after the initial burst                                      | R23, R33, G8, parity                                           | Medium   | [PgViewModel.kt:339](../mobile/android/agent/pg/src/main/kotlin/com/application/rdagent/pg/PgViewModel.kt#L339)                                 |
| AU34 | network                                | History and row actions                          | Receipt-capable history rows lack a labelled Invoice action                             | R16, R34, G10, parity                                          | Medium   | [NetworkScreens.kt:253](../mobile/android/agent/network/src/main/kotlin/com/application/rdagent/network/NetworkScreens.kt#L253)                 |
| AU35 | CMS/PG                                 | Reports filters and row actions                  | History rows are clickable but there is no named Invoice action                         | DR4, R16, R34, G10                                             | Medium   | [CmsScreens.kt:521](../mobile/android/agent/cms/src/main/kotlin/com/application/rdagent/cms/CmsScreens.kt#L521)                                 |
| AU36 | dashboard/common                       | Status and report actions                        | Weak refresh feedback and trapped filter alternatives                                   | R17, R23, R26, G7                                              | Medium   | [DashboardScreens.kt:156](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L156)         |
| AU37 | dashboard                              | Wallet Statement                                 | Statement narration precedes the date and debit is repeated                             | R6, G10                                                        | Low      | [DashboardScreens.kt:1058](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L1058)       |
| AU38 | recharge/DMT/credit/settlement/network | Service and mode selectors                       | Equivalent choices look and behave differently                                          | O6, R7, R12, R35                                               | Low      | [RechargeScreens.kt:136](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeScreens.kt#L136)             |
| AU39 | settlement/network                     | Recoverable money retry                          | Restarted pending payout/transfer cannot collect fresh TPIN                             | Standing TPIN rule, G8                                         | High     | [SettlementViewModel.kt:773](../mobile/android/agent/settlement/src/main/kotlin/com/application/rdagent/settlement/SettlementViewModel.kt#L773) |
| AU40 | dmt                                    | Transfer amount                                  | Review greys out while quoting with no button loading state                             | R23, R33, G6                                                   | Medium   | [DmtTransferScreens.kt:87](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtTransferScreens.kt#L87)                   |
| AU41 | common/CMS/PG                          | Dynamic reference and submit input errors        | BFF field context can be lost at the common error boundary                              | R21, R22, MSG-1                                                | Medium   | [AgentCalls.kt:63](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/net/AgentCalls.kt#L63)                         |

## Findings

### AU1 · SIM-binding branch is a dead end

- **Evidence.** `SIM_BINDING_UNAVAILABLE` is selected on `method == SIM_BINDING`; the screen only offers Back (`SignInScreens.kt:448`). OTP separately reaches `bindDeviceInternal` at line 395. [SignInViewModel.kt:201](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/signin/SignInViewModel.kt#L201)
- **Smallest fix.** Wire a real binding step with instructions, progress and recovery using the repository’s simulated SMS path. Keep password and OTP behavior intact.
- **BFF/API.** Integration work. `bff/src/modules/app-auth/routes.ts` already has bind/SMS routes. Whether the current response supplies every piece of UI data is unverified.

### AU2 · Tenant logo is never rendered

- **Evidence.** The entry and unlock screens call `KitBrandMark`; the kit loads `painterResource(R.drawable.rd_kit_mark)` (`BrandComponents.kt:63`). The frame’s Services header and dashboard top bars provide a title/actions with no tenant logo (`AppFrame.kt:109`, `DashboardScreens.kt:142`). `MainActivity.kt:25` calls bare `KitTheme`. [SignInScreens.kt:215](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/signin/SignInScreens.kt#L215)
- **Smallest fix.** Resolve the tenant brand once and supply a small bounded, accessible logo slot in the app header and entry screens, with the existing mark as fallback.
- **BFF/API.** Existing `BrandConfig.logoUrl` (`SdkConfigModels.kt:75`) is sufficient if the agent app is wired to its source. An app-accessible pre-auth config route has not been verified.

### AU3 · Published promotions have no placement

- **Evidence.** Home renders `state.home?.notices` but has no `banners` consumer. BFF `/app/dashboard/v1/home` returns `banners` with title/body/link (`dashboard/routes.ts:32`, `dashboard/repository.ts:81`). The pre-auth form has no placement or feed. [DashboardScreens.kt:404](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L404)
- **Smallest fix.** Render published text banners on Home with an optional supported in-app destination. Add a small pre-auth placement after the owner settles the publishing scope.
- **BFF/API.** None for signed-in text. Remotely managed images or pre-auth promotions need an image field/content delivery and a public publication path, unless supplied through explicit placeholder configuration.

### AU4 · Service, status and date selections return fixture rows that do not match

- **Evidence.** `handleReports` reads `params["service"]` and `params["cursor"]`; returns `items = pageItems` and fixed counts (998–1002). The first page mixes recharge/BBPS and page two is DMT. It never reads `state`, `from` or `to`. Which backend the owner used is unverified. [FakeAppTransport.kt:896](../mobile/android/agent/app/src/debug/kotlin/com/application/rdagent/FakeAppTransport.kt#L896)
- **Smallest fix.** Filter all fixtures by service and IST date first, derive counts, apply state, then paginate. Use clock-relative fixture dates or fixed test clock inputs explicitly.
- **BFF/API.** No. Debug transport only. The real path and a separate UI race are in AU5.

### AU5 · Results can revert after an overlapping request

- **Evidence.** `fetchPage` captures `snapshot` but unconditionally publishes each response into `cur.copy(...)`; refresh, Apply and load-more launch separate jobs (`DashboardModule.kt:167–170`). An older response can replace or append to a newer selection. The reset also retains `counts`/`nextCursor` until response. Names passed are correct for the real BFF. [DashboardViewModels.kt:247](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardViewModels.kt#L247)
- **Smallest fix.** Cancel superseded jobs and gate writeback by filter generation, resolve cursors against that generation, clear stale metadata, and keep existing rows visible on a same-filter refresh.
- **BFF/API.** No.

### AU6 · Service groups are buried and service-specific filters are missing

- **Evidence.** Only the filter sheet exposes service/status/range. The page has no persistent service tab/group selector. The VM sends no `search`, `kind`, `category`, `mode`, `transferDirection`, `cardType` or `cardNetwork`; the BFF declares these in `reports/types.ts:146–191`. [DashboardScreens.kt:817](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L817)
- **Smallest fix.** Put entitled service choices above results, expose only applicable filters (for example Recharge type and BBPS category), and use the existing BFF keys. This can still use one Reports route and shared row scaffold.
- **BFF/API.** No for existing filter keys.

### AU7 · Date choices can reset when leaving the frame tab, and overlong ranges reach the server

- **Evidence.** `remember(host) { ReportsViewModel(host) }` sits inside the Reports-only branch of `AppFrame.kt:117–124`; the Statement route similarly remembers its VM inside its destination. `isValidDateRange` checks only parse/order (`DashboardMapping.kt:66`), while Reports caps the inclusive window at 31 days (`reports/types.ts:176`). [DashboardModule.kt:149](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardModule.kt#L149)
- **Smallest fix.** Keep applied range above the frame tab/destination and restore it independently of transient drafts. Validate the Report window inline before Apply, keep applicable Statement rules separate, and clarify the accepted date format.
- **BFF/API.** No.

### AU8 · Identity, details, terms, factors and sign-out share the same scrolling screen

- **Evidence.** The opening card already shows identity and agent code. The same list continues into address, terms, credentials/biometrics and sign-out (`1331`, `1386`, `1421`). `DashboardModule.kt:66` registers only the single Profile destination. Web has dedicated Terms and Security pages. [DashboardScreens.kt:1296](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L1296)
- **Smallest fix.** Keep the identity card and section navigation on Profile. Move details, terms and security into titled sub-pages. Put sign-out in a separated action with explicit confirmation.
- **BFF/API.** No for splitting existing sections. See AU9 for missing routes/features.

### AU9 · Multiple mapped tools are absent from the Android profile hub

- **Evidence.** Registered routes are Home, Reports, Statement, Profile and a generic receipt. No Android profile destination is registered for device/session management, downloads, support or referrals. Web examples include `apps/dashboard/src/SecurityPage.tsx:138`, `DownloadsPage.tsx:123` and `ProfilePage.tsx:151`. [DashboardModule.kt:30](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardModule.kt#L30)
- **Smallest fix.** Add the missing destinations progressively with real content and clear parent navigation. Start with the support and security destinations where agents already need to act.
- **BFF/API.** Per tool. `/app` coverage and action contracts for all missing tools are unverified.

### AU10 · Outside tap, Back or swipe can abandon modal work

- **Evidence.** TPIN forwards the kit sheet dismissal when idle. `KitFeedback.kt:159–177` passes `onDismissRequest` to `ModalBottomSheet` with default modal behavior. `KitDialogs.kt:54–70` defaults `dismissible` to true for `KitModalDialog`; Credit cancel/branch/challan, PG OTP, Profile sign-out, DMT delete and the reports date sheets use unguarded paths. DMT Add/Verify use raw `Dialog` at `DmtScreens.kt:936,1029`; Settlement delete uses raw `AlertDialog` at 402. The common outcome dialogs already disable Back/outside dismissal. [TpinSheet.kt:62](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/ui/TpinSheet.kt#L62)
- **Smallest fix.** Add explicit-dismiss policy in the shared kit, including swipe for modal sheets. Move raw money modals onto the guarded wrappers and preserve their explicit Close/Cancel actions and busy locks.
- **BFF/API.** No.

### AU11 · Missing default masks or labelled reveal

- **Evidence.** DMT Aadhaar and add/confirm account numbers use plain fields (`DmtScreens.kt:517,951,965`), as do Settlement (`SettlementScreens.kt:831,841`) and PG (`PgScreens.kt:735`) account fields. Sign-in password has `PasswordVisualTransformation()` without a reveal action (`SignInScreens.kt:289`); setup/unlock and TPIN use `masked = true` with no toggle. BBPS payer document entry also uses a plain input (`BbpsScreens.kt:551–566`), so verify the Aadhaar case when enabled by a biller. [DmtScreens.kt:517](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtScreens.kt#L517)
- **Smallest fix.** Add a labelled, masked-by-default kit field and digit-field reveal control, with re-mask on reset or destination exit. Apply document masking by type. Keep full permitted numbers available in report / invoice views.
- **BFF/API.** No.

### AU12 · Key/value text reverses emphasis; shared descriptive copy is centred

- **Evidence.** `KitKeyValueList` uses `caption`/`small` for labels and `bodyMedium` for values, including now-wrapping narrow columns. DMT verification compresses bank data to a dot-joined `Text` at 1041. `KitStates.kt:89,96,151,157` centres both title and descriptive copy; `SignInScreens.kt:575,582` centres biometric explanatory copy. [KitDisplay.kt:198](../mobile/android/ui/src/main/kotlin/dev/rd/kit/ui/components/KitDisplay.kt#L198)
- **Smallest fix.** Make shared labels semibold and values regular, keep top/start alignment and natural wrapping. Use structured rows for bank data and start-align body copy where the status hero treatment is absent. Keep status imagery and headline centred where useful.
- **BFF/API.** No.

### AU13 · Date is not first and full decision fields can be clipped or hidden

- **Evidence.** `row.title`, ellipsized `row.subtitle` and amount precede the status/time row (196–205). `DashboardMapping.kt:358–394` concatenates a single chosen number into the subtitle, omits `customerName`, and falls back to ID in the reference. Settlement Today and Network history also use service-specific row designs. [ReportList.kt:164](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/ui/ReportList.kt#L164)
- **Smallest fix.** Put date/time first in shared rows, follow with named counterparty and amount/status, then separate wrapping fields for report numbers and technical refs. Map full available numbers into explicit fields and use the same order in Today lists.
- **BFF/API.** No for data already present. Surface availability of any additional number per service remains unverified.

### AU14 · Invoice action shares immediately and some report rows open unsupported details

- **Evidence.** Row taps always open the generic receipt route and `onInvoiceClick` immediately calls `shareReceipt` with a report-row-derived PNG. The generic receipt VM loads the transaction detail path (`DashboardViewModels.kt:556–585`); credit/PG/CMS/network have distinct detail endpoints. The Dashboard receipt view also wires `onInvoice = shareAction` (`DashboardScreens.kt:1603`). [DashboardModule.kt:174](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardModule.kt#L174)
- **Smallest fix.** Route Invoice to a labelled preview with Share as a secondary action. Dispatch detail by actual service and ID, with a report-row fallback for retained data. Let pending rows open status and avoid sharing a draft as a final invoice.
- **BFF/API.** No for existing per-service detail routes and PNG sharing. Verify per-service row IDs against detail route IDs before wiring.

### AU15 · Mixed visible date/status formats and amount treatment

- **Evidence.** Dashboard shows `dd MMM yyyy, HH:mm`, Report/Statement range displays raw ISO dates, DMT has its own formatter (`DmtModels.kt:320`), and Network falls back to raw `createdAt` (`NetworkScreens.kt:258`). The common status label collapses outcomes to three values (`ReceiptModel.kt:42`), while credit supplies domain labels. BBPS/Recharge use `prefix = "₹"`; DMT/PG/Network put ₹ in labels. Kit prefix is body-size (`KitInputs.kt:91`), so the web oversized adornment is unverified on Android. [DashboardMapping.kt:38](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardMapping.kt#L38)
- **Smallest fix.** Use one locale-aware IST display formatter while preserving ISO request serialization and domain-state distinctions. Use a common amount field with a normal-size ₹ prefix and the same label/error treatment.
- **BFF/API.** No.

### AU16 · Locale packs are not wired and rendered text bypasses string catalogues

- **Evidence.** `Language packs will replace these` sits above English constants. `MainActivity.kt:25` only mounts `KitTheme`; `AppFrame.kt:55` hardcodes tab labels and modules have inline copy (e.g. `BbpsScreens.kt:84,96,123`, `PgScreens.kt:375`, `CmsScreens.kt:344`). `ReceiptShare.kt:95–131` separately hardcodes its output palette. App onscreen colour literals that cause contrast issues were not established. [AppStrings.kt:5](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/AppStrings.kt#L5)
- **Smallest fix.** Use the existing KitStrings locale mechanism and module-owned keys for app copy, preserving protocol values. Wire locale to BFF message negotiation where supported. Derive receipt artwork from named export palette tokens with predictable printable contrast.
- **BFF/API.** No for Android translation. Verify allowed BFF locale negotiation on `/app` before changing its contract.

### AU17 · Final-success messages skip support; several pending routes use plain banners

- **Evidence.** `SUCCESS` uses `KitModalDialog` and discards `SupportDetails`; several money successes go directly to a receipt (`RechargeViewModel.kt:507`, `BbpsViewModel.kt:575`, `DmtViewModel.kt:1147`). Pending screens can show the message as body/banner instead (`BbpsScreens.kt:698–708`). The outcome pipeline already has `requestId` (`MoneySubmitter.kt:49–51`). [AgentOutcomeDialog.kt:53](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/ui/AgentOutcomeDialog.kt#L53)
- **Smallest fix.** Render significant outcomes through one protected dialog with the BFF message, support strip, and explicit next actions. Keep the existing status screen underneath for unresolved work and route historical receipts directly to preview.
- **BFF/API.** No for messages and request IDs already provided.

### AU18 · Terminal actions can land back on the old entry or payment step

- **Evidence.** `openService` calls `navigate(target)` and Back uses `popBackStack()`. CMS/PG/Network/Settlement receipts pass Back as Done (`CmsModule.kt:177`, `PgModule.kt:207`, `NetworkModule.kt:205`, `SettlementModule.kt:259`). UPI resets then pushes HOME (`UpiModule.kt:175`). Recharge/BBPS/DMT send new receipts to the dashboard route without removing Confirm. Same-session state persistence means terminal UI and drafts can resurface through Back. [AppAgentHost.kt:66](../mobile/android/agent/app/src/main/kotlin/com/application/rdagent/AppAgentHost.kt#L66)
- **Smallest fix.** Distinguish fresh completion from historical receipt viewing. For completion provide a labelled New transaction action, reset to an empty start, and pop the completed branch. Keep Check status and idempotent retry available for unresolved work.
- **BFF/API.** No.

### AU19 · Leaving can close a live workflow without an app-level guard

- **Evidence.** Live QR forwards `host.navigator::back`. BBPS Pay keeps `onBack` active while `fetchingBill || quoting` drives button loading (`BbpsScreens.kt:286–295`); PG/CMS amount screens similarly keep Back while quoting (`PgScreens.kt:236–245`, `CmsScreens.kt:218–228`). OTP has its own back path. In-flight work launched from a destination scope can be cancelled when the destination is left. [UpiModule.kt:156](../mobile/android/agent/upi/src/main/kotlin/com/application/rdagent/upi/UpiModule.kt#L156)
- **Smallest fix.** Use a central leave policy with a visible explanation, disable both toolbar/system Back during short in-flight critical work, and confirm intentional leave for live QR, dirty drafts and OTP waiting. Verify recoverable pending attempts survive leave.
- **BFF/API.** No.

### AU20 · Manual checks only where the portal auto-updates

- **Evidence.** Pending routes wire a check-button coroutine, with no periodic status loop (`BbpsModule.kt:213`, `DmtModule.kt:231`, `SettlementModule.kt:203`, `NetworkModule.kt:153`). Web polls in `apps/recharge/src/RechargePage.tsx:276`, `bbps/src/PaymentForm.tsx:163`, `dmt/src/DmtPayment.tsx:77`, `settlement/src/Payment.tsx:62` and `network/src/TransferResult.tsx:31`. UPI already polls and PG has bounded polling. [RechargeModule.kt:159](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeModule.kt#L159)
- **Smallest fix.** Add shared foreground-only polling for known IDs, with expiry/backoff and a manual refresh. Stop on final state or leaving the screen and keep the unknown-ID guidance and fresh TPIN on retry.
- **BFF/API.** No for known IDs.

### AU21 · Missing or indirect service Today controls

- **Evidence.** Recharge, BBPS and DMT register entry/steps/pending without Today (`BbpsModule.kt:39`, `DmtModule.kt:42`). CMS and PG use a header Reports destination (`CmsScreens.kt:82`, `PgScreens.kt:99`), while their web pages expose Today tabs (`apps/cms/src/CmsPage.tsx:19`, `apps/pg/src/PgPage.tsx:28`). Credit, Settlement, Network and UPI already have Today or a today-scoped equivalent. [RechargeModule.kt:37](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeModule.kt#L37)
- **Smallest fix.** Add one same-service Today section backed by shared rows, a correctly labelled Invoice action and a single All reports link. Preserve CMS/PG access to history while fixing the date requests.
- **BFF/API.** No. Reuse available report and service-history endpoints.

### AU22 · Real BFF requests omit mandatory dates

- **Evidence.** Settlement sends only `?service=settlement`; `/app/transactions/v1/transactions` needs ISO date `from` and `to` (`transactions/routes.ts:270`, `transactions/history.ts:14`). CMS and PG serialize `status`, `cursor`, `limit` but omit both dates (`CmsViewModel.kt:427`, `PgViewModel.kt:602`), while `cms/routes.ts:110` and `pg/routes.ts:139` use schemas extending `agentReportDatesSchema` (`core/contract/schemas.ts:824`). The status parameter itself is correct. [SettlementViewModel.kt:195](../mobile/android/agent/settlement/src/main/kotlin/com/application/rdagent/settlement/SettlementViewModel.kt#L195)
- **Smallest fix.** Send shared IST dates for Today and the chosen range for a wider report. Add request-builder coverage with actual BFF schema fields and verify against the release transport.
- **BFF/API.** No.

### AU23 · Today shows up to 31 days and saved cursor has no paging action

- **Evidence.** `from = istToday(30, clock)` while the tab says Today (`CreditScreens.kt:220`). `nextCursor = response.nextCursor` is saved, but `loadRequests` omits `cursor` and the Today list supplies no load-more action. The real handler accepts `from/to/state/cursor` (`credit/routes.ts:214`, `credit/types.ts:76`). [CreditViewModel.kt:599](../mobile/android/agent/credit/src/main/kotlin/com/application/rdagent/credit/CreditViewModel.kt#L599)
- **Smallest fix.** Set `from=to` for Today. Expose older credit transactions via Reports and wire up cursor paging if a Today or request-history list has additional pages.
- **BFF/API.** No.

### AU24 · Recharge suggestions can remain tied to an old operator or circle

- **Evidence.** Last and popular suggestions already render (`RechargeScreens.kt:245–267`), with operator lookup progress at line 164. `selectOperator` and `selectCircle` clear plans but retain `suggestions`; the lookup effect keys on number/kind/operator-list size (`RechargeModule.kt:54`). `loadSuggestions` only checks the current number before accepting its response (`RechargeViewModel.kt:343–344`). [RechargeViewModel.kt:217](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeViewModel.kt#L217)
- **Smallest fix.** Clear and refetch suggestions when their resolved operator/circle changes. Accept only responses for the current number/operator/circle, preserve tap-to-apply, and leave the initial amount empty.
- **BFF/API.** No.

### AU25 · Several states offer no relevant next action

- **Evidence.** BBPS categories/billers are title-only (123/219). PG Accounts lists rows and an add form but has no empty-list branch (`PgScreens.kt:668–684`); PG Confirm says only `Quote unavailable` (375). CMS Amount/Confirm supply help without a button (244/336); Credit deposit banks title-only (1230/1255). Network history provides text but no action (243). Shared ReportList has no caller-provided empty action. [BbpsScreens.kt:123](../mobile/android/agent/bbps/src/main/kotlin/com/application/rdagent/bbps/BbpsScreens.kt#L123)
- **Smallest fix.** Add description/action slots to the shared report state and supply contextual actions: clear search/status, retry catalogue, open entry or open the account form. For an unmatched DMT search use Clear search; keep its existing Add action for a genuinely empty list.
- **BFF/API.** No.

### AU26 · Verification success headline overstates a name mismatch

- **Evidence.** The header always displays green `Verification successful`; mismatch is relegated to a suffix under it (`1111–1116`). The verify dialog initially uses a single joined account line (`1041`). Both Add paths already exist and a verified draft passes its verification reference via the VM. [DmtScreens.kt:1097](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtScreens.kt#L1097)
- **Smallest fix.** Lead with Account holder name differs when mismatched, put entered and bank-held names on separate rows, and make the bank name used for saving clear. Preserve unverified Add and existing-beneficiary upgrade.
- **BFF/API.** No.

### AU27 · The same fee is repeated before authorization

- **Evidence.** DMT renders the fee breakdown on Amount and Confirm (410–416), and repeats the sender/beneficiary summary cards on both. UPI Confirm includes `quote.fee` in the rows and consent label (`UpiScreens.kt:372–383`). Recharge/BBPS did not show the web’s duplicate pre-auth fee component in the inspected Compose flow. [DmtTransferScreens.kt:221](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtTransferScreens.kt#L221)
- **Smallest fix.** Keep one itemized review before TPIN. On Amount use a compact context summary, and keep the consent text focused on the total and what the customer authorizes.
- **BFF/API.** No.

### AU28 · Ordinary account UI exposes technical detail and Today lacks an explicit Invoice action

- **Evidence.** Delete confirmation prints holder/bank/full account in one line. Account labels repeat long values (315, 477, 486); Today row has a click to the transaction (`391`) with no explicit Invoice action. Empty accounts already has direct Add (195–199). Payout’s live quote expiry is relevant to auth; the same add-account timer from O10 was not established. [SettlementScreens.kt:402](../mobile/android/agent/settlement/src/main/kotlin/com/application/rdagent/settlement/SettlementScreens.kt#L402)
- **Smallest fix.** Use a key/value confirmation with a masked account outside reports, keep long numbers in the receipt, and give successful Today rows a labelled invoice action. Retain the direct Add path.
- **BFF/API.** No.

### AU29 · Single account or mode still requires an extra tap

- **Evidence.** `validAccount` falls back to `""`; `selectAccount` sets `selectedMode = null` even when that account has only one mode. Settlement already selects its sole eligible account (`SettlementViewModel.kt:173`). [CreditViewModel.kt:179](../mobile/android/agent/credit/src/main/kotlin/com/application/rdagent/credit/CreditViewModel.kt#L179)
- **Smallest fix.** Select only a sole eligible account/mode, and keep editable deposit fields blank. Preserve explicit choice whenever there is more than one eligible option.
- **BFF/API.** No.

### AU30 · Expired QR and its copy/share link stay usable until server status changes

- **Evidence.** `remainingSec` can reach zero and show `QR validity ended`, yet the entire QR/link group is gated only by `status == "pending"` (`497–559`). Local expiry and server reconciliation can occur at different times. [UpiScreens.kt:469](../mobile/android/agent/upi/src/main/kotlin/com/application/rdagent/upi/UpiScreens.kt#L469)
- **Smallest fix.** Gate QR image, payload, copy/share and scan instructions on the same local expiry check. Keep the reconciliation loop, Refresh and late-payment handling visible.
- **BFF/API.** No.

### AU31 · Pasted +91/leading-zero values can enter the wrong number

- **Evidence.** The change handler takes digits into a ten-digit field. It does not normalize an Indian country code before the cap; a pasted dial string can be truncated to a different value before validation. [UpiViewModel.kt:144](../mobile/android/agent/upi/src/main/kotlin/com/application/rdagent/upi/UpiViewModel.kt#L144)
- **Smallest fix.** Use the project’s Indian-mobile normalization convention, accept valid formatted paste without changing the subscriber number, and show invalid input inline.
- **BFF/API.** No.

### AU32 · Fetched fixed amount is written into an editable new-entry field

- **Evidence.** CMS writes a formatted fixed value to `amountInput`; the later field accepts edits (`CmsScreens.kt:264–270`). BBPS uses a similar `amountInput` assignment for `EXACT` bills (`BbpsViewModel.kt:307`); confirm actual editability per amount rule in the visual pass. [CmsViewModel.kt:143](../mobile/android/agent/cms/src/main/kotlin/com/application/rdagent/cms/CmsViewModel.kt#L143)
- **Smallest fix.** Represent fixed amounts as fetched read-only facts, passing the server’s exact amount to review. Start flexible amount fields blank and keep intentional amount choices as actions.
- **BFF/API.** No.

### AU33 · Pending auto-refresh stops after the initial burst

- **Evidence.** `pollPaymentStatus(maxAutoPolls: Int = 3)` waits two seconds between polls, then manual Check status is needed. Web return continues at 2.5 seconds while pending (`apps/pg/src/ReturnPage.tsx:27`). Android has a hosted return and real receipt/share path already. [PgViewModel.kt:339](../mobile/android/agent/pg/src/main/kotlin/com/application/rdagent/pg/PgViewModel.kt#L339)
- **Smallest fix.** Continue foreground polling at a bounded interval through the applicable session window or terminal state, then keep a clear manual status action.
- **BFF/API.** No.

### AU34 · Receipt-capable history rows lack a labelled Invoice action

- **Evidence.** History uses a clickable card to open a transfer. Web distinguishes `Invoice` for success and `Details` otherwise (`apps/network/src/TransferHistory.tsx:151`). Android can already build/share the receipt (`NetworkScreens.kt:650–658`). [NetworkScreens.kt:253](../mobile/android/agent/network/src/main/kotlin/com/application/rdagent/network/NetworkScreens.kt#L253)
- **Smallest fix.** Add explicit Invoice/Details actions using the existing receipt/detail destination and retain status checks for pending.
- **BFF/API.** No.

### AU35 · History rows are clickable but there is no named Invoice action

- **Evidence.** Both service report screens call `ReportList` with row taps but no `onInvoice` (`PgScreens.kt:851–862`). CMS opens the receipt itself; PG opens status first via `PgModule.kt:251–254`. Web CMS has explicit Invoice/Details (`apps/cms/src/CmsReports.tsx:136,181`), and PG offers receipt access in Today. [CmsScreens.kt:521](../mobile/android/agent/cms/src/main/kotlin/com/application/rdagent/cms/CmsScreens.kt#L521)
- **Smallest fix.** Pass a row-specific action label and callback, opening a receipt preview for success and status for pending. Keep Share in the preview.
- **BFF/API.** No.

### AU36 · Weak refresh feedback and trapped filter alternatives

- **Evidence.** Toolbar refresh always renders the same icon. `ReportList` switches to its loading treatment only when rows are empty, while the view model clears rows even for refresh (`DashboardViewModels.kt:247–256`). Statement and service histories use different load-more/previous-next controls. [DashboardScreens.kt:156](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L156)
- **Smallest fix.** Use a common status/progress cue on Refresh, keep existing rows for same-filter refresh, make Apply/Clear hierarchy explicit, and use one cursor-pagination presentation suitable for the screen.
- **BFF/API.** No.

### AU37 · Statement narration precedes the date and debit is repeated

- **Evidence.** `entry.narration` renders before `formatIstDateTimeSafe(entry.at)`. `statementDebitPrefix = "Debit -"` (`DashboardModels.kt:102`) supplies both the label and sign, and the amount uses the error colour (`DashboardScreens.kt:1064–1065,1088–1090`). [DashboardScreens.kt:1058](../mobile/android/agent/dashboard/src/main/kotlin/com/application/rdagent/dashboard/DashboardScreens.kt#L1058)
- **Smallest fix.** Place the posting date/time above narration and simplify the visible debit treatment to a signed amount with accessible direction.
- **BFF/API.** No.

### AU38 · Equivalent choices look and behave differently

- **Evidence.** Recharge uses segmented controls for kind. DMT and Credit show transfer/deposit modes inside forms (`DmtTransferScreens.kt` Amount, `CreditScreens.kt:395`); Settlement and Network mix tabs, selects and action rows. Width, wrapping and Hindi clipping on-device are unverified. [RechargeScreens.kt:136](../mobile/android/agent/recharge/src/main/kotlin/com/application/rdagent/recharge/RechargeScreens.kt#L136)
- **Smallest fix.** Use one selector for similarly sized exclusive choices, keep searchable lists as pickers, and verify labels on a narrow screen with Hindi and large type.
- **BFF/API.** No.

### AU39 · Restarted pending payout/transfer cannot collect fresh TPIN

- **Evidence.** Settlement’s fallback uses `tpinRequired = false` and decodes the saved redacted body (`SettlementViewModel.kt:777–800`). Network does the same (`NetworkViewModel.kt:420–441`). `MoneySubmitter` requests TPIN only when the flag is true and saves the body without TPIN (`:92–104`). Network transfer schema and handler still require it (`network/routes.ts:283–296`); Settlement payouts use the shared transaction create route (`transactions/routes.ts:166–169`). A restored retry can fail schema/decode or be refused by the server; exact error on the deployed endpoint is unverified. [SettlementViewModel.kt:773](../mobile/android/agent/settlement/src/main/kotlin/com/application/rdagent/settlement/SettlementViewModel.kt#L773)
- **Smallest fix.** Rebuild the original money action from its saved non-TPIN fields, reattach the freshly prompted TPIN and preserve the existing idempotency key. Exercise the restart path. Keep status-only checks and documented incoming-money exemptions.
- **BFF/API.** No. The payout/transfer request requires TPIN already.

### AU40 · Review greys out while quoting with no button loading state

- **Evidence.** `enabled = !coolingDown && !state.quotingTransfer && state.transferQuote != null` does not pass `loading`/`busyLabel`; toolbar Back remains enabled at line 82. The form debounces the quote from amount and mode (`DmtModule.kt:169`). [DmtTransferScreens.kt:87](../mobile/android/agent/dmt/src/main/kotlin/com/application/rdagent/dmt/DmtTransferScreens.kt#L87)
- **Smallest fix.** Show a quoting state on the Review control and guard Back during the quote as in AU19. Keep any amount validation inline.
- **BFF/API.** No.

### AU41 · BFF field context can be lost at the common error boundary

- **Evidence.** `AgentCalls` maps response failures to `AgentCallException` with code/message/request ID/status. The generated AppProblem includes fieldErrors (AppModels.kt:22), but the projected exception has no field-error collection (`AgentCalls.kt:12–18,63–78`). CMS shows quote/reference server exceptions in a dialog (`CmsViewModel.kt:165,217`), and PG does likewise (`PgViewModel.kt:153,221`). Local validation is inline in both. Which individual BFF responses include field-level issues is unverified. [AgentCalls.kt:63](../mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/net/AgentCalls.kt#L63)
- **Smallest fix.** Preserve structured field issues when the BFF supplies them. Route those to the matching input; leave non-field quote/submit errors in the outcome dialog with support.
- **BFF/API.** No where structured fields already exist. Verify endpoint response shapes before promising more precise server validation.

## Filter traces

The real service factories are mounted under `/app/{domain}/v1` by `bff/src/app.ts:578`. The Kotlin generated route supplies the base URL path and the view models supply overrides. Findings here distinguish invalid input, app request races, and stub behavior.

| Screen                               | UI → state → request                                                                                                                                                                                                                    | BFF schema / effect                                                                                                                                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard Reports                    | `DashboardScreens.kt:762,891` → `DashboardModule.kt:168` → `DashboardViewModels.kt:204,247–269` → `GET /app/reports/v1/reports?service&from&to&state&cursor&limit`                                                                      | `reports/routes.ts:45–74`, `reports/types.ts:174–205`. `repository.ts:87–97,321,667–828` applies IST dates, service and status through DB/Core branches. The debug handler ignores date/status and misuses service (AU4). |
| Dashboard Home recent                | `DashboardViewModels.kt:93–96` sends today's `from`/`to` to transactions; `selectRecentFilter` at 139 changes UI state and the recent subset is filtered in memory in DashboardViewModels.kt:74.                                        | `transactions/routes.ts:270` and `transactions/history.ts:14–20` accept date bounds. The Home pills affect the recent subset, not a full report.                                                                          |
| Wallet Statement                     | `DashboardScreens.kt:1042,1179` → `DashboardViewModels.kt:343,370–375` sends IST boundary timestamps with `from/to/cursor/limit/sort/direction`.                                                                                        | `wallet/routes.ts:109` extends the statement schema with sort fields, and `core/contract/schemas.ts:166–171` defines timestamps/cursor/limit.                                                                             |
| Settlement Today                     | `SettlementModule.kt:60,93` → `SettlementViewModel.kt:195–203` → `GET /app/transactions/v1/transactions?service=settlement`.                                                                                                            | `transactions/routes.ts:270`, `transactions/history.ts:14–20`: dates required, AU22.                                                                                                                                      |
| Credit Today and deposit banks       | `CreditModule.kt:111` → `CreditViewModel.kt:591–623` sends `from/to/state` to `/app/credit/v1/requests`. Bank-mode chips filter the already loaded list via `selectDepositModeFilter` (757). Branch search sends `search/offset` (782). | `credit/routes.ts:214` and `credit/types.ts:76–81` accept `from/to/state/cursor`; Android omits cursor (AU23). `credit/routes.ts:131` binds cash branch query.                                                            |
| UPI History                          | `UpiModule.kt:97` → `UpiViewModel.kt:453–481` → `/app/upi/v1/collections` with `from=to=today/status/cursor/limit`.                                                                                                                     | `upi/routes.ts:154–158`, `core/contract/upi.ts:91–97`. Date and status names match.                                                                                                                                       |
| Network history / member lookup      | `NetworkModule.kt:60,69,109` → `NetworkViewModel.kt:165–180,515–547`. History uses today's `from/to/kind/direction/cursor`; received-only roles send `direction=received`. Member search uses a POST body for search/cursor.            | `network/routes.ts:166,212–216`, `core/contract/network.ts:67–74`. History names match.                                                                                                                                   |
| CMS / PG Reports                     | `CmsScreens.kt:506` / `PgScreens.kt:835` → module callbacks → `CmsViewModel.kt:417–437` / `PgViewModel.kt:592–612` send `status/cursor/limit`.                                                                                          | `cms/routes.ts:110–114`, `pg/routes.ts:139–143`; both Core history schemas require ISO `from/to`, AU22.                                                                                                                   |
| BBPS categories / billers            | `BbpsModule.kt:86` watches category and search → `BbpsViewModel.kt:167` sends `category/q/cursor`.                                                                                                                                      | `bbps/routes.ts:114–124` uses the catalogue query and forwards it. Filter names match. Bill-specific param errors still need field treatment when the server provides field context (AU41).                               |
| Recharge plans / suggestions         | `RechargeViewModel.kt:86–96,331–368` filters loaded cards by query/category locally and sends `operatorCode/circleCode` for catalogue, plus `number` for suggestions.                                                                   | `recharge/routes.ts:162–184` uses those queries. Selection changes can leave app suggestions stale (AU24).                                                                                                                |
| DMT beneficiaries / recent transfers | `DmtViewModel.kt:167,496` filters loaded beneficiaries locally. `loadRecentToBeneficiary` at 1000–1006 sends `service=bc/from/to/limit=50` to Reports and the VM then matches the current beneficiary locally.                          | The reports query is valid. A 50-row report page can omit transfers to the selected beneficiary if they are behind the first page. A dedicated beneficiary-scoped query was not verified.                                 |

## Shared fixes

- **Dialog and live-state behavior.** Put explicit dismissal, a translucent scrim and shared busy controls in `:ui`. Connect them to `:agent:common` TPIN and result dialogs, then migrate raw service modals. In the app host, add exit protection and clear completed money routes once (AU10, AU17–AU20, AU30, AU33, AU39–AU40).
- **Transaction reads.** Reuse one IST request-date helper, response generation check, titled Today/Reports layout, status action and report-row scaffold. Backfill service-specific fields from the DTOs. Network `counterpartyMobile` is available in `reports/repository.ts:819` and the generated DTO but omitted by the Dashboard mapper. PG destination accounts expose only `accountLast4` in the current report contract (731), so the client cannot display a full number there. Leave card numbers protected (AU4–AU7, AU13–AU15, AU21–AU23, AU34–AU37).
- **Field and layout defaults.** Put mask/reveal, regular-size currency adornment, key/value weights and wrapping, empty-state actions, progress semantics and field problem mapping in the shared components. Migrate labels to app/module message keys. Avoid duplicating fee rows in screens (AU11–AU12, AU15–AU16, AU25–AU27, AU32, AU38, AU40–AU41).
- **Frame and content.** Provide shared title/logo slots, preserve the authentic Home/Reports/Profile content, and move Profile sections onto their own routes (AU1–AU3, AU8–AU9).

## Owner decisions

- **Promotional publishing.** Confirm which campaigns are public before sign-in, which appear only to signed-in agents, and whether this milestone needs remote posters or text banners with placeholder imagery. Signed-in text support already has an API path (AU3).
- **TPIN policy for incoming money.** The standing rule says fresh TPIN on every money submit. The BFF explicitly treats UPI collection and wallet top-up as incoming-money exceptions (`upi/routes.ts:114–115`, `credit/routes.ts:77`), and both Android action builders set `tpinRequired = false` (`UpiViewModel.kt:299`, `CreditViewModel.kt:432`). Confirm the documented exception if the policy wording is intended to cover them. Separate from the payout/transfer retry bug (AU39).
- **Full PG destination account on reports.** Confirm whether the standing full-account rule is intended to override PG's existing last-four-only destination account contract. If yes, Core/BFF must explicitly expose the full destination bank account for authorized report access. Card numbers remain out of scope (AU13).

## Screen coverage

| Module         | Screens and states inspected                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App wrapper    | Splash, sign-in/CAPTCHA, OTP, SIM binding branch, device bind progress, PIN setup, biometric offer, unlock, frame tabs, TPIN setup notice and debug settings dialog. |
| Dashboard      | Home wallet/shortcuts/notices/recent filter, Reports/filter sheet, Statement/range sheet, Profile/details/terms/factors/sign-out, receipt route.                     |
| Recharge       | Entry and operator lookup, plan search/category filters, amount, Confirm and Pending.                                                                                |
| BBPS           | Category and billers, bill fetch/pay, payer details, Confirm and Pending.                                                                                            |
| Credit         | Request, bank/mode/deposit/slip fields, Confirm, Pending, receipt, request details/cancel, Today, deposit banks, branches and challan.                               |
| Settlement     | Payout and account selection, active/deleted accounts, Today, add/verify account, delete confirmation, payout review, Pending and receipt.                           |
| Network        | Credit/send setup, member search and recipient lookup, history kind/direction/paging, Confirm, Pending and receipt.                                                  |
| UPI            | Withdraw, consent/confirm, live QR and expiry, History and receipt.                                                                                                  |
| DMT            | Sender lookup and registration/OTP, KYC/OTP, Beneficiaries/Add/Verify/Delete, Amount, Confirm and Pending.                                                           |
| CMS            | Biller/reference lookup, Amount, Confirm, Pending, receipt and Reports.                                                                                              |
| PG             | BIN/method, Amount/destination, Confirm, hosted flow and return status, receipt, bank account setup/OTP and Reports.                                                 |
| Common and kit | TPIN, money action persistence, outcome display, receipt/share, ReportList, modal/sheet, empty state, text field, digit control and key/value styles.                |

## Coverage and verification notes

- **DR1–DR6.** Launcher icon is declared in the manifest (6–8). Crash-free launch and actual icon rendering are unverified. DR2's primary Home, Reports and Profile tabs are real routes (`AppFrame.kt:117–124)); related dead-end or absent screens appear in AU1/AU9/AU21. DR3–DR6 are in AU2–AU9.
- **Issues 1–14.** #1 focus shadow and O1 label notch are web-specific mechanisms. The Compose field uses an outlined border and explicit text styling (`KitInputs.kt:89–113)); focus/keyboard rendering is unverified. #2/#4/#6–#10/#12/#14 map to AU8, AU10–AU14, AU18, AU26–AU27. #3/#5/#13: DMT sender and lookup cards use full width, the mobile field has guidance, and beneficiary search uses `weight(1f)` (`DmtScreens.kt:167–183,703–712)); wasted space at specific device widths is unverified. #8: kit sheet tokens are translucent (`KitTokens.kt:393,406)); dialog and TPIN transition rendering is unverified. #11: DMT uses `LinearProgressIndicator` with limit text (`DmtScreens.kt:331–370)). Rendered appearance is unverified.
- **R1–R14.** Confirmed analogues are AU13, AU15, AU22–AU27, AU30–AU32, AU36–AU38. R2/AePS RD link and R3 staff layouts are outside the requested scope. R7/R8/R9/R10/R12/R13/R14 device clipping, density, width and other visual equivalents are unverified. Empty BBPS states and common report hierarchy are tracked separately.
- **R15–R29.** AU6, AU8–AU9, AU14–AU15, AU19, AU22–AU26, AU28–AU29, AU31, AU34–AU36, AU40–AU41 cover the applicable navigation/actions/validation/loading equivalents. The web R20 hidden fill-max target is not established in Compose. R25 web crumbs are not part of the bottom-tab UI, while screen titles and profile navigation were checked. R27 unavailable/support page details could not be inspected as Android destinations are absent (AU9). R28 staff-only and AePS-specific R24 are out of scope. R29 contrast is unverified.
- **O1–O15 and R30–R37.** AU10, AU14–AU15, AU18–AU21, AU24–AU25, AU27–AU30, AU34–AU35, AU38 cover applicable cases. Recharge already renders suggested amounts/actual plan filtering. O2/O4 and R30 device layout/scroll extent are unverified. No repeated BBPS fee breakdown was found in the checked Compose flow. O8 is outside scope. Settlement already links directly from empty Accounts to Add. Technical BBPS quote expiry (R32) and opaque Android account-menu paper (R37) are unverified. The app has no equivalent web account menu in the inspected frame.
- **All 11 guidelines.** G1 focus and G3 scrim are covered above. G2 AU10. G4 AU11. G5 AU12/AU26/AU28. G6 AU19/AU27/AU38/AU40. G7 AU1/AU25. G8 AU17–AU20/AU30/AU33/AU39. G9 meter above. G10 AU13–AU15/AU34–AU37. G11 AU1–AU2/AU6/AU8–AU9. Exact widths, viewport fit, talkback, font scaling, active-tab clipping, OS autofill suggestions and dark-mode contrast require device validation. Sign-in credentials use empty `remember` state (`SignInScreens.kt:178–181`), and the TPIN digit control exposes no autofill content type (`TpinSheet.kt:30–31`).
- **Receipts and polling.** Shared Share exists and is wired in dashboard, credit, settlement, network, UPI, CMS and PG. DMT/BBPS/Recharge reuse the Dashboard receipt route. Some entry and row actions reach the wrong stage (AU14/AU18/AU34/AU35). UPI already polls on QR (`UpiScreens.kt:432–443`), PG polls in a short burst (AU33), and known missing web-to-Android polling is listed in AU20. CMS has manual Check status (`CmsModule.kt:166`); automatic web parity for CMS and Credit is unverified.
- **Scope.** AePS, admin/KYC, onboarding SDK and sandbox host are outside the requested audit. The App draft/backend settings UI was checked for shared modal behavior only. This audit wrote only the report. The checkout advanced by one commit and showed a separate edit to docs/P10_AGENT_APP.md at the final status check.
