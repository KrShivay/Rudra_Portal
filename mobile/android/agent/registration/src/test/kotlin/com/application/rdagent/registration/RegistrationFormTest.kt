package com.application.rdagent.registration

import java.time.LocalDate
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RegistrationFormTest {
    private val form = step(FORM_JSON) as RegistrationStep.Form

    @Test fun parsesEveryStepKind() {
        assertEquals(3, form.fields.size)
        assertEquals("registration.aadhaar", form.fields[0].label?.key)
        val otp = step(OTP_JSON) as RegistrationStep.Otp
        assertEquals("step-1", otp.stepId)
        assertTrue(otp.expiresAtMs > otp.resendAfterMs)
        assertEquals("finger", (step(BIO_JSON) as RegistrationStep.Biometric).modality)
        assertEquals(InfoAction.Retry, (step(INFO_RETRY_JSON) as RegistrationStep.Info).action)
        assertEquals(DoneStatus.Active, (step(DONE_JSON) as RegistrationStep.Done).status)
        assertTrue(step("""{"stepId":"s","kind":"hologram"}""") is RegistrationStep.Unsupported)
        val redirected = step("""{"stepId":"s","kind":"done","status":"active","redirect":{"target":"rd://registration","reason":"X"}}""")
        assertEquals("rd://registration", redirected.redirect?.target)
    }

    @Test fun requiredAndRuleErrorsUseTheStepsOwnLanguage() {
        val en = RegistrationForm.validate(form.fields, emptyMap(), form.hi, "en")
        assertEquals("This field is required.", en["aadhaar"])
        val badAadhaar = RegistrationForm.validate(form.fields, mapOf("aadhaar" to "234567890123"), form.hi, "en")
        assertEquals("Enter a valid Aadhaar number.", badAadhaar["aadhaar"])
        val hi = RegistrationForm.validate(form.fields, mapOf("aadhaar" to "234567890123"), form.hi, "hi")
        assertEquals("सही आधार संख्या दर्ज करें।", hi["aadhaar"])
        val long = RegistrationForm.validate(form.fields, mapOf("aadhaar" to GOOD_AADHAAR, "shopName" to "x".repeat(11)), form.hi, "en")
        assertEquals(setOf("shopName"), long.keys)
        assertTrue(RegistrationForm.validate(form.fields, mapOf("aadhaar" to GOOD_AADHAAR), form.hi, "en").isEmpty())
    }

    @Test fun conditionsHideAndRequireFields() {
        val conditional = step(
            """{"stepId":"s","kind":"form","fieldSchemaVersion":1,"hi":{},"fields":[
              {"key":"kind","type":"radio","options":[{"value":"a","label":{"key":"k.a","en":"A"}},{"value":"b","label":{"key":"k.b","en":"B"}}]},
              {"key":"gst","type":"text","visibleIf":{"field":"kind","op":"eq","value":"b"},"requiredIf":{"field":"kind","op":"eq","value":"b"}}
            ]}""",
        ) as RegistrationStep.Form
        assertTrue(RegistrationForm.validate(conditional.fields, mapOf("kind" to "a"), emptyMap(), "en").isEmpty())
        assertEquals(setOf("gst"), RegistrationForm.validate(conditional.fields, mapOf("kind" to "b"), emptyMap(), "en").keys)
        assertFalse("gst" in RegistrationForm.payload(conditional.fields, mapOf("kind" to "a", "gst" to "x")))
    }

    @Test fun payloadHoldsTypedValuesAndSkipsEmptyOnes() {
        val payload = RegistrationForm.payload(form.fields, mapOf("aadhaar" to GOOD_AADHAAR, "shopName" to "  ", "homeBased" to true))
        assertEquals(JsonPrimitive(GOOD_AADHAAR), payload["aadhaar"])
        assertNull(payload["shopName"])
        assertEquals(JsonPrimitive(true), payload["homeBased"])
    }

    @Test fun serverFieldErrorsResolveFromRuleKeysBuiltInCodesAndHindiMap() {
        val (byField, general) = RegistrationForm.resolveServerErrors(
            mapOf(
                "aadhaar" to listOf("registration.aadhaar.invalid"),
                "shopName" to listOf("REGISTRATION_FIELD_REQUIRED"),
                "payload" to listOf("REGISTRATION_FIELD_UNKNOWN"),
            ),
            form.fields, form.hi, "hi",
        )
        assertEquals("सही आधार संख्या दर्ज करें।", byField["aadhaar"])
        assertEquals("यह फ़ील्ड ज़रूरी है।", byField["shopName"])
        assertEquals("केवल इस चरण में दिखाए गए फ़ील्ड भरें।", general)
        val (unknownCode, _) = RegistrationForm.resolveServerErrors(mapOf("aadhaar" to listOf("SOME_CODE")), form.fields, form.hi, "en")
        assertEquals("Enter a valid value.", unknownCode["aadhaar"])
    }

    @Test fun builtInRulesMatchTheServerEvaluator() {
        assertTrue(RegistrationForm.verhoeff(GOOD_AADHAAR))
        assertFalse(RegistrationForm.verhoeff("234567890123"))
        val field = RegField(
            "d", "date",
            rules = listOf(RegRule("dateMax", TextRef("m.k", "Too late"), date = "-1d")),
        )
        val today = LocalDate.of(2026, 12, 22)
        assertTrue(RegistrationForm.validate(listOf(field), mapOf("d" to "2026-12-21"), emptyMap(), "en", today).isEmpty())
        assertEquals("Too late", RegistrationForm.validate(listOf(field), mapOf("d" to "2026-12-22"), emptyMap(), "en", today)["d"])
        val mobile = RegField("m", "mobile", rules = listOf(RegRule("mobileIN", TextRef("m.m", "Bad mobile"))))
        assertEquals("Bad mobile", RegistrationForm.validate(listOf(mobile), mapOf("m" to "5123456789"), emptyMap(), "en")["m"])
        assertTrue(RegistrationForm.validate(listOf(mobile), mapOf("m" to "9123456789"), emptyMap(), "en").isEmpty())
    }

    @Test fun anUnsupportedRequiredFieldBlocksSubmit() {
        val photo = RegField("p", "photo", required = true)
        assertEquals(setOf("p"), RegistrationForm.validate(listOf(photo), emptyMap(), emptyMap(), "en").keys)
        assertTrue(RegistrationForm.validate(listOf(photo.copy(required = false)), emptyMap(), emptyMap(), "en").isEmpty())
    }
}
