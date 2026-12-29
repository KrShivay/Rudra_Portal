package com.application.rdsales

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * IST (Asia/Kolkata) date and time formatting helpers for Attendance and Leads.
 */
object SalesDateTime {
    val IST: ZoneId = ZoneId.of("Asia/Kolkata")
    private val DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE
    private val TIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH)
    private val DATE_TIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", Locale.ENGLISH)
    private val DISPLAY_DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH)

    fun istDate(epochMs: Long): LocalDate = Instant.ofEpochMilli(epochMs).atZone(IST).toLocalDate()

    fun istDateString(epochMs: Long): String = DATE_FORMAT.format(istDate(epochMs))

    fun yesterdayIstDateString(epochMs: Long): String = DATE_FORMAT.format(istDate(epochMs).minusDays(1))

    fun formatIstTime(iso: String?): String? {
        if (iso.isNullOrBlank()) return null
        return runCatching { TIME_FORMAT.format(Instant.parse(iso).atZone(IST)) }.getOrNull()
    }

    fun formatIstTime(epochMs: Long): String = TIME_FORMAT.format(Instant.ofEpochMilli(epochMs).atZone(IST))

    fun formatIstDateTime(iso: String?): String? {
        if (iso.isNullOrBlank()) return null
        return runCatching { DATE_TIME_FORMAT.format(Instant.parse(iso).atZone(IST)) }.getOrNull()
    }

    fun formatDisplayDate(isoDate: String?): String? {
        if (isoDate.isNullOrBlank()) return null
        return runCatching { DISPLAY_DATE_FORMAT.format(LocalDate.parse(isoDate, DATE_FORMAT)) }.getOrNull()
    }

    fun formatTime24To12(hhmm: String?): String? {
        if (hhmm.isNullOrBlank()) return null
        return runCatching {
            val parts = hhmm.trim().split(":")
            if (parts.size < 2) return null
            val time = LocalTime.of(parts[0].toInt(), parts[1].toInt())
            TIME_FORMAT.format(time)
        }.getOrNull()
    }

    /**
     * Converts a local IST date (`YYYY-MM-DD`) and time (`HH:mm`) into an ISO-8601 UTC instant string
     * expected by the backend `nextVisitAt` field.
     */
    fun istDateTimeToIsoUtc(dateStr: String, timeStr: String): String? {
        if (dateStr.isBlank() || timeStr.isBlank()) return null
        return runCatching {
            val date = LocalDate.parse(dateStr.trim(), DATE_FORMAT)
            val parts = timeStr.trim().split(":")
            if (parts.size < 2) return null
            val time = LocalTime.of(parts[0].toInt(), parts[1].toInt())
            LocalDateTime.of(date, time).atZone(IST).toInstant().toString()
        }.getOrNull()
    }

    /** Splits an ISO-8601 instant into `(YYYY-MM-DD, HH:mm)` in IST for editing. */
    fun isoUtcToIstDateAndTime(iso: String?): Pair<String, String>? {
        if (iso.isNullOrBlank()) return null
        return runCatching {
            val zdt = Instant.parse(iso).atZone(IST)
            DATE_FORMAT.format(zdt.toLocalDate()) to String.format(Locale.US, "%02d:%02d", zdt.hour, zdt.minute)
        }.getOrNull()
    }
}
