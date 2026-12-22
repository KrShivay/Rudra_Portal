package dev.rd.kit.forms

import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.config.UnsupportedStep
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class FormConfigValidatorTest {
    private fun baseJourney(
        minSdkVersion: String = "0.1.0",
        startStep: String = "s1",
        fields: List<FormField> = listOf(FormField(key = "name", type = FieldType.TEXT)),
        extraSteps: List<dev.rd.kit.core.config.JourneyStep> = emptyList(),
    ) = JourneyConfig(
        id = "j1",
        version = 1,
        minSdkVersion = minSdkVersion,
        title = TextRef("t", "Title"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = true, queue = true, maxAgeHours = 24),
        submitTargets = mapOf(
            "t1" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/j1",
                method = SubmitMethod.POST,
                body = SubmitBodyFormat.JSON,
                success = SubmitSuccessConfig(HttpStatusMatcher.TwoXx),
            ),
        ),
        steps = listOf(
            FormStep(
                id = "s1",
                title = TextRef("st", "Step 1"),
                pages = listOf(FormPage(id = "p1", fields = fields)),
                next = NextTarget.Direct("s1"),
            ),
        ) + extraSteps,
        startStep = startStep,
    )

    @Test
    fun validJourneyPasses() {
        assertNull(FormConfigValidator.validate(baseJourney(), currentSdkVersion = "1.0.0"))
    }

    @Test
    fun rejectsMinSdkVersionAboveCurrent() {
        val res = FormConfigValidator.validate(baseJourney(minSdkVersion = "2.0.0"), currentSdkVersion = "1.5.0")
        assertNotNull(res)
        assertEquals("SDK_UPDATE_REQUIRED", res?.code)
    }

    @Test
    fun rejectsUnsupportedStepKind() {
        val res = FormConfigValidator.validate(
            baseJourney(extraSteps = listOf(UnsupportedStep(id = "u1", kind = "magicStep"))),
            currentSdkVersion = "1.0.0",
        )
        assertNotNull(res)
        assertEquals("UNSUPPORTED_CONFIG", res?.code)
    }

    @Test
    fun rejectsRequiredUnsupportedFieldType() {
        val res = FormConfigValidator.validate(
            baseJourney(fields = listOf(FormField(key = "x", type = FieldType.UNSUPPORTED, required = true))),
            currentSdkVersion = "1.0.0",
        )
        assertNotNull(res)
        assertEquals("UNSUPPORTED_CONFIG", res?.code)
    }

    @Test
    fun allowsOptionalUnsupportedFieldType() {
        val res = FormConfigValidator.validate(
            baseJourney(fields = listOf(FormField(key = "x", type = FieldType.UNSUPPORTED, required = false))),
            currentSdkVersion = "1.0.0",
        )
        assertNull(res)
    }

    @Test
    fun allowsUnsupportedFieldTypeWhenRegisteredByHost() {
        val res = FormConfigValidator.validate(
            baseJourney(fields = listOf(FormField(key = "customX", type = FieldType.UNSUPPORTED, required = true))),
            currentSdkVersion = "1.0.0",
            customFieldTypes = setOf("customX"),
        )
        assertNull(res)
    }
}
