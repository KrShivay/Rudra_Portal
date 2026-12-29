# Android agent app

The native Android app for agents: what it is, the owner's decisions and the rules for building it. Work status is in the project plan. Parity decisions against the legacy app are in [PARITY_DECISIONS.md](PARITY_DECISIONS.md#android-agent-app).

## 1. Goal

A new Android app on the Rudra BFF with the same services as the agent web portal. It does not replace or port `~/Documents/gitlabs/androidcico`. That app stays in production and is a read-only reference.

- **One wrapper app** (`:agent:app`): sign-in, device binding, PIN unlock, navigation frame, home, push and settings. No service logic.
- **One SDK module per service.** Each builds as an AAR and plugs in through one small interface.
- **No LIC or insurance** in the app (web only).
- **Onboarding is a separate SDK** (`mobile/android/onboarding`). The wrapper may launch it (§4.6).

## 2. Owner decisions

12 Dec 2026:

- The web portal is the source of truth for features. androidcico only shows mobile behaviour.
- Rudra BFF only. No direct partner or Core calls from the device.
- Feature modules never depend on each other.
- Pattern as the onboarding SDK: Kotlin, Compose, Material 3, typed launch contract, sealed results, debug-only host, HTTPS-only, `FLAG_SECURE`, no field values in logs.
- Device binding: one device per agent. Binding a new device revokes the old one.
- First sign-in on a device: password → SMS OTP → app PIN. The backend can switch to **SIM binding** (as androidcico) in place of the SMS OTP. The PIN step always stays.
- Later launches: app PIN or device biometric.
- Fresh six-digit TPIN on every money submit, as on web (incoming money too, confirmed 23 Dec).
- The app PIN is separate from the web sign-in PIN. After PIN setup the app offers fingerprint or face unlock. The agent can skip and change it later.
- Application ID `com.application.rdagent`. Module packages are `com.application.rdagent.<module>`. The kit keeps `dev.rd.kit`.
- The app lives in `mobile/android/agent/`, inside the kit's Gradle root (Opus decision; the owner left it open).

14 Dec 2026:

- Outside inputs are mocked: SIM binding runs on the simulated inbound-SMS provider, FCM uses placeholder Firebase config behind a setting, the display name is a placeholder.
- The statement shows opening and closing balance for the chosen range.
- Receipts share as PNG. No PDF route yet.
- No contacts permission. Keep manual entry and recent numbers.
- Generic biller and category icons.
- PG uses an HTTPS-only WebView until a gateway and domain are known.
- **Banners and posters:** image posters managed in admin, shown before sign-in and on Home, with start and end dates, optional tap link and target web, app or both. A starter set in the app theme: one poster about the app and one per main service.
- **Reports, two levels:** (1) a ledger of every movement in the agent's account in time order (the statement); (2) a Reports page filtered by service, date and more, with Invoice and Details on each row. Reports show successful rows only (the project rules §3).
- **Logo:** the tenant brand logo on splash, sign-in and the Home top bar, with a designed default mark.
- **Profile:** a hub (photo, name, agent code, status) with sub-pages (My details, Security, Devices, Terms & documents, Help & support) and Sign out at the bottom.
- **Drawer:** a navigation drawer for appearance, language, security, devices, support, terms, about and sign out.

23 Dec 2026: PG reports may show only the last four digits of the destination account (`accountLast4`).

Standing rules that apply here (the project rules §3): backend messages appear verbatim in the themed outcome dialog with the support strip; APIs are English-only; new-entry and credential inputs start empty with autofill off; reports show full mobile, account and consumer numbers and UTRs, never Aadhaar or PID; no database record is deleted; brand, colours and language come from the tenant ([THEME_PALETTES.md](THEME_PALETTES.md)).

## 3. Module map

`mobile/android/agent/`, one row per module. In brackets: the androidcico module to read for legacy behaviour.

