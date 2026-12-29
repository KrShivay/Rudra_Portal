package com.application.rdsales

import dev.rd.kit.location.TrackingPoint
import dev.rd.kit.location.tracking.ManagedTrackingConfig
import dev.rd.kit.location.tracking.UploadOutcome
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.session.SessionAuthException
import dev.rd.session.SessionTransport
import java.nio.file.Files
import java.time.Instant
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeSalesAttendanceGateway(
    var dayResponse: FieldAttendanceDayDto? = null,
    var sdkSessionHandler: () -> FieldSdkSessionDto? = {
        FieldSdkSessionDto(
            token = "sdk-token-1",
            expiresIn = 1800,
            expiresAt = "2026-12-29T12:30:00Z",
        )
    },
    var uploadHandler: (String, String) -> Pair<Int, String>? = { _, _ ->
        200 to """{"accepted":1,"duplicates":0,"skipped":0,"skippedPoints":[]}"""
    },
) : SalesAttendanceGateway {
    var sdkMintCount = 0
    val usedTokens = mutableListOf<String>()

    var beforeDayAnswer: () -> Unit = {}

    override suspend fun fetchDay(): FieldAttendanceDayDto? {
        val answer = dayResponse
        beforeDayAnswer()
        return answer
    }

    override suspend fun mintSdkSession(): FieldSdkSessionDto? {
        sdkMintCount++
        return sdkSessionHandler()
    }

    override suspend fun uploadTrail(
        sdkBearerToken: String,
        bodyJson: String,
    ): Pair<Int, String>? {
        usedTokens.add(sdkBearerToken)
        return uploadHandler(sdkBearerToken, bodyJson)
    }
}

class SalesTrackingControllerTest {

    private var nowMs = Instant.parse("2026-12-29T10:00:00Z").toEpochMilli()
    private val dir = Files.createTempDirectory("sales-tracking-test").toFile()
    private val secureStore = testSecureStore(dir)
    private var binding: String? = "dev-1"
    private val employees = ActiveEmployeeStore(secureStore) { binding }

    @After
    fun tearDown() {
        dir.deleteRecursively()
    }

    private val openDay = FieldAttendanceDayDto(
        employeeId = "emp-1",
        eventDate = "2026-12-29",
        open = true,
        shouldTrack = true,
        trackingIntervalMinutes = 5,
        trackingEndsAt = "2026-12-29T14:30:00Z",
        serverTime = "2026-12-29T10:00:00Z",
    )

    private fun controller(
        gateway: SalesAttendanceGateway,
        store: ActiveEmployeeStore = employees,
        start: (ManagedTrackingConfig) -> Unit = {},
        stop: () -> Unit = {},
        resume: (String) -> Unit = {},
    ) = SalesTrackingController(
        gateway = gateway,
        deviceBindingIdProvider = { binding },
        activeEmployee = store,
        languageProvider = { "en" },
        startTracking = start,
        stopTracking = stop,
        resumeUploads = resume,
        clock = { nowMs },
    )

    private fun point(owner: String) =
        TrackingPoint(1L, 28.61, 77.20, 10f, nowMs, "gps", false, "precise", null, owner, "dev-1")

    @Test
    fun uploadsGoOnAfterAndroidRestartsTheAppWithoutOpeningIt() = runTest {
        controller(FakeSalesAttendanceGateway(dayResponse = openDay)).onAppOpen()

        // New process: nothing in memory, no punch and no app open.
        val gateway = FakeSalesAttendanceGateway()
        val restarted = controller(gateway, ActiveEmployeeStore(testSecureStore(dir)) { binding })
        val outcome = restarted.createTrailUploader().uploadForOwner("/trail", "emp-1", listOf(point("emp-1")))
        assertTrue(outcome is UploadOutcome.Accepted)
    }

    @Test
    fun savedEmployeeCountsOnlyForItsBindingAndUntilSignOut() {
        employees.set("emp-1")
        assertEquals("emp-1", employees.get())
        binding = "dev-2"
        assertNull(employees.get())
        binding = "dev-1"
        controller(FakeSalesAttendanceGateway()).onSignOut()
        assertNull(employees.get())
    }

