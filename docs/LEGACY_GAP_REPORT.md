# Legacy portal vs v2: what changed and what is missing

9 December 2026. Compares every legacy agent-portal module (git tag `legacy-final`, folder `legacy/`) with the v2 code on `v2/plan` (`2b5b9463`). Five read-only research passes (Hydrogen medium) opened the legacy screens, services and validation files and searched v2 for each feature. The important "missing" claims were then re-checked by hand against the v2 code and the owner decisions in `docs/archive/`. Raw per-module notes, with a table row per feature and file paths: `~/Documents/ai-work/Rudra/hydrogen/legacy-gap/report-*.md` (local only).

## How to read this

| Word        | Meaning                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| **Same**    | v2 has it and it works the same way for the agent.                                                           |
| **Changed** | v2 has it, but it looks or works differently (fields, steps, limits, where it lives).                        |
| **Moved**   | It exists, but in another place: another v2 app, the back office (`admin/`), the KYC portal, or Core (Java). |
| **Missing** | Not in v2 and no owner decision removed it. **These need a decision: build, give to Core, or drop.**         |
| **Dropped** | Left out on purpose by a recorded owner decision (the decision is named).                                    |

Priority on missing items: **High** = money, compliance or something agents do every day. **Medium** = useful, often used, or prevents avoidable failures. **Low** = convenience or marketing.

"Core" means the Java team's system. Many legacy features were partner-specific (Airtel, Fino, Yes Bank, FingPay, Zupee, EnKash). v2 hides partners behind one Core contract, so some gaps are really Core questions, not portal work.

## The big picture

| Area (legacy module)                                                              | v2 home                              | Same | Changed | Moved | Missing | Dropped |
| --------------------------------------------------------------------------------- | ------------------------------------ | ---: | ------: | ----: | ------: | ------: |
| Sign-in and portal frame (`login_module`)                                         | `apps/shell`, BFF auth               |    2 |      12 |     1 |       8 |       4 |
| Shared code (`shared/`)                                                           | `packages/*`                         |    1 |       9 |     1 |       1 |       1 |
| Home, reports, profile, network (`dashboard_module`)                              | `apps/dashboard`, `packages/history` |    7 |      18 |     3 |      12 |       1 |
| AePS (`aeps_module`, `newAeps_module`, `aeps_aadhar_pay`)                         | `apps/aeps`                          |    6 |      18 |     3 |       8 |       1 |
| Money transfer (`bc2_module`)                                                     | `apps/dmt`                           |    6 |       9 |     1 |       4 |       1 |
| Load wallet (`cr_module`)                                                         | `apps/credit`, back office           |    1 |      10 |     2 |       2 |       4 |
| Recharge (`recharge_module`)                                                      | `apps/recharge`                      |    1 |       7 |     1 |       2 |       1 |
| Bill payments (`new_bbps_module`, `enkash_module`)                                | `apps/bbps`                          |    2 |       7 |     1 |       2 |       2 |
| Settlement (`bank_stlmnt_module`)                                                 | `apps/settlement`                    |    1 |       9 |     1 |       2 |       3 |
| Cash collection (`cc_module`)                                                     | `apps/cms`                           |    1 |       6 |     1 |       1 |       4 |
| Credit to network, inter-network transfer (`credit2Network_module`, `s2s_module`) | `apps/network`                       |    1 |       8 |     2 |       4 |       0 |
| Insurance renewals, LIC (`insurance_renewal_module`, `lic_jri_module`)            | `apps/insurance`                     |    3 |       7 |     1 |       1 |       0 |
| Card payments (`pg_module`)                                                       | `apps/pg`                            |    3 |       3 |     2 |       4 |       0 |
| UPI QR cash withdrawal (`upi_qr_module`)                                          | `apps/upi`                           |    4 |       5 |     0 |       2 |       0 |

Counts are rows in the research tables (one row = one screen, action or rule), so they show the shape, not exact effort. In short: **every legacy service has a v2 home**. Most differences are deliberate redesigns (one Reports page, six-digit TPIN on every money submit, stepper forms, quotes before paying). The real gaps are mainly **money-recovery actions** (refund claims, re-initiation, fund reversal), **distributor tools**, **regional languages** and a few **compliance or device items** that Core and the owner need to settle.

## Top gaps to decide first

Sorted by priority. "Who" suggests where the work sits once the owner decides.

