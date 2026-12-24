package dev.rd.kit.forms

import androidx.lifecycle.SavedStateHandle
import dev.rd.kit.core.config.CaptureStep
import dev.rd.kit.core.config.ChoiceOption
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.FieldOptions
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
import dev.rd.kit.core.config.StaticOption
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.ui.buildReviewRows
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ReviewRowsAndProgressTest {

    private fun journey() = JourneyConfig(
        id = "rv",
        version = 1,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "T"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 1),
        submitTargets = mapOf(
            "default" to SubmitTarget(
                endpoint = "bff:/x", method = SubmitMethod.POST, body = SubmitBodyFormat.JSON,
                success = SubmitSuccessConfig(HttpStatusMatcher.TwoXx),
            ),
        ),
        startStep = "choose",
        steps = listOf(
            ChoiceStep(
                id = "choose", title = TextRef("c", "Type"), outputKey = "kind",
                options = listOf(
                    ChoiceOption("a", TextRef("c.a", "Branch A"), goto = "s2"),
                    ChoiceOption("b", TextRef("c.b", "Branch B"), goto = "s3"),
                ),
            ),
            FormStep(
                id = "s2", title = TextRef("s2", "Two"),
                pages = listOf(FormPage("p", fields = emptyList())), next = NextTarget.Direct("s3"),
            ),
            FormStep(
                id = "s3", title = TextRef("s3", "Three"),
                pages = listOf(
                    FormPage(
                        "p",
                        fields = listOf(
                            FormField(
                                key = "grade", type = FieldType.SELECT, label = TextRef("g", "Grade"),
                                options = FieldOptions.Static(listOf(StaticOption("hi", TextRef("g.hi", "High")))),
                            ),
                            FormField(key = "geo", type = FieldType.LOCATION_STAMP, label = TextRef("geo", "Location")),
                            FormField(key = "eventType", type = FieldType.TEXT),
                        ),
                    ),
                ),
                next = NextTarget.Direct("selfie"),
            ),
            CaptureStep(
                id = "selfie", title = TextRef("sf", "Selfie"), capture = dev.rd.kit.core.config.CaptureRequest(mode = dev.rd.kit.core.config.CaptureMode.SELFIE),
                required = true, next = NextTarget.Direct("review"),
            ),
            ReviewStep(id = "review", title = TextRef("r", "Review"), next = NextTarget.Direct("review")),
        ),
    )

    @Test
    fun reviewShowsLabelsAndSummariesWithoutPathsCoordinatesOrInternalKeys() {
        val values = mapOf<String, Any?>(
            "kind" to "a",
            "grade" to "hi",
            "geo" to mapOf("lat" to 12.345678, "lon" to 77.654321, "accuracyM" to 12.4),
            "eventType" to "CHECK_IN",
            "grade#flags" to listOf("x"),
            "selfie" to listOf(mapOf("path" to "/data/user/0/app/cache/s.jpg", "mimeType" to "image/jpeg")),
        )
        val rows = buildReviewRows(journey(), values, emptySet())
        val map = rows.associate { it.label to it.value }
        assertEquals("Branch A", map["Type"])
        assertEquals("High", map["Grade"])
        assertEquals("Location captured (±12 m)", map["Location"])
        assertEquals("1 photo", map["Selfie"])
        assertEquals(4, rows.size)
        val text = rows.joinToString { it.label + it.value }
        assertFalse(text.contains("/data/"))
        assertFalse(text.contains("12.345"))
        assertFalse(text.contains("CHECK_IN"))
        assertFalse(text.contains("flags"))
    }

    @Test
    fun stepNumberFollowsPathTakenNotConfiguredIndex() {
        val vm = JourneyViewModel(
            journey = journey(),
            submitter = FormSubmitter(httpClient = null, simulated = true),
            savedStateHandle = SavedStateHandle(),
        )
        assertEquals(1, vm.state.value.pathStepNumber)
        // Branch B jumps to configured index 2 but is only the 2nd step of the path.
        vm.onChoiceSelected(journey().steps.filterIsInstance<ChoiceStep>().first().options[1])
        assertEquals("s3", vm.state.value.currentStep.id)
        assertEquals(2, vm.state.value.pathStepNumber)
        assertTrue(vm.state.value.currentStepIndex >= 2)
    }
}
