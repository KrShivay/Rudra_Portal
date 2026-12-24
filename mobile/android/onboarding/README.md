# Android onboarding SDK

Part of the `mobile/android` Gradle project. `:onboarding` is the Kotlin and Compose AAR under `dev.rd.onboarding` (built on `:core`, `:camera`, and `:location`). `:onboarding-demo` is a host app that launches new-agent and re-KYC and displays the typed result.

## Build and test

Use JDK 17, Android platform 35 and Android SDK Build Tools 35.0.0. Set `ANDROID_HOME` to the Android SDK directory. The first run needs access to Gradle distributions, Google Maven, Maven Central and the Gradle Plugin Portal. Robolectric also fetches the API 34 test runtime from Maven Central.

```sh
cd mobile/android
./gradlew :onboarding:testDebugUnitTest :onboarding:testReleaseUnitTest :onboarding-demo:assembleDebug :onboarding:assembleRelease :onboarding:lint
```

The APK is at `onboarding-demo/build/outputs/apk/debug/onboarding-demo-debug.apk`. The release AAR is at `onboarding/build/outputs/aar/onboarding-release.aar`. The unit test report is at `onboarding/build/reports/tests/testDebugUnitTest/index.html`. The Compose UI tests (Mobile + PAN, Aadhaar OTP, bank) run in that same JVM test task through Robolectric.

Use the demo app with approximate location permission, a synthetic mobile/PAN/email, and code `123456` for both challenges. Both journeys return `Pending` after the acknowledgement. The demo's default "Fake backend" switch position uses a reserved HTTPS URL and makes zero network requests. The "Local deploy" position talks to the real BFF (see Demo app and local deploy).

## Host API

Depend on `:onboarding` as a Gradle module during development. When distributing the AAR, publish its dependency metadata or declare the required AndroidX, coroutines and serialization dependencies in the host. The library uses min SDK 24 and compile and target SDK 35. The host sets the installed application's target SDK. The demo also targets 35.

Register `OnboardingContract` with Activity Results before launch.

```kotlin
private val onboarding = registerForActivityResult(OnboardingContract()) { result ->
    when (result) {
        is OnboardingResult.Pending -> showPending(result.applicationRef)
        OnboardingResult.Completed -> showCompleted()
        OnboardingResult.Rejected -> showRejected()
        OnboardingResult.Cancelled -> showCancelled()
        OnboardingResult.LocationDenied -> showLocationDenied()
        is OnboardingResult.Failed -> showFailure(result.code)
    }
}

// Pass OnboardingMode.ReKyc() (or ReKyc(reference)) for an existing agent,
// NewAgent also resumes an existing application after mobile OTP.
onboarding.launch(
    OnboardingRequest(
        mode = OnboardingMode.NewAgent,
        baseUrl = environmentBaseUrl,
        locale = OnboardingLocale.EN, // HI is also supported.
    ),
)
```

`OnboardingRequest` accepts optional `prefillMobile`, `prefillPan` and `prefillIdentifier` (a legacy mobile or PAN prefill). Valid values populate editable fields. The environment URL must use HTTPS and contain no credentials, query or fragment. The SDK activity is private to the embedding app and the contract creates the explicit intent.

`LegacyLaunchAdapter.toRequest(intent, baseUrl, locale)` reads `mobileNoEta` and `panNoEta` as prefills and `sessionRefString` as the optional re-KYC reference. An `isRekycJourney` value without `sessionRefString` launches `OnboardingMode.ReKyc(null)` (resolved by mobile on the BFF). The adapter ignores `deeplinkString`, `agentID` and `userName` because the typed request has no client-controlled route, employee-code or display-name field. Feed the translated request to the same typed launcher.

`toLegacyResult` emits `RESULT_OK` with `REQUEST_RESULT` set to `Completed`, `Pending`, `LoanReject` for `Rejected`, or `loactionPermissionDenied` for `LocationDenied`. `Cancelled` and `Failed` fall back to bare `RESULT_CANCELED` in the legacy format. `fromLegacyResult` reads the same names. When decoding a legacy `Pending`, it uses the reference attached by this adapter or an explicit reference supplied by the host. If neither is available it returns `Failed("LEGACY_PENDING_WITHOUT_REFERENCE")`.

