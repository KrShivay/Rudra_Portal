package dev.rd.onboarding

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.ApplicationDetails
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.IfscLookup
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingUiState
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PincodeLookup
import dev.rd.onboarding.flow.StepError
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
import dev.rd.onboarding.ui.Reference
import dev.rd.onboarding.ui.Reason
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

    @Test fun referenceCanBeCopiedAndUnknownReasonOffersSupport() {
        compose.setContent {
            OnboardingTheme { Column { Reference("application-123"); Reason("NEW_REASON") } }
        }
        compose.onNodeWithText("Application reference: application-123").assertIsDisplayed()
        compose.onNodeWithText("This item needs a correction. Contact support and share your application reference for help.").assertIsDisplayed()
        compose.onNodeWithText("Copy reference").performClick()
        compose.runOnIdle {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            assertEquals("application-123", clipboard.primaryClip?.getItemAt(0)?.text.toString())
        }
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
        compose.onNodeWithTag("step-error").assertIsDisplayed()
        compose.onNodeWithTag("step-error-ref").assertTextEquals("Ref: req-1234-abcd").assertIsDisplayed()
    }

    @Test fun datePickerFormatsIsoDatesAndEnforcesAgeBounds() {
        val today = DobPicker.utcStartOfDayMillis(1_764_115_200_000L) // 2025-11-26 UTC
        val past = DobPicker.parseIsoMillis("1990-01-01")!!
        assertEquals("1990-01-01", DobPicker.formatIso(past))
        assertTrue(DobPicker.isSelectableUtcMillis(past, today))
        assertFalse(DobPicker.isSelectableUtcMillis(today, today))
        assertFalse(DobPicker.isSelectableUtcMillis(today + 86_400_000L, today))

        var selected by mutableStateOf("")
        compose.setContent {
            OnboardingTheme {
                Column {
                    DobField(
                        value = selected,
                        busy = false,
                        nowMillis = { 1_764_115_200_000L },
                        onSelect = { selected = it },
                    )
                }
            }
        }
        compose.onNodeWithTag("dob").performClick()
        compose.onNodeWithTag("dob-picker").assertIsDisplayed()
        compose.onNode(hasContentDescription("Switch to text input mode")).performClick()
        compose.onNode(hasText("Date", substring = true) and hasSetTextAction()).performTextReplacement("01011990")
        compose.onNodeWithTag("dob-confirm").performClick()
        compose.runOnIdle { assertEquals("1990-01-01", selected) }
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
}
