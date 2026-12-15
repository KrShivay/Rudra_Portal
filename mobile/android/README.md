# Android Field SDK Kit

Gradle root for the P9 field SDK libraries and their debug-only standalone demo app. See [P9_FIELD_SDKS.md](../../docs/P9_FIELD_SDKS.md) for the full architecture and roadmap.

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

| Module       | Package                | Depends on                                                     | Status |
| ------------ | ---------------------- | -------------------------------------------------------------- | ------ |
| `:ui`        | `dev.rd.kit.ui`        | Compose BOM, Material 3, Foundation, Core Splashscreen         | ready  |
| `:core`      | `dev.rd.kit.core`      | `:ui`                                                          | shell  |
| `:camera`    | `dev.rd.kit.camera`    | `:core`                                                        | shell  |
| `:location`  | `dev.rd.kit.location`  | `:core`                                                        | shell  |
| `:forms`     | `dev.rd.kit.forms`     | `:core`, `:camera`, `:location`                                | shell  |
| `:biometric` | `dev.rd.kit.biometric` | `:core`                                                        | shell  |
| `:demo`      | `dev.rd.kit.demo`      | `:ui`, `:core`, `:camera`, `:location`, `:forms`, `:biometric` | shell  |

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

Placeholder — to be filled in WP9:

- HTTPS-only base URLs (no cleartext traffic, no embedded credentials).
- Release AARs contain no debug or simulated-backend classes.

## Agent app (P10)

| Module              | Package                              | Depends on                                             | Status         |
| ------------------- | ------------------------------------ | ------------------------------------------------------ | -------------- |
| `:agent:common`     | `com.application.rdagent.common`     | `:ui`, `:core`, Navigation Compose                     | scaffold       |
| `:agent:app`        | `com.application.rdagent`            | `:agent:common`, all feature modules, Activity Compose | A4 wrapper     |
| `:agent:sandbox`    | `com.application.rdagent.sandbox`    | `:agent:common`, all feature modules, Activity Compose | A4 TPIN sheet  |
| `:agent:dashboard`  | `com.application.rdagent.dashboard`  | `:agent:common`                                        | A5 dashboard   |
| `:agent:recharge`   | `com.application.rdagent.recharge`   | `:agent:common`                                        | A6 recharge    |
| `:agent:bbps`       | `com.application.rdagent.bbps`       | `:agent:common`                                        | A6 bbps        |
| `:agent:credit`     | `com.application.rdagent.credit`     | `:agent:common`                                        | A7a credit     |
| `:agent:settlement` | `com.application.rdagent.settlement` | `:agent:common`                                        | A7b settlement |
| `:agent:dmt`        | `com.application.rdagent.dmt`        | `:agent:common`                                        | A9a dmt        |
| `:agent:aeps`       | `com.application.rdagent.aeps`       | `:agent:common`, `:biometric`                          | scaffold       |
| `:agent:upi`        | `com.application.rdagent.upi`        | `:agent:common`                                        | A7a upi        |
| `:agent:pg`         | `com.application.rdagent.pg`         | `:agent:common`                                        | A9b pg         |
| `:agent:cms`        | `com.application.rdagent.cms`        | `:agent:common`                                        | A9b cms        |
| `:agent:network`    | `com.application.rdagent.network`    | `:agent:common`                                        | A7b network    |

Run from the repository root with `pnpm android:agent:test` and `pnpm android:agent:build`. The sandbox is debug-only. See [P10_AGENT_APP.md](../../docs/P10_AGENT_APP.md).

### Running `:agent:app` and developer settings

- **Debug builds** default to `https://api.v2.localhost:8443` with `rdagent.debugHostAddress` defaulting to `10.0.2.2` (override with `-Prdagent.debugHostAddress=<host-ip>`).
- **Release builds** require `-Prdagent.baseUrl=https://<your-bff-host>` and fail to configure if the property is missing.
- **Local deploy TLS (debug only)**: debug builds bundle the local deploy CA (`~/.rudra-local/ca/ca.pem`, or `-PrdagentLocalCa=<path>`) for `api.v2.localhost` in the generated debug network config, so certificate checks stay on (same mechanism as the onboarding demo). Without a CA file, install it as a user certificate on the device. Release builds never contain it.
- **Developer settings (debug only)**: long-press the brand mark on the sign-in screen to switch between **Fake backend** (in-memory `src/debug/FakeAppTransport`: captcha `2 + 3` → `5`, OTP `123456`) and **Local deploy**, toggle the 10-second background unlock timeout for testing, allow screenshots (clears `FLAG_SECURE`, applies at once, also available in the frame's developer settings), or reset fake data. Release builds exclude `FakeAppTransport` and hide developer settings (verified by `ReleaseBackendAbsenceTest`).

Run `pnpm app:generate` to regenerate the Kotlin client and `pnpm app:check` to check it against the BFF contract.
Only the generator writes to `api/generated/`.

### Session and money pipeline

`:agent:common` provides the typed app auth client, Android Keystore device and biometric keys, and the session manager. A bound device starts locked and locks again after the configured background timeout. The access token lives in memory and refresh tokens rotate through the encrypted store.

Modules submit money actions through `AgentHost.money`. Each action prompts for the TPIN and keeps the same idempotency key across retries. The encrypted pending record supports recovery for 24 hours and omits TPIN fields. When the outcome is unknown, the module directs the agent to check the report.
