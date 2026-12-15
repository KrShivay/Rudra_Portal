# Android Agent App Parity Inventory — Part A: Shell, Auth, Home, Reports, Profile (Legacy `androidcico` → Rudra)

- **Owner rule (14 Dec 2026):** Every Rudra module must follow the legacy flow — same screens/steps, fields, validation, limits, dialogs, OTP/biometric/TPIN steps, success/pending/failure handling, receipts and reports. Only the UI and design follow Rudra. Where Rudra's standing rules (project rules) intentionally differ (6-digit TPIN on every money submit including incoming money; amount limits from server config; field errors on the field; user-facing messages in one place; APIs English-only; no DB deletes; outside providers simulated), those differences are called out as **Intentional Rule** rather than gaps.
- **Legacy baseline (read-only):** `/Users/prateek_kumar/Documents/gitlabs/androidcico` (`app`, `basemodule`, `transactionreport`, `nyemodule`, `autoconnectsdk`, `spinnerdialog`, `scripts`; ignoring `build/`, `outputs/`, IDE XMLs).
- **Rudra baseline (read-only):** `mobile/android/agent/{app,dashboard,common}/**`, `docs/P10_AGENT_APP.md`, `docs/P10_UI_AUDIT.md`, `docs/WEB_PARITY_CORE.md`, `docs/PG_PARITY.md`, `docs/SETTLEMENT_CREDIT_PARITY.md`, `docs/WEB_PARITY_BILLS.md`, `docs/WEB_PARITY_MONEY.md`, `docs/KYC_PARITY.md`, and the project's standing product rules.
- **Scope exclusions:** PG (`docs/PG_PARITY.md`), Bank Settlement & Credit Request (`docs/SETTLEMENT_CREDIT_PARITY.md`), Recharge/BBPS/LIC/Enkash (`docs/WEB_PARITY_BILLS.md`), DMT/AePS/UPI (`docs/WEB_PARITY_MONEY.md`), and KYC (`docs/KYC_PARITY.md`) are already inventoried and not repeated here.
- **Unverified items:** Legacy backend-only validation rules, dynamic `ReportHeader` / `PARAM1..N` / `DisplayText` column schemas returned by `commonApis/getNodeHeaderData` and `report/commonreportapi/app/*/report/*`, server-side `versionList` XML flags, and exact Jitsi/RM backend responses are marked **unverified** where not statically typed in client source.

---

## 0. Owner decisions and status (14 Dec 2026)

Rule: follow legacy flows, fields and validation; only UI/design follow Rudra; standing rules win. Decisions from the web parity docs (section 0 of each) apply here too.

- **Already done after this inventory was read:** pre-login posters and service highlight cards (RC2, `e66e4754`); Reports service chips, working filters and invoice preview before share (RC, `303e35b3`). Re-check those rows before building.
- **Follow legacy (owner default):** SIM binding flow on the simulated provider (disclosure, permissions, SIM pick, silent SMS, polling); forgot/reset password, change password and change TPIN (no TPIN disable); pre-login language switch, helpline and T&C link; RM Buddy (call/WhatsApp, no Jitsi) and support tickets as on web; commission / My Plan screen; certificates under Terms & documents; device list and revoke; FCM push (simulated provider); root / Play Integrity block.
- **Taken from the review's recommendations (minor):** VPN warning only if compliance requires it; no low-battery banner.
- Location check at sign-in as on web (`docs/WEB_PARITY_CORE.md` section 0): ask, explain, do not block.

## Summary Table

| Legacy Module / Area                                                                     | Rudra Target                                           | Status                                                | High  | Medium | Low   |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------- | ----- | ------ | ----- |
| `app` — Shell, Splash, Pre-login, Login, PIN/TPIN, SIM/Device Binding, Recovery          | `:agent:app`, `:agent:common`, `bff/src/modules/app-*` | Active                                                | 4     | 5      | 3     |
| `app` — Home, Menus, Notifications, Profile, Settings, Support                           | `:agent:app`, `:agent:dashboard`                       | Active                                                | 4     | 5      | 2     |
| `basemodule` — Shared Utils, `BaseDataModel`, Crypto, Room, Location, Permissions, Forms | `:agent:common`, P9 `:core` / `:ui` / `:location`      | Active (shared infra)                                 | 0     | 2      | 1     |
| `transactionreport` — Reports Hub, Date Filter, Actions (Receipt, Refund OTP, Reinit)    | `:agent:dashboard` (`ReportsScreen`), `:agent:common`  | Active                                                | 1     | 2      | 1     |
| `autoconnectsdk` — RD-Service & Bluetooth Biometric Auto-Connect                         | P9 `:biometric` (WP18) + `:agent:aeps`                 | Active (consumed as Maven AAR; Gradle line commented) | 0     | 1      | 0     |
| `nyemodule` — NYE PPI Card Activation, Cash Load & History                               | No Rudra equivalent                                    | Out of scope per P10 §3 & `WEB_PARITY_CORE`           | 0     | 0      | 0     |
| `spinnerdialog` — Searchable Single/Multi-Select Spinner Dialog                          | No Rudra equivalent (`KitSelect` / `SearchSelect`)     | Dead / unimported (not in `settings.gradle`)          | 0     | 0      | 0     |
| `scripts` — `build-and-deploy.sh` (UPI QR AAR build & ADB install)                       | No Rudra equivalent (`pnpm` + Gradle scripts)          | Dev tooling only                                      | 0     | 0      | 0     |
| **Total**                                                                                |                                                        |                                                       | **9** | **15** | **7** |

