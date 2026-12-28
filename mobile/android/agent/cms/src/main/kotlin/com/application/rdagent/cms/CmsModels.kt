package com.application.rdagent.cms

import com.application.rdagent.common.api.generated.AppFetchCmsReferenceRequest
import com.application.rdagent.common.api.generated.AppFetchCmsReferenceResponse
import com.application.rdagent.common.api.generated.AppFindCmsDepositionResponseDeposition
import com.application.rdagent.common.api.generated.AppFindCmsDepositionResponseDepositionChallenge
import com.application.rdagent.common.api.generated.AppFindCmsDepositionResponseDepositionStatus
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponseChallenge
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponseStatus
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppInitiateCmsDepositionRequest
import com.application.rdagent.common.api.generated.AppInitiateCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppInitiateCmsDepositionResponseChallenge
import com.application.rdagent.common.api.generated.AppInitiateCmsDepositionResponseStatus
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItemFormat
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppLookupCmsEmployeeResponse
import com.application.rdagent.common.api.generated.AppPayCmsRequest
import com.application.rdagent.common.api.generated.AppPayCmsResponse
import com.application.rdagent.common.api.generated.AppPayCmsResponseStatus
import com.application.rdagent.common.api.generated.AppQuoteCmsDepositionRequest
import com.application.rdagent.common.api.generated.AppQuoteCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppQuoteCmsPaymentRequest
import com.application.rdagent.common.api.generated.AppQuoteCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppResendCmsDepositionOtpResponse
import com.application.rdagent.common.api.generated.AppResendCmsDepositionOtpResponseChallenge
import com.application.rdagent.common.api.generated.AppResendCmsDepositionOtpResponseStatus
import com.application.rdagent.common.api.generated.AppVerifyCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppVerifyCmsDepositionResponseChallenge
import com.application.rdagent.common.api.generated.AppVerifyCmsDepositionResponseStatus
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
import java.time.LocalDate
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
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

enum class CmsTab {
    COLLECTION,
    CASH_PICKUP,
    TODAY,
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

/** Report periods, matching the web (packages/history/src/dates.ts). */
enum class CmsReportRange(val id: String) {
    TODAY("today"),
    YESTERDAY("yesterday"),
    LAST_7_DAYS("last7"),
    THIS_MONTH("this-month"),
    ;

    /** Inclusive `from` to `to` ISO dates for an IST `today`. */
    fun dates(today: String): Pair<String, String> {
        val day = LocalDate.parse(today)
        return when (this) {
            TODAY -> today to today
            YESTERDAY -> day.minusDays(1).toString().let { it to it }
            LAST_7_DAYS -> day.minusDays(6).toString() to today
            THIS_MONTH -> day.withDayOfMonth(1).toString() to today
        }
    }
}

data class CmsUiState(
    val activeTab: CmsTab = CmsTab.COLLECTION,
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
    val reportRange: CmsReportRange = CmsReportRange.TODAY,
    val reportsFrom: String = "",
    val reportsTo: String = "",
    val todayItems: List<AppListCmsPaymentsResponseItemsItem> = emptyList(),
    val todayNextCursor: String? = null,
    val todayLoading: Boolean = false,
    val todayError: String? = null,
    // Cash pickup state
    val pickupCode: String = "",
    val pickupCodeError: String? = null,
    val pickupLookingUp: Boolean = false,
    val pickupEmployee: AppLookupCmsEmployeeResponse? = null,
    val pickupAmount: String = "",
    val pickupAmountError: String? = null,
    val pickupQuoting: Boolean = false,
    val pickupQuote: AppQuoteCmsDepositionResponse? = null,
    val pickupDeposition: AppGetCmsDepositionResponse? = null,
    val pickupOtp: String = "",
    val pickupOtpError: String? = null,
    val pickupVerifying: Boolean = false,
    val pickupResending: Boolean = false,
    val pickupPendingKey: String? = null,
    val pickupCheckingPending: Boolean = false,
)

sealed interface CmsNavEvent {
    data object OpenAmount : CmsNavEvent
    data object OpenConfirm : CmsNavEvent
    data object OpenPending : CmsNavEvent
    data object OpenReceipt : CmsNavEvent
    /** An old payment opened from a list: Back returns to that list. */
    data object OpenHistoryReceipt : CmsNavEvent
    data object SessionExpired : CmsNavEvent
}

object CmsValidation {
    private val DIGITS_REGEX = Regex("^\\d+$")
    private val ALPHANUMERIC_REGEX = Regex("^[a-z0-9]+$", RegexOption.IGNORE_CASE)
    private val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
    private val AMOUNT_REGEX = Regex("^\\d{1,7}(\\.\\d{1,2})?$")

    fun fieldError(
        field: AppListCmsBillersResponseItemsItemFieldsItem,
        rawValue: String,
        strings: CmsMessageSet = CmsStrings.en,
    ): String? {
        val value = rawValue.trim()
        if (value.isEmpty()) return if (field.required) strings.fieldRequiredError else null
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
            AppListCmsBillersResponseItemsItemFieldsItemFormat.DIGITS -> strings.formatDigits
            AppListCmsBillersResponseItemsItemFieldsItemFormat.ALPHANUMERIC -> strings.formatLettersOrDigits
            AppListCmsBillersResponseItemsItemFieldsItemFormat.MOBILE -> strings.formatMobile
        }
        return strings.fieldFormatError(lengthLabel, formatLabel)
    }