| #   | Gap                                                                                                                                                                                                                                                                                                                                                                 | Legacy place                                                                   | Priority                     | Who                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------- | -------------------------------------- |
| 1   | **DMT refund claim with customer OTP.** The v2 Refunds page only lists refunds and links to the transaction. Legacy let the agent claim the refund of a failed transfer by entering the customer's OTP (also for Full-KYC DMT).                                                                                                                                     | `dashboard_module` `features/refunds/RefundScreens.tsx`, `RefundChallenge.tsx` | High                         | Core contract + BFF + `apps/dashboard` |
| 2   | **Re-initiate a failed or pending BC transfer** (remarks + TPIN).                                                                                                                                                                                                                                                                                                   | `dashboard_module` `features/refunds/ReinitiationForm.tsx`                     | High                         | Core + BFF + UI                        |
| 3   | **Distributor network tools.** Downline list with balances, a downline agent's ledger, commission, TDS report, network usage, network credit summary, and setting a downline agent's plan and services. v2 `/subagents` covers FOS sub-agents only.                                                                                                                 | `dashboard_module` `myNetwork/*`, `networkUsage/*`, `creditReport/*`           | High for distributors        | Owner scope, then Core + UI            |
| 4   | **Reverse a network credit** (pull back money from a consenting agent). v2 has consent and sending but no reversal anywhere (UI, BFF, Core contract).                                                                                                                                                                                                               | `credit2Network_module` `NetworkCreditTable.tsx`, `c2nModal.tsx`               | High                         | Core + BFF + `apps/network`            |
| 5   | **Regional languages.** Legacy had English, Hindi, Tamil, Telugu, Malayalam and Kannada with a switcher. The v2 web portal is English only (`useLanguage` is fixed to `"en"` in `packages/platform/src/index.tsx`; no Hindi text in any web app). The Android SDK has English and Hindi.                                                                            | `login_module` `LoginHeader.tsx`, `shared/utils/portalLanguages.ts`            | High (daily use)             | Owner: which languages; then UI        |
| 6   | **Fingerprint device support: Mantra L1, Mantra MARC and Startek L1.** v2's device matcher has no Mantra L1/MARC entry and explicitly skips Startek L1 (`packages/platform/src/biometric/registry.ts`). Legacy `newAeps_module` handled all three. L1 devices are the current UIDAI standard, so agents with them may get "device not found". No decision recorded. | `newAeps_module` `utils/autoDetectdevice.ts`                                   | High (verify on a device)    | Portal (`@rd/platform`)                |
| 7   | **Customer OTP on DMT transfer.** Legacy asked for the customer's OTP and the agent's TPIN before a transfer (Airtel path). v2 asks for the agent's TPIN only.                                                                                                                                                                                                      | `bc2_module` `TPinModalContent.tsx`, `confirmOtp.tsx`                          | High if a partner needs it   | Core / Java question                   |
| 8   | **AePS location (latitude/longitude).** Legacy sent the agent's location with AePS authentication and transactions. v2 AePS sends none. Location exists in v2 only for onboarding. NPCI/partners usually expect it.                                                                                                                                                 | `aeps_module` `authorization/authorization.ts`                                 | High (compliance)            | Java question, then UI + BFF           |
| 9   | **BBPS agent consent gate.** Legacy blocked BBPS until the agent accepted a consent (`consentStatus` / `submitConsent`). Not in v2.                                                                                                                                                                                                                                 | `new_bbps_module` `shared/ConsentDialog.tsx`                                   | High if Core needs it        | Java question                          |
| 10  | **Credit bank whitelisting.** Legacy let agents register the bank accounts they deposit from. Not in v2.                                                                                                                                                                                                                                                            | `dashboard_module` `creditBanks/whitelist/*`                                   | High (reconciliation)        | Owner + Core                           |
| 11  | **Bank / device registration.** Yes Bank AePS onboarding, Airtel AePS registration (OTP + fingerprint) and mATM/POS device binding (Bluetooth MAC, serial/IMEI). Not in v2; the P6 gap list mapped `registration` into agent KYC but these partner steps were not built.                                                                                            | `dashboard_module` `features/registration/*`                                   | High if those rails are used | Core (partner) + UI                    |
| 12  | **Web push security alerts.** The BFF can send push alerts (new device, lockout, TPIN change) to registered tokens, but no web app registers a token, so web agents get none.                                                                                                                                                                                       | `login_module` `usePushNotifications.tsx`                                      | Medium–High                  | Owner (web push wanted?), then shell   |
| 13  | **Lien history.** v2 shows only the current hold amount. Legacy listed each lien with amount, reason, date and release status.                                                                                                                                                                                                                                      | `dashboard_module` `lienAmount/lienHistoryTable.tsx`                           | Medium                       | Core + UI                              |
| 14  | **Statement CSV export and credit/debit totals.** The v2 Statement page pages through entries but has no CSV export, no CR/DR totals and no text search. Reports have CSV; the statement does not.                                                                                                                                                                  | `dashboard_module` `transactionLedgerReportComponent.tsx`                      | Medium                       | BFF + UI                               |
| 15  | **Per-transaction commission report and CSV.** v2 shows earnings per service in total. Legacy had 13 per-service fee/commission reports, row by row, with CSV (useful for tax).                                                                                                                                                                                     | `dashboard_module` `comissionsEarned/index.tsx`                                | Medium                       | Core + UI                              |
| 16  | **Service-specific amount checks before capture or pay.** AePS: ₹100–₹10,000, multiples of ₹50 (₹100 for Bank of Baroda). Postpaid: min ₹100. DTH: ₹50–₹9,999 (₹150 for some operators). v2 accepts any amount and leaves it to Core, so in AePS a customer's fingerprint can be taken for an amount the bank will reject.                                          | `aeps_module` `utils/Validation.ts`, `recharge_module` `utils/validation.js`   | Medium                       | Core sends limits; UI checks them      |
| 17  | **DTH customer info** (name, balance, current plan, next recharge date) before paying.                                                                                                                                                                                                                                                                              | `recharge_module` `dthRecharge/Customer.tsx`                                   | Medium                       | Core + UI                              |
| 18  | **IFSC finder by bank → state → district → branch** (settlement; DMT also lost its bank picker). v2 needs the exact 11-character IFSC.                                                                                                                                                                                                                              | `bank_stlmnt_module` `ifscLookup/index.tsx`, `bc2_module` `addBeneficiary.tsx` | Medium                       | BFF + UI                               |
| 19  | **AePS cash-withdrawal customer OTP** and **merchant business details (ATO) during daily authentication**, needed by some partner banks.                                                                                                                                                                                                                            | `newAeps_module` `CashWithdrawalOtpDialog.tsx`, `BusinessDetailsForm.tsx`      | Medium (partner-dependent)   | Java question                          |
| 20  | **Card payments: agent markup %** and **third-party customer settlement** (customer search + OTP + DigiLocker KYC before adding their bank).                                                                                                                                                                                                                        | `pg_module` `pgSummary/index.tsx`, `pgmodule/*`                                | Medium                       | Owner scope                            |