---

## 0. Owner Decisions & Intentional Standing Rules

Applied from the project rules, `docs/P10_AGENT_APP.md` (§2, §9, DR1–DR7), and the web parity §0s:

1. **App architecture & ID (`P10_AGENT_APP.md` §2):** New Compose app `com.application.rdagent` (`:agent:app` wrapper + `:agent:common` + `:agent:dashboard` + 10 service AARs), talking only to Rudra BFF `/app/*`.
2. **Device binding & App PIN (`P10_AGENT_APP.md` §2):** One active bound device per agent; binding a new device revokes the old one and alerts via SMS + push. First sign-in on a device: password → SMS OTP (or SIM binding when `app_auth_config.simBinding = required`) → App PIN setup → optional biometric enrollment (`BiometricPrompt` Class 3). Separate App PIN from web sign-in PIN.
3. **TPIN on every money submit (project rules):** Fresh 6-digit TPIN on every money submit (including incoming money: UPI collection, wallet top-up/credit request), replacing legacy 4-digit optional/toggleable TPIN. **Intentional Rule.**
4. **Reports show successful transactions only (project rules):** Java Core writes transactions only after success; no pending/failed rows or operational refund-OTP/re-initiate actions in Reports (the project rules "not planned"). Note: `P10_AGENT_APP.md` DR4 adds two-level reports (Statement ledger + full Reports with service chips, Invoice & Details). **Intentional Rule** (for omitting pending/failed/refund-OTP in Reports).
5. **Wallet balance is masked (project rules):** Shows `₹ ••••` with eye reveal + refresh; re-masks on leave/lock/timeout. **Intentional Rule.**
6. **Field errors on the field & message catalogue (project rules):** All field errors render inline below each field on Continue/Submit and scroll/focus first error; user-facing messages live in one catalogue per surface; APIs are English-only; no DB deletes; outside providers (FCM, SMS, inbound SMS) are simulated behind config. **Intentional Rule.**
7. **Mobile-specific owner decisions (`P10_AGENT_APP.md` §9, 14 Dec 2026):** Statement includes opening/closing balance; PNG receipt share (no PDF route yet); no `READ_CONTACTS` permission (manual entry + recent numbers); generic biller/category icons; HTTPS-only WebView for PG; no LIC, NYE, JRI, Enkash, Airtel AFT, OTT, POS/mPOS, or IRCTC in agent app.

---

# Part A: `:app` — Shell, Splash, Auth, PIN/TPIN, SIM/Device Binding

## A.1 Mapping & Dead / Duplicate Code

- **Legacy:** `app/src/main/java/com/rapipay/android/agent/{main_directory/FirstLauncherScreenActivity.kt, loginpager/*, baseLogin/*, newLogin/*, simbinding/*, biometric/*, appTermCondition/*}`.
- **Rudra:** `mobile/android/agent/app/src/main/kotlin/com/application/rdagent/{MainActivity.kt, AgentRoot.kt, BrandLogo.kt, AppStrings.kt, AppAgentBiometric.kt, TpinController.kt, signin/*, frame/*}`, `mobile/android/agent/common/src/main/kotlin/com/application/rdagent/common/session/*`, `bff/src/modules/app-auth/*`.
- **Legacy duplicates / dead:**
  - `newLogin/` vs `baseLogin/`: `baseLogin` (`LoginBaseActivity`, `LoginFragment`, `PinRegistrationFrag`, `PinVerificationFrag`, `SimBindingProgressFragment`) is the active auth flow; `newLogin/` only contributes `ForgotPasswordActivity`, `UpdatePasswordActivity`, `NewChangePasswordFragment`, and `NewEnableDiablePinFragment`.
  - Jitsi SDK imports in `MainActivity.kt:131-135` and `ProfileBottomSheetF` video meeting are commented out or gated by `UserInfo.getJistiVideoConference`.

## A.2 Who Uses It and How It Is Reached

- **Roles / Flavor:** Only Gradle flavor `Agent` (`ROLL="Agent"`, `APPTYPE=3`, `USERTYPE="Rapipay"`).
- **Entry flow (in order):**
  1. `FirstLauncherScreenActivity` (`MAIN`/`LAUNCHER` in `app/src/main/AndroidManifest.xml`).
  2. If `notificationTitle` extra present → `OnNotificationClickActivity`; else after 1500ms → `PagerActivity`.
  3. `PagerActivity`: pre-login landing with banners, language picker, T&C, helpline, QR scan, Onboarding (`MobiFragmentLoadActivity`), `Login with RMN` (`LoginBaseActivity` default), or `Login with PIN` (`LoginBaseActivity` with `Const.SESSION = true`).
  4. `LoginBaseActivity` hosts `LoginFragment` → (`SimSelectionBottomSheet` → `SimBindingProgressFragment` if SIM binding `201`, else OTP) → `PinRegistrationFrag` → `PinVerificationFrag` → `MainActivity`.
  5. `ForgotPasswordActivity` (reached from `LoginFragment` "Forgot Password") → `UpdatePasswordActivity`.
- **Rudra today:** `MainActivity` → `AgentRoot` → `SignInFlowScreen` (`LOGIN` → `OTP` or `SIM_BINDING_UNAVAILABLE` → `PIN_SETUP` → `BIOMETRIC_OFFER` → `UNLOCK` → `AppFrameScreen`).

