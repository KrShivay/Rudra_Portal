package dev.rd.kit.forms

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
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Runs `journey-collection.json` (sfrta Collection screen, P9 WP20b) through the real engine. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CollectionJourneyTest {
    @get:Rule
    val tmp = TemporaryFolder()

    private lateinit var server: MockWebServer
    private lateinit var photo: File
    private val responses = mutableMapOf<String, MockResponse>()

    private val stamp = mapOf("lat" to 28.6139, "lon" to 77.2090, "accuracyM" to 8.0, "isMock" to false)
    private val address = mapOf(
        "line" to "12 Main Road", "pincode" to "110001", "city" to "New Delhi",
        "subDistrict" to "Connaught Place", "district" to "Central Delhi", "state" to "Delhi", "source" to "manual",
    )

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
            json("""{"responseCode":"200","responseMessage":"ok","responseData":{"imagePath":"/img/c-1.jpg"}}""")
        responses["/saveAgentInfo"] = json("""{"responseCode":"200","responseMessage":"Saved by server"}""")
    }

    @After
    fun tearDown() {
        server.shutdown()
        Dispatchers.resetMain()
    }

    private fun json(body: String) =
        MockResponse().setResponseCode(200).setHeader("Content-Type", "application/json").setBody(body)

    private fun load(): JourneyConfig {
        val origin = server.url("/").toString().trimEnd('/')
        val raw = File(System.getProperty("sdkContractsDir")!!, "samples/journey-collection.json").readText()
        return SdkConfigJson.decodeFromString(raw.replace("https://field-backend.example.test", origin))
    }

    private fun newVm(): JourneyViewModel {
        val client = KitHttpClient.forLocalhostTest(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Cookie" to "SESSION=test") },
        )
        return JourneyViewModel(
            journey = load(),
            prefill = mapOf("isAppointment" to "N", "appointmentId" to ""),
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
    private fun next(): RecordedRequest = server.takeRequest(5, TimeUnit.SECONDS)!!
    private fun RecordedRequest.bodyJson(): JsonObject = SdkConfigJson.parseToJsonElement(body.readUtf8()).jsonObject
    private fun JsonObject.str(k: String) = this[k]?.jsonPrimitive?.content

    private fun JourneyViewModel.toForm() {
        updateValue("shopImagePath", mapOf("path" to photo.path, "mimeType" to "image/jpeg"))
        onNext()
        assertEquals("form_collection", at())
    }

    private fun JourneyViewModel.fill(textRequired: Boolean = false) {
        updateValue("collection.customerName", "Ramesh Kumar")
        updateValue("collection.shopName", "Shree Mobile Shop")
        updateValue("collection.contactDetails", "9876543210")
        updateValue("collection.taskCategory", "Loan collection")
        updateValue("collection.shopAddress", address)
        updateValue("collection.reasonForNonPayment", if (textRequired) "Other" else "Business closed")
        updateOptionFlags("collection.reasonForNonPayment", if (textRequired) listOf("textRequired") else emptyList())
        updateValue("collection.locationStamp", stamp)
    }

    @Test
    fun configDecodesAndPassesTheFormValidator() {
        val j = load()
        assertNull(FormConfigValidator.validate(j, "1.0.0", FieldRegistry.default().registeredKeys()))
        for ((id, t) in j.submitTargets) {
            assertEquals(id, "saveAgentInfo", t.endpoint.substringAfter("//").substringAfter('/'))
            assertEquals(id, "200", t.success.equals!!.content)
        }
    }

    @Test
    fun requiredMessagesMatchSfrtaAndFollowUpTextIsHiddenWithoutTheFlag() {
        val vm = newVm()
        vm.toForm()
        vm.onNext()
        assertEquals("form_collection", vm.at())
        val e = vm.errors()
        assertEquals("Please provide Customer Name", e["collection.customerName"])
        assertEquals("Please provide a Shop Name", e["collection.shopName"])
        assertEquals("Please provide a Mobile Number", e["collection.contactDetails"])
        assertEquals("Please select a Task Category", e["collection.taskCategory"])
        assertEquals("Please select a Reason for non-payment", e["collection.reasonForNonPayment"])
        assertEquals("Unable to fetch location, Please try again!", e["collection.locationStamp"])
        assertFalse(e.containsKey("collection.reasonText"))
        assertFalse(e.containsKey("collection.alternateRmn"))
    }

    @Test
    fun flaggedReasonRequiresRemarksWithSfrtaRules() {
        val vm = newVm()
        vm.toForm()
        vm.fill(textRequired = true)
        vm.onNext()
        assertEquals("Please Enter a reason", vm.errors()["collection.reasonText"])
        vm.updateValue("collection.reasonText", "9bad")
        vm.onNext()
        assertEquals("Please provide valid remarks.", vm.errors()["collection.reasonText"])
        vm.updateValue("collection.reasonText", "Shop shut for repairs")
        vm.onNext()
        assertEquals("submit_collection", vm.at())
    }

    @Test
    fun submitNowUploadsPhotoThenPostsSfrtaKeys() {
        val vm = newVm()
        vm.toForm()
        vm.fill(textRequired = true)
        vm.updateValue("collection.reasonText", "Shop shut for repairs")
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }

        val up = next()
        assertEquals("/uploadImage", up.path)
        assertTrue(up.body.readUtf8().contains("filename=\"onboarding_collection_9876543210_357120000.jpg\""))
        val post = next()
        assertEquals("/saveAgentInfo", post.path)
        val b = post.bodyJson()
        assertEquals("collection", b.str("agentCategory"))
        assertEquals("n", b.str("isNotification"))
        assertEquals("N", b.str("isSchedule"))
        assertEquals("false", b.str("trainingRequired"))
        assertEquals("9876543210", b.str("agentMobileNumber"))
        assertEquals("9876543210", b.str("contactDetails"))
        assertEquals("Other", b.str("reasonForNonPayment"))
        assertEquals("Shop shut for repairs", b.str("textArea"))
        assertEquals("/img/c-1.jpg", b.str("shopImagePath"))
        assertEquals("28.6139", b.str("latitude"))
        assertEquals("110001", b.str("addressPincode"))
        assertEquals(JsonArray(listOf(JsonPrimitive("Loan collection"))), b["taskCategory"])
        assertEquals("N", b.str("isAppointment"))
        assertFalse(b.containsKey("schedule"))
    }

    @Test
    fun scheduleBranchSendsNoPhotoAndScheduleValues() {
        val vm = newVm()
        vm.toForm()
        vm.fill()
        vm.updateValue("collection.isSubmit", "yes")
        vm.onNext()
        assertEquals("schedule_collection", vm.at())
        vm.updateValue("schedule", "2026-12-24")
        vm.updateValue("startTime", "10:00")
        vm.updateValue("endTime", "10:10")
        vm.onNext()
        vm.awaitUntil("result") { it.currentStep is ResultStep }
        val post = next()
        assertEquals("/saveAgentInfo", post.path)
        val b = post.bodyJson()
        assertEquals("Y", b.str("isSchedule"))
        assertEquals("12/24/2026", b.str("schedule"))
        assertEquals("", b.str("shopImagePath"))
        assertFalse(b.containsKey("textArea"))
        assertEquals(1, server.requestCount)
    }

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-23T06:30:00Z")
    }
}
