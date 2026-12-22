package dev.rd.kit.location.tracking

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import dev.rd.kit.location.TrackingConfig
import dev.rd.kit.location.TrackingStatus
import java.util.Calendar
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

object TrackingController {
    private val json = Json { ignoreUnknownKeys = true }
    private val mutableState = MutableStateFlow(TrackingStatus.IDLE)
    val state: StateFlow<TrackingStatus> = mutableState.asStateFlow()

    @Volatile
    internal var uploaderOverride: LocationTrailUploader? = null

    @Volatile
    internal var storeOverride: LocationTrailStore? = null

    /**
     * Starts foreground location tracking. Must be called from an explicit user UI action
     * while the app is visible (while-in-use permission; never requests background location).
     */
    fun start(context: Context, config: TrackingConfig = TrackingConfig()) {
        val appContext = context.applicationContext
        val intent = Intent(appContext, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_START
            putExtra(LocationTrackingService.EXTRA_CONFIG_JSON, json.encodeToString(config))
        }
        ContextCompat.startForegroundService(appContext, intent)
    }

    fun stop(context: Context) {
        val appContext = context.applicationContext
        val intent = Intent(appContext, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_STOP
        }
        appContext.startService(intent)
        mutableState.value = TrackingStatus.STOPPED
    }

    internal fun updateStatus(status: TrackingStatus) {
        mutableState.value = status
    }

    fun isWithinWindow(
        config: TrackingConfig,
        hourOfDay: Int? = null,
        minute: Int? = null,
    ): Boolean {
        val nowCal = Calendar.getInstance()
        val h = hourOfDay ?: nowCal.get(Calendar.HOUR_OF_DAY)
        val m = minute ?: nowCal.get(Calendar.MINUTE)
        val currentMinutes = h * 60 + m
        val startMinutes = config.windowStartHour * 60 + config.windowStartMinute
        val endMinutes = config.windowEndHour * 60 + config.windowEndMinute
        return if (startMinutes <= endMinutes) {
            currentMinutes in startMinutes..endMinutes
        } else {
            currentMinutes >= startMinutes || currentMinutes <= endMinutes
        }
    }
}
