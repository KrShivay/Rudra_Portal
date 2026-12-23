package dev.rd.kit.forms

import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SdkEvalContext
import dev.rd.kit.core.config.SdkEvaluator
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
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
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
 * Runs `contracts/sdk-config/samples/journey-shop-visit.json` (the sfrta shop-visit journey, P9 WP8)
 * through the real engine: [JourneyViewModel] + [FormSubmitter] + [KitHttpClient] against MockWebServer.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ShopVisitJourneyTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private lateinit var server: MockWebServer
    private lateinit var journey: JourneyConfig
    private lateinit var photo: File

    private val uploadOk = """{"responseCode":"200","responseMessage":"ok","responseData":{"imagePath":"/img/shop-1.jpg"}}"""
    private val saveOk = """{"responseCode":"200","responseMessage":"Saved by server"}"""

    /** path -> response; "/uploadImage" and the type endpoints. */
    private val responses = mutableMapOf<String, MockResponse>()

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse =
                responses[request.path] ?: MockResponse().setResponseCode(404)
        }
        server.start()
        val origin = server.url("/").toString().trimEnd('/')
        val raw = File(System.getProperty("sdkContractsDir")!!, "samples/journey-shop-visit.json").readText()
        journey = SdkConfigJson.decodeFromString(raw.replace("https://field-backend.example.test", origin))
        photo = tmp.newFile("shop.jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        responses["/uploadImage"] = json(uploadOk)
        for (p in listOf("/prospect", "/SaveExistingAgent", "/onboarding", "/denied")) responses[p] = json(saveOk)
    }

    @After
    fun tearDown() {
        server.shutdown()
        Dispatchers.resetMain()
    }

    private fun json(body: String, code: Int = 200) =
        MockResponse().setResponseCode(code).setHeader("Content-Type", "application/json").setBody(body)

    private fun newVm(prefill: Map<String, Any?> = mapOf("isAppointment" to "N", "appointmentId" to "")): JourneyViewModel {
        val client = KitHttpClient.forLocalhostTest(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Cookie" to "SESSION=test") },
        )
        return JourneyViewModel(
            journey = journey,
            prefill = prefill,
            submitter = FormSubmitter(httpClient = client, clock = { NOW }),
            clock = { NOW },
        )
    }

    private fun JourneyViewModel.at() = state.value.currentStep.id
    private fun JourneyViewModel.errors() = state.value.fieldErrors

    private fun JourneyViewModel.awaitUntil(what: String, cond: (JourneyUiState) -> Boolean) {
        val deadline = System.currentTimeMillis() + 8000
        while (!cond(state.value) && System.currentTimeMillis() < deadline) Thread.sleep(20)
        assertTrue("timed out waiting for $what, at ${state.value.currentStep.id}", cond(state.value))
    }

    private fun JourneyViewModel.captureAndChoose(type: String) {
        assertEquals("capture_shop", at())
        onNext()
        assertEquals("photo is required", "capture_shop", at())
        updateValue("shopImagePath", mapOf("path" to photo.path, "mimeType" to "image/jpeg"))
        onNext()
        assertEquals("choice_customer_type", at())
        val opt = (state.value.currentStep as dev.rd.kit.core.config.ChoiceStep).options.first { it.value == type }
        onChoiceSelected(opt)
    }

    private val address = mapOf(
        "line" to "12 Main Road",
        "pincode" to "110001",
        "city" to "New Delhi",
        "subDistrict" to "Connaught Place",
        "district" to "Central Delhi",
        "state" to "Delhi",
        "source" to "manual",
    )
    private val stamp = mapOf("lat" to 28.6139, "lon" to 77.2090, "accuracyM" to 8.0, "isMock" to false)

    private fun JourneyViewModel.fillShared(p: String, stampToo: Boolean = true) {
        updateValue("$p.customerName", "Ramesh Kumar")
        updateValue("$p.shopName", "Shree Mobile Shop (Main)")
        updateValue("$p.contactDetails", "9876543210")
        updateValue("$p.shopAddress", address)
        if (stampToo) updateValue("$p.locationStamp", stamp)
    }

    private fun JourneyViewModel.fillProspect() {
        fillShared("prospect")
        updateValue("prospect.businessType", "Retail")
        updateValue("prospect.competitorService", "no")
        updateValue("prospect.businessPotential", "1 lakh to 5 lakh")
    }

    private fun JourneyViewModel.fillSchedule(remarks: String? = "Visit again soon") {
        updateValue("schedule", "2026-12-24")
        updateValue("startTime", "10:00")
        updateValue("endTime", "10:10")
        if (remarks != null) updateValue("remarks", remarks)
        updateValue("details", "Follow up on pricing")
    }

    private fun next(): RecordedRequest = server.takeRequest(5, TimeUnit.SECONDS)!!

    private fun RecordedRequest.bodyJson(): JsonObject =
        SdkConfigJson.parseToJsonElement(body.readUtf8()).jsonObject

    // ---------------------------------------------------------------- config

    @Test
    fun configDecodesAndPassesFormValidator() {
        assertEquals("shop-visit", journey.id)
        assertEquals(
            setOf("prospect", "existing", "existingDirect", "onboarding", "onboardingDirect", "denied"),
            journey.submitTargets.keys,
        )
        val failure = FormConfigValidator.validate(journey, "1.0.0", FieldRegistry.default().registeredKeys())
        assertNull(failure?.toString(), failure)
    }

    @Test
    fun everySubmitTargetUploadsFirstThenPostsWithSfrtaSuccessRule() {
        for ((id, t) in journey.submitTargets) {
            assertEquals(id, "uploadImage", t.files!!.uploadEndpoint!!.substringAfterLast('/'))
            assertEquals(id, "profile_pic", t.files!!.fileField)
            assertEquals(id, "responseData.imagePath", t.files!!.resultPath)
            assertEquals(id, "responseCode", t.success.jsonPath)
            assertEquals(id, "200", t.success.equals!!.content)
            assertEquals(id, "responseMessage", t.messagePath)
            assertTrue(id, 200 in t.sessionExpired!!.httpStatus && t.sessionExpired!!.htmlBody)
        }
    }

    // ------------------------------------------------------------ validation

    @Test
    fun sharedFieldRulesMatchSfrtaRegexesAndMessages() {
        val fields = (journey.steps.first { it.id == "form_prospect" } as FormStep).pages.flatMap { it.fields }
        fun msgs(payloadKey: String, v: String?): List<String> {
            val f = fields.first { it.payloadKey == payloadKey }
            val ctx = SdkEvalContext(now = NOW, values = emptyMap())
            return SdkEvaluator.validateField(f, v, ctx).map { code ->
                f.rules!!.first { it.message.key == code }.message.en
            }
        }
        assertEquals(listOf("Please provide Customer Name"), msgs("customerName", ""))
        assertEquals(listOf("Invalid Name"), msgs("customerName", "Ram123"))
        assertEquals(listOf("Invalid Name"), msgs("customerName", ". ."))
        assertEquals(listOf("Please Enter a valid Customer Name"), msgs("customerName", "A".repeat(41)))
        assertEquals(emptyList<String>(), msgs("customerName", "Mr. Ramesh Kumar"))
        assertEquals(listOf("Invalid Shop Name"), msgs("shopName", "Shop@Home"))
        assertEquals(listOf("Please Enter a valid Shop Name"), msgs("shopName", "S".repeat(81)))
        assertEquals(emptyList<String>(), msgs("shopName", "Shree-1 (Main)/Annex, Delhi_2.0"))
        assertEquals(listOf("Please provide a Mobile Number"), msgs("contactDetails", ""))
        assertEquals(listOf("Invalid Mobile Number"), msgs("contactDetails", "5876543210"))
        assertEquals(listOf("Invalid Mobile Number"), msgs("contactDetails", "98765"))
        assertEquals(emptyList<String>(), msgs("contactDetails", "9876543210"))
    }

    @Test
    fun emptyProspectFormShowsSfrtaRequiredMessages() {
        val vm = newVm()
        vm.captureAndChoose("LeadProspect")
        assertEquals("form_prospect", vm.at())
        vm.onNext()
        assertEquals("form_prospect", vm.at())
        val e = vm.errors()
        assertEquals("Please provide Customer Name", e["prospect.customerName"])
        assertEquals("Please provide a Shop Name", e["prospect.shopName"])
        assertEquals("Please provide a Mobile Number", e["prospect.contactDetails"])
        assertEquals("Please provide Business Type", e["prospect.businessType"])
        assertEquals("Please provide Competitor Name", e["prospect.competitorService"])
        assertEquals("Please provide Business Potential", e["prospect.businessPotential"])
        assertEquals("Unable to fetch location, Please try again!", e["prospect.locationStamp"])
        // serviceInterested is fixed to "yes" and optional fields do not complain.
        assertFalse(e.containsKey("prospect.serviceInterested"))
        assertFalse(e.containsKey("prospect.businessUpselling"))
        assertFalse(e.containsKey("prospect.competitorName"))
    }

    @Test
    fun missingLocationBlocksTheFormAndAllowsRetry() {
        val vm = newVm()
        vm.captureAndChoose("NotInterested")
        vm.fillShared("denied", stampToo = false)
        vm.updateValue("denied.competitorService", "no")
        vm.updateValue("denied.businessType", "Retail")
        vm.updateValue("denied.businessPotential", "0 to 1 lakh")
        vm.updateValue("denied.remarks", "Not interested now")
        vm.onNext()
        assertEquals("form_denied", vm.at())
        assertEquals(setOf("denied.locationStamp"), vm.errors().keys)
        assertEquals("Unable to fetch location, Please try again!", vm.errors()["denied.locationStamp"])
        // The field gets a fix on retry, then the form passes.
        vm.updateValue("denied.locationStamp", stamp)
        vm.onNext()
        assertEquals("submit_denied", vm.at())
    }

    @Test
    fun competitorNameIsVisibleOnlyForYesAndKeepsNameRegex() {
        val vm = newVm()
        vm.captureAndChoose("LeadProspect")
        vm.fillProspect()
        // "no": the hidden field is not validated.
        vm.updateValue("prospect.competitorName", "###")
        vm.onNext()
        assertEquals("schedule_prospect", vm.at())
        vm.onBack()
        // "yes": the same text fails the nameRegex; it is optional when empty.
        vm.updateValue("prospect.competitorService", "yes")
        vm.onNext()
        assertEquals("form_prospect", vm.at())
        assertEquals("Invalid Competitor Name", vm.errors()["prospect.competitorName"])
        vm.updateValue("prospect.competitorName", "")
        vm.onNext()
        assertEquals("schedule_prospect", vm.at())
    }

    @Test
    fun onboardingNeedsAgentMobileAndAtLeastOneUpsellingValue() {
        val vm = newVm()
        vm.captureAndChoose("OnBoarding")
        assertEquals("form_onboarding", vm.at())
        vm.onNext()
        val e = vm.errors()
        assertEquals("Please provide Mobile Number", e["onboarding.agentMobileNumber"])
        assertEquals("Please provide valid Business Type", e["onboarding.businessType"])
        assertEquals("Please provide valid Business Potential", e["onboarding.businessPotential"])
        assertEquals("Please Select a Value", e["onboarding.businessUpselling"])
        vm.updateValue("onboarding.agentMobileNumber", "1234567890")
        vm.updateValue("onboarding.businessUpselling", emptyList<String>())
        vm.onNext()
        assertEquals("Invalid Mobile Number", vm.errors()["onboarding.agentMobileNumber"])
        assertEquals("Please Select a Value", vm.errors()["onboarding.businessUpselling"])
    }

    @Test
    fun deniedRemarksAndBusinessFieldsAreRequired() {
        val vm = newVm()
        vm.captureAndChoose("NotInterested")
        vm.fillShared("denied")
        vm.updateValue("denied.competitorService", "no")
        vm.onNext()
        val e = vm.errors()
        assertEquals("Please provide valid Business Type", e["denied.businessType"])
        assertEquals("Please provide valid Business Potential", e["denied.businessPotential"])
        assertEquals("Remarks is a required field", e["denied.remarks"])
        vm.updateValue("denied.businessType", "Retail")
        vm.updateValue("denied.businessPotential", "0 to 1 lakh")
        vm.updateValue("denied.remarks", "A".repeat(101))
        vm.onNext()
        assertEquals("Maximum 100 characters allowed!", vm.errors()["denied.remarks"])
        vm.updateValue("denied.remarks", "@start with symbol")
        vm.onNext()
        assertEquals("Please provide valid remarks.", vm.errors()["denied.remarks"])
        vm.updateValue("denied.remarks", "Owner said no, has a competitor.")
        vm.onNext()
        assertEquals("submit_denied", vm.at())
    }

    @Test
    fun scheduleRulesDateTimeAndRemarksByType() {
        val vm = newVm()
        vm.captureAndChoose("LeadProspect")
        vm.fillProspect()
        vm.onNext()
        assertEquals("schedule_prospect", vm.at())
        vm.onNext()
        assertTrue(vm.errors().keys.containsAll(listOf("schedule", "startTime", "remarks")))
        assertEquals("Remarks cannot be empty!", vm.errors()["remarks"])
        // date before today, then a time already past today
        vm.updateValue("schedule", "2026-12-22")
        vm.updateValue("startTime", "10:00")
        vm.onNext()
        assertNotNull(vm.errors()["schedule"])
        vm.updateValue("schedule", "2026-12-23") // today is 12:00 IST in this test
        vm.updateValue("startTime", "11:00")
        vm.onNext()
        assertNotNull(vm.errors()["startTime"])
        vm.updateValue("startTime", "12:30")
        vm.updateValue("remarks", "A".repeat(101))
        vm.onNext()
        assertEquals("Please provide valid Remarks! Max 100 characters allowed.", vm.errors()["remarks"])
        vm.updateValue("remarks", "_leading underscore")
        vm.onNext()
        assertEquals("Remarks should start with aplhanumeric value only!", vm.errors()["remarks"])
        vm.updateValue("remarks", "Call before visit")
        vm.onNext()
        assertEquals("submit_prospect", vm.at())
    }

    // -------------------------------------------------------------- journeys

    @Test
    fun prospectUploadsPhotoFirstThenPostsPayload() {
        val vm = newVm()
        vm.captureAndChoose("LeadProspect")
        vm.fillProspect()
        vm.updateValue("prospect.businessUpselling", listOf("Recharge", "DMT"))
        vm.onNext()
        vm.fillSchedule()
        vm.onNext()
        assertEquals("submit_prospect", vm.at())
        vm.awaitUntil("result") { it.currentStep is ResultStep }

        val up = next()
        assertEquals("/uploadImage", up.path)
        val upBody = up.body.readUtf8()
        assertTrue(upBody, upBody.contains("name=\"profile_pic\""))
        // sfrta name: onboarding_<serviceType>_<contact>_<dayOfYear><HHmmss>.jpg (12:00:00 IST on day 357)
        assertTrue(upBody, upBody.contains("filename=\"onboarding_prospect_9876543210_357120000.jpg\""))
        assertTrue(up.getHeader("Content-Type")!!.startsWith("multipart/form-data"))

        val post = next()
        assertEquals("/prospect", post.path)
        assertNotNull(post.getHeader("Idempotency-Key"))
        val b = post.bodyJson()
        assertEquals("Ramesh Kumar", b["customerName"]!!.jsonPrimitive.content)
        assertEquals("9876543210", b["contactDetails"]!!.jsonPrimitive.content)
        assertEquals("12 Main Road", b["shopAddress"]!!.jsonPrimitive.content)
        assertEquals("110001", b["addressPincode"]!!.jsonPrimitive.content)
        assertEquals("Delhi", b["addressState"]!!.jsonPrimitive.content)
        assertEquals("/img/shop-1.jpg", b["shopImagePath"]!!.jsonPrimitive.content)
        assertEquals(JsonArray(listOf(JsonPrimitive("yes"))), b["serviceInterested"])
        assertEquals(JsonArray(listOf(JsonPrimitive("Recharge"), JsonPrimitive("DMT"))), b["businessUpselling"])
        assertEquals("Y", b["isSchedule"]!!.jsonPrimitive.content)
        assertEquals("N", b["isAppointment"]!!.jsonPrimitive.content)
        assertEquals("12/24/2026", b["schedule"]!!.jsonPrimitive.content)
        assertEquals("10:00", b["startTime"]!!.jsonPrimitive.content)
        assertEquals("10:10", b["endTime"]!!.jsonPrimitive.content)
        assertEquals("Visit again soon", b["remarks"]!!.jsonPrimitive.content)
        assertEquals(28.6139, b["latitude"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertEquals(77.2090, b["longitude"]!!.jsonPrimitive.content.toDouble(), 0.0)
        assertFalse(b.containsKey("competitorName"))
        assertEquals(2, server.requestCount)

        assertEquals("Saved by server", vm.state.value.serverMessage)
        assertEquals(
            "Your details for Ramesh Kumar have been saved successfully on 2026-12-24",
            vm.resolveResultMessage(
                (vm.state.value.currentStep as ResultStep).copy(messageSource = dev.rd.kit.core.config.ResultMessageSource.DEFAULT_ONLY),
            ),
        )
    }

    @Test
    fun existingAgentSubmitNowSkipsScheduleAndMarksIsScheduleN() {
        val vm = newVm()
        vm.captureAndChoose("ExistingAgent")
        assertEquals("form_existing", vm.at())
        vm.onNext()
        assertEquals("Please provide a Value", vm.errors()["existing.businessUpselling"])
        assertEquals("Please provide a valid Status", vm.errors()["existing.status"])
        vm.fillShared("existing")
        vm.updateValue("existing.businessUpselling", listOf("Recharge"))
        vm.updateValue("existing.status", "Onboarded")
        vm.updateValue("existing.taskCategory", "Collection")
        // default for isSubmit is "no" (Submit), as in sfrta
        vm.onNext()
        assertEquals("submit_existing_direct", vm.at())
        vm.awaitUntil("result") { it.currentStep is ResultStep }

        val up = next()
        assertTrue(up.body.readUtf8().contains("filename=\"onboarding_exisiting_9876543210_357120000.jpg\""))
        val post = next()
        assertEquals("/SaveExistingAgent", post.path)
        val b = post.bodyJson()
        assertEquals("N", b["isSchedule"]!!.jsonPrimitive.content)
        assertEquals("no", b["isSubmit"]!!.jsonPrimitive.content)
        assertEquals("false", b["trainingRequired"]!!.jsonPrimitive.content)
        assertEquals("Onboarded", b["status"]!!.jsonPrimitive.content)
        assertEquals(JsonArray(listOf(JsonPrimitive("Collection"))), b["taskCategory"])
        assertFalse(b.containsKey("schedule"))
        assertFalse(b.containsKey("serviceInterested"))
    }

    @Test
    fun existingAgentScheduleBranchGoesThroughScheduleStep() {
        val vm = newVm()
        vm.captureAndChoose("ExistingAgent")
        vm.fillShared("existing")
        vm.updateValue("existing.businessUpselling", listOf("Recharge"))
        vm.updateValue("existing.status", "KYC Pending")
        vm.updateValue("existing.isSubmit", "yes")
        vm.onNext()
        assertEquals("schedule_existing", vm.at())
        vm.fillSchedule(remarks = null) // remarks are optional for existing agents
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        next() // upload
        val b = next().bodyJson()
        assertEquals("Y", b["isSchedule"]!!.jsonPrimitive.content)
        assertEquals("12/24/2026", b["schedule"]!!.jsonPrimitive.content)
        assertFalse(b.containsKey("remarks"))
    }

    @Test
    fun onboardingScheduleVersusSubmitBranches() {
        // schedule
        val a = newVm()
        a.captureAndChoose("OnBoarding")
        a.fillOnboarding()
        a.updateValue("onboarding.isSubmit", "yes")
        a.onNext()
        assertEquals("schedule_onboarding", a.at())
        a.onNext()
        assertEquals("Remarks cannot be empty!", a.errors()["remarks"]) // required for onboarding
        a.fillSchedule()
        a.onNext()
        a.awaitUntil("result") { it.currentStep is ResultStep }
        assertEquals("result_onboarding", a.at())
        val upA = next().body.readUtf8()
        assertTrue(upA, upA.contains("filename=\"onboarding_onboarding_9876543210_357120000.jpg\""))
        val bA = next().bodyJson()
        assertEquals("Y", bA["isSchedule"]!!.jsonPrimitive.content)
        assertEquals("yes", bA["isSubmit"]!!.jsonPrimitive.content)
        assertEquals("9123456780", bA["agentMobileNumber"]!!.jsonPrimitive.content)
        assertEquals(JsonArray(listOf(JsonPrimitive("yes"))), bA["serviceInterested"])

        // submit now
        val b = newVm()
        b.captureAndChoose("OnBoarding")
        b.fillOnboarding()
        b.onNext() // isSubmit defaults to "no" => direct submit
        assertEquals("submit_onboarding_direct", b.at())
        b.awaitUntil("result") { it.currentStep is ResultStep }
        assertEquals("result_onboarding", b.at())
        val upB = next().body.readUtf8()
        assertTrue(upB, upB.contains("filename=\"onboarding_onboardingData_9876543210_357120000.jpg\""))
        val bB = next().bodyJson()
        assertEquals("N", bB["isSchedule"]!!.jsonPrimitive.content)
        assertFalse(bB.containsKey("schedule"))
        // the result offers "Start KYC" for onboarding
        val result = b.state.value.currentStep as ResultStep
        val kyc = result.actions.first { it.hostAction == "startKyc" }
        b.onResultAction(kyc)
        val terminal = b.state.value.terminalResult as FormResult.HostAction
        assertEquals("startKyc", terminal.actionId)
    }

    private fun JourneyViewModel.fillOnboarding() {
        fillShared("onboarding")
        updateValue("onboarding.agentMobileNumber", "9123456780")
        updateValue("onboarding.businessType", "Retail")
        updateValue("onboarding.businessPotential", "1 lakh to 5 lakh")
        updateValue("onboarding.businessUpselling", listOf("Recharge"))
    }

    @Test
    fun deniedPostsDirectlyToDeniedEndpoint() {
        val vm = newVm()
        vm.captureAndChoose("NotInterested")
        vm.fillShared("denied")
        vm.updateValue("denied.competitorService", "yes")
        vm.updateValue("denied.competitorName", "Paytm Point")
        vm.updateValue("denied.businessType", "Retail")
        vm.updateValue("denied.businessPotential", "0 to 1 lakh")
        vm.updateValue("denied.remarks", "Owner said no")
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        val up = next().body.readUtf8()
        // sfrta's NotInterested screen names its photo "exisiting" (copy-paste in the app); ported as is.
        assertTrue(up, up.contains("filename=\"onboarding_exisiting_9876543210_357120000.jpg\""))
        val post = next()
        assertEquals("/denied", post.path)
        val b = post.bodyJson()
        assertEquals("N", b["isSchedule"]!!.jsonPrimitive.content)
        assertEquals("Paytm Point", b["competitorName"]!!.jsonPrimitive.content)
        assertEquals("Owner said no", b["remarks"]!!.jsonPrimitive.content)
        assertFalse(b.containsKey("serviceInterested"))
    }

    @Test
    fun loanRecoveryEndsTheJourneyWithAHostAction() {
        val vm = newVm()
        vm.captureAndChoose("ExistingLoan")
        val t = vm.state.value.terminalResult as FormResult.HostAction
        assertEquals("loanRecovery", t.actionId)
        assertEquals(0, server.requestCount)
    }

    @Test
    fun valuesOfAbandonedBranchesAreNotSent() {
        val vm = newVm()
        vm.captureAndChoose("LeadProspect")
        vm.fillProspect()
        vm.updateValue("prospect.businessUpselling", listOf("Recharge"))
        vm.onNext()
        assertEquals("schedule_prospect", vm.at())
        vm.onBack()
        vm.onBack()
        assertEquals("choice_customer_type", vm.at())
        val denied = (vm.state.value.currentStep as dev.rd.kit.core.config.ChoiceStep).options.first { it.value == "NotInterested" }
        vm.onChoiceSelected(denied)
        vm.fillShared("denied")
        vm.updateValue("denied.competitorService", "no")
        vm.updateValue("denied.businessType", "Retail")
        vm.updateValue("denied.businessPotential", "0 to 1 lakh")
        vm.updateValue("denied.remarks", "Owner said no")
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        next()
        val b = next().bodyJson()
        assertFalse(b.containsKey("businessUpselling"))
        assertFalse(b.containsKey("serviceInterested"))
    }

    // ------------------------------------------------------- response mapping

    private fun submitDeniedJourney(vm: JourneyViewModel) {
        vm.captureAndChoose("NotInterested")
        vm.fillShared("denied")
        vm.updateValue("denied.competitorService", "no")
        vm.updateValue("denied.businessType", "Retail")
        vm.updateValue("denied.businessPotential", "0 to 1 lakh")
        vm.updateValue("denied.remarks", "Owner said no")
        vm.onNext()
    }

    @Test
    fun responseCodeNot200IsShownAsServerMessageAndKeepsTheUserOnSubmit() {
        responses["/denied"] = json("""{"responseCode":"500","responseMessage":"Agent Data already saved"}""")
        val vm = newVm()
        submitDeniedJourney(vm)
        vm.awaitUntil("error") { it.submitError != null }
        assertEquals("Agent Data already saved", vm.state.value.submitError)
        assertEquals("submit_denied", vm.at())
        assertNull(vm.state.value.terminalResult)
    }

    @Test
    fun responseCodeAsNumber200AlsoCountsAsSuccess() {
        responses["/denied"] = json("""{"responseCode":200,"responseMessage":"Done"}""")
        val vm = newVm()
        submitDeniedJourney(vm)
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        assertEquals("Done", vm.state.value.serverMessage)
    }

    @Test
    fun ssoHtmlOn200AtPostMeansSessionExpired() {
        responses["/denied"] = MockResponse().setResponseCode(200)
            .setHeader("Content-Type", "text/html").setBody("<!DOCTYPE html><html><body>Sign in</body></html>")
        val vm = newVm()
        submitDeniedJourney(vm)
        vm.awaitUntil("terminal") { it.terminalResult != null }
        val t = vm.state.value.terminalResult as FormResult.Failed
        assertEquals("SESSION_EXPIRED", t.code)
        assertEquals(2, server.requestCount) // upload then the POST that came back as HTML
    }

    @Test
    fun ssoRedirectOnUploadMeansSessionExpiredAndNothingIsPosted() {
        responses["/uploadImage"] = MockResponse().setResponseCode(302).setHeader("Location", "https://login.example.test/sso")
        val vm = newVm()
        submitDeniedJourney(vm)
        vm.awaitUntil("terminal") { it.terminalResult != null }
        assertEquals("SESSION_EXPIRED", (vm.state.value.terminalResult as FormResult.Failed).code)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun ssoHtmlOnUploadMeansSessionExpiredAndNothingIsPosted() {
        responses["/uploadImage"] = MockResponse().setResponseCode(200)
            .setHeader("Content-Type", "text/html").setBody("<html><body>login</body></html>")
        val vm = newVm()
        submitDeniedJourney(vm)
        vm.awaitUntil("terminal") { it.terminalResult != null }
        assertEquals("SESSION_EXPIRED", (vm.state.value.terminalResult as FormResult.Failed).code)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun http401And403AlsoMeanSessionExpired() {
        for (code in listOf(401, 403)) {
            responses["/denied"] = MockResponse().setResponseCode(code).setHeader("Content-Type", "text/html").setBody("<html></html>")
            val vm = newVm()
            submitDeniedJourney(vm)
            vm.awaitUntil("terminal $code") { it.terminalResult != null }
            assertEquals("code $code", "SESSION_EXPIRED", (vm.state.value.terminalResult as FormResult.Failed).code)
        }
    }

    @Test
    fun failedUploadStopsBeforeThePostAndShowsTheServerMessage() {
        responses["/uploadImage"] = json("""{"responseCode":"500","responseMessage":"Image too large"}""")
        val vm = newVm()
        submitDeniedJourney(vm)
        vm.awaitUntil("error") { it.submitError != null }
        assertEquals("Image too large", vm.state.value.submitError)
        assertEquals(1, server.requestCount)
        assertEquals("submit_denied", vm.at())
    }

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-23T06:30:00Z") // 12:00 IST, day 357
    }
}
