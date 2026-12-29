package com.application.rdsales

import com.application.rdsales.api.generated.FieldHttpMethod
import com.application.rdsales.api.generated.FieldReportsDetailResponse
import com.application.rdsales.api.generated.FieldReportsDetailResponseDate
import com.application.rdsales.api.generated.FieldReportsDetailResponseDateMode
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItem
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemKind
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemValueType
import com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItemColumnsItemType
import com.application.rdsales.api.generated.FieldReportsDownloadRequest
import com.application.rdsales.api.generated.FieldReportsExportCreateRequest
import com.application.rdsales.api.generated.FieldReportsExportListResponse
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsListResponse
import com.application.rdsales.api.generated.FieldReportsListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsLookupRequest
import com.application.rdsales.api.generated.FieldReportsLookupResponse
import com.application.rdsales.api.generated.FieldReportsLookupResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsRunRequest
import com.application.rdsales.api.generated.FieldReportsRunRequestDate
import com.application.rdsales.api.generated.FieldReportsRunRequestFiltersItem
import com.application.rdsales.api.generated.FieldReportsRunResponse
import com.application.rdsales.api.generated.FieldRoute
import dev.rd.kit.core.KitError
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import dev.rd.session.sessionProblem
import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

data class ReportGroup(
    val name: String,
    val items: List<FieldReportsListResponseItemsItem>,
)

data class ReportOption(
    val value: String,
    val label: String,
)

data class ReportFilterInput(
    val selected: List<ReportOption> = emptyList(),
    val text: String = "",
    val min: String = "",
    val max: String = "",
)

interface SalesReportsApi {
    suspend fun list(headers: Map<String, String>): List<FieldReportsListResponseItemsItem>
    suspend fun detail(headers: Map<String, String>, id: String): FieldReportsDetailResponse
    suspend fun run(headers: Map<String, String>, id: String, request: FieldReportsRunRequest): FieldReportsRunResponse
    suspend fun lookup(headers: Map<String, String>, id: String, request: FieldReportsLookupRequest): List<FieldReportsLookupResponseItemsItem>
    suspend fun download(headers: Map<String, String>, id: String, request: FieldReportsDownloadRequest): ByteArray
    suspend fun createExport(headers: Map<String, String>, id: String, request: FieldReportsExportCreateRequest): FieldReportsExportListResponseItemsItem
    suspend fun listExports(headers: Map<String, String>): List<FieldReportsExportListResponseItemsItem>
    suspend fun downloadExportFile(headers: Map<String, String>, exportId: String): ByteArray
}

