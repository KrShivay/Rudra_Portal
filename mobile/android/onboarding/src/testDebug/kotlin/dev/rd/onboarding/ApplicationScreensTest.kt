package dev.rd.onboarding

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.ApplicationDetails
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.HostedAttempt
import dev.rd.onboarding.flow.IfscLookup
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingUiState
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PincodeLookup
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.ui.CorrectionFieldLabel
import dev.rd.onboarding.ui.LocalHostedBrowserLauncher
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.AadhaarNumberForm
import dev.rd.onboarding.ui.AddressForm
import dev.rd.onboarding.ui.ApplicationStep
import dev.rd.onboarding.ui.BankForm
import dev.rd.onboarding.ui.DobField
import dev.rd.onboarding.ui.DobPicker
import dev.rd.onboarding.ui.DocumentCaptureList
import dev.rd.onboarding.ui.FormDraft
import dev.rd.onboarding.ui.OnboardingNavigation
import dev.rd.onboarding.ui.OtpScreen
import dev.rd.onboarding.ui.PersonalForm
import dev.rd.onboarding.ui.Reference
import dev.rd.onboarding.ui.Reason
import dev.rd.onboarding.ui.ResumeIdentifierScreen
import dev.rd.onboarding.ui.formatMaskedMobile
import dev.rd.onboarding.ui.formatShortSupportRef
import android.content.ClipboardManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-rUS")
class ApplicationScreensTest {
    @get:Rule val compose = createComposeRule()

    @Test fun getStartedRelocalizesTheTopBarAndContinueBeforeNavigation() {
        compose.setContent {
            val model = remember {
                OnboardingViewModel(
                    OnboardingRequest(OnboardingMode.NewAgent, "https://api.example"),
                    FakeOnboardingRepository({ 0L }),
                    { 0L },
                )
            }
            OnboardingTheme {
                OnboardingNavigation(model.state.collectAsStateWithLifecycle().value, model)
            }
        }
        compose.onNodeWithTag("step-GET_STARTED").assertTextEquals("Become a payment agent")
        compose.onNodeWithTag("step-continue").assertTextEquals("Start application")
        compose.onNodeWithTag("choice-HI").performClick()
        compose.onNodeWithTag("step-GET_STARTED").assertTextEquals("पेमेंट एजेंट बनें")
        compose.onNodeWithTag("step-continue").assertTextEquals("आवेदन शुरू करें")
        compose.onNodeWithTag("continue-application").assertDoesNotExist()
        compose.onNodeWithTag("step-continue").performClick()
        compose.onNodeWithTag("step-MOBILE_PAN").assertIsDisplayed()
    }

    @Test fun reopenedSubmissionShowsDateAndReferenceWithOnlyACloseAction() {
        entryStatus(
            StepState(
                OnboardingStep.UNDER_REVIEW, emptySet(), canGoBack = false,
                applicationRef = "550e8400-e29b-41d4-a716-446655440000",
                submittedAt = "2026-12-03T08:00:00Z",
            ),
        )
        compose.onNodeWithTag("step-UNDER_REVIEW").assertTextEquals("Under review")
        compose.onNodeWithText("Submitted on Dec 3, 2026").assertIsDisplayed()
        compose.onNodeWithTag("support-reference").assertIsDisplayed()
        compose.onNodeWithTag("top-back").assertDoesNotExist()
        compose.onNodeWithTag("step-continue").assertTextEquals("Close")
    }

    @Test fun registeredApplicantCanCloseWithoutApplicationDetails() {
        entryStatus(StepState(OnboardingStep.ALREADY_REGISTERED, emptySet(), canGoBack = false))
        compose.onNodeWithTag("step-ALREADY_REGISTERED").assertTextEquals("Already registered")
        compose.onNodeWithTag("support-reference").assertDoesNotExist()
        compose.onNodeWithTag("step-continue").assertTextEquals("Close")
    }