    @Test
    fun lateDayAnswerIsIgnoredAfterPunchOutOrSignOut() = runTest {
        val gateway = FakeSalesAttendanceGateway(dayResponse = openDay)
        var starts = 0
        val controller = controller(gateway, start = { starts++ })
        gateway.beforeDayAnswer = { controller.onSignOut() }
        controller.onAppOpen()
        gateway.beforeDayAnswer = {
            controller.onPunch(PunchTrackingInput("emp-1", "2026-12-29", "check_out", shouldTrack = false))
        }
        controller.onAppOpen()
        assertEquals(0, starts)
    }

    @Test
    fun appOpenSendsStoredPointsEvenWhenNotTracking() = runTest {
        val resumed = mutableListOf<String>()
        val day = openDay.copy(open = false, shouldTrack = false)
        controller(FakeSalesAttendanceGateway(dayResponse = day), resume = { resumed += it }).onAppOpen()
        assertEquals(listOf("emp-1"), resumed)
    }

    @Test
    fun onPunchStartsOnlyWhenServerSaysShouldTrackWithValidConfig() {
        var started: ManagedTrackingConfig? = null
        var stops = 0
        val controller = SalesTrackingController(
            gateway = FakeSalesAttendanceGateway(),
            deviceBindingIdProvider = { "dev-1" },
            activeEmployee = employees,
            languageProvider = { "hi" },
            startTracking = { started = it },
            stopTracking = { stops++ },
            clock = { nowMs },
        )

        controller.onPunch(
            PunchTrackingInput(
                employeeId = "emp-1",
                eventDate = "2026-12-29",
                eventType = "check_in",
                shouldTrack = true,
                trackingIntervalMinutes = 7,
                trackingEndsAt = "2026-12-29T14:30:00Z",
                serverTime = "2026-12-29T10:05:00Z",
            ),
        )
        assertNotNull(started)
        assertEquals("emp-1", started!!.employeeId)
        assertEquals(7, started!!.trackingIntervalMinutes)
        assertEquals(5 * 60 * 1000L, started!!.serverClockOffsetMs)
        assertEquals("hi", started!!.language)

        // Missing server interval stops instead of inventing defaults
        started = null
        controller.onPunch(
            PunchTrackingInput(
                employeeId = "emp-1",
                eventDate = "2026-12-29",
                eventType = "check_in",
                shouldTrack = true,
                trackingIntervalMinutes = null,
                trackingEndsAt = "2026-12-29T14:30:00Z",
                serverTime = "2026-12-29T10:05:00Z",
            ),
        )
        assertNull(started)
        assertEquals(1, stops)

        // Punch out stops tracking
        controller.onPunch(
            PunchTrackingInput(
                employeeId = "emp-1",
                eventDate = "2026-12-29",
                eventType = "check_out",
                shouldTrack = false,
            ),
        )
        assertEquals(2, stops)
    }

    @Test
    fun onAppOpenResumesWhenShouldTrackAndStopsOtherwise() = runTest {
        val gateway = FakeSalesAttendanceGateway(
            dayResponse = FieldAttendanceDayDto(
                employeeId = "emp-1",
                eventDate = "2026-12-29",
                open = true,
                shouldTrack = true,
                trackingIntervalMinutes = 5,
                trackingEndsAt = "2026-12-29T14:30:00Z",
                serverTime = "2026-12-29T10:00:00Z",
            ),
        )
        var started: ManagedTrackingConfig? = null
        var stops = 0
        val controller = SalesTrackingController(
            gateway = gateway,
            deviceBindingIdProvider = { "dev-1" },
            activeEmployee = employees,
            languageProvider = { "en" },
            startTracking = { started = it },
            stopTracking = { stops++ },
            clock = { nowMs },
        )

        controller.onAppOpen()
        assertNotNull(started)
        assertEquals(0, stops)

        gateway.dayResponse = gateway.dayResponse!!.copy(open = false, shouldTrack = false)
        controller.onAppOpen()
        assertEquals(1, stops)
    }