    fun parsePickupRupees(input: String): Long? {
        val trimmed = input.trim()
        if (!Regex("^\\d{1,8}$").matches(trimmed)) return null
        val rupees = trimmed.toLongOrNull() ?: return null
        return if (rupees in 1L..99_999_999L) rupees else null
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

internal fun AppListCmsPaymentsResponseItemsItem.toReportRow(lang: String = "en"): ReportRow {
    val s = CmsStrings.forLang(lang)
    return ReportRow(
        id = id,
        title = if (kind == "cash_pickup") s.cashPickupTitle else billerName,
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
}

internal fun AppGetCmsDepositionResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = CmsStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
        title = agentStrings.receiptNeutralTitle,
        status = when (status) {
            AppGetCmsDepositionResponseStatus.SUCCESS -> ReceiptStatus.SUCCESS
            AppGetCmsDepositionResponseStatus.PENDING -> ReceiptStatus.PENDING
            AppGetCmsDepositionResponseStatus.FAILED -> ReceiptStatus.FAILED
        },
        amountPaise = total,
        rows = listOfNotNull(
            ReceiptRow("service", agentStrings.receiptServiceLabel, s.cashPickupTitle),
            ReceiptRow("employee", s.employeeNameLabel, billerName),
            ReceiptRow("reference", s.employeeIdLabel, reference),
            ReceiptRow("amount", s.pickupAmountLabel, formatRupees(amount)),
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

internal fun AppInitiateCmsDepositionResponse.toDeposition(): AppGetCmsDepositionResponse =
    AppGetCmsDepositionResponse(
        billerId = billerId,
        billerName = billerName,
        reference = reference,
        id = id,
        kind = kind,
        amount = amount,
        fee = fee,
        total = total,
        status = when (status) {
            AppInitiateCmsDepositionResponseStatus.PENDING -> AppGetCmsDepositionResponseStatus.PENDING
            AppInitiateCmsDepositionResponseStatus.SUCCESS -> AppGetCmsDepositionResponseStatus.SUCCESS
            AppInitiateCmsDepositionResponseStatus.FAILED -> AppGetCmsDepositionResponseStatus.FAILED
        },
        reason = reason,
        providerRef = providerRef,
        createdAt = createdAt,
        completedAt = completedAt,
        challenge = challenge?.toDepositionChallenge(),
        message = message,
    )

internal fun AppInitiateCmsDepositionResponseChallenge.toDepositionChallenge(): AppGetCmsDepositionResponseChallenge =
    AppGetCmsDepositionResponseChallenge(
        challengeId = challengeId,
        attemptsLeft = attemptsLeft,
        resendsLeft = resendsLeft,
        resendAt = resendAt,
        expiresAt = expiresAt,
    )

internal fun AppVerifyCmsDepositionResponse.toDeposition(): AppGetCmsDepositionResponse =
    AppGetCmsDepositionResponse(
        billerId = billerId,
        billerName = billerName,
        reference = reference,
        id = id,
        kind = kind,
        amount = amount,
        fee = fee,
        total = total,
        status = when (status) {
            AppVerifyCmsDepositionResponseStatus.PENDING -> AppGetCmsDepositionResponseStatus.PENDING
            AppVerifyCmsDepositionResponseStatus.SUCCESS -> AppGetCmsDepositionResponseStatus.SUCCESS
            AppVerifyCmsDepositionResponseStatus.FAILED -> AppGetCmsDepositionResponseStatus.FAILED
        },
        reason = reason,
        providerRef = providerRef,
        createdAt = createdAt,
        completedAt = completedAt,
        challenge = challenge?.toDepositionChallenge(),
        message = message,
    )

internal fun AppVerifyCmsDepositionResponseChallenge.toDepositionChallenge(): AppGetCmsDepositionResponseChallenge =
    AppGetCmsDepositionResponseChallenge(
        challengeId = challengeId,
        attemptsLeft = attemptsLeft,
        resendsLeft = resendsLeft,
        resendAt = resendAt,
        expiresAt = expiresAt,
    )

internal fun AppResendCmsDepositionOtpResponse.toDeposition(): AppGetCmsDepositionResponse =
    AppGetCmsDepositionResponse(
        billerId = billerId,
        billerName = billerName,
        reference = reference,
        id = id,
        kind = kind,
        amount = amount,
        fee = fee,
        total = total,
        status = when (status) {
            AppResendCmsDepositionOtpResponseStatus.PENDING -> AppGetCmsDepositionResponseStatus.PENDING
            AppResendCmsDepositionOtpResponseStatus.SUCCESS -> AppGetCmsDepositionResponseStatus.SUCCESS
            AppResendCmsDepositionOtpResponseStatus.FAILED -> AppGetCmsDepositionResponseStatus.FAILED
        },
        reason = reason,
        providerRef = providerRef,
        createdAt = createdAt,
        completedAt = completedAt,
        challenge = challenge?.toDepositionChallenge(),
        message = message,
    )

internal fun AppResendCmsDepositionOtpResponseChallenge.toDepositionChallenge(): AppGetCmsDepositionResponseChallenge =
    AppGetCmsDepositionResponseChallenge(
        challengeId = challengeId,
        attemptsLeft = attemptsLeft,
        resendsLeft = resendsLeft,
        resendAt = resendAt,
        expiresAt = expiresAt,
    )

internal fun AppFindCmsDepositionResponseDeposition.toDeposition(): AppGetCmsDepositionResponse =
    AppGetCmsDepositionResponse(
        billerId = billerId,
        billerName = billerName,
        reference = reference,
        id = id,
        kind = kind,
        amount = amount,
        fee = fee,
        total = total,
        status = when (status) {
            AppFindCmsDepositionResponseDepositionStatus.PENDING -> AppGetCmsDepositionResponseStatus.PENDING
            AppFindCmsDepositionResponseDepositionStatus.SUCCESS -> AppGetCmsDepositionResponseStatus.SUCCESS
            AppFindCmsDepositionResponseDepositionStatus.FAILED -> AppGetCmsDepositionResponseStatus.FAILED
        },
        reason = reason,
        providerRef = providerRef,
        createdAt = createdAt,
        completedAt = completedAt,
        challenge = challenge?.toDepositionChallenge(),
        message = message,
    )

internal fun AppFindCmsDepositionResponseDepositionChallenge.toDepositionChallenge(): AppGetCmsDepositionResponseChallenge =
    AppGetCmsDepositionResponseChallenge(
        challengeId = challengeId,
        attemptsLeft = attemptsLeft,
        resendsLeft = resendsLeft,
        resendAt = resendAt,
        expiresAt = expiresAt,
    )

@Serializable(with = CmsDepositionSubmitResponseSerializer::class)
sealed interface CmsDepositionSubmitResponse {
    data class Confirmed(val deposition: AppInitiateCmsDepositionResponse) : CmsDepositionSubmitResponse

    @Serializable
    data class AcceptedPending(
        val message: String,
        val requestId: String? = null,
    ) : CmsDepositionSubmitResponse
}

object CmsDepositionSubmitResponseSerializer : KSerializer<CmsDepositionSubmitResponse> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("CmsDepositionSubmitResponse")

    override fun serialize(encoder: Encoder, value: CmsDepositionSubmitResponse) {
        when (value) {
            is CmsDepositionSubmitResponse.Confirmed ->
                encoder.encodeSerializableValue(AppInitiateCmsDepositionResponse.serializer(), value.deposition)
            is CmsDepositionSubmitResponse.AcceptedPending ->
                encoder.encodeSerializableValue(CmsDepositionSubmitResponse.AcceptedPending.serializer(), value)
        }
    }

    override fun deserialize(decoder: Decoder): CmsDepositionSubmitResponse {
        val jsonDecoder = decoder as JsonDecoder
        val element = jsonDecoder.decodeJsonElement()
        val json = jsonDecoder.json
        return if ("id" in element.jsonObject) {
            CmsDepositionSubmitResponse.Confirmed(
                json.decodeFromJsonElement(AppInitiateCmsDepositionResponse.serializer(), element),
            )
        } else {
            json.decodeFromJsonElement(CmsDepositionSubmitResponse.AcceptedPending.serializer(), element)
        }
    }
}

@Serializable(with = CmsDepositionVerifyResponseSerializer::class)
sealed interface CmsDepositionVerifyResponse {
    data class Confirmed(val deposition: AppVerifyCmsDepositionResponse) : CmsDepositionVerifyResponse

    @Serializable
    data class AcceptedPending(
        val message: String,
        val requestId: String? = null,
    ) : CmsDepositionVerifyResponse
}

object CmsDepositionVerifyResponseSerializer : KSerializer<CmsDepositionVerifyResponse> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("CmsDepositionVerifyResponse")

    override fun serialize(encoder: Encoder, value: CmsDepositionVerifyResponse) {
        when (value) {
            is CmsDepositionVerifyResponse.Confirmed ->
                encoder.encodeSerializableValue(AppVerifyCmsDepositionResponse.serializer(), value.deposition)
            is CmsDepositionVerifyResponse.AcceptedPending ->
                encoder.encodeSerializableValue(CmsDepositionVerifyResponse.AcceptedPending.serializer(), value)
        }
    }

    override fun deserialize(decoder: Decoder): CmsDepositionVerifyResponse {
        val jsonDecoder = decoder as JsonDecoder
        val element = jsonDecoder.decodeJsonElement()
        val json = jsonDecoder.json
        return if ("id" in element.jsonObject) {
            CmsDepositionVerifyResponse.Confirmed(
                json.decodeFromJsonElement(AppVerifyCmsDepositionResponse.serializer(), element),
            )
        } else {
            json.decodeFromJsonElement(CmsDepositionVerifyResponse.AcceptedPending.serializer(), element)
        }
    }
}

internal fun parseIsoMillis(iso: String?): Long =
    iso?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: System.currentTimeMillis()