## A.3 Feature Inventory (Legacy `:app` Shell & Auth)

1. **Splash (`FirstLauncherScreenActivity.kt:25-113`):**
   - Locks portrait; checks `RootUtil.isDeviceRooted` (if rooted: toast `R.string.rooted_device`, `finish()`, `exitProcess(0)`).
   - Displays `R.drawable.rapipay_logo` and `"V - <versionName>"`.
   - Clears notifications on `onResume`; routes to `OnNotificationClickActivity` (if push extras) or `PagerActivity` after 1500ms.
2. **Pre-Login Landing (`PagerActivity.kt:89-320`):**
   - **Language Spinner:** 6 languages (`English`, `हिन्दी`, `Malayalam`, `Tamil`, `Kannada`, `Telugu`), saved in `LocalStorage["current_language"]`.
   - **Banners ViewPager:** Calls `POST login/wlDomainDetails` (`WebConfig.NEWPAGEURL`) with `domainName`, `loginId: ""`, `clientIp`, `typeMobileWeb: "mobile"`. Auto-scrolls every 3s after 5s delay.
   - **Device Checks (`onResume`):** Prompts to enable Location if disabled; shows red `Snackbar` if VPN (`TRANSPORT_VPN`) is active or battery `< 20%`.
   - **Biometric Auto-Unlock (`onResume`):** If `confirmPinHashedValue` is non-empty and `isBiometricEnabled == "YES"`, launches `InitialScreen.showBiometricPromptForDecryption(this)` (`BIOMETRIC_WEAK`).
   - **Actions:** `Login with RMN`, `Login with PIN`, `New Agent? Register` (`mobiLogin` → `MobiFragmentLoadActivity`), `QR` (`ValidateQRBarCodeScanner`), `T&C` (`TermAndCondionActivity`), `Call` (`tel:+91-120-6366034`).
3. **RMN + Password Login (`LoginFragment.kt:55-461`, `LoginModelViewModel.kt:254-319`):**
   - **Pre-checks (`mCheckCredentials`):** Blocks if `latitude == "0.0"` or offline.
   - **Fields:**
     - `inputUser` (RMN): required, 10 digits, `ValidationBase.mobileValidation` (`[6-9]\d{9}`). Inline error on field.
     - `inputPass` (Password): required, non-empty. Sent hashed via `ImageUtils.encodeNewSHA256(pass)`.
   - **API:** `POST simBinding/mobileLogin` (`WebConfig.newLogin`). Body: `latitude`, `longitude`, `rmn`, `password` (SHA-256), `domainName`, `appName`, `ipVersionV4`, `ipVersionV6`, `appVersion`, `additionDeviceInfo`.
   - **Outcomes:**
     - `200`: stores `otpRefId`, `sessionKey`, `sessionReferenceNumber`, `agentMobileNo`; navigates to `PinRegistrationFrag`.
     - `201` (SIM Binding required): receives `body` (SMS payload), `mobileNumber` (VMN), `urno`.
4. **SIM Binding (`LoginFragment.kt:317-443`, `SimBindingHelper.kt:12-89`, `SimSelectionBottomSheet.kt:24-245`, `SimBindingProgressFragment.kt:22-137`):**
   - Checks `SEND_SMS`, `READ_PHONE_STATE`, `READ_PHONE_NUMBERS` (Android O+). If missing, shows non-cancelable prominent disclosure dialog (`custom_layout_common`) with Agree / Decline before OS permission prompt.
   - Queries `SubscriptionManager.activeSubscriptionInfoList`. If >1 SIM, opens non-hideable `SimSelectionBottomSheet` (checks RMN match, warns if mismatch; Back shows exit confirmation dialog).
   - Sends silent SMS via `SmsManager.sendTextMessage(vmnNumber, null, smsBody, null, null)`.
   - Navigates to `SimBindingProgressFragment` (Back blocked): plays relay animation, polls `GET simBinding/bindingStatus` (`WebConfig.SIM_BINDING_STATUS`, header `urno`) up to **3 attempts, 10s apart**. `200` → success wash (2.5s) → `PinRegistrationFrag(isSimBindingFlow = true)`. `151` → retry. Timeout/error → failure wash → `LoginFragment(clearFields = true)`.
5. **PIN Registration & OTP (`PinRegistrationFrag.kt:35-250`, `LoginModelViewModel.kt:51-110`):**
   - **Fields:** `otpPinView` (6 digits, hidden when `isSimBindingFlow == true`), `pinView` (6 digits), `confirmPinView` (6 digits, must match `pinView`).
   - **Resend OTP:** Max 3 resends (`otpCounter >= 3` → error dialog).
   - **API:** `POST auth/loginOtpVerify` (`WebConfig.newPin`) or `POST simBinding/loginOtpVerify` (`WebConfig.newPinV2` for SIM binding). Body: `latitude`, `longitude`, `rmn`, `otpRefId`, `pin` (SHA-256), `otp` (SHA-512), `domainName`, `appName`, `appVersion`.
   - **Outcome:** `200` saves `sessionKey`, `sessionReferenceNumber`, `agentName`, navigates to `PinVerificationFrag`.
