# Onboarding Data Inventory

This document inventories the device, network, and location context collected by the Android onboarding SDK (`mobile/android/onboarding`), validated and stored by the BFF (`bff`), and forwarded to Core (`contracts/core-api`) and the KYC portal (`kyc/web`).

## 1. SDK Wire Data (Headers & Body `context`)

### HTTP Headers (sent on every SDK request)

| Header          | Format / Source                                                           | Max / Bounds                             | Notes                                                                                                                   |
| --------------- | ------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `X-Device-Id`   | `Settings.Secure.ANDROID_ID`                                              | 1–64 chars `[A-Za-z0-9_-]`               | Sanitized; never IMEI/serial.                                                                                           |
| `X-Install-Id`  | Random UUID (`rd_onboarding_device` `SharedPreferences`)                  | UUID v4                                  | The only value persisted by the SDK.                                                                                    |
| `X-App`         | `<package>@<versionName>+<versionCode>;sdk=<sdkVersion>`                  | Max 200 chars                            | Host app + SDK version.                                                                                                 |
| `X-Device`      | `<manufacturer>;<model>`                                                  | Max 200 chars                            | UTF-8 percent-encoded parts.                                                                                            |
| `X-OS`          | `android;<release>;<apiLevel>`                                            | —                                        | OS release and API level.                                                                                               |
| `X-Network`     | `<wifi\|cellular\|none\|other>;<carrier>`                                 | —                                        | `ConnectivityManager` (`ACCESS_NETWORK_STATE`) + percent-encoded `TelephonyManager.networkOperatorName` (may be empty). |
| `X-Geo`         | `<lat>;<lon>;<accuracyM>;<fixEpochMs>;<mock 0\|1>;<precise\|approximate>` | Lat/lon up to 6 decimals, integer metres | Omitted if location is unavailable.                                                                                     |
| `X-Geo-Address` | UTF-8 percent-encoded `geocode.line`                                      | Max 500 chars after decoding             | Omitted when `Geocoder` is unavailable or returns no line.                                                              |

### JSON Body `context` (sent on every JSON-body onboarding request)

GET requests and raw-body document uploads (`POST /sdk/onboarding/v1/application/documents`) send headers only.

- `context.device`: `{ androidId, installId, manufacturer, model }`
- `context.app`: `{ package, version, sdkVersion }`
- `context.os`: `{ name: "android", release, apiLevel }`
- `context.network`: `{ type, carrier }` (`carrier` nullable)
- `context.geo`: `{ latitude, longitude, accuracyM, fixAt, mock, precision }` (nullable; `fixAt` is ISO-8601 UTC; `precision` is `"precise"` or `"approximate"`)
- `context.geocode`: `{ line, subLocality, locality, district, state, pincode, country }` (nullable; every field nullable string; resolved via `android.location.Geocoder` with `Locale("en", "IN")`, cached per ~100 m)

When both headers and body `context` are present, the BFF verifies agreement on `androidId`, `installId`, `latitude`/`longitude` (6 decimals), `mock`, and `precision`, returning `422 VALIDATION_ERROR` on mismatch.

## 2. BFF Storage, Audit, and Redaction

- **Postgres (`onboarding_request_context`, migrations 0038 and 0039)**:
  - One row is inserted per matched `/sdk/onboarding/v1/*` request after the response (including pre-OTP calls, errors, and calls without context).
  - Columns: `id`, `application_id`, `session_id`, `challenge_id`, `request_id`, `route` (matched Fastify template), `method`, `android_id`, `install_id`, `app`, `device`, `os`, `network_type`, `carrier`, `latitude`, `longitude`, `accuracy_m`, `precise`, `mock`, `fix_at`, `geocode` (JSONB), `server_ip` (from Fastify `request.ip` trusted-proxy resolution, never from a client header), `created_at`, `status` (`active` by default or `retention_expired`), and `status_changed_at` (null until marked).
  - Indexed by `(application_id, created_at)` and by `created_at` for `active` rows. The hourly `onboarding-retention` job uses the partial index to find older active rows in batches.
- **Redis**: holds ephemeral onboarding session/OTP/rate-limit state only; raw device/geo context is not persisted in Redis.
- **Audit events**:
  - `onboarding.location.mock_blocked` is recorded when `ONBOARDING_BLOCK_MOCK_LOCATION` (default `true`) is enabled and `mock` is `true` (returns `403 MOCK_LOCATION_BLOCKED`).
  - Step audit metadata includes `deviceInstallId` and `geoMock` without raw coordinates or address lines.
- **Logs & redaction**:
  - BFF (`bff/src/platform/logger.ts`) and Admin API (`admin/api/src/platform/logger.ts`) Pino loggers redact all eight `x-*` context headers, `context`, and `captureContext`.
  - The Android SDK `OnboardingLogger` never logs request headers or bodies.

## 3. Core & KYC Portal (`captureContext`)

- **Core submit** (in the Core contract since `1.0.0-draft.29`): `POST /v1/onboarding/submit` (used for both new-agent and re-KYC submit) sends `captureContext`:
  - `device`: `{ manufacturer, model, os, appVersion, installId }`
  - `geo`: `{ latitude, longitude, accuracyM, fixAt, mock, precision } | null`
  - `geocode`: `{ line, subLocality, locality, district, state, pincode, country } | null`
  - `serverIp`: string (resolved server-side)
- **Idempotency**: `captureContext` is excluded from the Core submit idempotency fingerprint so retries with a changed `serverIp` or refreshed fix replay the original receipt and retain the first request's `captureContext`.
- **KYC portal (`kyc/web`)**: `admin/api` passes `captureContext` through on KYC case detail, rendered in the **Captured at** section (geocoded address, coordinates with `± accuracy (m)`, fix time, red **Mock location** badge, **Approximate location** note, device, OS, app version, first 8 chars of install ID, server IP, or **No capture context** when absent).

## 4. Retention, Play Data Safety, and English-Only Rule

- **Retention**: The SDK persists only `installId` in SDK-private `SharedPreferences` (`rd_onboarding_device`). Server-side `onboarding_request_context` and Core `captureContext` are retained in Postgres for fraud prevention, audit, and KYC compliance. Each hour, the worker marks `onboarding_request_context` rows older than one UTC calendar month as `retention_expired` and records when their status changed. The database keeps the rows for audit and KYC review.
- **Google Play Data Safety**:
  - **Location (Precise / Approximate)**: collected during onboarding after a prominent `en`/`hi` in-app disclosure screen; used for **Fraud prevention, security, and compliance** (verifying where the agent is onboarding).
  - **Device or other IDs (`ANDROID_ID`, SDK `installId`)**: collected on onboarding requests; used for **Fraud prevention, security, and compliance**.
- **English-only API rule**: All values sent in headers, `context`, `Geocoder` (`Locale("en", "IN")`), and user-entered free text are English / Latin script. The SDK sets `hintLocales = en-IN` and blocks non-Latin characters (e.g. Devanagari) with an `en`/`hi` hint; the BFF enforces Latin script with `422 VALIDATION_ERROR`.

### Play Data safety form text

- **Data types** — Location (Precise and Approximate) and Device or other IDs (Android ID and SDK install ID).
- **Collected** — Yes. **Shared** — No. Our Core service processes the onboarding submission.
- **Purpose** — Fraud prevention, security, and compliance.
- **Required or optional** — Required for onboarding.
- **Encrypted in transit** — Yes.
- **Deletion requests** — Records are retained for regulatory KYC audit. The BFF marks device context as past retention after one month and retains the records.
