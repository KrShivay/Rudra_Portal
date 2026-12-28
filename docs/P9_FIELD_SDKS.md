# P9 Field SDKs: dynamic forms, camera and location

Design and decisions for the Android field SDKs. The open queue is only in the project plan. Rules are in the project rules. Gradle modules are under `mobile/android` ([README](../mobile/android/README.md)). Config semantics are in [contracts/sdk-config](../contracts/sdk-config/README.md).

Work-package ids still cited by other files and specs: WP1 config contract, WP2 BFF `/sdk`, WP3 admin config editor, WP4 `:core`, WP8 shop-visit journey, WP9 hardening, WP11 onboarding move, WP12a `:ui`, WP13 language packs, WP14 roles, WP15 route move, WP17 web language packs, WP18 biometric, WP19 attendance, WP20 and WP20b visit, call and collection journeys.

## 1. Goal

Native Kotlin and Compose libraries that any native host can add, plus a debug-only demo app:

- `:forms` renders journeys, steps, pages and fields from backend config. No hardcoded fields or labels.
- `:camera` captures photo, selfie, liveness, QR or barcode, OCR and documents, always with preview before proceed.
- `:location` gives a fix, address, pincode, nearby places and periodic tracking. It must cope with any network, GPS off, permission refused, mock location and no Google Play services.
- `:biometric` (Android) and `packages/biometric` (web) capture from RD Service fingerprint devices.
- `:core` and `:ui` are shared by all of them and by `:onboarding`.

Out of scope: 1:1 face match, iOS, a web form renderer, React Native and Flutter wrappers.

## 2. Owner decisions

10 Dec 2026 unless dated otherwise.

- UI: Jetpack Compose with Material 3. Code lives in the Rudra monorepo under `mobile/`.
- Hosts: native Android only (14 Dec; the React Native and Flutter wrappers were dropped).
- Config: an SDK-specific API in the style of Mobi's `getPageContent`. Validation rules are part of the config. Onboarding follows the same pattern.
- Submissions: the endpoint is set per form. It can be the Rudra BFF or a host backend through an allowlist.
- Auth: the host passes a short-lived token or headers per origin. The SDK never handles passwords.
- Face: detection with quality checks and active liveness (blink, smile, head turn). No face match.
- Location: on-demand fix and address, periodic tracking, nearby-places picker. Reverse geocoding uses only the free on-device Android `Geocoder`; no paid or server provider.
- Languages are plug-and-play: admin publishes packs and apps pick them up at run time. Only English is guaranteed bundled. A tenant brand config sets the theme; the host can override it at launch.
- Palettes (11 Dec): colours come from the tenant's published brand, enforced for all users. Users choose only Light, Dark or System. See [THEME_PALETTES.md](THEME_PALETTES.md).
- Option lists: admin maintains them by default. A list can be assigned to a role; then only that role and admins edit it.
- Roles: sfamm-style roles and responsibilities (§4.7). Today's fixed roles are locked system roles with the same rights.
- UI library: Android `:ui` uses the same tokens as web `packages/ui`, brand-configurable.
- Extra modules: attendance check-in, fingerprint capture (web and app), visit and collection capture.
- Routes: `/{surface}/{domain}/v{n}/...` (§4.8).
- Offline: drafts and the submit queue are configurable per journey. Submission is online first; the queue is used only when the network fails.
- Config editing: admin web editor with draft, preview, publish.
- Distribution: `mavenLocal` or Gradle composite build for now. A `publishing` block reads credentials from env only; a private registry is deferred.
- Field SDK version 1.0.0 (23 Dec).

Standing rules: APIs are English-only and users type English. No database record is deleted, only its status changes. Backend messages appear verbatim in the outcome dialog with the support strip. Never commit secrets.

## 3. Legacy sources (read only)

