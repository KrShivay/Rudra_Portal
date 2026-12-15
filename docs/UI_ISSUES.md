# UI issues — owner review, 11 Dec 2026

Status: open = reported, not yet verified. Verify each on the running portal, then fix. Audit reports from Codex and Hydrogen: `~/Documents/ai-work/Rudra/ui-audit/`.

| #   | Area                         | Issue                                                                                                                     | Status                                                                                                                                       |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DMT BC                       | Input fields still show a border shadow on focus (raised before).                                                         | confirmed — shared: `theme.tsx:150` focus box-shadow on every focus                                                                          |
| 2   | DMT                          | Aadhaar input is not masked; no eye icon to show/hide (raised before).                                                    | confirmed — shared: `AadhaarField` unmasked by default, no toggle; DMT `KycPanel.tsx:133,196`                                                |
| 3   | DMT BC step 1                | Sender details card is too small; rest of screen empty (step 2 is fine).                                                  | confirmed — DMT: `SenderCard` shrink-wraps in start-aligned `StepperForm` column                                                             |
| 4   | All modals                   | Modals must not close on outside click (Add beneficiary modal does).                                                      | confirmed — shared gap: no backdrop guard in theme/`ResultDialog`/`TpinDialog`; DMT `Beneficiaries.tsx:124,298,618`                          |
| 5   | DMT                          | Beneficiary search field should be wider (when no beneficiary is added).                                                  | confirmed — DMT: search lacks `flex:1` beside Add button in 560px column                                                                     |
| 6   | DMT modals                   | Verify-and-add modal shows bank details in one line; show them clearly.                                                   | confirmed — DMT: `Beneficiaries.tsx:304` one dot-joined line                                                                                 |
| 7   | Modals, confirmation screens | Centred text looks poor. Labels bolder than values; aligned label/value rows (table-like layout, not a table).            | confirmed — shared: `ResultDialog` centres paper; `KeyValueList` labels weight 400; DMT bolds values                                         |
| 8   | DMT                          | Add beneficiary modal (last one, after TPIN) has an opaque background.                                                    | likely — shared: `fx-scrim` token is opaque hex (`fintech.json:74,121`), used by `TpinDialog` backdrop. Live check of TPIN→result transition |
| 9   | DMT BC amount step           | Page needs scrolling. (a) Make sender/beneficiary cards compact. (b) Remove fee breakdown here; it is on the next screen. | confirmed — DMT: two full `SummaryCard`s + `FeeBreakdown` on Amount (`Transfer.tsx:287`)                                                     |
| 10  | DMT                          | After closing transfer confirmation, form is not reset; no way back to the start screen (except the invoice modal).       | confirmed — DMT: close only sets `dismissed`; locked Review has no New transfer                                                              |
| 11  | Dashboard, DMT BC            | Limit bars look like perforated strips, not bars.                                                                         | confirmed — shared: `TickMeter` gradient gaps (doc called it intentional; owner overrides)                                                   |
| 12  | Transfer history, reports    | Column order: user-relevant fields first (beneficiary, amount, status); transaction ID, bank ref/RRN last.                | confirmed — shared: `reportColumns.ts` puts ID first for all 11 services                                                                     |
| 13  | DMT                          | Before sender mobile (RMN) is entered, the screen looks too blank.                                                        | confirmed — DMT: empty 7/5 context column + shrink-wrapped lookup form                                                                       |
| 14  | Profile                      | Page does not read as a profile page (owner took ~5 min to recognise it): weak title/identity header, unclear structure.  | confirmed — dashboard: `ProfilePage.tsx` no identity header, flat button panels                                                              |

## Similar issues across apps (from audits)

