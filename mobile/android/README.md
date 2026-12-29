# Android Field SDK Kit

Gradle root for the field SDK libraries and their debug-only standalone demo app. See [FIELD_SDKS.md](../../docs/FIELD_SDKS.md) for the full architecture and roadmap.

## Toolchain

- JDK 17
- Gradle 8.11.1 (wrapper)
- Android Gradle Plugin 8.9.1
- Kotlin 2.0.21
- Compose BOM 2024.12.01
- `compileSdk = 36`, `targetSdk = 35`, `minSdk = 24`

Set `ANDROID_HOME` to your Android SDK directory.

## Build and test

```sh
cd mobile/android
./gradlew :core:testDebugUnitTest :demo:assembleDebug assembleRelease lint
```

- Debug demo APK: `demo/build/outputs/apk/debug/demo-debug.apk`
- Release AARs: `<module>/build/outputs/aar/<module>-release.aar`

## Modules

Kit and SDK modules (package, then what each depends on):

- `:ui` (`dev.rd.kit.ui`): design system. Compose BOM, Material 3, Foundation, Core Splashscreen.
- `:core` (`dev.rd.kit.core`): runtime (HTTP, config, brand, i18n, permissions, secure store). Depends on `:ui`.
- `:camera` (`dev.rd.kit.camera`): depends on `:core`.
- `:location` (`dev.rd.kit.location`): depends on `:core`.
- `:forms` (`dev.rd.kit.forms`): form and journey engine. Depends on `:core`, `:camera`, `:location`.
- `:biometric` (`dev.rd.kit.biometric`): RD-device capture. Depends on `:core`, `:ui`.
- `:onboarding` (`dev.rd.onboarding`): depends on `:core`, `:camera`, `:location`, `:forms`. See the [onboarding README](onboarding/README.md).
- `:onboarding-demo` and `:demo`: debug-only hosts.

