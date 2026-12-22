package com.application.rdagent.dmt

import com.application.rdagent.common.api.generated.AppGetDmtChunkResponseReceipt
import com.application.rdagent.common.api.generated.AppGetDmtSenderResponse
import com.application.rdagent.common.api.generated.AppGetDmtSenderResponseKyc
import com.application.rdagent.common.api.generated.AppGetDmtSenderResponseStatus
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtChunksItemState
import com.application.rdagent.common.api.generated.AppLookupDmtIfscResponse
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricResponse
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricResponseKyc
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricResponseStatus
import com.application.rdagent.common.api.generated.AppVerifyDmtKycOtpResponse
import com.application.rdagent.common.api.generated.AppVerifyDmtKycOtpResponseKyc
import com.application.rdagent.common.api.generated.AppVerifyDmtKycOtpResponseStatus
import com.application.rdagent.common.api.generated.AppVerifyDmtSenderResponse
import com.application.rdagent.common.api.generated.AppVerifyDmtSenderResponseKyc
import com.application.rdagent.common.api.generated.AppVerifyDmtSenderResponseStatus
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import java.net.URLEncoder
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

object DmtRoutes {
    const val HOME = "dmt/home"
    const val BENEFICIARIES = "dmt/beneficiaries"
    const val AMOUNT = "dmt/amount"
    const val CONFIRM = "dmt/confirm"
    const val PENDING = "dmt/pending"
}

enum class DmtMode(val apiValue: String, val label: String, val description: String) {
    IMPS("imps", "IMPS", "Reaches in seconds, any time"),
    NEFT("neft", "NEFT", "Reaches in about 30 minutes"),
}

enum class DmtKycTab(val label: String) {
    OTP("Aadhaar OTP"),
    FINGERPRINT("Fingerprint"),
}

enum class DmtSenderStatus { OTP_PENDING, ACTIVE }
enum class DmtKycStatus { NONE, VERIFIED }

data class DmtSender(
    val mobile: String,
    val name: String,
    val status: DmtSenderStatus,
    val kyc: DmtKycStatus,
    val aadhaarMasked: String?,
    val monthlyLimitPaise: Long,
    val usedLimitPaise: Long,
    val availableLimitPaise: Long,
)

fun AppGetDmtSenderResponse.toDmtSender(): DmtSender = DmtSender(
    mobile = mobile,
    name = name,
    status = when (status) {
        AppGetDmtSenderResponseStatus.OTP_PENDING -> DmtSenderStatus.OTP_PENDING
        AppGetDmtSenderResponseStatus.ACTIVE -> DmtSenderStatus.ACTIVE
    },
    kyc = when (kyc) {
        AppGetDmtSenderResponseKyc.NONE -> DmtKycStatus.NONE
        AppGetDmtSenderResponseKyc.VERIFIED -> DmtKycStatus.VERIFIED
    },
    aadhaarMasked = aadhaarMasked,
    monthlyLimitPaise = limits.monthly,
    usedLimitPaise = limits.used,
    availableLimitPaise = limits.available,
)

fun AppVerifyDmtSenderResponse.toDmtSender(): DmtSender = DmtSender(
    mobile = mobile,
    name = name,
    status = when (status) {
        AppVerifyDmtSenderResponseStatus.OTP_PENDING -> DmtSenderStatus.OTP_PENDING
        AppVerifyDmtSenderResponseStatus.ACTIVE -> DmtSenderStatus.ACTIVE
    },
    kyc = when (kyc) {
        AppVerifyDmtSenderResponseKyc.NONE -> DmtKycStatus.NONE
        AppVerifyDmtSenderResponseKyc.VERIFIED -> DmtKycStatus.VERIFIED
    },
    aadhaarMasked = aadhaarMasked,
    monthlyLimitPaise = limits.monthly,
    usedLimitPaise = limits.used,
    availableLimitPaise = limits.available,
)

fun AppVerifyDmtKycOtpResponse.toDmtSender(): DmtSender = DmtSender(
    mobile = mobile,
    name = name,
    status = when (status) {
        AppVerifyDmtKycOtpResponseStatus.OTP_PENDING -> DmtSenderStatus.OTP_PENDING
        AppVerifyDmtKycOtpResponseStatus.ACTIVE -> DmtSenderStatus.ACTIVE
    },
    kyc = when (kyc) {
        AppVerifyDmtKycOtpResponseKyc.NONE -> DmtKycStatus.NONE
        AppVerifyDmtKycOtpResponseKyc.VERIFIED -> DmtKycStatus.VERIFIED
    },
    aadhaarMasked = aadhaarMasked,
    monthlyLimitPaise = limits.monthly,
    usedLimitPaise = limits.used,
    availableLimitPaise = limits.available,
)

