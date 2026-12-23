package dev.rd.kit.forms.attendance

import dev.rd.kit.core.KitError
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.KitHttpClient
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** What `GET /sdk/attendance/v1/today` says the user can do next. */
enum class AttendanceNextAction(val wire: String) {
    CHECK_IN("check_in"),
    CHECK_OUT("check_out"),
    COMPLETED("completed"),
    ;

    companion object {
        fun fromWire(raw: String?): AttendanceNextAction? = entries.firstOrNull { it.wire == raw }
    }
}

/** One recorded check-in or check-out. [recordedAt] is an ISO-8601 instant from the server. */
data class AttendanceEventSummary(
    val eventId: String,
    val eventType: String,
    val eventDate: String,
    val status: String,
    val geofenceStatus: String,
    val recordedAt: String,
)

/** Today's attendance (IST day), as the server sees it. */
data class AttendanceToday(
    val eventDate: String,
    val serverTime: String,
    val geofenceEnabled: Boolean,
    val checkIn: AttendanceEventSummary?,
    val checkOut: AttendanceEventSummary?,
    val nextAction: AttendanceNextAction,
)

/** Typed result of [dev.rd.kit.forms.FormsKit.attendanceToday]. */
sealed interface AttendanceTodayResult {
    data class Success(val today: AttendanceToday) : AttendanceTodayResult

    data class Failure(
        val code: String,
        val message: String,
        val sessionExpired: Boolean = false,
    ) : AttendanceTodayResult
}

internal object AttendanceApi {
    suspend fun today(client: KitHttpClient): AttendanceTodayResult = try {
        val raw = client.get(ApiPaths.ATTENDANCE_TODAY)
        parseToday(raw.bodyText)
            ?: AttendanceTodayResult.Failure("BAD_RESPONSE", "Unexpected attendance response")
    } catch (e: KitError.SessionExpired) {
        AttendanceTodayResult.Failure(e.code, e.message, sessionExpired = true)
    } catch (e: KitError) {
        AttendanceTodayResult.Failure(AttendanceRules.problemCode(e.problemBody) ?: e.code, e.message)
    }

    internal fun parseToday(body: String): AttendanceTodayResult? {
        val obj = runCatching { SdkConfigJson.parseToJsonElement(body).jsonObject }.getOrNull() ?: return null
        val next = AttendanceNextAction.fromWire(obj.str("nextAction")) ?: return null
        return AttendanceTodayResult.Success(
            AttendanceToday(
                eventDate = obj.str("eventDate").orEmpty(),
                serverTime = obj.str("serverTime").orEmpty(),
                geofenceEnabled = (obj["geofenceEnabled"] as? JsonPrimitive)?.booleanOrNull ?: false,
                checkIn = summary(obj["checkIn"]),
                checkOut = summary(obj["checkOut"]),
                nextAction = next,
            ),
        )
    }

    private fun summary(el: kotlinx.serialization.json.JsonElement?): AttendanceEventSummary? {
        val o = el as? JsonObject ?: return null
        return AttendanceEventSummary(
            eventId = o.str("eventId") ?: return null,
            eventType = o.str("eventType").orEmpty(),
            eventDate = o.str("eventDate").orEmpty(),
            status = o.str("status").orEmpty(),
            geofenceStatus = o.str("geofenceStatus").orEmpty(),
            recordedAt = o.str("recordedAt").orEmpty(),
        )
    }

    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull
}

/** What the journey does after the server refused an attendance submit. */
enum class AttendanceRecovery {
    /** Go back to the location gate for a fresh fix (mock, outside geofence, missing or stale fix). */
    FRESH_LOCATION,

    /** Go back to the selfie step (liveness not passed, selfie file rejected). */
    RETAKE_SELFIE,
}

internal object AttendanceRules {
    /** The server rejects fixes older than 120 s; leave room for the upload and the POST. */
    const val MAX_FIX_AGE_MS = 100_000L

    private val TIME_FORMAT: DateTimeFormatter =
        DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH)
    private val IST: ZoneId = ZoneId.of("Asia/Kolkata")

    fun isAttendanceEndpoint(resolvedEndpoint: String): Boolean =
        resolvedEndpoint.substringBefore('?').trimEnd('/').endsWith(ApiPaths.ATTENDANCE_EVENTS)

    /** Server problem code from a problem+json body (the 422 mapping in `:core` drops it). */
    fun problemCode(problemBody: String?): String? {
        if (problemBody.isNullOrBlank()) return null
        return runCatching {
            SdkConfigJson.parseToJsonElement(problemBody).jsonObject["code"]?.jsonPrimitive?.contentOrNull
        }.getOrNull()?.takeIf { it.isNotBlank() }
    }

    fun recoveryFor(code: String?): AttendanceRecovery? = when (code) {
        "LOCATION_MOCKED",
        "ATTENDANCE_OUTSIDE_GEOFENCE",
        "LOCATION_REQUIRED",
        "LOCATION_STALE",
        -> AttendanceRecovery.FRESH_LOCATION
        "SDK_ATTENDANCE_LIVENESS_REQUIRED",
        "SDK_FILE_INVALID",
        -> AttendanceRecovery.RETAKE_SELFIE
        else -> null
    }

    /** Fallback text (EN) when the server sent no message; keys are in the chrome namespace. */
    fun defaultMessage(code: String?): Pair<String, String>? = when (code) {
        "LOCATION_MOCKED" ->
            "sdk.attendance.error.mocked" to "Mock location detected. Turn off any fake-GPS app and try again."
        "ATTENDANCE_OUTSIDE_GEOFENCE" ->
            "sdk.attendance.error.outsideGeofence" to "You are outside the allowed attendance area."
        "LOCATION_REQUIRED", "LOCATION_STALE" ->
            "sdk.attendance.error.locationStale" to "Your location is missing or out of date. Get a fresh location and try again."
        "SDK_ATTENDANCE_LIVENESS_REQUIRED", "SDK_FILE_INVALID" ->
            "sdk.attendance.error.retakeSelfie" to "The selfie could not be verified. Please retake it."
        else -> null
    }

    /** `X-Geo` value built from a `locationStamp` value map; null when the stamp has no usable fix. */
    fun geoFixFromStamp(stamp: Map<*, *>?): GeoFix? {
        stamp ?: return null
        val lat = (stamp["lat"] as? Number)?.toDouble() ?: return null
        val lon = (stamp["lon"] as? Number)?.toDouble() ?: return null
        val at = (stamp["fixTimeMs"] as? Number)?.toLong() ?: return null
        val precision = (stamp["precision"] as? String)?.lowercase()
            ?.let { if (it == "precise") "precise" else "approximate" } ?: "precise"
        return GeoFix(
            latitude = lat,
            longitude = lon,
            accuracyM = ((stamp["accuracyM"] as? Number)?.toDouble() ?: 0.0).toInt().coerceAtLeast(0),
            fixAtEpochMs = at,
            precision = precision,
            mock = stamp["isMock"] as? Boolean ?: false,
        )
    }

    fun isFresh(fix: GeoFix, nowMs: Long): Boolean = nowMs - fix.fixAtEpochMs <= MAX_FIX_AGE_MS

    /** "09:12 AM" in IST, or null when [iso] is not an instant. */
    fun formatTime(iso: String?): String? {
        if (iso.isNullOrBlank()) return null
        return runCatching { TIME_FORMAT.format(Instant.parse(iso).atZone(IST)) }.getOrNull()
    }
}
