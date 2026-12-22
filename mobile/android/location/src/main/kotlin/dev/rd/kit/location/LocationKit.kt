package dev.rd.kit.location

import android.app.Activity
import android.content.Context
import dev.rd.kit.location.tracking.TrackingController
import kotlinx.coroutines.flow.StateFlow

object LocationKit {
    const val MODULE = "location"

    @Volatile
    internal var providerFactory: ((Context) -> LocationProvider)? = null

    suspend fun current(
        context: Context,
        request: LocationRequest = LocationRequest(),
        activity: Activity? = null,
        hasRequestedOnce: Boolean = false,
    ): LocationResult {
        val provider = providerFactory?.invoke(context) ?: AndroidLocationProvider(context)
        return currentWithProvider(
            provider = provider,
            request = request,
            activity = activity,
            hasRequestedOnce = hasRequestedOnce,
        )
    }

    internal suspend fun currentWithProvider(
        provider: LocationProvider,
        request: LocationRequest = LocationRequest(),
        activity: Activity? = null,
        hasRequestedOnce: Boolean = false,
        clock: () -> Long = System::currentTimeMillis,
    ): LocationResult = LocationFixAcquirer(provider, clock).acquire(
        request = request,
        activity = activity,
        hasRequestedOnce = hasRequestedOnce,
    )

    fun trackingState(): StateFlow<TrackingStatus> = TrackingController.state
}
