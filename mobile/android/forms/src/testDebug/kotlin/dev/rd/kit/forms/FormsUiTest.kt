package dev.rd.kit.forms

import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.Density
import androidx.lifecycle.SavedStateHandle
import dev.rd.kit.core.config.ChoiceOption
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.Condition
import dev.rd.kit.core.config.ConditionOp
import dev.rd.kit.core.config.FieldLayout
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.ResultAction
import dev.rd.kit.core.config.ResultActionKind
import dev.rd.kit.core.config.ResultMessageSource
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.ScheduleStep
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitStep
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.config.ValidationRule
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.ui.FieldRegistry
import dev.rd.kit.forms.ui.JourneyScreen
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FormsUiTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun sampleJourney(): JourneyConfig = JourneyConfig(
        id = "ui-test",
        version = 1,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "Test Journey"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 1),
        submitTargets = mapOf(
            "default" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/ui-test",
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
                    ChoiceOption("loan", TextRef("c.l", "Loan Recovery"), hostAction = "loanRecovery"),
                ),
            ),
            FormStep(
                id = "details",
                title = TextRef("d.t", "Details"),
                pages = listOf(
                    FormPage(
                        id = "p1",
                        fields = listOf(
                            FormField(
                                key = "customerName",
                                type = FieldType.TEXT,
                                label = TextRef("f.name", "Customer Name"),
                                required = true,
                                layout = FieldLayout(row = 1, weight = 1.0),
                                rules = listOf(
                                    ValidationRule.Required(TextRef("err.name", "Name is required")),
                                ),
                            ),
                            FormField(
                                key = "mobile",
                                type = FieldType.MOBILE,
                                label = TextRef("f.mob", "Mobile"),
                                required = true,
                                layout = FieldLayout(row = 1, weight = 1.0),
                                rules = listOf(
                                    ValidationRule.MobileIn(TextRef("err.mob", "Valid mobile required")),
                                ),
                            ),
                            FormField(
                                key = "aadhaar",
                                type = FieldType.AADHAAR,
                                label = TextRef("f.aad", "Aadhaar"),
                                sensitive = true,
                            ),
                            FormField(
                                key = "extraNote",
                                type = FieldType.TEXT,
                                label = TextRef("f.note", "Extra Note"),
                                visibleIf = Condition.Leaf("customerName", ConditionOp.EQ, JsonPrimitive("ShowExtra")),
                            ),
                        ),
                    ),
                ),
                next = NextTarget.Direct("review"),
            ),
            ReviewStep(
                id = "review",
                title = TextRef("r.t", "Review"),
                editableSteps = listOf("details"),
                next = NextTarget.Direct("submit"),
            ),
            SubmitStep(
                id = "submit",
                title = TextRef("s.t", "Submitting"),
                targetId = "default",
                next = NextTarget.Direct("done"),
            ),
            ResultStep(
                id = "done",
                title = TextRef("res.t", "All Done"),
                messageSource = ResultMessageSource.SERVER_OR_DEFAULT,
                defaultMessage = TextRef("res.m", "Saved for <customerName>"),
                actions = listOf(
                    ResultAction(TextRef("res.a", "Finish"), ResultActionKind.DONE),
                ),
            ),
        ),
    )

    @Test
    fun choiceHostActionReturnsImmediately() {
        val j = sampleJourney()
        val vm = JourneyViewModel(
            journey = j,
            submitter = FormSubmitter(httpClient = null, simulated = true),
            savedStateHandle = SavedStateHandle(),
        )
        var result: FormResult? = null
        composeRule.setContent {
            KitTheme {
                JourneyScreen(viewModel = vm, onResult = { result = it })
            }
        }

        composeRule.onNodeWithTag("forms-choice-loan").performClick()
        composeRule.waitForIdle()
        assertTrue(result is FormResult.HostAction)
        assertEquals("loanRecovery", (result as FormResult.HostAction).actionId)
    }

    @Test
    fun validateAllShowsErrorsThenReviewMasksSensitiveAndCompletes() {
        val j = sampleJourney()
        val vm = JourneyViewModel(
            journey = j,
            submitter = FormSubmitter(httpClient = null, simulated = true),
            savedStateHandle = SavedStateHandle(),
        )
        var result: FormResult? = null
        composeRule.setContent {
            KitTheme {
                JourneyScreen(viewModel = vm, onResult = { result = it })
            }
        }

        // Choose prospect -> goes to details
        composeRule.onNodeWithTag("forms-choice-prospect").performClick()
        composeRule.onNodeWithTag("forms-step-details").assertIsDisplayed()

        // Submit empty -> validate-all shows banner and errors
        composeRule.onNodeWithTag("forms-next").performClick()
        composeRule.onNodeWithTag("forms-validation-banner").assertIsDisplayed()
        composeRule.onNodeWithText("Name is required").assertIsDisplayed()

        // extraNote is hidden by visibleIf
        composeRule.onNodeWithTag("forms-field-extraNote").assertDoesNotExist()

        // Fill fields
        composeRule.onNode(hasAnyAncestor(hasTestTag("forms-field-customerName")) and hasSetTextAction())
            .performScrollTo()
            .performTextInput("Ramesh")
        composeRule.onNode(hasAnyAncestor(hasTestTag("forms-field-mobile")) and hasSetTextAction())
            .performScrollTo()
            .performTextInput("9876543210")
        composeRule.onNode(hasAnyAncestor(hasTestTag("forms-field-aadhaar")) and hasSetTextAction())
            .performScrollTo()
            .performTextInput("234567890124")

        // Next -> Review
        composeRule.onNodeWithTag("forms-next").performClick()
        composeRule.onNodeWithTag("forms-step-review").assertIsDisplayed()
        // Sensitive Aadhaar must be masked on review
        composeRule.onNodeWithText("••••").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("234567890124").assertDoesNotExist()

        // Edit link navigates back preserving values
        composeRule.onNodeWithTag("forms-review-edit-details").performScrollTo().performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("forms-step-details").assertIsDisplayed()
        composeRule.onNodeWithTag("forms-next").performClick()
        composeRule.onNodeWithTag("forms-step-review").assertIsDisplayed()

        // Submit -> simulated success -> ResultStep
        composeRule.onNodeWithTag("forms-next").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("forms-step-done").assertIsDisplayed()
        composeRule.onNodeWithTag("forms-result-action-0").performScrollTo().performClick()
        composeRule.waitForIdle()
        assertTrue(result is FormResult.Completed)
    }

    @Test
    fun customFieldRegistryRendersCustomField() {
        val j = sampleJourney().copy(
            startStep = "custom",
            steps = listOf(
                FormStep(
                    id = "custom",
                    title = TextRef("ct", "Custom"),
                    pages = listOf(
                        FormPage(
                            id = "cp1",
                            fields = listOf(
                                FormField(key = "badge", type = FieldType.UNSUPPORTED, required = false),
                            ),
                        ),
                    ),
                    next = NextTarget.Direct("custom"),
                ),
            ),
        )
        val registry = FieldRegistry.default().register("badge") { ctx ->
            Text("Custom Badge", modifier = ctx.modifier.testTag("custom-badge-rendered"))
        }
        val vm = JourneyViewModel(
            journey = j,
            submitter = FormSubmitter(httpClient = null, simulated = true),
        )
        composeRule.setContent {
            KitTheme {
                JourneyScreen(viewModel = vm, fieldRegistry = registry, onResult = {})
            }
        }
        composeRule.onNodeWithTag("custom-badge-rendered").assertIsDisplayed()
    }

    @Test
    fun largeFontScale200RendersFormCleanly() {
        val j = sampleJourney().copy(startStep = "details")
        val vm = JourneyViewModel(
            journey = j,
            submitter = FormSubmitter(httpClient = null, simulated = true),
        )
        composeRule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2.0f)) {
                KitTheme {
                    JourneyScreen(viewModel = vm, onResult = {})
                }
            }
        }
        composeRule.onNodeWithTag("forms-step-details").assertIsDisplayed()
        composeRule.onNodeWithTag("forms-field-customerName").assertIsDisplayed()
        composeRule.onNodeWithTag("forms-field-mobile").assertIsDisplayed()
    }

    @Test
    fun scheduleStepValidatesRequiredDateAndRemarks() {
        val j = JourneyConfig(
            id = "sched-test",
            version = 1,
            minSdkVersion = "0.1.0",
            title = TextRef("t", "Schedule"),
            entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
            allowedOrigins = emptyList(),
            offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 1),
            submitTargets = emptyMap(),
            startStep = "sched",
            steps = listOf(
                ScheduleStep(
                    id = "sched",
                    title = TextRef("st", "Appointment"),
                    minDate = "today",
                    notPastIfToday = true,
                    durationMinutes = 10,
                    remarksRequired = true,
                    next = NextTarget.Direct("sched"),
                ),
            ),
        )
        val vm = JourneyViewModel(
            journey = j,
            submitter = FormSubmitter(httpClient = null, simulated = true),
        )
        composeRule.setContent {
            KitTheme {
                JourneyScreen(viewModel = vm, onResult = {})
            }
        }
        composeRule.onNodeWithTag("forms-step-sched").assertIsDisplayed()
        composeRule.onNodeWithTag("forms-next").performClick()
        composeRule.onNodeWithTag("forms-field-schedule").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("forms-field-remarks").performScrollTo().assertIsDisplayed()
    }
}
