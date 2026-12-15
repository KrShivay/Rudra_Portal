package com.application.rdagent.aeps

import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.api.generated.AppGetAepsLimitsResponse
import com.application.rdagent.common.api.generated.AppStartAepsIntentRequestKind
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

object AepsRoutes {
    const val HOME = "aeps/home"
    const val PROOFS = "aeps/proofs"
    const val CONFIRM = "aeps/confirm"
    const val PENDING = "aeps/pending"
}

enum class AepsKind(
    val apiValue: String,
    val label: String,
    val isMoney: Boolean,
) {
    WITHDRAWAL("withdrawal", "Cash withdrawal", true),
    AADHAAR_PAY("aadhaar_pay", "Aadhaar Pay", true),
    CASH_DEPOSIT("cash_deposit", "Cash deposit", true),
    BALANCE("balance", "Balance enquiry", false),
    MINI_STATEMENT("mini_statement", "Mini statement", false);

    fun toIntentKind(): AppStartAepsIntentRequestKind? = when (this) {
        WITHDRAWAL -> AppStartAepsIntentRequestKind.WITHDRAWAL
        AADHAAR_PAY -> AppStartAepsIntentRequestKind.AADHAAR_PAY
        CASH_DEPOSIT -> AppStartAepsIntentRequestKind.CASH_DEPOSIT
        BALANCE, MINI_STATEMENT -> null
    }
}

data class AepsLimits(
    val minAmountPaise: Long,
    val maxAmountPaise: Long,
    val stepPaise: Long,
    val bankSteps: Map<String, Long>,
) {
    fun stepForBank(iin: String?): Long = iin?.let { bankSteps[it] } ?: stepPaise
}

fun AppGetAepsLimitsResponse.toAepsLimits(): AepsLimits {
    val parsedSteps = runCatching {
        bankSteps.jsonObject.mapNotNull { (k, v) ->
            v.jsonPrimitive.longOrNull?.let { k to it }
        }.toMap()
    }.getOrDefault(emptyMap())
    return AepsLimits(
        minAmountPaise = minAmount,
        maxAmountPaise = maxAmount,
        stepPaise = step,
        bankSteps = parsedSteps,
    )
}

object AepsValidation {
    val AADHAAR_REGEX = Regex("^\\d{12}$")
    val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
    val OTP_REGEX = Regex("^\\d{6}$")
    private val RUPEES_REGEX = Regex("^\\d+(\\.\\d{1,2})?$")
    val QUICK_AMOUNTS_RUPEES = listOf(500L, 1_000L, 2_000L, 5_000L)

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!RUPEES_REGEX.matches(trimmed)) return null
        return try {
            BigDecimal(trimmed).movePointRight(2).longValueExact()
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun validateAadhaar(input: String, lang: String = "en"): String? {
        val digits = input.filter(Char::isDigit)
        if (!AADHAAR_REGEX.matches(digits) || !verhoeffValid(digits)) {
            return AepsStrings.aadhaarInvalidError(lang)
        }
        return null
    }

    fun validateMobile(input: String, lang: String = "en"): String? {
        val digits = input.filter(Char::isDigit)
        return if (MOBILE_REGEX.matches(digits)) null else AepsStrings.mobileInvalidError(lang)
    }

    fun validateAmount(
        input: String,
        limits: AepsLimits?,
        iin: String?,
        lang: String = "en",
    ): Pair<String?, Long?> {
        val paise = parseRupeesToPaise(input)
        if (paise == null || paise <= 0L) {
            return AepsStrings.amountInvalidError(lang) to null
        }
        if (limits != null) {
            if (paise < limits.minAmountPaise) {
                return AepsStrings.amountMinError(formatRupees(limits.minAmountPaise), lang) to null
            }
            if (paise > limits.maxAmountPaise) {
                return AepsStrings.amountMaxError(formatRupees(limits.maxAmountPaise), lang) to null
            }
            val step = limits.stepForBank(iin)
            if (step > 0L && paise % step != 0L) {
                return AepsStrings.amountStepError(formatRupees(step), lang) to null
            }
        }
        return null to paise
    }

    fun buildDeviceInfoJson(info: RdDeviceInfo): JsonObject = buildJsonObject {
        put("dpId", info.dpId)
        put("rdsId", info.rdsId)
        put("mi", info.mi)
        put("dc", info.dc)
        put("profile", info.profile.apiValue)
    }

    fun buildAuthenticateRequestJson(capture: RdCaptureResult): JsonObject = buildJsonObject {
        put("pidData", capture.pidData)
        put("deviceInfo", buildDeviceInfoJson(capture.deviceInfo))
    }

    fun buildProofJson(action: String, otp: String? = null, capture: RdCaptureResult? = null): JsonObject =
        buildJsonObject {
            put("action", action)
            if (otp != null) put("otp", otp)
            if (capture != null) {
                put("pidData", capture.pidData)
                put("deviceInfo", buildDeviceInfoJson(capture.deviceInfo))
            }
        }

    fun buildTransactionDetailsJson(
        kind: AepsKind,
        aadhaar: String,
        iin: String,
        customerMobile: String,
        customerCapture: RdCaptureResult,
        intentId: String? = null,
        agentCapture: RdCaptureResult? = null,
    ): JsonObject = buildJsonObject {
        put("kind", kind.apiValue)
        put("aadhaar", aadhaar)
        put("iin", iin)
        put("customerMobile", customerMobile)
        put("pidData", customerCapture.pidData)
        put("deviceInfo", buildDeviceInfoJson(customerCapture.deviceInfo))
        put("consent", JsonPrimitive(true))
        if (intentId != null) put("intentId", intentId)
        if (agentCapture != null) {
            put(
                "agentCapture",
                buildJsonObject {
                    put("pidData", agentCapture.pidData)
                    put("deviceInfo", buildDeviceInfoJson(agentCapture.deviceInfo))
                },
            )
        }
    }

    fun maskedAadhaar(aadhaar: String): String {
        val digits = aadhaar.filter(Char::isDigit)
        val last4 = digits.takeLast(4)
        return if (last4.length == 4) "XXXX XXXX $last4" else "XXXX XXXX XXXX"
    }
}

private val verhoeffD = arrayOf(
    intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    intArrayOf(1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    intArrayOf(2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    intArrayOf(3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    intArrayOf(4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    intArrayOf(5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    intArrayOf(6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    intArrayOf(7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    intArrayOf(8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    intArrayOf(9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
private val verhoeffP = arrayOf(
    intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    intArrayOf(1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    intArrayOf(5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    intArrayOf(8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    intArrayOf(9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    intArrayOf(4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    intArrayOf(2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    intArrayOf(7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)

private fun verhoeffValid(num: String): Boolean {
    var c = 0
    val len = num.length
    for (i in 0 until len) {
        val digit = num[len - 1 - i] - '0'
        c = verhoeffD[c][verhoeffP[i % 8][digit]]
    }
    return c == 0
}