6. **PIN Verification, Biometric Offer & Session Bootstrap (`PinVerificationFrag.kt:71-450`, `LoginModelViewModel.kt:121-252`):**
   - Displays `Agent RMN`, `Hi, <AgentName>`, `Forget PIN` (confirms & returns to `PagerActivity`), `Switch User` (confirms & clears session).
   - **Field:** `confirmpinView` (6 digits; auto-submits on length 6).
   - **Step 1:** Checks location (`latitude != "0.0"`), calls version check `POST WebConfig.LOGIN_URL` (parses XML `PROD` & `APP_UPDATE_ST`; if `APP_UPDATE_ST == "F"` and `version < prodVer`, shows force-update dialog).
   - **Step 2:** `POST auth/pinLogin` (`WebConfig.newLoginPin`) with `pin` (SHA-256) and `loginType` (`"pin"` or `"biometric"`).
   - **Step 3:** If local Room `BankRoomModel` table is empty, calls `POST CommonAPI/getBankMasterAll` and caches in Room.
   - **Step 4:** If `BiometricManager.canAuthenticate() == BIOMETRIC_SUCCESS`, saves `confirmPinHashedValue` and prompts to enable biometric (`biometricDialog()`).
   - **Step 5:** Calls `POST CommonAPI/nodeHeader` (`GET_NODE_HEADER_DATA`) → `NodeHeaderBase.saveData(...)` → launches `MainActivity`.
7. **Forgot / Update Password (`ForgotPasswordActivity.kt:42-160`, `UpdatePasswordActivity.kt:44-160`):**
   - `ForgotPasswordActivity`: `userRmn` (10-digit `[6-9]`), `userTpin` (optional 4-digit), proof radio (`PAN Card` uppercase | `DOB` `DD/MM/YYYY` | `Postal Pincode` 6 digits).
   - `UpdatePasswordActivity`: `otppinView` (6-digit OTP, SHA-512, resend timer), `new_pinView` (password complexity regex `PermissionUtil.passwordValidation`), `confirmpinView` (must match).
8. **Post-Login Security (`NewChangePasswordFragment.kt`, `NewEnableDiablePinFragment.kt`):**
   - **Change Password:** `oldPassword`, `newPassword`, `confirmPassword` (complexity validated).
   - **Enable/Disable & Change TPIN:** Switch toggle + `enterpin` (4-digit), `confirmpin`, `enterotp` (6-digit OTP with resend timer).

## A.4 Gap Table vs Rudra (`:agent:app`, `:agent:common`, `bff/src/modules/app-auth`)

| Screen / Step / Field                     | Legacy (`androidcico`)                                                                                                                         | Rudra (`:agent:app`, `bff/src/modules/app-auth`)                                                                | Severity             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------- |
| **SIM binding live flow**                 | Prominent disclosure → `SEND_SMS`/`READ_PHONE_STATE` → `SimSelectionBottomSheet` → `SmsManager` → `SimBindingProgressFragment` (3 polls × 10s) | `SignInViewModel` hits `SIM_BINDING_UNAVAILABLE` dead end (AU1; Batch RF / A8)                                  | **High**             |
| **Forgot / Reset Password**               | `ForgotPasswordActivity` (RMN + optional TPIN + PAN/DOB/Pincode) → `UpdatePasswordActivity` (OTP + new password)                               | No forgot/reset password flow in `:agent:app` or `/app/auth/v1/*`                                               | **High**             |
| **Change Password & Change/Setup TPIN**   | `NewChangePasswordFragment` & `NewEnableDiablePinFragment` in Drawer & Profile                                                                 | `ProfileSecurityScreen` has only Biometric switch; no Change Password or Change TPIN routes in `/app/auth/v1/*` | **High**             |
| **Pre-login Banners & Onboarding Launch** | `PagerActivity` shows `wlDomainDetails` banner carousel + `"New agent? Register"` (`MobiFragmentLoadActivity`)                                 | `SignInScreens` has no pre-login banner slot (AU3 / Batch RE) and no `OnboardingContract` launch (`P10` §4.6)   | **High**             |
| **Splash Root Check & App Update Gate**   | `FirstLauncherScreenActivity` blocks rooted devices; `PinVerificationFrag` checks `APP_UPDATE_ST == "F"` force update                          | No root/tamper check or server-driven force-update check                                                        | **Medium**           |
| **Pre-login Language, Support & T&C**     | `PagerActivity` has 6-lang spinner, T&C link, helpline dialer, QR scan                                                                         | `SignInScreens` has no pre-login language switcher, T&C link, or support dialer (EN/HI via drawer post-login)   | **Medium**           |
| **VPN & Low-Battery Warnings**            | `PagerActivity` warns on active VPN (`TRANSPORT_VPN`) or battery `< 20%`                                                                       | Not implemented                                                                                                 | **Medium**           |
| **Tenant Brand Logo**                     | `rapipay_logo` on splash, login, headers                                                                                                       | `KitBrandMark` renders static kit mark; `BrandConfig.logoUrl` not wired (AU2 / Batch RC)                        | **Medium**           |
| **Password / PIN / TPIN Mask Reveal**     | Standard `TextInputLayout` password toggle                                                                                                     | Missing labelled reveal on Sign-in password and digit fields (AU11 / Batch RB)                                  | **Medium**           |
| **6-digit TPIN on every money submit**    | 4-digit optional/toggleable TPIN (`NewEnableDiablePinFragment`)                                                                                | Mandatory 6-digit TPIN on every money submit (project rules)                                                    | **Intentional Rule** |
| **EN/HI vs 6 Languages**                  | 6 languages (`en`, `hi`, `ml`, `ta`, `kn`, `te`)                                                                                               | EN + HI via P9 language packs (project rules)                                                                   | **Intentional Rule** |
| **Location Gate on Login**                | Blocks login if `latitude == "0.0"`                                                                                                            | Device-bound auth does not block sign-in on GPS                                                                 | **Low**              |
| **Arithmetic vs Image Captcha**           | No captcha on mobile login                                                                                                                     | Arithmetic captcha (the project rules item 19: temporary until prod)                                            | **Low**              |
| **App PIN vs Web PIN**                    | Single PIN                                                                                                                                     | Separate App PIN (`P10` §2)                                                                                     | **Intentional Rule** |