- `:agent:app` (shell): sign-in, binding, PIN unlock, frame, module registry, push, settings. [`app`]
- `:agent:common`: session, generated BFF client, TPIN sheet, money pipeline, receipt and share, report list, service config, legal pages. [`basemodule`, `apimodule`]
- `:agent:dashboard`: home, reports, statement, profile, security, devices, support. [`app` dashboard, `transactionreport`, `slipmodule`]
- `:agent:recharge`: mobile, DTH, OTT. [`rechargemodule`, `ottsubscription`]
- `:agent:bbps`: billers, fetch, pay, consent, complaints. [`bbpsmodule`, `yesbankbbpsmodule`]
- `:agent:credit`: credit requests and history. [`newcreditrequestmodule`]
- `:agent:settlement`: accounts, add, quote, payout. [`newbanksettlement`, `addaccountbanksettlement`]
- `:agent:dmt`: sender, beneficiary (**Verify & add** and **Add**), transfer. [`dmtbcmodule`, `yesbankdmtmodule`]
- `:agent:aeps`: AePS with RD-device capture through `:biometric`. [`aepsm`, `autoconnectsdk`]
- `:agent:upi`: QR withdrawal and Dynamic QR. [`qr`, `yesbankupiqr`]
- `:agent:pg`: card payments and PG transfers; hosted page in a hardened WebView or Custom Tab. [no legacy Android module]
- `:agent:cms`: cash collection and cash pickup. [`cmsmodule`]
- `:agent:network`: members, transfers, reversal. [`mynetworkmodule`, `credittonetwork`, `newsaathi2saathi`]
- `:agent:registration`: server-driven registrations. [new]
- `:agent:sandbox`: debug-only host (§6).

A feature gets an Android module only after it exists on the web and the BFF. Out of scope (no web module): NYE, JRI as its own module, Enkash, Airtel AFT, POS/mPOS, IRCTC, LIC.

## 4. Architecture

### 4.1 Layout

Kit libraries (`:ui`, `:core`, `:camera`, `:location`, `:forms`, `:biometric`) sit under `mobile/android/`; app modules under `mobile/android/agent/`. Toolchain and build commands: [mobile/android/README.md](../mobile/android/README.md). Feature modules depend on `:agent:common` (plus kit modules they need), never on each other or on `:agent:app`. To move to another service, a module asks `AgentNavigator`.

### 4.2 Module contract

Code: `agent/common/.../common/AgentModule.kt`.

- Each feature module exports one `AgentModule` object: `id` (the backend service code), title, icon, `register(graph, host)`. Its routes start with `<id>/`.
- `AgentHost` is everything the wrapper gives a module: `session`, `transport`, `tpin`, `money`, `wallet`, `services`, `language`, `navigator`, biometric and RD capture, and a process-wide `scope` for money calls so leaving a screen does not cancel a payment.
- The wrapper builds tiles and navigation from the services the backend enables, limited to modules in the build. A disabled service disappears without an app release.

### 4.3 Money submit pipeline (`:agent:common`)

One pipeline (`MoneySubmitter`) for every money action. Modules must not write their own.

1. Validate on the client with the BFF rules (limits from server config).
2. Open the TPIN sheet: six digits, always empty, `FLAG_SECURE`.
3. Submit with an `Idempotency-Key` created once per user action and reused on retry.
4. Show the result in the outcome dialog: success, pending or failure, with the backend message and support strip.
5. For pending, check status as the web does.
6. Show the receipt with share (PNG through `FileProvider`), print and Invoice.

The encrypted pending record keeps the request without the TPIN and supports recovery for 24 hours. A retry or resume asks for a fresh TPIN and keeps the same key.

### 4.4 BFF `app` surface

Portal routes use a cookie and CSRF check, which suits only browsers. The app has its own surface, `/app/{domain}/v1/...`, with a bearer-token guard. An app token cannot reach `/portal`, `/sdk` or `/admin`; a portal cookie cannot reach `/app`.

- **Auth** (`bff/src/modules/app-auth`): captcha, login, challenge (`sms_otp` or `sim_binding`), device registration with an Android Keystore P-256 key, app PIN setup, unlock (PIN, or biometric-key signature, plus device-key signature over a server nonce), refresh, biometric, logout, session. App PIN is stored hashed with the same strength and lockout rules as other factors.
- **Tokens:** access 10 minutes. Refresh rotates, is bound to the device, detects reuse and must be signed by the device key. Tokens are stored hashed; revoked tokens keep a status row.
- **Device binding:** a new binding needs the full first-sign-in flow, revokes the old device and alerts the agent. The app and admin can revoke a device; revocation ends its refresh tokens at once.
- **SIM binding** (`simBinding = off | required`, default `off`; replaces the SMS OTP when required):
  1. Show the prominent disclosure, then ask for `SEND_SMS` and `READ_PHONE_STATE`, only on this step.
  2. The agent picks a SIM.
  3. The challenge returns a one-time payload and a destination number. The app sends the SMS from the chosen SIM.
  4. The BFF receives it on the HMAC-verified webhook `/partner/sms/v1/inbound` and checks the sender is the agent's registered mobile.
  5. The app polls the challenge and can retry; on failure it can fall back to SMS OTP. Local and test use a simulated inbound.
  - The release manifest declares both permissions; the Play SMS declaration follows androidcico's.