- **Dismissable dialogs (High):** admin `ActionDialog` (`admin/web/src/forms.tsx:78`) and KYC decisions (`kyc/web/src/CaseReview.tsx`) lose edits on backdrop/Escape; portal: AePS auth, credit cancel/challan, settlement delete, sub-agent forms, receipts, invoices, idle TPIN.
- **Unmasked sensitive entry:** AePS Aadhaar (High, `AepsTransactionForm.tsx:311`); bank account entry in DMT/settlement/PG/admin; recovery answer in shell; no reveal toggle on admin/KYC passwords and TPIN in PG/Network/LIC/CMS.
- **Focus shadow:** same theme rule in all apps; also `DigitInput.tsx:108`, DMT `Transfer.tsx:280`.
- **Centred/loose summaries:** BBPS TPIN text, `ServicePaymentReceipt`, settlement add-account review, credit challan.
- **No restart after result:** BBPS `PaymentForm.tsx:801` (recharge and AePS already fine).
- **Striped meter:** settlement daily limit and dashboard volume share (same `TickMeter`).
- **ID-first columns:** all report schemas, dashboard recent transactions, admin credit requests, KYC worklists.
- **Blank layouts/empty states:** Network transfer (empty aside), title-only empty states in reports, UPI/Network history, PG/settlement accounts, renewals, BBPS categories, admin/KYC tables.

## Round 2 — new issues (11 Dec, identification only)

