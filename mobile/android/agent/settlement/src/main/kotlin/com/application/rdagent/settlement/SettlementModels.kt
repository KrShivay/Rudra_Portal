package com.application.rdagent.settlement

import com.application.rdagent.common.api.generated.AppAddManualSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppAddSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppAddSettlementAccountRequestOtp
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseLimits
import dev.rd.kit.ui.components.formatIstDateTime
import java.math.BigDecimal
import java.time.Instant
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

object SettlementRoutes {
    const val HOME = "settlement/home"
    const val ADD_ACCOUNT = "settlement/add-account"
    const val PAYOUT_CONFIRM = "settlement/confirm"
    const val PENDING = "settlement/pending"
    const val RECEIPT = "settlement/receipt/{transactionId}"

    fun receipt(transactionId: String): String = "settlement/receipt/$transactionId"
}

enum class SettlementTab(val label: String) {
    PAYOUT("Payout"),
    ACCOUNTS("Accounts"),
    TODAY("Today"),
    ;

    fun label(strings: SettlementMessageSet): String = when (this) {
        PAYOUT -> strings.tabPayout
        ACCOUNTS -> strings.tabAccounts
        TODAY -> strings.tabToday
    }
}

enum class SettlementMode(val apiValue: String, val label: String) {
    IMPS("imps", "IMPS"),
    NEFT("neft", "NEFT"),
}

enum class AddAccountMode(val label: String) {
    QUICK(SettlementStrings.quickAddLabel),
    MANUAL(SettlementStrings.manualAddLabel),
    ;

    fun label(strings: SettlementMessageSet): String = when (this) {
        QUICK -> strings.quickAddLabel
        MANUAL -> strings.manualAddLabel
    }
}

@Serializable
data class SettlementSlipUploadResponse(
    val slipId: String,
)

data class SettlementSlipDraft(
    val bytes: ByteArray,
    val contentType: String,
    val fileName: String,
    val slipId: String? = null,
) {
    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is SettlementSlipDraft) return false
        return contentType == other.contentType &&
            fileName == other.fileName &&
            slipId == other.slipId &&
            bytes.contentEquals(other.bytes)
    }

    override fun hashCode(): Int {
        var result = bytes.contentHashCode()
        result = 31 * result + contentType.hashCode()
        result = 31 * result + fileName.hashCode()
        result = 31 * result + (slipId?.hashCode() ?: 0)
        return result
    }
}

@Serializable
data class SettlementAddOtp202Response(
    val otpFlag: Int = 1,
    val mobileMasked: String = "",
    val message: String = "",
    val otpSent: Boolean = false,
    val challengeId: String? = null,
    val expiresIn: Long? = null,
    val resendIn: Long? = null,
    val sendsLeft: Int? = null,
)

data class SettlementAddOtpState(
    val mobileMasked: String,
    val message: String,
    val otpSent: Boolean,
    val challengeId: String? = null,
    val expiresRemainingSeconds: Long = 0L,
    val resendRemainingSeconds: Long = 0L,
    val sendsLeft: Int = 0,
    val codeInput: String = "",
    val attemptsLeft: Int? = null,
)

data class AddAccountFieldErrors(
    val bankName: String? = null,
    val ifsc: String? = null,
    val accountNumber: String? = null,
    val confirmAccountNumber: String? = null,
    val holderName: String? = null,
    val slip: String? = null,
    val otpCode: String? = null,
) {
    val hasAny: Boolean
        get() = listOf(bankName, ifsc, accountNumber, confirmAccountNumber, holderName, slip, otpCode).any { it != null }
}

object SettlementValidation {
    const val SLIP_MAX_BYTES = 1_048_576
    val SLIP_TYPES = setOf("image/png", "image/jpeg", "application/pdf")
    val IFSC_REGEX = Regex("^[A-Z]{4}0[A-Z0-9]{6}$")
    val ACCOUNT_REGEX = Regex("^[A-Za-z0-9]{6,25}$")
    val HOLDER_NAME_REGEX = Regex("^[A-Za-z0-9][A-Za-z0-9 ./]*$")
    val BANK_NAME_REGEX = Regex("^[A-Za-z0-9][A-Za-z0-9 .&'()-]*$")
    val OTP_REGEX = Regex("^\\d{6}$")
    private val AMOUNT_REGEX = Regex("^\\d+(\\.\\d{1,2})?$")

