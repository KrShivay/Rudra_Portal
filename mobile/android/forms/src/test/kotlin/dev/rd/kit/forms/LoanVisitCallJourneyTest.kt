package dev.rd.kit.forms

import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.ui.FieldRegistry
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Runs `journey-loan-visit.json` and `journey-loan-call.json` (sfrta loan-overdue visit and call
 * logging, P9 WP20) through the real engine against MockWebServer.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LoanVisitCallJourneyTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private lateinit var server: MockWebServer
    private lateinit var photo: File
    private val responses = mutableMapOf<String, MockResponse>()

    private val loan: Map<String, Any?> = mapOf(
        "customerName" to "Demo Customer", "customerMobile" to "9876543210", "mid" to "MID0001",
        "overdueAmt" to "1200", "dpdCount" to "12", "edi" to "100", "loanId" to listOf("L-1001"),
        "pan" to "ABCDE1234F", "nbfcCode" to "NBFC1", "eMandateStatus" to "Active",
        "employeeName" to "Demo Officer", "employeeEmail" to "officer@example.test", "pageName" to "LoanOverdueTasks",
    )
    private val stamp = mapOf("lat" to 28.6139, "lon" to 77.2090, "accuracyM" to 8.0, "isMock" to false)

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse =
                responses[request.path] ?: MockResponse().setResponseCode(404)
        }
        server.start()
        photo = tmp.newFile("p.jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        responses["/uploadImage"] =
            json("""{"responseCode":"200","responseMessage":"ok","responseData":{"imagePath":"/img/p-1.jpg"}}""")
        responses["/v1/saveCallData"] = json("""{"responseCode":"200","responseMessage":"Saved by server"}""")
    }

    @After
    fun tearDown() {
        server.shutdown()
        Dispatchers.resetMain()
    }

    private fun json(body: String, code: Int = 200) =
        MockResponse().setResponseCode(code).setHeader("Content-Type", "application/json").setBody(body)

    private fun load(name: String): JourneyConfig {
        val origin = server.url("/").toString().trimEnd('/')
        val raw = File(System.getProperty("sdkContractsDir")!!, "samples/$name").readText()
        return SdkConfigJson.decodeFromString(raw.replace("https://field-backend.example.test", origin))
    }

    private fun newVm(name: String): JourneyViewModel {
        val client = KitHttpClient.forLocalhostTest(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Cookie" to "SESSION=test") },
        )
        return JourneyViewModel(
            journey = load(name),
            prefill = loan,
            submitter = FormSubmitter(httpClient = client, clock = { NOW }),
            clock = { NOW },
        )
    }

    private fun visit() = newVm("journey-loan-visit.json")
    private fun call() = newVm("journey-loan-call.json")

    private fun JourneyViewModel.at() = state.value.currentStep.id
    private fun JourneyViewModel.errors() = state.value.fieldErrors
    private fun JourneyViewModel.awaitUntil(what: String, cond: (JourneyUiState) -> Boolean) {
        val deadline = System.currentTimeMillis() + 8000
        while (!cond(state.value) && System.currentTimeMillis() < deadline) Thread.sleep(20)
        assertTrue("timed out waiting for $what, at ${state.value.currentStep.id}", cond(state.value))
    }
    private fun next(): RecordedRequest = server.takeRequest(5, TimeUnit.SECONDS)!!
    private fun RecordedRequest.bodyJson(): JsonObject = SdkConfigJson.parseToJsonElement(body.readUtf8()).jsonObject
    private fun JsonObject.str(k: String) = this[k]?.jsonPrimitive?.content

    private fun JourneyViewModel.shootShop() {
        assertEquals("capture_shop", at())
        onNext()
        assertEquals("photo is required", "capture_shop", at())
        updateValue("shopImage", mapOf("path" to photo.path, "mimeType" to "image/jpeg"))
        onNext()
        assertEquals("form_visit", at())
    }

    private fun JourneyViewModel.proof() = updateValue("visit.captureProof", mapOf("path" to photo.path, "mimeType" to "image/jpeg"))

    // ---------------------------------------------------------------- config

    @Test
    fun bothConfigsDecodeAndPassTheFormValidator() {
        for (n in listOf("journey-loan-visit.json", "journey-loan-call.json")) {
            val j = load(n)
            val failure = FormConfigValidator.validate(j, "1.0.0", FieldRegistry.default().registeredKeys())
            assertNull("$n $failure", failure)
            for ((id, t) in j.submitTargets) {
                assertEquals(id, "v1/saveCallData", t.endpoint.substringAfter("//").substringAfter('/'))
                assertEquals(id, "profile_pic", t.files!!.fileField)
                assertEquals(id, "responseData.imagePath", t.files!!.resultPath)
                assertEquals(id, "responseCode", t.success.jsonPath)
                assertEquals(id, "200", t.success.equals!!.content)
            }
        }
        assertEquals("VISIT_INFO", load("journey-loan-visit.json").submitTargets["visit"]!!.staticFields!!["requestType"]!!.toString().trim('"'))
        assertEquals("CALL_INFO", load("journey-loan-call.json").submitTargets["call"]!!.staticFields!!["requestType"]!!.toString().trim('"'))
    }

    // ----------------------------------------------------------------- visit

    @Test
    fun visitNeedsShopPhotoThenShowsSfrtaRequiredMessages() {
        val vm = visit()
        vm.shootShop()
        vm.onNext()
        assertEquals("form_visit", vm.at())
        val e = vm.errors()
        assertEquals("Please select a Visit Outcome Remark", e["visit.callOutcomeRemarks"])
        assertEquals("Please provide Shop Address", e["visit.shopAddress"])
        assertEquals("Please provide Pincode", e["visit.addressPincode"])
        assertEquals("Unable to fetch location, Please try again!", e["visit.locationStamp"])
        // Hidden until an outcome is chosen; optional alternate RMN does not complain when empty.
        assertFalse(e.containsKey("visit.amount"))
        assertFalse(e.containsKey("visit.captureProof"))
        assertFalse(e.containsKey("visit.reasonForNonPayment"))
        assertFalse(e.containsKey("visit.alternateRmn"))
    }

    @Test
    fun visitAddressPincodeAndAlternateRmnFollowSfrtaRegexes() {
        val vm = visit()
        vm.shootShop()
        vm.updateValue("visit.callOutcomeRemarks", "Not reachable")
        vm.updateValue("visit.reasonForNonPayment", "Business closed")
        vm.updateValue("visit.locationStamp", stamp)
        vm.updateValue("visit.shopAddress", "Shop #5 @ Main")
        vm.updateValue("visit.addressPincode", "12345")
        vm.updateValue("visit.alternateRmn", "5876543210")
        vm.onNext()
        assertEquals("form_visit", vm.at())
        assertEquals("Please provide a valid Shop Address", vm.errors()["visit.shopAddress"])
        assertEquals("Invalid Pincode", vm.errors()["visit.addressPincode"])
        assertEquals("Invalid Mobile Number", vm.errors()["visit.alternateRmn"])
        vm.updateValue("visit.shopAddress", "12 Main Road (Annex), Delhi")
        vm.updateValue("visit.addressPincode", "110001")
        vm.updateValue("visit.alternateRmn", "")
        vm.onNext()
        assertEquals("submit_visit", vm.at())
    }

    @Test
    fun paymentMadeAsksForAmountAndProofOthersAskForReason() {
        val vm = visit()
        vm.shootShop()
        vm.updateValue("visit.shopAddress", "12 Main Road")
        vm.updateValue("visit.addressPincode", "110001")
        vm.updateValue("visit.locationStamp", stamp)

        vm.updateValue("visit.callOutcomeRemarks", "Payment made")
        vm.onNext()
        assertEquals("Please provide a valid Amount", vm.errors()["visit.amount"])
        assertEquals("Please provide a valid proof", vm.errors()["visit.captureProof"])
        assertFalse(vm.errors().containsKey("visit.reasonForNonPayment"))
        vm.updateValue("visit.amount", "12.5")
        vm.onNext()
        assertEquals("Invalid Amount", vm.errors()["visit.amount"])

        vm.updateValue("visit.callOutcomeRemarks", "Promise to pay")
        vm.onNext()
        assertEquals("Please Enter a reason", vm.errors()["visit.reasonForNonPayment"])
        assertFalse(vm.errors().containsKey("visit.amount"))
        assertFalse(vm.errors().containsKey("visit.captureProof"))
    }

    @Test
    fun visitPaymentUploadsShopThenProofThenPostsSfrtaKeys() {
        val vm = visit()
        vm.shootShop()
        vm.updateValue("visit.callOutcomeRemarks", "Payment made")
        vm.updateValue("visit.amount", "1200")
        vm.proof()
        vm.updateValue("visit.shopAddress", "12 Main Road")
        vm.updateValue("visit.addressPincode", "110001")
        vm.updateValue("visit.locationStamp", stamp)
        vm.onNext()
        assertEquals("submit_visit", vm.at())
        vm.awaitUntil("result") { it.currentStep is ResultStep }

        val ups = listOf(next(), next())
        for (u in ups) {
            assertEquals("/uploadImage", u.path)
            assertTrue(u.body.readUtf8().contains("name=\"profile_pic\""))
        }
        val post = next()
        assertEquals("/v1/saveCallData", post.path)
        val b = post.bodyJson()
        assertEquals("VISIT_INFO", b.str("requestType"))
        assertEquals("Payment made", b.str("callOutcomeRemarks"))
        assertEquals("1200", b.str("amount"))
        assertEquals("/img/p-1.jpg", b.str("shopImage"))
        assertEquals("/img/p-1.jpg", b.str("proofImage"))
        assertEquals("12 Main Road", b.str("shopAddress"))
        assertEquals("110001", b.str("addressPincode"))
        assertEquals("28.6139", b.str("latitude"))
        assertEquals("77.209", b.str("longitude"))
        // Loan facts come from the host prefill.
        assertEquals("Demo Customer", b.str("customerName"))
        assertEquals("MID0001", b.str("mid"))
        assertEquals("1200", b.str("overdueAmt"))
        assertEquals("LoanOverdueTasks", b.str("pageName"))
        assertTrue(b["loanId"].toString().contains("L-1001"))
    }

    @Test
    fun visitNonPaymentPostsReasonAndNoProof() {
        val vm = visit()
        vm.shootShop()
        vm.updateValue("visit.callOutcomeRemarks", "Not reachable")
        vm.updateValue("visit.reasonForNonPayment", "Business closed")
        vm.updateValue("visit.shopAddress", "12 Main Road")
        vm.updateValue("visit.addressPincode", "110001")
        vm.updateValue("visit.locationStamp", stamp)
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        assertEquals("/uploadImage", next().path)
        val b = next().bodyJson()
        assertEquals("Business closed", b.str("nonPaymentReason"))
        assertFalse(b.containsKey("proofImage"))
        assertFalse(b.containsKey("amount"))
        assertEquals(2, server.requestCount)
    }

    @Test
    fun visitShowsServerMessageWhenResponseCodeIsNot200() {
        responses["/v1/saveCallData"] = json("""{"responseCode":"500","responseMessage":"Already saved"}""")
        val vm = visit()
        vm.shootShop()
        vm.updateValue("visit.callOutcomeRemarks", "Not reachable")
        vm.updateValue("visit.reasonForNonPayment", "Business closed")
        vm.updateValue("visit.shopAddress", "12 Main Road")
        vm.updateValue("visit.addressPincode", "110001")
        vm.updateValue("visit.locationStamp", stamp)
        vm.onNext()
        vm.awaitUntil("error") { it.submitError != null }
        assertEquals("Already saved", vm.state.value.submitError)
        assertEquals("submit_visit", vm.at())
    }

    @Test
    fun visitSsoHtmlMeansSessionExpired() {
        responses["/v1/saveCallData"] = MockResponse().setResponseCode(200)
            .setHeader("Content-Type", "text/html").setBody("<!DOCTYPE html><html><body>Sign in</body></html>")
        val vm = visit()
        vm.shootShop()
        vm.updateValue("visit.callOutcomeRemarks", "Not reachable")
        vm.updateValue("visit.reasonForNonPayment", "Business closed")
        vm.updateValue("visit.shopAddress", "12 Main Road")
        vm.updateValue("visit.addressPincode", "110001")
        vm.updateValue("visit.locationStamp", stamp)
        vm.onNext()
        vm.awaitUntil("terminal") { it.terminalResult != null }
        assertEquals("SESSION_EXPIRED", (vm.state.value.terminalResult as FormResult.Failed).code)
    }

    // ------------------------------------------------------------------ call

    @Test
    fun callStartsOnTheFormWithNoShopPhoto() {
        val vm = call()
        assertEquals("form_call", vm.at())
        val fields = (vm.state.value.currentStep as FormStep).pages.flatMap { it.fields }.map { it.key }
        assertFalse(fields.contains("call.shopAddress"))
        assertFalse(fields.contains("call.alternateRmn"))
        vm.onNext()
        assertEquals("Please select a Call Outcome Remark", vm.errors()["call.callOutcomeRemarks"])
        assertEquals("Unable to fetch location, Please try again!", vm.errors()["call.locationStamp"])
    }

    @Test
    fun callDateIsYesterdayOrTodayAndTimeNotInFutureToday() {
        val vm = call()
        vm.updateValue("call.callOutcomeRemarks", "Not reachable")
        vm.updateValue("call.reasonForNonPayment", "Business closed")
        vm.updateValue("call.locationStamp", stamp)
        vm.updateValue("call.callDate", "2026-12-21")
        vm.onNext()
        assertEquals("Please select a valid date!", vm.errors()["call.callDate"])
        vm.updateValue("call.callDate", "2026-12-24")
        vm.onNext()
        assertEquals("Please select a valid date!", vm.errors()["call.callDate"])
        vm.updateValue("call.callDate", "2026-12-23")
        vm.updateValue("call.callTime", "18:00") // now is 12:00 IST
        vm.onNext()
        assertEquals("Please select a valid time!", vm.errors()["call.callTime"])
        vm.updateValue("call.callDate", "2026-12-22")
        vm.onNext()
        assertFalse(vm.errors().containsKey("call.callTime"))
        vm.updateValue("call.callDate", "2026-12-23")
        vm.updateValue("call.callTime", "11:30")
        vm.onNext()
        assertEquals("submit_call", vm.at())
    }

    @Test
    fun callPostsCallInfoWithDdMmYyyyDateAndProofForPayments() {
        val vm = call()
        vm.updateValue("call.callDate", "2026-12-22")
        vm.updateValue("call.callTime", "10:15")
        vm.updateValue("call.callOutcomeRemarks", "Payment made")
        vm.updateValue("call.amount", "500")
        vm.updateValue("call.captureProof", mapOf("path" to photo.path, "mimeType" to "image/jpeg"))
        vm.updateValue("call.locationStamp", stamp)
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        assertEquals("/uploadImage", next().path)
        val post = next()
        assertEquals("/v1/saveCallData", post.path)
        val b = post.bodyJson()
        assertEquals("CALL_INFO", b.str("requestType"))
        assertEquals("22-12-2026", b.str("callDate"))
        assertEquals("10:15", b.str("callTime"))
        assertEquals("500", b.str("amount"))
        assertEquals("/img/p-1.jpg", b.str("proofImage"))
        assertEquals("Demo Customer", b.str("customerName"))
        assertFalse(b.containsKey("shopImage"))
    }

    @Test
    fun callSsoHtmlOnUploadMeansSessionExpiredAndNothingIsPosted() {
        responses["/uploadImage"] = MockResponse().setResponseCode(200)
            .setHeader("Content-Type", "text/html").setBody("<html><body>login</body></html>")
        val vm = call()
        vm.updateValue("call.callOutcomeRemarks", "Payment made")
        vm.updateValue("call.amount", "500")
        vm.updateValue("call.captureProof", mapOf("path" to photo.path, "mimeType" to "image/jpeg"))
        vm.updateValue("call.locationStamp", stamp)
        vm.onNext()
        vm.awaitUntil("terminal") { it.terminalResult != null }
        assertEquals("SESSION_EXPIRED", (vm.state.value.terminalResult as FormResult.Failed).code)
        assertEquals(1, server.requestCount)
    }

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-23T06:30:00Z") // 12:00 IST
    }
}