    private fun entryStatus(step: StepState) {
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme { OnboardingNavigation(OnboardingUiState(step = step), model) }
        }
    }

    @Test fun referenceShowsMaskedIdentityShortSupportRefAndCopiesFullId() {
        assertEquals("••••••3210", formatMaskedMobile("XXXXXX3210"))
        assertEquals("••••••3210", formatMaskedMobile("9876543210"))
        assertNull(formatMaskedMobile("bad"))
        assertEquals("550E8400", formatShortSupportRef("550e8400-e29b-41d4-a716-446655440000"))

        val fullId = "550e8400-e29b-41d4-a716-446655440000"
        var singleLine = false
        compose.setContent {
            val baseDensity = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(baseDensity.density, fontScale = 2f)) {
                OnboardingTheme {
                    Box(Modifier.width(360.dp)) {
                        Column {
                            Reference(
                                reference = fullId,
                                mobileMasked = "XXXXXX3210",
                                panMasked = "XXXXXX234F",
                                onSupportTextLayout = { singleLine = it },
                            )
                            Reason("NEW_REASON")
                        }
                    }
                }
            }
        }
        compose.onNodeWithText("Mobile ••••••3210").assertIsDisplayed()
        compose.onNodeWithText("PAN XXXXXX234F").assertIsDisplayed()
        compose.onNodeWithText("Support reference: 550E8400").assertIsDisplayed()
        compose.onNodeWithText("This item needs a correction. Contact support and share your application reference for help.").assertIsDisplayed()
        compose.runOnIdle { assertTrue("Support reference must stay on one line at 360dp / 200% scale", singleLine) }
        compose.onNodeWithTag("copy-reference").performClick()
        compose.runOnIdle {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            assertEquals(fullId, clipboard.primaryClip?.getItemAt(0)?.text.toString())
        }
    }

    @Test fun resumeIdentifierDetectsMobileAndPanAndValidatesBoth() {
        var submitted: String? = null
        compose.setContent {
            OnboardingTheme {
                Column {
                    ResumeIdentifierScreen("", false, { submitted = it }, {})
                }
            }
        }
        compose.onNodeWithTag("resume-identifier").performTextReplacement("5876543210")
        compose.onNodeWithText("Send code").performClick()
        compose.onNodeWithText("Enter a 10-digit mobile number starting with 6, 7, 8 or 9.").assertIsDisplayed()
        compose.runOnIdle { assertNull(submitted) }

        compose.onNodeWithTag("resume-identifier").performTextReplacement("ABCD12345F")
        compose.onNodeWithText("Send code").performClick()
        compose.onNodeWithText("Enter a PAN in the format ABCDE1234F.").assertIsDisplayed()
        compose.runOnIdle { assertNull(submitted) }

        compose.onNodeWithTag("resume-identifier").performTextReplacement("abcde1234f")
        compose.onNodeWithTag("detected-identifier").assertTextEquals("Detected: PAN").assertIsDisplayed()
        compose.onNodeWithText("Send code").performClick()
        compose.runOnIdle { assertEquals("ABCDE1234F", submitted) }

        submitted = null
        compose.onNodeWithTag("resume-identifier").performTextReplacement("9876543210")
        compose.onNodeWithTag("detected-identifier").assertTextEquals("Detected: 10-digit mobile number").assertIsDisplayed()
        compose.onNodeWithText("Send code").performClick()
        compose.runOnIdle { assertEquals("9876543210", submitted) }
    }

    @Test fun esignStartIntroAndHindiSelfieCopyAreDisplayed() {
        val esignStep = StepState(
            OnboardingStep.ESIGN, emptySet(), canGoBack = true,
            details = ApplicationDetails(agreementConsent = true),
        )
        val docsStep = StepState(
            OnboardingStep.DOCUMENTS, emptySet(), canGoBack = true,
            requiredDocuments = setOf(DocumentKind.SELFIE_WITH_STORE),
        )
        var step by mutableStateOf(esignStep)
        var locale by mutableStateOf(OnboardingLocale.EN)
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme { OnboardingNavigation(OnboardingUiState(step = step, locale = locale), model) }
        }
        compose.onNodeWithTag("esign-intro").assertIsDisplayed()
        compose.runOnIdle { step = docsStep }
        compose.onNodeWithText("Take a selfie with the shop or premises").assertIsDisplayed()
        compose.runOnIdle { locale = OnboardingLocale.HI }
        compose.onNodeWithText("दुकान या परिसर के साथ सेल्फ़ी लें").assertIsDisplayed()
    }

    @Test fun documentStepKeepsActivityOwnersInsideLocalizedScreen() {
        val step = StepState(OnboardingStep.DOCUMENTS, setOf(OnboardingStep.TERMS), canGoBack = true)
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme { OnboardingNavigation(OnboardingUiState(step = step), model) }
        }
        compose.onNodeWithTag("step-DOCUMENTS").assertIsDisplayed()
    }

    @Test fun localizedScreenKeepsHindiResources() {
        val step = StepState(OnboardingStep.DOCUMENTS, setOf(OnboardingStep.TERMS), canGoBack = true)
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme { OnboardingNavigation(OnboardingUiState(step = step, locale = OnboardingLocale.HI), model) }
        }
        compose.onNodeWithTag("step-DOCUMENTS").assertTextEquals("दस्तावेज़ और तस्वीरें")
    }

    @Test fun catalogueReasonsGiveActionableGuidance() {
        compose.setContent { OnboardingTheme { Column {
            Reason("KYC_DOCUMENT_MISMATCH")
            Reason("DOCUMENT_EXPIRED")
            Reason("INFORMATION_MISMATCH")
        } } }
        compose.onNodeWithText("Check that the document matches your details and upload the correct document.").assertIsDisplayed()
        compose.onNodeWithText("Upload a current, unexpired document.").assertIsDisplayed()
        compose.onNodeWithText("Check and correct the submitted details to match your documents.").assertIsDisplayed()
    }

    @Test fun serverReasonShowsItsRemarkAndAnUnknownFieldStaysPlain() {
        compose.setContent { OnboardingTheme { Column {
            CorrectionFieldLabel("shop.newThing")
            Reason("BLURRED", "Retake in daylight", reasonLabel = "Photo is blurred", remarkTag = "correction-remark-shop_photo")
        } } }
        compose.onNodeWithText("Field: Other details").assertIsDisplayed()
        compose.onNodeWithText("Photo is blurred").assertIsDisplayed()
        compose.onNodeWithTag("correction-remark-shop_photo").assertTextEquals("Remark: Retake in daylight")
    }

    @Test fun rekycUsesTheSharedConsentAndSigningScreens() {
        val terms = StepState(
            OnboardingStep.TERMS, setOf(OnboardingStep.ESIGN), canGoBack = true,
            corrections = listOf(Correction.Document(DocumentKind.BANK_PROOF, "DOCUMENT_UNREADABLE")),
        )
        var step by mutableStateOf(terms)
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme { Column { ApplicationStep(step, false, model) } }
        }
        compose.onNodeWithText("Continue").assertIsNotEnabled()
        compose.onNodeWithText("I consent to the agreement and electronic signing.").performClick()
        compose.onNodeWithText("Continue").assertIsEnabled()

        compose.runOnIdle {
            step = terms.copy(
                currentStep = OnboardingStep.ESIGN,
                allowedNextSteps = emptySet(),
                details = ApplicationDetails(agreementConsent = true),
            )
        }
        compose.onNodeWithText("Start eSign").assertIsEnabled()
    }

    @Test fun aadhaarFormNeedsConsentAndAValidChecksumBeforeSending() {
        var sent: StepInput.AadhaarStart? = null
        compose.setContent {
            OnboardingTheme { Column { AadhaarNumberForm(false, {}) { sent = it } } }
        }
        compose.onNodeWithText("Send code").assertIsNotEnabled()
        compose.onNodeWithTag("aadhaar").performTextReplacement("234567890123")
        compose.onNodeWithText("I consent to using Aadhaar OTP to verify my identity.").performClick()
        compose.onNodeWithText("Send code").assertIsEnabled().performClick()
        compose.onNodeWithText("Enter a valid 12-digit Aadhaar number.").assertIsDisplayed()
        compose.runOnIdle { assertNull(sent) }

        compose.onNodeWithTag("aadhaar").performTextReplacement("234567890124")
        compose.onNodeWithText("Send code").performClick()
        compose.runOnIdle {
            assertEquals("234567890124", sent?.aadhaar)
            assertEquals(true, sent?.consent)
        }
    }

    @Test fun bankFormNeedsIfscLookupBeforeSubmitAndNormalisesInput() {
        var submitted: BankAccount? = null
        var looked: String? = null
        compose.setContent {
            var branch by mutableStateOf<IfscLookup?>(null)
            OnboardingTheme {
                Column(androidx.compose.ui.Modifier.verticalScroll(rememberScrollState())) {
                    BankForm(
                        initial = BankAccount(), branch = branch, busy = false,
                        onLookup = { looked = it; branch = IfscLookup(it, "Sample Bank", "New Delhi") },
                        onBack = {}, submit = { submitted = it },
                    )
                }
            }
        }
        compose.onNodeWithTag("account").performScrollTo().performTextReplacement("1234567891")
        compose.onNodeWithTag("holder").performScrollTo().performTextReplacement("Sample Agent")
        compose.onNodeWithTag("ifsc").performScrollTo().performTextReplacement("sbin0000001")
        compose.onNodeWithText("Continue").performScrollTo().performClick()
        compose.runOnIdle { assertNull(submitted) }
        compose.onNodeWithText("Look up IFSC").performScrollTo().performClick()
        compose.runOnIdle { assertEquals("SBIN0000001", looked) }
        compose.onNodeWithText("Sample Bank: New Delhi").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Continue").performScrollTo().performClick()
        compose.runOnIdle {
            assertEquals(BankAccount("1234567891", "SBIN0000001", "Sample Agent"), submitted)
        }
    }

    @Test fun stepFrameShowsStepCountProgressStickyButtonAndErrorRef() {
        val step = StepState(OnboardingStep.EMAIL, setOf(OnboardingStep.EMAIL_OTP), canGoBack = true)
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                OnboardingNavigation(
                    OnboardingUiState(
                        step = step,
                        error = StepError.REQUEST_FAILED,
                        errorRequestId = "req-1234-abcd",
                    ),
                    model,
                )
            }
        }
        compose.onNodeWithTag("step-count").assertTextEquals("3 of 9")
        compose.onNodeWithTag("step-progress").assertIsDisplayed()
        compose.onNodeWithTag("step-continue").assertIsDisplayed()
        compose.onNodeWithTag("kit-outcome-dialog").assertIsDisplayed()
        compose.onNodeWithTag("kit-outcome-message").assertIsDisplayed()
        compose.onNodeWithText("Ref req-1234-abcd", substring = true).assertIsDisplayed()
    }

    @Test fun datePickerFormatsIsoDatesAndEnforcesAgeBounds() {
        val now = 1_796_292_000_000L // 2026-12-03T10:00:00Z -> 2026-12-03 IST
        val maxDob = DobPicker.maxSelectableUtcMillis(now, minAgeYears = 18)
        val exact18 = DobPicker.parseIsoMillis("2008-12-03")!!
        val under18 = DobPicker.parseIsoMillis("2008-12-04")!!
        val past = DobPicker.parseIsoMillis("1990-01-01")!!
        assertEquals("1990-01-01", DobPicker.formatIso(past))
        assertEquals(exact18, maxDob)
        assertTrue(DobPicker.isSelectableUtcMillis(past, maxDob))
        assertTrue(DobPicker.isSelectableUtcMillis(exact18, maxDob))
        assertFalse(DobPicker.isSelectableUtcMillis(under18, maxDob))
        assertFalse(DobPicker.isSelectableUtcMillis(maxDob + 86_400_000L, maxDob))

        var selected by mutableStateOf("2015-01-01")
        compose.setContent {
            OnboardingTheme {
                Column {
                    DobField(
                        value = selected,
                        busy = false,
                        nowMillis = { now },
                        minAgeYears = 18,
                        onSelect = { selected = it },
                    )
                }
            }
        }
        compose.onNodeWithText("You must be at least 18 years old").assertIsDisplayed()
        compose.onNodeWithTag("dob").performClick()
        compose.onNodeWithTag("dob-picker").assertIsDisplayed()
        compose.onNode(hasContentDescription("Switch to text input mode")).performClick()
        compose.onNode(hasText("Date", substring = true) and hasSetTextAction()).performTextReplacement("01011990")
        compose.onNodeWithTag("dob-confirm").performClick()
        compose.runOnIdle { assertEquals("1990-01-01", selected) }
        compose.onNodeWithText("You must be at least 18 years old").assertDoesNotExist()
    }

    @Test fun searchablePickerFiltersLongListsAndDocumentCardOpensViewer() {
        val postal = PincodeLookup("560001", "Karnataka", "Bengaluru Urban", listOf("East", "South"))
        val step = StepState(
            OnboardingStep.ADDRESS,
            setOf(OnboardingStep.DECLARATIONS),
            canGoBack = true,
            postal = postal,
            details = ApplicationDetails(
                address = Address("1 Road", null, "560001", "", "", ""),
                documents = mapOf(DocumentKind.SHOP_PHOTO to "doc-1"),
            ),
            requiredDocuments = setOf(DocumentKind.SHOP_PHOTO),
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                Column(androidx.compose.ui.Modifier.verticalScroll(rememberScrollState())) {
                    AddressForm(FormDraft(step, model), false, model) {}
                    DocumentCaptureList(step, false, model)
                }
            }
        }
        compose.onNodeWithTag("postal-state").performScrollTo().performClick()
        compose.onNodeWithTag("postal-state-search").assertIsDisplayed().performTextInput("Karn")
        compose.onNodeWithTag("postal-state-option-Karnataka").assertIsDisplayed().performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        compose.onNodeWithTag("postal-state-search").assertDoesNotExist()

        compose.onNodeWithTag("status-SHOP_PHOTO").performScrollTo().assertTextEquals("Uploaded").assertIsDisplayed()
        compose.onNodeWithTag("thumbnail-SHOP_PHOTO").performScrollTo().performClick()
        compose.waitUntil(2_000) { compose.onAllNodes(hasTestTag("viewer-close")).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithTag("viewer-close").assertIsDisplayed().performClick()
        compose.onNodeWithTag("viewer-close").assertDoesNotExist()
    }

    @Test fun submittedScreenShowsReviewReferenceAsSelectableTextInEnglishAndHindi() {
        val step = StepState(
            OnboardingStep.APPLICATION_RECEIVED,
            emptySet(),
            canGoBack = false,
            applicationRef = "app-123",
            reviewId = "kr_test-review-123",
        )
        var locale by mutableStateOf(OnboardingLocale.EN)
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme { OnboardingNavigation(OnboardingUiState(step = step, locale = locale), model) }
        }
        compose.onNodeWithTag("review-reference").assertTextEquals("Reference: kr_test-review-123").assertIsDisplayed()
        compose.runOnIdle { locale = OnboardingLocale.HI }
        compose.onNodeWithTag("review-reference").assertTextEquals("संदर्भ: kr_test-review-123").assertIsDisplayed()
    }

    @Test fun hostedStepDefaultsToWebViewAndNeverExposesOpenInBrowserButton() {
        var webViewOpened = false
        var browserLaunched = false
        val step = StepState(
            OnboardingStep.ESIGN,
            emptySet(),
            canGoBack = true,
            details = ApplicationDetails(agreementConsent = true),
            hosted = HostedAttempt(
                attemptId = "att-1",
                status = CheckStatus.PENDING,
                redirectUrl = "https://sign.example/session/1",
                openInBrowser = false,
                allowedOrigins = setOf("https://sign.example"),
                returnUrl = "https://portal.example/return/esign",
            ),
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                CompositionLocalProvider(
                    LocalHostedBrowserLauncher provides { _, _, _ ->
                        browserLaunched = true
                        true
                    },
                ) {
                    Column {
                        ApplicationStep(
                            step = step,
                            busy = false,
                            model = model,
                            onOpenWebView = { webViewOpened = true },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        assertTrue(webViewOpened)
        assertFalse(browserLaunched)
        compose.onNodeWithText("Open in browser").assertDoesNotExist()
        compose.onNodeWithText("Complete this step on the page that opens; you will come back to this screen automatically.")
            .assertIsDisplayed()
    }

    @Test fun hostedStepLaunchesBrowserOnlyWhenOpenInBrowserIsTrue() {
        var webViewOpened = false
        var launchedUrl: String? = null
        var launchedReturnUrl: String? = null
        val step = StepState(
            OnboardingStep.AADHAAR_WALLET,
            emptySet(),
            canGoBack = true,
            hosted = HostedAttempt(
                attemptId = "att-2",
                status = CheckStatus.PENDING,
                redirectUrl = "https://wallet.example/session/2",
                openInBrowser = true,
                allowedOrigins = setOf("https://wallet.example"),
                returnUrl = "https://portal.example/return/wallet",
            ),
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                CompositionLocalProvider(
                    LocalHostedBrowserLauncher provides { _, url, returnUrl ->
                        launchedUrl = url
                        launchedReturnUrl = returnUrl
                        true
                    },
                ) {
                    Column {
                        ApplicationStep(
                            step = step,
                            busy = false,
                            model = model,
                            onOpenWebView = { webViewOpened = true },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        assertFalse(webViewOpened)
        assertEquals("https://wallet.example/session/2", launchedUrl)
        assertEquals("https://portal.example/return/wallet", launchedReturnUrl)
        compose.onNodeWithText("Open in browser").assertDoesNotExist()
        compose.onNodeWithText("Complete this step in your browser, then return to the app.")
            .assertIsDisplayed()
    }

    @Test fun hostedStepRejectsOffAllowlistRedirectWithoutBrowserFallback() {
        var webViewOpened = false
        var browserLaunched = false
        val step = StepState(
            OnboardingStep.AADHAAR_WALLET,
            emptySet(),
            canGoBack = true,
            hostedOrigins = setOf("https://wallet.example"),
            hosted = HostedAttempt(
                attemptId = "att-3",
                status = CheckStatus.PENDING,
                redirectUrl = "https://evil.example/session/3",
                openInBrowser = false,
                allowedOrigins = setOf("https://wallet.example"),
                returnUrl = "https://portal.example/return/wallet",
            ),
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                CompositionLocalProvider(
                    LocalHostedBrowserLauncher provides { _, _, _ ->
                        browserLaunched = true
                        true
                    },
                ) {
                    Column {
                        ApplicationStep(
                            step = step,
                            busy = false,
                            model = model,
                            onOpenWebView = { webViewOpened = true },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        assertFalse(webViewOpened)
        assertFalse(browserLaunched)
        compose.onNodeWithText("The verification link could not be opened securely.").assertIsDisplayed()
        compose.onNodeWithText("Open in browser").assertDoesNotExist()
    }

    @Test fun addressFormAutoLookupsOncePerDistinctPincodeAndAutoSelectsSingleTehsil() {
        var lookupCalls = 0
        var lastQuery = ""
        val baseRepo = FakeOnboardingRepository({ 0L })
        val countingRepo = object : dev.rd.onboarding.flow.OnboardingRepository by baseRepo {
            override suspend fun lookup(
                step: OnboardingStep,
                kind: dev.rd.onboarding.flow.LookupKind,
                query: String,
            ): dev.rd.onboarding.flow.StepUpdate {
                if (kind == dev.rd.onboarding.flow.LookupKind.POSTAL) {
                    lookupCalls++
                    lastQuery = query
                    return dev.rd.onboarding.flow.StepUpdate.Active(
                        StepState(
                            OnboardingStep.ADDRESS,
                            setOf(OnboardingStep.DECLARATIONS),
                            canGoBack = true,
                            postal = PincodeLookup(query, "Delhi", "Central", listOf("Only Tehsil")),
                        ),
                    )
                }
                return baseRepo.lookup(step, kind, query)
            }
        }
        lateinit var model: OnboardingViewModel
        compose.setContent {
            model = remember {
                OnboardingViewModel(
                    OnboardingRequest(
                        OnboardingMode.NewAgent,
                        "https://api.example",
                        backend = dev.rd.onboarding.OnboardingBackend.SIMULATED,
                    ),
                    countingRepo,
                    { 0L },
                )
            }
            // Advance directly to ADDRESS by setting state via step wrapper
            val step = StepState(
                OnboardingStep.ADDRESS,
                setOf(OnboardingStep.DECLARATIONS),
                canGoBack = true,
            )
            OnboardingTheme {
                Column(androidx.compose.ui.Modifier.verticalScroll(rememberScrollState())) {
                    AddressForm(FormDraft(model.state.collectAsStateWithLifecycle().value.step ?: step, model), false, model) {}
                }
            }
        }
        // Advance model to ADDRESS
        compose.runOnUiThread {
            model.continueStep(OnboardingStep.GET_STARTED, dev.rd.onboarding.flow.StepInput.Language(OnboardingLocale.EN))
            model.continueStep(OnboardingStep.MOBILE_PAN, dev.rd.onboarding.flow.StepInput.Identity("9876543210", "ABCDE1234K"))
            model.continueStep(OnboardingStep.MOBILE_OTP, dev.rd.onboarding.flow.StepInput.Otp("123456"))
            model.continueStep(OnboardingStep.AGENT_TYPE, StepInput.Type(dev.rd.onboarding.flow.AgentType.AGENT))
            model.continueStep(OnboardingStep.EMAIL, dev.rd.onboarding.flow.StepInput.Email("a@b.test"))
            model.continueStep(OnboardingStep.EMAIL_OTP, dev.rd.onboarding.flow.StepInput.Otp("123456"))
            model.startCheck(OnboardingStep.PAN_CHECK, dev.rd.onboarding.flow.StepInput.PanRequest("Sample Agent", null))
            model.continueStep(OnboardingStep.PAN_CHECK)
            model.continueStep(OnboardingStep.PERSONAL_DETAILS, dev.rd.onboarding.flow.PersonalDetails("Sample Agent", "1990-01-01", "a@b.test", education = "Graduate"))
            model.continueStep(OnboardingStep.AADHAAR_METHOD, next = OnboardingStep.AADHAAR_OTP)
            model.startCheck(OnboardingStep.AADHAAR_OTP, dev.rd.onboarding.flow.StepInput.AadhaarStart("234567890124", true))
            model.continueStep(OnboardingStep.AADHAAR_OTP, dev.rd.onboarding.flow.StepInput.Otp("123456"))
        }
        compose.waitForIdle()
        // Wait for the initial Aadhaar-prefilled 110001 auto-lookup to settle and assert it ran once.
        compose.waitUntil(3_000) { lookupCalls >= 1 }
        compose.waitForIdle()
        val beforeEditCalls = lookupCalls
        assertEquals(1, beforeEditCalls)
        // Editing pincode to 560001 triggers auto-lookup once.
        compose.onNodeWithTag("pincode").performScrollTo().performTextReplacement("560001")
        compose.waitForIdle()
        assertEquals(beforeEditCalls + 1, lookupCalls)
        assertEquals("560001", lastQuery)
        // Single tehsil auto-selected
        compose.onNodeWithTag("postal-tehsil").assertTextEquals("Tehsil", "Only Tehsil")
        // Tapping icon re-runs lookup
        compose.onNodeWithTag("lookup-pincode-icon").performClick()
        compose.waitForIdle()
        assertEquals(beforeEditCalls + 2, lookupCalls)
    }

    @Test fun addressFormManualModeValidatesAndAllowsContinueAndSwitchesBack() {
        var submitted: Address? = null
        val step = StepState(
            OnboardingStep.ADDRESS,
            setOf(OnboardingStep.DECLARATIONS),
            canGoBack = true,
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                Column(androidx.compose.ui.Modifier.verticalScroll(rememberScrollState())) {
                    AddressForm(FormDraft(step, model), false, model) { submitted = it }
                }
            }
        }
        compose.onNodeWithTag("address-line1").performScrollTo().performTextInput("1 Main St")
        compose.onNodeWithTag("pincode").performScrollTo().performTextInput("411001")
        compose.onNodeWithTag("enter-address-manually").performScrollTo().performClick()
        compose.waitForIdle()

        compose.onNodeWithTag("postal-state").performScrollTo().performClick()
        compose.onNodeWithTag("postal-state-search").performTextInput("Maha")
        compose.onNodeWithTag("postal-state-option-Maharashtra").performSemanticsAction(SemanticsActions.OnClick)
        compose.onNodeWithTag("manual-district").performScrollTo().performTextInput("Pune")
        compose.onNodeWithTag("manual-tehsil").performScrollTo().performTextInput("Haveli")
        compose.onNodeWithTag("step-continue").performScrollTo().performClick()
        compose.waitForIdle()

        assertEquals(dev.rd.onboarding.flow.AddressEntryMode.MANUAL, submitted?.entryMode)
        assertEquals("Maharashtra", submitted?.state)
        assertEquals("Pune", submitted?.district)
        assertEquals("Haveli", submitted?.tehsil)

        compose.onNodeWithTag("use-pincode-lookup").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithTag("manual-district").assertDoesNotExist()
        compose.onNodeWithTag("enter-address-manually").assertIsDisplayed()
    }

    @Test fun personalFormDropdownsRequireEducationSupportOtherAndPrefill() {
        var submitted: dev.rd.onboarding.flow.PersonalDetails? = null
        val step = StepState(
            OnboardingStep.PERSONAL_DETAILS,
            setOf(OnboardingStep.AADHAAR_METHOD),
            canGoBack = true,
            details = ApplicationDetails(
                personal = dev.rd.onboarding.flow.PersonalDetails(
                    name = "Sample Agent",
                    dob = "1990-01-01",
                    email = "agent@example.test",
                    education = "PhD",
                    maritalStatus = "Married",
                ),
            ),
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            OnboardingTheme {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    PersonalForm(FormDraft(step, model), false, {}) { submitted = it }
                }
            }
        }
        // Saved unknown education "PhD" prefills "Other" + "PhD" text field; known "Married" selects "Married".
        compose.onNodeWithTag("education-other").performScrollTo().assertIsDisplayed()
        compose.onNodeWithTag("marital-other").assertDoesNotExist()
        compose.onNodeWithTag("step-continue").performScrollTo().performClick()
        compose.runOnIdle {
            assertEquals("PhD", submitted?.education)
            assertEquals("Married", submitted?.maritalStatus)
        }

        // Clearing Other education blocks submit because education is mandatory.
        submitted = null
        compose.onNodeWithTag("education-other").performScrollTo().performTextReplacement("")
        compose.onNodeWithTag("step-continue").performScrollTo().performClick()
        compose.runOnIdle { assertNull(submitted) }

        // Selecting a known education option hides Other and sends the English value.
        compose.onNodeWithTag("education").performScrollTo().performClick()
        compose.onNodeWithTag("education-option-Graduate").performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        compose.onNodeWithTag("education-other").assertDoesNotExist()

        // Selecting Marital "Other" opens marital-other and sends the typed text.
        compose.onNodeWithTag("marital-status").performScrollTo().performClick()
        compose.onNodeWithTag("marital-status-option-Other").performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        compose.onNodeWithTag("marital-other").performScrollTo().performTextInput("Separated")
        compose.onNodeWithTag("step-continue").performScrollTo().performClick()
        compose.runOnIdle {
            assertEquals("Graduate", submitted?.education)
            assertEquals("Separated", submitted?.maritalStatus)
        }
    }

    @Test fun maskedFieldEyeToggleRevealsAndAutoHidesAfterFiveSecondsAndOtpStaysHidden() {
        val isPassword = SemanticsMatcher.keyIsDefined(SemanticsProperties.Password)
        compose.setContent {
            OnboardingTheme {
                Column {
                    AadhaarNumberForm(false, {}) {}
                    OtpScreen(30, false, {}, {}, {})
                }
            }
        }
        compose.onNodeWithTag("aadhaar").performTextReplacement("234567890124")
        compose.onNodeWithTag("aadhaar").assert(isPassword)
        compose.onNodeWithContentDescription("Show").assertIsDisplayed().performClick()
        compose.onNodeWithTag("aadhaar").assert(!isPassword)
        compose.onNodeWithContentDescription("Hide").assertIsDisplayed()

        // Advance 3s, toggle hide then show again to verify timer restarts.
        compose.mainClock.advanceTimeBy(3_000)
        compose.onNodeWithContentDescription("Hide").performClick()
        compose.onNodeWithTag("aadhaar").assert(isPassword)
        compose.onNodeWithContentDescription("Show").performClick()
        compose.onNodeWithTag("aadhaar").assert(!isPassword)

        compose.mainClock.advanceTimeBy(4_000)
        compose.onNodeWithTag("aadhaar").assert(!isPassword)
        compose.mainClock.advanceTimeBy(1_100)
        compose.onNodeWithTag("aadhaar").assert(isPassword)
        compose.onNodeWithContentDescription("Show").assertIsDisplayed()
    }

    @Test fun selfieButtonsWrapWithoutClippingAtNarrowWidthAndLargeFont() {
        val step = StepState(
            OnboardingStep.DOCUMENTS,
            emptySet(),
            canGoBack = true,
            requiredDocuments = setOf(DocumentKind.SELFIE_WITH_STORE),
        )
        compose.setContent {
            val model = remember { OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L }) }
            val current = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(current.density, fontScale = 1.3f)) {
                OnboardingTheme {
                    Box(Modifier.width(320.dp)) {
                        Column(Modifier.verticalScroll(rememberScrollState())) {
                            DocumentCaptureList(step, false, model)
                        }
                    }
                }
            }
        }
        compose.onNodeWithTag("capture-SELFIE_WITH_STORE").assertIsDisplayed()
    }
}
