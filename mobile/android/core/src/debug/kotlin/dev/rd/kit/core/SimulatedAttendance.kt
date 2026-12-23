package dev.rd.kit.core

import java.time.Instant
import java.util.UUID
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject

/**
 * Debug-only in-memory stand-in for the BFF attendance routes (`GET /sdk/attendance/v1/today`,
 * `POST /sdk/files/v1`, `POST /sdk/attendance/v1/events`), with the same status codes and problem
 * codes as the server: 201 created, 200 `duplicate: true`, 403 `LOCATION_MOCKED` and
 * `ATTENDANCE_OUTSIDE_GEOFENCE`, 428 `LOCATION_REQUIRED` and `LOCATION_STALE`, 422
 * `SDK_ATTENDANCE_LIVENESS_REQUIRED` and `SDK_FILE_INVALID`. The demo serves it over loopback HTTP.
 */
class SimulatedAttendance(private val clock: () -> Long = System::currentTimeMillis) {
    enum class Scenario(val label: String) {
        NORMAL("Normal"),
        MOCKED("Mock location"),
        OUTSIDE("Outside geofence"),
        BAD_SELFIE("Selfie rejected"),
    }

    data class Response(val status: Int, val body: String)

    @Volatile
    var scenario: Scenario = Scenario.NORMAL

    private data class Event(val id: String, val type: String, val at: Instant)

    private val events = mutableListOf<Event>()
    private val byKey = mutableMapOf<String, Response>()
    private val files = mutableSetOf<String>()

    @Synchronized
    fun reset() {
        events.clear()
        byKey.clear()
        files.clear()
    }

    @Synchronized
    fun today(): Response {
        val inEv = events.firstOrNull { it.type == "check_in" }
        val outEv = events.firstOrNull { it.type == "check_out" }
        val next = if (inEv == null) "check_in" else if (outEv == null) "check_out" else "completed"
        fun ev(e: Event?) = if (e == null) "null" else
            """{"eventId":"${e.id}","eventType":"${e.type}","eventDate":"${day()}","geofenceStatus":"not_checked","status":"recorded","recordedAt":"${e.at}"}"""
        val body = """{"eventDate":"${day()}","serverTime":"${Instant.ofEpochMilli(clock())}","geofenceEnabled":false,"checkIn":${ev(inEv)},"checkOut":${ev(outEv)},"nextAction":"$next"}"""
        return Response(200, body)
    }

    @Synchronized
    fun upload(contentType: String?, size: Int): Response {
        if (scenario == Scenario.BAD_SELFIE || size <= 0 || contentType?.startsWith("image/") != true) {
            return problem(422, "SDK_FILE_INVALID", "The selfie file is not valid.")
        }
        val ref = UUID.randomUUID().toString()
        files += ref
        return Response(201, """{"fileRef":"$ref","sha256":"sim","mime":"$contentType","size":$size}""")
    }

    @Synchronized
    fun event(idempotencyKey: String?, xGeo: String?, bodyJson: String): Response {
        val geo = xGeo?.split(',')
        if (geo == null || geo.size < 6) return problem(428, "LOCATION_REQUIRED", "A valid X-Geo location is required.")
        val fixAt = geo[3].toLongOrNull() ?: return problem(428, "LOCATION_REQUIRED", "A valid X-Geo location is required.")
        if (clock() - fixAt > 120_000) return problem(428, "LOCATION_STALE", "A fresh device location is required.")
        if (geo[5] == "mock" || scenario == Scenario.MOCKED) {
            return problem(403, "LOCATION_MOCKED", "Mock location is not allowed for attendance.")
        }
        val body = runCatching { Json.parseToJsonElement(bodyJson).jsonObject }.getOrNull()
            ?: return problem(400, "VALIDATION_ERROR", "Invalid body.")
        val type = body.str("eventType")
        val ref = body.str("selfieFileRef")
        if (type != "check_in" && type != "check_out" || ref == null) {
            return problem(400, "VALIDATION_ERROR", "Invalid body.")
        }
        if ((body["livenessPassed"] as? JsonPrimitive)?.booleanOrNull != true) {
            return problem(422, "SDK_ATTENDANCE_LIVENESS_REQUIRED", "Liveness check did not pass. Please retake the selfie.")
        }
        if (ref !in files) return problem(422, "SDK_FILE_INVALID", "The selfie file is not valid.")
        if (scenario == Scenario.OUTSIDE) {
            return problem(403, "ATTENDANCE_OUTSIDE_GEOFENCE", "You are outside the allowed attendance area.")
        }
        idempotencyKey?.let { k -> byKey[k]?.let { return duplicateOf(it) } }
        events.firstOrNull { it.type == type }?.let { return reply(200, it, true, "Attendance already recorded.") }
        val e = Event(UUID.randomUUID().toString(), type!!, Instant.ofEpochMilli(clock()))
        events += e
        val ok = reply(201, e, false, if (type == "check_in") "Check-in recorded successfully." else "Check-out recorded successfully.")
        idempotencyKey?.let { byKey[it] = ok }
        return ok
    }

    private fun duplicateOf(first: Response) =
        Response(200, first.body.replace("\"duplicate\":false", "\"duplicate\":true"))

    private fun reply(status: Int, e: Event, duplicate: Boolean, message: String) = Response(
        status,
        """{"ok":true,"eventId":"${e.id}","eventType":"${e.type}","eventDate":"${day()}","geofenceStatus":"not_checked","status":"recorded","duplicate":$duplicate,"distanceM":null,"matchedPointName":null,"recordedAt":"${e.at}","message":"$message"}""",
    )

    private fun problem(status: Int, code: String, message: String) =
        Response(status, """{"code":"$code","message":"$message"}""")

    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull

    private fun day(): String =
        Instant.ofEpochMilli(clock()).atZone(java.time.ZoneId.of("Asia/Kolkata")).toLocalDate().toString()
}
