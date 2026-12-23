package dev.rd.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.onboarding.config.OnboardingConfigDto
import dev.rd.onboarding.config.OnboardingFormStepsDto
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingUiState
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.OnboardingNavigation
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class FormStepsRenderingTest {
    @get:Rule
    val rule = createComposeRule()

    private fun personalFormStep() = FormStep(
        id = "personal",
        title = TextRef("onboarding.step.personal.title", "Personal details"),
        pages = listOf(
            FormPage(
                id = "personal_page",
                fields = listOf(
                    FormField(
                        key = "name",
                        type = FieldType.TEXT,
                        label = TextRef("onboarding.field.personal.name.label", "Full name"),
                        required = true,
                        payloadKey = "name",
                    ),
                ),
            ),
        ),
        next = NextTarget.Direct("aadhaar"),
    )

    private fun renderAtPersonal(config: OnboardingConfigDto?) {
        val step = StepState(
            currentStep = OnboardingStep.PERSONAL_DETAILS,
            allowedNextSteps = setOf(OnboardingStep.AADHAAR_METHOD),
            canGoBack = true,
            config = config,
        )
        val vm = OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L })
        rule.setContent {
            OnboardingTheme {
                OnboardingNavigation(OnboardingUiState(step = step), vm)
            }
        }
    }

    @Test
    fun newShapeConfigRendersFormStepViaFormsModule() {
        val config = OnboardingConfigDto(
            schemaVersion = 2,
            steps = emptyList(),
            fields = emptyMap(),
            formSteps = OnboardingFormStepsDto(personal = personalFormStep()),
        )
        renderAtPersonal(config)
        rule.onNodeWithTag("forms-screen").assertIsDisplayed()
        rule.onNodeWithTag("forms-step-personal").assertIsDisplayed()
        rule.onNodeWithTag("forms-next").assertIsDisplayed()
        assertEquals(0, rule.onAllNodesWithTag("step-continue").fetchSemanticsNodes().size)
    }

    @Test
    fun oldShapeConfigFallsBackToNativeScreen() {
        val config = OnboardingConfigDto(
            schemaVersion = 1,
            steps = emptyList(),
            fields = emptyMap(),
            formSteps = null,
        )
        renderAtPersonal(config)
        rule.onNodeWithTag("step-continue").assertIsDisplayed()
        assertEquals(0, rule.onAllNodesWithTag("forms-screen").fetchSemanticsNodes().size)
    }
}