- sfrta React Native app: `~/Documents/gitlabs/EPA_FLUTTER/sfrta_bck`. Source of behaviour for shop visit, attendance, visit and call capture, camera and location. Port fields, messages and regexes; do not invent them. Read its `docs/google-play-location-disclosure-audit.md`: Play rejected that app because the disclosure sat inside a privacy screen and did not list features and uses.
- `android-mobi` `loadContent/getPageContent`: the server-driven pattern. Its `settings.gradle` holds repository credentials: never copy them.

## 4. Architecture

### 4.1 Modules and toolchain

`:ui` (no network, no config) ← `:core` ← `:camera`, `:location`, `:biometric` ← `:forms` (uses camera and location); `:demo` is debug-only. Versions are in `mobile/android/gradle/libs.versions.toml`. Check a new dependency with Context7; if it needs a newer AGP, Kotlin or compile SDK, report it instead of upgrading.

Web and shared files: `packages/biometric` (with `vectors/pid-vectors.json`), `packages/server-kit/src/sdk-config*.js`, `contracts/sdk-config/`.

### 4.2 Host API

- `FieldKit.init` in `Application.onCreate` with a `KitConfig` (base URL, `authProvider`, allowed origins, brand override, locale, environment).
- `authProvider(origin)` returns headers per request, so a background queue worker gets fresh ones. `null` keeps the item queued as "waiting for sign-in".
- A submit endpoint must be in the host's allowed origins **and** in the server allowlist, else `ORIGIN_NOT_ALLOWED`.
- Each module exposes an `ActivityResultContract` and a Composable entry point. Results are sealed classes, never raw exceptions.
- Sync status: `FormsKit.pendingSubmissions`. Tracking status: `LocationKit.trackingState`.
- The SDK never launches another SDK. A `hostAction` step returns to the host (for example `loanRecovery`, `startKyc`).

### 4.3 Config model

The zod schema is `packages/server-kit/src/sdk-config.js`; the JSON Schema is `contracts/sdk-config/schema.json`; Kotlin models are contract-tested against it. Conditions, rules, transforms and response mapping are specified in the [contract README](../contracts/sdk-config/README.md). Both evaluators (TS and Kotlin) must pass `validation-vectors.json`. SDK checks are for user experience; the server checks again.

- **Brand**: colour roles, shapes, type, font, logo URL, app name. Admin checks WCAG AA contrast before publishing. Precedence: host override, published brand, `packages/tokens`.
- **Strings**: configs hold message keys plus an English default, never translations.
- **Journey**: `version`, `minSdkVersion`, `steps`, `offline {drafts, queue, maxAgeHours}`, prefill, result screen, submit target.
- **Step kinds**: `capture`, `choice`, `form`, `schedule`, `review`, `submit`, `result`, `hostAction`. A submit response may override `next` with `nextStep`. Back keeps entered values.
- **Fields**: typed, with `visibleIf`, `enabledIf`, `requiredIf`, `rules`, `options` (static or a `source` id), `payloadKey`, and `sensitive` (masked, never logged or saved). Conditions are JSON logic; no scripts.
- **Submit target**: endpoint, body, file upload mode, static fields, transforms, success and message paths, session-expired mapping. Every write sends `Idempotency-Key` and `X-Request-ID`.
- An unknown field type fails with `UNSUPPORTED_CONFIG` unless the config marks it optional.

### 4.4 Backend

- BFF module `bff/src/modules/sdk/`, never mixed with agent routes. Routes are in [contracts/bff-api/openapi.json](../contracts/bff-api/openapi.json) under `/sdk/` and `/partner/sdk/`.
- A host backend gets a short-lived SDK token (30 minutes at most) server to server with a client credential (`sdk_clients`, secret stored hashed). The token is scoped to client, tenant, subject and allowed journeys.
- Published config is served with ETag and Redis cache. Submissions are re-validated with the same rules and stored in `sdk_submissions`.
- Configs and packs are `draft`, `published` or `retired`; one published row per key. Every publish, role, permission and client change is audited.
- Admin: `admin/api/src/modules/sdk-config` and `admin/web/src/sdk-config` (journey editor, preview, brand editor, publish diff), in a lazy chunk.

### 4.6 Languages

