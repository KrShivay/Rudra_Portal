package com.application.rdagent.upi

import com.application.rdagent.common.api.generated.AppCreateUpiCollectionRequest
import com.application.rdagent.common.api.generated.AppGetDynamicQrLimitsResponse
import com.application.rdagent.common.api.generated.AppGetUpiLimitsResponse
import com.application.rdagent.common.api.generated.AppQuoteUpiRequest
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitStatus
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.JsonPrimitive

object UpiRoutes {
    const val HOME = "upi/home"
    const val CONFIRM = "upi/confirm"
    const val QR_PANEL = "upi/qr"
    const val RECEIPT = "upi/receipt"
}

enum class UpiTab {
    WITHDRAW,
    DYNAMIC_QR,
    HISTORY,
}

data class UpiFieldErrors(
    val mobile: String? = null,
    val amount: String? = null,
    val consent: String? = null,
) {
    val hasAny: Boolean get() = mobile != null || amount != null || consent != null
}

object UpiValidation {
    val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
    private val WHOLE_RUPEES_REGEX = Regex("^[1-9]\\d{0,6}$")
    val IST_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")

    fun istToday(clock: Clock = Clock.system(IST_ZONE)): String =
        LocalDate.now(clock).toString()

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!WHOLE_RUPEES_REGEX.matches(trimmed)) return null
        return trimmed.toLongOrNull()?.times(100L)
    }

    fun validateWithdrawForm(
        mobile: String,
        amountInput: String,
        limits: AppGetUpiLimitsResponse?,
        strings: UpiMessageSet = UpiStrings.en,
    ): Pair<UpiFieldErrors, Long?> {
        val mobileErr = if (MOBILE_REGEX.matches(mobile.trim())) {
            null
        } else {
            strings.mobileInvalidError
        }
        val paise = parseRupeesToPaise(amountInput)
        val amountErr = when {
            limits == null -> if (paise == null) strings.amountWholeRupeesError else null
            paise == null ||
                paise < limits.minAmount ||
                paise > limits.maxAmount ||
                (limits.step > 0L && paise % limits.step != 0L) ->
                strings.amountRangeStepError(
                    formatRupees(limits.minAmount),
                    formatRupees(limits.maxAmount),
                    formatRupees(limits.step),
                )
            paise > (limits.dailyMax - limits.dailyUsed).coerceAtLeast(0L) ->
                strings.amountDailyRemainingError(formatRupees((limits.dailyMax - limits.dailyUsed).coerceAtLeast(0L)))
            else -> null
        }
        val errors = UpiFieldErrors(mobile = mobileErr, amount = amountErr)
        return errors to if (errors.hasAny) null else paise
    }

    fun validateDynamicQrAmount(
        amountInput: String,
        limits: AppGetDynamicQrLimitsResponse?,
        strings: UpiMessageSet = UpiStrings.en,
    ): Pair<String?, Long?> {
        val paise = parseRupeesToPaise(amountInput)
        val err = when {
            limits == null -> if (paise == null) strings.amountWholeRupeesError else null
            paise == null ||
                paise < limits.minAmount ||
                paise > limits.maxAmount ||
                (limits.step > 0L && paise % limits.step != 0L) ->
                strings.amountRangeStepError(
                    formatRupees(limits.minAmount),
                    formatRupees(limits.maxAmount),
                    formatRupees(limits.step),
                )
            else -> null
        }
        return err to if (err != null) null else paise
    }

    fun buildQuoteRequest(amountPaise: Long, customerMobile: String): AppQuoteUpiRequest =
        AppQuoteUpiRequest(
            amount = amountPaise,
            customerMobile = customerMobile.trim(),
        )

    fun buildCreateCollectionRequest(
        amountPaise: Long,
        payablePaise: Long,
        customerMobile: String,
    ): AppCreateUpiCollectionRequest = AppCreateUpiCollectionRequest(
        amount = amountPaise,
        payable = payablePaise,
        customerMobile = customerMobile.trim(),
        consent = JsonPrimitive(true),
    )

    fun statusLabel(status: String, strings: UpiMessageSet = UpiStrings.en): String = when (status.lowercase()) {
        "pending" -> strings.statusWaiting
        "success" -> strings.statusPaid
        "failed" -> strings.statusFailed
        "expired" -> strings.statusExpired
        "cancelled" -> strings.statusCancelled
        "late_refunded" -> strings.statusLateRefunded
        "late_credited" -> strings.statusLateCredited
        else -> status
    }

    fun toKitStatus(status: String): KitStatus = when (status.lowercase()) {
        "success" -> KitStatus.Success
        "pending" -> KitStatus.Pending
        "failed" -> KitStatus.Failed
        "expired", "cancelled" -> KitStatus.Neutral
        "late_refunded", "late_credited" -> KitStatus.Info
        else -> KitStatus.Neutral
    }

    fun outcomeTitle(
        status: String,
        amountPaise: Long,
        isDynamicQr: Boolean = false,
        strings: UpiMessageSet = UpiStrings.en,
    ): String? {
        val amount = formatRupees(amountPaise)
        return when (status.lowercase()) {
            "success" -> if (isDynamicQr) strings.dynamicSuccessTitle(amount) else strings.withdrawalSuccessTitle(amount)
            "failed" -> if (isDynamicQr) strings.dynamicFailedTitle else strings.withdrawalFailedTitle
            "expired" -> if (isDynamicQr) strings.dynamicExpiredTitle else strings.withdrawalExpiredTitle
            "cancelled" -> strings.cancelledTitle
            "late_refunded" -> if (isDynamicQr) strings.dynamicLateRefundedTitle else strings.withdrawalLateRefundedTitle
            "late_credited" -> strings.lateCreditedTitle
            else -> null
        }
    }

    fun outcomeDetail(
        status: String,
        walletCreditPaise: Long?,
        payablePaise: Long,
        reasonMessage: String?,
        backendMessage: String?,
        isDynamicQr: Boolean = false,
        strings: UpiMessageSet = UpiStrings.en,
    ): String? {
        if (!backendMessage.isNullOrBlank()) return backendMessage
        return when (status.lowercase()) {
            "success" -> strings.walletCreditedDetail(formatRupees(walletCreditPaise ?: 0L))
            "failed" -> reasonMessage
            "cancelled" -> strings.cancelledDetail
            "late_refunded" -> strings.lateRefundedDetail
            "late_credited" -> {
                val credited = formatRupees(walletCreditPaise ?: payablePaise)
                if (isDynamicQr) strings.dynamicLateCreditedDetail(credited) else strings.withdrawalLateCreditedDetail(credited)
            }
            else -> null
        }
    }
}
