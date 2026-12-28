package com.application.rdagent.network

import com.application.rdagent.common.api.generated.AppCreateNetworkReversalRequest
import com.application.rdagent.common.api.generated.AppCreateNetworkReversalResponse
import com.application.rdagent.common.api.generated.AppCreateNetworkReversalResponseDirection
import com.application.rdagent.common.api.generated.AppCreateNetworkReversalResponseKind
import com.application.rdagent.common.api.generated.AppCreateNetworkReversalResponseStatus
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppFindNetworkReversalResponseTransfer
import com.application.rdagent.common.api.generated.AppFindNetworkReversalResponseTransferDirection
import com.application.rdagent.common.api.generated.AppFindNetworkReversalResponseTransferKind
import com.application.rdagent.common.api.generated.AppFindNetworkReversalResponseTransferStatus
import com.application.rdagent.common.api.generated.AppGetNetworkReversalResponse
import com.application.rdagent.common.api.generated.AppGetNetworkReversalResponseDirection
import com.application.rdagent.common.api.generated.AppGetNetworkReversalResponseKind
import com.application.rdagent.common.api.generated.AppGetNetworkReversalResponseStatus
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseCounterparty
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseDirection
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseKind
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppListNetworkMembersRequest
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientRequest
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientResponseStatus
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferRequestKind
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

object NetworkRoutes {
    const val HOME = "network/home"
    const val CONFIRM = "network/confirm"
    const val PENDING = "network/pending"
    const val RECEIPT = "network/receipt/{transferId}"

    fun receipt(transferId: String): String = "network/receipt/$transferId"
}

enum class NetworkKind(val apiValue: String, val label: String) {
    CREDIT("credit", "Credit to network"),
    INTER_NETWORK("inter_network", "Inter-network"),
    REVERSAL("reversal", "Reversal"),
}

enum class NetworkDirectionFilter(val apiValue: String?, val label: String) {
    ALL(null, "All"),
    SENT("sent", "Sent"),
    RECEIVED("received", "Received"),
}

data class NetworkRecipient(
    val id: String,
    val name: String,
    val mobile: String,
)

data class NetworkFieldErrors(
    val recipient: String? = null,
    val amount: String? = null,
    val remarks: String? = null,
)

object NetworkValidation {
    val IDENTIFIER_REGEX = Regex(
        "^(?:[6-9]\\d{9}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$",
        RegexOption.IGNORE_CASE,
    )
    private val AMOUNT_REGEX = Regex("^\\d{1,7}(\\.\\d{1,2})?$")
    private val WHOLE_RUPEES_REGEX = Regex("^\\d{1,6}$")
    private val REVERSAL_REMARKS_REGEX = Regex("^[A-Za-z0-9 ]{0,30}$")
    private val IST_ZONE = ZoneId.of("Asia/Kolkata")
    private val IST_DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE

    fun parsePaise(input: String): Long? {
        val trimmed = input.trim()
        if (!AMOUNT_REGEX.matches(trimmed)) return null
        return try {
            BigDecimal(trimmed).movePointRight(2).longValueExact()
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun parseWholeRupeesPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!WHOLE_RUPEES_REGEX.matches(trimmed)) return null
        val rupees = trimmed.toLongOrNull() ?: return null
        val paise = rupees * 100L
        return if (paise in 100L..500_000L) paise else null
    }

    fun isValidReversalRemarks(input: String): Boolean = REVERSAL_REMARKS_REGEX.matches(input)

    fun istToday(nowMillis: Long = System.currentTimeMillis()): String =
        Instant.ofEpochMilli(nowMillis).atZone(IST_ZONE).toLocalDate().format(IST_DATE_FMT)

    fun parseIsoMillis(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return try {
            Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }

    fun memberStatusLabel(
        status: AppListNetworkMembersResponseItemsItemStatus,
        consented: Boolean,
        strings: NetworkMessageSet = NetworkStrings.en,
    ): String = when (status) {
        AppListNetworkMembersResponseItemsItemStatus.PENDING -> strings.memberPendingActivation
        AppListNetworkMembersResponseItemsItemStatus.INACTIVE -> strings.memberInactive
        AppListNetworkMembersResponseItemsItemStatus.ACTIVE ->
            if (consented) strings.consentAcceptedLabel else strings.consentRequiredLabel
    }

    fun recipientStatusLabel(
        status: AppLookupNetworkRecipientResponseStatus,
        consented: Boolean,
        strings: NetworkMessageSet = NetworkStrings.en,
    ): String = when (status) {
        AppLookupNetworkRecipientResponseStatus.PENDING -> strings.memberPendingActivation
        AppLookupNetworkRecipientResponseStatus.INACTIVE -> strings.memberInactive
        AppLookupNetworkRecipientResponseStatus.ACTIVE ->
            if (consented) strings.consentAcceptedLabel else strings.consentRequiredLabel
    }
}

/**
 * Pure request-body builders matching `apps/network/src/SendTransfer.tsx`.
 */
object NetworkRequests {
    fun membersSearchBody(
        search: String? = null,
        cursor: String? = null,
    ): AppListNetworkMembersRequest = AppListNetworkMembersRequest(
        search = search?.takeIf { it.isNotBlank() },
        cursor = cursor,
    )

