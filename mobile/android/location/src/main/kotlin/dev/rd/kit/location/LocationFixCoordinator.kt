package dev.rd.kit.location

import android.content.Context
import dev.rd.kit.core.http.GeoFix
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

const val LOCATION_MAX_AGE_MS: Long = 240_000L
const val LOCATION_MONEY_MAX_AGE_MS: Long = 120_000L
const val LOCATION_MONEY_MAX_ACCURACY_M: Int = 200
const val LOCATION_REFRESH_INTERVAL_MS: Long = 120_000L
const val LOCATION_ACQUIRE_TIMEOUT_MS: Long = 15_000L
private const val FORCED_REFRESH_MAX_AGE_MS: Long = 5_000L
private const val DEFAULT_LOCATION_ACCURACY_M: Float = 5_000f

data class LocationGateState(
    val status: LocationGateStatus,
    val fix: GeoFix? = null,
)

sealed interface FixAcquireResult {
    data class Success(val fix: GeoFix) : FixAcquireResult
    data object PermissionDenied : FixAcquireResult
    data object ServicesOff : FixAcquireResult
    data object Unavailable : FixAcquireResult
}

/**
 * Coordinates fresh device location acquisition, foreground renewal, and 428 recovery
 * across [KitLocationGate], sign-in location prompts, and the HTTP `X-Geo` provider.
 */
