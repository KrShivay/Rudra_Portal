package com.application.rdagent.common.ui

import android.app.Application
import com.application.rdagent.common.net.KitAppTransport
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.location.FixAcquireResult
import dev.rd.kit.core.http.KitHttpClient
import java.net.ServerSocket
import kotlin.concurrent.thread
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LocationFixCoordinatorTest {

    private fun app(): Application = RuntimeEnvironment.getApplication()

    @Test
    fun coldCacheWaitsThenOpensAndSharesFreshFixWithXGeo() = runTest {
        var now = 1_000_000L
        val gateFixDeferred = CompletableDeferred<FixAcquireResult>()
        val coordinator = LocationFixCoordinator(
            maxAgeMs = 240_000L,
            refreshIntervalMs = 120_000L,
            clock = { now },
            statusEvaluator = { LocationGateStatus.READY },
            cachedFixProvider = { null },
            activeFixFetcher = { _, _ -> gateFixDeferred.await() },
            scope = this,
        )

        val job = launch { coordinator.ensureFreshFix(app()) }
        advanceUntilIdle()

        assertEquals(LocationGateStatus.ACQUIRING_FIX, coordinator.state.value.status)
        assertNull(coordinator.currentFreshFix(app()))

        val fix = GeoFix(12.9716, 77.5946, 15, now, "precise", mock = false)
        gateFixDeferred.complete(FixAcquireResult.Success(fix))
        job.join()

        assertEquals(LocationGateStatus.READY, coordinator.state.value.status)
        assertEquals(fix, coordinator.currentFreshFix(app()))
    }

    @Test
    fun expiryWhileStationaryRefreshesAndBlocksWhenRenewalFails() = runTest {
        var now = 1_000_000L
        var nextResult: FixAcquireResult = FixAcquireResult.Success(
            GeoFix(12.9716, 77.5946, 15, now, "precise", mock = false),
        )
        val coordinator = LocationFixCoordinator(
            maxAgeMs = 240_000L,
            refreshIntervalMs = 120_000L,
            clock = { now },
            statusEvaluator = { LocationGateStatus.READY },
            cachedFixProvider = { null },
            activeFixFetcher = { _, _ -> nextResult },
            scope = this,
        )

        coordinator.ensureFreshFix(app())
        assertEquals(LocationGateStatus.READY, coordinator.state.value.status)

        // Advance past refreshIntervalMs (stationary) -> proactive renewal succeeds.
        now += 130_000L
        val refreshedFix = GeoFix(12.9716, 77.5946, 12, now, "precise", mock = false)
        nextResult = FixAcquireResult.Success(refreshedFix)
        coordinator.refreshIfNeeded(app())
        assertEquals(LocationGateStatus.READY, coordinator.state.value.status)
        assertEquals(refreshedFix, coordinator.currentFreshFix(app()))

        // Advance past maxAgeMs and make renewal fail -> gate blocks and X-Geo returns null.
        now += 250_000L
        nextResult = FixAcquireResult.Unavailable
        assertNull(coordinator.currentFreshFix(app()))
        coordinator.refreshIfNeeded(app())
        assertEquals(LocationGateStatus.FIX_UNAVAILABLE, coordinator.state.value.status)
        assertNull(coordinator.currentFreshFix(app()))
    }

    @Test
    fun renewalKeepsTheOpenScreenWhileTheFixIsStillValid() = runTest {
        var now = 1_000_000L
        val first = GeoFix(12.9716, 77.5946, 15, now, "precise", mock = false)
        var nextResult: FixAcquireResult = FixAcquireResult.Success(first)
        lateinit var coordinator: LocationFixCoordinator
        val seenDuringFetch = mutableListOf<LocationGateState>()
        coordinator = LocationFixCoordinator(
            maxAgeMs = 240_000L,
            refreshIntervalMs = 120_000L,
            clock = { now },
            statusEvaluator = { LocationGateStatus.READY },
            cachedFixProvider = { null },
            activeFixFetcher = { _, _ ->
                seenDuringFetch += coordinator.state.value
                nextResult
            },
            scope = this,
        )
        coordinator.ensureFreshFix(app())
        seenDuringFetch.clear()

        // The renewal fails: the gate stays open on the old fix, which is still valid.
        now += 130_000L
        nextResult = FixAcquireResult.Unavailable
        coordinator.refreshIfNeeded(app())
        assertEquals(listOf(LocationGateState(LocationGateStatus.READY, first)), seenDuringFetch)
        assertEquals(LocationGateState(LocationGateStatus.READY, first), coordinator.state.value)

        // Past the maximum age it blocks as before.
        now += 120_000L
        coordinator.refreshIfNeeded(app())
        assertEquals(LocationGateStatus.FIX_UNAVAILABLE, coordinator.state.value.status)
    }

    @Test
    fun revocationBlocksAndRecoveryOpens() = runTest {
        var now = 1_000_000L
        var status = LocationGateStatus.READY
        val coordinator = LocationFixCoordinator(
            maxAgeMs = 240_000L,
            refreshIntervalMs = 120_000L,
            clock = { now },
            statusEvaluator = { status },
            cachedFixProvider = { null },
            activeFixFetcher = { _, _ ->
                FixAcquireResult.Success(GeoFix(12.9716, 77.5946, 15, now, "precise", mock = false))
            },
            scope = this,
        )

        coordinator.ensureFreshFix(app())
        assertEquals(LocationGateStatus.READY, coordinator.state.value.status)
        assertNotNull(coordinator.currentFreshFix(app()))

        // Permission revoked while running.
        status = LocationGateStatus.PERMISSION_REQUIRED
        assertNull(coordinator.currentFreshFix(app()))
        assertEquals(LocationGateStatus.PERMISSION_REQUIRED, coordinator.state.value.status)

        // GPS disabled after permission restored.
        status = LocationGateStatus.GPS_DISABLED
        coordinator.ensureFreshFix(app())
        assertEquals(LocationGateStatus.GPS_DISABLED, coordinator.state.value.status)
        assertNull(coordinator.currentFreshFix(app()))

        // Recovery: permission and GPS restored -> gate acquires fix and opens.
        status = LocationGateStatus.READY
        now += 5_000L
        coordinator.ensureFreshFix(app())
        assertEquals(LocationGateStatus.READY, coordinator.state.value.status)
        assertNotNull(coordinator.currentFreshFix(app()))
    }

    @Test
    fun http428LocationProblemTriggersRefreshAndBlocksGate() = runTest {
        var now = 1_000_000L
        val refreshDeferred = CompletableDeferred<FixAcquireResult>()
        val coordinator = LocationFixCoordinator(
            maxAgeMs = 240_000L,
            refreshIntervalMs = 120_000L,
            clock = { now },
            statusEvaluator = { LocationGateStatus.READY },
            cachedFixProvider = { null },
            activeFixFetcher = { _, forceRefresh ->
                if (forceRefresh) {
                    refreshDeferred.await()
                } else {
                    FixAcquireResult.Success(GeoFix(12.9716, 77.5946, 15, now, "precise", mock = false))
                }
            },
            scope = this,
        )

        coordinator.ensureFreshFix(app())
        assertEquals(LocationGateStatus.READY, coordinator.state.value.status)

        val body = """{"status":428,"code":"LOCATION_STALE","detail":"Location fix is stale"}"""
        val server = ServerSocket(0)
        val serverThread = thread(isDaemon = true) {
            runCatching {
                server.accept().use { socket ->
                    val reader = socket.getInputStream().bufferedReader()
                    while (true) {
                        val line = reader.readLine() ?: break
                        if (line.isEmpty()) break
                    }
                    val response = buildString {
                        append("HTTP/1.1 428 Precondition Required\r\n")
                        append("Content-Type: application/problem+json\r\n")
                        append("Content-Length: ${body.toByteArray(Charsets.UTF_8).size}\r\n")
                        append("Connection: close\r\n\r\n")
                        append(body)
                    }
                    socket.getOutputStream().write(response.toByteArray(Charsets.UTF_8))
                    socket.getOutputStream().flush()
                }
            }
        }
        try {
            val client = KitHttpClient.forLocalhostTest("http://127.0.0.1:${server.localPort}")
            val transport = KitAppTransport(
                client = client,
                onLocationProblem = { coordinator.onLocationRequiredFromServer(app()) },
            )

            var caught: KitError.Server? = null
            try {
                transport.get("/app/auth/v1/session", requiresAuth = false)
            } catch (e: KitError.Server) {
                caught = e
            }
            assertNotNull(caught)
            assertEquals(428, caught?.status)
            assertTrue(coordinator.state.value.status == LocationGateStatus.ACQUIRING_FIX)
            assertNull(coordinator.state.value.fix)

            now += 1_000L
            val freshFix = GeoFix(12.9720, 77.5950, 10, now, "precise", mock = false)
            refreshDeferred.complete(FixAcquireResult.Success(freshFix))
            advanceUntilIdle()

            assertEquals(LocationGateStatus.READY, coordinator.state.value.status)
            assertEquals(freshFix, coordinator.currentFreshFix(app()))
        } finally {
            runCatching { server.close() }
            serverThread.join(1_000)
        }
    }
}