## Changes every agent will notice

These are deliberate and decided, but agents moving from legacy will see them on day one. Worth putting in release notes or training.

- **TPIN is six digits and asked on every money submit**, including retries. Legacy TPIN was four digits and could be switched off. AePS now asks for TPIN on every transaction, including balance enquiry and mini statement, which never asked before (decision: "TPIN per transaction", P4). Changing TPIN starts a short money cooldown.
- **Sign-in:** password must be 12–128 characters (legacy 8–20). Captcha is a small sum instead of an image. No Google Authenticator. No option to turn the login OTP off. First sign-in forces password change, PIN and TPIN setup.
- **Password and PIN recovery ask for more proof:** forgot-password needs the current PIN plus PAN or date of birth. Forgot-PIN needs OTP plus TPIN, PAN or date of birth (legacy: OTP only).
- **One Reports page for all services** (pick service, date range up to 31 days, status, search, CSV, Invoice on each row) replaces the many per-module history tabs. Each service keeps a **Today** tab.
- **Receipts** open in a dialog with Print and WhatsApp share. There is no PDF download.
- **Quotes before paying:** DMT, BBPS, settlement, network, UPI, card and LIC payments show the fee first. The quote expires after about 5 minutes and then needs **Get new fee**.
- **Home** has a wallet card, today's figures, a 7-day chart, favourite services and recent transactions. The bottom scrolling notice bar became a notifications bell. The six legacy tiles (loading, usage, lien, etc.) are gone.
- **Theme:** only Light / Dark / System. The legacy colour and layout customiser is gone.
- **Re-KYC** no longer blocks the dashboard with "download the app". A banner links to in-browser KYC.
- **New in v2 (legacy did not have):** active sessions and "log out everywhere", support tickets, a notifications bell with read state, a 10-minute pause on a DMT beneficiary after a pending transfer, settlement 3-account limit with a 24-hour wait for new accounts and a ₹10 lakh daily payout cap, UPI late-payment outcomes, server-driven UPI limits.

---

## Module by module