---

# Part B: `:app` — Home, Menus, Notifications, Profile, Settings, Support

## B.1 Mapping

- **Legacy:** `MainActivity.kt`, `MainScreenFragment.kt`, `DashBoardFragmentNew.kt`, `StatementFragmentNew.kt`, `MyPlanFragment.kt`, `ProfileFragmentNew.kt`, `ProfileFragment.kt`, `ProfileBottomSheetF.kt`, `TermAndCondionActivity.kt`, `firebase/{FirebaseTokenApi.kt, MyFirebaseInstanceIdService.kt, OnNotificationClickActivity.kt}`, `aepsmetrics/AepsMetricsBubbleController.kt`, `emailverification/*`, `remitx/*`, `iibfcert/*`.
- **Rudra:** `:agent:app` (`AppFrame.kt`), `:agent:dashboard` (`DashboardModule.kt`, `DashboardScreens.kt`, `ProfileSubScreens.kt`, `PosterCarousel.kt`), `bff/src/modules/{dashboard,profile,push,support,devices,commission}/**`.

## B.2 Who Uses It and How It Is Reached

- **Main Frame (`MainActivity.kt` + `MainScreenFragment.kt`):**
  - Top bar: Hamburger (opens `NavigationView` drawer with `ExpandableListView`), Balance/Refresh, Notification/QR/Support icons.
  - Bottom Navigation (`MainScreenFragment.kt:56-96`): 4 tabs — `Home` (`DashBoardFragmentNew`), `Statement` (`StatementFragmentNew`), `My Plan` (`MyPlanFragment`), `Profile` (`ProfileFragmentNew`).
  - Navigation Drawer (`MainActivity.kt:673-823`): `Home`, `Re-KYC` (if `mCheckIsMobiKycReq()`), `Registration`, `Terms & Conditions` → `T&C / Privacy Policy`, `Credit Banks`, `Bank Settlement`, `Settings` → (`Change Password`, `Change TPIN`, `Certificate`, `Exemption Letter`, `Yes Bank Certificate`), `Account Details` → (`Bank Settlement Account`, `Lien History`), `Transaction Reports`, `Logout` card.
- **Rudra today:** `AppFrameScreen` has `ModalNavigationDrawer` (appearance, language, security, devices, terms, support, about, sign out) + 4-tab `NavigationBar` (`Home`, `Services`, `Reports`, `Profile`) + `DashboardModule` sub-pages (`PROFILE_DETAILS`, `PROFILE_SECURITY`, `PROFILE_DEVICES`, `PROFILE_TERMS`, `PROFILE_SUPPORT`, `PROFILE_REFERRALS`, `STATEMENT`, `RECEIPT`).

## B.3 Feature Inventory

1. **Home (`DashBoardFragmentNew.kt:333-540`):**
   - Categorized service grids driven by `nodeHeader` flags: `Quick Access` (horizontal), `Money Transfer`, `Cash Out`, `Added Sale List`, `Cash Collection`, `Recharge & Bill Payment`, `Insurance`, `Reports` (horizontal).
   - Live `bankDetailsLiveStatus` banner text.
   - `BannerResponse` carousel (`displayPosition` ordered, `SPECIFIC` scope priority).
   - Floating `AepsMetricsBubbleController` overlay (Home tab only; polls AEPS success metrics).
2. **Statement Tab (`StatementFragmentNew.kt:43-350`):**
   - Shows Agent Balance + horizontal balance breakdown cards (`Available-Balance`, etc.) + `Add Balance` button (launches Credit Request).
   - Fetches `GET commonApis/getNodeHeaderData`, renders expandable `REPORT_HEADER` categories → launches `ReportSelectDataActivity`.
3. **My Plan Tab (`MyPlanFragment.kt:38-160`):**
   - Shows `Popular Deals` banners + `My Commission` report links → launches `ReportSelectDataActivity`.
4. **Profile Tab & Sub-screens (`ProfileFragmentNew.kt`, `ProfileFragment.kt`, `ProfileBottomSheetF.kt`):**
   - Header: avatar, `agentName`, `agentMobileNo`, 6-language spinner.
   - Quick cards: `Add Accounts` (`AddAccountBankSettlementBaseFragment`), `My Buddy` (`GET mappingRmDetails` → `ProfileBottomSheetF` with RM name, photo, email, phone, Call dialer, WhatsApp link, and conditional Jitsi video button), `Profile Details` (`ProfileFragment` → editable profile fields + DOB picker + `POST WebConfig.LOGIN_URL_PROFILE`), `Bank Statement` (Settlement).
   - Expandable menu: `Registration`, `IIBF Certificate` (`IibfCertificateActivity`), `Terms & Conditions`, `Credit Banks`, `Whitelist Credit A/c`, `Bank Settlement`, `Settings` (`Change Password`, `Change TPIN`, `Certificate` → `CertificateActivity`, `Exemption Letter` → `ExemptionLetterActivity`, `Yes Bank Certificate` → `YesBankCertificateActivity`), `Account Details` (`Bank Settlement Account`, `Lien History`), `Transaction Reports`.
   - `emailverification/*`: Email verification OTP flow when `EMAILVERIFIED == "N"`.