## Flow and theme

The ViewModel exposes repository state through StateFlow. The Navigation Compose graph renders the current step, and Continue forwards only a transition offered by the repository. Back and "edit" links also go through the repository. The fake repository (`FakeOnboardingRepository`) mirrors the Core draft.20 onboarding contract names and the simulator rules:

- PAN ending `M` returns a name mismatch (declaration step), ending `F` an inactive PAN (blocked).
- Bank account ending `2` is pending then match, `3` pending then failure, `4` immediate mismatch, `5` pending then mismatch.
- Mobile ending `7` makes the first eSign fail, `8` cancel; the retry succeeds. A failed or cancelled eSign returns to the consent step.
- PAN ending `W` fails and `X` cancels the hosted identity wallet.
- Aadhaar OTP, mobile and e-mail codes accept `123456`. Use Aadhaar `234567890124` (valid Verhoeff checksum) in the demo.

Screens cover the approved new-agent flow: PAN check and name declaration, personal details, Aadhaar (online OTP or hosted wallet), address with pincode lookup, declarations, business details with optional GSTIN, documents and photos (CameraX), bank (manual with IFSC lookup, or cheque/passbook photo with prefilled fields), penny drop, review with edit links, consent plus eSign, and the received screen that returns `Pending`. Re-KYC shows a requirements screen listing sections and documents with reasons; only those steps are editable; submit returns `Pending`.

The SDK uses the same Get started screen for new and returning applicants. A language selection takes effect immediately. Enter mobile and PAN, then verify the SMS code. The BFF sends new applicants to account type, resumes drafts at the first incomplete step, shows a read-only status for pending submissions, opens corrections for a rejection, or shows Already registered. Application screens show a short support reference with a Copy action. Where available, they also show masked mobile and PAN. A `Pending` result carries an opaque `applicationRef` for support.

Camera captures go to `filesDir/rd-onboarding/<id>/`, are compressed to JPEG (max 2048 px, quality 70, at most 5 MiB), previewed with retake, and deleted after upload, on cancel and when the session ends. Hosted wallet and eSign pages open in a hardened in-app WebView by default (JavaScript enabled only when needed, no JS bridges, no file/content/mixed-content access, Safe Browsing on, third-party cookies off, downloads blocked, SSL errors fail closed, cookies/storage/cache cleared on step exit) and return automatically on `returnUrl`. Only when the backend returns `openInBrowser: true` for an attempt does the SDK launch AndroidX `AuthTabIntent` (falling back to Custom Tabs if unsupported) instead of the WebView; there is no automatic browser fallback on WebView errors or blocked navigations and no user-facing "Open in browser" button. Every top-level URL is checked against the attempt's `allowedOrigins`; when the host also passes `OnboardingRequest.hostedOrigins`, the SDK restricts navigations to the intersection of both origin sets (`ONBOARDING_REDIRECT_ORIGINS` is superseded by `HOSTED_PROVIDERS`). Hosted steps are polled on resume and immediately when the return URL is intercepted. In-progress text is kept in `SavedStateHandle` (never the Aadhaar number, OTPs or account numbers) so process death can resume at the repository checkpoint.

`theme/OnboardingTheme.kt` maps the generated portal colors in `packages/tokens/src/index.ts` to Material 3. The light scheme uses `primary`, `primaryTint`, `accent`, `canvas`, `surface`, `text`, `controlBorder` and `danger` with their related contrast and container tokens. The dark scheme uses `primaryDarkMode`, `primaryTintDark`, `accentMuted`, `canvasDark`, `panelDark`, `textDark`, `textMutedDark`, `controlBorderDark`, `lineDark` and `dangerDarkMode`. Typography translates the generated size scale to sp and the tight and normal line-height ratios to 1.25 and 1.5. The SDK bundles the existing Nunito body faces and uses system sans-serif for the heading role mapped to Poppins on the portal. The bundled Nunito license is under `META-INF`. The extra-small through extra-large shapes use the portal 4, 6, 8, 12 and 16 px radii as dp. Android font scaling remains enabled.

