# Parity decisions

Owner decisions on what Rudra takes from the legacy products. This file holds decisions only. Work status is in the project plan. Product rules are in the project rules §3.

- **Legacy rule (owner, 14 Dec 2026):** follow the legacy flow, steps, fields and validation. Only UI and design follow Rudra.
- **Standing rules win over legacy:** six-digit TPIN on every money submit (incoming money too), limits from server config, field errors on the field, simulated outside providers.
- A later decision replaces an earlier one. Only the later one is kept here, with its date.

## Legacy baseline (read only)

- Agent portal: `~/Documents/temp/agentportal-react`, under `modules/`. Parity was read at commit `f854cbc0e`. The local checkout may have moved on, so read old behaviour with `git show f854cbc0e:<path>`.
- The older copy inside this repo's history is the tag `legacy-final` (folder `legacy/`). Never re-add it.

## Web and shared services

### Sign-in, location and account

- SMS OTP plus six-digit PIN. No Google Authenticator for now (14 Dec 2026).
- TPIN is an alternative to the current PIN as proof on password recovery (14 Dec 2026).
- Location is required and blocks sign-in and use, on web and app (22 Dec 2026, replaces "do not block" of 14 Dec). Detail: project rules §3.
- Wanted (10 Dec 2026; no longer waits for Java since 12 Dec):
  - web portal in English and Hindi with a switcher;
  - web push security alerts;
  - T&C acceptance on first sign-in, with a stored record;
  - Mantra L1, Mantra MARC and Startek L1 devices;
  - per-service amount checks from server config.

### Dashboard, devices, support and registration

- Device Subscription status, and Dispatch to sub-agent (14 Dec 2026).
- Support tickets: choose service type, look up the transaction, keep a remarks thread (14 Dec 2026).
- Registration is one dynamic component, as legacy AirtelRegistration. The backend sends the steps, fields, OTP and biometric capture, so a new registration needs no release (14 Dec 2026). Later server-driven rules: project rules §3 (22 Dec 2026).

### Recharge, BBPS and insurance (14 Dec 2026)

- Prepaid amount comes only from the chosen plan. No free amount entry.
- OTT subscription tab in recharge.
- BBPS consent gate, and complaint raising and tracking.
- Insurance renewals have a Renew action that redirects to the partner (simulated URLs).
- Non-LIC utility payments live in `apps/bbps`. `apps/insurance` keeps LIC premium and renewals.
- The EnKash card-detail fetch is provider behaviour behind bill fetch.

### DMT (14 Dec 2026)

- One DMT flow. Core picks the partner, so no provider tabs. One TPIN per transfer.
- Split by config, as legacy. Server config says if splitting is on and the chunk amount (for example ₹5,000).
  - The confirm screen shows the chunk count and amounts. The agent confirms once.
  - The result shows each chunk: success, pending with Check status, or failed.
  - One receipt per successful chunk.
- Sender registration fields are set by server config (address, date of birth, pincode for partners that need them).
- Bank master picker next to IFSC lookup.
- Keep both **Verify & add** and **Add** (project rules §3).

### AePS (14 Dec 2026)

- Cash Deposit.
- Customer SMS OTP before cash withdrawal and Aadhaar Pay, when the server asks.
- Agent fingerprint 2FA per transaction, driven by a server flag, on top of daily 2FA.
- Amount rules (₹100 to ₹10,000, multiples per bank) from server limits.
- Mantra L1 and Startek L1 device profiles.

### UPI (14 Dec 2026)

- General merchant Dynamic QR, as legacy: ₹100 to ₹10,000, fee from config, no customer mobile, push on payment, retry.
- TPIN on Dynamic QR and on QR cash withdrawal collection.
- After an AePS failure, hand off to UPI QR as legacy.

### Network and CMS (14 Dec 2026)

- Network and credit-to-network Reversal with TPIN, with SMS OTP consent for reversal.
- Distributors see member balances.
- TPIN replaces the classic inter-network SMS OTP.
- CMS Cash Pickup/Drop: 7-digit employee ID, amount, SMS OTP, TPIN.
- CMS uses Rudra's own biller flow (look up, fetch, pay with TPIN). Core routes to the partner. No partner iframes (Airtel, FingPay) and no Zupee form.

