package com.application.rdsales

import com.application.rdsales.api.generated.FieldOverdueCaptureCallRequest
import com.application.rdsales.api.generated.FieldOverdueCaptureCallResponse
import com.application.rdsales.api.generated.FieldOverdueCaptureVisitRequest
import com.application.rdsales.api.generated.FieldOverdueCaptureVisitResponse
import com.application.rdsales.api.generated.FieldOverdueDetailResponse
import com.application.rdsales.api.generated.FieldOverdueHistoryResponse
import com.application.rdsales.api.generated.FieldOverdueListResponse
import com.application.rdsales.api.generated.FieldOverdueListResponseItemsItem
import com.application.rdsales.api.generated.FieldOverdueOptionsResponse
import com.application.rdsales.api.generated.FieldOverdueSearchRequest
import com.application.rdsales.api.generated.FieldOverdueSearchResponse
import com.application.rdsales.api.generated.FieldOverdueSearchResponseItemsItem
import com.application.rdsales.api.generated.FieldRoute
import com.application.rdsales.api.generated.FieldRoutes
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.formatGeoHeader
import dev.rd.kit.core.store.SecureStore
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import java.net.URLEncoder
import java.time.LocalDate
import java.time.YearMonth
import kotlinx.serialization.encodeToString

/** One row of the overdue list, from the list and the search answer alike. */
data class OverdueRow(
    val id: String,
    val loanId: String,
    val customerName: String,
    val customerMobileMasked: String,
    val shopName: String?,
    val ownerEmployeeId: String,
    val ownerName: String,
    val ownerEmployeeCode: String,
    val overdueAmountPaise: Long,
    val ediPaise: Long?,
    val dpd: Long,
    val disbursalDate: String?,
    val asOfDate: String,
)

fun FieldOverdueListResponseItemsItem.toRow() = OverdueRow(
    id, loanId, customerName, customerMobileMasked, shopName, ownerEmployeeId, ownerName,
    ownerEmployeeCode, overdueAmountPaise, ediPaise, dpd, disbursalDate, asOfDate,
)

fun FieldOverdueSearchResponseItemsItem.toRow() = OverdueRow(
    id, loanId, customerName, customerMobileMasked, shopName, ownerEmployeeId, ownerName,
    ownerEmployeeCode, overdueAmountPaise, ediPaise, dpd, disbursalDate, asOfDate,
)

data class OverdueFilters(
    val ownerId: String = "",
    val minDpd: String = "",
    val maxDpd: String = "",
    val disbursalMonth: String = "",
    val notContactedSince: String = "",
) {
    /** False when a value cannot be sent, so the server never gets a half-typed filter. */
    fun isValid(): Boolean {
        val min = minDpd.trim()
        val max = maxDpd.trim()
        val numbersOk = listOf(min, max).all { it.isEmpty() || (it.length <= 5 && it.all(Char::isDigit)) }
        if (!numbersOk) return false
        if (min.isNotEmpty() && max.isNotEmpty() && min.toLong() > max.toLong()) return false
        val month = disbursalMonth.trim()
        val since = notContactedSince.trim()
        return (month.isEmpty() || runCatching { YearMonth.parse(month) }.isSuccess) &&
            (since.isEmpty() || runCatching { LocalDate.parse(since) }.isSuccess)
    }
}

object SalesMoney {
    private val AMOUNT = Regex("^\\d{1,9}(\\.\\d{1,2})?$")

    /** "1250.5" -> 125050. Null for anything that is not a plain amount above zero. */
    fun parseRupeesToPaise(input: String): Long? {
        val text = input.trim()
        if (!AMOUNT.matches(text)) return null
        val parts = text.split(".")
        val paise = parts[0].toLong() * 100 + parts.getOrElse(1) { "" }.padEnd(2, '0').toLong()
        return paise.takeIf { it > 0 }
    }

    /** Indian grouping: 1234567890 paise -> "₹1,23,45,678.90". */
    fun format(paise: Long): String {
        val rupees = (paise / 100).toString()
        val tail = rupees.takeLast(3)
        val head = rupees.dropLast(3).reversed().chunked(2).joinToString(",").reversed()
        val grouped = if (head.isEmpty()) tail else "$head,$tail"
        return "₹$grouped.${(paise % 100).toString().padStart(2, '0')}"
    }
}

object SalesOverdueValidation {
    private val PINCODE = Regex("^\\d{6}$")
    private val MOBILE = Regex("^[6-9]\\d{9}$")

