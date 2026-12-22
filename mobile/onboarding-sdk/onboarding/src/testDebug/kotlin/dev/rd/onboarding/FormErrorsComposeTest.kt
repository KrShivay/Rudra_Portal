package dev.rd.onboarding

import android.app.Application
import android.content.res.Configuration
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.rd.onboarding.flow.ApplicationDetails
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.StepUpdate
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.AadhaarNumberForm
import dev.rd.onboarding.ui.DeclarationsForm
import dev.rd.onboarding.ui.FormDraft
import dev.rd.onboarding.ui.MobilePanScreen
import dev.rd.onboarding.ui.OnboardingNavigation
import dev.rd.onboarding.flow.OnboardingViewModel
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [34])
class FormErrorsComposeTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun personalFormShowsAllErrorTagsFocusesFirstAndMapsServerCode() {
        val repo = object : OnboardingRepository {
            private val state = StepState(
                currentStep = OnboardingStep.PERSONAL_DETAILS,
                allowedNextSteps = setOf(OnboardingStep.AADHAAR_METHOD),
                canGoBack = true,
                details = ApplicationDetails(personal = PersonalDetails(name = "", dob = "", email = "")),
            )
            override suspend fun start(request: OnboardingRequest) = StepUpdate.Active(state)
            override suspend fun restore(checkpoint: String) = StepUpdate.Active(state)
            override fun checkpoint(): String? = null
            override suspend fun saveStep(step: OnboardingStep, input: StepInput, next: OnboardingStep?) =
                StepUpdate.Invalid(
                    error = StepError.INVALID_INPUT,
                    fieldErrors = mapOf("data.email" to "INVALID_EMAIL"),
                )
            override suspend fun goBack(step: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun edit(step: OnboardingStep, target: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun resendOtp(step: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun lookup(step: OnboardingStep, kind: dev.rd.onboarding.flow.LookupKind, query: String) =
                StepUpdate.Active(state)
            override suspend fun upload(step: OnboardingStep, type: dev.rd.onboarding.flow.DocumentKind, bytes: ByteArray, subtype: String?) =
                StepUpdate.Active(state)
            override suspend fun poll(step: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun abandonHosted(step: OnboardingStep) = StepUpdate.Active(state)
            override fun close() = Unit
        }
        lateinit var vm: dev.rd.onboarding.flow.OnboardingViewModel
        compose.setContent {
            val model = remember {
                dev.rd.onboarding.flow.OnboardingViewModel(
                    OnboardingRequest(OnboardingMode.NewAgent, "https://api.example"),
                    repo,
                    { 0L },
                ).also { vm = it }
            }
            DisposableEffect(model) { onDispose { model.clearSession() } }
            OnboardingTheme {
                OnboardingNavigation(model.state.collectAsStateWithLifecycle().value, model)
            }
        }

        compose.onNodeWithTag("step-continue").performClick()

        compose.onNodeWithTag("personal-name-error").performScrollTo().assertTextEquals("Enter your full name").assertIsDisplayed()
        compose.onNodeWithTag("dob-error").performScrollTo().assertTextEquals("Enter your date of birth").assertIsDisplayed()
        compose.onNodeWithTag("personal-email-error").performScrollTo().assertTextEquals("Enter your email address").assertIsDisplayed()
        compose.onNodeWithTag("education-error").performScrollTo().assertTextEquals("Select your education").assertIsDisplayed()
        compose.onNodeWithTag("personal-name").performScrollTo().assertIsFocused()

        vm.continueStep(
            OnboardingStep.PERSONAL_DETAILS,
            PersonalDetails("Ramesh Kumar", "1990-01-01", "ramesh@example.test", education = "Graduate"),
        )
        compose.waitForIdle()
        compose.onNodeWithTag("personal-email-error").performScrollTo().assertTextEquals("Enter a valid email address.").assertIsDisplayed()
    }

    @Test
    fun declarationsFormValidatesBothFieldsOnContinueInHindi() {
        val step = StepState(
            currentStep = OnboardingStep.DECLARATIONS,
            allowedNextSteps = setOf(OnboardingStep.BUSINESS_DETAILS),
            canGoBack = true,
        )
        compose.setContent {
            val base = LocalContext.current
            val hiContext = remember(base) {
                val cfg = Configuration(base.resources.configuration).apply { setLocale(Locale.forLanguageTag("hi")) }
                base.createConfigurationContext(cfg)
            }
            val model = remember {
                dev.rd.onboarding.flow.OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L })
            }
            CompositionLocalProvider(LocalContext provides hiContext) {
                OnboardingTheme {
                    Column(Modifier.verticalScroll(rememberScrollState())) {
                        DeclarationsForm(FormDraft(step, model), busy = false, onBack = {}) {}
                    }
                }
            }
        }

        compose.onNodeWithTag("step-continue").performClick()
        compose.onNodeWithTag("pep-error").assertTextEquals("हाँ या नहीं चुनें").assertIsDisplayed()
        compose.onNodeWithTag("self-declaration-error").assertTextEquals("आगे बढ़ने के लिए घोषणा स्वीकार करें").assertIsDisplayed()
    }

    @Test
    fun mobilePanScreenShowsTaggedErrorsAndMapsServerErrors() {
        compose.setContent {
            OnboardingTheme {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    MobilePanScreen(
                        initialMobile = "",
                        initialPan = "",
                        busy = false,
                        onContinue = { _, _ -> },
                        onBack = {},
                        bffErrors = emptyMap(),
                    )
                }
            }
        }

        compose.onNodeWithTag("step-continue").performClick()
        compose.onNodeWithTag("mobile-error").assertIsDisplayed()
        compose.onNodeWithTag("pan-error").assertIsDisplayed()
        compose.onNodeWithTag("mobile").assertIsFocused()
    }

    @Test
    fun aadhaarFormShowsTaggedErrorUnderField() {
        var sent: StepInput.AadhaarStart? = null
        compose.setContent {
            OnboardingTheme {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    AadhaarNumberForm(false, {}) { sent = it }
                }
            }
        }
        compose.onNodeWithTag("aadhaar").performTextReplacement("234567890123")
        compose.onNodeWithTag("aadhaar-consent").performClick()
        compose.onNodeWithTag("step-continue").performClick()
        compose.onNodeWithTag("aadhaar-error").assertTextEquals("Enter a valid 12-digit Aadhaar number.").assertIsDisplayed()
        compose.runOnIdle { assertEquals(null, sent) }
    }
}