class DefaultSalesReportsApi(
    private val transportProvider: () -> SessionTransport,
) : SalesReportsApi {
    override suspend fun list(headers: Map<String, String>): List<FieldReportsListResponseItemsItem> =
        executeFieldJson<FieldReportsListResponse>(
            transport = transportProvider(),
            route = FieldRoutesCompat.list(),
            headers = headers,
        ).items

    override suspend fun detail(headers: Map<String, String>, id: String): FieldReportsDetailResponse =
        executeFieldJson(
            transport = transportProvider(),
            route = FieldRoutesCompat.detail(id),
            headers = headers,
        )

    override suspend fun run(
        headers: Map<String, String>,
        id: String,
        request: FieldReportsRunRequest,
    ): FieldReportsRunResponse = executeFieldJson(
        transport = transportProvider(),
        route = FieldRoutesCompat.run(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun lookup(
        headers: Map<String, String>,
        id: String,
        request: FieldReportsLookupRequest,
    ): List<FieldReportsLookupResponseItemsItem> = executeFieldJson<FieldReportsLookupResponse>(
        transport = transportProvider(),
        route = FieldRoutesCompat.lookup(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    ).items

    override suspend fun download(
        headers: Map<String, String>,
        id: String,
        request: FieldReportsDownloadRequest,
    ): ByteArray = executeFieldBytes(
        transport = transportProvider(),
        route = FieldRoutesCompat.download(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun createExport(
        headers: Map<String, String>,
        id: String,
        request: FieldReportsExportCreateRequest,
    ): FieldReportsExportListResponseItemsItem = executeFieldJson(
        transport = transportProvider(),
        route = FieldRoutesCompat.exportCreate(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun listExports(
        headers: Map<String, String>,
    ): List<FieldReportsExportListResponseItemsItem> = executeFieldJson<FieldReportsExportListResponse>(
        transport = transportProvider(),
        route = FieldRoutesCompat.exportList(),
        headers = headers,
    ).items

    override suspend fun downloadExportFile(
        headers: Map<String, String>,
        exportId: String,
    ): ByteArray = executeFieldBytes(
        transport = transportProvider(),
        route = FieldRoutesCompat.exportFile(exportId),
        headers = headers,
    )
}

private suspend fun executeFieldBytes(
    transport: SessionTransport,
    route: FieldRoute,
    body: String = "{}",
    headers: Map<String, String> = emptyMap(),
): ByteArray {
    val response = try {
        when (route.method) {
            FieldHttpMethod.GET -> transport.get(route.path, route.requiresAuth, headers)
            FieldHttpMethod.POST -> transport.postJson(route.path, body, null, route.requiresAuth, headers, route.requiresIntegrity)
            FieldHttpMethod.PUT -> transport.putJson(route.path, body, null, route.requiresAuth, headers, route.requiresIntegrity)
            FieldHttpMethod.PATCH -> transport.patchJson(route.path, body, null, route.requiresAuth, headers, route.requiresIntegrity)
            FieldHttpMethod.DELETE -> transport.delete(route.path, null, route.requiresAuth, headers, route.requiresIntegrity)
        }
    } catch (error: KitError) {
        val problem = error.sessionProblem()
        throw SalesLeadApiException(error.toSalesAuthException(), problem.fieldErrors)
    }
    response.sessionProblem()?.let { problem ->
        throw SalesLeadApiException(problem.toSalesAuthException(), problem.fieldErrors)
    }
    return response.body
}

private object FieldRoutesCompat {
    fun list() = com.application.rdsales.api.generated.FieldRoutes.fieldReportsList()
    fun detail(id: String) = com.application.rdsales.api.generated.FieldRoutes.fieldReportsDetail(id)
    fun run(id: String) = com.application.rdsales.api.generated.FieldRoutes.fieldReportsRun(id)
    fun lookup(id: String) = com.application.rdsales.api.generated.FieldRoutes.fieldReportsLookup(id)
    fun download(id: String) = com.application.rdsales.api.generated.FieldRoutes.fieldReportsDownload(id)
    fun exportCreate(id: String) = com.application.rdsales.api.generated.FieldRoutes.fieldReportsExportCreate(id)
    fun exportList() = com.application.rdsales.api.generated.FieldRoutes.fieldReportsExportList()
    fun exportFile(id: String) = com.application.rdsales.api.generated.FieldRoutes.fieldReportsExportFile(id)
}

object SalesReportsHelper {
    const val MAX_SELECT_VALUES = 50
    const val MAX_TEXT_LENGTH = 100
    const val PAGE_LIMIT = 20L
    const val EXPORT_POLL_INTERVAL_MS = 10_000L

    private val UNSAFE_FILE_CHARS_RE = Regex("[^\\p{L}\\p{M}\\p{N} _-]+")

    fun safeCsvFileName(reportName: String, datePart: String?): String {
        fun cleanPart(s: String): String = s
            .trim()
            .replace(UNSAFE_FILE_CHARS_RE, "-")
            .trim { it == '-' || it.isWhitespace() }
        val clean = listOfNotNull(
            cleanPart(reportName).takeIf { it.isNotEmpty() },
            datePart?.let(::cleanPart)?.takeIf { it.isNotEmpty() },
        ).joinToString(" ").ifBlank { "report" }
        return "$clean.csv"
    }

    fun datePartForFile(date: FieldReportsRunRequestDate?, fallbackIsoDate: String): String = when {
        date?.from != null && date.to != null ->
            if (date.from == date.to) date.from else "${date.from}_to_${date.to}"
        date?.month != null -> date.month
        else -> fallbackIsoDate
    }

    fun datePartFromIsoInstant(iso: String?, fallbackIsoDate: String): String {
        if (iso.isNullOrBlank()) return fallbackIsoDate
        return runCatching {
            SalesDateTime.istDateString(Instant.parse(iso).toEpochMilli())
        }.getOrDefault(fallbackIsoDate)
    }

    private val RUPEES_RE = Regex("^\\d{1,12}(\\.\\d{1,2})?$")
    private val NON_NEG_INT_RE = Regex("^\\d{1,15}$")
    private val MONTH_RE = Regex("^\\d{4}-(0[1-9]|1[0-2])$")

    /** Group reports by `group` preserving the exact order received from the server. */
    fun groupReports(items: List<FieldReportsListResponseItemsItem>): List<ReportGroup> =
        items.groupBy { it.group }.map { (group, list) -> ReportGroup(group, list) }

    /** Convert rupees string (e.g. "1250.5", "0") to paise without floats. Null if invalid. */
    fun parseRupeesToPaise(input: String): Long? {
        val trimmed = input.trim()
        if (!RUPEES_RE.matches(trimmed)) return null
        val dot = trimmed.indexOf('.')
        val whole = if (dot < 0) trimmed else trimmed.substring(0, dot)
        val frac = if (dot < 0) "" else trimmed.substring(dot + 1)
        val wholeLong = whole.toLongOrNull() ?: return null
        val paisePart = frac.padEnd(2, '0').toLongOrNull() ?: return null
        if (wholeLong > (Long.MAX_VALUE - paisePart) / 100L) return null
        return wholeLong * 100L + paisePart
    }

    /** Format a cell according to its column type; null becomes dash, money uses integer paise. */
    fun formatCell(
        value: String?,
        type: FieldReportsDetailResponseLevelsItemColumnsItemType,
        dash: String = "—",
    ): String {
        if (value == null) return dash
        return when (type) {
            FieldReportsDetailResponseLevelsItemColumnsItemType.MONEY -> {
                val paise = value.trim().toLongOrNull() ?: return value
                if (paise < 0L) {
                    if (paise == Long.MIN_VALUE) value else "-${SalesMoney.format(-paise)}"
                } else {
                    SalesMoney.format(paise)
                }
            }
            FieldReportsDetailResponseLevelsItemColumnsItemType.DATE ->
                SalesDateTime.formatDisplayDate(value) ?: value
            FieldReportsDetailResponseLevelsItemColumnsItemType.DATETIME ->
                SalesDateTime.formatIstDateTime(value) ?: value
            FieldReportsDetailResponseLevelsItemColumnsItemType.TEXT,
            FieldReportsDetailResponseLevelsItemColumnsItemType.NUMBER,
            -> value
        }
    }

    data class ValidatedInputs(
        val filters: List<FieldReportsRunRequestFiltersItem>,
        val date: FieldReportsRunRequestDate?,
        val fieldErrors: Map<String, String>,
    )

    fun validateAndBuild(
        definition: FieldReportsDetailResponse,
        filterInputs: Map<String, ReportFilterInput>,
        dateFrom: String,
        dateTo: String,
        dateMonth: String,
        strings: SalesReportsStrings,
    ): ValidatedInputs {
        val errors = linkedMapOf<String, String>()
        val builtFilters = mutableListOf<FieldReportsRunRequestFiltersItem>()

        for (filter in definition.filters) {
            val input = filterInputs[filter.key] ?: ReportFilterInput()
            when (filter.kind) {
                FieldReportsDetailResponseFiltersItemKind.SELECT,
                FieldReportsDetailResponseFiltersItemKind.LOOKUP,
                -> {
                    val values = input.selected.map { it.value }.distinct()
                    if (filter.required && values.isEmpty()) {
                        errors[filter.key] = strings.requiredError
                    } else if (values.size > MAX_SELECT_VALUES) {
                        errors[filter.key] = strings.maxSelectedError
                    } else if (values.isNotEmpty()) {
                        builtFilters += FieldReportsRunRequestFiltersItem(key = filter.key, values = values)
                    }
                }
                FieldReportsDetailResponseFiltersItemKind.TEXT -> {
                    val trimmed = input.text.trim()
                    if (filter.required && trimmed.isEmpty()) {
                        errors[filter.key] = strings.requiredError
                    } else if (trimmed.length > MAX_TEXT_LENGTH) {
                        errors[filter.key] = strings.textTooLongError
                    } else if (trimmed.isNotEmpty()) {
                        builtFilters += FieldReportsRunRequestFiltersItem(key = filter.key, text = trimmed)
                    }
                }
                FieldReportsDetailResponseFiltersItemKind.NUMBER -> {
                    val minTrim = input.min.trim()
                    val maxTrim = input.max.trim()
                    if (filter.required && minTrim.isEmpty() && maxTrim.isEmpty()) {
                        errors[filter.key] = strings.requiredError
                    } else {
                        val isMoney = filter.valueType == FieldReportsDetailResponseFiltersItemValueType.MONEY
                        val minVal = if (minTrim.isEmpty()) null else parseNumber(minTrim, isMoney)
                        val maxVal = if (maxTrim.isEmpty()) null else parseNumber(maxTrim, isMoney)
                        when {
                            (minTrim.isNotEmpty() && minVal == null) || (maxTrim.isNotEmpty() && maxVal == null) -> {
                                errors[filter.key] = if (isMoney) strings.amountInvalidError else strings.numberInvalidError
                            }
                            minVal != null && maxVal != null && minVal > maxVal -> {
                                errors[filter.key] = strings.rangeMinMaxError
                            }
                            minVal != null || maxVal != null -> {
                                builtFilters += FieldReportsRunRequestFiltersItem(
                                    key = filter.key,
                                    min = minVal,
                                    max = maxVal,
                                )
                            }
                        }
                    }
                }
            }
        }

        val builtDate = validateDate(
            dateSpec = definition.date,
            dateFrom = dateFrom,
            dateTo = dateTo,
            dateMonth = dateMonth,
            strings = strings,
            errors = errors,
        )

        return ValidatedInputs(
            filters = builtFilters,
            date = builtDate,
            fieldErrors = errors,
        )
    }

    private fun parseNumber(raw: String, isMoney: Boolean): Long? =
        if (isMoney) parseRupeesToPaise(raw) else if (NON_NEG_INT_RE.matches(raw)) raw.toLongOrNull() else null

    private fun validateDate(
        dateSpec: FieldReportsDetailResponseDate?,
        dateFrom: String,
        dateTo: String,
        dateMonth: String,
        strings: SalesReportsStrings,
        errors: MutableMap<String, String>,
    ): FieldReportsRunRequestDate? {
        if (dateSpec == null) return null
        return when (dateSpec.mode) {
            FieldReportsDetailResponseDateMode.MONTH -> {
                val m = dateMonth.trim()
                when {
                    m.isEmpty() -> {
                        if (dateSpec.required) errors["date"] = strings.requiredError
                        null
                    }
                    !MONTH_RE.matches(m) || runCatching { YearMonth.parse(m) }.isFailure -> {
                        errors["date"] = strings.monthInvalidError
                        null
                    }
                    else -> FieldReportsRunRequestDate(month = m)
                }
            }
            FieldReportsDetailResponseDateMode.RANGE -> {
                val fromStr = dateFrom.trim()
                val toStr = dateTo.trim()
                when {
                    fromStr.isEmpty() && toStr.isEmpty() -> {
                        if (dateSpec.required) errors["date"] = strings.requiredError
                        null
                    }
                    fromStr.isEmpty() || toStr.isEmpty() -> {
                        errors["date"] = strings.dateInvalidError
                        null
                    }
                    else -> {
                        val from = runCatching { LocalDate.parse(fromStr) }.getOrNull()
                        val to = runCatching { LocalDate.parse(toStr) }.getOrNull()
                        when {
                            from == null || to == null -> {
                                errors["date"] = strings.dateInvalidError
                                null
                            }
                            from > to -> {
                                errors["date"] = strings.dateReversedError
                                null
                            }
                            dateSpec.maxDays > 0 && ChronoUnit.DAYS.between(from, to) + 1 > dateSpec.maxDays -> {
                                errors["date"] = strings.dateMaxDaysError(dateSpec.maxDays)
                                null
                            }
                            else -> FieldReportsRunRequestDate(from = from.toString(), to = to.toString())
                        }
                    }
                }
            }
        }
    }

    /** Parse 422 `fieldErrors` keyed by filter key (or `filters.<key>`) or `date`, preserving server text. */
    fun parseServerFieldErrors(element: JsonElement?): Map<String, String> {
        val obj = element as? JsonObject ?: return emptyMap()
        val out = linkedMapOf<String, String>()
        for ((rawKey, value) in obj) {
            val text = value.jsonPrimitive.contentOrNull?.trim().orEmpty()
            if (text.isNotEmpty()) {
                out[rawKey.removePrefix("filters.")] = text
            }
        }
        return out
    }
}