    fun lookupRecipientBody(identifier: String): AppLookupNetworkRecipientRequest =
        AppLookupNetworkRecipientRequest(
            identifier = JsonPrimitive(identifier.trim()),
        )

    fun quoteBody(
        kind: NetworkKind,
        recipientId: String,
        amountPaise: Long,
    ): AppQuoteNetworkTransferRequest = AppQuoteNetworkTransferRequest(
        kind = when (kind) {
            NetworkKind.CREDIT -> AppQuoteNetworkTransferRequestKind.CREDIT
            NetworkKind.INTER_NETWORK -> AppQuoteNetworkTransferRequestKind.INTER_NETWORK
            NetworkKind.REVERSAL -> AppQuoteNetworkTransferRequestKind.REVERSAL
        },
        recipientId = recipientId,
        amount = amountPaise,
    )

    fun createTransferBody(
        quoteId: String,
        expectedTotal: Long,
        remarks: String,
        tpin: String,
    ): AppCreateNetworkTransferRequest = AppCreateNetworkTransferRequest(
        quoteId = quoteId,
        expectedTotal = expectedTotal,
        remarks = remarks.trim().ifEmpty { null },
        tpin = tpin,
    )

    fun createReversalBody(
        quoteId: String,
        expectedTotal: Long,
        remarks: String,
        tpin: String,
    ): AppCreateNetworkReversalRequest = AppCreateNetworkReversalRequest(
        quoteId = quoteId,
        expectedTotal = expectedTotal,
        remarks = remarks.trim().ifEmpty { null },
        tpin = tpin,
    )
}

@Serializable(with = NetworkReversalSubmitResponseSerializer::class)
sealed interface NetworkReversalSubmitResponse {
    data class Confirmed(val transfer: AppCreateNetworkReversalResponse) : NetworkReversalSubmitResponse

    @Serializable
    data class AcceptedPending(
        val message: String,
        val requestId: String? = null,
    ) : NetworkReversalSubmitResponse
}

object NetworkReversalSubmitResponseSerializer : KSerializer<NetworkReversalSubmitResponse> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("NetworkReversalSubmitResponse")

    override fun serialize(encoder: Encoder, value: NetworkReversalSubmitResponse) {
        when (value) {
            is NetworkReversalSubmitResponse.Confirmed ->
                encoder.encodeSerializableValue(AppCreateNetworkReversalResponse.serializer(), value.transfer)
            is NetworkReversalSubmitResponse.AcceptedPending ->
                encoder.encodeSerializableValue(NetworkReversalSubmitResponse.AcceptedPending.serializer(), value)
        }
    }

    override fun deserialize(decoder: Decoder): NetworkReversalSubmitResponse {
        val jsonDecoder = decoder as JsonDecoder
        val element = jsonDecoder.decodeJsonElement()
        val json = jsonDecoder.json
        return if ("id" in element.jsonObject) {
            NetworkReversalSubmitResponse.Confirmed(
                json.decodeFromJsonElement(AppCreateNetworkReversalResponse.serializer(), element),
            )
        } else {
            json.decodeFromJsonElement(NetworkReversalSubmitResponse.AcceptedPending.serializer(), element)
        }
    }
}

