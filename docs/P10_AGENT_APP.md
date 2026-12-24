# P10 Android agent app

Planned 12 Dec 2026; runs in parallel with the V2 work queue and P9 on separate files (owner approved). This document is the single brief for the phase: Opus plans, reviews and commits; Hydrogen medium builds most of the UI; Codex 6.2-sol takes auth, tokens, money submit, code generation and migrations (§7).

**Status (14 Dec 2026)**

- Done: A0 scaffold (`164b03f0`); A1 BFF app sign-in (`897a04cc`, migration 0047, full BFF suite 1074 green); A2 Kotlin client generator (`scripts/gen-app-client.mjs`, `pnpm app:check` in `verify:v2`); A3 session, device keys, money pipeline (`4f459c19`); A4 wrapper sign-in, binding, PIN, biometric, frame (`486af661`, `96d9e631`, `2e6e1865`); A5 dashboard; A6 recharge and BBPS (`0415cc2c`, `0f2707c7`); A7 credit, UPI, settlement, network (`b5a29184`, `b07c0e38`); A9 DMT, CMS, PG (`f681cfa7`, `301bd738`; PG hosted page in an HTTPS-only WebView that closes on `/pg/return`); A11a settlement account delete with TPIN (`f79575e2`); A11b Profile biometric switch (`1d218178`); admin device view/revoke (`51805684`). All 11 domains are mounted on `/app`.
- Next: A-M1 re-run on the phone (Hydrogen `d88ae146`, paused 14 Dec; first run 12 Dec found the debug TLS trust and missing admin revoke, both fixed), then A11 hardening.
- Blocked: A8 (inbound-SMS provider), A10 AePS (P9 WP18 `:biometric`), FCM registration (Firebase project and `google-services.json`, §9 question 3).
- Known gaps: `AgentHost.call` cannot read 204 bodies (DMT beneficiary delete uses `host.transport`); generated models miss 201 bodies (register sender, add beneficiary); `appProblem()` and `PendingMoneyStore.save` are internal; PG quote/session requests are `JsonElement` (OpenAPI `oneOf`); `SessionState.Active` has no masked mobile. Kit: `KitDigitInput` has no autofill-off/`autoFocus` API; `KitOutcomeDialog` always shows the support footer. Security alerts for a new device and refresh reuse go by push only (SMS with the item-7 gateway); refresh reuse reuses the `factor_locked` alert kind.

## Owner device review (14 Dec 2026)

| #   | Finding                                                                                       | Status                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| DR1 | App crashed on launch; no launcher icon                                                       | Fixed: stale incremental build (clean `:agent:common` + `:agent:app` before review installs); icon `a18cc14e`                                   |
| DR2 | Home tab showed link buttons instead of the dashboard; Reports/Profile tabs were placeholders | Fixed `3a00800c` (tabs render the real screens)                                                                                                 |
| DR3 | No place for banners/posters, before or after sign-in                                         | Open. BFF `/app` home already returns text `banners` (admin Content) that the app ignores; image posters and a pre-login placement are new work |
| DR4 | Reports mix all services on one list; filters do not work                                     | Open. Filter bug to debug; service categories to add                                                                                            |
| DR5 | No company logo on the screens                                                                | Open. The brand config has `logoUrl`; the app does not show it                                                                                  |
| DR6 | Profile puts every detail, button and link on one screen                                      | Open. Split into a profile hub with sub-pages                                                                                                   |

Owner decisions on the review (14 Dec 2026):

- **DR3 banners/posters:** image posters managed in admin (placement before sign-in and on Home, start/end dates, optional tap link, target web/app/both). Starter set generated in the app theme: one poster explaining the app, plus posters for the main services, in the sizes web and app need.
- **DR4 reports, two levels:** (1) a transaction ledger: every movement in the agent's account in time order (the statement); (2) a full Reports page: filter by service, date, status and more, with Invoice and Details actions on each row and details on tap. Fix the broken filters.
- **DR5 logo:** the tenant brand logo on splash, sign-in and the Home top bar. The default logo must not be boring: a designed default mark, not a plain placeholder.
- **DR6 profile:** hub with a header (photo, name, agent code, status) and sub-pages (My details, Security, Devices, Terms & documents, Help & support), Sign out at the bottom.
- **DR7 sidebar (new):** add a navigation drawer for settings and secondary items (appearance, language, security, devices, support, terms, about, sign out), so the bottom tabs and Profile stay focused.

