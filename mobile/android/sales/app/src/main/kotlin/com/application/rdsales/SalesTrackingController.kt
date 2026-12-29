package com.application.rdsales

import android.content.Context
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.location.TrackingPoint
import dev.rd.kit.location.tracking.LocationTrailUploader
import dev.rd.kit.location.tracking.ManagedTrackingConfig
import dev.rd.kit.location.tracking.ServerClock
import dev.rd.kit.location.tracking.TrackingController
import dev.rd.kit.location.tracking.UploadOutcome
import dev.rd.kit.location.tracking.parseTrailUploadOutcome
import dev.rd.kit.location.tracking.toServerPayload
import dev.rd.session.SessionAuthException
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

/**
 * Input to [SalesTrackingController.onPunch] from a punch-in or punch-out server response.
 */
data class PunchTrackingInput(
    val employeeId: String,
    val eventDate: String,
    val eventType: String,
    val shouldTrack: Boolean,
    val trackingIntervalMinutes: Int? = null,
    val trackingEndsAt: String? = null,
    val serverTime: String? = null,
)

@Serializable
data class FieldAttendanceDayDto(
    val employeeId: String,
    val eventDate: String,
    val open: Boolean = false,
    val serverTime: String? = null,
    val trackingEndsAt: String? = null,
    val shouldTrack: Boolean = false,
    val trackingIntervalMinutes: Int? = null,
    val trackingEndTime: String? = null,
)

@Serializable
data class FieldSdkSessionDto(
    val token: String,
    val tokenType: String = "Bearer",
    val expiresIn: Long = 0L,
    val expiresAt: String = "",
    val trackingIntervalMinutes: Int? = null,
    val trackingEndTime: String? = null,
)

@Serializable
private data class TrailUploadEnvelope(
    val points: List<dev.rd.kit.location.tracking.TrailPointPayloadDto>,
)

/**
 * The signed-in employee's server id, kept encrypted so uploads go on after Android restarts the
 * app in the background. It counts only for the device binding it was saved with.
 */
class ActiveEmployeeStore(
    private val store: SecureStore,
    private val deviceBindingIdProvider: () -> String?,
) {
    fun get(): String? {
        val binding = deviceBindingIdProvider()?.takeIf { it.isNotBlank() } ?: return null
        val raw = try {
            store.getString(KEY)
        } catch (_: Exception) {
            store.setAside(KEY)
            null
        } ?: return null
        return raw.removePrefix("$binding|").takeIf { it != raw && it.isNotBlank() }
    }

    fun set(employeeId: String?) {
        val binding = deviceBindingIdProvider()?.takeIf { it.isNotBlank() }
        if (employeeId == null || binding == null) {
            store.remove(KEY)
        } else if (get() != employeeId) {
            store.putString(KEY, "$binding|$employeeId")
        }
    }

    private companion object {
        const val KEY = "sales_active_employee"
    }
}

interface SalesAttendanceGateway {
    suspend fun fetchDay(): FieldAttendanceDayDto?
    suspend fun mintSdkSession(): FieldSdkSessionDto?
    suspend fun uploadTrail(
        sdkBearerToken: String,
        bodyJson: String,
    ): Pair<Int, String>?
}