internal fun AppCreateNetworkReversalResponse.toGetTransferResponse(): AppGetNetworkTransferResponse =
    AppGetNetworkTransferResponse(
        id = id,
        kind = when (kind) {
            AppCreateNetworkReversalResponseKind.CREDIT -> AppGetNetworkTransferResponseKind.CREDIT
            AppCreateNetworkReversalResponseKind.INTER_NETWORK -> AppGetNetworkTransferResponseKind.INTER_NETWORK
            AppCreateNetworkReversalResponseKind.REVERSAL -> AppGetNetworkTransferResponseKind.REVERSAL
        },
        direction = when (direction) {
            AppCreateNetworkReversalResponseDirection.SENT -> AppGetNetworkTransferResponseDirection.SENT
            AppCreateNetworkReversalResponseDirection.RECEIVED -> AppGetNetworkTransferResponseDirection.RECEIVED
        },
        counterparty = AppGetNetworkTransferResponseCounterparty(
            id = counterparty.id,
            name = counterparty.name,
            mobile = counterparty.mobile,
        ),
        amount = amount,
        fee = fee,
        total = total,
        remarks = remarks,
        status = when (status) {
            AppCreateNetworkReversalResponseStatus.PENDING -> AppGetNetworkTransferResponseStatus.PENDING
            AppCreateNetworkReversalResponseStatus.SUCCESS -> AppGetNetworkTransferResponseStatus.SUCCESS
            AppCreateNetworkReversalResponseStatus.FAILED -> AppGetNetworkTransferResponseStatus.FAILED
        },
        reason = reason,
        createdAt = createdAt,
        completedAt = completedAt,
        message = message,
    )

internal fun AppFindNetworkReversalResponseTransfer.toGetTransferResponse(): AppGetNetworkTransferResponse =
    AppGetNetworkTransferResponse(
        id = id,
        kind = when (kind) {
            AppFindNetworkReversalResponseTransferKind.CREDIT -> AppGetNetworkTransferResponseKind.CREDIT
            AppFindNetworkReversalResponseTransferKind.INTER_NETWORK -> AppGetNetworkTransferResponseKind.INTER_NETWORK
            AppFindNetworkReversalResponseTransferKind.REVERSAL -> AppGetNetworkTransferResponseKind.REVERSAL
        },
        direction = when (direction) {
            AppFindNetworkReversalResponseTransferDirection.SENT -> AppGetNetworkTransferResponseDirection.SENT
            AppFindNetworkReversalResponseTransferDirection.RECEIVED -> AppGetNetworkTransferResponseDirection.RECEIVED
        },
        counterparty = AppGetNetworkTransferResponseCounterparty(
            id = counterparty.id,
            name = counterparty.name,
            mobile = counterparty.mobile,
        ),
        amount = amount,
        fee = fee,
        total = total,
        remarks = remarks,
        status = when (status) {
            AppFindNetworkReversalResponseTransferStatus.PENDING -> AppGetNetworkTransferResponseStatus.PENDING
            AppFindNetworkReversalResponseTransferStatus.SUCCESS -> AppGetNetworkTransferResponseStatus.SUCCESS
            AppFindNetworkReversalResponseTransferStatus.FAILED -> AppGetNetworkTransferResponseStatus.FAILED
        },
        reason = reason,
        createdAt = createdAt,
        completedAt = completedAt,
        message = message,
    )

internal fun AppGetNetworkReversalResponse.toGetTransferResponse(): AppGetNetworkTransferResponse =
    AppGetNetworkTransferResponse(
        id = id,
        kind = when (kind) {
            AppGetNetworkReversalResponseKind.CREDIT -> AppGetNetworkTransferResponseKind.CREDIT
            AppGetNetworkReversalResponseKind.INTER_NETWORK -> AppGetNetworkTransferResponseKind.INTER_NETWORK
            AppGetNetworkReversalResponseKind.REVERSAL -> AppGetNetworkTransferResponseKind.REVERSAL
        },
        direction = when (direction) {
            AppGetNetworkReversalResponseDirection.SENT -> AppGetNetworkTransferResponseDirection.SENT
            AppGetNetworkReversalResponseDirection.RECEIVED -> AppGetNetworkTransferResponseDirection.RECEIVED
        },
        counterparty = AppGetNetworkTransferResponseCounterparty(
            id = counterparty.id,
            name = counterparty.name,
            mobile = counterparty.mobile,
        ),
        amount = amount,
        fee = fee,
        total = total,
        remarks = remarks,
        status = when (status) {
            AppGetNetworkReversalResponseStatus.PENDING -> AppGetNetworkTransferResponseStatus.PENDING
            AppGetNetworkReversalResponseStatus.SUCCESS -> AppGetNetworkTransferResponseStatus.SUCCESS
            AppGetNetworkReversalResponseStatus.FAILED -> AppGetNetworkTransferResponseStatus.FAILED
        },
        reason = reason,
        createdAt = createdAt,
        completedAt = completedAt,
        message = message,
    )