## Security baseline

- The SDK enforces HTTPS-only base URLs: a non-https `baseUrl` returns `OnboardingResult.Failed("INSECURE_BASE_URL")` at launch. The library manifest does not set `networkSecurityConfig`, `usesCleartextTraffic` or any backup attribute, so it never overrides the host. Hosts should keep cleartext traffic denied.
- The SDK uses no persistent session or identity storage and no logging of field values. The only persisted SDK value is an `installId` (a random UUID generated once in SDK-private `SharedPreferences` `rd_onboarding_device`). Session state lives in the activity's retained ViewModel and its repository instance until exit. After process death the SDK restores only a checkpoint without credentials, full identifiers or image bytes; otherwise it returns `Failed("SESSION_EXPIRED")`.
- The SDK sets `FLAG_SECURE` on its activity (all screens) before rendering and disables platform autofill for its view tree on API 26+. Before requesting location permission, it shows a prominent in-app disclosure screen (`en`/`hi`) explaining that location is used to verify where the agent is onboarding. It then requests `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION`, accepts approximate access (`precision: "approximate"`), and returns `LocationDenied` on denial. CAMERA is requested only when a capture screen opens, and `ACCESS_NETWORK_STATE` is used only for network transport type (no `READ_PHONE_STATE`, no Play Services).
- Hosted identity and eSign pages are restricted to the BFF attempt's allowlisted https origins (further intersected with `OnboardingRequest.hostedOrigins` when provided); off-list navigations and SSL errors are blocked inside the WebView.

### Device, location, mock policy, and English-only input

- **Headers on every request** (never printed by OkHttp/SDK logging): `X-Device-Id` (`Settings.Secure.ANDROID_ID`), `X-Install-Id` (SDK install UUID), `X-App` (`<package>@<versionName>+<versionCode>;sdk=<sdkVersion>`), `X-Device` (`<manufacturer>;<model>` percent-encoded), `X-OS` (`android;<release>;<apiLevel>`), `X-Network` (`<wifi|cellular|none|other>;<carrier percent-encoded>`), `X-Geo` (`<lat>;<lon>;<accuracyM>;<fixEpochMs>;<mock 0|1>;<precise|approximate>`), and `X-Geo-Address` (percent-encoded UTF-8 address line from `Geocoder` with `Locale("en", "IN")`, omitted when unavailable).
- **Body `context`**: every JSON-body onboarding request includes a top-level `context` object (`device`, `app`, `os`, `network`, `geo`, `geocode`); GET requests and raw-body document uploads send headers only. Location fixes older than 2 minutes are refreshed via platform `LocationManager` (~5 s timeout, falling back to the last fix); reverse geocoding is cached per ~100 m (`geocode: null` when unavailable).
- **Mock-location policy**: the SDK reads `policy.blockMockLocation` from start, resume, re-KYC, and token responses (default `true`). When enabled and the current fix is mock (`Location.isMock` / `isFromMockProvider`), or when any call returns `403 MOCK_LOCATION_BLOCKED`, the SDK shows a full-screen block alert (`en`/`hi`) with only **Check again** and **Exit** actions.
- **English-only input**: all SDK text fields set `hintLocales = en-IN`, validators reject non-Latin characters (e.g. Devanagari) with an `en`/`hi` "Type in English" hint, and Hindi UI placeholders display English sample values (e.g. `Ramesh Kumar`, `12 MG Road`).
- **Play Data safety notes**: the SDK collects **Precise / Approximate location** and **Device or other IDs** (`ANDROID_ID` and SDK `installId`) solely for **Fraud prevention, security, and compliance** (verifying where the agent is onboarding). See [docs/ONBOARDING_DATA.md](../../../docs/ONBOARDING_DATA.md) for the full data inventory, BFF storage, and redaction details.