### 1. Sign-in and portal frame (`login_module`) → `apps/shell`, BFF auth

Legacy: the old host app. Login page, OTP/PIN second step, password and PIN recovery, session-expired page, theme tray, push notifications, legal and FAQ pages.

**Same:** retry of a single failed service app without signing out; logout.

**Changed**

- Address style `#/login` → `/login`, `/2fa`, `/recover/password`, `/recover/pin`, `/setup`.
- Login form: same 10-digit mobile rule and password eye. v2 blocks browser autofill.
- Captcha: image (5 characters) → arithmetic sum, auto-refreshed before it expires (5 minutes).
- Device identity: browser canvas/WebGL fingerprint → optional device ID + browser summary.
- Password sent over HTTPS and hashed on the server (argon2id) instead of hashed six times in the browser.
- SMS OTP: six boxes, resend timer, 3 sends, 3 tries per OTP, 6 wrong per flow; the half-signed-in session ends at the limit.
- After sign-in, `/portal/auth/v1/me` and `/portal/dashboard/v1/home` replace `nodeHeader` and `getMerchantStatus`.
- Forgot password and forgot PIN: three-step forms that ask for more proof (see "Changes every agent will notice").
- Session expired: back to `/login` with a notice (expired, logged out, OTP limit, timeout) instead of a separate page.
- Theme tray (colours, brand, layout, accessibility, import/export) → Light/Dark/System switch.
- Legal: Terms and Grievance are now `/legal/terms`, `/legal/grievance`, `/legal/privacy` pages, English only. The legacy Hindi grievance text, terms language switch and grievance print button are gone. Education terms page not ported.
- Login header with phone number, email and social links → brand panel + support footer.

**Moved:** FAQ is now inside `/support`, which needs sign-in (legacy FAQ was public from the login page).

**Missing**

- Language switcher (six languages) — **High**, see top gap 5.
- Web push registration and in-app push toast — **Medium–High**, top gap 12.
- Public FAQ before sign-in — Low.
- Login footer KYC Policy PDF, Login Help PDF, Cancellation/Refund, About Us, Contact Us links — Low.
- Live AePS success rate and "top failing bank" on the login page — Low.
- Login banner carousel and Play Store QR — Low.
- Co-branded login addresses `/edu-login`, `/fn-login`, and the `?emailStatus=` email-verified message — Low (only if those links are still in use).
- Block of browser developer tools and right-click — Low (easy to bypass; little real security).

**Dropped (decided):** location on sign-in; "already logged in elsewhere, log out all?" prompt (replaced by sessions page, P6-B); Google Authenticator (P0–P3 item 28); email OTP.

### 2. Shared code (`shared/`) → `packages/*`

**Same:** amount in Indian words (`@rd/ui`).

**Changed:** HTTP client (cookies, CSRF, request ID, retry-after instead of tokens in local storage); session check by `/portal/auth/v1/me`; device fingerprint replaced; double-submit guard replaced by idempotency keys; input masks replaced by dedicated fields and zod rules; SweetAlert replaced by the result dialog with the support strip; tokens and theme in `packages/tokens` (Bootstrap/Tailwind shims gone); error text from the BFF message catalogue.

**Moved:** RD device port scan (11100–11120) into `@rd/platform` biometric; browser location helper only used by onboarding.

**Missing:** language list, selector and i18n setup — **High** (same as top gap 5).

**Dropped:** browser-side AES/HMAC request signing (no longer needed with TLS, HttpOnly cookies and server-side checks).

### 3. Home, reports, profile and network (`dashboard_module`) → `apps/dashboard`, `packages/history`, `apps/shell`

Legacy: the biggest module (29 entry points). Home, top menu, notice bar, every report, refunds, profile and security, KYC, FOS, distributor network, device booking, credit bank directory, settlement accounts and partner registrations.

**Same:** success/pending/failed counts on reports; invoice on each report row; print profile; IIBF certificate upload, preview, download; change password; change PIN; terms and referral terms; referral code and referred agents; downloads centre; commission plan.

**Changed**

