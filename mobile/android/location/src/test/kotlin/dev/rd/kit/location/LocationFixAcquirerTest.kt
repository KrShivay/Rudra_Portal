package dev.rd.kit.location

import android.app.Activity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeLocationProvider(
    var gmsAvailable: Boolean = true,
    var permission: PermissionStatus = PermissionStatus.PRECISE,
    var permanentlyDenied: Boolean = false,
    var locationEnabled: Boolean = true,
    var airplaneMode: Boolean = false,
    var lastKnown: FixCandidate? = null,
    var updates: Flow<FixCandidate> = emptyFlow(),
) : LocationProvider {
    override fun isGmsAvailable(): Boolean = gmsAvailable
    override fun hasPermission(): PermissionStatus = permission
    override fun isPermanentlyDenied(activity: Activity?, hasRequestedOnce: Boolean): Boolean = permanentlyDenied
    override fun isLocationEnabled(): Boolean = locationEnabled
    override fun isAirplaneMode(): Boolean = airplaneMode
    override suspend fun getLastKnownFix(): FixCandidate? = lastKnown
    override fun locationUpdates(request: LocationRequest): Flow<FixCandidate> = updates
}

class LocationFixAcquirerTest {

    private var nowMs = 1_000_000L

    @Test
    fun freshAccurateLastKnownFixReturnsImmediately() = runTest {
        val provider = FakeLocationProvider(
            lastKnown = FixCandidate(28.6139, 77.2090, 12f, nowMs - 2_000L, "fused", false, LocationPrecision.PRECISE),
        )
        val result = LocationKit.currentWithProvider(provider, LocationRequest(), clock = { nowMs })
        assertTrue(result is LocationResult.Fix)
        val fix = result as LocationResult.Fix
        assertEquals(28.6139, fix.lat, 0.0001)
        assertFalse(fix.isStale)
        assertEquals(LocationPrecision.PRECISE, fix.precision)
    }

    @Test
    fun staleLastKnownTriggersFreshUpdatesUntilAccuracyMet() = runTest {
        val provider = FakeLocationProvider(
            lastKnown = FixCandidate(28.60, 77.20, 15f, nowMs - 60_000L, "gps", false, LocationPrecision.PRECISE),
            updates = flow {
                emit(FixCandidate(28.61, 77.21, 120f, nowMs, "network", false, LocationPrecision.PRECISE))
                emit(FixCandidate(28.6139, 77.2090, 18f, nowMs, "gps", false, LocationPrecision.PRECISE))
            },
        )
        val result = LocationKit.currentWithProvider(provider, LocationRequest(accuracyM = 25f), clock = { nowMs })
        assertTrue(result is LocationResult.Fix)
        val fix = result as LocationResult.Fix
        assertEquals(18f, fix.accuracyM)
        assertFalse(fix.isStale)
    }

    @Test
    fun timeoutReturnsBestFixWhenAccuracyThresholdNotMet() = runTest {
        val provider = FakeLocationProvider(
            updates = flow {
                emit(FixCandidate(28.61, 77.21, 90f, nowMs, "network", false, LocationPrecision.PRECISE))
                emit(FixCandidate(28.62, 77.22, 65f, nowMs, "gps", false, LocationPrecision.PRECISE))
            },
        )
        val result = LocationKit.currentWithProvider(
            provider,
            LocationRequest(accuracyM = 20f, timeoutMs = 100L),
            clock = { nowMs },
        )
        assertTrue(result is LocationResult.Timeout)
        val best = (result as LocationResult.Timeout).bestFix
        assertEquals(65f, best?.accuracyM)
    }

    @Test
    fun timeoutWithNoFixReturnsNullBestFix() = runTest {
        val provider = FakeLocationProvider(updates = emptyFlow())
        val result = LocationKit.currentWithProvider(provider, LocationRequest(timeoutMs = 50L), clock = { nowMs })
        assertTrue(result is LocationResult.Timeout)
        assertNull((result as LocationResult.Timeout).bestFix)
    }

    @Test
    fun permissionDeniedAndPermanentDeniedAreDistinguished() = runTest {
        val deniedProvider = FakeLocationProvider(permission = PermissionStatus.NONE, permanentlyDenied = false)
        val r1 = LocationKit.currentWithProvider(deniedProvider, clock = { nowMs })
        assertEquals(LocationResult.PermissionDenied(permanent = false, approximateOnly = false), r1)

        val permProvider = FakeLocationProvider(permission = PermissionStatus.NONE, permanentlyDenied = true)
        val r2 = LocationKit.currentWithProvider(permProvider, hasRequestedOnce = true, clock = { nowMs })
        assertEquals(LocationResult.PermissionDenied(permanent = true, approximateOnly = false), r2)
    }

    @Test
    fun approximateOnlyRejectedWhenPreciseRequiredAndAcceptedOtherwise() = runTest {
        val provider = FakeLocationProvider(
            permission = PermissionStatus.APPROXIMATE_ONLY,
            lastKnown = FixCandidate(28.61, 77.20, 40f, nowMs - 1_000L, "network", false, LocationPrecision.APPROXIMATE),
        )
        val strict = LocationKit.currentWithProvider(provider, LocationRequest(requirePrecise = true), clock = { nowMs })
        assertEquals(LocationResult.PermissionDenied(permanent = false, approximateOnly = true), strict)

        val relaxed = LocationKit.currentWithProvider(provider, LocationRequest(requirePrecise = false), clock = { nowMs })
        assertTrue(relaxed is LocationResult.Fix)
        assertEquals(LocationPrecision.APPROXIMATE, (relaxed as LocationResult.Fix).precision)
    }

    @Test
    fun servicesOffReturnsServicesOff() = runTest {
        val provider = FakeLocationProvider(locationEnabled = false)
        val result = LocationKit.currentWithProvider(provider, clock = { nowMs })
        assertEquals(LocationResult.ServicesOff, result)
    }

    @Test
    fun airplaneModeStillAcquiresGpsFixWhenLocationEnabled() = runTest {
        val provider = FakeLocationProvider(
            gmsAvailable = false,
            airplaneMode = true,
            locationEnabled = true,
            updates = flow {
                emit(FixCandidate(19.0760, 72.8777, 15f, nowMs, "gps", false, LocationPrecision.PRECISE))
            },
        )
        val result = LocationKit.currentWithProvider(provider, clock = { nowMs })
        assertTrue(result is LocationResult.Fix)
        assertEquals("gps", (result as LocationResult.Fix).provider)
    }

    @Test
    fun mockLocationBlockedOrFlaggedPerConfig() = runTest {
        val provider = FakeLocationProvider(
            lastKnown = FixCandidate(28.61, 77.20, 10f, nowMs - 1_000L, "gps", isMock = true, LocationPrecision.PRECISE),
        )
        val blocked = LocationKit.currentWithProvider(provider, LocationRequest(blockMockLocation = true), clock = { nowMs })
        assertEquals(LocationResult.MockBlocked, blocked)

        val allowed = LocationKit.currentWithProvider(provider, LocationRequest(blockMockLocation = false), clock = { nowMs })
        assertTrue(allowed is LocationResult.Fix)
        assertTrue((allowed as LocationResult.Fix).isMock)
    }
}
