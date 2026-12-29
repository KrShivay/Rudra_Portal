package dev.rd.kit.location.tracking

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.work.ExistingWorkPolicy
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.TrackingConfig
import dev.rd.kit.location.TrackingStatus
import java.io.File
import java.util.Calendar
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

object TrackingController {
    private const val RESUME_BATCH_SIZE = 50
    private val json = Json { ignoreUnknownKeys = true }
    private val mutableState = MutableStateFlow(TrackingStatus.IDLE)
    val state: StateFlow<TrackingStatus> = mutableState.asStateFlow()

    private val mutableNotificationPermissionGranted = MutableStateFlow(true)
    val notificationPermissionGranted: StateFlow<Boolean> =
        mutableNotificationPermissionGranted.asStateFlow()

    @Volatile
    internal var uploaderOverride: LocationTrailUploader? = null

    /**
     * Installs a host-provided [LocationTrailUploader] (e.g., Sales app using `/field/attendance/v1/sdk-session`).
     * Passing null restores the default [KitHttpTrailUploader].
     */
    fun setUploader(uploader: LocationTrailUploader?) {
        uploaderOverride = uploader
    }

    @Volatile
    internal var storeOverride: LocationTrailStore? = null

    @Volatile
    internal var sessionStoreOverride: TrackingSessionStore? = null

    @Volatile
    internal var clockOverride: (() -> Long)? = null

    @Volatile
    internal var elapsedOverride: (() -> Long)? = null

    @Volatile
    internal var bootCountOverride: Int? = null

    /** Test hook: throw here to act like Android refusing the foreground start. */
    @Volatile
    internal var beforeForegroundOverride: (() -> Unit)? = null

    @Volatile
    internal var fixProviderOverride: (suspend (Context) -> LocationResult)? = null

    @Volatile
    internal var addressProviderOverride: (suspend (Context, LocationResult.Fix) -> String?)? = null

    @Volatile
    internal var uploadEnqueuerOverride: ((Context, String, Int, String?) -> Unit)? = null

    /**
     * Legacy partner API: starts foreground location tracking from an explicit user UI action.
     * Kept backwards-compatible for existing hosts of `:location`.
     */
    fun start(context: Context, config: TrackingConfig = TrackingConfig()) {
        val appContext = context.applicationContext
        sessionStore(appContext).saveLegacy(config)
        updateNotificationPermissionState(appContext)
        val intent = Intent(appContext, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_START
            putExtra(LocationTrackingService.EXTRA_CONFIG_JSON, json.encodeToString(config))
        }
        ContextCompat.startForegroundService(appContext, intent)
    }

    /**
     * Host-controlled tracking API (e.g., Sales attendance): starts ONLY after the server says
     * `shouldTrack == true` with server-issued interval, end time, and server clock offset.
     *
     * Returns false when tracking could not start (no location permission, or the app is no longer
     * in the foreground). The settings stay saved, so the next app open can try again.
     */
    fun startManaged(context: Context, config: ManagedTrackingConfig): Boolean {
        val appContext = context.applicationContext
        val localNow = (clockOverride ?: System::currentTimeMillis)()
        val serverNow = ServerClock.adjustedNowMs(config.serverClockOffsetMs, localNow)
        if (ServerClock.shouldStopManagedTracking(config, serverNow)) {
            stopManaged(appContext)
            return false
        }
        val anchored = config.copy(
            anchorServerMs = serverNow,
            anchorElapsedMs = elapsedNowMs(),
            anchorBootCount = bootCount(appContext),
        )
        sessionStore(appContext).saveManaged(anchored)
        updateNotificationPermissionState(appContext)
        // Without the permission the service cannot enter the foreground and Android kills the app.
        if (!hasLocationPermission(appContext)) {
            mutableState.value = TrackingStatus.STOPPED
            return false
        }
        val intent = Intent(appContext, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_START_MANAGED
            putExtra(LocationTrackingService.EXTRA_MANAGED_CONFIG_JSON, json.encodeToString(anchored))
        }
        return try {
            ContextCompat.startForegroundService(appContext, intent)
            true
        } catch (_: IllegalStateException) {
            // Android 12+: not allowed once the app has left the foreground.
            mutableState.value = TrackingStatus.STOPPED
            false
        } catch (_: SecurityException) {
            mutableState.value = TrackingStatus.STOPPED
            false
        }
    }