Adding a language is an admin task, with no rebuild.

- `i18n_locales`: BCP-47 tag, names, script, direction, fallback chain, status, `minCompleteness` needed before enabling.
- `i18n_packs`: one per namespace and locale, draft then publish. Namespaces: `sdk.chrome`, `sdk.journeys`, `sdk.messages`, `portal`, `admin`, `kyc`.
- ICU-style placeholders and plurals. English is the source of truth; `pnpm i18n:check` checks SDK chrome keys.
- Lookup: requested locale, its fallback chain, then the English default.
- Clients cache packs with ETag and switch language at run time. Input stays English: fields set `hintLocales = en-IN` and reject non-Latin text.
- Permissions such as `i18n.translate:<locale>` can go to a custom role.

### 4.7 Roles and responsibilities

Modelled on sfamm (`~/Documents/gitlabs/EPA_PORTALS/PORTALS/sfamm`), without its weak points (client-only checks, unenforced free-text responsibilities, no audit, no scope).

- **Permission**: fixed in code, `packages/server-kit/src/permissions.js`, `<portal>.<area>.<action>`.
- **Responsibility**: admin-defined bundle of permissions, each optionally scoped (an option list, a journey, a locale).
- **Role**: admin-defined, per portal, a set of responsibilities. Users get one or more.
- The server guards every admin route by permission and scope. The web hides (never disables) what the user may not do, and redirects an unpermitted route to the first permitted one.
- Nobody can grant a permission or scope they do not hold. System roles cannot be renamed, emptied or disabled. Disabling is a status change. Every change is audited. Maker-checker is a possible later decision.
- `backoffice_users.role` is deprecated, not dropped.

### 4.8 Service-named routes (owner decision, 10 Dec 2026)

```
/{surface}/{domain}/v{n}/{resource}
surface = who calls it: portal | app | sdk | kyc | admin | support | partner (S2S) | core-callback
domain  = what it does: auth | dmt | aeps | onboarding | forms | location | attendance | i18n | ...
```

- The surface comes first because it is the security boundary: one auth guard per prefix, and gateway limits and logs can split on it.
- The domain comes second because it is the split line for later separate services. The version is per domain.
- Health and metrics stay unprefixed. Mobile SDK URLs ship in apps that cannot be force-updated, so get them right first time.

## 5. Module contracts

### 5.0 `:ui`

Components and variants follow web `packages/ui` names where one exists. No component hardcodes a colour. Tokens come from `pnpm gen:tokens`; never hand-edit generated files. `:forms`, `:camera`, `:location`, `:biometric` and `:onboarding` use only `:ui` components.

### 5.1 `:core`

Theme, language packs, hardened HTTP client (HTTPS only, no redirects, no cache, origin allowlist, no bodies or field values in logs, typed errors), config repository (bundled, then disk, then network; pinned for a journey; `minSdkVersion` gives `SDK_UPDATE_REQUIRED`), permission flow (disclosure, prompt, denied, settings), outcome dialog with support strip, encrypted store (no plain field values on disk; `sensitive` never stored), network monitor, `FLAG_SECURE` on by default.

### 5.2 `:camera`

- `CaptureContract(CaptureRequest)` returns `Success | Cancelled | PermissionDenied | Failed`.
- Modes: PHOTO, SELFIE (one face, in the oval, straight, eyes open, enough light, not blurred; auto-capture with manual fallback; thresholds from config), LIVENESS (2–3 random challenges on the same face, then a frontal shot), BARCODE/QR (parsers `raw`, `panQr`, `upiQr`), OCR (`pan` or a config regex, editable confirm), DOCUMENT (ML Kit scanner when allowed and available, else CameraX).
- Liveness is on-device active liveness, not certified presentation-attack detection. Say so wherever it is relied on.
- Files stay app-private, EXIF GPS is stripped unless a stamp is asked for, and files are deleted on cancel and after confirmed upload.

### 5.3 `:location`

