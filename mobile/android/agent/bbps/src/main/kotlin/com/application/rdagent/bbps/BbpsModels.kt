package com.application.rdagent.bbps

import com.application.rdagent.common.api.generated.AppFetchBbpsBillResponse
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemAmountRule
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemParamsItem
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import java.net.URLEncoder
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

object BbpsRoutes {
    const val HOME = "bbps/home"
    const val BILLERS_ARG_CATEGORY = "category"
    const val BILLERS_PATTERN = "bbps/billers/{$BILLERS_ARG_CATEGORY}"
    const val PAY_ARG_BILLER_ID = "billerId"
    const val PAY_PATTERN = "bbps/pay/{$PAY_ARG_BILLER_ID}"
    const val PAYER = "bbps/payer"
    const val CONFIRM = "bbps/confirm"
    const val PENDING = "bbps/pending"
    const val RECEIPT_ARG_TXN_ID = "txnId"
    const val RECEIPT_PATTERN = "bbps/receipt/{$RECEIPT_ARG_TXN_ID}"
    const val COMPLAINTS = "bbps/complaints"

    fun billers(category: String): String =
        "bbps/billers/${URLEncoder.encode(category, "UTF-8").replace("+", "%20")}"

    fun pay(billerId: String): String =
        "bbps/pay/${URLEncoder.encode(billerId, "UTF-8").replace("+", "%20")}"

    fun receipt(txnId: String): String =
        "bbps/receipt/${URLEncoder.encode(txnId, "UTF-8").replace("+", "%20")}"
}

enum class BbpsHomeTab {
    PAY,
    TODAY,
    COMPLAINTS,
}

enum class BbpsConsentStatus {
    UNKNOWN,
    PENDING,
    ACCEPTED,
}

data class ComplaintFieldErrors(
    val disposition: String? = null,
    val description: String? = null,
) {
    val hasErrors: Boolean
        get() = disposition != null || description != null
}

data class PayerFormValues(
    val mobile: String = "",
    val name: String = "",
    val dob: String = "",
    val gender: String = "",
    val line1: String = "",
    val pinCode: String = "",
    val postOffice: String = "",
    val documentType: String = "",
    val documentNumber: String = "",
)

data class PayerFieldErrors(
    val mobile: String? = null,
    val name: String? = null,
    val dob: String? = null,
    val gender: String? = null,
    val line1: String? = null,
    val pinCode: String? = null,
    val postOffice: String? = null,
    val documentType: String? = null,
    val documentNumber: String? = null,
) {
    val hasErrors: Boolean
        get() = listOf(mobile, name, dob, gender, line1, pinCode, postOffice, documentType, documentNumber)
            .any { it != null }
}

data class PreparedBbpsPayment(
    val billAmountPaise: Long,
    val totalAmountPaise: Long,
    val feePaise: Long,
    val details: JsonObject,
)

object BbpsValidation {
    const val MAX_TRANSACTION_PAISE = 100_000_000L // ₹10,00,000
    private val RUPEES_REGEX = Regex("^\\d+(\\.\\d{1,2})?$")
    private val MOBILE_REGEX = Regex("^[6-9][0-9]{9}$")
    private val NAME_REGEX = Regex("^[A-Za-z][A-Za-z .'-]{1,79}$")
    private val ADDRESS_REGEX = Regex("^[A-Za-z0-9 .,'()/#&-]{3,100}$")
    val PIN_REGEX = Regex("^[1-9][0-9]{5}$")
    private val PAN_REGEX = Regex("^[A-Z]{5}[0-9]{4}[A-Z]$")
    private val DOC_REGEX = Regex("^[A-Z0-9][A-Z0-9-]{4,19}$")

    val genders = listOf("female" to "Female", "male" to "Male", "other" to "Other")
    val documentTypes = listOf(
        "pan" to "PAN",
        "passport" to "Passport",
        "voter_id" to "Voter ID",
        "driving_licence" to "Driving licence",
    )

    fun amountRuleLabel(rule: AppListBbpsBillersResponseItemsItemAmountRule): String = when (rule) {
        AppListBbpsBillersResponseItemsItemAmountRule.EXACT -> "Exact amount"
        AppListBbpsBillersResponseItemsItemAmountRule.PARTIAL -> "Partial payment allowed"
        AppListBbpsBillersResponseItemsItemAmountRule.ANY -> "Any amount"
    }