### Host guidance

Merge these into the host app. The library does not attach them.

Network security config (`res/xml/network_security_config.xml`, referenced by `android:networkSecurityConfig`):

```xml
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors><certificates src="system" /></trust-anchors>
    </base-config>
</network-security-config>
```

Backup exclusions, if the host enables backups for other data (`android:fullBackupContent` and `android:dataExtractionRules`):

```xml
<full-backup-content>
    <exclude domain="file" path="rd-onboarding/" />
</full-backup-content>

<data-extraction-rules>
    <cloud-backup><exclude domain="file" path="rd-onboarding/" /></cloud-backup>
    <device-transfer><exclude domain="file" path="rd-onboarding/" /></device-transfer>
</data-extraction-rules>
```

The demo sets `android:allowBackup="false"` with its own copies of these rules.

### Demo app and local deploy

## BFF client

`OnboardingRequest.backend` selects the repository: `LIVE` (default) is `BffOnboardingRepository` against `<baseUrl>/sdk/onboarding/v1/*`; `SIMULATED` is the in-memory fake for tests and demos. `baseUrl` is the BFF origin (for example `https://api.<domain>`).

- HTTP is OkHttp 4.12.0 with kotlinx.serialization models in `dev.rd.onboarding.bff` (`BffModels.kt`). TLS 1.2+ only, no redirects, no cache.
- The applicant bearer token (`oa_...`) lives in memory only and is revoked with `POST /logout` when the session ends. The BFF has no refresh call: every authorized request slides its 15 minute idle window up to a 2 hour limit. The client tracks both and treats a passed window or a 401 as `SESSION_EXPIRED`: it opens a new mobile OTP and the application resumes at the first incomplete server step. A process death also ends the session (`SESSION_EXPIRED`), because nothing is persisted.
- Every write sends `expectedVersion` and an `Idempotency-Key` (reused for the same action until the server answers, so a retry after a dropped connection replays) and every request an `X-Request-ID`.
- Typed errors: validation, wrong or expired OTP, OTP lockout (`OTP_LIMIT_REACHED`), resend cooldown and `Retry-After`, rate limit, version conflict (the application is reloaded and the step stays), unavailable step (reload, jump to the server step), session expired (back to OTP), rejected upload.
- Documents go as a raw body to `POST /application/documents?type=&expectedVersion=` (PNG, JPEG or PDF, up to 5 MiB; not multipart). The view model deletes the local file only after the server confirms the upload.
- Penny drop, wallet, eSign and, after submit, the application status are polled with backoff (2 s to 20 s) only while the screen is resumed. The received screen ends the flow with `Completed` or `Rejected` when the status call reports a review outcome; otherwise the host gets `Pending` when the user continues.
- The live and simulated entry flows ask for account type after OTP. The live SDK calls `POST /sessions` for the unified entry and `POST /application` to create a new application. An explicit host launch in `OnboardingMode.ReKyc` still uses `POST /rekyc-sessions` with the registered mobile and optional `sourceReviewId`.
- `OpenApiContractTest` loads `contracts/bff-api/openapi.json` and fails when a field or enum the SDK uses is not there (or the server can send an enum value the SDK cannot decode). Run `pnpm api:generate` first after BFF route changes.

## Demo app and local deploy

The SDK uses HTTPS. The demo's debug network config is generated from `demo/src/debug/network_security.xml` and trusts user-installed CAs through `debug-overrides`. The demo has a switch. "Fake backend" runs the simulator with no network. "Local deploy" sends `baseUrl = https://api.v2.localhost:8443` with `debugHostAddress = 10.0.2.2`: nginx routes by host name and listens on the host's loopback, which the emulator reaches at `10.0.2.2`, so the SDK resolves `api.v2.localhost` to `10.0.2.2` while TLS still checks the certificate for `api.v2.localhost`. The SDK honors `debugHostAddress` only when the host app is debuggable. Use the local deploy CA as described below. The deploy must run the BFF with a fake SMS and e-mail sender (non-production). If you configure `HOSTED_PROVIDERS`, include the simulator/local proxy origin used for hosted steps. For re-KYC enter a pending-reviewable `reviewId` and the agent's registered mobile.