    fun validate(
        draft: VisitFormDraft,
        requiresNextDate: Boolean,
        strings: SalesOverdueStrings,
        records: SalesVisitsStrings,
    ): Map<String, String> = buildMap {
        if (draft.needsShopPhoto && draft.photoMediaKey.isNullOrBlank()) put("shopPhotoFileId", records.photoRequiredError)
        val fix = draft.toGeoFix()
        if (fix == null) put("location", records.locationRequiredError) else if (fix.mock) put("location", records.mockLocationError)
        if (draft.outcome.isBlank()) put("outcome", records.outcomeRequiredError)
        val hasNext = draft.nextVisitDate.isNotBlank() || draft.nextVisitTime.isNotBlank()
        when {
            hasNext && SalesVisitValidation.resolveNextVisitIso(draft.nextVisitDate, draft.nextVisitTime) == null ->
                put("nextVisitAt", records.invalidNextVisitError)
            !hasNext && requiresNextDate -> put("nextVisitAt", strings.nextDateRequired)
        }
        when (draft.paymentMade) {
            null -> put("paymentMade", strings.paymentRequired)
            true -> {
                if (SalesMoney.parseRupeesToPaise(draft.paymentAmount) == null) put("paymentAmountPaise", strings.amountInvalid)
                if (draft.proofMediaKey.isNullOrBlank()) put("paymentProofFileId", strings.proofRequired)
            }
            false -> {
                if (draft.nonPaymentReason.isBlank()) put("nonPaymentReason", strings.reasonRequired)
                if (draft.remarks.isBlank()) put("remarks", strings.remarksRequired)
            }
        }
        if (draft.needsShopPhoto) {
            if (draft.pincode.isNotBlank() && !PINCODE.matches(draft.pincode.trim())) put("pincode", strings.pincodeInvalid)
            if (draft.alternateMobile.isNotBlank() && !MOBILE.matches(draft.alternateMobile.trim())) put("alternateMobile", strings.mobileInvalid)
        }
    }
}

/** Last outcome and reason lists, so a call or visit can be recorded without network. Nothing personal. */
class SalesOverdueOptionsCache(private val secureStore: SecureStore) {
    @Synchronized
    fun save(lang: String, options: FieldOverdueOptionsResponse) {
        if (options.outcomes.isEmpty()) return
        secureStore.putString(keyFor(lang), SessionJson.encodeToString(options))
    }

    @Synchronized
    fun load(lang: String): FieldOverdueOptionsResponse? = runCatching {
        secureStore.getString(keyFor(lang))?.let { SessionJson.decodeFromString<FieldOverdueOptionsResponse>(it) }
    }.getOrNull()

    private fun keyFor(lang: String) = "sales_overdue_options_${if (lang == "hi") "hi" else "en"}"
}

interface SalesOverdueApi {
    suspend fun list(
        headers: Map<String, String>,
        filters: OverdueFilters,
        query: String?,
        cursor: String?,
        limit: Int = 20,
    ): Pair<List<OverdueRow>, String?>

    suspend fun options(headers: Map<String, String>): FieldOverdueOptionsResponse

    suspend fun detail(headers: Map<String, String>, id: String): FieldOverdueDetailResponse

    suspend fun history(headers: Map<String, String>, id: String, cursor: String?, limit: Int = 20): FieldOverdueHistoryResponse

    /** [kind] is "proof" or "shop". */
    suspend fun photoBytes(headers: Map<String, String>, recordId: String, kind: String): ByteArray?

    /** Sends one call or visit. The photos in [draft] are uploaded already. */
    suspend fun capture(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, draft: VisitFormDraft)
}