fun AppSubmitDmtKycBiometricResponse.toDmtSender(): DmtSender = DmtSender(
    mobile = mobile,
    name = name,
    status = when (status) {
        AppSubmitDmtKycBiometricResponseStatus.OTP_PENDING -> DmtSenderStatus.OTP_PENDING
        AppSubmitDmtKycBiometricResponseStatus.ACTIVE -> DmtSenderStatus.ACTIVE
    },
    kyc = when (kyc) {
        AppSubmitDmtKycBiometricResponseKyc.NONE -> DmtKycStatus.NONE
        AppSubmitDmtKycBiometricResponseKyc.VERIFIED -> DmtKycStatus.VERIFIED
    },
    aadhaarMasked = aadhaarMasked,
    monthlyLimitPaise = limits.monthly,
    usedLimitPaise = limits.used,
    availableLimitPaise = limits.available,
)

@Serializable
data class DmtRegisterSenderResponse(
    val otpRef: String,
)

data class DmtChunkStatusItem(
    val id: String,
    val index: Int,
    val amountPaise: Long,
    val feePaise: Long,
    val reference: String,
    val state: AppGetTransactionResponseDmtChunksItemState,
    val message: String? = null,
    val completedAt: String? = null,
    val checking: Boolean = false,
    val receipt: AppGetDmtChunkResponseReceipt? = null,
)

data class DmtBeneficiaryDraft(
    val name: String,
    val accountNumber: String,
    val ifsc: String,
    val bankName: String,
)

data class BeneficiaryFieldErrors(
    val name: String? = null,
    val accountNumber: String? = null,
    val confirmAccountNumber: String? = null,
    val ifsc: String? = null,
) {
    val hasErrors: Boolean
        get() = name != null || accountNumber != null || confirmAccountNumber != null || ifsc != null
}

object DmtValidation {
    const val MIN_TRANSFER_PAISE = 10_000L // ₹100
    const val MAX_TRANSACTION_PAISE = 100_000_000L // ₹10,00,000
    const val MAX_OTP_SENDS = 3
    const val PENDING_COOLDOWN_MS = 10 * 60_000L
    const val QUOTE_EXPIRED_MESSAGE = "Fee quote expired, get a new fee."
    const val KYC_CONSENT =
        "I confirm the customer has consented to Aadhaar-based e-KYC for this money transfer service."
    const val PENDING_COOLDOWN_MESSAGE =
        "New transfers to this beneficiary are paused for 10 minutes to avoid charging the customer twice."

    val QUICK_AMOUNTS_RUPEES = listOf(1_000L, 2_000L, 5_000L, 10_000L)
    val MOBILE_REGEX = Regex("^[6-9][0-9]{9}$")
    val ACCOUNT_REGEX = Regex("^\\d{9,18}$")
    val IFSC_REGEX = Regex("^[A-Z]{4}0[A-Z0-9]{6}$")
    val AADHAAR_REGEX = Regex("^\\d{12}$")
    val OTP_REGEX = Regex("^\\d{6}$")
    val ADDRESS_REGEX = Regex("^[A-Za-z0-9 .,'/#()&-]{3,200}$")
    val DOB_REGEX = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    val PINCODE_REGEX = Regex("^[1-9][0-9]{5}$")
    private val RUPEES_REGEX = Regex("^\\d+(\\.\\d{1,2})?$")

    fun validateAddress(input: String, required: Boolean): String? {
        val trimmed = input.trim()
        if (trimmed.isEmpty()) return if (required) "Enter the customer's address." else null
        if (!ADDRESS_REGEX.matches(trimmed)) return "Enter a valid English address (3 to 200 characters)."
        return null
    }

    fun validateDob(input: String, required: Boolean): String? {
        val trimmed = input.trim()
        if (trimmed.isEmpty()) return if (required) "Enter the date of birth (YYYY-MM-DD)." else null
        if (!DOB_REGEX.matches(trimmed)) return "Enter the date of birth as YYYY-MM-DD."
        return null
    }