class DefaultSalesAttendanceGateway(
    private val transportProvider: () -> SessionTransport,
    private val authHeadersProvider: suspend () -> Map<String, String>?,
) : SalesAttendanceGateway {

    override suspend fun fetchDay(): FieldAttendanceDayDto? {
        val headers = try {
            authHeadersProvider()
        } catch (_: SessionAuthException) {
            return null
        } ?: return null
        val response = runCatching {
            transportProvider().get(
                pathOrUrl = "/field/attendance/v1/day",
                requiresAuth = true,
                headers = headers,
            )
        }.getOrNull() ?: return null
        if (response.status !in 200..299) return null
        return runCatching {
            SessionJson.decodeFromString<FieldAttendanceDayDto>(response.bodyText)
        }.getOrNull()
    }

    override suspend fun mintSdkSession(): FieldSdkSessionDto? {
        val headers = try {
            authHeadersProvider()
        } catch (_: SessionAuthException) {
            return null
        } ?: return null
        val response = runCatching {
            transportProvider().postJson(
                pathOrUrl = "/field/attendance/v1/sdk-session",
                jsonBody = "{}",
                idempotencyKey = null,
                requiresAuth = true,
                headers = headers,
            )
        }.getOrNull() ?: return null
        if (response.status !in 200..299) return null
        return runCatching {
            SessionJson.decodeFromString<FieldSdkSessionDto>(response.bodyText)
        }.getOrNull()
    }

    override suspend fun uploadTrail(
        sdkBearerToken: String,
        bodyJson: String,
    ): Pair<Int, String>? {
        val headers = mapOf(
            "Authorization" to "Bearer $sdkBearerToken",
        )
        val response = runCatching {
            transportProvider().postJson(
                pathOrUrl = ApiPaths.LOCATION_TRAIL,
                jsonBody = bodyJson,
                // The route ignores this header: points are matched by phone and sequence.
                idempotencyKey = null,
                requiresAuth = false,
                headers = headers,
            )
        }.getOrNull() ?: return null
        return response.status to response.bodyText
    }
}

/**
 * Small host-app controller for SALES-10 location tracking.
 *
 * The attendance UI lives in SALES-12 and calls:
 * - [onPunch] after punch in / punch out
 * - [onAppOpen] on app launch / session activation (also resumes after reboot or force stop)
 * - [onSignOut] on sign-out or session replacement
 */