5. **Notifications (`FirebaseTokenApi.kt`, `MyFirebaseInstanceIdService.kt`, `OnNotificationClickActivity.kt`):**
   - Registers FCM token via `FirebaseTokenApi.notificationApiCall(WebConfig.notificationUrl)`.
   - `MyFirebaseInstanceIdService` handles `gcm.notification.*` / `gcm.n.*` (with BigPicture image support), routes `PAYTM_QR_CALLBACK` to `EventBus` (`IntentServiceResult(10, body)`), and opens `FirstLauncherScreenActivity` → `OnNotificationClickActivity` (displays title, body, banner image).

## B.4 Gap Table vs Rudra (`:agent:app`, `:agent:dashboard`)

| Screen / Step / Field                             | Legacy (`androidcico`)                                                                                                    | Rudra (`:agent:app`, `:agent:dashboard`)                                                                                                     | Severity             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **RM Buddy & Support Actions**                    | `ProfileBottomSheetF` fetches `mappingRmDetails` (RM name, photo, phone, email, Call, WhatsApp, Jitsi)                    | `ProfileSupportScreen` is static (`agentCode`, `supportHours`, Copy button); no `/app/support/v1/*` ticket or RM buddy endpoint              | **High**             |
| **Active Devices & Revoke**                       | Single-device session via `nodeVerification`                                                                              | `ProfileDevicesScreen` shows only static `"Active"` for current device; no `/app/devices/v1/*` list/revoke                                   | **High**             |
| **Commission / My Plan**                          | `MyPlanFragment` + `MyCommission`                                                                                         | No Commission / My Plan screen or `/app/commission/v1/*` route on `:agent:dashboard`                                                         | **High**             |
| **FCM Push Service & Deep Links**                 | `MyFirebaseInstanceIdService` + `OnNotificationClickActivity` + `FirebaseTokenApi`                                        | `/app/push/v1/push-tokens` exists in BFF, but `:agent:app` has no `FirebaseMessagingService` wired (blocked on Firebase config per `P10` §9) | **High**             |
| **Certificates & Downloads**                      | `CertificateActivity`, `ExemptionLetterActivity`, `YesBankCertificateActivity`, `IibfCertificateActivity` (upload + view) | `ProfileTermsScreen` shows IIBF status read-only; no upload UI or Agent/TDS/YesBank certificate downloads                                    | **Medium**           |
| **Editable Profile Details & Email Verification** | `ProfileFragment` edits details + `emailverification/*`                                                                   | `ProfileDetailsScreen` is read-only; no edit or email verification flow                                                                      | **Medium**           |
| **Home Banners / Posters**                        | `BannerResponse` carousel on Home                                                                                         | `DashboardScreens` ignores BFF `banners` (AU3 / Batch RC)                                                                                    | **Medium**           |
| **First-Login T&C Gate**                          | `TermAndCondionActivity` + drawer entry                                                                                   | `ProfileTermsScreen` exists, but no first-login blocking gate (project rules)                                                                | **Medium**           |
| **AEPS Live Metrics Bubble**                      | `AepsMetricsBubbleController` floating widget on Home                                                                     | Not implemented (Home shows no success-rate/pending/failed stats per the project rules)                                                      | **Intentional Rule** |
| **Wallet Balance Masking**                        | Balance shown unmasked on Home & Statement                                                                                | Masked `₹ ••••` with eye reveal + refresh (project rules)                                                                                    | **Intentional Rule** |
| **Profile Hub Split & Drawer**                    | Combined `ProfileFragmentNew` + Drawer                                                                                    | Split into `ProfileScreen` hub + sub-pages + `ModalNavigationDrawer` (DR6, DR7)                                                              | **Low**              |
| **Home Service Grids**                            | 8 categorized grids in `DashBoardFragmentNew`                                                                             | `Services` tab grid (`AppFrame.kt`) + Home quick actions                                                                                     | **Low**              |

---

# Part C: `:basemodule`, `:autoconnectsdk`, `:nyemodule`, `:spinnerdialog`, `:scripts`

## C.1 Mapping & Dead / Duplicate Analysis

