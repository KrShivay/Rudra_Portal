# Onboarding SDK and demo host: UX enhancement plan

Critique by Codex (gpt-6.2-sol) on 11 Dec 2026 from the 10 Dec SDK screenshots (`~/Documents/ai-work/Rudra/screenshots-2026-12-10-sdk/`) and the demo host on the phone. Owner brief: enhance, do not rewrite. Work queue: the project rules item 10.

Note: the SDK theme uses `#335299`; the portal brand is `--br #2742D6` (`rudra-design/tokens.css`). Batch 1 aligns them.

Reviewed all 42 English flow screenshots, the two English location captures, six Hindi samples, and the real-phone `demo_host.png`. Findings combine the 10 Dec captures and current source. Loading, offline recovery, dark mode, and larger text are proposed device checks.

## A. Ranked critique

| Severity | Screens                                                                                | Problem and user impact                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| High     | Mobile and PAN, OTP, bank lookup, eSign, re-KYC submit                                 | **Loading feedback is easy to miss.** `OnboardingNavigation` has an unlabeled startup spinner and `StepPage` adds a small spinner to a disabled button whose label stays the same. WebView, upload, and pending bank verification have their own indicators. The gap is that a slow request can look like an invalid form or a dead tap, and an agent may leave or retry without knowing whether a code was sent or an application submitted.                           |
| High     | `demo_host.png`, `get_started-en.png`, `get_started-hi.png`                            | **Both entry points look like settings.** The host shows backend and re-KYC fixture fields with two equally prominent launch buttons. The SDK spends “1 of 9” on two language radios and “Continue,” with no purpose, checklist, or time expectation. Agents first learn what they need partway through the flow.                                                                                                                                                       |
| High     | `rekyc_corrections-en.png`, `rekyc_corrections_saved-en.png`                           | **The same shop photo appears twice.** One card explains the requirement and the other has the capture action. After saving, the address card still says it needs correction. An agent can read this as two photos required or a correction that failed to save.                                                                                                                                                                                                        |
| Med      | `bank_account-en.png`, `aadhaar_method-en.png`, `review-en.png`, `esign_signed-en.png` | **The header overpromises.** “Up next” cuts off slash-separated branch names, and the bar is full at Review even though terms, signing, and submission follow. `StepLabels.kt` groups multiple screens in each stage. Make that grouping explicit so users can tell where they are.                                                                                                                                                                                     |
| Med      | Cold launch, host → SDK                                                                | **Launch has little visual continuity.** `DemoActivity` installs the system splash with a static vector, then shows a default purple Material screen before the blue SDK. The location disclosure can also be the SDK’s first visible screen. The abrupt visual change is poorly timed for a journey that asks for sensitive documents.                                                                                                                                 |
| Med      | Personal Details, Address, Documents, re-KYC Review, OTP error                         | **The frame competes with the task.** The three-line reference card pushes fields down on dense screens, and short screens leave a wide gap between instructions and action. In `documents-en.png` the long selfie action crosses the first viewport’s footer edge, while the shorter Hindi wording fits. `outcome_dialog_error-hi.png` fits as captured, but its fixed-width footer puts a long message, version details and Copy in competition at larger text sizes. |
| Low      | Launcher and splash                                                                    | **The three bars read like a chart.** The vector gives agents little visual connection to setting up or verifying an account. The small launcher icon is where a single recognizable shape matters most.                                                                                                                                                                                                                                                                |

## B. Small implementation batches

Paths below are relative to `mobile/android/`. **SDK Kotlin** means `onboarding/src/main/kotlin/dev/rd/onboarding/`, **SDK res** means `onboarding/src/main/res/`, and **Demo res** means `onboarding-demo/src/main/res/`. Reuse the existing activity, routes, theme, and components.

### 1. Give the launcher and startup a neutral identity

