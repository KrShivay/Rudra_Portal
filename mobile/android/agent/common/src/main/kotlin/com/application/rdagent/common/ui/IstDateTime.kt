package com.application.rdagent.common.ui

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val ist = ZoneId.of("Asia/Kolkata")

fun formatIstDateTime(epochMillis: Long, locale: Locale = Locale.getDefault()): String =
    DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", locale)
        .withZone(ist)
        .format(Instant.ofEpochMilli(epochMillis))