### Review fix batches (14 Dec 2026)

Findings: DR1–DR7 above and AU1–AU41 in the [UI audit](P10_UI_AUDIT.md). One batch per file group so agents run in parallel; Opus builds with Gradle (Codex cannot), reviews and commits.

| Batch | Files                                                                        | Items                                                                                                                                                                                                                                                                               | Agent                    | Status                                                                                              |
| ----- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------- |
| RA    | Brand art: `assets/brand/default/`, `assets/posters/`                        | DR3 starter posters (wide 1600×400, card 1080×540, tall 1080×1350), DR5 default logo concepts                                                                                                                                                                                       | Hydrogen medium          | Done `0bb69ce2` (owner picks a logo concept)                                                        |
| RB    | Shared: `mobile/android/ui`, `agent/common`, `agent/app/.../AppAgentHost.kt` | AU10 explicit-dismiss modals, AU11 mask + reveal field, AU12 key/value weights, AU13 row order, AU15 IST date + amount field, AU17 outcome dialog, AU18 completion navigation, AU19 leave guard, AU20 pending polling helper, AU25/AU36 empty and refresh states, AU41 field errors | Codex 6.2-sol            | Done `64da3e87`                                                                                     |
| RC    | Dashboard + frame: `agent/dashboard`, `agent/app` (frame, root, sign-in)     | DR4 two-level reports (ledger + full Reports with service chips and filters; AU4–AU7, AU14, AU37), DR6 profile hub (AU8, AU9), DR7 drawer, DR5 logo slot (AU2), DR3 Home and pre-login posters (AU3)                                                                                | Hydrogen medium          | Done `303e35b3`; RC2 pre-login/lock polish `e66e4754`; RC3 success-only + masked balance `8f1ee7b4` |
| RD    | Services: `agent/{recharge,bbps,dmt,credit,settlement,network,upi,cms,pg}`   | AU21–AU24, AU26–AU35, AU38–AU40 (AU22 and AU39 are real-server failures: do first)                                                                                                                                                                                                  | Codex 6.2-sol + Hydrogen | After RB                                                                                            |
| RE    | Backend: admin content, BFF dashboard and a public pre-login route           | DR3 image posters (upload, placement before/after sign-in, dates, link, target web/app), web portal Home and login use them                                                                                                                                                         | Codex 6.2-sol            | After RB                                                                                            |
| RF    | App wrapper                                                                  | AU1 SIM binding on the simulated provider, AU16 EN/HI strings through the kit locale                                                                                                                                                                                                | Hydrogen medium          | After RC                                                                                            |

Owner answers to the audit questions (23 Dec 2026): incoming money (UPI collection, wallet top-up) asks for a fresh TPIN on web and app, as built and per RULES §3 (this line said "no TPIN" until 24 Dec; the code and the rule both require it); PG reports showing only the destination account's last four digits (`accountLast4`) is fine.

## 1. Goal

Build a new native Android app for agents. It runs on the Rudra BFF and offers the same services as the Rudra web portal. It is a new project, not a replacement for or a port of `~/Documents/gitlabs/androidcico`. androidcico stays in production unchanged and is used only as a read-only reference for how things behave on mobile.

- **One parent wrapper app** (`:agent:app`) handles sign-in, device binding, PIN unlock, the navigation frame, the home screen, push and settings. It contains no service logic.
- **One SDK module per web service module**, 11 in total. Each builds as its own AAR, plugs into the wrapper through one small interface, and can run on its own in a debug-only sandbox app. This follows the onboarding SDK pattern: a typed launch contract, sealed results and a debug host.
- **No LIC.** `apps/insurance` contains only LIC, so the app has no insurance module.
- **Onboarding is separate.** The onboarding SDK is its own application. The wrapper can optionally launch it ("New agent? Register") when it is part of the build and the backend enables it (§4.6).

## 2. Owner decisions (12 Dec 2026)