Sources: `ui-audit/r2-codex-report.md` (code + saved screenshots, C#) and `ui-audit/r2-hydrogen-report.md` (live walk, 253 shots in `ui-audit/r2-shots/`, H#). Duplicates merged. Status: open, not fixed.

**High**

- R1 UPI QR stays scannable after the timer hits zero, still says "scan" (C20, `apps/upi/src/QrPanel.tsx:90`).
- R2 AePS "How to install the RD service" link unreadable in dark mode (H21, `packages/platform/src/biometric/BiometricCapturePanel.tsx:166`).
- R3 Admin credit requests and KYC queues at 390px: table clips, status and row action hidden; 4 KPI cards fill the first screen (C29, C30, H28, H33).

**Dates and formats**

- R4 Mixed formats: ISO `2026-12-11` in report/statement filter summaries, US `11/23/2026, 6:19 AM` browser-local in admin users/agents, `DD/MM/YYYY` inputs, missing IST in KYC (C27, H8, H10, H27, H29).
- R5 Status words differ: `active` lowercase vs `Successful` vs `Success` (H14); PG rules mix `debit card` / `Net banking` casing (H25).
- R6 Statement repeats debit three ways (label, minus, red) (H10); UPI quick amounts show `.00`, oversized ₹ in amount box (H23).

**Mobile (390px)**

- R7 Tabs clipped or broken: Home "Failed recent" cut off with no scroll cue; AePS "Cash withdraw/al" breaks mid-word (C2, C9, H6).
- R8 Reports: 25 tall cards before pagination; Next wraps alone (C4, H9). PG/LIC/CMS Today scrolls sideways instead of stacked rows (C23).
- R9 Mobile header breadcrumb wraps to two lines (H22). Credit deposit: full-width Back pushes Next under bottom bar (C12).
- R10 Profile service chips in a narrow right column, half card blank (H15). BBPS category grid uses two-thirds width (C10).

**Layout, widths, empty space**

- R11 (see O7) Empty right pane with a lone "View report" link on Recharge/BBPS step 1; Network aside empty (H19, earlier similar).
- R12 Field widths wrong: CMS biller ~130px, insurance policy/DOB ~180px, LIC email narrow, Network agent picker ~132px on phone; PIN code 1300px wide on My details; KYC Agent CRM 250px input in empty card (C14, C15, H16, H26, H34).
- R13 Home: tiny 14px "Home" heading vs 24px elsewhere; full-width "No updates" box; greeting first name on desktop, full name on mobile; stray clipped arrow in success-rate tile (H1–H4).
- R14 Desktop Reports: a long name stretches a column; Operator ref clipped under sticky Invoice column (C7, H7).

**Buttons, links, hierarchy**

- R15 Two links to the same/different reports on one screen ("All reports" + "View all") on PG, Insurance, CMS (C17, H24).
- R16 "Details" opens a row which has another "Details" (C5); Home recent table actions under a blank header (H5).
- R17 No primary action: four outlined buttons in Reports toolbar; Credit banks 6 filter buttons; admin Agents two contained primaries; KYC 25 outlined "Reassign" per row (H7, H20, H31, H32).
- R18 Destructive actions look like routine ones: "Log out everywhere" vs "Log out other devices"; admin Reset PIN/TPIN/password same weight as edits (C26, H17).
- R19 DMT verify: green "Verification successful" hides a holder-name mismatch (C13).
- R20 Settlement "Available to settle" is a hidden fill-max button that looks like a label (C19).

**Validation, loading, state**

- R21 Errors far from the field (Network, below Next) or vague ("Check the account number" with no format, BBPS) (C11, C16).
- R22 Errors at wrong time: admin agent search red on first digit; report custom dates stay red and results keep old dates (C6, C25).
- R23 Loading not shown: stepper Next just greys out during lookup/quotes; Today refresh gives no feedback (C22, C24).
- R24 AePS "Authenticated until 11:59 pm" ignores real server expiry (C8). UPI mobile drops leading zero / mis-parses pasted +91 (C21). Recharge plan search filters suggestions, not the cards (C18).

**Navigation and pagination**

- R25 Breadcrumb wrong: "Wallet top-up" on both credit pages; "Home › My details" skips Profile (C1, H16, H20). KYC "Tools" not highlighted when on a tool page (H34).
- R26 Four pagination styles (Reports, Devices "Newer/Older", Sub-agents, admin "Rows ..." truncated, KYC); sign-in history 25 rows, no paging (H12, H13, H17, H30).
- R27 Devices shows raw 36-char simulator IDs; disabled "Unavailable" unreadable in dark (H11, H12). Support says "Contact support for hours" (H18).

**Staff screens**

- R28 Admin onboarding config editor: label edit and Save draft far below long lists (C28). KYC case review: more than a phone screen of facts before first document; repeated button stacks (C31).
- R29 Dark-mode chart bars 2.8:1 contrast (C3). Two active sort arrows in KYC open cases (H32).

### Rules suggested in round 2 (candidates for the guidelines)

12. One date/time format: `11 Dec 2026, 11:04 am IST`; dates `11 Dec 2026`; never raw `toLocaleString()` or ISO in UI.
13. Mobile tables never hide amount, status or the row action; stacked cards under 600px.
14. One shared pagination bar (rows per page + range + Previous/Next).
15. Fields sized to content (min/max width tokens per field type: mobile, PIN code, IFSC, amount, search).
16. One contained primary per view; row actions as text/icon; destructive actions in error colour, separated.
17. Distinct labels for distinct destinations; no duplicate links to the same page.
18. Validate on blur or submit, clear errors as the user fixes them, show format hints at the field, errors next to the field.
19. Loading state on the tapped control with a verb ("Checking…"); refresh keeps rows and shows progress.
20. Expiry labels and actions driven by the same state (hide QR at zero).
21. Tabs keep whole words and show scroll cue at 390px; check Hindi.
22. Contrast checked in dark mode for links, disabled controls and chart marks.
23. Breadcrumb names the current page; nav highlights the active section.

## Round 3 — owner points (11 Dec, verified)

Hydrogen live check: prompt `ui-audit/r3-hydrogen.md` (+ `r3-hydrogen-partC.md`), report `ui-audit/r3-hydrogen-report.md`, 26 shots in `ui-audit/r3-shots/`. Opus spot-checked code and screenshots. Status: open, not fixed.

| #   | Area                         | Issue                                                               | Status                                                                                                                                                                                                           |
| --- | ---------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O1  | Recharge (all amount fields) | Gap between border and label when focused.                          | confirmed — shared: `PaymentAmountField` sets 2rem font on the input root, so the notch is sized for a big label (`packages/ui/src/ServicePayment.tsx:217`); same in all 9 payment apps                          |
| O2  | Recharge                     | Details shown twice: number card and right "Recharge details" pane. | confirmed — `RechargePage.tsx:317,366`; BBPS same (R30)                                                                                                                                                          |
| O3  | Recharge                     | No suggested or pre-selected plan.                                  | confirmed — lookup returns only operator/circle; no last-recharge or popular flag (`schemas.ts:254`). Idea: last amount for this number + popular plan chips. Needs BFF/contract work                            |
| O4  | Recharge                     | Screen needs scrolling.                                             | partly — fits 900px until a plan is picked (1037px)                                                                                                                                                              |
| O5  | Recharge                     | Amount and Confirm repeat `PaymentBreakdown`.                       | confirmed — `RechargePage.tsx:566,572`; BBPS same (R30)                                                                                                                                                          |
| O6  | Recharge                     | Prepaid/Postpaid/DTH toggle looks basic.                            | confirmed — raw MUI `ToggleButtonGroup` (`RechargePage.tsx:409`); see R35                                                                                                                                        |
| O7  | Recharge, BBPS               | "View report" out of place.                                         | confirmed — shared `PaymentOverview` lone underlined link (`ServicePayment.tsx:184`) vs header "View all" button elsewhere. Merges R11                                                                           |
| O8  | AePS                         | "Authenticate for today" inline.                                    | confirmed — replaces whole workspace (`AepsPage.tsx:172`); `AgentAuthenticationDialog` already exists                                                                                                            |
| O9  | Settlement                   | Empty accounts: 2 clicks to reach the add form.                     | confirmed — `Payout.tsx:413`, `SettlementPage.tsx:148`                                                                                                                                                           |
| O10 | Settlement                   | "Quote expires in 4:52" when adding an account.                     | confirmed — it is the penny-drop fee quote (`AddAccount.tsx:172`, `QuoteSummary.tsx`); timer not useful there                                                                                                    |
| O11 | UPI QR                       | Can leave while QR is live.                                         | confirmed — High; no `useBlocker`/`beforeunload` anywhere in the repo; QR state lost on leave. Wider: R33                                                                                                        |
| O12 | UPI history                  | "Receipt" opens details, not the receipt.                           | confirmed — `History.tsx:87`. Reverse in PG (R34)                                                                                                                                                                |
| O13 | All apps                     | Back re-opens closed modals / finished screens.                     | confirmed — Reports details (`ReportsPage.tsx:244`, no `replace`), UPI details (`UpiPage.tsx:117`), DMT/AePS/settlement `transactionId` invoice deep links, `/pg/return`. Nothing re-submits money (idempotency) |
| O14 | Header                       | Account menu unorganised.                                           | confirmed — 19 items, 0 dividers (`apps/shell/src/Layout.tsx:112`); also see-through menu background and raw UUID as agent ID (Opus, `c2_account_menu_1440_light.png`). Admin menu 2 items; KYC has none         |
| O15 | All apps                     | Text "Reveal mobile"/"Copy" buttons.                                | confirmed — shared `CopyButton.tsx:33` (tables, receipts, lists), `ProfilePage.tsx:44`, credit `RequestForm.tsx:81`, admin `agents.tsx:467`                                                                      |

**Fix status (12 Dec):** O1–O15 fixed — commits 6284d598 (O1, O7, O14, O15, R37), cd686170 (O2–O6, R30, R32; BFF `GET /v1/recharge/suggestions`), f567784b (O8–O10, R31), 4061240f (O11–O13, R33, R34; `useLeaveGuard` in @rd/platform), b8571099 (settlement budget). Live check on release 20261212T093740Z (`ui-audit/fix-shots/`, report `hydrogen/ui-o-e.report.md`): O1, O2, O3, O5, O6, O7, O8, O12, O13 (Reports), O14, O15 confirmed. Unit specs only (fixture data missing): O9, O10, R31 (single account was in cooldown), R34, BBPS post-fetch (R30). Follow-up 06cc9966 (release 20261212T095252Z): O4 Recharge fits 1440×900 on every step (footer at 876px with a plan); credit request copy icons sit after their values; UPI live-QR browser Back prompts. Sign out (owner decision 12 Dec), 3eb3123d: account-menu Sign out asks "Sign out anyway?" (Stay / Sign out, most urgent guard first) while any leave guard is active; no second browser prompt after confirming; session expiry, forced logout and log-out-everywhere unchanged. Live check on release 20261212T130038Z (`ui-audit/fix-shots/og_*`, report `hydrogen/ui-o-g-live.report.md`): all 6 checks confirmed, 1440 and 390 light/dark.

### Round 3 — similar issues found elsewhere (R30–R37)

- R30 BBPS repeats bill details in left card and right pane, and `PaymentBreakdown` on Details and Confirm (`PaymentForm.tsx:464,726,788`).
- R31 No pre-selection with one option: settlement account picker with one account (`Payout.tsx:226`); credit single bank/mode (`RequestForm.tsx:256`).
- R32 BBPS right pane shows technical "Quote valid until" time (`PaymentForm.tsx:489`).
- R33 (High) No leave guard on any money stepper (half-filled form, OTP wait, in-flight payment), not only UPI QR.
- R34 PG Reports row says "Details" but opens the receipt (`PgReports.tsx:51`).
- R35 Four different service/mode selectors: toggle (Recharge), card radios (DMT), plain radios (settlement, credit), `SegmentedTabs` (AePS).
- R36 Empty states without in-place action: PG accounts (`Accounts.tsx:116`), DMT beneficiaries (`Beneficiaries.tsx:546`).
- R37 Account menu paper is translucent; page content shows through (shell menu; check `fx` surface token).

### Rules suggested in round 3

24. Enlarged input text goes on the inner `input`, never the outlined root (keeps the label notch right).
25. Pre-select when only one option exists; offer last-used/popular values where data exists.
26. Guard live states (QR, OTP wait, in-flight payment, half-filled stepper) against route, tab and window leave.
27. Modals and transient details do not push history; terminal results `replace` history.
28. Menus group items with dividers; utility actions (copy, reveal) are icon buttons with tooltip and `aria-label`.
29. A row action opens what its label says; empty states offer the create action in place.
30. Gating steps (daily auth, TPIN) are modals over the visible workspace, not page replacements.

## Owner decisions (11 Dec)

- Modals close only on user action: no outside click, no Escape.
- Date & time stays the first column.
- Fixes wait until identification is complete.

The first fix plan of 11 Dec (WP A–I) was replaced by the waves below; it is kept in the 14 Dec record.

## Fix plan — rounds 1–2 and leftovers (owner, 12 Dec: fix everything)

Order: shared code first, then one batch per app group (each batch owns its apps' files and applies every issue and rule for them), then enforcement and one live check. Prompts and reports: `~/Documents/ai-work/Rudra/hydrogen/ui-p-*`.

| Wave | Batch | Owner                                | Scope                                                                                                                                                                                                                            | Issues                                                                                         |
| ---- | ----- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1    | P-A   | Hydrogen                             | `packages/ui` theme focus, `AadhaarField`/`DigitInput`, new `SensitiveInput`, `TickMeter`, field-width sizes, token JSON (scrim alpha, dark link/disabled/chart contrast), `BiometricCapturePanel` link                          | 1, 2, 8, 11, R2, R12 (sizes), R27 (disabled), R29 (chart)                                      |
| 1    | P-B   | Hydrogen                             | `packages/ui` guarded `Dialog` (no backdrop/Escape close), `KeyValueList`/`ResultDialog`/receipts layout, date/time formatter, status labels, shared pagination bar, `StepperForm` busy state, `EmptyState` description + action | 4, 6/7 (shared), R4/R5 (helpers), R23, R26 (component), WP I                                   |
| 2    | P-C   | Hydrogen                             | DMT                                                                                                                                                                                                                              | 3, 5, 6, 9, 10, 13, R19, R36 (beneficiaries), DMT masks/dialogs                                |
| 2    | P-D   | Hydrogen                             | dashboard (home, profile, statement, devices, security, support, sub-agents)                                                                                                                                                     | 14, R6 (statement), R7 (home tabs), R10, R12 (PIN), R13, R16, R18, R25 (my details), R26, R27  |
| 2    | P-E   | Hydrogen                             | AePS, UPI, BBPS, recharge, settlement                                                                                                                                                                                            | E (BBPS restart), R1, R6 (UPI), R7 (AePS), R10 (BBPS), R20, R21 (BBPS), R24, R35, masks        |
| 2    | P-F   | Hydrogen                             | credit, PG, insurance, CMS, network                                                                                                                                                                                              | R8 (Today), R9 (credit), R11, R12, R15, R17 (banks), R21, R25 (credit), R36 (PG), masks        |
| 2    | P-G   | Hydrogen or Codex                    | `packages/history` reports + shell                                                                                                                                                                                               | 12 (WP G), R4, R8, R9 (breadcrumb), R14, R17 (toolbar), R22 (dates), R23 (refresh)             |
| 2    | P-H   | Codex Sol (after the P10 Codex task) | admin web + KYC web                                                                                                                                                                                                              | R3, R4, R12 (CRM), R17, R18, R22, R25 (Tools), R26, R28, R29 (sort), similar dialogs/passwords |
| 3    | P-I   | Opus + runner                        | ESLint bans raw MUI `Dialog`, guidelines into `UX_FINTECH.md`, `verify:v2`, deploy, live check of every item, visual baseline refresh                                                                                            | all                                                                                            |

**Status (14 Dec):** waves 1–2 done in code with unit specs, not yet live-checked. Commits: P-A/P-B a3d67c37, P-H 6f827b74, P-G 86e91307, P-J (CommandPalette guarded dialog, cursor `PaginationBar`, BFF CSV column order) ef61c6a8, P-D c2874f5a, P-F 923da8ca, P-C 9a749255, P-E 36581269 (committed under a "UI-P-J" title by a parallel session; content is P-E only).
Still open before wave 3:

- R25 shell breadcrumbs: no parent crumb (Profile › My details, Sub-agents › agent, KYC › partner); `/subagents/:id` and `/kyc/partners/:id` missing in `apps/shell/src/navigation.ts`.
- R27 support hours: `portalBrand.support` has no `hours`; Support page shows "Contact support for hours".
- `PaymentAmountField` (`packages/ui/src/ServicePayment.tsx`) ₹ adornment is oversized; UPI overrides it locally — fix once in the shared field.
- Budgets at the edge: UPI async 15,099 / 15,100 B, BBPS async 22,393 / 22,400 B, dashboard async 40,661 / 41,000 B, settlement async 8,798 / 9,000 B.
- BFF `reports-integration` spec (Docker/Postgres) not run since the CSV change.
- Small follow-ups: UPI customer mobile clears when the first digit is not 6–9 (also on a mid-field edit); DMT Amount step disables Back during the 300 ms fee quote.

## UI guidelines (to add to `docs/UX_FINTECH.md`)

1. Focus: one tokenized indicator; inputs show border colour, keyboard focus adds outline. No focus box-shadow.
2. Dialogs: use `@rd/ui` `Dialog`. A modal closes only on an explicit user action (button). No outside-click close, no Escape close — for every modal (owner, 11 Dec).
3. Scrim: translucent overlay token only; never opaque.
4. Sensitive entry: Aadhaar, PIN/TPIN, passwords, account numbers masked by default with labelled eye toggle; re-mask on reset.
5. Details: `KeyValueList` for label/value — left-aligned, semibold label, regular value, wrap long IDs. Centre only status icon + headline.
6. Layout: forms use useful width; side pane only when it has content; completed steps as compact summaries; each fee breakdown shown once before authorization; target no scroll at 1440×900 for the active step.
7. Empty states: never blank — title, guidance, next action.
8. Terminal flows: visible New transaction after a final result; keep retry/status for pending.
9. Meters: continuous bar with value text.
10. Tables: date & time first, then decision fields (counterparty, amount, status); technical IDs last (owner, 11 Dec).
11. Page identity: every page has a clear title; profile-like pages lead with the subject.
12. Field errors (owner, 14 Dec): on submit, every missing or invalid field turns red with its own message below it, and the page scrolls to and focuses the first one. No generic "check the information" message when a field is at fault.

## Enforcement

- ESLint `no-restricted-imports` on raw MUI `Dialog` outside `@rd/ui`; flag `fx-ring` box-shadow and `textAlign: center` in dialogs; token check that `scrim` has alpha.
- Unit tests: backdrop/Escape rejection, Aadhaar mask/toggle, label weight, meter, report column order.
- Gallery + Playwright visual states: DMT empty RMN, zero beneficiaries, Amount/Confirm, TPIN→result, close→restart, profile, reports; desktop + 390px, light + dark.
- PR checklist with the 11 rules above.

Audit sources: `~/Documents/ai-work/Rudra/ui-audit/{codex,hydrogen}-report.md` (11 Dec).