## Emulator e2e

- Use JDK 17, the Android SDK and build tools listed above, platform-tools, and an AVD named `Pixel_9_Pro` (API 36 supported by the runner's CA setup).
- Use Node 22 or newer, the installed pnpm workspace dependencies, and `sops` with the local deploy's age key. Start a current local deploy with the BFF, Core simulator and test inbox enabled. The runner checks `https://api.v2.localhost:8443/readyz`. See the [local deployment runbook](../../../deploy/RUNBOOK.md).

From the repository root, with `ANDROID_HOME` set:

```sh
pnpm test:onboarding:emulator
```

The runner reuses `Pixel_9_Pro` or starts it headless. It runs `adb -s <serial> reverse tcp:3999 tcp:3999` and launches the connected test on that emulator. It collects the Gradle log and any new HTML and XML results under `mobile/android/onboarding/build/emulator-e2e/run.*`, removes its reverse mapping, and stops the relay. The emulator stays running. The relay binds to `127.0.0.1:3999`, consumes codes from the local Redis test inbox, and accepts only `99991xxxxx` mobiles or `@example.test` emails. The demo's debug network config permits cleartext only for `localhost`, where the test reaches the relay.

Android API 36 installs user CAs through Settings. The headless runner uses `-PonboardingLocalCa="$HOME/.rudra-local/ca/ca.pem"` (or the CA under `LOCAL_ROOT`) to bundle the public CA in generated debug resources scoped to `api.v2.localhost`. For manual use without the Gradle property, push the public certificate with `adb push "$HOME/.rudra-local/ca/ca.pem" /sdcard/Download/rudra-local-ca.crt`, then select it in **Settings → Security → Encryption and credentials → Install a certificate → CA certificate**.

The test drives the demo's **Local deploy** switch and submits a new agent through the SDK. It verifies mobile and email with the relay, chooses Aadhaar OTP with the simulator code, fills the applicant forms, and uploads generated JPEGs through preview and upload. A debug-only hook supplies the images in place of CameraX. It uses the cheque/passbook route to exercise bank proof, IFSC lookup and a pending penny drop. After accepting terms it starts eSign in the SDK and stays on that screen. When the SDK polls after the attempt is ready, the simulator creates the signed agreement and returns success. The test then submits, asserts **Application received**, and confirms that the demo gets `Pending` with the application reference. The hosted wallet and browser pages are outside this test's coverage.

### On a physical device

Set `ONBOARDING_DEVICE` to an `adb` serial or `host:port` (for example a phone with wireless debugging) to run the same test there instead of the AVD:

```sh
ONBOARDING_DEVICE=192.0.2.10:5555 pnpm test:onboarding:emulator
```

The runner connects with `adb connect`, reverses `tcp:3999` (OTP relay) and `tcp:8443` (nginx), and builds the demo with `-PonboardingLocalHost=127.0.0.1`, so the SDK reaches `api.v2.localhost` through the reverse tunnel. The emulator default stays `10.0.2.2`. Some vendors (for example Xiaomi) also need **USB debugging (Security settings)** enabled before instrumentation can install and drive the app. `scripts/capture-screenshots.sh` also honours `ONBOARDING_DEVICE` in the same way.

## Dependencies

Beyond the base Compose stack: CameraX 1.4.2 (`camera-camera2`, `camera-view`), `androidx.browser` 1.9.0-alpha01 (Auth Tab + Custom Tabs fallback), and OkHttp 4.12.0 (the last 4.x release; 5.x was not needed; tests add `mockwebserver` 4.12.0). These are the newest versions that build with AGP 8.8.2 and compile SDK 35; later releases need AGP 8.9.1 and compile SDK 36.