| Legacy Module    | Rudra Target                                          | Notes                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `basemodule`     | `:agent:common`, P9 `:core`, P9 `:ui`, P9 `:location` | Shared infra: `Const.java` (10+ backend hosts), `BaseDataModel` (`smid`, `mid`, `nodeSessionKey`, `sessionRef`, `imei`, `lat/long`, `tPin`), `GenerateChecksum` (HMAC), `RSA` / `TripleDesCipherBase` / `SecureStorage`, `BaseRoomDB` (`BankRoomModel`), `LocationHelper`, `PermissionHelper`, `CameraUtilBase` / `PhotoCustomBaseActivity`, `BluetoothFingerprintDialog`, `AadharCaptureCommonDeviceAdapter`. |
| `autoconnectsdk` | P9 `:biometric` (WP18) + `:agent:aeps`                | Commented out in `settings.gradle:15`, consumed via Maven AAR `com.rapipay.autoconnectsdk:autoconnectsdk:1.0.2`. `BiometricAutoConnectSDK` wraps USB/Bluetooth RD-service discovery, Evolute BT auto-connect, and fingerprint/iris capture.                                                                                                                                                                    |
| `nyemodule`      | **No Rudra equivalent**                               | `NyeMainActivity` (`NyeCardActivationFragment`, `NyeCashLoadFragModule`, `NyeTrxnHistFragmentModule`) calling `UTILITY_CLS_BASE_URL/nyecustomer/*`. Explicitly **out of scope** per `P10_AGENT_APP.md` §3 and `WEB_PARITY_CORE.md` D.6 Q1.                                                                                                                                                                     |
| `spinnerdialog`  | **No Rudra equivalent**                               | **Dead / unimported:** not in `settings.gradle`, not in any `build.gradle`, zero imports outside `spinnerdialog/`. Replaced by `KitSelect` / `SearchSelect`.                                                                                                                                                                                                                                                   |
| `scripts`        | **No Rudra equivalent**                               | Contains only `scripts/build-and-deploy.sh` (dev helper to build Flutter UPI QR AAR and `adb install`).                                                                                                                                                                                                                                                                                                        |

## C.2 Gap Table (`basemodule` & `autoconnectsdk` → `:agent:common` & P9 Kit)

| Capability                                     | Legacy                                                         | Rudra                                                                                         | Severity                   |
| ---------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------- |
| **RD-Service Auto-Connect**                    | `BiometricAutoConnectSDK` + `BluetoothDeviceManager`           | P9 `:biometric` is an empty shell (WP18 pending; blocks `:agent:aeps` A10)                    | **Medium** (tracked in P9) |
| **Location Helper**                            | `LocationHelper` / `SingleShotLocationProvider`                | P9 `:location` is an empty shell (WP6 pending)                                                | **Medium** (tracked in P9) |
| **Shared Crypto / Checksum / Room Bank Cache** | `GenerateChecksum`, `RSA`, `TripleDesCipherBase`, `BaseRoomDB` | Replaced by TLS + Keystore P-256 device/biometric keys (`DeviceKeys.kt`) + BFF bank directory | **Low** (Intentional)      |

---

# Part D: `:transactionreport` — Transaction Reports & Statement

## D.1 Mapping

- **Legacy:** `transactionreport/src/main/java/com/rapi/transactionreport/{BaseTransactionReportActivity.kt, fragment/TransactionReportFragment.kt, fragment/ReportSelectDataActivity.kt, viewmodel/TransactionReportVM.kt, adapter/*, transactionReportModel/*, util/*}`. Also `PassbookActivity.kt` and `MyCommission.kt` in `:app`.
- **Rudra:** `:agent:dashboard` (`DashboardModule.kt`, `DashboardScreens.kt`, `DashboardViewModels.kt` — `ReportsScreen`, `StatementScreen`, `ReceiptRouteScreen`), `:agent:common` (`ReportList.kt`, `ReceiptScreen.kt`, `ReceiptShare.kt`), `bff/src/modules/{reports,transactions,wallet}/**`.

## D.2 Who Uses It and How It Is Reached

- **Entry points:**
  1. `MainActivity` Drawer → `Transaction Reports` → `BaseTransactionReportActivity` (`TransactionReportFragment`).
  2. `StatementFragmentNew` (bottom tab) → `ReportSelectDataActivity`.
  3. `MyPlanFragment` (bottom tab) → `ReportSelectDataActivity`.
  4. `DashBoardFragmentNew` Reports horizontal strip → `BaseTransactionReportActivity` / `ReportSelectDataActivity`.
- **Rudra today:** Bottom tab `Reports` (`AppFrame.kt`) + `Statement` route (`DashboardRoutes.STATEMENT`) + `Receipt` route (`DashboardRoutes.RECEIPT_PATTERN`).

## D.3 Feature Inventory (Legacy `:transactionreport`)

1. **Report Catalogue (`TransactionReportFragment.kt:35-180`):**
   - Calls `GET commonApis/getNodeHeaderData` and parses `ReportHeader` groups → `Reports[]` (`DisplayText`, `callURL`, `isActionreq`, `isDateReq`, `ACTIONURL`, `reportName`).
2. **Report Data Screen (`ReportSelectDataActivity.kt:53-450`, `TransactionReportVM.kt:28-118`):**
   - **Filters:** `From Date` & `To Date` (`yyyy-MM-dd`, default today; shown when `isDateReq == "Y"`). Validates non-empty and `fromDate <= toDate`. Client-side search filter.
   - **API:** `GET report/commonreportapi/app/<appVersion>/report/<reqFor>?fromDate=<yyyy-MM-dd>&toDate=<yyyy-MM-dd>`.
   - **Row Actions:**
     - **Receipt / Slip:** Opens `ReceiptsActivityBCM` (`slipmodule`) with `ReceiptsPrintData`.
     - **Pending / Refund / Re-initiate / Full KYC DMT** (`PENDING_AND_REFUND`, `REINITIATE`, `FULLDMTBC`):
       - `GET commonreportapi/refundService/DMT` → OTP dialog → `POST commonreportapi/refundServiceForVerifyOtp/DMT`.
       - `POST kycdmt/generateOtpForRefund` → OTP dialog → `POST kycdmt/verifyOtpForRefund`.
       - `POST commonreportapi/reInitiateBCTxn`.

## D.4 Gap Table vs Rudra (`:agent:dashboard`, `:agent:common`)