    fun validParam(param: AppListBbpsBillersResponseItemsItemParamsItem, input: String): Boolean {
        val value = input.trim()
        if (value.isEmpty()) return !param.required
        val opts = param.options
        if (!opts.isNullOrEmpty()) {
            return opts.any { it.key == value }
        }
        if (value.length > param.maxLength) return false
        return try {
            Regex("^(?:${param.regex})$").matches(value)
        } catch (_: Exception) {
            true
        }
    }

    fun validateComplaint(
        disposition: String,
        description: String,
        strings: BbpsMessageSet = BbpsStrings.en,
    ): ComplaintFieldErrors {
        val dispErr = if (disposition.isBlank()) strings.complaintTypeRequired else null
        val trimmed = description.trim()
        val descErr = when {
            trimmed.isEmpty() -> strings.complaintDescriptionRequired
            trimmed.length < 5 -> strings.complaintDescriptionMinLength
            else -> null
        }
        return ComplaintFieldErrors(disposition = dispErr, description = descErr)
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

    fun formatPaiseAsInput(paise: Long): String {
        val whole = paise / 100L
        val frac = (paise % 100L).toInt().toString().padStart(2, '0')
        return "$whole.$frac"
    }

    private fun bounds(
        rule: AppListBbpsBillersResponseItemsItemAmountRule,
        bill: AppFetchBbpsBillResponse,
    ): Pair<Long, Long> {
        val maxCap = minOf(MAX_TRANSACTION_PAISE, bill.maxAmount ?: MAX_TRANSACTION_PAISE)
        val min = bill.minAmount ?: 1L
        val max = if (rule == AppListBbpsBillersResponseItemsItemAmountRule.PARTIAL) {
            minOf(bill.amount, maxCap)
        } else {
            maxCap
        }
        return min to max
    }

    fun amountHint(
        rule: AppListBbpsBillersResponseItemsItemAmountRule,
        bill: AppFetchBbpsBillResponse?,
    ): String? {
        if (bill == null) return null
        if (rule == AppListBbpsBillersResponseItemsItemAmountRule.EXACT) {
            return "Pay the exact bill amount."
        }
        if (rule == AppListBbpsBillersResponseItemsItemAmountRule.ANY &&
            bill.minAmount == null &&
            bill.maxAmount == null
        ) {
            return null
        }
        val (min, max) = bounds(rule, bill)
        return "Enter an amount from ${formatRupees(min)} to ${formatRupees(max)}."
    }

    fun isExpired(expiresAtIso: String, nowEpochMs: Long = System.currentTimeMillis()): Boolean = try {
        Instant.parse(expiresAtIso).toEpochMilli() <= nowEpochMs
    } catch (_: Exception) {
        false
    }

    fun paymentAmount(
        biller: AppListBbpsBillersResponseItemsItem,
        input: String,
        bill: AppFetchBbpsBillResponse?,
        nowEpochMs: Long = System.currentTimeMillis(),
    ): Pair<Long?, String?> {
        if (biller.fetchRequired && (bill == null || isExpired(bill.expiresAt, nowEpochMs))) {
            return null to "Fetch the current bill before paying."
        }
        val paise = parseRupeesToPaise(input)
            ?: return null to "Enter an amount from ₹0.01 to ₹10,00,000 with up to two decimal places."
        if (bill != null) {
            val (min, max) = bounds(biller.amountRule, bill)
            val allowed = if (biller.amountRule == AppListBbpsBillersResponseItemsItemAmountRule.EXACT) {
                paise == bill.amount
            } else {
                paise in min..max
            }
            if (!allowed) return null to amountHint(biller.amountRule, bill)
        }
        return paise to null
    }

    fun validatePayer(
        values: PayerFormValues,
        availableOffices: List<String>,
        todayIso: String = LocalDate.now(ZoneId.of("UTC")).toString(),
    ): PayerFieldErrors {
        val mobileErr = when {
            values.mobile.isBlank() -> "Enter payer mobile number."
            !MOBILE_REGEX.matches(values.mobile.trim()) -> "Enter a valid 10-digit mobile number."
            else -> null
        }
        val nameErr = when {
            values.name.isBlank() -> "Enter payer name."
            !NAME_REGEX.matches(values.name.trim()) -> "Enter the payer name in English."
            else -> null
        }
        val dobErr = when {
            values.dob.isBlank() -> "Enter date of birth."
            values.dob >= todayIso -> "Enter a date before today."
            else -> null
        }
        val genderErr = if (values.gender !in setOf("female", "male", "other")) {
            "Enter gender."
        } else {
            null
        }
        val line1Err = when {
            values.line1.isBlank() -> "Enter address."
            !ADDRESS_REGEX.matches(values.line1.trim()) -> "Enter the address in English."
            else -> null
        }
        val pinErr = when {
            values.pinCode.isBlank() -> "Enter pincode."
            !PIN_REGEX.matches(values.pinCode.trim()) -> "Enter a valid six-digit pincode."
            availableOffices.isEmpty() -> "Check the pincode."
            else -> null
        }
        val poErr = if (availableOffices.isNotEmpty() && values.postOffice !in availableOffices) {
            "Choose a post office."
        } else {
            null
        }
        val docTypeErr = if (values.documentType !in documentTypes.map { it.first }) {
            "Enter ID document type."
        } else {
            null
        }
        val normalizedDoc = values.documentNumber.trim().uppercase(Locale.ROOT)
        val docNumErr = when {
            normalizedDoc.isBlank() -> "Enter ID document number."
            values.documentType == "pan" && !PAN_REGEX.matches(normalizedDoc) ->
                "Enter a valid ID document number."
            values.documentType != "pan" && !DOC_REGEX.matches(normalizedDoc) ->
                "Enter a valid ID document number."
            else -> null
        }
        return PayerFieldErrors(
            mobile = mobileErr,
            name = nameErr,
            dob = dobErr,
            gender = genderErr,
            line1 = line1Err,
            pinCode = pinErr,
            postOffice = poErr,
            documentType = docTypeErr,
            documentNumber = docNumErr,
        )
    }

    /**
     * Builds the `details` JSON matching `bbpsDetailsSchema` in
     * `bff/src/core/contract/schemas.ts` and `apps/bbps/src/PaymentForm.tsx`.
     */
    fun buildBbpsDetailsJson(
        billerId: String,
        params: Map<String, String>,
        fetchRef: String? = null,
        quoteRef: String? = null,
        payer: PayerFormValues? = null,
    ): JsonObject = buildJsonObject {
        put("billerId", billerId)
        put(
            "params",
            buildJsonObject {
                params.forEach { (k, v) ->
                    val trimmed = v.trim()
                    if (trimmed.isNotEmpty()) put(k, trimmed)
                }
            },
        )
        if (!fetchRef.isNullOrBlank()) put("fetchRef", fetchRef)
        if (!quoteRef.isNullOrBlank()) put("quoteRef", quoteRef)
        if (payer != null) {
            put(
                "payer",
                buildJsonObject {
                    put("mobile", payer.mobile.trim())
                    put("name", payer.name.trim())
                    put("dob", payer.dob.trim())
                    put("gender", payer.gender)
                    put(
                        "address",
                        buildJsonObject {
                            put("line1", payer.line1.trim())
                            put("pinCode", payer.pinCode.trim())
                            put("postOffice", payer.postOffice)
                        },
                    )
                    put("documentType", payer.documentType)
                    put("documentNumber", payer.documentNumber.trim().uppercase(Locale.ROOT))
                },
            )
        }
    }
}

private val istZone: ZoneId = ZoneId.of("Asia/Kolkata")
private val istDateFormatter: DateTimeFormatter =
    DateTimeFormatter.ofPattern("d MMM yyyy", Locale("en", "IN")).withZone(istZone)

fun formatIstDate(isoDate: String): String = try {
    val date = LocalDate.parse(isoDate)
    istDateFormatter.format(date.atStartOfDay(istZone).toInstant())
} catch (_: Exception) {
    isoDate
}

fun encodeQuery(vararg pairs: Pair<String, String?>): String =
    pairs.mapNotNull { (k, v) ->
        if (v.isNullOrBlank()) null
        else "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
    }.joinToString("&")
