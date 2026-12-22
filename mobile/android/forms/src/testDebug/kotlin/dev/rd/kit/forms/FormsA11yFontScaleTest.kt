package dev.rd.kit.forms

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import dev.rd.kit.core.config.ChoiceOption
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.ui.JourneyScreen
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FormsA11yFontScaleTest {

    @get:Rule
    val rule = createComposeRule()

    private val isButton = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)

    private fun journey() = JourneyConfig(
        id = "a11y-test",
        version = 1,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "A11y"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 1),
        submitTargets = mapOf(
            "default" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/a11y-test",
                method = SubmitMethod.POST,
                body = SubmitBodyFormat.JSON,
                success = SubmitSuccessConfig(HttpStatusMatcher.TwoXx),
            ),
        ),
        startStep = "choose",
        steps = listOf(
            ChoiceStep(
                id = "choose",
                title = TextRef("c.t", "Select Type"),
                outputKey = "customerType",
                options = listOf(
                    ChoiceOption("prospect", TextRef("c.p", "Prospect"), goto = "details"),
                    ChoiceOption("existing", TextRef("c.e", "Existing Agent"), goto = "details"),
                ),
            ),
            FormStep(
                id = "details",
                title = TextRef("d.t", "Details"),
                pages = listOf(
                    FormPage(
                        id = "p1",
                        fields = listOf(
                            FormField(key = "customerName", type = FieldType.TEXT, label = TextRef("f.n", "Name")),
                        ),
                    ),
                ),
                next = NextTarget.Direct("review"),
            ),
            ReviewStep(
                id = "review",
                title = TextRef("r.t", "Review"),
                editableSteps = listOf("details"),
                next = NextTarget.Direct("details"),
            ),
        ),
    )

    @Test
    fun choiceAndNavigationAtFontScale200AreDisplayedAndAnnouncedAsActions() {
        val vm = JourneyViewModel(
            journey = journey(),
            submitter = FormSubmitter(httpClient = null, simulated = true),
        )
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    JourneyScreen(viewModel = vm, onResult = {})
                }
            }
        }
        rule.onNodeWithTag("forms-stepper").assertIsDisplayed()
        rule.onNodeWithTag("forms-step-choose").assertIsDisplayed()
        rule.onNodeWithTag("forms-choice-prospect").assertIsDisplayed().assertHasClickAction()
        rule.onNodeWithTag("forms-choice-existing").assertHasClickAction()

        rule.onNodeWithTag("forms-choice-prospect").performClick()
        rule.waitForIdle()
        rule.onNodeWithTag("forms-step-details").assertIsDisplayed()
        rule.onNodeWithTag("forms-next").assertIsDisplayed().assertHasClickAction().assert(isButton)
        rule.onNodeWithTag("forms-back").assertIsDisplayed().assertHasClickAction().assert(isButton)
    }
}
