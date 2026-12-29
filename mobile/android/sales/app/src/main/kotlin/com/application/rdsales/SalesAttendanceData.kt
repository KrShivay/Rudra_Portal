package com.application.rdsales

import com.application.rdsales.api.generated.FieldAttendanceDayResponse
import com.application.rdsales.api.generated.FieldRoutes
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.formatGeoHeader
import dev.rd.kit.core.store.SecureStore
import dev.rd.session.SessionAuthException
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import dev.rd.session.sessionProblem
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString

@Serializable
data class SdkFileUploadResponse(
    val fileRef: String,
    val sha256: String = "",
    val mime: String = "image/jpeg",
    val size: Long = 0L,
)

@Serializable
data class SdkAttendanceEventRequest(
    val eventType: String,
    val selfieFileRef: String,
    val livenessPassed: Boolean,
    val requestFrom: String = "sales-app",
    val deviceType: String = "android",
)

@Serializable
data class SdkAttendanceEventResponse(
    val ok: Boolean = true,
    val eventId: String,
    val eventType: String,
    val eventDate: String,
    val geofenceStatus: String = "not_checked",
    val status: String = "recorded",
    val duplicate: Boolean = false,
    val distanceM: Int? = null,
    val matchedPointName: String? = null,
    val recordedAt: String,
    val message: String = "",
    val serverTime: String? = null,
    val trackingEndsAt: String? = null,
    val shouldTrack: Boolean? = null,
)

@Serializable
data class PendingPunch(
    val employeeId: String,
    val eventType: String,
    val eventDate: String,
    val idempotencyKey: String,
    val selfieMediaKey: String,
    val mimeType: String = "image/jpeg",
    val livenessPassed: Boolean,
    val uploadedFileRef: String? = null,
    val createdAtMs: Long,
) {
    override fun toString(): String =
        "PendingPunch(eventType=$eventType, eventDate=$eventDate, hasUploadedRef=${uploadedFileRef != null})"
}

/**
 * Encrypted store holding at most one in-flight punch attempt per employee so that
 * retries, lost answers and process death keep the exact same Idempotency-Key.
 * Selfies are stored encrypted via [SalesEncryptedMediaStore]; coordinates are never stored here.
 */
class PendingPunchStore(
    private val secureStore: SecureStore,
    private val mediaStore: SalesEncryptedMediaStore = SalesEncryptedMediaStore(secureStore),
) {
    fun get(employeeId: String): PendingPunch? {
        if (employeeId.isBlank()) return null
        val key = keyFor(employeeId)
        val raw = runCatching { secureStore.getString(key) }.getOrNull() ?: return null
        val parsed = runCatching { SessionJson.decodeFromString<PendingPunch>(raw) }.getOrNull()
        if (parsed == null || parsed.employeeId != employeeId) {
            secureStore.remove(key)
            return null
        }
        return parsed
    }

    fun save(punch: PendingPunch) {
        secureStore.putString(keyFor(punch.employeeId), SessionJson.encodeToString(punch))
    }

    fun clear(employeeId: String, deleteSelfie: Boolean = true) {
        val existing = get(employeeId)
        secureStore.remove(keyFor(employeeId))
        if (deleteSelfie && existing != null) {
            mediaStore.delete(employeeId, existing.selfieMediaKey)
        }
    }

    private fun keyFor(employeeId: String): String =
        "sales_pending_punch_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"
}

/** Tracks whether the employee has accepted the prominent location tracking disclosure. */
class TrackingDisclosureStore(private val secureStore: SecureStore) {
    fun isAccepted(employeeId: String): Boolean {
        if (employeeId.isBlank()) return false
        return runCatching { secureStore.getString(keyFor(employeeId)) == "accepted" }.getOrDefault(false)
    }

    fun setAccepted(employeeId: String) {
        if (employeeId.isNotBlank()) {
            secureStore.putString(keyFor(employeeId), "accepted")
        }
    }

    private fun keyFor(employeeId: String): String =
        "sales_tracking_disclosure_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"
}

