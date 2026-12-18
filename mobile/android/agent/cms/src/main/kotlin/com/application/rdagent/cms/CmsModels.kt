package com.application.rdagent.cms

import com.application.rdagent.common.api.generated.AppFetchCmsReferenceRequest
import com.application.rdagent.common.api.generated.AppFetchCmsReferenceResponse
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItemFormat
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppPayCmsRequest
import com.application.rdagent.common.api.generated.AppPayCmsResponse
import com.application.rdagent.common.api.generated.AppPayCmsResponseStatus
import com.application.rdagent.common.api.generated.AppQuoteCmsPaymentRequest
import com.application.rdagent.common.api.generated.AppQuoteCmsPaymentResponse
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.ReceiptAudience
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportRow
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import java.time.Instant
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

object CmsRoutes {
    const val HOME = "cms/home"
    const val AMOUNT = "cms/amount"
    const val CONFIRM = "cms/confirm"
    const val PENDING = "cms/pending"
    const val RECEIPT = "cms/receipt"
    const val REPORTS = "cms/reports"
}

sealed interface CmsAmountRule {
    data class Fixed(val amountPaise: Long) : CmsAmountRule
    data class Range(val minPaise: Long, val maxPaise: Long) : CmsAmountRule
}

data class CmsOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class CmsPendingState(
    val paymentId: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
)

data class CmsUiState(
    val billers: List<AppListCmsBillersResponseItemsItem> = emptyList(),
    val billersLoading: Boolean = false,
    val billersError: String? = null,
    val selectedBiller: AppListCmsBillersResponseItemsItem? = null,
    val billerError: String? = null,
    val fieldValues: Map<String, String> = emptyMap(),
    val fieldErrors: Map<String, String> = emptyMap(),
    val fetchingReference: Boolean = false,
    val reference: AppFetchCmsReferenceResponse? = null,
    val amountRule: CmsAmountRule? = null,
    val amountInput: String = "",
    val amountError: String? = null,
    val quoting: Boolean = false,
    val quote: AppQuoteCmsPaymentResponse? = null,
    val submitting: Boolean = false,
    val outcomeDialog: CmsOutcomeDialogState? = null,
    val pending: CmsPendingState? = null,
    val receipt: ReceiptModel? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    val reports: List<ReportRow> = emptyList(),
    val reportsNextCursor: String? = null,
    val reportsLoading: Boolean = false,
    val reportsError: String? = null,
    val reportStatusFilter: String? = null,
)

sealed interface CmsNavEvent {
    data object OpenAmount : CmsNavEvent
    data object OpenConfirm : CmsNavEvent
    data object OpenPending : CmsNavEvent
    data object OpenReceipt : CmsNavEvent
    data object SessionExpired : CmsNavEvent
}

object CmsValidation {
    private val DIGITS_REGEX = Regex("^\\d+$")
    private val ALPHANUMERIC_REGEX = Regex("^[a-z0-9]+$", RegexOption.IGNORE_CASE)
    private val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
    private val AMOUNT_REGEX = Regex("^\\d{1,7}(\\.\\d{1,2})?$")

    fun fieldError(field: AppListCmsBillersResponseItemsItemFieldsItem, rawValue: String): String? {
        val value = rawValue.trim()
        if (value.isEmpty()) return if (field.required) "This field is required." else null
        val formatRegex = when (field.format) {
            AppListCmsBillersResponseItemsItemFieldsItemFormat.DIGITS -> DIGITS_REGEX
            AppListCmsBillersResponseItemsItemFieldsItemFormat.ALPHANUMERIC -> ALPHANUMERIC_REGEX
            AppListCmsBillersResponseItemsItemFieldsItemFormat.MOBILE -> MOBILE_REGEX
        }
        if (value.length in field.minLength..field.maxLength && formatRegex.matches(value)) {
            return null
        }
        val lengthLabel = if (field.minLength == field.maxLength) {
            field.minLength.toString()
        } else {
            "${field.minLength}–${field.maxLength}"
        }
        val formatLabel = when (field.format) {
            AppListCmsBillersResponseItemsItemFieldsItemFormat.DIGITS -> "digits"
            AppListCmsBillersResponseItemsItemFieldsItemFormat.ALPHANUMERIC -> "letters or digits"
            AppListCmsBillersResponseItemsItemFieldsItemFormat.MOBILE -> "digits, starting with 6–9"
        }
        return "Enter $lengthLabel $formatLabel."
    }

    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!AMOUNT_REGEX.matches(trimmed)) return null
        return try {
            BigDecimal(trimmed).movePointRight(2).longValueExact()
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun formatPaiseAsInput(paise: Long): String {
        val whole = paise / 100L
        val frac = (paise % 100L).toInt().toString().padStart(2, '0')
        return "$whole.$frac"
    }

    fun parseAmountRule(element: JsonElement): CmsAmountRule? {
        val obj = element as? JsonObject ?: return null
        return when (obj["kind"]?.jsonPrimitive?.content) {
            "fixed" -> obj["amount"]?.jsonPrimitive?.longOrNull?.let { CmsAmountRule.Fixed(it) }
            "range" -> {
                val min = obj["minAmount"]?.jsonPrimitive?.longOrNull ?: return null
                val max = obj["maxAmount"]?.jsonPrimitive?.longOrNull ?: return null
                CmsAmountRule.Range(min, max)
            }
            else -> null
        }
    }
}