    /**
     * Server time now. Uses the monotonic clock while the phone has not rebooted since tracking
     * started, so correcting or changing the phone's clock cannot shift points or the end time.
     */
    internal fun serverNowMs(context: Context, config: ManagedTrackingConfig): Long {
        val anchorServer = config.anchorServerMs
        val anchorElapsed = config.anchorElapsedMs
        val elapsed = elapsedNowMs()
        if (
            anchorServer != null && anchorElapsed != null && elapsed >= anchorElapsed &&
            config.anchorBootCount != null && config.anchorBootCount == bootCount(context)
        ) {
            return anchorServer + (elapsed - anchorElapsed)
        }
        val localNow = (clockOverride ?: System::currentTimeMillis)()
        return ServerClock.adjustedNowMs(config.serverClockOffsetMs, localNow)
    }

    internal fun elapsedNowMs(): Long = (elapsedOverride ?: SystemClock::elapsedRealtime)()

    private fun bootCount(context: Context): Int? = bootCountOverride
        ?: Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
            .takeIf { it >= 0 }

    fun hasLocationPermission(context: Context): Boolean =
        listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            .any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }

    /** Sends points an employee still has on this phone, without waiting for a new point. */
    fun resumePendingUploads(context: Context, ownerId: String) {
        val appContext = context.applicationContext
        val store = storeOverride ?: LocationTrailStore(appContext)
        if (store.sizeForOwner(ownerId) == 0) return
        val enqueuer = uploadEnqueuerOverride
        if (enqueuer != null) {
            enqueuer(appContext, ApiPaths.LOCATION_TRAIL, RESUME_BATCH_SIZE, ownerId)
        } else {
            LocationTrailUploadWorker.enqueue(
                context = appContext,
                endpoint = ApiPaths.LOCATION_TRAIL,
                batchSize = RESUME_BATCH_SIZE,
                ownerId = ownerId,
                policy = ExistingWorkPolicy.REPLACE,
            )
        }
    }

    /**
     * Stops host-controlled tracking immediately, clears persisted session config, and leaves
     * unsent points safely stored under their owner ID.
     */
    fun stopManaged(context: Context) {
        val appContext = context.applicationContext
        sessionStore(appContext).clear()
        LocationTrackingService.cancelEndTimeAlarm(appContext)
        val intent = Intent(appContext, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_STOP
        }
        runCatching { appContext.startService(intent) }
        mutableState.value = TrackingStatus.STOPPED
    }

    fun stop(context: Context) {
        val appContext = context.applicationContext
        sessionStore(appContext).clear()
        LocationTrackingService.cancelEndTimeAlarm(appContext)
        val intent = Intent(appContext, LocationTrackingService::class.java).apply {
            action = LocationTrackingService.ACTION_STOP
        }
        runCatching { appContext.startService(intent) }
        mutableState.value = TrackingStatus.STOPPED
    }

    fun activeManagedConfig(context: Context): ManagedTrackingConfig? =
        sessionStore(context.applicationContext).loadManaged()

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun updateNotificationPermissionState(context: Context): Boolean {
        val granted = hasNotificationPermission(context)
        mutableNotificationPermissionGranted.value = granted
        return granted
    }

    internal fun sessionStore(context: Context): TrackingSessionStore {
        sessionStoreOverride?.let { return it }
        val secureStore = if (FieldKit.isInitialized) {
            FieldKit.secureStore
        } else {
            SecureStore(File(context.applicationContext.filesDir, "rd-kit/secure"))
        }
        return TrackingSessionStore(secureStore)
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
