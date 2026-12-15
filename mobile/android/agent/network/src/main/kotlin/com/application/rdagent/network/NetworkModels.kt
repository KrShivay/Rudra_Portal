package com.application.rdagent.network

import com.application.rdagent.common.api.generated.AppCreateNetworkTransferRequest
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
import kotlinx.serialization.json.JsonPrimitive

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
)

object NetworkValidation {
    val IDENTIFIER_REGEX = Regex(
        "^(?:[6-9]\\d{9}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$",
        RegexOption.IGNORE_CASE,
    )
    private val AMOUNT_REGEX = Regex("^\\d{1,7}(\\.\\d{1,2})?$")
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
    ): String = when (status) {
        AppListNetworkMembersResponseItemsItemStatus.PENDING -> "Pending activation"
        AppListNetworkMembersResponseItemsItemStatus.INACTIVE -> "Inactive"
        AppListNetworkMembersResponseItemsItemStatus.ACTIVE ->
            if (consented) "Consent accepted" else "Consent required"
    }

    fun recipientStatusLabel(
        status: AppLookupNetworkRecipientResponseStatus,
        consented: Boolean,
    ): String = when (status) {
        AppLookupNetworkRecipientResponseStatus.PENDING -> "Pending activation"
        AppLookupNetworkRecipientResponseStatus.INACTIVE -> "Inactive"
        AppLookupNetworkRecipientResponseStatus.ACTIVE ->
            if (consented) "Consent accepted" else "Consent required"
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
        kind = if (kind == NetworkKind.CREDIT) {
            AppQuoteNetworkTransferRequestKind.CREDIT
        } else {
            AppQuoteNetworkTransferRequestKind.INTER_NETWORK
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
}