    @Test
    fun signOutAndSessionReplacedStopTrackingImmediately() {
        var stops = 0
        val controller = SalesTrackingController(
            gateway = FakeSalesAttendanceGateway(),
            deviceBindingIdProvider = { "dev-1" },
            activeEmployee = employees,
            languageProvider = { "en" },
            startTracking = {},
            stopTracking = { stops++ },
            clock = { nowMs },
        )
        controller.onSignOut()
        controller.onSessionReplaced()
        assertEquals(2, stops)
    }

    @Test
    fun uploaderRefreshesExpiredSdkTokenAndBlocksOtherEmployeePoints() = runTest {
        var mintCall = 0
        val gateway = FakeSalesAttendanceGateway(
            sdkSessionHandler = {
                mintCall++
                FieldSdkSessionDto(
                    token = "sdk-token-$mintCall",
                    expiresIn = 1800,
                    expiresAt = "2026-12-29T12:30:00Z",
                )
            },
            uploadHandler = { token, _ ->
                if (token == "sdk-token-1") 401 to """{"code":"UNAUTHORIZED"}"""
                else 200 to """{"accepted":1,"duplicates":0,"skipped":0}"""
            },
        )
        val controller = SalesTrackingController(
            gateway = gateway,
            deviceBindingIdProvider = { "dev-1" },
            activeEmployee = employees,
            languageProvider = { "en" },
            startTracking = {},
            stopTracking = {},
            clock = { nowMs },
        )
        employees.set("emp-1")
        val uploader = controller.createTrailUploader()

        // Different employee's points must never be uploaded
        val otherPoint = TrackingPoint(1L, 28.61, 77.20, 10f, nowMs, "gps", false, "precise", null, "emp-OTHER", "dev-1")
        val blocked = uploader.uploadForOwner("/sdk/location/v1/trail", "emp-OTHER", listOf(otherPoint))
        assertEquals(UploadOutcome.OwnerNotSignedIn, blocked)
        assertEquals(0, gateway.sdkMintCount)

        // Same employee: 401 triggers fresh SDK session mint and succeeds on retry
        val ownPoint = TrackingPoint(2L, 28.61, 77.20, 10f, nowMs, "gps", false, "precise", "CP", "emp-1", "dev-1")
        val outcome = uploader.uploadForOwner("/sdk/location/v1/trail", "emp-1", listOf(ownPoint))
        assertTrue(outcome is UploadOutcome.Accepted)
        assertEquals(2, gateway.sdkMintCount)
        assertEquals(listOf("sdk-token-1", "sdk-token-2"), gateway.usedTokens)
    }

    @Test
    fun notificationHiddenHintExistsInEnglishAndHindi() {
        assertTrue(SalesStrings.forLang("en").notificationHiddenHint.isNotBlank())
        assertTrue(SalesStrings.forLang("hi").notificationHiddenHint.isNotBlank())
    }

    @Test
    fun defaultGatewayReturnsNullWhenAuthHeadersThrowSessionAuthException() = runTest {
        val unusedTransport = object : SessionTransport {
            override suspend fun get(
                pathOrUrl: String,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = throw AssertionError("transport must not be called")

            override suspend fun postJson(
                pathOrUrl: String,
                jsonBody: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = throw AssertionError("transport must not be called")

            override suspend fun putJson(
                pathOrUrl: String,
                jsonBody: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = throw AssertionError("transport must not be called")

            override suspend fun delete(
                pathOrUrl: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = throw AssertionError("transport must not be called")
        }
        val gateway = DefaultSalesAttendanceGateway(
            transportProvider = { unusedTransport },
            authHeadersProvider = {
                throw SessionAuthException(code = "NETWORK_ERROR", message = "Network request failed", status = null)
            },
        )
        assertNull(gateway.fetchDay())
        assertNull(gateway.mintSdkSession())
    }
}