- Home tiles, service launcher (favourites and most-used first), success-rate card (all services, no AePS "top failing bank"), banners (text in notices and the bell instead of an image carousel), recent transactions panel (new).
- Top menu → top bar with Services menu, search, wallet, bell, account menu; mobile bottom bar.
- Forced T&C pop-up on entry → Terms page under Profile, **no blocking acceptance** (check whether acceptance must still be recorded).
- Forced email verification and address update with Google Map pin → plain edit form with pincode lookup; no verification link, no map.
- Re-KYC block → banner plus in-browser KYC.
- Location prompt on dashboard load → not asked.
- Reports: dynamic sidebar → one page for 11 services; search by mobile/account → reference search per service (31-day window); CSV now from the server (row cap, 31 days).
- Statement: cursor pages, date presets, sort; **no CSV, no CR/DR totals, no search** (top gap 14).
- Commission: 13 per-service row-by-row reports → totals per service plus the plan (top gap 15). Daily/monthly commission tabs → date range.
- Profile details: read-only list → summary with agent code plus edit form.
- TPIN: 4 digits and optional → 6 digits, always.
- Login history → Security page with active sessions and "log out everywhere".
- FOS management → `/subagents` with search, status filter, create, detail, active toggle and per-service permissions (TPIN-protected).
- Partner KYC list and agent eKYC (ICICI-specific, 4 consents) → `/kyc` with Aadhaar OTP + fingerprint and a full record view.
- Device booking → `/devices` with catalogue, deposit, subscription, GST and order tracking.

**Moved:** credit deposit banks, challans and Axis cash-deposit machine locations → `apps/credit`; settlement accounts → `apps/settlement`; credit request → `apps/credit`.

**Missing**

- DMT refund claim with OTP and Full-KYC DMT refund — **High** (top gap 1).
- Re-initiate BC transfer — **High** (top gap 2).
- Distributor network: My Network, network details, plan configuration, service settings, network usage report, distributor credit report (network transfer, lien, network balance, network credit summary, tax report, account summary) — **High for distributors** (top gap 3).
- Credit bank whitelisting — **High** (top gap 10).
- Yes Bank AePS, Airtel AePS and mATM/POS device registration — **High if used** (top gap 11).
- Lien history — Medium (top gap 13).
- Statement CSV and totals — Medium (top gap 14).
- Per-transaction commission report and CSV — Medium (top gap 15).
- Credit master reports not in v2: MIS CR/DR, account summary, commission summary, pull from network — Medium.
- Insurance renewal due-count badge on the home tile — Medium.
- AePS "top failing bank" on home — Medium.
- Printable AePS declaration for customers with visual or hearing disability (`aepsChallan`) and the profile form upload — Medium (accessibility/regulatory).
- CSP onboarding form PDF download — Low (could become an admin-managed download).
- Email verification link and map pin for address — Low.
- Report types: POS cash-out, RudraPay POS/QR, cash-out summary, device sale and device service GST invoices — Low (check which products still exist).
- Distributor bulk device dispatch allocation — Low.
- Aadhaar seeding help pop-up, Airtel registration pop-up — Low.
- Indo-Nepal and mPOS report tabs — Low (products not in v2).

**Dropped:** login-OTP on/off switch (P0–P3).

**Unsure:** "Play with Zupee" tile (partner product, not in v2); whether Core needs an explicit T&C acceptance record.

### 4. AePS (`aeps_module`, `newAeps_module`, `aeps_aadhar_pay`) → `apps/aeps`

Legacy had three versions: the classic one (many partner banks with their own 2FA, manual device dropdown, cash deposit), the newer multi-bank one (bank tabs with live status, automatic device detection, withdrawal OTP, merchant details form) and an Aadhaar Pay copy of the newer one. **v2 follows the newer one's automatic device detection and gives one simple flow**: one daily agent authentication (valid until midnight IST), four tabs (cash withdrawal, balance enquiry, mini statement, Aadhaar Pay) plus Today; Core picks the partner bank.

**Same:** withdrawal, balance enquiry, mini statement (date, narration, credit/debit, amount), Aadhaar Pay; automatic device detection on ports 11100–11120.

**Changed**

- Tabs fixed instead of loaded from the server; default tab is withdrawal (the Aadhaar Pay app opened on Aadhaar Pay).
- One-time agent consent → checkbox in the daily authentication.
- Daily authentication: one for all partners; the agent does not type their Aadhaar.
- Customer: 12-digit Aadhaar only (**no 16-digit VID**); mobile check in the form is looser (any 10 digits) but the server enforces the normal rule.
- Bank list: searchable, recent 5 first.
- Amount: any positive amount in the form (see top gap 16).
- TPIN now on every AePS transaction, including balance enquiry and mini statement.
- Two steps: customer details and consent → customer fingerprint → TPIN → result.
- Device status shown inside the capture panel, not in the header; iris devices are blocked with a clear message.
- RD driver download tab → one link to the UIDAI device guide.
- Receipt in the shared dialog; Aadhaar never shown or stored. Today list without the total-amount footer.
- Multi-bank tabs with live up/down colours and the "bank down" pop-up → gone (Core routes).

