package dev.rd.kit.forms

import androidx.lifecycle.SavedStateHandle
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
import dev.rd.kit.forms.submit.QueuedSubmission
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class FormsStateAndRedactionTest {

    private val aadhaar = "234567890124"
    private val name = "Ramesh Kumar"

    private fun journey() = JourneyConfig(
        id = "state-test",
        version = 1,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "State"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 1),
        submitTargets = mapOf(
            "default" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/state-test",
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
                options = listOf(ChoiceOption("prospect", TextRef("c.p", "Prospect"), goto = "details")),
            ),
            FormStep(
                id = "details",
                title = TextRef("d.t", "Details"),
                pages = listOf(
                    FormPage(
                        id = "p1",
                        fields = listOf(
                            FormField(key = "customerName", type = FieldType.TEXT, label = TextRef("f.n", "Name")),
                            FormField(
                                key = "aadhaar",
                                type = FieldType.AADHAAR,
                                label = TextRef("f.a", "Aadhaar"),
                                sensitive = true,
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
                next = NextTarget.Direct("details"),
            ),
        ),
    )

    private fun viewModel(handle: SavedStateHandle) = JourneyViewModel(
        journey = journey(),
        submitter = FormSubmitter(httpClient = null, simulated = true),
        savedStateHandle = handle,
    )

    @Suppress("DEPRECATION")
    @Test
    fun processDeathRestoresStepAndNonSensitiveValuesOnly() {
        val before = SavedStateHandle()
        val vm1 = viewModel(before)
        vm1.onChoiceSelected(journey().steps.filterIsInstance<ChoiceStep>().first().options.first())
        vm1.updateValue("customerName", name)
        vm1.updateValue("aadhaar", aadhaar)
        assertEquals("details", vm1.state.value.currentStep.id)

        // Write the handle to a Bundle and read it back, as the system does across process death.
        val bundle = before.savedStateProvider().saveState()
        val bundleText = bundle.keySet().joinToString { "${it}=${bundle.get(it)}" }
        assertFalse("Sensitive value reached saved state", bundleText.contains(aadhaar))

        val vm2 = viewModel(SavedStateHandle.createHandle(bundle, null))
        assertEquals("details", vm2.state.value.currentStep.id)
        assertEquals(name, vm2.state.value.values["customerName"])
        assertNull(vm2.state.value.values["aadhaar"])
    }

    @Test
    fun toStringNeverPrintsFieldValues() {
        val vm = viewModel(SavedStateHandle())
        vm.onChoiceSelected(journey().steps.filterIsInstance<ChoiceStep>().first().options.first())
        vm.updateValue("customerName", name)
        vm.updateValue("aadhaar", aadhaar)
        val state = vm.state.value
        assertNoLeak(state.toString())

        val draft = JourneyDraft(
            journeyId = "state-test",
            journeyVersion = 1,
            currentStepId = "details",
            values = mapOf("customerName" to JsonPrimitive(name), "aadhaar" to JsonPrimitive(aadhaar)),
            savedAtEpochMs = 1L,
        )
        assertNoLeak(draft.toString())
        assertNoLeak(FormResult.HostAction("act", draft.values).toString())
        assertNoLeak(FormRequest(journeyId = "state-test", prefill = mapOf("aadhaar" to aadhaar)).toString())
        val queued = QueuedSubmission(
            localId = "l",
            journeyId = "state-test",
            targetId = "default",
            idempotencyKey = "k",
            journeyJson = "{}",
            valuesJson = """{"customerName":"$name","aadhaar":"$aadhaar"}""",
            createdAtMillis = 1L,
        )
        assertNoLeak(queued.toString())
    }

    private fun assertNoLeak(text: String) {
        assertFalse("leaked aadhaar: $text", text.contains(aadhaar))
        assertFalse("leaked name: $text", text.contains(name))
        assertTrue(text.contains("redacted"))
    }
}
