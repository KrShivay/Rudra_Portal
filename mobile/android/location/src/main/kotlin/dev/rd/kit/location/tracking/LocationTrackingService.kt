package dev.rd.kit.location.tracking

import android.app.AlarmManager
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
import dev.rd.kit.location.AddressResolution
import dev.rd.kit.location.AddressResolver
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationPrecision
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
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
 *
 * Uses while-in-use location access started from an explicit UI action (never requests
 * `ACCESS_BACKGROUND_LOCATION` and never registers a boot receiver).
 *
 * On a system restart (`intent == null`), resumes ONLY from persisted encrypted config and stops
 * immediately when no valid saved session exists or when the server end time / IST day has passed.
 */
class LocationTrackingService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var trackingJob: Job? = null
    private var runningConfig: ManagedTrackingConfig? = null
    private val json = Json { ignoreUnknownKeys = true }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val sessionStore = TrackingController.sessionStore(applicationContext)
        return when (intent?.action) {
            ACTION_STOP, ACTION_END_TIME_ALARM -> {
                sessionStore.clear()
                cancelEndTimeAlarm(applicationContext)
                stopTracking()
                START_NOT_STICKY
            }
            ACTION_START_MANAGED -> {
                val raw = intent.getStringExtra(EXTRA_MANAGED_CONFIG_JSON)
                val config = raw?.let {
                    runCatching { json.decodeFromString<ManagedTrackingConfig>(it) }.getOrNull()
                }
                if (config == null) {
                    // Android requires startForeground after startForegroundService, even to stop.
                    enterForeground(language = "en")
                    stopTracking()
                    return START_NOT_STICKY
                }
                handleManagedStart(config, sessionStore)
            }
            ACTION_START -> {
                val raw = intent.getStringExtra(EXTRA_CONFIG_JSON)
                val config = raw?.let {
                    runCatching { json.decodeFromString<TrackingConfig>(it) }.getOrNull()
                }
                if (config == null) {
                    enterForeground(language = "en")
                    stopTracking()
                    return START_NOT_STICKY
                }
                sessionStore.saveLegacy(config)
                TrackingController.updateNotificationPermissionState(applicationContext)
                if (!enterForeground(language = "en")) return stopKeepingSavedState()
                startLegacyLoop(config)
                START_STICKY
            }
            null -> {
                // System restart of a sticky service: never invent defaults.
                val managed = sessionStore.loadManaged()
                if (managed != null) {
                    return handleManagedStart(managed, sessionStore)
                }
                val legacy = sessionStore.loadLegacy()
                if (legacy != null) {
                    TrackingController.updateNotificationPermissionState(applicationContext)
                    if (!enterForeground(language = "en")) return stopKeepingSavedState()
                    startLegacyLoop(legacy)
                    return START_STICKY
                }
                stopTracking()
                START_NOT_STICKY
            }
            else -> START_NOT_STICKY
        }
    }

    override fun onDestroy() {
        trackingJob?.cancel()
        scope.cancel()
        TrackingController.updateStatus(TrackingStatus.STOPPED)
        super.onDestroy()
    }

    private fun handleManagedStart(
        config: ManagedTrackingConfig,
        sessionStore: TrackingSessionStore,
    ): Int {
        if (!enterForeground(language = config.language)) return stopKeepingSavedState()
        val serverNow = TrackingController.serverNowMs(applicationContext, config)
        if (ServerClock.shouldStopManagedTracking(config, serverNow)) {
            sessionStore.clear()
            cancelEndTimeAlarm(applicationContext)
            stopTracking()
            return START_NOT_STICKY
        }
        sessionStore.saveManaged(config)
        TrackingController.updateNotificationPermissionState(applicationContext)
        scheduleEndTimeAlarm(applicationContext, config)
        val alreadyRunning = trackingJob?.isActive == true &&
            runningConfig?.isSameSession(config) == true
        if (!alreadyRunning) startManagedLoop(config, sessionStore)
        return START_STICKY
    }

    /**
     * Enters the foreground. False when Android refuses: location permission withdrawn, or a
     * restart in the background, where while-in-use location is not available (Android 12+ / 14+).
     */
    private fun enterForeground(language: String): Boolean = try {
        TrackingController.beforeForegroundOverride?.invoke()
        startForegroundWithNotification(language)
        true
    } catch (_: SecurityException) {
        false
    } catch (_: IllegalStateException) {
        false
    }

    /** Stops without a crash loop. The saved settings stay, so opening the app resumes tracking. */
    private fun stopKeepingSavedState(): Int {
        cancelEndTimeAlarm(applicationContext)
        stopTracking()
        return START_NOT_STICKY
    }

    private fun startForegroundWithNotification(language: String) {
        ensureNotificationChannel(language)
        val notification = buildNotification(this, language)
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

    private fun startManagedLoop(
        config: ManagedTrackingConfig,
        sessionStore: TrackingSessionStore,
    ) {
        trackingJob?.cancel()
        runningConfig = config
        val store = TrackingController.storeOverride ?: LocationTrailStore(applicationContext)
        trackingJob = scope.launch {
            while (isActive) {
                // Tracking was stopped but the stop command never arrived.
                if (sessionStore.loadManaged() == null) {
                    cancelEndTimeAlarm(applicationContext)
                    stopTracking()
                    break
                }
                val serverNow = TrackingController.serverNowMs(applicationContext, config)
                if (ServerClock.shouldStopManagedTracking(config, serverNow)) {
                    sessionStore.clear()
                    cancelEndTimeAlarm(applicationContext)
                    stopTracking()
                    break
                }
                TrackingController.updateStatus(TrackingStatus.ACTIVE)
                captureAndStoreManagedPoint(config, store, sessionStore)

                val afterCaptureServerNow = TrackingController.serverNowMs(applicationContext, config)
                if (ServerClock.shouldStopManagedTracking(config, afterCaptureServerNow)) {
                    sessionStore.clear()
                    cancelEndTimeAlarm(applicationContext)
                    stopTracking()
                    break
                }
                val remainingMs = (config.trackingEndsAtEpochMs - afterCaptureServerNow).coerceAtLeast(0L)
                val waitMs = minOf(config.intervalMs.coerceAtLeast(MIN_INTERVAL_MS), remainingMs)
                if (waitMs <= 0L) {
                    sessionStore.clear()
                    cancelEndTimeAlarm(applicationContext)
                    stopTracking()
                    break
                }
                delay(waitMs)
            }
        }
    }

    private suspend fun captureAndStoreManagedPoint(
        config: ManagedTrackingConfig,
        store: LocationTrailStore,
        sessionStore: TrackingSessionStore,
    ) {
        val result = TrackingController.fixProviderOverride?.invoke(applicationContext)
            ?: LocationKit.current(
                context = applicationContext,
                request = LocationRequest(
                    requirePrecise = false,
                    accuracyM = 50f,
                    timeoutMs = 15_000L,
                    maxAgeMs = 10_000L,
                    blockMockLocation = true,
                ),
            )
        if (result !is LocationResult.Fix) return
        if (result.isMock) return
        // Stamp when the fix arrives; finding the address can take several seconds.
        val stampedMs = TrackingController.serverNowMs(applicationContext, config)

        val addressLine = if (config.resolveAddress) {
            val customResolver = TrackingController.addressProviderOverride
            if (customResolver != null) {
                runCatching { customResolver(applicationContext, result) }.getOrNull()
            } else {
                when (val resolved = runCatching { AddressResolver.resolve(applicationContext, result) }.getOrNull()) {
                    is AddressResolution.Resolved -> resolved.address.line.takeIf { it.isNotBlank() }
                    else -> null
                }
            }
        } else {
            null
        }

        if (ServerClock.shouldStopManagedTracking(config, stampedMs)) return
        if (sessionStore.loadManaged() == null) return

        store.append(
            lat = result.lat,
            lon = result.lon,
            accuracyM = result.accuracyM,
            fixAtEpochMs = stampedMs,
            provider = result.provider,
            isMock = false,
            precision = if (result.precision == LocationPrecision.PRECISE) "precise" else "approximate",
            address = addressLine,
            ownerId = config.employeeId,
            deviceBindingId = config.deviceBindingId,
        )

        val enqueuer = TrackingController.uploadEnqueuerOverride
        if (enqueuer != null) {
            enqueuer(applicationContext, config.uploadEndpoint, config.safeBatchSize, config.employeeId)
        } else {
            LocationTrailUploadWorker.enqueue(
                context = applicationContext,
                endpoint = config.uploadEndpoint,
                batchSize = config.safeBatchSize,
                ownerId = config.employeeId,
            )
        }
    }

    private fun startLegacyLoop(config: TrackingConfig) {
        trackingJob?.cancel()
        val store = TrackingController.storeOverride ?: LocationTrailStore(applicationContext)
        trackingJob = scope.launch {
            while (isActive) {
                if (TrackingController.isWithinWindow(config)) {
                    TrackingController.updateStatus(TrackingStatus.ACTIVE)
                    val result = TrackingController.fixProviderOverride?.invoke(applicationContext)
                        ?: LocationKit.current(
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
                        val enqueuer = TrackingController.uploadEnqueuerOverride
                        if (enqueuer != null) {
                            enqueuer(applicationContext, config.uploadEndpoint, config.batchSize, null)
                        } else {
                            LocationTrailUploadWorker.enqueue(
                                context = applicationContext,
                                endpoint = config.uploadEndpoint,
                                batchSize = config.batchSize,
                            )
                        }
                    }
                } else {
                    TrackingController.updateStatus(TrackingStatus.PAUSED_OUTSIDE_WINDOW)
                }
                delay(config.intervalMs.coerceAtLeast(MIN_INTERVAL_MS))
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

    private fun ensureNotificationChannel(language: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            val strings = LocationTrackingStrings.forLang(language)
            val channel = NotificationChannel(
                CHANNEL_ID,
                strings.channelName,
                NotificationManager.IMPORTANCE_LOW,
            )
            nm.createNotificationChannel(channel)
        }
    }

    companion object {
        const val ACTION_START = "dev.rd.kit.location.tracking.START"
        const val ACTION_START_MANAGED = "dev.rd.kit.location.tracking.START_MANAGED"
        const val ACTION_STOP = "dev.rd.kit.location.tracking.STOP"
        const val ACTION_END_TIME_ALARM = "dev.rd.kit.location.tracking.END_TIME_ALARM"
        const val EXTRA_CONFIG_JSON = "config_json"
        const val EXTRA_MANAGED_CONFIG_JSON = "managed_config_json"
        internal const val CHANNEL_ID = "rd_kit_location_tracking"
        internal const val NOTIFICATION_ID = 9006
        private const val END_TIME_REQUEST_CODE = 9007
        private const val MIN_INTERVAL_MS = 15_000L

        internal fun buildNotification(context: Context, language: String): Notification {
            val strings = LocationTrackingStrings.forLang(language)
            val stopIntent = Intent(context, LocationTrackingService::class.java).apply {
                action = ACTION_STOP
            }
            val stopPending = PendingIntent.getService(
                context,
                0,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val contentPending = context.packageManager.getLaunchIntentForPackage(context.packageName)
                ?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                }
                ?.let { launch ->
                    PendingIntent.getActivity(
                        context,
                        1,
                        launch,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                    )
                }

            return NotificationCompat.Builder(context, CHANNEL_ID)
                .setContentTitle(strings.title)
                .setContentText(strings.body)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setOngoing(true)
                .apply {
                    if (contentPending != null) setContentIntent(contentPending)
                }
                .addAction(
                    android.R.drawable.ic_menu_close_clear_cancel,
                    strings.stopAction,
                    stopPending,
                )
                .build()
        }

        internal fun scheduleEndTimeAlarm(
            context: Context,
            config: ManagedTrackingConfig,
        ) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val serverNow = TrackingController.serverNowMs(context, config)
            val remainingMs = (config.trackingEndsAtEpochMs - serverNow).coerceAtLeast(0L)
            val triggerAtElapsedMs = TrackingController.elapsedNowMs() + remainingMs
            val pending = endTimePendingIntent(context)
            // setAndAllowWhileIdle works in Doze without requiring SCHEDULE_EXACT_ALARM.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAtElapsedMs, pending)
            } else {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAtElapsedMs, pending)
            }
        }

        internal fun cancelEndTimeAlarm(context: Context) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            am.cancel(endTimePendingIntent(context))
        }

        private fun endTimePendingIntent(context: Context): PendingIntent {
            val intent = Intent(context, LocationTrackingService::class.java).apply {
                action = ACTION_END_TIME_ALARM
            }
            return PendingIntent.getService(
                context,
                END_TIME_REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
    }
}