| Topic                   | Decision                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product                 | A new app that takes its features from the Rudra web portal (the source of truth) and its mobile behaviour from androidcico. Not a migration of androidcico code.                                                                                                                                                                                             |
| Backend                 | Rudra BFF only. No direct partner or Core calls from the device.                                                                                                                                                                                                                                                                                              |
| Structure               | One parent wrapper and one SDK module for each web module, except LIC: 11 feature modules plus shared `:agent:common`. Highly modular: no feature module depends on another feature module.                                                                                                                                                                   |
| Pattern                 | Same as the onboarding SDK: Kotlin and Compose with Material 3, typed launch contract, sealed results, debug-only standalone host, HTTPS-only, `FLAG_SECURE`, no field values in logs.                                                                                                                                                                        |
| Device trust            | Device binding, one device per agent: binding a new device revokes the old one. First sign-in on a device: password → SMS OTP → app PIN. The backend can switch to **SIM binding** (as androidcico) in place of the SMS OTP; the PIN step always stays. Later launches: app PIN or device biometric. Fresh 6-digit TPIN on every money submit, as on the web. |
| First slice             | Wrapper and sign-in, then dashboard, recharge and BBPS (milestone A-M1).                                                                                                                                                                                                                                                                                      |
| App PIN (owner, 12 Dec) | A separate app PIN, not the web sign-in PIN. After PIN setup the app offers phone fingerprint/face unlock; the agent can accept or skip and change it later in Profile.                                                                                                                                                                                       |
| App ID (owner, 12 Dec)  | `com.application.rdagent`. Module packages use `com.application.rdagent.<module>`; the P9 kit keeps `dev.rd.kit`.                                                                                                                                                                                                                                             |
| Location in repo        | `mobile/android/agent/` inside the P9 Gradle root, so it uses `:ui`, `:core` and `:biometric` directly (Opus decision; the owner left it open).                                                                                                                                                                                                               |

Standing rules that apply here (from the rules): backend messages appear verbatim in the themed outcome dialog with the support strip (MSG-1). APIs are English-only and users type in English; other languages are for labels and messages only, through the P9 language packs. New-entry and credential inputs start empty with autofill off. Reports show full mobile, account and consumer numbers and UTRs, never Aadhaar or PID. No database record is ever deleted. Colours, fonts and languages come from the tenant brand ([THEME_PALETTES.md](THEME_PALETTES.md)).

## 3. Module map

| Web remote (`apps/*`) | Android module         | Package                              | androidcico reference (read-only)                         | Notes                                                                                                                                                                                                  |
| --------------------- | ---------------------- | ------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| shell                 | `:agent:app` (wrapper) | `com.application.rdagent.app`        | `app` (login, `loginpager`, `newLogin`, dashboard frame)  | Sign-in, binding, PIN unlock, bottom navigation, module registry, push, settings                                                                                                                       |
| dashboard             | `:agent:dashboard`     | `com.application.rdagent.dashboard`  | `app` dashboard, `transactionreport`, `slipmodule`        | Home (wallet, Today tab, recent transactions), Reports for all services with Invoice, statement, refunds, commission, profile, security (password/PIN/TPIN), devices, downloads, KYC status, referrals |
| recharge              | `:agent:recharge`      | `com.application.rdagent.recharge`   | `rechargemodule`                                          | Mobile and DTH; operator and plan suggestions                                                                                                                                                          |
| bbps                  | `:agent:bbps`          | `com.application.rdagent.bbps`       | `bbpsmodule`, `yesbankbbpsmodule`                         | Biller search, fetch, pay, receipt                                                                                                                                                                     |
| credit                | `:agent:credit`        | `com.application.rdagent.credit`     | `newcreditrequestmodule`                                  | Credit requests and history                                                                                                                                                                            |
| settlement            | `:agent:settlement`    | `com.application.rdagent.settlement` | `newbanksettlement`, `addaccountbanksettlement`           | Accounts, add account, quote, payout                                                                                                                                                                   |
| dmt                   | `:agent:dmt`           | `com.application.rdagent.dmt`        | `yesbankdmtmodule`, `dmtbcmodule`, `bcservicelimitmodule` | Sender, beneficiary (Verify & add and Add), transfer                                                                                                                                                   |
| aeps                  | `:agent:aeps`          | `com.application.rdagent.aeps`       | `aepsm`, `autoconnectsdk`                                 | Uses P9 `:biometric` (WP18) for RD-device capture; agent 2FA                                                                                                                                           |
| upi                   | `:agent:upi`           | `com.application.rdagent.upi`        | `qr`, `yesbankupiqr`                                      | Dynamic QR, status, receipt share                                                                                                                                                                      |
| pg                    | `:agent:pg`            | `com.application.rdagent.pg`         | —                                                         | Card or payment-link collection; the hosted page opens in a hardened WebView or Auth Tab, as in onboarding                                                                                             |
| cms                   | `:agent:cms`           | `com.application.rdagent.cms`        | `cmsmodule`, `airtelcmsmodule`, `zupeecms`                | Cash collection                                                                                                                                                                                        |
| network               | `:agent:network`       | `com.application.rdagent.network`    | `mynetworkmodule`, `credittonetwork`, `newsaathi2saathi`  | Network, sub-agents, credit to network                                                                                                                                                                 |
| —                     | `:agent:common`        | `com.application.rdagent.common`     | `basemodule`, `apimodule` (ideas only)                    | Session interface, generated BFF client, TPIN sheet, money submit pipeline, receipt and share, report list, service config                                                                             |
| —                     | `:agent:sandbox`       | `com.application.rdagent.sandbox`    | —                                                         | Debug-only host that runs any single module (§6)                                                                                                                                                       |

