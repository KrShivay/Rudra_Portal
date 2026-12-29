package dev.rd.kit.location.tracking

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Helpers for IST date boundaries and server-clock offset correction so tracking
 * never trusts a drifted phone clock when stamping points or enforcing end times.
 */
object ServerClock {
    val IST_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
    private val DATE_FORMATTER: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE

    fun istDateString(epochMs: Long): String =
        Instant.ofEpochMilli(epochMs).atZone(IST_ZONE).toLocalDate().format(DATE_FORMATTER)

    fun parseIsoInstantMs(iso: String): Long? =
        runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()

    fun computeOffsetMs(serverTimeIso: String, localNowMs: Long): Long? {
        val serverMs = parseIsoInstantMs(serverTimeIso) ?: return null
        return serverMs - localNowMs
    }

    fun adjustedNowMs(offsetMs: Long, localNowMs: Long): Long = localNowMs + offsetMs

    fun shouldStopManagedTracking(
        config: ManagedTrackingConfig,
        serverNowMs: Long,
    ): Boolean {
        if (serverNowMs >= config.trackingEndsAtEpochMs) return true
        return istDateString(serverNowMs) != config.eventDate
    }
}