    fun validatePincode(input: String, required: Boolean): String? {
        val trimmed = input.trim()
        if (trimmed.isEmpty()) return if (required) "Enter the 6-digit pincode." else null
        if (!PINCODE_REGEX.matches(trimmed)) return "Enter a valid 6-digit pincode."
        return null
    }

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!RUPEES_REGEX.matches(trimmed)) return null
        return try {
            val paise = BigDecimal(trimmed).movePointRight(2).longValueExact()
            if (paise in 1L..MAX_TRANSACTION_PAISE) paise else null
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun validateAmount(
        input: String,
        senderAvailablePaise: Long,
        walletAvailablePaise: Long?,
        strings: DmtMessageSet = DmtStrings.en,
    ): Pair<String?, Long?> {
        val paise = parseRupeesToPaise(input)
        if (paise == null || paise < MIN_TRANSFER_PAISE) {
            return strings.amountMinError to null
        }
        if (paise > senderAvailablePaise) {
            return "The amount is over the sender's available limit of ${formatRupees(senderAvailablePaise)}." to null
        }
        if (walletAvailablePaise != null && paise > walletAvailablePaise) {
            return "The amount is over the available wallet balance." to null
        }
        return null to paise
    }

    fun validateBeneficiaryDraft(
        name: String,
        account: String,
        confirmAccount: String,
        ifsc: String,
        ifscLookup: AppLookupDmtIfscResponse?,
        ifscNotFound: Boolean,
    ): BeneficiaryFieldErrors {
        val nameErr = if (name.trim().isEmpty()) "Enter the beneficiary's name." else null
        val accErr = if (!ACCOUNT_REGEX.matches(account)) {
            "Enter the account number (9 to 18 digits)."
        } else {
            null
        }
        val confirmErr = if (accErr == null && confirmAccount != account) {
            "The account numbers do not match."
        } else {
            null
        }
        val ifscErr = when {
            !IFSC_REGEX.matches(ifsc) -> "Enter the 11-character IFSC."
            ifscNotFound -> "IFSC not found."
            ifscLookup == null || ifscLookup.ifsc != ifsc -> "Verify the IFSC before continuing."
            else -> null
        }
        return BeneficiaryFieldErrors(
            name = nameErr,
            accountNumber = accErr,
            confirmAccountNumber = confirmErr,
            ifsc = ifscErr,
        )
    }

    fun aadhaarError(aadhaar: String): String? {
        if (!AADHAAR_REGEX.matches(aadhaar)) return "Enter a 12-digit Aadhaar number."
        if (!verhoeffValid(aadhaar)) return "Enter a valid Aadhaar number."
        return null
    }

    fun buildTransferQuoteRequest(
        senderMobile: String,
        amountPaise: Long,
        mode: DmtMode,
    ): JsonObject = buildJsonObject {
        put("kind", "transfer")
        put("senderMobile", senderMobile)
        put("amount", amountPaise)
        put("mode", mode.apiValue)
    }

    fun buildVerifyQuoteRequest(senderMobile: String): JsonObject = buildJsonObject {
        put("kind", "verify")
        put("senderMobile", senderMobile)
    }

    fun buildTransferTransactionDetails(
        senderMobile: String,
        beneficiaryId: String,
        mode: DmtMode,
        quoteRef: String,
    ): JsonObject = buildJsonObject {
        put("kind", "transfer")
        put("senderMobile", senderMobile)
        put("beneficiaryId", beneficiaryId)
        put("mode", mode.apiValue)
        put("quoteRef", quoteRef)
    }

    fun buildVerifyDraftTransactionDetails(
        senderMobile: String,
        name: String,
        accountNumber: String,
        ifsc: String,
    ): JsonObject = buildJsonObject {
        put("kind", "verify")
        put("senderMobile", senderMobile)
        put(
            "account",
            buildJsonObject {
                put("name", name)
                put("accountNumber", accountNumber)
                put("ifsc", ifsc)
            },
        )
    }

    fun buildVerifyExistingTransactionDetails(
        senderMobile: String,
        beneficiaryId: String,
    ): JsonObject = buildJsonObject {
        put("kind", "verify")
        put("senderMobile", senderMobile)
        put("beneficiaryId", beneficiaryId)
    }

    fun sameName(a: String, b: String): Boolean {
        val normA = a.trim().replace(Regex("\\s+"), " ").lowercase(Locale.ROOT)
        val normB = b.trim().replace(Regex("\\s+"), " ").lowercase(Locale.ROOT)
        return normA == normB
    }
}

fun maskedNumber(value: String): String {
    val digits = value.filter { it.isDigit() }
    val lastFour = digits.takeLast(4)
    return if (lastFour.length == 4) "••••$lastFour" else "••••"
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

private val istZone: ZoneId = ZoneId.of("Asia/Kolkata")
private val istDateTimeFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("d MMM yyyy, h:mm a", Locale("en", "IN")).withZone(istZone)
private val istDateOnlyFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("yyyy-MM-dd", Locale.ROOT).withZone(istZone)

fun formatIstDateTime(iso: String): String = try {
    val normalized = if (iso.endsWith("Z") || Regex("[+-]\\d{2}:\\d{2}$").containsMatchIn(iso)) {
        iso
    } else {
        "${iso}Z"
    }
    istDateTimeFormatter.format(Instant.parse(normalized))
} catch (_: Exception) {
    iso
}

fun istTodayDate(nowMillis: Long = System.currentTimeMillis()): String =
    istDateOnlyFormatter.format(Instant.ofEpochMilli(nowMillis))

fun encodeQuery(vararg pairs: Pair<String, String?>): String =
    pairs.mapNotNull { (k, v) ->
        if (v.isNullOrBlank()) null
        else "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
    }.joinToString("&")