**Moved:** history → Reports; Aadhaar Pay settlement account → `apps/settlement`; AePS QR → `apps/upi`.

**Missing**

- Mantra L1, Mantra MARC, Startek L1 devices — **High** (top gap 6).
- Location on AePS — **High, compliance** (top gap 8).
- Client amount limits and Bank of Baroda multiple rule — Medium (top gap 16).
- Cash withdrawal customer OTP; merchant business details (ATO) in daily auth — Medium, partner-dependent (top gap 19).
- AePS cash deposit history and slip (with cash deposit, see Dropped).
- VID (16-digit virtual ID) for customers — Medium.
- Customer name field — Low.
- Consent read aloud (text-to-speech) and Hindi consent text — Low (helps customers who cannot read).
- Quick amount chips — Low.
- Vendor driver downloads — Low.
- NPCI error code list — Low (legacy had it but did not show it).

**Dropped:** AePS cash deposit (first release covers withdrawal, balance, mini statement and Aadhaar Pay only — owner, 19 Nov, P4 AePS decisions).

### 5. Money transfer (`bc2_module`) → `apps/dmt`

Legacy: sender lookup and registration, sender Aadhaar e-KYC, beneficiaries, IMPS/NEFT transfer with fee, customer OTP and TPIN, receipts; plus per-partner limits (Airtel, Fino, Jio), Full-KYC DMT and Airtel AFT.

**Same:** sender lookup by mobile; sender e-KYC by Aadhaar OTP or fingerprint; beneficiary list with search, paging and verified badge; **Verify & add** and **Add**; verify an existing beneficiary (penny drop); delete beneficiary; amount with quick chips, amount in words, IMPS/NEFT; agent TPIN on each transfer.

**Changed**

- Sender registration: first/last name, address, pincode, date of birth, gender → name only + OTP.
- One monthly limit from Core shown as a meter ("used / this transfer / left after") instead of per-partner limit bars.
- Fee: live quote with expiry and **Get new fee**.
- Add beneficiary: bank-name picker + nickname → IFSC lookup fills bank and branch.
- Four-step flow (sender → beneficiary → amount → confirm) with a side panel; recent transfers to the chosen beneficiary.
- Receipt dialog with print and WhatsApp; no PDF.
- New: 10-minute pause on a beneficiary after a pending transfer.

**Moved:** history → Reports; refund list → `/refunds`.

**Missing**

- Customer OTP on transfer — **High if a partner requires it** (top gap 7).
- Bank-name picker / IFSC finder when adding a beneficiary — Medium (top gap 18).
- Airtel AFT (hosted page) — Medium, needs a partner contract.
- BC limit tab (per-partner limits, sender pre-validation) — Low if Core unifies partners.
- Full-KYC DMT (Fino) as its own flow — unsure; likely covered by v2 e-KYC, confirm with Java.

**Dropped:** pincode lookup in sender registration (simplified registration, P4).

### 6. Load wallet (`cr_module`) → `apps/credit`, back office

**Same:** cancel a pending request.