class LocationFixCoordinator(
    val maxAgeMs: Long = LOCATION_MAX_AGE_MS,
    val refreshIntervalMs: Long = LOCATION_REFRESH_INTERVAL_MS,
    private val clock: () -> Long = System::currentTimeMillis,
    private val statusEvaluator: (Context) -> LocationGateStatus = ::evaluateLocationGate,
    private val cachedFixProvider: (Context) -> GeoFix? = { ctx ->
        lastKnownGeoFix(ctx, maxAgeMs = maxAgeMs, clock = clock)
    },
    private val activeFixFetcher: suspend (Context, Boolean) -> FixAcquireResult = { ctx, forceRefresh ->
        acquireViaLocationKit(
            context = ctx,
            maxAgeMs = if (forceRefresh) FORCED_REFRESH_MAX_AGE_MS else maxAgeMs,
        )
    },
    private val moneyFixFetcher: suspend (Context) -> FixAcquireResult = { ctx ->
        acquireViaLocationKit(
            context = ctx,
            maxAgeMs = FORCED_REFRESH_MAX_AGE_MS,
            requirePrecise = true,
            accuracyM = LOCATION_MONEY_MAX_ACCURACY_M.toFloat(),
        )
    },
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default),
) {
    private val mutex = Mutex()
    private val mutableState = MutableStateFlow(LocationGateState(LocationGateStatus.ACQUIRING_FIX))
    val state: StateFlow<LocationGateState> = mutableState.asStateFlow()

    fun isFixFresh(fix: GeoFix): Boolean {
        val ageMs = (clock() - fix.fixAtEpochMs).coerceAtLeast(0L)
        return ageMs <= maxAgeMs
    }

    /**
     * Returns the current fresh fix for `X-Geo` headers, or `null` if permission/services
     * were revoked or the fix is missing/stale. Updates [state] when revocation or expiry is detected.
     */
    fun currentFreshFix(context: Context): GeoFix? {
        val base = statusEvaluator(context)
        if (base != LocationGateStatus.READY) {
            mutableState.value = LocationGateState(base, null)
            return null
        }
        val existing = mutableState.value.fix
        if (existing != null && isFixFresh(existing)) {
            return existing
        }
        val cached = cachedFixProvider(context)?.takeIf(::isFixFresh)
        if (cached != null) {
            mutableState.value = LocationGateState(LocationGateStatus.READY, cached)
            return cached
        }
        if (mutableState.value.status == LocationGateStatus.READY) {
            mutableState.value = LocationGateState(LocationGateStatus.FIX_UNAVAILABLE, null)
        }
        return null
    }

    /**
     * Ensures a fresh fix is available, actively acquiring one with timeout when the cache
     * is empty/stale or [forceRefresh] is true.
     */
    suspend fun ensureFreshFix(
        context: Context,
        forceRefresh: Boolean = false,
    ): LocationGateState = mutex.withLock {
        val base = statusEvaluator(context)
        if (base != LocationGateStatus.READY) {
            val next = LocationGateState(base, null)
            mutableState.value = next
            return@withLock next
        }

        val currentFresh = if (!forceRefresh) {
            mutableState.value.fix?.takeIf(::isFixFresh)
                ?: cachedFixProvider(context)?.takeIf(::isFixFresh)
        } else {
            null
        }
        if (currentFresh != null) {
            val next = LocationGateState(LocationGateStatus.READY, currentFresh)
            mutableState.value = next
            return@withLock next
        }

        val hadValidFix = mutableState.value.fix?.takeIf(::isFixFresh) != null && !forceRefresh
        if (!hadValidFix) {
            mutableState.value = LocationGateState(LocationGateStatus.ACQUIRING_FIX, null)
        }

        val acquired = runCatching { activeFixFetcher(context, forceRefresh) }
            .getOrDefault(FixAcquireResult.Unavailable)

        val afterBase = statusEvaluator(context)
        if (afterBase != LocationGateStatus.READY) {
            val next = LocationGateState(afterBase, null)
            mutableState.value = next
            return@withLock next
        }

        val next = when (acquired) {
            is FixAcquireResult.Success -> {
                if (isFixFresh(acquired.fix)) {
                    LocationGateState(LocationGateStatus.READY, acquired.fix)
                } else {
                    LocationGateState(LocationGateStatus.FIX_UNAVAILABLE, null)
                }
            }
            FixAcquireResult.PermissionDenied -> LocationGateState(LocationGateStatus.PERMISSION_REQUIRED, null)
            FixAcquireResult.ServicesOff -> LocationGateState(LocationGateStatus.GPS_DISABLED, null)
            FixAcquireResult.Unavailable -> {
                val fallback = if (!forceRefresh) mutableState.value.fix?.takeIf(::isFixFresh) else null
                if (fallback != null) {
                    LocationGateState(LocationGateStatus.READY, fallback)
                } else {
                    LocationGateState(LocationGateStatus.FIX_UNAVAILABLE, null)
                }
            }
        }
        mutableState.value = next
        next
    }

    /**
     * Checks permission/services and renews the fix if missing, expired, or older than [refreshIntervalMs].
     */
    suspend fun refreshIfNeeded(context: Context): LocationGateState {
        val base = statusEvaluator(context)
        if (base != LocationGateStatus.READY) {
            val next = LocationGateState(base, null)
            mutableState.value = next
            return next
        }
        val current = mutableState.value.fix
        return when {
            current == null || !isFixFresh(current) -> ensureFreshFix(context, forceRefresh = false)
            (clock() - current.fixAtEpochMs).coerceAtLeast(0L) >= refreshIntervalMs ->
                renewInBackground(context)
            else -> {
                if (mutableState.value.status != LocationGateStatus.READY) {
                    mutableState.value = LocationGateState(LocationGateStatus.READY, current)
                }
                mutableState.value
            }
        }
    }

    /**
     * Renews a fix that is still valid. The fix stays in [state] meanwhile, so the open screen
     * is not replaced; a failed renewal is tried again until the fix is older than [maxAgeMs].
     */
    private suspend fun renewInBackground(context: Context): LocationGateState = mutex.withLock {
        val acquired = runCatching { activeFixFetcher(context, true) }
            .getOrDefault(FixAcquireResult.Unavailable)
        val base = statusEvaluator(context)
        val renewed = (acquired as? FixAcquireResult.Success)?.fix?.takeIf(::isFixFresh)
        val next = when {
            base != LocationGateStatus.READY -> LocationGateState(base, null)
            renewed != null -> LocationGateState(LocationGateStatus.READY, renewed)
            acquired is FixAcquireResult.PermissionDenied ->
                LocationGateState(LocationGateStatus.PERMISSION_REQUIRED, null)
            acquired is FixAcquireResult.ServicesOff -> LocationGateState(LocationGateStatus.GPS_DISABLED, null)
            mutableState.value.fix?.let(::isFixFresh) == true -> mutableState.value
            else -> LocationGateState(LocationGateStatus.FIX_UNAVAILABLE, null)
        }
        mutableState.value = next
        next
    }

    /**
     * Refreshes the location fix right before a money write if the current fix is missing,
     * approximate, less accurate than [LOCATION_MONEY_MAX_ACCURACY_M], or older than
     * [LOCATION_MONEY_MAX_AGE_MS].
     */
    suspend fun ensureFreshFixForMoney(context: Context): LocationGateState = mutex.withLock {
        val base = statusEvaluator(context)
        if (base != LocationGateStatus.READY) {
            val next = LocationGateState(base, null)
            mutableState.value = next
            return@withLock next
        }
        val current = mutableState.value.fix
        val ageMs = current?.let { (clock() - it.fixAtEpochMs).coerceAtLeast(0L) } ?: Long.MAX_VALUE
        val alreadySuitable = current != null &&
            current.precision == "precise" &&
            current.accuracyM <= LOCATION_MONEY_MAX_ACCURACY_M &&
            ageMs <= LOCATION_MONEY_MAX_AGE_MS / 2
        if (alreadySuitable) {
            return@withLock LocationGateState(LocationGateStatus.READY, current)
        }
        val acquired = runCatching { moneyFixFetcher(context) }
            .getOrDefault(FixAcquireResult.Unavailable)
        if (acquired is FixAcquireResult.Success && isFixFresh(acquired.fix)) {
            val next = LocationGateState(LocationGateStatus.READY, acquired.fix)
            mutableState.value = next
            return@withLock next
        }
        mutableState.value
    }

    /**
     * Called when the server rejects a request with 428 (`LOCATION_REQUIRED` / `LOCATION_STALE`).
     * Immediately blocks the gate and triggers an active fix refresh.
     */
    fun onLocationRequiredFromServer(context: Context) {
        val base = statusEvaluator(context)
        mutableState.value = if (base != LocationGateStatus.READY) {
            LocationGateState(base, null)
        } else {
            LocationGateState(LocationGateStatus.ACQUIRING_FIX, null)
        }
        scope.launch {
            ensureFreshFix(context, forceRefresh = true)
        }
    }

    /** Resets cached state (for tests). */
    fun resetForTest() {
        mutableState.value = LocationGateState(LocationGateStatus.ACQUIRING_FIX, null)
    }

    companion object {
        val shared: LocationFixCoordinator = LocationFixCoordinator()
    }
}

private suspend fun acquireViaLocationKit(
    context: Context,
    maxAgeMs: Long,
    requirePrecise: Boolean = false,
    accuracyM: Float = DEFAULT_LOCATION_ACCURACY_M,
): FixAcquireResult {
    val request = LocationRequest(
        requirePrecise = requirePrecise,
        accuracyM = accuracyM,
        timeoutMs = LOCATION_ACQUIRE_TIMEOUT_MS,
        maxAgeMs = maxAgeMs,
        blockMockLocation = false,
    )
    return when (val result = LocationKit.current(context, request)) {
        is LocationResult.Fix -> {
            if (!result.isStale) FixAcquireResult.Success(result.toGeoFix())
            else FixAcquireResult.Unavailable
        }
        is LocationResult.Timeout -> {
            val best = result.bestFix?.takeIf { !it.isStale }
            if (best != null) FixAcquireResult.Success(best.toGeoFix())
            else FixAcquireResult.Unavailable
        }
        is LocationResult.PermissionDenied -> FixAcquireResult.PermissionDenied
        LocationResult.ServicesOff -> FixAcquireResult.ServicesOff
        LocationResult.MockBlocked,
        LocationResult.Unavailable,
        -> FixAcquireResult.Unavailable
    }
}