    fun parsePaise(input: String): Long? {
        val trimmed = input.trim()
        if (!AMOUNT_REGEX.matches(trimmed)) return null
        return try {
            BigDecimal(trimmed).movePointRight(2).longValueExact()
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun isCoolingDown(
        account: AppListSettlementAccountsResponseItemsItem,
        nowMillis: Long = System.currentTimeMillis(),
    ): Boolean {
        val allowedAt = parseIsoMillis(account.payoutAllowedAt) ?: return false
        return allowedAt > nowMillis
    }

    fun availableFromLabel(iso: String?, strings: SettlementMessageSet = SettlementStrings.en): String {
        val ms = parseIsoMillis(iso) ?: return strings.coolingDownLabel
        return "${strings.availableFromPrefix} ${formatIstDateTime(ms)}"
    }

    fun parseIsoMillis(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return try {
            Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }

    fun maxAccounts(limits: AppListSettlementAccountsResponseLimits): Int =
        limits.maxAccounts.jsonPrimitive.intOrNull ?: 5

    fun validateSlip(bytes: ByteArray, contentType: String, lang: String = "en"): String? {
        val s = SettlementStrings.forLang(lang)
        val normalized = contentType.substringBefore(';').trim().lowercase()
        if (normalized !in SLIP_TYPES || bytes.isEmpty()) return s.slipTypeError
        if (bytes.size > SLIP_MAX_BYTES) return s.slipSizeError
        return null
    }

    fun isValidHolderName(name: String): Boolean {
        val trimmed = name.trim()
        return trimmed.isNotEmpty() && trimmed.length <= 80 && HOLDER_NAME_REGEX.matches(trimmed)
    }

    fun isValidBankName(name: String): Boolean {
        val trimmed = name.trim()
        return trimmed.isNotEmpty() && trimmed.length <= 80 && BANK_NAME_REGEX.matches(trimmed)
    }

    fun mapServerFieldErrors(
        fieldErrors: Map<String, List<String>>,
        code: String? = null,
        detail: String? = null,
        lang: String = "en",
    ): AddAccountFieldErrors? {
        val s = SettlementStrings.forLang(lang)
        if (fieldErrors.isNotEmpty()) {
            val bankErr = fieldErrors["bankName"]?.firstOrNull()
            val ifscErr = fieldErrors["ifsc"]?.firstOrNull()
            val accErr = fieldErrors["accountNumber"]?.firstOrNull()
            val holderErr = fieldErrors["holderName"]?.firstOrNull()
            val slipErr = (fieldErrors["slipId"] ?: fieldErrors["slip"])?.firstOrNull()
            val otpErr = (fieldErrors["otp"] ?: fieldErrors["otp.code"] ?: fieldErrors["code"])?.firstOrNull()
            val mapped = AddAccountFieldErrors(
                bankName = bankErr,
                ifsc = ifscErr,
                accountNumber = accErr,
                holderName = holderErr,
                slip = slipErr,
                otpCode = otpErr,
            )
            if (mapped.hasAny) return mapped
        }
        return when (code) {
            "FIELD_SETTLEMENT_BANK" -> AddAccountFieldErrors(bankName = detail ?: s.bankNameError)
            "FIELD_SETTLEMENT_IFSC", "FIELD_SETTLEMENT_BANK_IFSC", "BANK_IFSC_MISMATCH" ->
                AddAccountFieldErrors(ifsc = detail ?: s.ifscFormatError)
            "FIELD_SETTLEMENT_ACCOUNT_NUMBER" ->
                AddAccountFieldErrors(accountNumber = detail ?: s.accountNumberError)
            "FIELD_SETTLEMENT_HOLDER_NAME" ->
                AddAccountFieldErrors(holderName = detail ?: s.holderNameError)
            "FIELD_SLIP_REQUIRED", "FIELD_SLIP_FILE", "FIELD_SLIP_SIZE" ->
                AddAccountFieldErrors(slip = detail ?: s.slipRequiredError)
            "FIELD_SMS_OTP", "FIELD_OTP_CHALLENGE", "OTP_INVALID" ->
                AddAccountFieldErrors(otpCode = detail ?: s.otpCodeError)
            else -> null
        }
    }

    fun formatCountdown(remainingSeconds: Long, lang: String = "en"): String {
        val s = SettlementStrings.forLang(lang)
        if (remainingSeconds <= 0L) return s.quoteExpiredLabel
        val mins = remainingSeconds / 60L
        val secs = remainingSeconds % 60L
        return "${s.quoteExpiresInPrefix} $mins:${secs.toString().padStart(2, '0')}"
    }

    fun formatTimerMmSs(remainingSeconds: Long): String {
        val clamped = remainingSeconds.coerceAtLeast(0L)
        val mins = clamped / 60L
        val secs = clamped % 60L
        return "$mins:${secs.toString().padStart(2, '0')}"
    }
}

/**
 * Pure request-body builders matching `apps/settlement/src/{AddAccount,Payout}.tsx`.
 */
object SettlementRequests {
    fun quoteVerifyBody(): JsonElement = buildJsonObject {
        put("kind", "verify")
    }

    fun quotePayoutBody(
        mode: SettlementMode,
        accountId: String,
        amountPaise: Long,
    ): JsonElement = buildJsonObject {
        put("kind", "payout")
        put("mode", mode.apiValue)
        put("accountId", accountId)
        put("amount", amountPaise)
    }

    fun verifyDetailsBody(accountNumber: String, ifsc: String): JsonElement = buildJsonObject {
        put("kind", "verify")
        put(
            "account",
            buildJsonObject {
                put("accountNumber", accountNumber.trim().uppercase())
                put("ifsc", ifsc.trim().uppercase())
            },
        )
    }

    fun payoutDetailsBody(
        accountId: String,
        mode: SettlementMode,
        quoteRef: String,
    ): JsonElement = buildJsonObject {
        put("kind", "payout")
        put("accountId", accountId)
        put("mode", mode.apiValue)
        put("quoteRef", quoteRef)
    }

    fun addAccountBody(
        accountNumber: String,
        ifsc: String,
        verificationRef: String,
        holderName: String,
        sendOtp: Boolean? = null,
        otp: AppAddSettlementAccountRequestOtp? = null,
    ): AppAddSettlementAccountRequest = AppAddSettlementAccountRequest(
        accountNumber = accountNumber.trim().uppercase(),
        ifsc = ifsc.trim().uppercase(),
        verificationRef = verificationRef,
        holderName = holderName.trim(),
        sendOtp = sendOtp,
        otp = otp,
    )

    fun addManualAccountBody(
        bankName: String,
        ifsc: String,
        accountNumber: String,
        holderName: String,
        slipId: String,
        tpin: String,
    ): AppAddManualSettlementAccountRequest = AppAddManualSettlementAccountRequest(
        bankName = bankName.trim(),
        ifsc = ifsc.trim().uppercase(),
        accountNumber = accountNumber.trim().uppercase(),
        holderName = holderName.trim(),
        slipId = slipId,
        tpin = tpin,
    )
}