### Bank settlement (14 Dec 2026)

- Add an account by Quick add, or by Manual add (cancelled cheque upload, pending approval).
- Account holder name input, with an OTP when the penny-drop name does not match.
- Bank picker and cascading IFSC search (state, district, branch).
- Payout asks for TPIN, not SMS OTP.
- Payout uses only the saved, verified IFSC. No edit at payout.
- The wait before a new account can receive payouts comes from server config. Default 24 hours; ops may set 0.

### Wallet top-up (credit request, 14 Dec 2026)

- A PENDING request can be edited. Amount is locked; slip, UTR and branch are editable.
- Branch name and Branch code fields.
- Remarks required, also on cancel. Slip required.
- TPIN on submit and on edit.
- Deposit date window from server config. Default 30 days.

### Card payments (PG, 14 Dec 2026)

Build these as tabs in `apps/pg` and `:agent:pg`, with the same flows and steps as legacy `pg_module` (`components_new`):

- PG payment, Settle Now: customer lookup, OTP, KYC, bank account, BIN, category, fee slabs, gateway checkout.
- PG summary, Settle Later (PG wallet). Settle account with the full destination account (Java question 99).
- Add bank account.
- DMP (sender transfer) under PG, as legacy, reusing `apps/dmt` parts where they fit.
- Vendor transfer.
- Intra FT, including the agent-entered fee.
- Inter FT (push and pull between parent and sub-agents): pick from mapped agents or search by mobile; push, pull or pull any, capped by the balances; TPIN on every submit.
- Add funds (gateway wallet top-up) and Credit request. Both are incoming money, so TPIN applies.

Skip: BBPS inside PG, school bill, FASTag, MMT wallet, IRCTC, insurance booking, fingerprint device lots.

Amount limits come from server config per category. No hard-coded input caps.

Reports are server-driven:

- A catalogue call returns the reports the agent has (id, label, filters).
- A data call returns rows of strings. Row 1 is the headers.
- The UI renders what arrives, with paging and CSV export, and adds nothing.
- The backend names any per-row action (invoice, details).

#### PG-1 legacy detail: Settle Now biller fetch and amount suggestions

Kept so it can be built without the legacy inventory. Legacy files: `components_new/modules/pgSummary/index.tsx` and `pgSummaryTxnForm/` (`PaymentDetailsForm.tsx`, `PaymentSummaryCard.tsx`). The same form serves Settle Now and Settle Later.

Credit-card biller fetch:

- "Select Bank" lists BBPS billers of category `CREDIT_CARD`, loaded when the form opens, plus "Other". The field is marked required.
- Next to it: card last 4 digits (`^\d{4}$`).
- When a listed biller, the 4 digits and a 10-digit customer mobile are all present, the bill is fetched automatically. Biller parameters: `cn` = customer mobile, `ad1` = last 4 digits. It runs again when any of the three changes.
- The fetched bill is not shown. It is sent with the gateway order request, together with the mobile and last 4 digits.

Amount suggestions:

- Limits depend on the category, and on the card brand where a brand limit exists. Legacy defaults: travel and FASTag ₹1,000 to ₹15,000; utility ₹1,000 to ₹2,00,000; education ₹10,000 to ₹1,00,000. In Rudra these come from server config.
- When the typed amount is outside the limits, up to 5 clickable chips appear, highest first. Tapping one fills the amount. Proceed stays disabled while chips show.
- Each chip is inside the limits, near the typed amount (within about ₹50 below the clamped value).
- Legacy picks these values at random and avoids round numbers. The reason is not recorded. Do not copy that part without a reason from the owner; it can look like shaping amounts to pass checks.

### Dropped or retired

- FASTag, school fees, MMT wallet, IRCTC add funds: retired (23 Dec 2026).
- DMT: Airtel AFT iframe and cross-BC limits / Paytm beneficiary fetch (14 Dec 2026).
- CMS: hosted Airtel and FingPay pages, Zupee form (14 Dec 2026).
- Fixed YesBank, MATM and IRCTC registration tabs, NYE, Axis CDM locations and bank challans (14 Dec 2026). See the open question on the last two.
- Email OTP, login-OTP on/off switch, "log out all sessions?" prompt at login, request signing in the browser.
- ₹2,000 note count on credit requests; old/new settlement screen switch.
- KYC and onboarding: merchant CRM and loan profile, bank-statement provider step, onboarding payment (23 Nov 2026).
- Indo-Nepal: not part of DMT; may be a separate service later (14 Dec 2026).

