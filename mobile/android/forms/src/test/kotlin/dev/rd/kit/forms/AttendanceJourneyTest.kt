package dev.rd.kit.forms

import androidx.lifecycle.SavedStateHandle
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.forms.attendance.AttendanceApi
import dev.rd.kit.forms.attendance.AttendanceNextAction
import dev.rd.kit.forms.attendance.AttendanceRecovery
import dev.rd.kit.forms.attendance.AttendanceRules
import dev.rd.kit.forms.attendance.AttendanceTodayResult
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.submit.SubmitOutcome
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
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
 * Runs `contracts/sdk-config/samples/journey-attendance.json` against a mock BFF (P9 WP19):
 * body and header mapping, today -> eventType, every server outcome, duplicate, stale-fix refresh.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AttendanceJourneyTest {
    @get:Rule
    val tmp = TemporaryFolder()
    private lateinit var server: MockWebServer
    private lateinit var journey: JourneyConfig
    private lateinit var selfie: File
    private val now = 1_800_000_000_000L
    private val fileRef = "0b8f3c1e-7a52-4c1d-8f0e-2a9d3b4c5d6e"
    private val idem = "22222222-2222-4222-8222-222222222222"

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server = MockWebServer().apply { start() }
        val raw = File(System.getProperty("sdkContractsDir")!!, "samples/journey-attendance.json").readText()
        journey = SdkConfigJson.decodeFromString(raw)
        selfie = tmp.newFile("selfie.jpg").apply { writeBytes(byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 1)) }
    }

    @After
    fun tearDown() {
        server.shutdown()
        Dispatchers.resetMain()
    }

    private fun client() = KitHttpClient.forLocalhostTest(
        server.url("/").toString(),
        authProvider = { mapOf("Authorization" to "Bearer t") },
    )

    private fun submitter(freshFix: (suspend () -> GeoFix?)? = null) =
        FormSubmitter(client(), clock = { Instant.ofEpochMilli(now) }, freshFix = freshFix)

    private fun stamp(fixAt: Long = now - 5_000, mock: Boolean = false) = mapOf(
        "lat" to 19.076, "lon" to 72.8777, "accuracyM" to 12.0, "fixTimeMs" to fixAt,
        "provider" to "gps", "isMock" to mock, "precision" to "precise",
    )

    private fun values(eventType: String = "check_in", stamp: Map<String, Any?> = stamp(), liveness: Boolean = true) = mapOf(
        "eventType" to eventType,
        "attendanceLocation" to stamp,
        "selfieCapture" to listOf(mapOf("path" to selfie.path, "mimeType" to "image/jpeg", "livenessPassed" to liveness)),
    )

    private fun enqueueUpload() =
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"fileRef":"$fileRef","sha256":"x","mime":"image/jpeg","size":4}"""))

    private fun enqueueEvent(status: Int, body: String) =
        server.enqueue(MockResponse().setResponseCode(status).setBody(body))

    private fun submit(v: Map<String, Any?> = values(), s: FormSubmitter = submitter()): SubmitOutcome =
        runBlocking { s.submit(journey, "attendanceSubmit", v, idempotencyKey = idem) }

    private val created = """{"ok":true,"eventId":"e1","eventType":"check_in","duplicate":false,"recordedAt":"2026-12-23T03:42:00.000Z","message":"Check-in recorded successfully."}"""

    // --- body and headers -------------------------------------------------------------------------

    @Test
    fun postsRawSelfieThenStrictBodyWithIdempotencyKeyAndXGeo() {
        enqueueUpload()
        enqueueEvent(201, created)
        val out = submit() as SubmitOutcome.Success
        assertEquals("e1", out.reference)
        assertEquals("Check-in recorded successfully.", out.message)
        assertFalse(out.duplicate)

        val up = server.takeRequest(5, TimeUnit.SECONDS)!!
        assertEquals("/sdk/files/v1", up.path)
        assertEquals("image/jpeg", up.getHeader("Content-Type"))
        assertEquals(4L, up.bodySize)

        val post = server.takeRequest(5, TimeUnit.SECONDS)!!
        assertEquals("/sdk/attendance/v1/events", post.path)
        assertEquals(idem, post.getHeader("Idempotency-Key"))
        assertEquals("19.076,72.8777,12,${now - 5_000},precise,real", post.getHeader("X-Geo"))
        val b = SdkConfigJson.parseToJsonElement(post.body.readUtf8()).jsonObject
        // The server body schema is strict: exactly these keys, no local paths, no stamp map.
        assertEquals(setOf("eventType", "selfieFileRef", "livenessPassed", "requestFrom", "deviceType"), b.keys)
        assertEquals("check_in", b["eventType"]!!.jsonPrimitive.content)
        assertEquals(fileRef, b["selfieFileRef"]!!.jsonPrimitive.content)
        assertEquals(true, b["livenessPassed"]!!.jsonPrimitive.booleanOrNull)
        assertEquals("mobile", b["requestFrom"]!!.jsonPrimitive.content)
        assertEquals("mobile", b["deviceType"]!!.jsonPrimitive.content)
    }

    @Test
    fun checkOutAndTeamAreSent() {
        enqueueUpload()
        enqueueEvent(201, created)
        submit(values("check_out") + ("team" to "north"))
        server.takeRequest(5, TimeUnit.SECONDS)
        val b = SdkConfigJson.parseToJsonElement(server.takeRequest(5, TimeUnit.SECONDS)!!.body.readUtf8()).jsonObject
        assertEquals("check_out", b["eventType"]!!.jsonPrimitive.content)
        assertEquals("north", b["team"]!!.jsonPrimitive.content)
    }

    @Test
    fun livenessNotPassedIsSentAsFalse() {
        enqueueUpload()
        enqueueEvent(422, """{"code":"SDK_ATTENDANCE_LIVENESS_REQUIRED","message":"Liveness check failed"}""")
        val out = submit(values(liveness = false)) as SubmitOutcome.Rejected
        server.takeRequest(5, TimeUnit.SECONDS)
        val b = SdkConfigJson.parseToJsonElement(server.takeRequest(5, TimeUnit.SECONDS)!!.body.readUtf8()).jsonObject
        assertEquals(false, b["livenessPassed"]!!.jsonPrimitive.booleanOrNull)
        assertEquals("SDK_ATTENDANCE_LIVENESS_REQUIRED", out.serverCode)
    }

    @Test
    fun missingEventTypeStopsBeforeAnyRequest() {
        val out = submit(values() - "eventType")
        assertTrue(out is SubmitOutcome.Rejected && out.code == "EVENT_TYPE_MISSING")
        assertEquals(0, server.requestCount)
    }

    // --- stale fix -------------------------------------------------------------------------------

    @Test
    fun staleGateFixIsReplacedByAFreshOneBeforeTheEventPost() {
        enqueueUpload()
        enqueueEvent(201, created)
        val fresh = GeoFix(28.6139, 77.209, 9, now - 1_000, "precise", mock = false)
        val out = submit(values(stamp = stamp(fixAt = now - 150_000)), submitter(freshFix = { fresh }))
        assertTrue(out is SubmitOutcome.Success)
        server.takeRequest(5, TimeUnit.SECONDS)
        assertEquals("28.6139,77.209,9,${now - 1_000},precise,real", server.takeRequest(5, TimeUnit.SECONDS)!!.getHeader("X-Geo"))
    }

    @Test
    fun staleFixWithoutRefreshIsRejectedLocallyAndNeverPosted() {
        enqueueUpload()
        val out = submit(values(stamp = stamp(fixAt = now - 150_000))) as SubmitOutcome.Rejected
        assertEquals("LOCATION_STALE", out.serverCode)
        assertEquals(AttendanceRecovery.FRESH_LOCATION, AttendanceRules.recoveryFor(out.serverCode))
        assertEquals(1, server.requestCount) // the selfie upload only
    }

    @Test
    fun freshFixOlderThanTheLimitIsNotAccepted() {
        enqueueUpload()
        val old = GeoFix(1.0, 2.0, 5, now - 130_000, "precise")
        val out = submit(values(stamp = stamp(fixAt = now - 150_000)), submitter(freshFix = { old })) as SubmitOutcome.Rejected
        assertEquals("LOCATION_STALE", out.serverCode)
    }

    @Test
    fun missingStampIsLocationRequired() {
        enqueueUpload()
        val out = submit(values() - "attendanceLocation") as SubmitOutcome.Rejected
        assertEquals("LOCATION_REQUIRED", out.serverCode)
    }

    // --- outcomes --------------------------------------------------------------------------------

    private fun rejected(status: Int, code: String, message: String = "Server says no"): SubmitOutcome.Rejected {
        enqueueUpload()
        enqueueEvent(status, """{"code":"$code","message":"$message"}""")
        return submit() as SubmitOutcome.Rejected
    }

    @Test
    fun locationMockedIs403AndAsksForFreshLocation() {
        val out = rejected(403, "LOCATION_MOCKED")
        assertEquals("LOCATION_MOCKED", out.serverCode ?: out.code)
        assertEquals("Server says no", out.message)
        assertEquals(AttendanceRecovery.FRESH_LOCATION, AttendanceRules.recoveryFor(out.serverCode ?: out.code))
    }

    @Test
    fun outsideGeofenceIs403() {
        val out = rejected(403, "ATTENDANCE_OUTSIDE_GEOFENCE")
        assertEquals("ATTENDANCE_OUTSIDE_GEOFENCE", out.serverCode ?: out.code)
        assertEquals(AttendanceRecovery.FRESH_LOCATION, AttendanceRules.recoveryFor(out.serverCode ?: out.code))
    }

    @Test
    fun locationRequiredAndStaleAre428() {
        for (code in listOf("LOCATION_REQUIRED", "LOCATION_STALE")) {
            val out = rejected(428, code)
            assertEquals(code, out.serverCode ?: out.code)
            assertEquals(AttendanceRecovery.FRESH_LOCATION, AttendanceRules.recoveryFor(out.serverCode ?: out.code))
        }
    }

    @Test
    fun livenessRequiredAndFileInvalidAre422AndAskToRetake() {
        for (code in listOf("SDK_ATTENDANCE_LIVENESS_REQUIRED", "SDK_FILE_INVALID")) {
            val out = rejected(422, code)
            assertEquals("VALIDATION_ERROR", out.code) // :core maps every 422 this way; the server code rides along
            assertEquals(code, out.serverCode)
            assertEquals(AttendanceRecovery.RETAKE_SELFIE, AttendanceRules.recoveryFor(out.serverCode))
        }
    }

    @Test
    fun otherCodesHaveNoRecovery() {
        assertNull(AttendanceRules.recoveryFor("SDK_JOURNEY_FORBIDDEN"))
        assertNull(AttendanceRules.recoveryFor(null))
        assertNotNull(AttendanceRules.defaultMessage("LOCATION_MOCKED"))
        assertNull(AttendanceRules.defaultMessage("SDK_JOURNEY_FORBIDDEN"))
    }

    @Test
    fun duplicateIs200WithTheExistingEvent() {
        enqueueUpload()
        enqueueEvent(200, created.replace("\"duplicate\":false", "\"duplicate\":true").replace("Check-in recorded successfully.", "Attendance already recorded."))
        val out = submit() as SubmitOutcome.Success
        assertTrue(out.duplicate)
        assertEquals("2026-12-23T03:42:00.000Z", out.recordedAt)
        assertEquals("09:12 AM", AttendanceRules.formatTime(out.recordedAt))
        assertEquals("e1", out.reference)
    }

    // --- today -> eventType ----------------------------------------------------------------------

    private fun today(next: String, checkIn: Boolean, checkOut: Boolean): String {
        fun ev(t: String) = """{"eventId":"$t-1","eventType":"$t","eventDate":"2026-12-23","geofenceStatus":"not_checked","status":"recorded","recordedAt":"2026-12-23T03:42:00.000Z"}"""
        return """{"eventDate":"2026-12-23","serverTime":"2026-12-23T04:00:00.000Z","geofenceEnabled":false,"checkIn":${if (checkIn) ev("check_in") else "null"},"checkOut":${if (checkOut) ev("check_out") else "null"},"nextAction":"$next"}"""
    }

    private fun fetchToday(): AttendanceTodayResult = runBlocking { AttendanceApi.today(client()) }

    @Test
    fun todayDecidesTheNextAction() {
        val cases = listOf(
            Triple("check_in", false, false) to AttendanceNextAction.CHECK_IN,
            Triple("check_out", true, false) to AttendanceNextAction.CHECK_OUT,
            Triple("completed", true, true) to AttendanceNextAction.COMPLETED,
        )
        for ((input, expected) in cases) {
            server.enqueue(MockResponse().setResponseCode(200).setBody(today(input.first, input.second, input.third)))
            val r = fetchToday() as AttendanceTodayResult.Success
            assertEquals(expected, r.today.nextAction)
            assertEquals(input.second, r.today.checkIn != null)
            assertEquals(input.third, r.today.checkOut != null)
            assertEquals("/sdk/attendance/v1/today", server.takeRequest(5, TimeUnit.SECONDS)!!.path)
        }
    }

    @Test
    fun todayKeepsRecordedTimes() {
        server.enqueue(MockResponse().setResponseCode(200).setBody(today("completed", true, true)))
        val t = (fetchToday() as AttendanceTodayResult.Success).today
        assertEquals("2026-12-23", t.eventDate)
        assertEquals("09:12 AM", AttendanceRules.formatTime(t.checkIn!!.recordedAt))
        assertEquals("check_out", t.checkOut!!.eventType)
    }

    @Test
    fun todayFailureIsTypedNotThrown() {
        server.enqueue(MockResponse().setResponseCode(403).setBody("""{"code":"SDK_JOURNEY_FORBIDDEN","message":"Journey is outside token scope"}"""))
        val f = fetchToday() as AttendanceTodayResult.Failure
        assertEquals("SDK_JOURNEY_FORBIDDEN", f.code)
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"nextAction":"later"}"""))
        assertTrue(fetchToday() is AttendanceTodayResult.Failure)
    }

    // --- ViewModel: idempotency across process death, recovery, duplicate result -------------------

    private fun savedAt(step: String, v: Map<String, Any?> = values()): SavedStateHandle {
        val handle = SavedStateHandle()
        handle["forms_step_id"] = step
        handle["forms_page_index"] = 0
        handle["forms_history"] = listOf("location_gate", "liveness_selfie", "confirm_attendance")
        handle["forms_values_json"] = SdkConfigJson.encodeToString(
            kotlinx.serialization.json.JsonElement.serializer(),
            JsonHelpers.mapToJsonObject(v),
        )
        return handle
    }

    /** The submit runs on an OkHttp thread; wait until the ViewModel has an answer. */
    private fun vm(handle: SavedStateHandle): JourneyViewModel {
        val model = JourneyViewModel(journey = journey, submitter = submitter(), savedStateHandle = handle)
        val deadline = System.currentTimeMillis() + 5_000
        while (model.state.value.isSubmitting && System.currentTimeMillis() < deadline) Thread.sleep(10)
        return model
    }

    @Suppress("DEPRECATION")
    @Test
    fun interruptedSubmitResendsWithTheSameIdempotencyKeyAfterProcessDeath() {
        enqueueUpload()
        enqueueEvent(503, """{"code":"UNAVAILABLE","message":"Try later"}""")
        val handle = savedAt("submit_attendance")
        vm(handle)
        server.takeRequest(5, TimeUnit.SECONDS) // upload
        val first = server.takeRequest(5, TimeUnit.SECONDS)!!.getHeader("Idempotency-Key")
        assertNotNull(first)
        assertEquals(first, handle.get<String>("forms_submit_key_submit_attendance"))

        val restored = SavedStateHandle.createHandle(handle.savedStateProvider().saveState(), null)
        enqueueUpload()
        enqueueEvent(200, created.replace("\"duplicate\":false", "\"duplicate\":true"))
        vm(restored)
        server.takeRequest(5, TimeUnit.SECONDS) // upload
        assertEquals(first, server.takeRequest(5, TimeUnit.SECONDS)!!.getHeader("Idempotency-Key"))
    }

    @Test
    fun locationRejectionSendsTheUserBackToTheGateWithoutTheOldFix() {
        enqueueUpload()
        enqueueEvent(428, """{"code":"LOCATION_STALE","message":"A fresh device location is required"}""")
        val handle = savedAt("submit_attendance")
        val model = vm(handle)
        val s = model.state.value
        assertEquals("A fresh device location is required", s.submitError)
        assertEquals(AttendanceRecovery.FRESH_LOCATION, s.submitRecovery)
        assertNull("attempt is over, next attempt gets a new key", handle.get<String>("forms_submit_key_submit_attendance"))

        model.retrySubmit()
        val after = model.state.value
        assertEquals("location_gate", after.currentStep.id)
        assertFalse(after.values.containsKey("attendanceLocation"))
        assertTrue(after.values.containsKey("selfieCapture"))
        assertNull(after.submitError)
        assertEquals(emptyList<String>(), after.stepHistory)
    }

    @Test
    fun selfieRejectionSendsTheUserBackToTheSelfieStep() {
        enqueueUpload()
        enqueueEvent(422, """{"code":"SDK_FILE_INVALID","message":"Selfie is not usable"}""")
        val model = vm(savedAt("submit_attendance"))
        assertEquals(AttendanceRecovery.RETAKE_SELFIE, model.state.value.submitRecovery)
        assertEquals("Selfie is not usable", model.state.value.submitError)
        model.retrySubmit()
        val after = model.state.value
        assertEquals("liveness_selfie", after.currentStep.id)
        assertFalse(after.values.containsKey("selfieCapture"))
        assertTrue(after.values.containsKey("attendanceLocation"))
    }

    @Test
    fun serverMessageIsPreferredAndLocalTextCoversABlankOne() {
        enqueueUpload()
        enqueueEvent(403, """{"code":"LOCATION_MOCKED"}""")
        val model = vm(savedAt("submit_attendance"))
        assertTrue(model.state.value.submitError!!.startsWith("Mock location detected"))
    }

    @Test
    fun duplicateResultCarriesTimeAndReachesTheHost() {
        enqueueUpload()
        enqueueEvent(200, created.replace("\"duplicate\":false", "\"duplicate\":true").replace("Check-in recorded successfully.", "Attendance already recorded."))
        val model = vm(savedAt("submit_attendance"))
        val s = model.state.value
        assertEquals("attendance_result", s.currentStep.id)
        assertEquals("Attendance already recorded. (at 09:12 AM)", s.serverMessage)
        model.onResultAction(journey.steps.last().let { (it as dev.rd.kit.core.config.ResultStep).actions.first() })
        val done = model.state.value.terminalResult as FormResult.Completed
        assertTrue(done.duplicate)
        assertEquals("2026-12-23T03:42:00.000Z", done.recordedAt)
        assertEquals("e1", done.submissionRef)
    }

    @Test
    fun createdResultIsNotADuplicate() {
        enqueueUpload()
        enqueueEvent(201, created)
        val model = vm(savedAt("submit_attendance"))
        assertEquals("Check-in recorded successfully.", model.state.value.serverMessage)
        model.onResultAction((journey.steps.last() as dev.rd.kit.core.config.ResultStep).actions.first())
        assertFalse((model.state.value.terminalResult as FormResult.Completed).duplicate)
    }

    // --- rules -----------------------------------------------------------------------------------

    @Test
    fun geoFixFromStampMapsEveryField() {
        val fix = AttendanceRules.geoFixFromStamp(stamp(mock = true))!!
        assertEquals(19.076, fix.latitude, 0.0)
        assertEquals(12, fix.accuracyM)
        assertEquals("precise", fix.precision)
        assertTrue(fix.mock)
        assertNull(AttendanceRules.geoFixFromStamp(mapOf("lat" to 1.0)))
        assertNull(AttendanceRules.geoFixFromStamp(null))
    }

    @Test
    fun freshnessUsesTheHundredSecondMargin() {
        val fix = GeoFix(1.0, 1.0, 5, now - 100_000, "precise")
        assertTrue(AttendanceRules.isFresh(fix, now))
        assertFalse(AttendanceRules.isFresh(fix, now + 1))
    }

    @Test
    fun theSampleJourneyIsRecognisedAsAttendance() {
        assertTrue(AttendanceRules.isAttendanceEndpoint(journey.submitTargets.getValue("attendanceSubmit").endpoint.removePrefix("bff:")))
        assertFalse(AttendanceRules.isAttendanceEndpoint("/sdk/forms/v1/submissions/shop-visit"))
        assertEquals(setOf("eventType", "team"), journey.prefill!!.keys)
    }
}
