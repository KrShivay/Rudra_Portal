package com.application.rdagent.recharge

import java.math.BigDecimal
import java.net.URLEncoder
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

object RechargeRoutes {
    const val HOME = "recharge/home"
    const val PLANS = "recharge/plans"
    const val CONFIRM = "recharge/confirm"
    const val PENDING = "recharge/pending"
}

enum class RechargeHomeTab { RECHARGE, TODAY }

enum class RechargeKind(val apiValue: String, val label: String) {
    PREPAID("prepaid", "Prepaid"),
    POSTPAID("postpaid", "Postpaid"),
    DTH("dth", "DTH"),
    OTT("ott", "OTT"),
}

data class RechargeFieldErrors(
    val number: String? = null,
    val operatorCode: String? = null,
    val circleCode: String? = null,
    val email: String? = null,
    val amount: String? = null,
) {
    val hasErrors: Boolean
        get() = number != null || operatorCode != null || circleCode != null || email != null || amount != null
}

data class PreparedRecharge(
    val amountPaise: Long,
    val details: JsonObject,
)

object RechargeValidation {
    const val MAX_TRANSACTION_PAISE = 100_000_000L // ₹10,00,000
    val MOBILE_REGEX = Regex("^[6-9][0-9]{9}$")
    val DTH_REGEX = Regex("^[A-Za-z0-9]{6,16}$")
    val EMAIL_REGEX = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
    private val RUPEES_REGEX = Regex("^\\d+(\\.\\d{1,2})?$")

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!RUPEES_REGEX.matches(trimmed)) return null
        return try {
            val bd = BigDecimal(trimmed).movePointRight(2)
            val paise = bd.longValueExact()
            if (paise in 1L..MAX_TRANSACTION_PAISE) paise else null
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun formatPaiseAsInput(paise: Long): String {
        val whole = paise / 100L
        val frac = (paise % 100L).toInt().toString().padStart(2, '0')
        return "$whole.$frac"
    }

    fun validate(
        kind: RechargeKind,
        number: String,
        operatorCode: String,
        circleCode: String,
        amountInput: String,
        email: String = "",
        planId: String? = null,
        minAmountPaise: Long = 1L,
        maxAmountPaise: Long = MAX_TRANSACTION_PAISE,
        strings: RechargeMessageSet = RechargeStrings.en,
    ): Pair<RechargeFieldErrors, PreparedRecharge?> {
        val trimmedNumber = number.trim()
        val trimmedEmail = email.trim()
        val numberError = when {
            kind == RechargeKind.DTH && !DTH_REGEX.matches(trimmedNumber) -> strings.dthInvalid
            kind != RechargeKind.DTH && trimmedNumber.isEmpty() -> strings.mobileRequired
            kind != RechargeKind.DTH && !MOBILE_REGEX.matches(trimmedNumber) -> strings.mobileInvalid
            else -> null
        }
        val operatorError = if (operatorCode.isBlank()) strings.operatorRequired else null
        val circleError = if (kind == RechargeKind.PREPAID && circleCode.isBlank()) {
            strings.circleRequired
        } else {
            null
        }
        val emailError = if (kind == RechargeKind.OTT) {
            when {
                trimmedEmail.isEmpty() -> strings.emailRequired
                trimmedEmail.length > 100 || !EMAIL_REGEX.matches(trimmedEmail) -> strings.emailInvalid
                else -> null
            }
        } else {
            null
        }
        val planOnly = kind == RechargeKind.PREPAID || kind == RechargeKind.OTT
        val parsedPaise = parseRupeesToPaise(amountInput)
        val effectiveMin = minAmountPaise.coerceAtLeast(1L)
        val effectiveMax = maxAmountPaise.coerceAtMost(MAX_TRANSACTION_PAISE).coerceAtLeast(effectiveMin)
        val amountError = when {
            planOnly && planId.isNullOrBlank() -> strings.planRequired
            parsedPaise == null -> strings.amountInvalid
            parsedPaise < effectiveMin || parsedPaise > effectiveMax ->
                "${strings.amountOutOfRange} (${com.application.rdagent.common.ui.formatRupees(effectiveMin)}–${com.application.rdagent.common.ui.formatRupees(effectiveMax)})"
            else -> null
        }

        val errors = RechargeFieldErrors(
            number = numberError,
            operatorCode = operatorError,
            circleCode = circleError,
            email = emailError,
            amount = amountError,
        )
        if (errors.hasErrors || parsedPaise == null) return errors to null

        val details = buildRechargeDetailsJson(
            kind = kind,
            operatorCode = operatorCode.trim(),
            circleCode = circleCode.trim(),
            number = trimmedNumber,
            email = trimmedEmail,
            planId = planId?.takeIf { it.isNotBlank() },
        )
        return errors to PreparedRecharge(amountPaise = parsedPaise, details = details)
    }

    /**
     * Builds the `details` JSON matching `rechargeDetailsSchema` in
     * `bff/src/core/contract/schemas.ts` and `apps/recharge/src/recharge.ts`.
     */
    fun buildRechargeDetailsJson(
        kind: RechargeKind,
        operatorCode: String,
        circleCode: String,
        number: String,
        email: String = "",
        planId: String? = null,
    ): JsonObject = buildJsonObject {
        put("kind", kind.apiValue)
        put("operatorCode", operatorCode)
        put("number", number)
        when (kind) {
            RechargeKind.PREPAID -> {
                put("circleCode", circleCode)
                if (!planId.isNullOrBlank()) {
                    put("planId", planId)
                }
            }
            RechargeKind.OTT -> {
                put("email", email)
                if (!planId.isNullOrBlank()) {
                    put("planId", planId)
                }
            }
            RechargeKind.POSTPAID, RechargeKind.DTH -> Unit
        }
    }

    fun planCategoryLabel(raw: String, strings: RechargeMessageSet = RechargeStrings.en): String = when (raw.lowercase(Locale.ROOT)) {
        "unlimited" -> strings.planUnlimited
        "data" -> strings.planData
        "talktime" -> strings.planTalktime
        "topup" -> strings.planTopUp
        else -> raw.replace('_', ' ').replaceFirstChar { it.uppercaseChar() }
    }
}

private val istZone: ZoneId = ZoneId.of("Asia/Kolkata")
private val istDateFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("d MMM yyyy", Locale("en", "IN")).withZone(istZone)

fun formatIstDate(iso: String): String = try {
    val normalized = if (iso.endsWith("Z") || Regex("[+-]\\d{2}:\\d{2}$").containsMatchIn(iso)) {
        iso
    } else {
        "${iso}Z"
    }
    istDateFormatter.format(Instant.parse(normalized))
} catch (_: Exception) {
    iso
}

fun istTodayDate(nowMillis: Long = System.currentTimeMillis()): String =
    Instant.ofEpochMilli(nowMillis).atZone(istZone).toLocalDate().toString()

fun encodeQuery(vararg pairs: Pair<String, String?>): String =
    pairs.mapNotNull { (k, v) ->
        if (v.isNullOrBlank()) null
        else "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
    }.joinToString("&")
