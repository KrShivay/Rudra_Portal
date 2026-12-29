package com.application.rdsales

import com.application.rdsales.api.generated.FieldAttendanceDayResponse
import dev.rd.kit.core.http.GeoFix
import java.io.IOException
import java.nio.file.Files
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SalesAttendanceTest {
    private val dispatcher = StandardTestDispatcher()
    private val dir = Files.createTempDirectory("sales-att-test").toFile()
    private val secureStore = testSecureStore(dir)
    private val mediaStore = SalesEncryptedMediaStore(secureStore)
    private val nowMs = Instant.parse("2026-12-29T05:30:00Z").toEpochMilli()
    private val fix1 = GeoFix(28.6139, 77.2090, 12, nowMs, "precise", mock = false)
    private val fix2 = GeoFix(28.6200, 77.2100, 8, nowMs + 600_000L, "precise", mock = false)

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        dir.deleteRecursively()
    }

    private fun emptyDay(open: Boolean = false) = FieldAttendanceDayResponse(
        employeeId = "emp-1",
        employeeName = "Asha Verma",
        employeeCode = "EMP001",
        eventDate = "2026-12-29",
        punches = emptyList(),
        open = open,
        message = null,
        serverTime = "2026-12-29T05:30:00Z",
        trackingEndsAt = "2026-12-29T14:30:00Z",
        shouldTrack = open,
        trackingIntervalMinutes = 5,
        trackingEndTime = "20:00",
    )

    @Test
    fun punchEncryptsSelfieDeletesPlainFileAndRetriesWithFreshFixAndSameKey() = runTest {
        val selfie = dir.resolve("selfie.jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        val sentKeys = mutableListOf<String>()
        val sentFixes = mutableListOf<GeoFix>()
        var uploadCalls = 0
        var failEvent = true
        var currentFix: GeoFix? = fix1

        val api = object : SalesAttendanceApi {
            override suspend fun getDay(headers: Map<String, String>, date: String?) = emptyDay(open = false)
            override suspend fun uploadSdkFile(sdkBearerToken: String, bytes: ByteArray, mimeType: String): SdkFileUploadResponse {
                uploadCalls++
                return SdkFileUploadResponse(fileRef = "file-123")
            }
            override suspend fun postAttendanceEvent(
                sdkBearerToken: String,
                idempotencyKey: String,
                geoFix: GeoFix,
                request: SdkAttendanceEventRequest,
            ): SdkAttendanceEventResponse {
                sentKeys += idempotencyKey
                sentFixes += geoFix
                if (failEvent) throw IOException("lost response")
                return SdkAttendanceEventResponse(
                    eventId = "ev-1",
                    eventType = request.eventType,
                    eventDate = "2026-12-29",
                    recordedAt = "2026-12-29T05:30:00Z",
                    serverTime = "2026-12-29T05:30:00Z",
                    trackingEndsAt = "2026-12-29T14:30:00Z",
                    shouldTrack = true,
                )
            }
        }

        val sdkSessions = SalesSdkSessionManager(
            mintSession = { FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T10:00:00Z", trackingIntervalMinutes = 7) },
            clock = { nowMs },
        )
        var tracked: PunchTrackingInput? = null
        val vm1 = SalesAttendanceViewModel(
            employeeId = "emp-1",
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = sdkSessions,
            pendingStore = PendingPunchStore(secureStore, mediaStore),
            mediaStore = mediaStore,
            disclosureStore = TrackingDisclosureStore(secureStore),
            onPunchTracking = { tracked = it },
            geoProvider = { currentFix },
            clock = { nowMs },
            newIdempotencyKey = { "idem-punch-1" },
        )

        vm1.submitCapturedPunch("check_in", selfie.absolutePath, "image/jpeg", livenessPassed = true)
        // Plain camera file deleted immediately (encrypted inside SecureStore).
        assertFalse(selfie.exists())
        // Busy flag set synchronously before coroutine executes.
        assertTrue(vm1.state.value.isBusy)
        advanceUntilIdle()

        val saved = PendingPunchStore(testSecureStore(dir), mediaStore).get("emp-1")
        assertNotNull(saved)
        assertNotNull(mediaStore.getBytes("emp-1", saved!!.selfieMediaKey))
        assertEquals(listOf("idem-punch-1"), sentKeys)
        assertNull(tracked)

        // Simulate process death and retry with a fresh fix and same Idempotency-Key.
        failEvent = false
        currentFix = fix2
        val restartedStore = testSecureStore(dir)
        val restartedMedia = SalesEncryptedMediaStore(restartedStore)
        val vm2 = SalesAttendanceViewModel(
            employeeId = "emp-1",
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = sdkSessions,
            pendingStore = PendingPunchStore(restartedStore, restartedMedia),
            mediaStore = restartedMedia,
            disclosureStore = TrackingDisclosureStore(restartedStore),
            onPunchTracking = { tracked = it },
            geoProvider = { currentFix },
            clock = { nowMs },
            newIdempotencyKey = { "idem-should-not-be-used" },
        )
        vm2.retryPendingPunch()
        advanceUntilIdle()

        assertEquals(listOf("idem-punch-1", "idem-punch-1"), sentKeys)
        assertEquals(listOf(fix1, fix2), sentFixes)
        assertEquals(1, uploadCalls)
        assertNull(PendingPunchStore(restartedStore, restartedMedia).get("emp-1"))
        assertNull(restartedMedia.getBytes("emp-1", saved.selfieMediaKey))
        assertNotNull(tracked)
        assertEquals(7, tracked!!.trackingIntervalMinutes)
    }

    @Test
    fun pendingPunchFromEarlierIstDayIsRefusedAndBlocksNewPunch() = runTest {
        val mediaKey = mediaStore.putBytes("emp-1", byteArrayOf(9, 9))
        val pendingStore = PendingPunchStore(secureStore, mediaStore)
        pendingStore.save(
            PendingPunch(
                employeeId = "emp-1",
                eventType = "check_in",
                eventDate = "2026-12-28", // yesterday IST
                idempotencyKey = "idem-old",
                selfieMediaKey = mediaKey,
                livenessPassed = true,
                createdAtMs = nowMs - 86_400_000L,
            ),
        )
        var posts = 0
        val api = object : SalesAttendanceApi {
            override suspend fun getDay(headers: Map<String, String>, date: String?) = emptyDay()
            override suspend fun uploadSdkFile(sdkBearerToken: String, bytes: ByteArray, mimeType: String) =
                SdkFileUploadResponse(fileRef = "f")
            override suspend fun postAttendanceEvent(
                sdkBearerToken: String,
                idempotencyKey: String,
                geoFix: GeoFix,
                request: SdkAttendanceEventRequest,
            ): SdkAttendanceEventResponse {
                posts++
                error("should not send")
            }
        }
        val vm = SalesAttendanceViewModel(
            employeeId = "emp-1",
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = SalesSdkSessionManager({ null }),
            pendingStore = pendingStore,
            mediaStore = mediaStore,
            disclosureStore = TrackingDisclosureStore(secureStore),
            onPunchTracking = {},
            geoProvider = { fix1 },
            clock = { nowMs },
        )

        assertTrue(vm.state.value.pendingPunchExpired)
        vm.retryPendingPunch()
        advanceUntilIdle()
        assertEquals(0, posts)
        assertEquals(SalesStrings.forLang("en").attendance.pendingPunchExpiredMessage, vm.state.value.errorMessage)

        // New punch cannot overwrite pending punch; plain file is deleted.
        val newSelfie = dir.resolve("new.jpg").apply { writeBytes(byteArrayOf(1, 2)) }
        vm.submitCapturedPunch("check_in", newSelfie.absolutePath, "image/jpeg", livenessPassed = true)
        assertFalse(newSelfie.exists())
        assertEquals("idem-old", pendingStore.get("emp-1")?.idempotencyKey)

        // Discard removes both pending record and encrypted selfie.
        vm.discardPendingPunch()
        assertNull(pendingStore.get("emp-1"))
        assertNull(mediaStore.getBytes("emp-1", mediaKey))
    }

    @Test
    fun punchRetryWithMockOrMissingFixKeepsPendingPunch() = runTest {
        val mediaKey = mediaStore.putBytes("emp-1", byteArrayOf(3, 4))
        val pendingStore = PendingPunchStore(secureStore, mediaStore)
        pendingStore.save(
            PendingPunch(
                employeeId = "emp-1",
                eventType = "check_in",
                eventDate = "2026-12-29",
                idempotencyKey = "idem-keep",
                selfieMediaKey = mediaKey,
                livenessPassed = true,
                createdAtMs = nowMs,
            ),
        )
        var geo: GeoFix? = null
        val api = object : SalesAttendanceApi {
            override suspend fun getDay(headers: Map<String, String>, date: String?) = emptyDay()
            override suspend fun uploadSdkFile(sdkBearerToken: String, bytes: ByteArray, mimeType: String) =
                error("should not upload")
            override suspend fun postAttendanceEvent(
                sdkBearerToken: String,
                idempotencyKey: String,
                geoFix: GeoFix,
                request: SdkAttendanceEventRequest,
            ) = error("should not post")
        }
        val vm = SalesAttendanceViewModel(
            employeeId = "emp-1",
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = SalesSdkSessionManager({ null }),
            pendingStore = pendingStore,
            mediaStore = mediaStore,
            disclosureStore = TrackingDisclosureStore(secureStore),
            onPunchTracking = {},
            geoProvider = { geo },
            clock = { nowMs },
        )

        vm.retryPendingPunch()
        advanceUntilIdle()
        assertNotNull(pendingStore.get("emp-1"))
        assertFalse(vm.state.value.isBusy)

        geo = fix1.copy(mock = true)
        vm.retryPendingPunch()
        advanceUntilIdle()
        assertNotNull(pendingStore.get("emp-1"))
        assertEquals(SalesStrings.forLang("en").attendance.locationMockedError, vm.state.value.errorMessage)
        assertFalse(vm.state.value.isBusy)
    }

    @Test
    fun punchOutStopsTrackingEvenIfFollowingDayReloadFails() = runTest {
        val selfie = dir.resolve("out.jpg").apply { writeBytes(byteArrayOf(4, 5, 6)) }
        val api = object : SalesAttendanceApi {
            override suspend fun getDay(headers: Map<String, String>, date: String?): FieldAttendanceDayResponse {
                throw IOException("network down after punch out")
            }
            override suspend fun uploadSdkFile(sdkBearerToken: String, bytes: ByteArray, mimeType: String) =
                SdkFileUploadResponse(fileRef = "file-out")
            override suspend fun postAttendanceEvent(
                sdkBearerToken: String,
                idempotencyKey: String,
                geoFix: GeoFix,
                request: SdkAttendanceEventRequest,
            ) = SdkAttendanceEventResponse(
                eventId = "ev-out",
                eventType = "check_out",
                eventDate = "2026-12-29",
                recordedAt = "2026-12-29T12:00:00Z",
                shouldTrack = false,
            )
        }
        val sdkSessions = SalesSdkSessionManager(
            mintSession = { FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T15:00:00Z", trackingIntervalMinutes = 5) },
            clock = { nowMs },
        )
        var tracked: PunchTrackingInput? = null
        val vm = SalesAttendanceViewModel(
            employeeId = "emp-1",
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = sdkSessions,
            pendingStore = PendingPunchStore(secureStore, mediaStore),
            mediaStore = mediaStore,
            disclosureStore = TrackingDisclosureStore(secureStore),
            onPunchTracking = { tracked = it },
            geoProvider = { fix1 },
            clock = { nowMs },
        )
        vm.submitCapturedPunch("check_out", selfie.absolutePath, "image/jpeg", livenessPassed = true)
        advanceUntilIdle()

        assertNotNull(tracked)
        assertEquals("check_out", tracked!!.eventType)
        assertFalse(tracked!!.shouldTrack)
    }

    @Test
    fun doubleTapSubmitDisclosureRefusesWithoutDayAndCameraFailureDistinct() = runTest {
        val disclosureStore = TrackingDisclosureStore(secureStore)
        val selfie = dir.resolve("dbl.jpg").apply { writeBytes(byteArrayOf(7, 8)) }
        var posts = 0
        val api = object : SalesAttendanceApi {
            override suspend fun getDay(headers: Map<String, String>, date: String?) = emptyDay()
            override suspend fun uploadSdkFile(sdkBearerToken: String, bytes: ByteArray, mimeType: String) =
                SdkFileUploadResponse(fileRef = "file-dbl")
            override suspend fun postAttendanceEvent(
                sdkBearerToken: String,
                idempotencyKey: String,
                geoFix: GeoFix,
                request: SdkAttendanceEventRequest,
            ): SdkAttendanceEventResponse {
                posts++
                return SdkAttendanceEventResponse(
                    eventId = "ev-1",
                    eventType = request.eventType,
                    eventDate = "2026-12-29",
                    recordedAt = "2026-12-29T05:30:00Z",
                    shouldTrack = true,
                )
            }
        }
        val sdkSessions = SalesSdkSessionManager(
            mintSession = { FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T12:00:00Z", trackingIntervalMinutes = 5) },
            clock = { nowMs },
        )
        val vm = SalesAttendanceViewModel(
            employeeId = "emp-1",
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = sdkSessions,
            pendingStore = PendingPunchStore(secureStore, mediaStore),
            mediaStore = mediaStore,
            disclosureStore = disclosureStore,
            onPunchTracking = {},
            geoProvider = { fix1 },
            clock = { nowMs },
        )

        // Disclosure must not open before day loads.
        assertFalse(vm.openDisclosure())
        assertFalse(vm.state.value.showDisclosure)

        vm.loadDay()
        advanceUntilIdle()
        assertTrue(vm.openDisclosure())
        vm.acceptDisclosure()
        assertFalse(vm.needsDisclosureForPunchIn())

        vm.onCameraCaptureFailed()
        assertEquals(SalesStrings.forLang("en").attendance.cameraCaptureFailed, vm.state.value.errorMessage)

        vm.submitCapturedPunch("check_in", selfie.absolutePath, "image/jpeg", livenessPassed = true)
        vm.submitCapturedPunch("check_in", selfie.absolutePath, "image/jpeg", livenessPassed = true)
        advanceUntilIdle()
        assertEquals(1, posts)
    }

    @Test
    fun istMidnightBoundaryCalculatesCorrectIstDates() {
        val beforeMidnight = Instant.parse("2026-12-28T18:29:59Z").toEpochMilli()
        assertEquals("2026-12-28", SalesDateTime.istDateString(beforeMidnight))
        assertEquals("2026-12-27", SalesDateTime.yesterdayIstDateString(beforeMidnight))

        val atMidnight = Instant.parse("2026-12-28T18:30:00Z").toEpochMilli()
        assertEquals("2026-12-29", SalesDateTime.istDateString(atMidnight))
        assertEquals("2026-12-28", SalesDateTime.yesterdayIstDateString(atMidnight))
    }
}