androidcico features with no web module (NYE card, JRI, Enkash, Airtel AFT, OTT, POS/mPOS, IRCTC, LIC) are out of scope. A feature gets an Android module only after it exists on the web and the BFF.

## 4. Architecture

### 4.1 Layout

```
mobile/android/
  ui/ core/ biometric/ camera/ location/ forms/ demo/    P9 kit (unchanged)
  agent/
    common/      AAR   depends on :ui, :core
    dashboard/   AAR   depends on :agent:common (+ kit modules it needs)
    recharge/ bbps/ credit/ settlement/ dmt/ upi/ pg/ cms/ network/   AARs, same rule
    aeps/        AAR   + :biometric
    app/         APK   wrapper; depends on :agent:common and every feature module
    sandbox/     APK   debug-only (release variant disabled)
```

Same toolchain as the kit ([mobile/android/README.md](../mobile/android/README.md)). Feature modules never depend on each other or on `:agent:app`. To move to another service (for example "Pay this bill" from the home screen), a module asks the host through `AgentNavigator`; it never imports another module.

### 4.2 Module contract

Each feature module exports one object:

```kotlin
object RechargeModule : AgentModule {
    override val id = "recharge"                    // matches the backend service code
    override val titleKey = "service.recharge.title" // language-pack key
    override val icon = AgentIcon.Recharge
    override fun register(graph: NavGraphBuilder, host: AgentHost) { /* routes under "recharge/…" */ }
}
```

- `AgentHost` (from `:agent:common`) is everything the wrapper gives a module: `session: AgentSession` (bearer token provider, agent profile, signed-in state), `wallet: StateFlow<WalletBalance>`, `services: StateFlow<ServiceConfig>` (enabled services, amount limits, from the BFF), `navigator: AgentNavigator`, `tpin: TpinPrompter`, `outcome: OutcomeHost`, and the kit's `KitHttpClient`.
- The wrapper builds its tile grid and navigation from `services` ∩ the modules in the build. A service the backend disables disappears with no app release.
- Non-Compose hosts get an `ActivityResultContract` per module that returns a sealed `AgentModuleResult` (`Completed(ref, message)`, `Pending(ref, message)`, `Cancelled`, `SessionExpired`, `Failed(code, message)`), the same as `OnboardingContract`.

### 4.3 Money submit pipeline (`:agent:common`)

There is one pipeline for every money action, so modules cannot get it wrong. It does the following, in order:

1. Validates on the client with the BFF rules (amount limits from `ServiceConfig`).
2. Opens the TPIN sheet: 6 digits, always empty, `FLAG_SECURE`.
3. Submits with an `Idempotency-Key` created once per user action and reused on retry.
4. Maps the result to the outcome dialog: success, pending or failure, with the backend message verbatim and the support strip.
5. For pending, polls status the same way the web does.
6. Shows the receipt with share (image or PDF through `FileProvider`) and Invoice.

Codex 6.2-sol writes it, with unit tests for retry with the same key, process death mid-submit, timeout then late success, and wrong TPIN.

### 4.4 BFF: the `app` surface

Portal routes use a cookie with a CSRF check, which suits only browsers. The app gets its own surface under the [route convention](P9_FIELD_SDKS.md#48-service-named-routes-owner-decision-10-dec-2026), `/app/{domain}/v1/...`, with one bearer-token guard mounted at `/app`. An app token cannot reach `/v1` portal, `/sdk` or `/admin` routes, and a portal cookie cannot reach `/app`.

- **Auth domain (new, `bff/src/modules/app-auth`)**:
  - `POST /app/auth/v1/login` (password and captcha rules as on the portal) returns a challenge.
  - `POST /app/auth/v1/challenge` handles `sms_otp`, or `sim_binding` when enabled.
  - `POST /app/auth/v1/device` registers the device: an Android Keystore P-256 public key, `X-Device-Id`, model and app version.
  - `POST /app/auth/v1/pin` sets the **app PIN** on first sign-in on a device (separate from the web sign-in PIN, stored hashed in its own factor row, same strength and lockout rules). TPIN setup, if the agent has none yet, reuses the existing factor rules.
  - `POST /app/auth/v1/biometric` registers a second Keystore key that needs device biometric authentication (`BiometricPrompt`, Class 3, invalidated on new enrolment). Unlock with biometric signs the server nonce with that key; the PIN always remains the fallback.
  - `POST /app/auth/v1/unlock` takes the app PIN (or a biometric-key signature) plus a device-key signature over a server nonce and returns tokens.
  - `POST /app/auth/v1/refresh` rotates refresh tokens with reuse detection. The request must be signed by the device key.
  - `POST /app/auth/v1/logout`.
  - Access token: 10 minutes. Refresh token: rotating, bound to the device, idle expiry as the portal session.
  - Tokens are stored hashed; revoked tokens keep a status row and are never deleted.
- **Device binding** (owner, 12 Dec): one active bound device per agent. A new binding needs the full first-login flow, revokes the old device, and alerts the agent by SMS and push. Profile → Devices (app) and admin can revoke a device. Revocation ends its refresh tokens at once.
- **SIM binding** (backend-configurable, same as androidcico, owner 12 Dec): `app_auth_config.simBinding = off | required` (default `off`). When `required`, it replaces the SMS OTP step:
  1. Before asking, the app shows the prominent disclosure from androidcico (`LoginFragment`, `fa6e88b0`). Then it requests `SEND_SMS` and `READ_PHONE_STATE`, only on this step.
  2. The agent picks a SIM in a bottom sheet (androidcico `SimSelectionBottomSheet`).
  3. The challenge returns a one-time payload and the destination virtual number. The app sends the SMS silently with `SmsManager` for the chosen subscription (androidcico `SimBindingHelper`).
  4. The BFF receives it through an inbound-SMS provider webhook (`/partner/sms/v1/inbound`, HMAC-verified) and checks that the sender number is the agent's registered mobile.
  5. The app shows the progress animation and polls the challenge status, 3 attempts 10 s apart (as androidcico `SimBindingProgressFragment`). It also keeps androidcico's "Your login setup is not yet complete. Do you wish to exit?" dialog.
  6. On timeout or mismatch, the agent sees the backend message and can retry. There is a simulated inbound for local and test.
     The release manifest declares `SEND_SMS` and `READ_PHONE_STATE`; the Play SMS permission declaration follows androidcico's.
- **Service routes**: each existing domain module (dashboard, wallet, reports, recharge, bbps, …) gets its handlers mounted a second time under `/app/{domain}/v1` with the app guard. They reuse the same service functions and schemas, with no duplicated business logic. This is done one domain at a time, in the work package that needs it, as a small refactor that takes the prefix and guard as parameters. When WP15 later moves the portal routes to `/portal/{domain}/v1`, it uses the same factory.
- **Kotlin client**: `scripts/gen-app-client.mjs` generates `kotlinx.serialization` DTOs and routes for `/app/*` from `contracts/bff-api/openapi.json` into `mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/api/generated/`. Run `pnpm app:generate` to update the files. `verify:v2` runs `pnpm app:check` to check them against the contract.

### 4.5 Wrapper app (`:agent:app`)

- Splash and brand from the kit (`KitSplash`, `KitBrandMark`, tenant brand). Language and appearance come from the kit.
- Sign-in screens follow the web sign-in layout on the kit components: neutral wording, captcha as the portal has it, then the OTP or SIM-binding step, then PIN.
- App PIN setup after the first sign-in on a device, then a prompt to turn on fingerprint/face unlock (accept or skip; changeable in Profile → Security). Unlock on every cold start and after 5 minutes in the background (configurable by the backend), with biometric if enabled and the app PIN as fallback. Forgot app PIN: full first-login flow on the same device.
- Frame: bottom navigation (Home, Services, Reports, Profile), as in the web mobile layout from [UX_FINTECH.md](UX_FINTECH.md). Services is the tile grid from the module registry.
- FCM push: registers through the existing push-token route (`app` surface) and opens deep links to module routes. Security alerts take priority.
- Session expiry or revocation clears tokens and the in-memory state and returns to sign-in with the backend message.

### 4.6 Optional onboarding launch

When the build includes the onboarding SDK and the backend `ServiceConfig` has `onboarding.enabled`, sign-in shows "New agent? Register". It launches `OnboardingContract` with a typed request and shows the typed result. The agent app does not depend on onboarding internals. After P9 WP11 moves onboarding into `mobile/android`, it becomes an ordinary module dependency behind a Gradle flag.

### 4.7 Security baseline

HTTPS-only with the kit's origin allowlist, no cleartext, and no embedded credentials or `apikey.properties`-style secrets (androidcico keeps keys in `BuildConfig`; the new app must not). `FLAG_SECURE` on all screens. Tokens live in the kit's `SecureStore` (Keystore AES-GCM). The device key is non-exportable and uses StrongBox when available. No field values in logs. Release builds use R8 and reject the simulated backend. Play Data safety notes are kept for each module.

### 4.8 Diagnostics and Play Data safety (OBS-3)

The app keeps a redacted logger and a 50-entry breadcrumb ring (`dev.rd.kit.core.log`). Mobile numbers, Aadhaar, PAN, email, tokens and values of keys such as pin, tpin, otp and password are masked; routes are logged as templates without IDs. Release logs warnings and errors only. Error reports go to Sentry only when a build passes `-Prdagent.sentryDsn=<dsn>` (optional `-Prdagent.sentryEnvironment`); with no DSN, which is the default and nothing is committed, the SDK never starts (`io.sentry.auto-init` is false). Sentry events are scrubbed again before sending (no user, request or screenshot data).

Play Data safety entry when a build ships with a DSN:

- **Data types**: Crash logs and Diagnostics (technical logs of failed requests, screens, error codes, app and phone version).
- **Collected**: Yes. **Shared**: No (our own error-tracking service acts for us). **Purpose**: App functionality and Analytics. **Required or optional**: Required. **Encrypted in transit**: Yes.
- No personal data, PINs, OTPs or tokens are included; the in-app Privacy policy states this.
- With no DSN, list no crash logs or diagnostics.

In-app Privacy policy wording (EN, `LegalContent.kt`, Diagnostics bullet): diagnostic logs and crash reports, redacted, with no personal data and no PINs or OTPs, may be sent to the error-tracking service when enabled. The in-app legal screens are English only today; the approved Hindi line for when they get a language pack:
"डायग्नोस्टिक लॉग और क्रैश रिपोर्ट, जब सक्षम हों, हमारी एरर-ट्रैकिंग सेवा को भेजी जा सकती हैं। ये छिपाकर (रिडैक्ट करके) भेजी जाती हैं: इनमें कोई निजी जानकारी नहीं होती, और PIN, OTP, पासवर्ड या टोकन कभी शामिल नहीं होते।"

## 5. Feature parity rule

For each module, the work package first writes a parity table in its report: web screens and fields (from `apps/<name>/src`) against the androidcico screens (mobile-only behaviour worth keeping, for example the RD-device auto-connect or the receipt print), with each row marked build, skip or owner-question. Opus reviews the table before the UI is built. The web flow, BFF contract and messages always win. androidcico only adds mobile behaviour.

## 6. Debug-only sandbox

`:agent:sandbox` builds only a debug variant. It has a module picker, a backend switch ("Fake backend" with in-memory fixtures in each module's `src/debug`, or "Local deploy" `https://api.v2.localhost:8443`), a fake signed-in session with agent presets (normal, low balance, service disabled), theme, language and font-scale switchers, and a results log of typed module results. Release AARs contain no debug classes, and a test checks this, as in the kit.

## 7. Work packages and agent split

Order: A0 → A1 → (A2, A3) → A4 → (A5, A6) → **A-M1 runner** → A7 → A8 → **A-M2** → A9 → A10 → **A-M3** → A11. One runner job per milestone, and only one runner-type job at a time across V2, P9 and P10.

| WP       | Content                                                                                                                                                                                                                                                                                                                             | Agent                                                                                                  | Acceptance                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A0       | Scaffold `mobile/android/agent/*` (empty modules, `AgentModule`/`AgentHost` interfaces, sandbox debug-only), Gradle wiring, pnpm scripts `android:agent:test` / `android:agent:build`, README section, docs index entry                                                                                                             | Codex 6-luna                                                                                           | `./gradlew :agent:app:assembleDebug :agent:sandbox:assembleDebug assembleRelease lint` green; no sandbox APK in release; kit tests still green                                                                                                 |
| A1       | BFF `app` surface: guard, `app-auth` module (login, SMS OTP challenge, device registration with key signature, PIN unlock, refresh rotation with reuse detection, logout, revoke), `app_auth_config` with `simBinding` (simulated inbound only), migration after the latest one, EN/HI catalogue messages, OpenAPI + `api:generate` | Codex 6.2-sol medium                                                                                   | Targeted BFF specs + integration (testcontainers): app token rejected on `/v1`, `/sdk`, `/admin`; cookie rejected on `/app`; refresh reuse revokes the family; revoked device can't refresh; idempotent device registration; `api:check` green |
| A2       | `pnpm app:generate` / `app:check` (Kotlin DTOs + route constants for `/app/*`), wired into `verify:v2`                                                                                                                                                                                                                              | Codex 6.2-sol medium                                                                                   | Generated code compiles; check fails on drift                                                                                                                                                                                                  |
| A3       | `:agent:common`: `AgentSession` (token store, refresh with device signature, single-flight), money submit pipeline (§4.3), TPIN sheet, receipt and share, report list scaffold, `ServiceConfig`                                                                                                                                     | Codex 6.2-sol (session, pipeline) + Hydrogen medium (TPIN sheet, receipt, report UI) on separate files | Unit tests listed in §4.3; Robolectric UI tests; process-death test                                                                                                                                                                            |
| A4       | `:agent:app` wrapper: splash, sign-in, OTP, device binding, PIN setup and unlock, frame, module registry from `ServiceConfig`, FCM registration, session expiry; mount dashboard/profile/wallet/reports/push routes on `/app`                                                                                                       | Hydrogen medium (app) + Codex 6.2-sol (route mounts)                                                   | Device run on the Xiaomi phone against the local deploy: first login, relaunch with PIN, revoke from admin → signed out; screenshots EN/HI × light/dark                                                                                        |
| A5       | `:agent:dashboard` (home, Today, recent transactions, Reports with Invoice, statement, profile, security, devices list)                                                                                                                                                                                                             | Hydrogen medium                                                                                        | Parity table approved; Compose tests; device screenshots                                                                                                                                                                                       |
| A6       | `:agent:recharge` and `:agent:bbps` + their `/app` route mounts                                                                                                                                                                                                                                                                     | Hydrogen medium (UI) + Codex 6.2-sol (mounts)                                                          | Parity tables; money pipeline used (no module-specific submit code); device e2e: recharge success/pending/failure, BBPS fetch and pay, wrong TPIN, retry with the same key                                                                     |
| **A-M1** | Runner: Docker BFF suite incl. `app-auth` integration, `verify:v2`, local deploy, device e2e for A4–A6, screenshots for owner review                                                                                                                                                                                                | Hydrogen medium                                                                                        | Report with log excerpts; owner screen review                                                                                                                                                                                                  |
| A7       | `:agent:credit`, `:agent:settlement`, `:agent:network`, `:agent:upi`                                                                                                                                                                                                                                                                | Hydrogen medium + Codex 6.2-sol (mounts)                                                               | As A6, per module                                                                                                                                                                                                                              |
| A8       | SIM binding live path (androidcico flow, §4.4): real inbound-SMS provider adapter (when available), app disclosure + SIM picker + silent send + polling; `simBinding=required` end to end                                                                                                                                           | Codex 6.2-sol (BFF) + Hydrogen medium (app)                                                            | Device run with a real SIM against the provider sandbox; `off` path unchanged                                                                                                                                                                  |
| **A-M2** | Runner as A-M1 for A7–A8                                                                                                                                                                                                                                                                                                            | Hydrogen medium                                                                                        | Report                                                                                                                                                                                                                                         |
| A9       | `:agent:dmt`, `:agent:cms`, `:agent:pg` (hosted page as onboarding)                                                                                                                                                                                                                                                                 | Hydrogen medium + Codex 6.2-sol (mounts)                                                               | As A6; DMT keeps Verify & add and Add                                                                                                                                                                                                          |
| A10      | `:agent:aeps` on P9 `:biometric` (needs WP18), agent 2FA                                                                                                                                                                                                                                                                            | Hydrogen medium                                                                                        | Device test with an RD device if one is connected (else the report says so); AePS specs green                                                                                                                                                  |
| **A-M3** | Runner for A9–A10                                                                                                                                                                                                                                                                                                                   | Hydrogen medium                                                                                        | Report                                                                                                                                                                                                                                         |
| A11      | Hardening: process death, rotation, font scale 200 %, TalkBack, release R8 build, release-AAR content test, Play Data safety, optional onboarding launch (§4.6)                                                                                                                                                                     | Hydrogen medium; Opus review                                                                           | Checklist in the README; release build installs and runs                                                                                                                                                                                       |

Rules for running alongside other work: P10 creates new files under `mobile/android/agent/`, `bff/src/modules/app-auth/` and `contracts/app-api/`. Route mounts edit existing BFF domain modules. Do them in small, separate commits after checking `git status` for V2 item 7 and P9 changes, and never stage or revert other tracks' work. Migration numbers are taken at commit time, after the latest committed one.

## 8. Dependencies

- P9 kit: `:ui` (done), `:core` (done, WP4b), language packs (WP13, done), `:biometric` (WP18, needed for A10).
- Theme palettes (V2 item 11): the app follows the tenant brand through the kit.
- SMS provider (V2 item 7): A1 uses the existing SMS transport for OTP. A8 needs an inbound-SMS provider.
- WP15 portal route move: independent. A1 only introduces the prefix/guard factory that WP15 reuses.

## 9. Owner decisions and open questions

Decided 12 Dec 2026: SIM binding as androidcico (silent `SEND_SMS` from the chosen SIM); one device per agent, revoke the old one on a new binding; a separate app PIN; offer phone fingerprint/face unlock after PIN setup; application ID `com.application.rdagent`.

Decided 14 Dec 2026 (owner):

- Outside inputs are mocked: A8 SIM binding runs end to end on the simulated inbound-SMS provider; FCM registration is built against placeholder Firebase config behind a setting; the display name stays a placeholder. Real providers, the Firebase project and the Play account are later configuration.
- §9 questions 4–9 as recommended: add opening and closing balance for the chosen range to the `/app` statement; keep the PNG receipt share (no PDF route yet); no contacts permission, keep manual entry plus recent numbers (recharge and DMT sender); keep generic biller and category icons; keep the HTTPS-only WebView for PG until a gateway and domain are known.