**Files.** Demo res `drawable/ic_launcher_foreground.xml`, `drawable/ic_splash_logo.xml`, `mipmap-anydpi/ic_launcher.xml`, `mipmap-anydpi/ic_launcher_round.xml`, `values/colors.xml`, `values-night/colors.xml`, `values/themes.xml`. SDK res `drawable/rd_ic_onboarding_mark.xml` (new), `values/rd_onboarding_styles.xml`, `values/rd_onboarding_colors.xml`, `values-night/rd_onboarding_colors.xml`. `demo/src/main/kotlin/dev/rd/onboarding/demo/DemoActivity.kt`, SDK Kotlin `OnboardingActivity.kt`, `onboarding/src/main/AndroidManifest.xml`, `onboarding/build.gradle.kts`.

**Build.** Use a white `--onbr` rounded ID-card outline with a check inside. On a 108-unit launcher viewport, draw a 50×36 card centred at (54,54), with 7-unit radius and 4-unit stroke. Draw a 5-unit round-ended check through (43,54), (51,62), (66,46). Keep the background a separate solid `--br` indigo (`#2742D6`). The existing adaptive XMLs already point to the foreground for their monochrome layer. Match the legacy round and square renders. Put the same silhouette on an indigo tile for the splash and pair it with “Agent onboarding” in Compose. Use the dark band from `tokens.css` (`#0E1430` light, `#121831` dark) to carry the portal’s mobile header into the entry surfaces. [Android adaptive icon guidance](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive).

