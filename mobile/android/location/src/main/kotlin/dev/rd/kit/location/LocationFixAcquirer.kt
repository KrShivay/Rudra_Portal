package dev.rd.kit.location

import android.app.Activity
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Acquires a [LocationResult] from a [LocationProvider] enforcing precision, maxAgeMs,
 * accuracyM, timeoutMs, services-enabled, and mock-location rules.
 */
internal class LocationFixAcquirer(
    private val provider: LocationProvider,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    suspend fun acquire(
        request: LocationRequest,
        activity: Activity? = null,
        hasRequestedOnce: Boolean = false,
    ): LocationResult {
        val perm = provider.hasPermission()
        if (perm == PermissionStatus.NONE) {
            return LocationResult.PermissionDenied(
                permanent = provider.isPermanentlyDenied(activity, hasRequestedOnce),
                approximateOnly = false,
            )
        }
        if (request.requirePrecise && perm == PermissionStatus.APPROXIMATE_ONLY) {
            return LocationResult.PermissionDenied(
                permanent = false,
                approximateOnly = true,
            )
        }
        if (!provider.isLocationEnabled()) {
            return LocationResult.ServicesOff
        }

        val now = clock()
        val lastKnown = runCatching { provider.getLastKnownFix() }.getOrNull()
        var staleFallback: LocationResult.Fix? = null

        if (lastKnown != null) {
            if (lastKnown.isMock && request.blockMockLocation) {
                return LocationResult.MockBlocked
            }
            val ageMs = (now - lastKnown.fixTimeMs).coerceAtLeast(0L)
            val isStale = ageMs > request.maxAgeMs
            val fix = lastKnown.toFix(isStale = isStale)
            if (!isStale && fix.accuracyM <= request.accuracyM) {
                return fix
            }
            staleFallback = fix
        }

        var bestFix: LocationResult.Fix? = if (staleFallback?.isStale == false) staleFallback else null
        var mockDetected = false

        val completedFix = withTimeoutOrNull(request.timeoutMs.coerceAtLeast(1L)) {
            var matched: LocationResult.Fix? = null
            provider.locationUpdates(request).firstOrNull { candidate ->
                if (candidate.isMock && request.blockMockLocation) {
                    mockDetected = true
                    return@firstOrNull true
                }
                val candidateAge = (clock() - candidate.fixTimeMs).coerceAtLeast(0L)
                val fix = candidate.toFix(isStale = candidateAge > request.maxAgeMs)
                if (bestFix == null || fix.accuracyM < bestFix!!.accuracyM) {
                    bestFix = fix
                }
                if (fix.accuracyM <= request.accuracyM) {
                    matched = fix
                    true
                } else {
                    false
                }
            }
            matched
        }

        if (mockDetected) {
            return LocationResult.MockBlocked
        }
        if (completedFix != null) {
            return completedFix
        }

        val fallback = bestFix ?: staleFallback
        return if (fallback != null) {
            LocationResult.Timeout(bestFix = fallback)
        } else {
            LocationResult.Timeout(bestFix = null)
        }
    }

    private fun FixCandidate.toFix(isStale: Boolean): LocationResult.Fix = LocationResult.Fix(
        lat = lat,
        lon = lon,
        accuracyM = accuracyM,
        fixTimeMs = fixTimeMs,
        provider = provider,
        isMock = isMock,
        precision = precision,
        isStale = isStale,
    )
}