object CmsRequestBuilders {
    fun buildFetchRequest(
        billerId: String,
        fields: List<AppListCmsBillersResponseItemsItemFieldsItem>,
        values: Map<String, String>,
    ): AppFetchCmsReferenceRequest {
        val fieldsJson = buildJsonObject {
            fields.forEach { field ->
                val trimmed = values[field.id]?.trim().orEmpty()
                if (trimmed.isNotEmpty()) {
                    put(field.id, JsonPrimitive(trimmed))
                }
            }
        }
        return AppFetchCmsReferenceRequest(billerId = billerId, fields = fieldsJson)
    }

    fun buildQuoteRequest(fetchRef: String, amountPaise: Long): AppQuoteCmsPaymentRequest =
        AppQuoteCmsPaymentRequest(fetchRef = fetchRef, amount = amountPaise)

    fun buildPayRequest(
        fetchRef: String,
        amountPaise: Long,
        expectedTotalPaise: Long,
        tpin: String,
    ): AppPayCmsRequest = AppPayCmsRequest(
        fetchRef = fetchRef,
        amount = amountPaise,
        expectedTotal = expectedTotalPaise,
        tpin = tpin,
    )
}

internal fun AppPayCmsResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = CmsStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = when (status) {
        AppPayCmsResponseStatus.SUCCESS -> ReceiptStatus.SUCCESS
        AppPayCmsResponseStatus.PENDING -> ReceiptStatus.PENDING
        AppPayCmsResponseStatus.FAILED -> ReceiptStatus.FAILED
    },
    amountPaise = total,
    rows = listOfNotNull(
        ReceiptRow("service", agentStrings.receiptServiceLabel, s.title),
        ReceiptRow("biller", s.billerLabel, billerName),
        ReceiptRow("reference", s.customerReferenceLabel, reference),
        ReceiptRow("amount", s.collectedAmountLabel, formatRupees(amount)),
        ReceiptRow("fee", s.serviceFeeLabel, formatRupees(fee)),
        ReceiptRow("total", s.totalWalletDebitLabel, formatRupees(total), audience = ReceiptAudience.Agent),
        ReceiptRow("payment_id", s.paymentIdLabel, id),
        providerRef?.let { ReceiptRow("provider_ref", s.providerReferenceLabel, it) },
    ),
    reference = providerRef ?: id,
    occurredAtMillis = parseIsoMillis(completedAt ?: createdAt),
    message = message,
)
}

internal fun AppGetCmsPaymentResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = CmsStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = when (status) {
        AppGetCmsPaymentResponseStatus.SUCCESS -> ReceiptStatus.SUCCESS
        AppGetCmsPaymentResponseStatus.PENDING -> ReceiptStatus.PENDING
        AppGetCmsPaymentResponseStatus.FAILED -> ReceiptStatus.FAILED
    },
    amountPaise = total,
    rows = listOfNotNull(
        ReceiptRow("service", agentStrings.receiptServiceLabel, s.title),
        ReceiptRow("biller", s.billerLabel, billerName),
        ReceiptRow("reference", s.customerReferenceLabel, reference),
        ReceiptRow("amount", s.collectedAmountLabel, formatRupees(amount)),
        ReceiptRow("fee", s.serviceFeeLabel, formatRupees(fee)),
        ReceiptRow("total", s.totalWalletDebitLabel, formatRupees(total), audience = ReceiptAudience.Agent),
        ReceiptRow("payment_id", s.paymentIdLabel, id),
        providerRef?.let { ReceiptRow("provider_ref", s.providerReferenceLabel, it) },
    ),
    reference = providerRef ?: id,
    occurredAtMillis = parseIsoMillis(completedAt ?: createdAt),
    message = message,
)
}

internal fun AppListCmsPaymentsResponseItemsItem.toReportRow(): ReportRow = ReportRow(
    id = id,
    title = billerName,
    subtitle = reference,
    amountPaise = total,
    status = when (status) {
        AppListCmsPaymentsResponseItemsItemStatus.SUCCESS -> ReceiptStatus.SUCCESS
        AppListCmsPaymentsResponseItemsItemStatus.PENDING -> ReceiptStatus.PENDING
        AppListCmsPaymentsResponseItemsItemStatus.FAILED -> ReceiptStatus.FAILED
    },
    occurredAtMillis = parseIsoMillis(createdAt),
    reference = providerRef ?: id,
)

internal fun parseIsoMillis(iso: String?): Long =
    iso?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: System.currentTimeMillis()