interface SalesAttendanceApi {
    suspend fun getDay(headers: Map<String, String>, date: String? = null): FieldAttendanceDayResponse
    suspend fun uploadSdkFile(
        sdkBearerToken: String,
        bytes: ByteArray,
        mimeType: String,
    ): SdkFileUploadResponse
    suspend fun postAttendanceEvent(
        sdkBearerToken: String,
        idempotencyKey: String,
        geoFix: GeoFix,
        request: SdkAttendanceEventRequest,
    ): SdkAttendanceEventResponse
}

class DefaultSalesAttendanceApi(
    private val transportProvider: () -> SessionTransport,
) : SalesAttendanceApi {
    override suspend fun getDay(
        headers: Map<String, String>,
        date: String?,
    ): FieldAttendanceDayResponse {
        val route = FieldRoutes.fieldAttendanceDay()
        val path = if (date.isNullOrBlank()) route.path else "${route.path}?date=$date"
        val response = try {
            transportProvider().get(path, requiresAuth = true, headers = headers)
        } catch (error: KitError) {
            throw error.toSalesAuthException()
        }
        response.sessionProblem()?.let { throw it.toSalesAuthException() }
        return try {
            SessionJson.decodeFromString<FieldAttendanceDayResponse>(response.bodyText)
        } catch (_: SerializationException) {
            throw SessionAuthException("INVALID_RESPONSE", "Unexpected response", requestId = response.requestId, status = response.status)
        }
    }

    override suspend fun uploadSdkFile(
        sdkBearerToken: String,
        bytes: ByteArray,
        mimeType: String,
    ): SdkFileUploadResponse {
        val response = try {
            transportProvider().postBytes(
                pathOrUrl = ApiPaths.FILES_UPLOAD,
                bytes = bytes,
                contentType = mimeType,
                idempotencyKey = null,
                requiresAuth = false,
                headers = mapOf("Authorization" to "Bearer $sdkBearerToken"),
            )
        } catch (error: KitError) {
            throw error.toSalesAuthException()
        }
        response.sessionProblem()?.let { throw it.toSalesAuthException() }
        return try {
            SessionJson.decodeFromString<SdkFileUploadResponse>(response.bodyText)
        } catch (_: SerializationException) {
            throw SessionAuthException("INVALID_RESPONSE", "Unexpected response", requestId = response.requestId, status = response.status)
        }
    }

    override suspend fun postAttendanceEvent(
        sdkBearerToken: String,
        idempotencyKey: String,
        geoFix: GeoFix,
        request: SdkAttendanceEventRequest,
    ): SdkAttendanceEventResponse {
        val response = try {
            transportProvider().postJson(
                pathOrUrl = ApiPaths.ATTENDANCE_EVENTS,
                jsonBody = SessionJson.encodeToString(request),
                idempotencyKey = idempotencyKey,
                requiresAuth = false,
                headers = mapOf(
                    "Authorization" to "Bearer $sdkBearerToken",
                    "Idempotency-Key" to idempotencyKey,
                    "X-Geo" to formatGeoHeader(geoFix),
                ),
            )
        } catch (error: KitError) {
            throw error.toSalesAuthException()
        }
        response.sessionProblem()?.let { throw it.toSalesAuthException() }
        return try {
            SessionJson.decodeFromString<SdkAttendanceEventResponse>(response.bodyText)
        } catch (_: SerializationException) {
            throw SessionAuthException("INVALID_RESPONSE", "Unexpected response", requestId = response.requestId, status = response.status)
        }
    }
}

internal fun KitError.toSalesAuthException(): SessionAuthException {
    val problem = sessionProblem()
    val expired = this as? KitError.SessionExpired
    val rateLimited = this as? KitError.RateLimited
    return SessionAuthException(
        code = problem.code ?: code,
        message = problem.detail ?: message,
        attemptsLeft = problem.attemptsLeft,
        requestId = problem.requestId ?: requestId,
        status = problem.status?.toInt() ?: problemStatus,
        method = expired?.method,
        route = expired?.route,
        reason = expired?.reason ?: problem.reason,
        retryAfterSeconds = rateLimited?.retryAfterSeconds,
    )
}

internal fun dev.rd.session.SessionProblem.toSalesAuthException(): SessionAuthException =
    SessionAuthException(
        code = code ?: "UNKNOWN_ERROR",
        message = detail ?: code ?: "UNKNOWN_ERROR",
        attemptsLeft = attemptsLeft,
        requestId = requestId,
        status = status?.toInt(),
        reason = reason,
    )