- **Service routes:** each domain's handlers are mounted again under `/app`, with the same service functions and schemas. No duplicated business logic.
- **Kotlin client:** `pnpm app:generate` writes DTOs and routes into `agent/common/.../api/generated/` from the BFF OpenAPI; `pnpm app:check` (part of `verify:v2`) fails on drift.

### 4.5 Wrapper app

- Splash and brand from the kit (tenant brand). Language and appearance from the kit.
- Sign-in follows the web layout: neutral wording, captcha as the portal, then OTP or SIM binding, then PIN.
- Unlock on every cold start and after the background timeout (design default 5 minutes). Forgot app PIN: the full first-sign-in flow on the same device.
- Frame: bottom navigation (Home, Services, Reports, Profile) plus drawer. Layout per [UX_FINTECH.md](UX_FINTECH.md).
- FCM push registers through the push-token route and opens only known in-app targets.
- Session expiry or revocation clears tokens and in-memory state and returns to sign-in with the backend message.

### 4.6 Optional onboarding launch

When the build includes the onboarding SDK and the backend enables it, sign-in shows "New agent? Register" and launches `OnboardingContract`. The agent app does not depend on onboarding internals.

### 4.7 Security baseline

HTTPS-only with the kit's origin allowlist, no cleartext, no embedded credentials or keys. `FLAG_SECURE` on all screens. Tokens in the kit's `SecureStore`. The device key is non-exportable and uses StrongBox when available. No field values in logs. Release builds use R8, hold no debug or fake code and reject the simulated backend. Play Data safety notes are kept per module ([mobile README](../mobile/android/README.md#play-data-safety-notes-per-module)).

### 4.8 Diagnostics and Play Data safety (OBS-3)

The app keeps a redacted logger and a 50-entry breadcrumb ring (`dev.rd.kit.core.log`). Mobile numbers, Aadhaar, PAN, email, tokens and PIN, TPIN, OTP and password values are masked; routes are logged as templates. Release logs warnings and errors only. Sentry is sent only when a build passes `-Prdagent.sentryDsn=<dsn>` (optional `-Prdagent.sentryEnvironment`). With no DSN, the default, the SDK never starts. Events are scrubbed again before sending (no user, request or screenshot data).

Play Data safety entry when a build ships with a DSN:

- **Data types:** Crash logs and Diagnostics (technical logs of failed requests, screens, error codes, app and phone version).
- **Collected:** Yes. **Shared:** No. **Purpose:** App functionality and Analytics. **Required.** **Encrypted in transit:** Yes.
- No personal data, PINs, OTPs or tokens; the in-app Privacy policy says so.
- With no DSN, list no crash logs or diagnostics.

In-app Privacy wording (`LegalContent.kt`, Diagnostics bullet): diagnostic logs and crash reports, redacted, with no personal data and no PINs or OTPs, may be sent to the error-tracking service when enabled. The legal screens are English only; the approved Hindi line for when they get a language pack:
"डायग्नोस्टिक लॉग और क्रैश रिपोर्ट, जब सक्षम हों, हमारी एरर-ट्रैकिंग सेवा को भेजी जा सकती हैं। ये छिपाकर (रिडैक्ट करके) भेजी जाती हैं: इनमें कोई निजी जानकारी नहीं होती, और PIN, OTP, पासवर्ड या टोकन कभी शामिल नहीं होते।"

Known limit: if the agent closes a resumed penny-drop dialog without saving, the account must be verified, and charged, again.

## 5. Building a module

The web flow, BFF contract and messages always win. androidcico only adds mobile behaviour (for example RD-device auto-connect or receipt print). Before building a screen, compare web screens and fields with androidcico and ask the owner about anything unclear.

## 6. Debug-only sandbox

`:agent:sandbox` builds only a debug variant: a module picker over the service modules with a fake session, TPIN and transport. For a fake or local backend with the whole app, use the developer settings in `:agent:app` ([mobile README](../mobile/android/README.md#running-agentapp-and-developer-settings)).

## 7. Real inputs still to come

The owner supplies these later: real inbound-SMS provider, Firebase project and `google-services.json`, Play account and final display name.