class SalesTrackingController(
    private val gateway: SalesAttendanceGateway,
    private val deviceBindingIdProvider: () -> String?,
    private val activeEmployee: ActiveEmployeeStore,
    private val languageProvider: () -> String,
    private val startTracking: (ManagedTrackingConfig) -> Unit,
    private val stopTracking: () -> Unit,
    private val resumeUploads: (employeeId: String) -> Unit = {},
    private val clock: () -> Long = System::currentTimeMillis,
    internal val sdkSessions: SalesSdkSessionManager = SalesSdkSessionManager(
        mintSession = { gateway.mintSdkSession() },
        clock = clock,
    ),
) {
    /** Raised by every punch and session end, so an older answer to [onAppOpen] is ignored. */
    private val generation = AtomicInteger()

    /**
     * Handles the server response of a punch in or punch out.
     * Starts tracking only when `shouldTrack` is true and server-issued interval & end time exist.
     */
    fun onPunch(result: PunchTrackingInput) {
        generation.incrementAndGet()
        apply(result)
    }

    private fun apply(result: PunchTrackingInput) {
        result.employeeId.takeIf { it.isNotBlank() }?.let(activeEmployee::set)
        if (result.eventType != "check_in" || !result.shouldTrack) {
            stopTracking()
            return
        }
        val interval = result.trackingIntervalMinutes?.takeIf { it in 1..60 } ?: run {
            stopTracking()
            return
        }
        val endMs = result.trackingEndsAt?.let(ServerClock::parseIsoInstantMs) ?: run {
            stopTracking()
            return
        }
        val localNow = clock()
        val offsetMs = result.serverTime?.let { ServerClock.computeOffsetMs(it, localNow) } ?: 0L
        val bindingId = deviceBindingIdProvider()?.takeIf { it.isNotBlank() } ?: run {
            stopTracking()
            return
        }
        val config = ManagedTrackingConfig(
            employeeId = result.employeeId,
            deviceBindingId = bindingId,
            eventDate = result.eventDate,
            trackingIntervalMinutes = interval,
            trackingEndsAtEpochMs = endMs,
            serverClockOffsetMs = offsetMs,
            uploadEndpoint = ApiPaths.LOCATION_TRAIL,
            batchSize = 50,
            blockMockLocation = true,
            language = languageProvider(),
            resolveAddress = true,
        )
        startTracking(config)
    }

    /**
     * Queries today's attendance on app open and starts/resumes tracking only if the server still
     * says `shouldTrack` for the open punch. Stops tracking otherwise.
     */
    suspend fun onAppOpen() {
        val asked = generation.get()
        val day = gateway.fetchDay() ?: return
        if (generation.get() != asked) return
        apply(
            PunchTrackingInput(
                employeeId = day.employeeId,
                eventDate = day.eventDate,
                eventType = if (day.open) "check_in" else "check_out",
                shouldTrack = day.open && day.shouldTrack,
                trackingIntervalMinutes = day.trackingIntervalMinutes,
                trackingEndsAt = day.trackingEndsAt,
                serverTime = day.serverTime,
            ),
        )
        day.employeeId.takeIf { it.isNotBlank() }?.let(resumeUploads)
    }

    /** Stops tracking immediately and clears cached SDK token. Leaves unsent points intact. */
    fun onSignOut() {
        generation.incrementAndGet()
        activeEmployee.set(null)
        clearCachedSdkSession()
        stopTracking()
    }

    /** Stops tracking immediately when another phone takes over the employee session. */
    fun onSessionReplaced() = onSignOut()

    private fun clearCachedSdkSession() {
        sdkSessions.clear()
    }

    internal fun createTrailUploader(): LocationTrailUploader = object : LocationTrailUploader {
        override suspend fun upload(endpoint: String, points: List<TrackingPoint>): UploadOutcome {
            return uploadForOwner(endpoint, points.firstOrNull()?.ownerId, points)
        }

        override suspend fun uploadForOwner(
            endpoint: String,
            ownerId: String?,
            points: List<TrackingPoint>,
        ): UploadOutcome {
            if (points.isEmpty()) return UploadOutcome.Success
            // Never upload one employee's points inside another employee's session.
            if (ownerId == null || ownerId != activeEmployee.get()) {
                return UploadOutcome.OwnerNotSignedIn
            }
            if (points.any { it.isMock }) {
                return UploadOutcome.PermanentFailure("Mock point refused", statusCode = 403)
            }
            val deviceId = deviceBindingIdProvider()?.takeIf { it.isNotBlank() }
                ?: return UploadOutcome.RetryableFailure("Missing device binding")

            val payload = SessionJson.encodeToString(
                TrailUploadEnvelope(points = points.map { it.toServerPayload(deviceId) }),
            )

            // Try with current/cached SDK session; if 401, mint a fresh SDK session once and retry.
            repeat(2) { attempt ->
                val token = getOrMintSdkToken(ownerId, forceRefresh = attempt > 0)
                    ?: return UploadOutcome.RetryableFailure("Could not obtain SDK session", statusCode = 401)
                val (status, body) = gateway.uploadTrail(token, payload)
                    ?: return UploadOutcome.RetryableFailure("Network error")
                if (status == 401 && attempt == 0) {
                    clearCachedSdkSession()
                    return@repeat
                }
                return parseTrailUploadOutcome(status, body, points)
            }
            return UploadOutcome.RetryableFailure("SDK session expired", statusCode = 401)
        }
    }

    private suspend fun getOrMintSdkToken(ownerId: String, forceRefresh: Boolean): String? =
        sdkSessions.getOrMintToken(ownerId, forceRefresh)

    companion object {
        fun create(
            context: Context,
            transportProvider: () -> SessionTransport,
            authHeadersProvider: suspend () -> Map<String, String>?,
            deviceBindingIdProvider: () -> String?,
            activeEmployee: ActiveEmployeeStore,
            languageProvider: () -> String,
            sdkSessions: SalesSdkSessionManager? = null,
        ): SalesTrackingController {
            val appContext = context.applicationContext
            val gateway = DefaultSalesAttendanceGateway(transportProvider, authHeadersProvider)
            return SalesTrackingController(
                gateway = gateway,
                deviceBindingIdProvider = deviceBindingIdProvider,
                activeEmployee = activeEmployee,
                languageProvider = languageProvider,
                startTracking = { config -> TrackingController.startManaged(appContext, config) },
                stopTracking = { TrackingController.stopManaged(appContext) },
                resumeUploads = { TrackingController.resumePendingUploads(appContext, it) },
                sdkSessions = sdkSessions ?: SalesSdkSessionManager(
                    mintSession = { gateway.mintSdkSession() },
                ),
            )
        }
    }
}