Use the SplashScreen API in the existing starting activities. Keep the system splash only while startup config or initial session work is pending **and** within a short cap (proposed 400 ms of extra hold). Check an in-memory flag. Release on readiness, error, or the cap, then show the welcome, required location disclosure, or the Compose loading state from batch 4. `BffOnboardingRepository.start` refreshes config for new and resume launches. New-agent session creation happens later on Mobile and PAN. A re-KYC launch with a prefilled mobile can start verification during bootstrap. Preserve that routing and keep the native splash off the subsequent form requests. [Android splash guidance](https://developer.android.com/develop/ui/views/launch/splash-screen?hl=en).

**Accept.** Add launcher and cold-start captures in light and dark. Check round, squircle and themed icons, then record cold host launch and warm host → SDK on device. The new mark replaces the bars, with a clean handoff and a visible loading or error state when startup exceeds the cap.

### 2. Turn Get started into the SDK welcome

**Files.** SDK Kotlin `ui/OnboardingNavigation.kt`, `ui/StepLabels.kt`, `theme/OnboardingTheme.kt`. SDK res `values/rd_onboarding_entry_strings.xml`, `values-hi/rd_onboarding_entry_strings.xml`. `onboarding/src/testDebug/kotlin/dev/rd/onboarding/ApplicationScreensTest.kt` and `demo/src/androidTest/kotlin/dev/rd/onboarding/demo/SdkScreenshotTest.kt` for changed title or language selectors.

**Build.** Replace the contents of `LanguageScreen` within `GET_STARTED` with the mark, “Become a payment agent,” and “Verify your details and apply to offer payment services at your shop.” Follow with “What we’ll ask for”: short group labels for the enabled steps (e.g. Personal details, Business and shop, Bank account, Documents and photos), built from the backend config, no item-by-item list. Show “About 10–15 minutes to apply”. Put an `English | हिन्दी` toggle near the top and “Start application” in the existing primary action slot. Keep the toggle’s labels in their own scripts and retain `selectLocale` and `StepInput.Language`. Hide the progress bar here and start the visible count on Mobile and PAN. Keep the existing location disclosure before the OS prompt.

**Accept.** Replace `get_started-en.png` and `get_started-hi.png`. The checklist and CTA read clearly in both languages at 360 dp and 1.3× text. One tap advances through the existing route with the selected locale. Verify Back and resume as well.

### 3. Make the demo a realistic host

**Files.** `demo/src/main/kotlin/dev/rd/onboarding/demo/DemoActivity.kt`, Demo res `values/strings.xml` and `values-hi/strings.xml` (new), `demo/src/androidTest/kotlin/dev/rd/onboarding/demo/LocalDeployOnboardingTest.kt`.

**Build.** In `DemoActivity`, use the dark band, neutral wordmark and one primary “Apply to become an agent” button. Match the SDK canvas, surface and CTA colours from `tokens.css` through the host’s existing `MaterialTheme`. Move the backend switch, re-KYC reference and mobile, test re-KYC launcher, and raw result details into a collapsed “Developer settings.” Show a plain-language result on the landing page after return, such as “Application under review.” Keep the existing `OnboardingContract`, request options and backend defaults. Update the device test to open settings before using the switch.

**Accept.** Replace `demo_host.png` and add a settings-open capture. The first frame leads with one agent action. Both backend modes and re-KYC still launch, and Pending and Location Denied still return to the host.

### 4. Make waits visible where they happen

**Files.** SDK Kotlin `flow/OnboardingViewModel.kt`, `ui/OnboardingNavigation.kt`, `ui/OnboardingComponents.kt`, `ui/ContactScreens.kt`, `ui/ApplicationForms.kt`, `ui/ApplicationScreens.kt`, `ui/DocumentCapture.kt`. SDK res `values/rd_onboarding_strings.xml`, `values-hi/rd_onboarding_strings.xml`. Add delayed capture cases in `demo/src/androidTest/kotlin/dev/rd/onboarding/demo/SdkScreenshotTest.kt`.

**Build.** Use `OnboardingViewModel.perform` and its single-operation guard to expose the active action to `StepPage` and `StepButtons`. Keep current inputs and progress visible while the next step is fetched. Give the tapped control a spinner, a stable footprint, and a localized label such as “Starting verification…”, “Checking PAN…”, or “Submitting application…”. In `HostedScreen`, label the post-sign Continue action “Submit application.” Give the initial null-step spinner a matching mark and “Preparing onboarding…”. Give IFSC and address lookups feedback beside the field. Use fixed-size, static skeletons for pending lookup results and document thumbnails, with a distinct fallback when a preview fails. Keep existing upload and WebView progress. A timeout should preserve the current form and use the existing outcome or host contract. Verify existing retry and idempotency behaviour before offering a submit retry after an unknown result.

**Accept.** Add in-flight captures based on `mobile_pan-en.png`, `bank_manual-en.png`, `bank_proof-hi.png`, `esign_signed-en.png`, and `rekyc_submit-en.png`. Recapture idle `esign_signed-en.png` with the explicit submit label. On a throttled device, repeated taps start one request, errors restore useful actions, and receipt appears on confirmed submission.

### 5. Tighten the form shell and dialogs

**Files.** SDK Kotlin `ui/OnboardingNavigation.kt`, `ui/StepLabels.kt`, `ui/OnboardingComponents.kt`, `ui/ApplicationScreens.kt`, `ui/OutcomeDialog.kt`, `theme/OnboardingTheme.kt`. SDK res `values/rd_onboarding_strings.xml`, `values-hi/rd_onboarding_strings.xml`.

**Build.** In `StepPage`, use a short stage label and count. Show “Up next” only for a single useful destination and let it wrap. Label the final stage “Review and submit” and reserve a full track for receipt. Make `Reference` a compact, wrapping support row on form screens and keep its detail on receipt. Preserve the full copied reference and give Copy a 48 dp touch target. Use `RdSectionCard` for real groups, remove the outer border from simple choice-only sections, and keep the sticky CTA and the scroll inset on long forms. Use the portal’s heading and body hierarchy within the existing bundled font setup. Use a quiet divider and secondary support footer in `OutcomeDialog`. Let Copy move below metadata when needed and keep Close reachable for long messages.

**Accept.** Recapture `bank_account-en.png`, `personal_details-en.png`, `documents-en.png` and `documents-hi.png`, `review-en.png`, and `outcome_dialog_error-en.png` and `outcome_dialog_error-hi.png`. At 360 dp and 1.3× text, check wrapping, all scrollable actions, and keyboard clearance.

### 6. Give each re-KYC correction one place to act

**Files.** SDK Kotlin `ui/ApplicationScreens.kt`, `ui/DocumentCapture.kt`. SDK res `values/rd_onboarding_strings.xml`, `values-hi/rd_onboarding_strings.xml`.

**Build.** On `REKYC_CORRECTIONS`, put each document’s reviewer reason and capture or replace action in the same `DocumentCaptureList` card, matched by document kind. Keep `Requirements` as the overview on its own screen. For a saved section, lead with Saved and move the original reviewer reason into secondary detail. Keep upload and review status distinct.

**Accept.** Replace `rekyc_corrections-en.png` and `rekyc_corrections_saved-en.png` and check their Hindi counterparts. One shop photo card carries the reason, action and status both before and after upload. The address card clearly reports that the change was saved.

### 7. Confirm Back (owner, 14 Dec 2026; wording approved)

Back (on-screen and system) from any data-entry step after the first asks for confirmation before leaving the page: "Go back? What you entered on this page and haven't continued with will be cleared. Pages you already completed stay saved." Back on the first step, and closing the journey, asks "Leave onboarding? Your progress is saved. Open onboarding again and verify the same mobile number to continue where you left off." No dialog when the page has no input, on result/under-review screens, or while busy. Behaviour confirmed in code on 14 Dec: each Continue saves that page to the BFF, and reopening after mobile OTP resumes at the server's `currentStep` (`BffOnboardingRepository.resumeStep`); the first mobile/PAN/OTP screens and unsaved input on the current page are not stored. Add a device e2e: fill three pages, close, reopen, verify the mobile, land on page four.

### 8. Field errors on the field (owner, 14 Dec 2026)

`ValidatedContinue` shows the generic `rd_invalid_input` ("Check the information and try again.") under the buttons when a required field is empty. Replace it: on Continue, every empty or invalid field gets a red border and its own message below it (for example "Enter your date of birth" under DOB), the form scrolls to and focuses the first one (reuse the existing `BringIntoViewRequester`), and server `fieldErrors` from the BFF map to the same fields. Keep `rd_invalid_input` only for errors no field owns.

## C. What to leave alone

- Keep the one-task step flow, the thumb-reachable primary CTA, and direct Edit links in review. Keep the optional-field labels, searchable pickers and manual address fallback.
- Keep masked identifiers, OTP resend timing, the explicit consent and location gates, and the hosted verification return flow. Keep backend messages and copyable support details in `OutcomeDialog`.
- Keep the camera framing guide, Retake and Upload choice, and explicit Pending, Verified and Uploaded labels. The received state already tells users their application is under review.

## D. Owner decisions (11 Dec 2026)

1. "Agent onboarding" is the temporary descriptor in the host, launcher and SDK.
2. The welcome says "About 10–15 minutes to apply"; below it, the welcome shows group labels only (owner, 11 Dec: no item-by-item list): short group labels for the enabled steps (e.g. Personal details, Business and shop, Bank account, Documents and photos), built from the backend config, no item-by-item list.
3. The SDK welcome comes before the location disclosure, so users see the purpose and choose Hindi before the permission prompt.

4. Which inputs and images are mandatory comes from the backend, never hardcoded in the SDK. Inputs already do (`fields.*.required` in the onboarding config). Required images are still a fixed list in `bff/src/modules/onboarding/flow.ts` (`requiredDocumentTypes`) and the SDK learns them only after the application is created. Batch 0 (before batch 2): add required document types per agent type to the onboarding config (admin-editable, validated in `config-validation.ts`), use them in the BFF flow. The welcome groups come from the enabled steps in the startup config.
5. Optional inputs stay optional (owner, 11 Dec): gender, marital status, religion, referral code, employee code, address line 2, address entry mode and GSTIN.