**Changed:** two tabs (New request, Today) and a three-step form; company accounts as cards with last four digits, IFSC and copy buttons; modes NEFT/RTGS/IMPS/cash per account; amount limits from the server (default ₹100–₹5,00,000); deposit date only within the last 30 days; UTR 6–22 letters/digits and no duplicates per account; slip PNG/JPEG/**PDF** up to 1 MiB checked by file content; remarks optional (max 140); idempotent submit with live status; history → Today + Reports.

**Moved:** approval and rejection → back office (`admin/`); deposit bank directory and challans (from dashboard) → `apps/credit`.

**Missing**

- Net banking as a payment mode — Low (check if operations still accept it).
- Wallet ledger with available / lien / operative balance — Medium (same as lien history and statement gaps).

**Dropped (P4 item 27):** ₹2,000 note count; typed branch name and code (optional branch text for cash only); editing a pending request (cancel and submit again); client IP, login ID and parent mobile in the request.

### 7. Recharge (`recharge_module`) → `apps/recharge`

**Same:** prepaid mobile with operator and circle detection (agent can override).

**Changed:** tabs prepaid / postpaid / DTH + Today; plans in a searchable dialog (plan only fills the amount); amounts ₹0.01–₹10,00,000 with paise for all kinds; DTH subscriber ID 6–16 letters/digits; three-step form with six-digit TPIN; balance shown before paying, checked by Core; shared receipt; history → Today + Reports.

**Missing**

- DTH customer info (name, balance, plan, next recharge date) — Medium (top gap 17).
- Postpaid and DTH operator amount limits — Medium (top gap 16).

**Dropped:** OTT subscriptions (first release is prepaid, postpaid and DTH — P4).

### 8. Bill payments (`new_bbps_module`, `enkash_module`) → `apps/bbps`

The two legacy BBPS modules (own BBPS and EnKash) are one app in v2; Core picks the provider.

**Same:** dynamic biller fields with length and pattern checks; bill fetch (name, bill number, dates, amount).

**Changed:** category cards; biller search with paging; amount rule per biller (exact / partial / any) checked in the form and the BFF; fee quote with expiry before paying; payer details when the quote asks for them (pincode → post office, date of birth, gender, ID); review step and six-digit TPIN; history → Today + Reports.

**Missing**

- Agent BBPS consent gate — **High if Core requires it** (top gap 9).
- EnKash credit-card holder auto-fill (name and email) — Low.

**Dropped / deferred:** BBPS complaints (raise with NPCI reason codes, track status) — "no complaints yet" for the first release (P4). General support tickets exist, but **BBPS rules expect transaction and service complaints, so plan this before go-live** — Medium.

### 9. Settlement (`bank_stlmnt_module`) → `apps/settlement`

**Same:** fee slabs (IMPS ₹6 up to ₹25,000, ₹10 above; NEFT ₹3; plus 18% GST).

**Changed:** active and deleted (last 90 days) accounts with full number; at most **3 active accounts**; add by IFSC + account → fee + TPIN penny drop → confirm bank-returned name; **24-hour wait** before a new account can receive payouts; account number 9–18 digits only, strict IFSC pattern; delete needs TPIN; payout uses wallet available balance; IMPS up to ₹5 lakh, NEFT up to ₹10 lakh, min ₹100, **₹10 lakh per day**; fee quote with expiry; result dialog with live status; history → Today + Reports.

**Missing**

- IFSC finder by bank, state, district, branch — Medium (top gap 18).
- Account numbers shorter than 9 digits or with letters (some co-operative and rural banks) — Low; confirm with operations.

**Dropped (P4.10):** old/new screen switch (`newpayout`); manual passbook/cheque upload with back-office approval (penny drop only); cash-out settlement fee pop-ups of the old screen.

### 10. Cash collection (`cc_module`) → `apps/cms`

Legacy had four partner flows: Airtel (hosted page), Cash Pickup/Drop (employee ID + OTP), FingPay (hosted page) and Zupee (mobile + amount + TPIN). v2 has one native flow: pick biller → fields → fetch → fee quote → six-digit TPIN.

**Same:** receipt with print and WhatsApp.

**Changed:** whole app gated by the `cms` service instead of per-tab flags; field checks per biller; fixed or range amount; locked retry with the same request on an uncertain result; balance and "after this payment" shown; history → Today + Reports.

**Dropped (P6, 22 Nov — need partner contracts):** Airtel hosted CMS, FingPay hosted CMS, Cash Pickup/Drop employee lookup and OTP.

### 11. Credit to network and inter-network transfer (`credit2Network_module`, `s2s_module`) → `apps/network`

**Same:** receipt with print and WhatsApp.

**Changed:** recipient picker (name, mobile, consent) instead of a table; three-step send with fee quote, optional remarks (max 140, legacy required them), six-digit TPIN; lookup by mobile or agent ID; amounts with paise from ₹1; the second OTP after TPIN (inter-network) is gone; today's list with direction filter, longer ranges and CSV in Reports; **only distributors can send** — retailers see received credits only.

**Moved:** consent → Profile (`NetworkConsent`); CSV → Reports.

**Missing**

- Reverse a network credit — **High** (top gap 4).
- Each downline agent's live balance in the list — Medium.
- Retailer-to-retailer sending — **High if retailers used it**; v2 allows distributors only. Owner to confirm.
- Ready list of own network agents on the inter-network tab — Low.

### 12. Insurance renewals and LIC (`insurance_renewal_module`, `lic_jri_module`) → `apps/insurance`

**Same:** renewals table (policy, holder, product, due date, premium, status) with "last updated"; LIC receipt with print and WhatsApp.

**Changed:** renewals search runs on the server, new status filter (due, overdue, renewed), 25 per page with next/previous; LIC policy lookup with a date picker instead of DD/MM/YYYY text; LIC fetch → review → fee quote → six-digit TPIN with idempotent retry; history → Today + Reports.

**Moved:** the non-LIC utility categories that lived in the JRI module (electricity etc.) → `apps/bbps`.

**Missing:** product icons per row — Low. (Home tile due-count badge is listed under dashboard.)

### 13. Card payments (`pg_module`) → `apps/pg`

Legacy `pg_module` mixed many things: customer KYC and accounts, card/net-banking collection, a 9-tab ledger, and shortcuts to BBPS, FASTag, school fees, MMT, a device store, credit request and add funds. v2 `apps/pg` does card and net-banking collection, PG settlement accounts and PG reports only.

**Same:** card BIN lookup; activate/deactivate settlement account (now with TPIN); return from the hosted page with status polling and receipt.

**Changed:** three steps (method + BIN → amount + destination wallet or bank → quote + TPIN → hosted page); only the BIN is typed, the customer enters the card on the gateway page; add account by holder name, account number, IFSC and OTP.

**Moved:** BBPS, credit request, device store and the other reports → their own v2 apps.

**Missing**

- Agent markup % on top of the gateway fee — Medium (top gap 20).
- Third-party customer search + OTP + DigiLocker KYC before adding their settlement account — Medium (top gap 20; v2 settles to the agent only).
- Lien amount and daily/monthly PG figures — Low.
- Ecollect report and inter-FT (pull) report — Low.
- FASTag, school fee, MMT wallet, IRCTC add funds — not found anywhere in v2; owner confirmed 23 Dec 2026: retired, not required.

### 14. UPI QR cash withdrawal (`upi_qr_module`) → `apps/upi`

**Same:** customer mobile rule; quick amount chips (now from the server and disabled above the daily remaining); today's history with status filter; print receipt.

**Changed:** blocking one-time Hindi/English consent → consent checkbox on each withdrawal; limits, step, daily cap and QR validity from the server (legacy fixed ₹100–₹5,000 in hundreds); fee and commission quote before the QR; QR countdown with a 60-second grace, new "late refunded / late credited" results and **Check again**; cancel QR has no confirm step; how-it-works as side rules.

**Missing**

- ~~WhatsApp share on the UPI receipt~~ — done 10 Dec 2026.
- Supported UPI apps list — Low.

---

## KYC portal and Android onboarding (legacy outside this repository)

These were rebuilt from separate legacy codebases (P7/P8). Their parity inventories are KYC portal and onboarding SDK; owner decisions are in P7_KYC_ONBOARDING.md.

- **Same:** officer and manager roles, case flow pending → assigned → approved or rejected, manager reassign, document review, reports with CSV; SDK steps PAN, Aadhaar OTP, address, declarations, business, selfie with shop, bank with penny drop and name-mismatch consent, eSign, status.
- **Changed:** KYC portal is its own app on the back-office API; no send-back (corrections via a new re-KYC case); completed cases are read-only; CSV is manager-only, no Aadhaar/PAN numbers, 7-day range; SDK is Kotlin + Compose with server-driven forms (onboarding config edited in admin web); legacy host-app launch extras still accepted.
- **Dropped (owner, 23 Nov):** merchant CRM and loan profile; bank-statement provider step; onboarding payment.

## Questions to take to the owner and the Java team

1. Which missing **High** items go into the next build: refund claim with OTP, BC re-initiation, network credit reversal, distributor network tools, credit bank whitelisting?
2. Which **languages** for the web portal (legacy had six; v2 web has English only), and does the BFF message catalogue need the same set?
3. Do partners still require **customer OTP on DMT transfer**, **customer OTP on AePS withdrawal**, **merchant ATO details**, **BBPS agent consent** and **location on AePS**? (Add to the Java question list next to item 36.)
4. Are **Yes Bank / Airtel AePS registration** and **mATM/POS device binding** still in use?
5. Should **retailers** be able to send inter-network transfers, or distributors only?
6. Is **web push** wanted for security alerts, or only SMS and the Android app?
7. Which legacy products are retired for good: OTT, FASTag, school fees, MMT/IRCTC wallet, Indo-Nepal, mPOS, POS cash-out, RudraPay POS/QR, Play with Zupee, Airtel AFT?
8. Must the agent **accept T&C** on first sign-in with a stored record (legacy blocked the dashboard until accepted)?
9. Plan **BBPS complaints** (NPCI reason codes) before go-live?

_Correction (10 Dec 2026): credit, CMS and network forms already show the amount in words (`PaymentAmountField` in `@rd/ui`); those "Missing" rows were wrong and are removed._