### Deferred by the owner

- Not built now (10 Dec 2026): DMT refund claim with customer OTP (also Full-KYC DMT), re-initiate a BC transfer, distributor network tools (downline ledger, commission, tax report, plan and service settings). Credit bank whitelisting was also deferred, but the app decision of 14 Dec asks for it (see below).
- Report row actions (refund, re-initiate, DMT full KYC) are skipped for launch (14 Dec 2026).

- Sub-agent management stays on the web portal only, not in the agent app (28 Dec 2026).

### Open owner questions

- Should retailers send inter-network transfers? Today the portal design allows distributors only.
- "Drop Axis CDM locations and bank challans": does this cover the CDM list and challan inside Wallet top-up > Where to deposit? The portal still has both there.
- Legacy features with no decision: statement CSV and credit/debit totals; per-transaction commission report; lien history on web; ID card, agent and Yes Bank certificates, TDS exemption letter; AePS declaration form for agents' customers with disabilities; email verification and map pin on address change.
- Are these retired too: mPOS, POS cash-out, RudraPay POS/QR, Play with Zupee?

### Open questions for the Java team

These are not yet in [CORE_CONTRACT.md](CORE_CONTRACT.md#questions-for-the-java-team):

- Does any partner need a customer OTP on a DMT transfer?
- Does any partner bank need merchant business details (ATO) during AePS daily authentication?
- Are Yes Bank or Airtel AePS registration and mATM/POS device binding still needed, and will Core send them as dynamic registration flows?

## Android agent app

Legacy app (read only): `~/Documents/gitlabs/androidcico`. The web decisions above apply to the app too. App product decisions are in [P10_AGENT_APP.md](P10_AGENT_APP.md#2-owner-decisions). Dated 14 Dec 2026 unless said.

- SIM binding flow on the simulated provider: disclosure, permissions, SIM pick, silent SMS, polling.
- Forgot and reset password, change password, change TPIN. No TPIN disable.
- Before sign-in: language switch, helpline and T&C link.
- RM Buddy (call and WhatsApp, no Jitsi) and support tickets as on web.
- Commission (My Plan) screen. Certificates under Terms & documents. Device list and revoke.
- FCM push on the simulated provider. Root or Play Integrity block.
- VPN warning only if compliance asks for it. No low-battery warning.
- LIC and insurance are skipped on the app (web only). JRI utility payments stay inside BBPS. RemitX claim is skipped.
- Receipts have Print (Android `PrintManager`) next to Share.
- Location: project rules §3 (22 Dec 2026) replaces the earlier per-service location gate.
- DMT: names and IFSC are read-only on transfer. Who may send on each network tab comes from service config, not a fixed distributor role. Restored pending transfers ask for TPIN again.
- AePS agent eKYC is one Core-driven `ekycRequired` step (biometric or OTP), not bank-specific modules. Reading the consent aloud is an optional speaker button.
- Credit bank whitelist: build it as in legacy. This is later than the 10 Dec deferral under "Deferred by the owner".
- Lien history: under settlement or reports.
- From the web portal to the app (28 Dec 2026): profile edit and IIBF certificate; report CSV, Downloads and Refunds list; device booking and re-KYC. Not sub-agents.
- Deferred on 22 Dec 2026: RM Buddy, certificates and lien history.

### Field lists for later

**Lien history** (legacy `LienHistoryFragment`, `agentLienList`; no web or BFF equivalent yet):

- Filter: from and to date.
- Columns: agent mobile, lien amount, lien reason, approval status, created on, created by, lien removal status, request ID.

**Credit bank whitelist** (legacy `creditbankwhitelist/CreditWhiteBankListActivity`, `WhiteListViewModel`):

- The agent whitelists their own source bank accounts, up to a server limit (`noOfWhiteListedAccount`).
- Fields: bank name, account holder name, account number, IFSC, document type, document image.
- Actions: add (with penny-drop), list, delete.

## Onboarding and KYC

Legacy (read only): onboarding SDK `~/Documents/gitlabs/android-mobi`, KYC portal `~/Documents/gitlabs/EPA_PORTALS/PORTALS/kycportal`. Ownership, roles and first-release scope are in the project plan. Approved step order: [p8-onboarding-flow.md](p8-onboarding-flow.md). Dated 14 Dec 2026 unless said.

### Onboarding SDK

- Keep Rudra: sign-up with agent or distributor plus an optional employee code. No FOS mobile with OTP, no "do business as" or "monthly potential".
- Keep Rudra: automatic penny-drop check. No manual RRN or ₹1 confirmation.
- eSign: in-app agreement PDF preview before eSign. No selfie after eSign.
- Follow legacy: GPS-off prompt to open location settings; bank `accountType` (Savings or Current); business `areaType` (Urban or Rural); `address.city` optional; business goods photo; business-proof subtype picker with an example photo, driven by onboarding config.
- Lending, POS device purchase, plan selection and eNach are not part of onboarding (23 Nov 2026).
- PAN card photo is taken in the documents step, not at account type.
- Rudra differences from legacy that are not gaps: field errors on the field, messages from one catalogue, English-only API, simulated providers, masked Aadhaar and account numbers, review page with Edit links.

### Onboarding SDK screens

- "Agent onboarding" is the temporary name in host, launcher and SDK (11 Dec 2026).
- The welcome says "About 10–15 minutes to apply" and shows group labels only, built from config; no item list (11 Dec 2026).
- The welcome comes before the location disclosure (11 Dec 2026).
- Which inputs and images are mandatory comes from backend config, never hardcoded in the SDK (11 Dec 2026).
- These stay optional: gender, marital status, religion, referral code, employee code, address line 2, address entry mode, GSTIN (11 Dec 2026).
- Back from a data-entry step after the first asks: "Go back? What you entered on this page and haven't continued with will be cleared. Pages you already completed stay saved."
- Back on the first step, or closing, asks: "Leave onboarding? Your progress is saved. Open onboarding again and verify the same mobile number to continue where you left off."
- No dialog on pages without input, on result or under-review screens, or while busy.
- On Continue every bad field gets a red border and its own message; scroll to and focus the first. Server `fieldErrors` map to the same fields. The generic message is only for errors no field owns.
- Keep: one task per step, thumb-reachable primary button, masked identifiers, OTP resend timer, consent and location gates, hosted-verification return, copyable support details, camera framing guide with Retake and Upload.

### KYC portal

- Case review: document thumbnails inline, and Approve stays disabled until each document has been opened.
- Quick upload, as legacy: a separate page replaces one image (employee photo, bank proof, PAN) with required remarks; audited.
- Onboarding capture and KYC review include Aadhaar photo, business goods photo and employee photo with business owner.
- Follow legacy: search by 8-digit agent code besides mobile and PAN, manager dashboard date range and officer search, officer drill-down, report filters kept on Back, clickable stat cards, case section links, T&C checkbox, Print.
- Rudra differences from legacy that are not gaps: own email and password sign-in (no Microsoft SSO), no silent profile edits, completed cases read only, manager-only CSV export, PAN lookup, required reason on reassign, cursor paging, no merchant CRM or loan profile.
- Legacy approval and rejection rules added on 24 Dec 2026 (remark per document, editable reasons, changed-item marks) are in [SALES.md](SALES.md) section 8.

### Back office screens

- One sidebar shell for admin and KYC web. The owner's test was "only if the top bar cannot work": 11 destinations across 5 roles did not fit at 1024 px.
- Detail drawer for credit requests and complaints.
- Staff names instead of actor UUIDs.
- Environment badge in non-production builds only.
- Back-office colours use theme tokens only ([theme palettes](THEME_PALETTES.md)).

### Open owner questions

- Keep or drop these legacy items: SMS OTP auto-read, call-center OTP mode, date and location watermark on photos, voice-to-text for the shop address.
- Does agent CRM need more fields (email, date of birth, onboarding date)?
