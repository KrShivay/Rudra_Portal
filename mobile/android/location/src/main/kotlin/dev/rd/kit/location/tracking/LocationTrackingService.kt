package dev.rd.kit.location.tracking

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationPrecision
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.LocationStrings
import dev.rd.kit.location.TrackingConfig
import dev.rd.kit.location.TrackingStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

/**
 * Foreground service (`foregroundServiceType="location"`) for periodic field route tracking.
 * Uses while-in-use location access started from an explicit UI action; does not restart on boot.
 */
class LocationTrackingService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var trackingJob: Job? = null
    private val json = Json { ignoreUnknownKeys = true }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopTracking()
                return START_NOT_STICKY
            }
            ACTION_START, null -> {
                val config = intent?.getStringExtra(EXTRA_CONFIG_JSON)?.let { raw ->
                    runCatching { json.decodeFromString<TrackingConfig>(raw) }.getOrNull()
                } ?: TrackingConfig()
                startForegroundWithNotification()
                startLoop(config)
                return START_STICKY
            }
            else -> return START_NOT_STICKY
        }
    }

    override fun onDestroy() {
        trackingJob?.cancel()
        scope.cancel()
        TrackingController.updateStatus(TrackingStatus.STOPPED)
        super.onDestroy()
    }

    private fun startForegroundWithNotification() {
        ensureNotificationChannel()
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startLoop(config: TrackingConfig) {
        trackingJob?.cancel()
        val store = TrackingController.storeOverride ?: LocationTrailStore(applicationContext)
        trackingJob = scope.launch {
            while (isActive) {
                if (TrackingController.isWithinWindow(config)) {
                    TrackingController.updateStatus(TrackingStatus.ACTIVE)
                    val result = LocationKit.current(
                        context = applicationContext,
                        request = LocationRequest(
                            requirePrecise = false,
                            accuracyM = 50f,
                            timeoutMs = 15_000L,
                            maxAgeMs = 10_000L,
                            blockMockLocation = config.blockMockLocation,
                        ),
                    )
                    if (result is LocationResult.Fix) {
                        store.append(
                            lat = result.lat,
                            lon = result.lon,
                            accuracyM = result.accuracyM,
                            fixAtEpochMs = result.fixTimeMs,
                            provider = result.provider,
                            isMock = result.isMock,
                            precision = if (result.precision == LocationPrecision.PRECISE) "precise" else "approximate",
                        )
                        LocationTrailUploadWorker.enqueue(
                            context = applicationContext,
                            endpoint = config.uploadEndpoint,
                            batchSize = config.batchSize,
                        )
                    }
                } else {
                    TrackingController.updateStatus(TrackingStatus.PAUSED_OUTSIDE_WINDOW)
                }
                delay(config.intervalMs.coerceAtLeast(15_000L))
            }
        }
    }

    private fun stopTracking() {
        trackingJob?.cancel()
        TrackingController.updateStatus(TrackingStatus.STOPPED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                LocationStrings.text("sdk.location.tracking.channelName", "Field route tracking"),
                NotificationManager.IMPORTANCE_LOW,
            )
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val stopIntent = Intent(this, LocationTrackingService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            0,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(LocationStrings.text("sdk.location.tracking.notifTitle", "Route tracking active"))
            .setContentText(LocationStrings.text("sdk.location.tracking.notifBody", "Recording location points while on duty."))
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                LocationStrings.text("sdk.location.tracking.stop", "Stop"),
                stopPending,
            )
            .build()
    }

    companion object {
        const val ACTION_START = "dev.rd.kit.location.tracking.START"
        const val ACTION_STOP = "dev.rd.kit.location.tracking.STOP"
        const val EXTRA_CONFIG_JSON = "config_json"
        private const val CHANNEL_ID = "rd_kit_location_tracking"
        private const val NOTIFICATION_ID = 9006
    }
}
