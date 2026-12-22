package com.application.rdagent.registration

import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import com.application.rdagent.common.api.generated.AppListRegistrationsResponse
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseRedirect
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class RegistrationViewModelsTest {
    private val api = FakeRegistrationApi()
    private var lang = "en"
    private var keyCounter = 0
    private var captureResult: RdPidOptionsOutcome = RdPidOptionsOutcome.Captured("<PidData>SECRET-PID</PidData>")
    private val captureCalls = mutableListOf<String>()

    @Before fun reset() = RegistrationRedirects.reset()

    private fun flow(option: String = "example_bank") = RegistrationFlowViewModel(
        option = option,
        api = api,
        langProvider = { lang },
        capture = { options -> captureCalls += options; captureResult },
        newKey = { "key-${++keyCounter}" },
    )

    private fun item(option: String, status: AppListRegistrationsResponseItemsItemStatus, retry: Boolean = false) =
        AppListRegistrationsResponseItemsItem(
            option = option,
            titleCode = "REGISTRATION_EXAMPLE_BANK",
            status = status,
            retryAllowed = retry,
        )

    @Test fun listLoadsServerOptionsAndFollowsAnAllowedRedirectOnce() = runTest {
        api.list = AppListRegistrationsResponse(
            items = listOf(item("example_bank", AppListRegistrationsResponseItemsItemStatus.IN_PROGRESS)),
            redirect = AppListRegistrationsResponseRedirect("rd://registration/example_bank", "REGISTRATION_REQUIRED"),
        )
        val vm = RegistrationListViewModel(api) { lang }
        vm.load()
        assertEquals(listOf("example_bank"), vm.state.value.items.map { it.option })
        assertEquals(RegistrationLink("example_bank"), vm.state.value.pendingRedirect)
        vm.consumeRedirect()
        vm.load() // Back from the forced option reloads the list: no second redirect.
        assertNull(vm.state.value.pendingRedirect)
    }

    @Test fun listIgnoresRedirectsOutsideTheAllowlistAndReportsErrors() = runTest {
        api.list = AppListRegistrationsResponse(
            items = emptyList(),
            redirect = AppListRegistrationsResponseRedirect("/registration/example_bank", "REGISTRATION_REQUIRED"),
        )
        val vm = RegistrationListViewModel(api) { lang }
        vm.load()
        assertNull(vm.state.value.pendingRedirect)
        api.listError = failure("SERVICE_UNAVAILABLE", 503, "Down")
        vm.load()
        assertEquals("Down", vm.state.value.error)
        api.listError = failure("SESSION_EXPIRED", 401)
        vm.load()
        assertTrue(vm.state.value.sessionExpired)
    }

    @Test fun formValidatesEverythingBeforeSubmittingAndSendsTypedPayload() = runTest {
        api.stepResults += step(FORM_JSON)
        val vm = flow()
        vm.load()
        vm.submitForm()
        assertTrue(api.submits.isEmpty())
        assertEquals("This field is required.", vm.state.value.fieldErrors["aadhaar"])
        vm.updateValue("aadhaar", "234567890123")
        assertNull(vm.state.value.fieldErrors["aadhaar"])
        vm.submitForm()
        assertTrue(api.submits.isEmpty())
        assertEquals("Enter a valid Aadhaar number.", vm.state.value.fieldErrors["aadhaar"])

        vm.updateValue("aadhaar", GOOD_AADHAAR)
        api.submitResults += step(OTP_JSON)
        vm.submitForm()
        val sent = api.submits.single()
        assertEquals("step-0", sent.stepId)
        assertEquals(JsonPrimitive(GOOD_AADHAAR), sent.payload["aadhaar"])
        assertTrue(vm.state.value.step is RegistrationStep.Otp)
        assertTrue(vm.state.value.values.isEmpty())
    }

    @Test fun serverFieldErrorsLandOnTheFieldsInTheAppLanguage() = runTest {
        lang = "hi"
        api.stepResults += step(FORM_JSON)
        val vm = flow()
        vm.load()
        vm.updateValue("aadhaar", GOOD_AADHAAR)
        api.submitResults += failure(
            "REGISTRATION_FORM_INVALID", 400,
            fieldErrors = mapOf("aadhaar" to listOf("registration.aadhaar.invalid")),
        )
        vm.submitForm()
        assertEquals("सही आधार संख्या दर्ज करें।", vm.state.value.fieldErrors["aadhaar"])
        assertFalse(vm.state.value.submitting)
        // Editing the field clears its error; the typed values stay.
        vm.updateValue("aadhaar", GOOD_AADHAAR)
        assertTrue(vm.state.value.fieldErrors.isEmpty())
    }

    @Test fun staleStepRefetchesTheCurrentStep() = runTest {
        api.stepResults += step(FORM_JSON)
        val vm = flow()
        vm.load()
        vm.updateValue("aadhaar", GOOD_AADHAAR)
        api.submitResults += failure("REGISTRATION_STEP_STALE", 409)
        api.stepResults += step(OTP_JSON)
        vm.submitForm()
        assertEquals(2, api.stepCalls)
        assertEquals("step-1", vm.state.value.step?.stepId)
        assertEquals(RegistrationStrings.stepChanged("en"), vm.state.value.notice)
        assertNull(vm.state.value.error)
    }

    @Test fun uncertainRetryReusesTheKeyAndANewActionGetsANewOne() = runTest {
        api.stepResults += step(FORM_JSON)
        val vm = flow()
        vm.load()
        vm.updateValue("aadhaar", GOOD_AADHAAR)
        api.submitResults += failure("NETWORK", null, "offline")
        vm.submitForm()
        assertEquals(RegistrationStrings.uncertain("en"), vm.state.value.error)
        api.submitResults += failure("SERVER", 503)
        vm.submitForm() // same action again
        assertEquals(api.submits[0].key, api.submits[1].key)

        vm.updateValue("shopName", "Sample") // a different action
        api.submitResults += failure("REGISTRATION_INPUT_INVALID", 422, "Check details")
        vm.submitForm()
        assertNotEquals(api.submits[1].key, api.submits[2].key)
        assertEquals(RegistrationStrings.codeText("REGISTRATION_INPUT_INVALID", "en"), vm.state.value.error)

        // A definitive 4xx cleared the pending key: the same payload now gets a fresh one.
        api.submitResults += step(OTP_JSON)
        vm.submitForm()
        assertNotEquals(api.submits[2].key, api.submits[3].key)
        // And success clears everything: the next action uses another new key.
        api.submitResults += step(DONE_JSON)
        vm.updateOtp("123456")
        vm.verifyOtp()
        assertNotEquals(api.submits[3].key, api.submits[4].key)
        assertEquals(4, api.submits.map { it.key }.toSet().size) // submits 0 and 1 are the same retry
    }

    @Test fun otpVerifyResendAndValidation() = runTest {
        api.stepResults += step(OTP_JSON)
        val vm = flow()
        vm.load()
        vm.updateOtp("12a")
        assertEquals("12", vm.state.value.otp)
        vm.verifyOtp()
        assertTrue(api.submits.isEmpty())
        assertEquals(RegistrationStrings.otpInvalidInput("en"), vm.state.value.error)

        api.submitResults += step(OTP_JSON.replace("step-1", "step-1b").replace("0b0b0b0b-0b0b", "1c1c1c1c-1c1c"))
        vm.resendOtp()
        val resend = api.submits.single()
        assertEquals("resend", (resend.payload["action"] as JsonPrimitive).content)
        assertEquals("step-1b", vm.state.value.step?.stepId)
        assertEquals("", vm.state.value.otp)

        vm.updateOtp("123456")
        api.submitResults += step(BIO_JSON)
        vm.verifyOtp()
        val verify = api.submits.last()
        assertEquals("verify", (verify.payload["action"] as JsonPrimitive).content)
        assertEquals("123456", (verify.payload["otp"] as JsonPrimitive).content)
        assertTrue(vm.state.value.step is RegistrationStep.Biometric)
    }

    @Test fun expiredOtpErrorIsShownFromTheServerCode() = runTest {
        api.stepResults += step(OTP_JSON)
        val vm = flow()
        vm.load()
        vm.updateOtp("123456")
        api.submitResults += failure("REGISTRATION_OTP_EXPIRED", 409)
        vm.verifyOtp()
        assertEquals(RegistrationStrings.otpExpired("en"), vm.state.value.error)
    }

    @Test fun biometricOutcomesAndRetryNeverKeepThePid() = runTest {
        api.stepResults += step(BIO_JSON)
        val vm = flow()
        vm.load()
        api.submitResults += step(DONE_JSON)
        vm.captureBiometric()
        val sent = api.submits.single()
        assertEquals("captured", (sent.payload["outcome"] as JsonPrimitive).content)
        assertEquals("<PidOptions ver=\"1.0\"/>", captureCalls.single())
        assertFalse(vm.state.value.toString().contains("SECRET-PID"))
        assertTrue(vm.state.value.step is RegistrationStep.Done)

        // rd_missing -> retryable info step -> retry returns to capture.
        api.stepResults += step(BIO_JSON)
        vm.load()
        captureResult = RdPidOptionsOutcome.RdMissing
        api.submitResults += step(INFO_RETRY_JSON)
        vm.captureBiometric()
        assertEquals("rd_missing", (api.submits.last().payload["outcome"] as JsonPrimitive).content)
        api.submitResults += step(BIO_JSON)
        vm.runInfoAction()
        assertEquals("retry", (api.submits.last().payload["action"] as JsonPrimitive).content)
        assertTrue(vm.state.value.step is RegistrationStep.Biometric)

        captureResult = RdPidOptionsOutcome.Failed("device said no")
        api.submitResults += step(INFO_RETRY_JSON)
        vm.captureBiometric()
        assertEquals("capture_failed", (api.submits.last().payload["outcome"] as JsonPrimitive).content)
    }

    @Test fun cancelledCaptureSubmitsNothing() = runTest {
        api.stepResults += step(BIO_JSON)
        val vm = flow()
        vm.load()
        captureResult = RdPidOptionsOutcome.Cancelled
        vm.captureBiometric()
        assertTrue(api.submits.isEmpty())
        assertEquals(RegistrationStrings.captureCancelled("en"), vm.state.value.error)
        assertFalse(vm.state.value.capturing)
    }

    @Test fun anUncertainPidSubmitIsNotRetainedAndTheFlowIsResynced() = runTest {
        api.stepResults += step(BIO_JSON)
        val vm = flow()
        vm.load()
        api.submitResults += failure("NETWORK", null, "offline")
        api.stepResults += step(OTP_JSON) // the server actually moved on
        vm.captureBiometric()
        assertEquals(2, api.stepCalls)
        assertTrue(vm.state.value.step is RegistrationStep.Otp)
        // A fresh capture is a new action with its own key.
        api.stepResults += step(BIO_JSON)
        vm.load()
        api.submitResults += failure("NETWORK", null, "offline")
        api.stepResults += step(BIO_JSON)
        vm.captureBiometric()
        api.submitResults += step(DONE_JSON)
        vm.captureBiometric()
        assertNotEquals(api.submits[1].key, api.submits[2].key)
    }

    @Test fun stepRedirectsFollowTheAllowlistAndSkipTheCurrentOption() = runTest {
        api.stepResults += step(FORM_JSON)
        val vm = flow("example_bank")
        vm.load()
        vm.updateValue("aadhaar", GOOD_AADHAAR)
        api.submitResults += step("""{"stepId":"s9","kind":"done","status":"active","redirect":{"target":"rd://registration/business_details","reason":"REGISTRATION_REQUIRED"}}""")
        vm.submitForm()
        assertEquals(RegistrationLink("business_details"), vm.state.value.pendingRedirect)
        vm.consumeRedirect()

        api.stepResults += step("""{"stepId":"s10","kind":"done","status":"active","redirect":{"target":"rd://registration/example_bank","reason":"X"}}""")
        vm.load()
        assertNull(vm.state.value.pendingRedirect) // already on that option

        api.stepResults += step("""{"stepId":"s11","kind":"done","status":"active","redirect":{"target":"https://evil.example/x","reason":"X"}}""")
        vm.load()
        assertNull(vm.state.value.pendingRedirect)
        api.stepResults += step("""{"stepId":"s12","kind":"done","status":"active","redirect":{"target":"rd://registration/x?y=1","reason":"X"}}""")
        vm.load()
        assertNull(vm.state.value.pendingRedirect)
    }

    @Test fun reopenFetchesTheCurrentStepAndKeepsTypedValuesOnTheSameStep() = runTest {
        api.stepResults += step(FORM_JSON)
        val vm = flow()
        vm.load()
        vm.updateValue("aadhaar", GOOD_AADHAAR)
        api.stepResults += step(FORM_JSON)
        vm.load()
        assertEquals(2, api.stepCalls)
        assertEquals(GOOD_AADHAAR, vm.state.value.values["aadhaar"])
        api.stepResults += step(OTP_JSON)
        vm.load()
        assertTrue(vm.state.value.values.isEmpty())
        assertNotNull(vm.state.value.step)
    }

    @Test fun sessionExpiredIsReported() = runTest {
        api.stepResults += failure("SESSION_EXPIRED", 401)
        val vm = flow()
        vm.load()
        assertTrue(vm.state.value.sessionExpired)
    }
}