- APIs: `LocationKit`, `LocationGate`, `AddressResolver`, `PincodeLookup`, `NearbyPlacesPicker`, `TrackingController`.
- Fused provider when Play services exist, else `LocationManager`. Results are a sealed class (fix, permission denied, services off, timeout, mock blocked, unavailable).
- Geocoder locale is `en-IN`; with no result or no network the user enters the address or picks by pincode.
- Tracking: foreground service started only by a visible user action, with a persistent notification. Offline points are stored encrypted and uploaded in batches. **No `ACCESS_BACKGROUND_LOCATION`.** After reboot or force-stop it resumes only when the app is opened.
- Play policy: a full-screen disclosure immediately before the runtime prompt, not inside a privacy policy, naming the data, the features, the use and sharing, and in-use tracking. It needs an affirmative tap.

### 5.4 `:forms`

- Engine: parse and validate config, `JourneyViewModel` (checkpoint without sensitive values), step renderer, field registry that hosts can extend.
- UX bar: inline errors, scroll to first error, sticky primary action with loading, two-column rows that collapse on narrow or large-font screens, choice steps as large tiles, review with edit links, 48 dp targets, TalkBack labels.
- Options: static, or remote with disk cache so forms open offline.
- Submit: validate, upload files, build payload, POST with an idempotency key, map success and message. On network failure with queue on: store encrypted, retry with WorkManager and the same key, return `Queued`. Other errors stay on the step.

### 5.5 Fingerprint capture

- Shared: `PidOptions` builder and a hardened `PidData` parser (no DTD or external entities). Both sides run `packages/biometric/vectors/pid-vectors.json`.
- Android uses the RD Service intents (`in.gov.uidai.rdservice.fp.INFO` and `.CAPTURE`). Web uses RD Service discovery on `127.0.0.1:11100–11120`.
- Handle: no RD app, device not connected, expired certificate, L0 where L1 is required, USB detach, timeout, cancel, low quality.

### 5.6 Attendance, visit and call journeys

- **Attendance**: location gate, liveness selfie, confirm, submit to `/sdk/attendance/v1/events`. Server time is authoritative. One check-in and one check-out per day. Geofence is configured in admin and **off by default**; when on, it flags or rejects outside the radius. Mock location is rejected. Admin can correct (audited status change).
- **Visit, call, collection**: ported from sfrta `loanOverdue/.../captureCallInfo/**` and `docs/LoanCollectionScreen-APIs.md`. `visit` is a shop photo with location stamp then an outcome form; `call` is the outcome form.

## 6. Debug-only demo

`:demo` has only a debug variant, with a fake backend or local deploy switch. Simulators live in `src/debug`; release AARs must reject the simulated backend and contain no debug classes.

## 7. Shop-visit journey (must match sfrta)

`contracts/sdk-config/samples/journey-shop-visit.json` holds the fields. Flow: shop photo (back camera, no gallery) → customer type (Prospect, Existing Agent, Onboarding, Denied, or Loan Recovery as a host action) → per-type form with a shared address block and a hidden location stamp (block if missing) → schedule (date today or later, time not past today, end = start + 10 minutes) → upload photo, then submit → result. Appointment and Collection are separate journeys entered from host screens.

Engine conventions the samples rely on: the payload is the visited fields, schedule values (`schedule` as `MM/dd/yyyy`, `startTime`, `endTime`, `details`, `remarks`), host prefill (`isAppointment`, `appointmentId`), flat `latitude` and `longitude`, and the uploaded file reference under the capture step's `outputKey`. Values of steps the user left are not sent.

## 8. Limits of the current wire

- The BFF submission wire does not carry `computed` values (`distanceKm`, `address`, `joinFields`) or option flags, and the server does not recompute them.
- Attendance does not send `deviceInfo` or `livenessDetails`.
- Admin has no option-list editor, submission viewer or location-trail viewer.
- No product app starts location tracking; only `:demo` does.

## 9. Later ideas (not approved)

Device, QR and soundbox registration journeys; a shared OTP widget with SMS auto-read; a server-driven dynamic reports viewer.