class DefaultSalesOverdueApi(
    private val transportProvider: () -> SessionTransport,
) : SalesOverdueApi {
    override suspend fun list(
        headers: Map<String, String>,
        filters: OverdueFilters,
        query: String?,
        cursor: String?,
        limit: Int,
    ): Pair<List<OverdueRow>, String?> {
        val owner = filters.ownerId.trim().ifEmpty { null }
        val min = filters.minDpd.trim().toLongOrNull()
        val max = filters.maxDpd.trim().toLongOrNull()
        val month = filters.disbursalMonth.trim().ifEmpty { null }
        val since = filters.notContactedSince.trim().ifEmpty { null }
        if (query != null) {
            // A search may hold a mobile number, so it goes in the body and never in the URL.
            val answer = executeFieldJson<FieldOverdueSearchResponse>(
                transport = transportProvider(),
                route = FieldRoutes.fieldOverdueSearch(),
                body = SessionJson.encodeToString(
                    FieldOverdueSearchRequest(
                        query = query,
                        cursor = cursor,
                        limit = limit.toLong(),
                        ownerId = owner,
                        minDpd = min,
                        maxDpd = max,
                        disbursalMonth = month,
                        notContactedSince = since,
                    ),
                ),
                headers = headers,
            )
            return answer.items.map { it.toRow() } to answer.nextCursor
        }
        val params = listOf(
            "ownerId" to owner,
            "minDpd" to min?.toString(),
            "maxDpd" to max?.toString(),
            "disbursalMonth" to month,
            "notContactedSince" to since,
            "cursor" to cursor,
            "limit" to limit.toString(),
        )
        val answer = executeFieldJson<FieldOverdueListResponse>(transportProvider(), withQuery(FieldRoutes.fieldOverdueList(), params), headers = headers)
        return answer.items.map { it.toRow() } to answer.nextCursor
    }

    override suspend fun options(headers: Map<String, String>): FieldOverdueOptionsResponse =
        executeFieldJson(transportProvider(), FieldRoutes.fieldOverdueOptions(), headers = headers)

    override suspend fun detail(headers: Map<String, String>, id: String): FieldOverdueDetailResponse =
        executeFieldJson(transportProvider(), FieldRoutes.fieldOverdueDetail(id), headers = headers)

    override suspend fun history(headers: Map<String, String>, id: String, cursor: String?, limit: Int): FieldOverdueHistoryResponse =
        executeFieldJson(
            transportProvider(),
            withQuery(FieldRoutes.fieldOverdueHistory(id), listOf("cursor" to cursor, "limit" to limit.toString())),
            headers = headers,
        )

    override suspend fun photoBytes(headers: Map<String, String>, recordId: String, kind: String): ByteArray? {
        val route = FieldRoutes.fieldOverduePhoto(recordId, kind)
        val response = runCatching { transportProvider().get(route.path, requiresAuth = true, headers = headers) }.getOrNull()
        return response?.takeIf { it.status in 200..299 }?.body?.takeIf { it.isNotEmpty() }
    }

    override suspend fun capture(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, draft: VisitFormDraft) {
        val sent = headers + mapOf("Idempotency-Key" to idempotencyKey, "X-Geo" to formatGeoHeader(geoFix))
        if (draft.needsShopPhoto) {
            executeFieldJson<FieldOverdueCaptureVisitResponse>(
                transportProvider(), FieldRoutes.fieldOverdueCaptureVisit(draft.subjectId),
                SessionJson.encodeToString(visitRequest(draft)), idempotencyKey, sent,
            )
        } else {
            executeFieldJson<FieldOverdueCaptureCallResponse>(
                transportProvider(), FieldRoutes.fieldOverdueCaptureCall(draft.subjectId),
                SessionJson.encodeToString(callRequest(draft)), idempotencyKey, sent,
            )
        }
    }

    companion object {
        /** Only the fields that fit the payment answer are sent, whatever was typed before it changed. */
        fun callRequest(draft: VisitFormDraft): FieldOverdueCaptureCallRequest {
            val paid = draft.paymentMade == true
            return FieldOverdueCaptureCallRequest(
                ownerId = draft.loanOwnerId.orEmpty(),
                outcome = draft.outcome.trim(),
                paymentMade = paid,
                paymentAmountPaise = if (paid) SalesMoney.parseRupeesToPaise(draft.paymentAmount) else null,
                paymentProofFileId = if (paid) draft.uploadedProofFileId else null,
                nonPaymentReason = if (paid) null else draft.nonPaymentReason,
                remarks = draft.remarks.trim().ifEmpty { null },
                nextVisitAt = SalesVisitValidation.resolveNextVisitIso(draft.nextVisitDate, draft.nextVisitTime),
            )
        }

        fun visitRequest(draft: VisitFormDraft): FieldOverdueCaptureVisitRequest {
            val common = callRequest(draft)
            return FieldOverdueCaptureVisitRequest(
                ownerId = common.ownerId,
                outcome = common.outcome,
                paymentMade = common.paymentMade,
                paymentAmountPaise = common.paymentAmountPaise,
                paymentProofFileId = common.paymentProofFileId,
                nonPaymentReason = common.nonPaymentReason,
                remarks = common.remarks,
                nextVisitAt = common.nextVisitAt,
                shopPhotoFileId = draft.uploadedPhotoFileId.orEmpty(),
                shopAddress = draft.shopAddress.trim().ifEmpty { null },
                pincode = draft.pincode.trim().ifEmpty { null },
                alternateMobile = draft.alternateMobile.trim().ifEmpty { null },
            )
        }
    }
}

/** Adds the values that are set to the route, encoded. */
internal fun withQuery(route: FieldRoute, params: List<Pair<String, String?>>) = route.copy(
    path = route.path + "?" + params.mapNotNull { (name, value) ->
        value?.let { "$name=${URLEncoder.encode(it, "UTF-8")}" }
    }.joinToString("&"),
)