| Screen / Step / Field                          | Legacy (`transactionreport`)                                     | Rudra (`:agent:dashboard`, `:agent:common`)                                                                                   | Severity             |
| ---------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Report Filters & Service Chips**             | Dynamic catalogue from `getNodeHeaderData` + date range + search | Service chips + service-specific filters (`search`, `kind`, `category`, `mode`) missing in `ReportsViewModel` (AU6; Batch RC) | **High**             |
| **Invoice Preview vs Immediate Share**         | Opens `ReceiptsActivityBCM` preview with Print/Share             | `onInvoiceClick` immediately shares PNG; some rows open unsupported detail endpoint (AU14; Batch RC)                          | **Medium**           |
| **Statement Opening/Closing Balance**          | `PassbookActivity` / Statement                                   | `/app/wallet/v1/wallet/statement` lacks opening/closing balance (`P10` §9 accepted)                                           | **Medium**           |
| **Date Range Persistence & 31-day Validation** | Activity-scoped dates                                            | Resets on tab switch; no inline 31-day cap check before Apply (AU7; Batch RC)                                                 | **Low**              |
| **Refund OTP / Re-initiate / Pending Rows**    | `refundService/DMT`, `reInitiateBCTxn`, pending/failed rows      | Reports show **successful transactions only**; refund OTP / re-init not planned (project rules)                               | **Intentional Rule** |

---

# Part E: Contract Impact, Build Order & Owner Questions

## E.1 Contract Impact (Core & BFF `/app/*`)

1. **Auth (`/app/auth/v1/*`):**
   - Add `POST /app/auth/v1/recover/password` & `POST /app/auth/v1/recover/password/verify` (reuse `bff/src/modules/auth` recovery + `proofs.ts`).
   - Add `POST /app/auth/v1/password/change` and `POST /app/auth/v1/tpin/change` (6-digit TPIN).
   - Wire `app_auth_config.simBinding = required` challenge + `/partner/sms/v1/inbound` simulated webhook (Batch RF / A8).
   - Add public pre-login `GET /app/public/v1/banners` (Batch RE).
2. **Profile, Devices, Support & Commission (`/app/*`):**
   - Mount `/app/devices/v1/devices` & `/app/devices/v1/devices/:id/revoke` (already in web `bff/src/modules/devices`).
   - Mount `/app/support/v1/*` (RM buddy details / support ticket create + list).
   - Mount `/app/commission/v1/*` (Commission earnings & plan).
   - Extend `/app/profile/v1/me/profile/details` (`PUT` edit + email verification) and certificate downloads (`agent-certificate`, `tds-exemption`).
   - Extend `/app/wallet/v1/wallet/statement` with `openingBalance` and `closingBalance` (`P10` §9).

## E.2 Proposed Build Order

1. **WP-APP-A1 (Auth & SIM Binding):** Finish Batch RF (`AU1` SIM binding live path on simulated inbound SMS + `SimSelectionBottomSheet` + `SimBindingProgressFragment` + prominent disclosure) and add Forgot/Reset Password + Change Password + Change TPIN to `/app/auth/v1/*` and `:agent:app` / `:agent:dashboard`.
2. **WP-APP-A2 (Reports, Statement & Banners — Batch RC/RE completion):** Finish `AU3`–`AU7`, `AU14` (service chips + filters, invoice preview, pre-login & Home banners, statement opening/closing balance).
3. **WP-APP-A3 (Profile Tools, Devices & Support):** Mount `/app/devices/v1/*`, `/app/support/v1/*`, `/app/commission/v1/*`; wire `ProfileDevicesScreen`, `ProfileSupportScreen` (RM buddy + ticket), `ProfileDetailsScreen` edit, IIBF upload + certificates, and first-login T&C gate.
4. **WP-APP-A4 (Push & Hardening):** Wire `FirebaseMessagingService` + deep-link handler in `:agent:app` (against placeholder Firebase config), root/tamper warning, VPN/low-battery/update checks, and optional `OnboardingContract` launch.

## E.3 Owner Questions

1. **Forgot Password & Change Password / TPIN in `:agent:app`:** Legacy has `ForgotPasswordActivity`, `NewChangePasswordFragment`, and `NewEnableDiablePinFragment`. **Recommendation:** Follow legacy — add Forgot/Reset Password on sign-in and Change Password + Change 6-digit TPIN in `ProfileSecurityScreen` (no TPIN disable toggle, per standing rule).
2. **Pre-login Language Switcher, Helpline & T&C on `SignInScreens`:** Legacy `PagerActivity` shows these before login. **Recommendation:** Follow legacy — add EN/HI toggle, T&C link, and support helpline on the pre-login screen.
3. **VPN & Low-Battery Warnings + Root Block:** Legacy blocks rooted devices on splash and warns on VPN / `< 20%` battery. **Recommendation:** Keep root/Play Integrity check; skip low-battery banner; keep VPN warning only if required by compliance.
4. **RM Buddy / Support & Commission Tabs:** Legacy has `mappingRmDetails` (Call/WhatsApp, optional Jitsi) and `MyPlanFragment` (Commission). **Recommendation:** Follow legacy for RM Buddy (Call/WhatsApp, drop Jitsi) and Commission/My Plan screen; reuse web `SupportPage` ticket flow.
5. **Certificates (Agent Certificate, TDS Exemption, Yes Bank Certificate):** Legacy exposes these under Settings. **Recommendation:** Follow legacy — add them under `ProfileTermsScreen` / Downloads once BFF endpoints are mounted.
