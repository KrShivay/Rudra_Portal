package dev.rd.kit.location

import android.Manifest
import android.app.Application
import android.app.Service
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import androidx.work.ListenableWorker
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import dev.rd.kit.location.tracking.LocationTrackingService
import dev.rd.kit.location.tracking.LocationTrackingStrings
import dev.rd.kit.location.tracking.LocationTrailStore
import dev.rd.kit.location.tracking.LocationTrailUploadWorker
import dev.rd.kit.location.tracking.LocationTrailUploader
import dev.rd.kit.location.tracking.ManagedTrackingConfig
import dev.rd.kit.location.tracking.ServerClock
import dev.rd.kit.location.tracking.TrackingController
import dev.rd.kit.location.tracking.TrackingSessionStore
import dev.rd.kit.location.tracking.UploadOutcome
import dev.rd.kit.location.tracking.drainTrailBuffer
import dev.rd.kit.location.tracking.parseTrailUploadOutcome
import java.io.File
import java.nio.file.Files
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.time.Instant
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

private class ManagedTestCipherEngine(
    keyBytes: ByteArray = ByteArray(32).also { SecureRandom().nextBytes(it) },
) : StoreCipherEngine {
    private val key = SecretKeySpec(keyBytes, "AES")
    private val random = SecureRandom()

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val iv = ByteArray(12).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        val ciphertext = cipher.doFinal(plaintext)
        return ByteArray(1 + iv.size + ciphertext.size).apply {
            this[0] = iv.size.toByte()
            System.arraycopy(iv, 0, this, 1, iv.size)
            System.arraycopy(ciphertext, 0, this, 1 + iv.size, ciphertext.size)
        }
    }

    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray {
        if (payload.size < 2) throw GeneralSecurityException("Corrupt payload")
        val ivLen = payload[0].toInt() and 0xFF
        if (ivLen < 12 || payload.size <= 1 + ivLen) throw GeneralSecurityException("Invalid IV")
        val iv = payload.copyOfRange(1, 1 + ivLen)
        val ciphertext = payload.copyOfRange(1 + ivLen, payload.size)
        if (ciphertext.size < 16) throw GeneralSecurityException("Truncated GCM tag")
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        return cipher.doFinal(ciphertext)
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ManagedTrackingTest {

    private lateinit var app: Application
    private lateinit var dir: File
    private lateinit var cipher: ManagedTestCipherEngine
    private lateinit var secureStore: SecureStore
    private lateinit var trailStore: LocationTrailStore
    private lateinit var sessionStore: TrackingSessionStore
    private val json = Json { ignoreUnknownKeys = true }

    @Before
    fun setUp() {
        app = ApplicationProvider.getApplicationContext()
        dir = Files.createTempDirectory("managed-tracking-test").toFile()
        cipher = ManagedTestCipherEngine()
        secureStore = SecureStore(dir, cipher)
        trailStore = LocationTrailStore(secureStore)
        sessionStore = TrackingSessionStore(secureStore)

        TrackingController.storeOverride = trailStore
        TrackingController.sessionStoreOverride = sessionStore
        TrackingController.clockOverride = null
        TrackingController.elapsedOverride = null
        TrackingController.bootCountOverride = null
        TrackingController.beforeForegroundOverride = null
        TrackingController.fixProviderOverride = null
        TrackingController.addressProviderOverride = null
        TrackingController.uploadEnqueuerOverride = { _, _, _, _ -> }
        TrackingController.setUploader(null)
    }

    @After
    fun tearDown() {
        TrackingController.storeOverride = null
        TrackingController.sessionStoreOverride = null
        TrackingController.clockOverride = null
        TrackingController.elapsedOverride = null
        TrackingController.bootCountOverride = null
        TrackingController.beforeForegroundOverride = null
        TrackingController.fixProviderOverride = null
        TrackingController.addressProviderOverride = null
        TrackingController.uploadEnqueuerOverride = null
        TrackingController.setUploader(null)
        dir.deleteRecursively()
    }

    private fun sampleConfig(
        employeeId: String = "emp-1",
        deviceBindingId: String = "dev-1",
        eventDate: String = "2026-12-29",
        intervalMinutes: Int = 5,
        endsAtIso: String = "2026-12-29T14:30:00Z", // 20:00 IST
        serverClockOffsetMs: Long = 0L,
        language: String = "en",
    ) = ManagedTrackingConfig(
        employeeId = employeeId,
        deviceBindingId = deviceBindingId,
        eventDate = eventDate,
        trackingIntervalMinutes = intervalMinutes,
        trackingEndsAtEpochMs = Instant.parse(endsAtIso).toEpochMilli(),
        serverClockOffsetMs = serverClockOffsetMs,
        language = language,
    )

    @Test
    fun istDateAndMidnightBoundaryStopPreviousDayPunch() {
        // 2026-12-29 18:29:59 UTC == 2026-12-29 23:59:59 IST
        val beforeMidnight = Instant.parse("2026-12-29T18:29:59Z").toEpochMilli()
        // 2026-12-29 18:30:00 UTC == 2026-12-30 00:00:00 IST
        val afterMidnight = Instant.parse("2026-12-29T18:30:00Z").toEpochMilli()

        assertEquals("2026-12-29", ServerClock.istDateString(beforeMidnight))
        assertEquals("2026-12-30", ServerClock.istDateString(afterMidnight))

        val cfg = sampleConfig(endsAtIso = "2026-12-30T14:30:00Z")
        assertFalse(ServerClock.shouldStopManagedTracking(cfg, beforeMidnight))
        assertTrue(ServerClock.shouldStopManagedTracking(cfg, afterMidnight))
    }

    @Test
    fun wrongPhoneClockCorrectedUsingServerTimeOffset() {
        // Server says 19:55 IST (14:25 UTC); phone clock is 2 hours behind (17:55 IST / 12:25 UTC)
        val serverIso = "2026-12-29T14:25:00Z"
        val phoneBehindMs = Instant.parse("2026-12-29T12:25:00Z").toEpochMilli()
        val offset = ServerClock.computeOffsetMs(serverIso, phoneBehindMs)!!
        assertEquals(2 * 60 * 60 * 1000L, offset)

        val cfg = sampleConfig(
            endsAtIso = "2026-12-29T14:30:00Z", // 20:00 IST
            serverClockOffsetMs = offset,
        )
        // Still before 20:00 IST at 19:55 server time
        assertFalse(ServerClock.shouldStopManagedTracking(cfg, ServerClock.adjustedNowMs(offset, phoneBehindMs)))

        // Phone advances 5 minutes -> server reaches 20:00 IST -> stops!
        val phoneLaterMs = phoneBehindMs + 5 * 60 * 1000L
        assertTrue(ServerClock.shouldStopManagedTracking(cfg, ServerClock.adjustedNowMs(offset, phoneLaterMs)))
    }

    @Test
    fun systemRestartWithNoSavedStateStopsWithoutDefaults() {
        sessionStore.clear()
        val service = Robolectric.buildService(LocationTrackingService::class.java).create().get()
        val result = service.onStartCommand(null, 0, 1)
        assertEquals(Service.START_NOT_STICKY, result)
        assertTrue(shadowOf(service).isStoppedBySelf)
        assertEquals(TrackingStatus.STOPPED, TrackingController.state.value)
    }

    @Test
    fun systemRestartWithSavedManagedConfigResumesAndPastEndTimeStopsOffline() {
        val cfg = sampleConfig(endsAtIso = "2026-12-29T14:30:00Z")
        sessionStore.saveManaged(cfg)

        // Before end time: resumes sticky
        TrackingController.clockOverride = { Instant.parse("2026-12-29T10:00:00Z").toEpochMilli() }
        TrackingController.fixProviderOverride = { LocationResult.Unavailable }
        val service1 = Robolectric.buildService(LocationTrackingService::class.java).create().get()
        val r1 = service1.onStartCommand(null, 0, 1)
        assertEquals(Service.START_STICKY, r1)
        assertFalse(shadowOf(service1).isStoppedBySelf)

        // Past end time offline: stops itself and clears saved state
        TrackingController.clockOverride = { Instant.parse("2026-12-29T14:31:00Z").toEpochMilli() }
        val service2 = Robolectric.buildService(LocationTrackingService::class.java).create().get()
        val r2 = service2.onStartCommand(null, 0, 2)
        assertEquals(Service.START_NOT_STICKY, r2)
        assertTrue(shadowOf(service2).isStoppedBySelf)
        assertNull(sessionStore.loadManaged())
    }

    @Test
    fun actionStopAndEndTimeAlarmStopServiceAndClearState() {
        val cfg = sampleConfig()
        sessionStore.saveManaged(cfg)
        val service = Robolectric.buildService(LocationTrackingService::class.java).create().get()

        val stopIntent = Intent(app, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_STOP
        }
        assertEquals(Service.START_NOT_STICKY, service.onStartCommand(stopIntent, 0, 1))
        assertTrue(shadowOf(service).isStoppedBySelf)
        assertNull(sessionStore.loadManaged())

        sessionStore.saveManaged(cfg)
        val service2 = Robolectric.buildService(LocationTrackingService::class.java).create().get()
        val alarmIntent = Intent(app, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_END_TIME_ALARM
        }
        assertEquals(Service.START_NOT_STICKY, service2.onStartCommand(alarmIntent, 0, 2))
        assertTrue(shadowOf(service2).isStoppedBySelf)
        assertNull(sessionStore.loadManaged())
    }

    @Test
    fun sequenceNeverRestartsForSameDeviceBindingEvenAfterClear() {
        val p1 = trailStore.append(28.61, 77.20, 10f, 1000L, "gps", false, "precise", null, "emp-1", "dev-bind-1")
        val p2 = trailStore.append(28.62, 77.21, 10f, 2000L, "gps", false, "precise", null, "emp-1", "dev-bind-1")
        assertEquals(1L, p1.sequence)
        assertEquals(2L, p2.sequence)

        trailStore.clear()
        val p3 = trailStore.append(28.63, 77.22, 10f, 3000L, "gps", false, "precise", null, "emp-1", "dev-bind-1")
        assertEquals(3L, p3.sequence)
    }

    @Test
    fun employeePointsAreIsolatedAcrossEmployeeChange() = runTest {
        trailStore.append(28.61, 77.20, 10f, 1000L, "gps", false, "precise", "MG Road", "emp-A", "dev-1")
        trailStore.append(28.62, 77.21, 10f, 2000L, "gps", false, "precise", null, "emp-B", "dev-1")

        val uploadedOwners = mutableListOf<String?>()
        val uploader = object : LocationTrailUploader {
            override suspend fun upload(endpoint: String, points: List<TrackingPoint>) = UploadOutcome.Success
            override suspend fun uploadForOwner(
                endpoint: String,
                ownerId: String?,
                points: List<TrackingPoint>,
            ): UploadOutcome {
                uploadedOwners.add(ownerId)
                assertTrue(points.all { it.ownerId == "emp-B" })
                return UploadOutcome.Accepted(points.mapTo(linkedSetOf()) { it.sequence })
            }
        }

        val res = drainTrailBuffer(trailStore, uploader, "/sdk/location/v1/trail", 20, ownerId = "emp-B")
        assertEquals(ListenableWorker.Result.success(), res)
        assertEquals(listOf("emp-B"), uploadedOwners)
        // Employee A's point remains stored and unsent
        assertEquals(1, trailStore.sizeForOwner("emp-A"))
        assertEquals(0, trailStore.sizeForOwner("emp-B"))
    }

    @Test
    fun mockPointsAreDroppedAndNeverSentAsReal() = runTest {
        trailStore.append(28.61, 77.20, 10f, 1000L, "gps", true, "precise", null, "emp-1", "dev-1")
        trailStore.append(28.62, 77.21, 10f, 2000L, "gps", false, "precise", null, "emp-1", "dev-1")

        val sentPoints = mutableListOf<TrackingPoint>()
        val uploader = object : LocationTrailUploader {
            override suspend fun upload(endpoint: String, points: List<TrackingPoint>) = UploadOutcome.Success
            override suspend fun uploadForOwner(
                endpoint: String,
                ownerId: String?,
                points: List<TrackingPoint>,
            ): UploadOutcome {
                sentPoints.addAll(points)
                return UploadOutcome.Accepted(points.mapTo(linkedSetOf()) { it.sequence })
            }
        }

        val dropped = mutableListOf<Long>()
        val res = drainTrailBuffer(
            store = trailStore,
            uploader = uploader,
            endpoint = "/sdk/location/v1/trail",
            batchSize = 20,
            ownerId = "emp-1",
            onDroppedPoisonPoint = { dropped.add(it) },
        )
        assertEquals(ListenableWorker.Result.success(), res)
        assertEquals(listOf(1L), dropped)
        assertEquals(1, sentPoints.size)
        assertFalse(sentPoints.single().isMock)
        assertEquals(0, trailStore.size())
    }

    @Test
    fun mixedUploadResponseDuplicatesAndRetryableFailures() = runTest {
        val p1 = trailStore.append(28.61, 77.20, 10f, 1000L, "gps", false, "precise", null, "emp-1", "dev-1")
        val p2 = trailStore.append(28.62, 77.21, 10f, 2000L, "gps", false, "precise", null, "emp-1", "dev-1")
        val p3 = trailStore.append(28.63, 77.22, 10f, 3000L, "gps", false, "precise", null, "emp-1", "dev-1")
        val batch = listOf(p1, p2, p3)

        // Mixed response: 1 accepted, 1 duplicate, 1 skipped -> all 3 accounted for
        val mixed = parseTrailUploadOutcome(
            status = 200,
            bodyText = """{"accepted":1,"duplicates":1,"skipped":1,"skippedPoints":[{"seq":${p3.sequence},"reason":"OUTSIDE_PUNCH"}]}""",
            batch = batch,
        )
        assertTrue(mixed is UploadOutcome.Accepted)
        val acc = mixed as UploadOutcome.Accepted
        assertEquals(setOf(p1.sequence, p2.sequence), acc.acknowledgedSequences)
        assertEquals(setOf(p3.sequence), acc.skippedSequences)

        // Retryable errors keep points
        assertTrue(parseTrailUploadOutcome(401, "", batch) is UploadOutcome.RetryableFailure)
        assertTrue(parseTrailUploadOutcome(429, "", batch, retryAfterSeconds = 30) is UploadOutcome.RetryableFailure)
        assertTrue(parseTrailUploadOutcome(503, "", batch) is UploadOutcome.RetryableFailure)

        // Duplicate resend removes cleanly
        val dupOnly = parseTrailUploadOutcome(200, """{"accepted":0,"duplicates":3,"skipped":0}""", batch)
        assertTrue(dupOnly is UploadOutcome.Accepted)
        assertEquals(setOf(p1.sequence, p2.sequence, p3.sequence), (dupOnly as UploadOutcome.Accepted).acknowledgedSequences)
    }

    @Test
    fun malformedPointIsIsolatedByBisectionWithoutBlockingQueue() = runTest {
        val p1 = trailStore.append(28.61, 77.20, 10f, 1000L, "gps", false, "precise", null, "emp-1", "dev-1")
        val p2 = trailStore.append(28.62, 77.21, 10f, 2000L, "gps", false, "precise", null, "emp-1", "dev-1")
        val p3 = trailStore.append(28.63, 77.22, 10f, 3000L, "gps", false, "precise", null, "emp-1", "dev-1")
        val acceptedSeqs = mutableListOf<Long>()
        val droppedSeqs = mutableListOf<Long>()

        val uploader = object : LocationTrailUploader {
            override suspend fun upload(endpoint: String, points: List<TrackingPoint>) = UploadOutcome.Success
            override suspend fun uploadForOwner(
                endpoint: String,
                ownerId: String?,
                points: List<TrackingPoint>,
            ): UploadOutcome {
                if (points.any { it.sequence == p2.sequence }) {
                    return UploadOutcome.PermanentFailure("HTTP 422", statusCode = 422)
                }
                acceptedSeqs.addAll(points.map { it.sequence })
                return UploadOutcome.Accepted(points.mapTo(linkedSetOf()) { it.sequence })
            }
        }

        val res = drainTrailBuffer(
            store = trailStore,
            uploader = uploader,
            endpoint = "/sdk/location/v1/trail",
            batchSize = 10,
            ownerId = "emp-1",
            onDroppedPoisonPoint = { droppedSeqs.add(it) },
        )
        assertEquals(ListenableWorker.Result.success(), res)
        assertEquals(listOf(p2.sequence), droppedSeqs)
        assertEquals(setOf(p1.sequence, p3.sequence), acceptedSeqs.toSet())
        assertEquals(0, trailStore.size())
    }

    @Test
    fun damagedTrailStoreAndSessionStoreAreSetAsideWithoutCrashing() {
        // Seed a valid point first so sequence counter advances
        val p1 = trailStore.append(28.61, 77.20, 10f, 1000L, "gps", false, "precise", null, "emp-1", "dev-1")
        assertEquals(1L, p1.sequence)

        // Corrupt the encrypted trail buffer file on disk
        val bufferFile = File(dir, "${LocationTrailStore.STORE_KEY}.enc")
        assertTrue(bufferFile.exists())
        bufferFile.writeBytes(byteArrayOf(12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 99, 99))

        // Appending succeeds, sets aside the damaged file, AND keeps sequence moving forward!
        val p2 = trailStore.append(28.62, 77.21, 10f, 2000L, "gps", false, "precise", null, "emp-1", "dev-1")
        assertTrue(trailStore.hasSetAside())
        assertEquals(2L, p2.sequence)
        assertEquals(1, trailStore.size())

        // Corrupt the saved session config file on disk
        sessionStore.saveManaged(sampleConfig())
        val sessionFile = File(dir, "${TrackingSessionStore.KEY_MANAGED_CONFIG}.enc")
        assertTrue(sessionFile.exists())
        sessionFile.writeBytes(byteArrayOf(1, 2, 3))
        assertNull(sessionStore.loadManaged())
        assertTrue(secureStore.hasSetAside(TrackingSessionStore.KEY_MANAGED_CONFIG))
    }

    @Test
    fun notificationPermissionRefusedDoesNotStopTrackingAndStringsMatchLanguages() {
        shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
        assertFalse(TrackingController.hasNotificationPermission(app))
        TrackingController.updateNotificationPermissionState(app)
        assertFalse(TrackingController.notificationPermissionGranted.value)

        // Service still starts in foreground when notification permission is refused
        val cfg = sampleConfig(language = "hi")
        TrackingController.clockOverride = { Instant.parse("2026-12-29T10:00:00Z").toEpochMilli() }
        TrackingController.fixProviderOverride = { LocationResult.Unavailable }
        val startIntent = Intent(app, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_START_MANAGED
            putExtra(LocationTrackingService.EXTRA_MANAGED_CONFIG_JSON, json.encodeToString(cfg))
        }
        val service = Robolectric.buildService(LocationTrackingService::class.java).create().get()
        assertEquals(Service.START_STICKY, service.onStartCommand(startIntent, 0, 1))
        assertFalse(shadowOf(service).isStoppedBySelf)

        val enNotif = LocationTrackingService.buildNotification(app, "en")
        val hiNotif = LocationTrackingService.buildNotification(app, "hi")
        assertEquals(LocationTrackingStrings.forLang("en").title, enNotif.extras.getString("android.title"))
        assertEquals(LocationTrackingStrings.forLang("hi").title, hiNotif.extras.getString("android.title"))
        assertEquals(LocationTrackingStrings.forLang("hi").body, hiNotif.extras.getString("android.text"))
        assertNotNull(LocationTrackingStrings.forLang("en").notificationHiddenHint)
        assertNotNull(LocationTrackingStrings.forLang("hi").notificationHiddenHint)
    }

    @Test
    fun phoneClockChangeDoesNotMoveServerTimeButRebootFallsBackToTheOffset() {
        val start = Instant.parse("2026-12-29T10:00:00Z").toEpochMilli()
        var wall = start
        var elapsed = 5_000L
        TrackingController.clockOverride = { wall }
        TrackingController.elapsedOverride = { elapsed }
        TrackingController.bootCountOverride = 7
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)

        assertTrue(TrackingController.startManaged(app, sampleConfig()))
        val saved = sessionStore.loadManaged()!!

        // Ten minutes pass and the phone's clock jumps two hours ahead.
        elapsed += 600_000L
        wall += 600_000L + 7_200_000L
        assertEquals(start + 600_000L, TrackingController.serverNowMs(app, saved))

        TrackingController.bootCountOverride = 8
        elapsed = 9_000L
        assertEquals(wall, TrackingController.serverNowMs(app, saved))
    }

    @Test
    fun startWithoutLocationPermissionKeepsSettingsAndDoesNotStartTheService() {
        TrackingController.clockOverride = { Instant.parse("2026-12-29T10:00:00Z").toEpochMilli() }
        shadowOf(app).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        assertFalse(TrackingController.startManaged(app, sampleConfig()))
        assertNull(shadowOf(app).nextStartedService)
        assertNotNull(sessionStore.loadManaged())
        assertEquals(TrackingStatus.STOPPED, TrackingController.state.value)
    }

    @Test
    fun refusedForegroundStartStopsOnceAndKeepsSettings() {
        TrackingController.clockOverride = { Instant.parse("2026-12-29T10:00:00Z").toEpochMilli() }
        sessionStore.saveManaged(sampleConfig())
        val service = Robolectric.buildService(LocationTrackingService::class.java).create().get()
        TrackingController.beforeForegroundOverride = { throw SecurityException("no while-in-use location") }

        assertEquals(Service.START_NOT_STICKY, service.onStartCommand(null, 0, 1))
        assertTrue(shadowOf(service).isStoppedBySelf)
        assertNotNull(sessionStore.loadManaged())
    }

    @Test
    fun brokenOrExpiredStartStillEntersTheForegroundBeforeStopping() {
        TrackingController.clockOverride = { Instant.parse("2026-12-29T15:00:00Z").toEpochMilli() }
        val expired = json.encodeToString(sampleConfig())
        for ((action, extra) in listOf(
            LocationTrackingService.ACTION_START_MANAGED to "broken",
            LocationTrackingService.ACTION_START_MANAGED to expired,
            LocationTrackingService.ACTION_START to "broken",
        )) {
            val intent = Intent(app, LocationTrackingService::class.java).setAction(action)
                .putExtra(LocationTrackingService.EXTRA_MANAGED_CONFIG_JSON, extra)
                .putExtra(LocationTrackingService.EXTRA_CONFIG_JSON, extra)
            val service = Robolectric.buildService(LocationTrackingService::class.java).create().get()
            assertEquals(Service.START_NOT_STICKY, service.onStartCommand(intent, 0, 1))
            assertEquals(LocationTrackingService.NOTIFICATION_ID, shadowOf(service).lastForegroundNotificationId)
            assertTrue(shadowOf(service).isStoppedBySelf)
        }
    }

    @Test
    fun eachEmployeeHasTheirOwnUploadQueueAndASignedOutOwnerEndsWithoutRetry() = runTest {
        val a = LocationTrailUploadWorker.uniqueWorkName("emp-A")
        assertFalse(a == LocationTrailUploadWorker.uniqueWorkName("emp-B"))
        assertFalse(a.contains("emp-A"))

        trailStore.append(28.61, 77.20, 10f, 1000L, "gps", false, "precise", null, "emp-A", "dev-1")
        val uploader = object : LocationTrailUploader {
            override suspend fun upload(endpoint: String, points: List<TrackingPoint>) =
                UploadOutcome.OwnerNotSignedIn
        }
        assertEquals(
            ListenableWorker.Result.success(),
            drainTrailBuffer(trailStore, uploader, "/trail", 20, ownerId = "emp-A"),
        )
        assertEquals(1, trailStore.sizeForOwner("emp-A"))

        val resumed = mutableListOf<String?>()
        TrackingController.uploadEnqueuerOverride = { _, _, _, owner -> resumed += owner }
        TrackingController.resumePendingUploads(app, "emp-A")
        TrackingController.resumePendingUploads(app, "emp-B")
        assertEquals(listOf<String?>("emp-A"), resumed)
    }

    @Test
    fun locationManifestDeclaresNoBackgroundLocation() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertFalse(manifest.contains("ACCESS_BACKGROUND_LOCATION"))
        assertTrue(manifest.contains("POST_NOTIFICATIONS"))
        assertTrue(manifest.contains("foregroundServiceType=\"location\""))
    }
}