The agent app modules are listed under [Agent app](#agent-app).

## `:ui` Design System

- Tokens are generated into `ui/src/main/kotlin/dev/rd/kit/ui/tokens/KitTokens.kt` from `packages/tokens/{fintech,tokens,palettes}.json` via `node scripts/gen-tokens.mjs` (never hand-edit).
- Runtime theming via `KitTheme(brand = KitBrand.from(palette, chrome = KitChrome()), appearance = KitAppearance.System)`: three palettes (`GraphiteEmerald` default, `EmeraldGreen`, `PetrolTeal`), `KitChrome(surfaces = Neutral|Tinted, navigation = Neutral|Brand)` (default `Neutral`/`Neutral`), and `Light` / `Dark` / `System` appearance.
- Components (`dev.rd.kit.ui.components`): `KitButton`, `KitIconButton`, `KitCard`, `KitSelectableTile`, `KitKpiCard`, `KitModalDialog`, `KitOutcomeDialog`, `KitAlertBanner`, `KitSnackbarHost`, `KitBottomSheet`, `KitTextField`, `KitSelect`, `KitSearchSelect`, `KitMultiSelectChips`, `KitCheckbox`, `KitRadioGroup`, `KitSwitch`, `KitDatePickerField`, `KitTimePickerField`, `KitDigitInput`, `KitResendTimer`, `KitStepperHeader`, `KitSegmentedTabs`, `KitStatusPill`, `KitAvatar`, `KitListItem`, `KitKeyValueList`, `KitDivider`, `KitTopAppBar`, `KitBandHeader`, `KitStickyBottomBar`, `KitEmptyState`, `KitErrorState`, `KitSkeletonBox`/`Line`/`Card`, `KitImagePreview`, `KitAppearanceSelector`.
- Brand primitives (`dev.rd.kit.ui.brand`): `KitBrandMark`, `KitSplash`, `KitSplashHold`, `KitLoadingScreen`, `KitEntryScreen`.
- Screenshot tests: `./gradlew :ui:recordRoborazziDebug` and `./gradlew :ui:verifyRoborazziDebug`.

## Host API

Hosts call `FieldKit.init(context, KitConfig(...))` once in `Application.onCreate`. See `:core` runtime below.

### `:core` Runtime (`dev.rd.kit.core`)

- **Entry point (`FieldKit`, `KitConfig`, `KitError`)**: One-time `FieldKit.init(context, KitConfig(baseUrl, authProvider, allowedOrigins, brandOverride, localeProvider, environment, secureScreens))`. Exposes `pendingSubmissions()` and `trackingState()` flows (populated by WP6/WP7).
- **HTTP (`dev.rd.kit.core.http`)**: `ApiPaths` (single constants file for all `/sdk/...` and `/partner/sdk/...` routes) and `KitHttpClient` (OkHttp TLS 1.2+, HTTPS-only, redirects disabled, cache disabled, origin allowlist, per-origin `authProvider` per request, `Idempotency-Key` on writes, `X-Request-ID`, `Accept-Language`, device context headers via `DeviceContextProvider`, redacted logging, typed `KitError` mapping).
- **Config (`dev.rd.kit.core.repo`)**: `ConfigRepository<T>` (bundled default -> disk cache with ETag -> network refresh, pinned per journey run, `minSdkVersion` gate -> `SDK_UPDATE_REQUIRED`). Bundled default brand is Graphite & Emerald + Inter.
- **Brand & fonts (`dev.rd.kit.core.brand`)**: `BrandProvider` (host override > published `/sdk/config/v1/brand` > bundled default), `FontLoader` (HTTPS-only custom font download with SHA-256 verification and disk cache, falling back to System on any failure without logging query strings), `KitAppearanceStore` (persists user Light/Dark/System only), and `KitRoot { }` composable.
- **i18n (`dev.rd.kit.core.i18n`)**: `KitStrings` (locale registry + namespace packs with ETag/disk cache, tenant-constrained `locales.enabled`, fallback chain -> English default, ICU `MessageFormat`/plurals, runtime switch and RTL layout direction without activity restart). Bundles English `sdk.chrome` only.
- **Permissions (`dev.rd.kit.core.permission`)**: `PermissionFlow` composable (rationale/disclosure -> system prompt -> denied -> permanently denied with app settings deep link and `ON_RESUME` re-check; approximate-only location state).
- **Outcome & security (`dev.rd.kit.core.ui`, `store`, `net`, `FlagSecure`)**: `KitOutcome` wrapper over `:ui` `KitOutcomeDialog` with support strip metadata; `SecureStore` (Android Keystore AES-256-GCM with AAD tamper detection, never persists `sensitive` values); `NetworkMonitor` (`isConnected`, `isValidated`, `transport`, `isMetered`); `applyKitFlagSecure` helper (on by default).
- **Debug-only fake backend**: `SimulatedBackend` in `core/src/debug` provides in-memory brand, sample journey, and EN/HI packs; `core/src/release` rejects `KitEnvironment.SIMULATED`.

### `:core` Config & Evaluator (`dev.rd.kit.core.config`)

- **Models** (`SdkConfigModels.kt`, `StepModels.kt`, `FieldModels.kt`): `kotlinx.serialization` models for `SdkConfig` (`BrandConfig`, `JourneyConfig`), `JourneyStep` (all 8 step kinds + `UnsupportedStep`), `FormField` (all 28 `FIELD_TYPES` + `FieldType.UNSUPPORTED`), `Condition`, `ValidationRule` (22 rules + `Unsupported`), `FieldTransform`, `SubmitTarget`, `CaptureRequest`, `TextRef`, and `AddressConfig` parts. Tolerant reader (`ignoreUnknownKeys = true`) so newer server configs do not crash older SDKs.
- **Evaluator** (`SdkEvaluator`): pure Kotlin evaluator (explicit `SdkEvalContext(now: Instant, timeZone: ZoneId)` — never reads system clock) with full parity with `@rd/server-kit`: `evaluateCondition`, `validateField`, `validateStep`, `resolveNext`, `applyTransforms`, `buildPayload`, `readPath`, `evaluateSuccess`, `resolveDateBound`, Verhoeff Aadhaar check, and portable regex subset validation (`portableRegexProblem` / `compilePortableRegex`).
- **Brand resolution** (`BrandResolver`): `resolveBrandColors(brand, dark)` → `:ui` `KitColors` (using `KitPalettes` + `chrome` neutral/tinted rules + `overrides`), and `contrastIssues(brand)` checking all 20 WCAG AA pairs.
- **Contract tests**: `VectorsTest` (100% of `contracts/sdk-config/validation-vectors.json`), `SchemaContractTest` (`contracts/sdk-config/schema.json` + `samples/*.json`), `SampleRoundTripTest`, and `SdkEvaluatorUnitTest` (regex subset, IST/UTC timezone edges, tolerant reader).
- **Host requirement (`minSdk < 26`)**: `:core` uses `java.time` via `coreLibraryDesugaring`. Any host app or consuming module with `minSdk < 26` must enable `isCoreLibraryDesugaringEnabled = true` and add `coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")` (or newer).

## Debug-only demo

`:demo` enables only the `debug` build type (`androidComponents.beforeVariants`), so `assembleRelease` produces no demo APK. It provides a standalone host shell for exercising the SDK modules during development.

## Security

- HTTPS-only base URLs (no cleartext traffic, no embedded credentials).
- Release AARs contain no debug or simulated-backend classes (`Release*AbsenceTest` in `:core`, `:camera`, `:location`, `:forms`, `:biometric`, run by `testReleaseUnitTest`).

### Field SDK hardening checklist

| Item                       | Where it is covered                                                                                                                                                                                                                                                                                                                                                                                        | Still manual (TEST-M, on the phone)                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Process death and rotation | `:forms` `JourneyViewModel` checkpoints step, page, history and non-sensitive values to `SavedStateHandle` (`FormsStateAndRedactionTest` round-trips a Bundle). `:location` keeps `disclosureAccepted` and `hasRequestedOnce`, `:camera` keeps lens, flash, pending file, OCR and liveness state, via `rememberSaveable` (`LocationHardeningUiTest` recreates the gate). Sensitive fields are never saved. | Rotate and kill the process during capture, tracking and submit on a real device. |
| Font scale 200 %           | One `fontScale = 2f` test per module main screen (`CameraA11yFontScaleTest`, `LocationHardeningUiTest`, `FormsA11yFontScaleTest`, `FormsUiTest`, `BiometricA11yFontScaleTest`).                                                                                                                                                                                                                            | Visual check of the live camera overlay at 200 %.                                 |
| TalkBack                   | Semantics assertions (button role, click action, enabled state). Camera icons, shutter, flash state, preview and captured image have descriptions.                                                                                                                                                                                                                                                         | A real TalkBack walk-through of every journey.                                    |
| No field values in logs    | The four modules have no `Log`, `Timber` or `println` calls. Types holding coordinates, addresses, PAN, UPI, PID and form answers override `toString` (`CameraRedactionTest`, `LocationRedactionTest`, `BiometricRedactionTest`, `FormsStateAndRedactionTest`). `:core` `Redactor` covers HTTP logs.                                                                                                       | None.                                                                             |
| Release AAR content        | `Release*AbsenceTest` scans the shipped class names for simulator, fake, debug, demo and gallery types.                                                                                                                                                                                                                                                                                                    | None.                                                                             |
| Play Data safety           | Notes below.                                                                                                                                                                                                                                                                                                                                                                                               | Owner fills the Play Console form from these notes.                               |

### Play Data safety notes per module

"Leaves the device" means sent to the Rudra BFF (or the host's configured submit target) over HTTPS. Nothing is sent to a third-party SDK. ML Kit runs on the device.

| Module                           | Data it handles                                                                                                                                                     | Leaves the device                                                                                                  | Why                                                                                          | Retention on device                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `:camera`                        | Photos, document images, QR and OCR text (PAN, UPI), selfie and liveness result; camera permission only                                                             | Only when the host app or a `:forms` field uploads the captured file                                               | Shop, document and selfie proof                                                              | Files live in app-private `filesDir/rd-kit/<session>/`; removed when the session is discarded or the host deletes them. Nothing is written to shared storage.                                                              |
| `:location`                      | Precise and approximate coordinates, accuracy, mock flag, resolved address, pincode; optional day-tracking trail (foreground service only after the user starts it) | Yes: fix with form submissions and requests (geo headers), trail batches to the tracking endpoint, pincode lookups | Visit and attendance verification, field-agent audit                                         | Trail points sit in the encrypted `SecureStore` buffer until the server acknowledges them, then are removed. Single fixes are not stored.                                                                                  |
| `:forms`                         | Form answers (name, mobile, address, anything the journey config defines), attachments, submission references                                                       | Yes: to the journey's submit target when the user submits                                                          | Capture the visit, lead or attendance record                                                 | Drafts and the offline queue are encrypted in `SecureStore`. Fields marked `sensitive` (for example Aadhaar) are never stored. Drafts expire after `offline.maxAgeHours`; queue items are removed after a successful send. |
| `:biometric`                     | Fingerprint PID block from the RD Service app, device info, quality score                                                                                           | PID goes to the host app, which sends it to the server for verification; the SDK itself never uploads or stores it | Aadhaar-based authentication (AePS, DMT, KYC)                                                | In memory only, never written to disk or saved state; `toString` is redacted.                                                                                                                                              |
| `:agent:common` (Play Integrity) | Play Integrity attestation token (device integrity, app recognition, licensing status) bound to a SHA-256 request hash                                              | Yes: sent to the Rudra BFF in `X-Integrity` on money writes; Google Play Services receives the opaque request hash | Verify genuine app and device integrity to prevent tampering and fraud on money transactions | In-memory token provider only; tokens are single-use and never persisted on device or server (only the verdict summary is audited on BFF).                                                                                 |

## Agent app

Modules are under `agent/`. Product rules and architecture: [AGENT_APP.md](../../docs/AGENT_APP.md).

- `:agent:common` (`com.application.rdagent.common`): shared session, client, money pipeline and UI. Depends on `:ui`, `:core`, `:biometric`, `:location`, Navigation Compose.
- `:agent:app` (`com.application.rdagent`): the wrapper APK. Depends on `:agent:common` and every feature module.
- `:sales:app` (`com.application.rdsales`): the Sales app. Depends on `:session`, `:location`, `:core` and `:ui`, never on an `:agent:*` module. Its `/field` calls are generated by `pnpm app:generate`.
- `:session`: sign-in session code shared by both apps (device keys, token store, signed refresh, transport).
- Feature modules (`com.application.rdagent.<name>`), each depending on `:agent:common`: `dashboard`, `recharge`, `bbps`, `credit`, `settlement`, `dmt`, `aeps` (also `:biometric`), `upi`, `pg`, `cms`, `network`, `registration`.
- `:agent:sandbox` (`com.application.rdagent.sandbox`): debug-only module picker.

Run from the repository root with `pnpm android:agent:test` and `pnpm android:agent:build`. The sandbox is debug-only. `android:agent:test` runs only the `:agent:common` and `:agent:app` debug tests; for a feature module run `./gradlew :agent:<name>:testDebugUnitTest :agent:<name>:testReleaseUnitTest`.

### Running `:agent:app` and developer settings

- **Debug builds** default to `https://api.v2.localhost:8443` with `rdagent.debugHostAddress` defaulting to `10.0.2.2` (override with `-Prdagent.debugHostAddress=<host-ip>`).
- **Release builds** require `-Prdagent.baseUrl=https://<your-bff-host>` and fail to configure if the property is missing.
- **Local deploy TLS (debug only)**: debug builds bundle the local deploy CA (`~/.rudra-local/ca/ca.pem`, or `-PrdagentLocalCa=<path>`) for `api.v2.localhost` in the generated debug network config, so certificate checks stay on (same mechanism as the onboarding demo). Without a CA file, install it as a user certificate on the device. Release builds never contain it.
- **Developer settings (debug only)**: long-press the brand mark on the sign-in screen to switch between **Fake backend** (in-memory `src/debug/FakeAppTransport`: captcha `2 + 3` → `5`, OTP `123456`) and **Local deploy**, toggle the 10-second background unlock timeout for testing, allow screenshots (clears `FLAG_SECURE`, applies at once, also available in the frame's developer settings), or reset fake data. Release builds exclude `FakeAppTransport` and hide developer settings (verified by `ReleaseBackendAbsenceTest`).

Run `pnpm app:generate` to regenerate the Kotlin client and `pnpm app:check` to check it against the BFF contract.
Only the generator writes to `api/generated/`.

### Session and money pipeline

`:agent:common` provides the typed app auth client, Android Keystore device and biometric keys, and the session manager. A bound device starts locked and locks again after the configured background timeout. The access token lives in memory and refresh tokens rotate through the encrypted store.

Modules submit money actions through `AgentHost.money`. Each action prompts for the TPIN (also on retry) and keeps the same idempotency key across retries. The encrypted pending record supports recovery for 24 hours and omits TPIN fields. When the outcome is unknown, the module directs the agent to check the report.

## Sales app (`:sales:app`)

- Separate APK (`com.application.rdsales`), EN/HI strings in `SalesStrings.kt`, prominent tracking disclosure (`SalesTrackingDisclosureScreen`) before the tracking permission prompt, and DPDP employee consent notice (`SalesConsentNoticeScreen`, local version tracking via `EmployeeConsentStore`).
- Play Store declarations, merged release manifest permission table, Data safety answers, and reviewer access notes live in PLAY-2.md.
