package com.application.rdagent.common.ui

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val ist = ZoneId.of("Asia/Kolkata")
private val istDisplayDateFormat: DateTimeFormatter =
    DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH)

fun formatIstDateTime(epochMillis: Long, locale: Locale = Locale.getDefault()): String =
    DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", locale)
        .withZone(ist)
        .format(Instant.ofEpochMilli(epochMillis))

fun formatIstDate(isoDate: String): String =
    runCatching { LocalDate.parse(isoDate).format(istDisplayDateFormat) }
        .getOrDefault(isoDate)

fun parseIsoDateToIstMillis(isoDate: String): Long? =
    runCatching {
        LocalDate.parse(isoDate)
            .atStartOfDay(ist)
            .toInstant()
            .toEpochMilli()
    }.getOrNull()

fun formatMillisToIstIsoDate(millis: Long): String =
    Instant.ofEpochMilli(millis)
        .atZone(ist)
        .toLocalDate()
        .toString()
