package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.BiometricResult
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequest
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequestDocument
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsResponse
import com.application.rdagent.common.api.generated.AppChangePasswordRequest
import com.application.rdagent.common.api.generated.AppChangePasswordResponse
import com.application.rdagent.common.api.generated.AppChangeTpinRequest
import com.application.rdagent.common.api.generated.AppChangeTpinResponse
import com.application.rdagent.common.api.generated.AppIssueTpinChangeOtpResponse
import com.application.rdagent.common.api.generated.AppSetupTpinRequest
import com.application.rdagent.common.api.generated.AppSetupTpinResponse
import com.application.rdagent.common.api.generated.AppGetCommissionEarningsResponse
import com.application.rdagent.common.api.generated.AppGetCommissionPlanResponse
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponse
import com.application.rdagent.common.api.generated.AppGetHomeResponse
import com.application.rdagent.common.api.generated.AppGetProfileDetailsResponse
import com.application.rdagent.common.api.generated.AppGetProfileReferralsResponse
import com.application.rdagent.common.api.generated.AppGetProfileResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItem
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetWalletResponse
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponse
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItem
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppCreateDeviceBookingRequest
import com.application.rdagent.common.api.generated.AppCreateDeviceBookingResponse
import com.application.rdagent.common.api.generated.AppCreateDeviceBookingResponseStatus
import com.application.rdagent.common.api.generated.AppDispatchDevicesRequest
import com.application.rdagent.common.api.generated.AppDispatchDevicesResponse
import com.application.rdagent.common.api.generated.AppFindDeviceDispatchResponse
import com.application.rdagent.common.api.generated.AppGetDeviceBookingResponse
import com.application.rdagent.common.api.generated.AppGetDeviceBookingResponseStatus
import com.application.rdagent.common.api.generated.AppGetDeviceDispatchResponse
import com.application.rdagent.common.api.generated.AppListDeviceBookingsResponse
import com.application.rdagent.common.api.generated.AppListDeviceBookingsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListDeviceCatalogueResponse
import com.application.rdagent.common.api.generated.AppListDeviceCatalogueResponseItemsItem
import com.application.rdagent.common.api.generated.AppListDeviceDispatchesResponse
import com.application.rdagent.common.api.generated.AppListDeviceDispatchesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListDeviceSubscriptionsResponse
import com.application.rdagent.common.api.generated.AppListDeviceSubscriptionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupDispatchRecipientRequest
import com.application.rdagent.common.api.generated.AppLookupDispatchRecipientResponse
import com.application.rdagent.common.api.generated.AppListReportResponse
import com.application.rdagent.common.api.generated.AppListReportResponseCounts
import com.application.rdagent.common.api.generated.AppListReportResponseFiltersItem
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.auth.NewPasswordRule
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.download
import com.application.rdagent.common.ui.SaveFile
import com.application.rdagent.common.ui.SaveResult
import com.application.rdagent.common.ui.ReceiptAudience
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportRow
import java.net.URLEncoder
import java.util.Collections
import java.util.UUID
import java.util.WeakHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString

private fun encodeQueryValue(value: String): String =
    URLEncoder.encode(value, "UTF-8").replace("+", "%20")

internal fun buildQueryPath(basePath: String, params: List<Pair<String, String?>>): String {
    val encoded = params
        .filter { (_, v) -> !v.isNullOrBlank() }
        .joinToString("&") { (k, v) -> "${encodeQueryValue(k)}=${encodeQueryValue(v!!)}" }
    return if (encoded.isEmpty()) basePath else "$basePath?$encoded"
}

internal fun handlePossibleExpiry(host: AgentHost, error: Throwable) {
    if (error is AgentCallException && error.isSessionExpired) {
        host.navigator.sessionExpired()
    }
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

data class HomeUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val wallet: AppGetWalletResponse? = null,
    val summary: AppGetDashboardSummaryResponse? = null,
    val home: AppGetHomeResponse? = null,
    val transactions: List<AppListTransactionsResponseItemsItem> = emptyList(),
    val recentFilter: RecentFilter = RecentFilter.ALL,
    val error: UiError? = null,
    val outcomeError: UiError? = null,
) {
    val filteredTransactions: List<AppListTransactionsResponseItemsItem>
        get() = transactions.filter { it.state == AppListTransactionsResponseItemsItemState.SUCCESS }
}

class HomeViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(HomeUiState())
    val state: StateFlow<HomeUiState> = _state.asStateFlow()

    suspend fun load(isRefresh: Boolean = false) {
        _state.update {
            if (isRefresh) it.copy(refreshing = true, error = null)
            else it.copy(loading = true, error = null)
        }
        try {
            val today = istRange(DatePreset.TODAY)
            val txPath = buildQueryPath(
                AppRoutes.appListTransactions().path,
                listOf("from" to today.from, "to" to today.to, "state" to "success"),
            )
            coroutineScope {
                val walletDef = async { host.call(AppRoutes.appGetWallet(), AppGetWalletResponse.serializer()) }
                val summaryDef = async { host.call(AppRoutes.appGetDashboardSummary(), AppGetDashboardSummaryResponse.serializer()) }
                val homeDef = async { host.call(AppRoutes.appGetHome(), AppGetHomeResponse.serializer()) }
                val txDef = async {
                    host.call(
                        AppRoutes.appListTransactions(),
                        AppListTransactionsResponse.serializer(),
                        pathOverride = txPath,
                    )
                }
                val wallet = walletDef.await()
                val summary = summaryDef.await()
                val home = homeDef.await()
                val tx = txDef.await()
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        wallet = wallet,
                        summary = summary,
                        home = home,
                        transactions = tx.items
                            .filter { it.state == AppListTransactionsResponseItemsItemState.SUCCESS }
                            .take(10),
                        error = null,
                    )
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(refreshing = false, loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            val err = t.toUiError()
            _state.update {
                it.copy(
                    loading = false,
                    refreshing = false,
                    error = err,
                    outcomeError = err,
                )
            }
        }
    }

    fun selectRecentFilter(filter: RecentFilter) {
        _state.update { it.copy(recentFilter = filter) }
    }

    fun dismissOutcomeError() {
        _state.update { it.copy(outcomeError = null) }
    }
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

internal data class CachedReportsFilter(
    val service: String? = null,
    val status: ReportStateFilter = ReportStateFilter.ALL,
    val preset: DatePreset = DatePreset.TODAY,
    val range: IstDateRange = istRange(DatePreset.TODAY),
    val searchQuery: String = "",
    val serviceFilters: Map<String, String> = emptyMap(),
)

internal data class CachedStatementRange(
    val preset: DatePreset = DatePreset.LAST_7_DAYS,
    val range: IstDateRange = istRange(DatePreset.LAST_7_DAYS),
)

internal object DashboardFilterCache {
    private val reportsCache = Collections.synchronizedMap(WeakHashMap<AgentHost, CachedReportsFilter>())
    private val statementCache = Collections.synchronizedMap(WeakHashMap<AgentHost, CachedStatementRange>())

    fun getReports(host: AgentHost): CachedReportsFilter? = reportsCache[host]
    fun setReports(host: AgentHost, filter: CachedReportsFilter) {
        reportsCache[host] = filter
    }

    fun getStatement(host: AgentHost): CachedStatementRange? = statementCache[host]
    fun setStatement(host: AgentHost, range: CachedStatementRange) {
        statementCache[host] = range
    }
}

data class ReportsUiState(
    val selectedService: String? = null,
    val selectedStatus: ReportStateFilter = ReportStateFilter.ALL,
    val selectedPreset: DatePreset = DatePreset.TODAY,
    val range: IstDateRange = istRange(DatePreset.TODAY),
    val searchQuery: String = "",
    val serviceFilters: Map<String, String> = emptyMap(),
    val availableServiceFilters: List<AppListReportResponseFiltersItem> = emptyList(),
    val items: List<AppListReportResponseItemsItem> = emptyList(),
    val rowServices: Map<String, String> = emptyMap(),
    val rows: List<ReportRow> = emptyList(),
    val counts: AppListReportResponseCounts? = null,
    val nextCursor: String? = null,
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val error: UiError? = null,
    val outcomeError: UiError? = null,
    val exporting: Boolean = false,
    val exportError: String? = null,
    /** A fetched CSV waiting for the agent to pick where to save it. */
    val exportFile: SaveFile? = null,
    val exportSaved: Boolean = false,
) {
    val endReached: Boolean get() = nextCursor == null
    val filterKey: String
        get() = listOf(
            selectedService.orEmpty(),
            selectedStatus.name,
            range.from,
            range.to,
            searchQuery.trim(),
            serviceFilters.entries.sortedBy { it.key }.joinToString(",") { "${it.key}=${it.value}" },
        ).joinToString("|")

    val hasActiveFilters: Boolean
        get() = selectedService != null ||
            selectedStatus != ReportStateFilter.ALL ||
            selectedPreset != DatePreset.TODAY ||
            searchQuery.isNotBlank() ||
            serviceFilters.isNotEmpty()
}

class ReportsViewModel(
    private val host: AgentHost,
    private val nowProvider: () -> Long = { System.currentTimeMillis() },
) {
    private val cached = DashboardFilterCache.getReports(host)
    private val initialRange = cached?.range ?: istRange(DatePreset.TODAY, nowProvider())

    private val _state = MutableStateFlow(
        ReportsUiState(
            selectedService = cached?.service,
            selectedStatus = cached?.status ?: ReportStateFilter.ALL,
            selectedPreset = cached?.preset ?: DatePreset.TODAY,
            range = initialRange,
            searchQuery = cached?.searchQuery.orEmpty(),
            serviceFilters = cached?.serviceFilters.orEmpty(),
        ),
    )
    val state: StateFlow<ReportsUiState> = _state.asStateFlow()

    private var requestGeneration: Long = 0L
    private var activeJob: Job? = null

    val availableServices: List<String>
        get() {
            val config = host.services.value
            // A switched-off service keeps its filter: earlier payments stay open.
            // Reports name money transfer "bc"; the app's service config calls it "dmt".
            val enabled = (config.enabledServices + config.switchedOffServices)
                .mapNotNull(SupportMapping::normalizeServiceCode)
            val filtered = DashboardServiceLabels.allReportServices.filter { it == "credit" || it in enabled }
            return filtered.ifEmpty { DashboardServiceLabels.allReportServices }
        }

    suspend fun loadInitial() {
        fetchPage(cursor = null, reset = true, sameFilterRefresh = true)
    }

    suspend fun loadMore() {
        val current = _state.value
        val cursor = current.nextCursor ?: return
        if (current.loading || current.refreshing) return
        fetchPage(cursor = cursor, reset = false, sameFilterRefresh = false)
    }

    suspend fun selectService(service: String?) {
        val current = _state.value
        if (current.selectedService == service && current.rows.isNotEmpty()) return
        applyFilters(
            service = service,
            status = current.selectedStatus,
            preset = current.selectedPreset,
            customRange = if (current.selectedPreset == DatePreset.CUSTOM) current.range else null,
            searchQuery = current.searchQuery,
            serviceFilters = if (current.selectedService == service) current.serviceFilters else emptyMap(),
        )
    }

    suspend fun applyFilters(
        service: String?,
        status: ReportStateFilter,
        preset: DatePreset,
        customRange: IstDateRange?,
        searchQuery: String = _state.value.searchQuery,
        serviceFilters: Map<String, String> = if (service == _state.value.selectedService) _state.value.serviceFilters else emptyMap(),
    ) {
        val safeStatus = ReportStateFilter.SUCCESS
        val nextRange = if (preset == DatePreset.CUSTOM && customRange != null) {
            customRange
        } else {
            istRange(preset, nowProvider())
        }
        val cleanFilters = if (service == null) {
            emptyMap()
        } else {
            serviceFilters.filterValues { it.isNotBlank() }
        }
        val sameFilter = _state.value.selectedService == service &&
            _state.value.selectedStatus == safeStatus &&
            _state.value.range == nextRange &&
            _state.value.searchQuery.trim() == searchQuery.trim() &&
            _state.value.serviceFilters == cleanFilters

        _state.update {
            it.copy(
                selectedService = service,
                selectedStatus = safeStatus,
                selectedPreset = preset,
                range = nextRange,
                searchQuery = searchQuery,
                serviceFilters = cleanFilters,
                availableServiceFilters = if (service == it.selectedService) it.availableServiceFilters else emptyList(),
                exportError = null,
                exportFile = null,
                exportSaved = false,
            )
        }
        DashboardFilterCache.setReports(
            host,
            CachedReportsFilter(
                service = service,
                status = safeStatus,
                preset = preset,
                range = nextRange,
                searchQuery = searchQuery,
                serviceFilters = cleanFilters,
            ),
        )
        fetchPage(cursor = null, reset = true, sameFilterRefresh = sameFilter)
    }

    suspend fun clearFilters() {
        applyFilters(
            service = null,
            status = ReportStateFilter.ALL,
            preset = DatePreset.TODAY,
            customRange = null,
            searchQuery = "",
            serviceFilters = emptyMap(),
        )
    }

    /** CSV of the selected service for the current filters; the screen then asks where to save it. */
    suspend fun export() {
        val snapshot = _state.value
        val service = snapshot.selectedService ?: return
        if (snapshot.exporting) return
        _state.update { it.copy(exporting = true, exportError = null, exportFile = null, exportSaved = false) }
        val route = AppRoutes.appExportReport()
        val path = buildQueryPath(
            route.path,
            buildList {
                add("service" to service)
                add("from" to snapshot.range.from)
                add("to" to snapshot.range.to)
                add("search" to snapshot.searchQuery.trim())
                snapshot.serviceFilters.forEach { (key, value) -> add(key to value) }
            },
        )
        try {
            val csv = host.download(route, path)
            val strings = DashboardFormStrings.forLang(host.language.value)
            _state.update {
                when {
                    // The filters changed while the file was on its way: drop it.
                    it.filterKey != snapshot.filterKey -> it.copy(exporting = false)
                    // A header line alone means no row matched.
                    csv.decodeToString().trim().lines().size <= 1 ->
                        it.copy(exporting = false, exportError = strings.exportEmpty)
                    else -> it.copy(exporting = false, exportFile = SaveFile("$service-report.csv", "text/csv", csv))
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(exporting = false, exportError = t.toUiError().message.takeIf { _ -> it.filterKey == snapshot.filterKey })
            }
        }
    }

    fun onExportSaved(result: SaveResult) {
        val strings = DashboardFormStrings.forLang(host.language.value)
        _state.update {
            it.copy(
                exportFile = null,
                exportSaved = result == SaveResult.SAVED,
                exportError = if (result == SaveResult.FAILED) strings.saveFailed else null,
            )
        }
    }

    fun itemById(id: String): AppListReportResponseItemsItem? =
        _state.value.items.firstOrNull { it.id == id }

    fun serviceForRow(id: String): String? =
        _state.value.rowServices[id]

    fun supportsDetailForRow(id: String): Boolean {
        val svc = serviceForRow(id) ?: return false
        return DashboardServiceLabels.supportsTransactionDetail(svc)
    }

    fun dismissOutcomeError() {
        _state.update { it.copy(outcomeError = null) }
    }

    private suspend fun fetchPage(cursor: String?, reset: Boolean, sameFilterRefresh: Boolean) {
        if (reset) {
            activeJob?.cancel()
        }
        val myGen = if (reset) ++requestGeneration else requestGeneration
        val callJob = Job(currentCoroutineContext()[Job])
        activeJob = callJob
        val snapshot = _state.value
        val keepExisting = reset && sameFilterRefresh && snapshot.rows.isNotEmpty()
        _state.update {
            it.copy(
                loading = !keepExisting,
                refreshing = keepExisting,
                error = null,
                items = if (reset && !keepExisting) emptyList() else it.items,
                rows = if (reset && !keepExisting) emptyList() else it.rows,
                rowServices = if (reset && !keepExisting) emptyMap() else it.rowServices,
                counts = if (reset && !keepExisting) null else it.counts,
                nextCursor = if (reset && !keepExisting) null else it.nextCursor,
            )
        }
        try {
            withContext(callJob) {
                if (snapshot.selectedService == null) {
                    val path = buildQueryPath(
                        AppRoutes.appListTransactions().path,
                        listOf(
                            "from" to snapshot.range.from,
                            "to" to snapshot.range.to,
                            "cursor" to cursor,
                        ),
                    )
                    val response = host.call(
                        AppRoutes.appListTransactions(),
                        AppListTransactionsResponse.serializer(),
                        pathOverride = path,
                    )
                    if (myGen != requestGeneration) return@withContext
                    _state.update { cur ->
                        val mergedRows = LinkedHashMap<String, ReportRow>()
                        val mergedServices = LinkedHashMap<String, String>()
                        if (!reset) {
                            cur.rows.forEach { mergedRows[it.id] = it }
                            mergedServices.putAll(cur.rowServices)
                        }
                        response.items
                            .filter { it.state == AppListTransactionsResponseItemsItemState.SUCCESS }
                            .forEach { item ->
                                mergedRows[item.id] = item.toReportRow(host.language.value)
                                mergedServices[item.id] = item.service.serviceCode()
                            }
                        cur.copy(
                            items = emptyList(),
                            rows = mergedRows.values.toList(),
                            rowServices = mergedServices,
                            counts = null,
                            availableServiceFilters = emptyList(),
                            nextCursor = response.nextCursor?.takeIf { it.isNotBlank() },
                            loading = false,
                            refreshing = false,
                            error = null,
                        )
                    }
                } else {
                    val params = buildList {
                        add("service" to snapshot.selectedService)
                        add("from" to snapshot.range.from)
                        add("to" to snapshot.range.to)
                        add("state" to "success")
                        add("search" to snapshot.searchQuery.trim().takeIf { it.isNotEmpty() })
                        snapshot.serviceFilters.forEach { (k, v) ->
                            add(k to v.takeIf { it.isNotBlank() })
                        }
                        add("cursor" to cursor)
                        add("limit" to "25")
                    }
                    val path = buildQueryPath(AppRoutes.appListReport().path, params)
                    val response = host.call(
                        AppRoutes.appListReport(),
                        AppListReportResponse.serializer(),
                        pathOverride = path,
                    )
                    if (myGen != requestGeneration) return@withContext
                    _state.update { cur ->
                        val mergedMap = LinkedHashMap<String, AppListReportResponseItemsItem>()
                        if (!reset) {
                            cur.items.forEach { mergedMap[it.id] = it }
                        }
                        response.items
                            .filter { it.state.name.equals("SUCCESS", ignoreCase = true) }
                            .forEach { mergedMap[it.id] = it }
                        val merged = mergedMap.values.toList()
                        val mergedServices = merged.associate { it.id to it.service.serviceCode() }
                        cur.copy(
                            items = merged,
                            rows = merged.map { it.toReportRow(host.language.value) },
                            rowServices = mergedServices,
                            counts = null,
                            availableServiceFilters = response.filters ?: cur.availableServiceFilters,
                            nextCursor = response.nextCursor?.takeIf { it.isNotBlank() },
                            loading = false,
                            refreshing = false,
                            error = null,
                        )
                    }
                }
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            if (myGen != requestGeneration) return
            handlePossibleExpiry(host, t)
            val err = t.toUiError()
            _state.update {
                it.copy(
                    loading = false,
                    refreshing = false,
                    error = err,
                    outcomeError = err,
                )
            }
        } finally {
            callJob.complete()
        }
    }
}

// ---------------------------------------------------------------------------
// Statement
// ---------------------------------------------------------------------------

data class StatementUiState(
    val selectedPreset: DatePreset = DatePreset.LAST_7_DAYS,
    val range: IstDateRange = istRange(DatePreset.LAST_7_DAYS),
    val wallet: AppGetWalletResponse? = null,
    val refreshingWallet: Boolean = false,
    val items: List<AppGetWalletStatementResponseItemsItem> = emptyList(),
    val nextCursor: String? = null,
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val error: UiError? = null,
    val outcomeError: UiError? = null,
) {
    val endReached: Boolean get() = nextCursor == null

    val closingBalancePaise: Long?
        get() = items.firstOrNull()?.balanceAfter

    val openingBalancePaise: Long?
        get() = items.lastOrNull()?.let { oldest ->
            if (oldest.direction == AppGetWalletStatementResponseItemsItemDirection.CREDIT) {
                oldest.balanceAfter - oldest.amount
            } else {
                oldest.balanceAfter + oldest.amount
            }
        }
}

class StatementViewModel(
    private val host: AgentHost,
    private val nowProvider: () -> Long = { System.currentTimeMillis() },
) {
    private val cached = DashboardFilterCache.getStatement(host)
    private val _state = MutableStateFlow(
        StatementUiState(
            selectedPreset = cached?.preset ?: DatePreset.LAST_7_DAYS,
            range = cached?.range ?: istRange(DatePreset.LAST_7_DAYS, nowProvider()),
        ),
    )
    val state: StateFlow<StatementUiState> = _state.asStateFlow()

    private var requestGeneration: Long = 0L
    private var activeJob: Job? = null

    suspend fun refreshWallet() {
        if (_state.value.refreshingWallet) return
        _state.update { it.copy(refreshingWallet = true) }
        try {
            val w = host.call(AppRoutes.appGetWallet(), AppGetWalletResponse.serializer())
            _state.update { it.copy(wallet = w, refreshingWallet = false) }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(refreshingWallet = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(refreshingWallet = false) }
        }
    }

    suspend fun loadInitial() {
        coroutineScope {
            val walletDef = async {
                runCatching { host.call(AppRoutes.appGetWallet(), AppGetWalletResponse.serializer()) }.getOrNull()
            }
            fetchPage(cursor = null, reset = true, sameRangeRefresh = true)
            walletDef.await()?.let { w -> _state.update { it.copy(wallet = w) } }
        }
    }

    suspend fun loadMore() {
        val current = _state.value
        val cursor = current.nextCursor ?: return
        if (current.loading || current.refreshing) return
        fetchPage(cursor = cursor, reset = false, sameRangeRefresh = false)
    }

    suspend fun applyRange(preset: DatePreset, customRange: IstDateRange?) {
        val nextRange = if (preset == DatePreset.CUSTOM && customRange != null) {
            customRange
        } else {
            istRange(preset, nowProvider())
        }
        val sameRange = _state.value.range == nextRange
        _state.update { it.copy(selectedPreset = preset, range = nextRange) }
        DashboardFilterCache.setStatement(host, CachedStatementRange(preset = preset, range = nextRange))
        fetchPage(cursor = null, reset = true, sameRangeRefresh = sameRange)
    }

    fun dismissOutcomeError() {
        _state.update { it.copy(outcomeError = null) }
    }

    private suspend fun fetchPage(cursor: String?, reset: Boolean, sameRangeRefresh: Boolean) {
        if (reset) {
            activeJob?.cancel()
        }
        val myGen = if (reset) ++requestGeneration else requestGeneration
        val callJob = Job(currentCoroutineContext()[Job])
        activeJob = callJob
        val snapshot = _state.value
        val keepExisting = reset && sameRangeRefresh && snapshot.items.isNotEmpty()
        _state.update {
            it.copy(
                loading = !keepExisting,
                refreshing = keepExisting,
                error = null,
                items = if (reset && !keepExisting) emptyList() else it.items,
                nextCursor = if (reset && !keepExisting) null else it.nextCursor,
            )
        }
        try {
            withContext(callJob) {
                val path = buildQueryPath(
                    AppRoutes.appGetWalletStatement().path,
                    listOf(
                        "from" to istDayStartIso(snapshot.range.from),
                        "to" to istDayEndIso(snapshot.range.to),
                        "cursor" to cursor,
                        "limit" to "25",
                        "sort" to "date",
                        "direction" to "desc",
                    ),
                )
                val response = host.call(
                    AppRoutes.appGetWalletStatement(),
                    AppGetWalletStatementResponse.serializer(),
                    pathOverride = path,
                )
                if (myGen != requestGeneration) return@withContext
                _state.update { cur ->
                    val mergedMap = LinkedHashMap<String, AppGetWalletStatementResponseItemsItem>()
                    if (!reset) {
                        cur.items.forEach { mergedMap[it.id] = it }
                    }
                    response.items.forEach { mergedMap[it.id] = it }
                    cur.copy(
                        items = mergedMap.values.toList(),
                        nextCursor = response.nextCursor?.takeIf { it.isNotBlank() },
                        loading = false,
                        refreshing = false,
                        error = null,
                    )
                }
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            if (myGen != requestGeneration) return
            handlePossibleExpiry(host, t)
            val err = t.toUiError()
            _state.update {
                it.copy(
                    loading = false,
                    refreshing = false,
                    error = err,
                    outcomeError = err,
                )
            }
        } finally {
            callJob.complete()
        }
    }
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

data class ProfileUiState(
    val loading: Boolean = false,
    val profile: AppGetProfileResponse? = null,
    val details: AppGetProfileDetailsResponse? = null,
    val terms: List<AppGetProfileTermsResponseDocumentsItem> = emptyList(),
    val referrals: AppGetProfileReferralsResponse? = null,
    val referralsLoading: Boolean = false,
    val acceptingDocument: String? = null,
    val biometricBusy: Boolean = false,
    val biometricError: BiometricResult.Failed? = null,
    val signingOut: Boolean = false,
    val sessionAgentCode: String? = null,
    val error: UiError? = null,
    val outcomeError: UiError? = null,
    val outcomeSuccessMessage: String? = null,
)

class ProfileViewModel(private val host: AgentHost) {
    private val biometric = host.biometric
    val biometricState = biometric?.state

    private val _state = MutableStateFlow(
        ProfileUiState(
            sessionAgentCode = (host.session.state.value as? SessionState.Active)?.agentCode,
        ),
    )
    val state: StateFlow<ProfileUiState> = _state.asStateFlow()

    private var referralsRequest = 0

    suspend fun load() {
        val agentCode = (host.session.state.value as? SessionState.Active)?.agentCode
        _state.update { it.copy(loading = true, error = null, sessionAgentCode = agentCode) }
        try {
            coroutineScope {
                val profileDef = async { host.call(AppRoutes.appGetProfile(), AppGetProfileResponse.serializer()) }
                val detailsDef = async { host.call(AppRoutes.appGetProfileDetails(), AppGetProfileDetailsResponse.serializer()) }
                val termsDef = async { host.call(AppRoutes.appGetProfileTerms(), AppGetProfileTermsResponse.serializer()) }
                val profile = profileDef.await()
                val details = detailsDef.await()
                val terms = termsDef.await()
                _state.update {
                    it.copy(
                        loading = false,
                        profile = profile,
                        details = details,
                        terms = terms.documents,
                        error = null,
                    )
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            val err = t.toUiError()
            _state.update {
                it.copy(
                    loading = false,
                    error = err,
                    outcomeError = err,
                )
            }
        }
    }

    suspend fun acceptTerms(document: AppGetProfileTermsResponseDocumentsItemDocument, version: String) {
        if (_state.value.acceptingDocument != null) return
        val reqDoc = when (document) {
            AppGetProfileTermsResponseDocumentsItemDocument.TERMS -> AppAcceptProfileTermsRequestDocument.TERMS
            AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS -> AppAcceptProfileTermsRequestDocument.REFERRAL_TERMS
        }
        _state.update { it.copy(acceptingDocument = document.name) }
        try {
            val body = AppJson.encodeToString(AppAcceptProfileTermsRequest(document = reqDoc, version = version))
            val res = host.call(
                AppRoutes.appAcceptProfileTerms(),
                AppAcceptProfileTermsResponse.serializer(),
                jsonBody = body,
            )
            val updated = res.documents.map { item ->
                AppGetProfileTermsResponseDocumentsItem(
                    document = when (item.document.name) {
                        "REFERRAL_TERMS" -> AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS
                        else -> AppGetProfileTermsResponseDocumentsItemDocument.TERMS
                    },
                    currentVersion = item.currentVersion,
                    acceptedVersion = item.acceptedVersion,
                    acceptedAt = item.acceptedAt,
                )
            }
            _state.update {
                it.copy(
                    acceptingDocument = null,
                    terms = updated,
                    outcomeSuccessMessage = "Terms accepted.",
                )
            }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    acceptingDocument = null,
                    outcomeError = t.toUiError(),
                )
            }
        }
    }

    suspend fun setBiometricEnabled(enabled: Boolean) {
        val biometric = biometric ?: return
        val current = biometric.state.value
        if (!current.available || current.enabled == enabled || _state.value.biometricBusy) return

        _state.update { it.copy(biometricBusy = true, biometricError = null) }
        try {
            val result = if (enabled) biometric.enable() else biometric.disable()
            if (result is BiometricResult.Failed) {
                _state.update { it.copy(biometricError = result) }
            }
        } finally {
            _state.update { it.copy(biometricBusy = false) }
        }
    }

    suspend fun loadReferrals(page: Int = 1) {
        val request = ++referralsRequest
        _state.update { it.copy(referralsLoading = true, error = null) }
        try {
            val path = buildQueryPath(
                AppRoutes.appGetProfileReferrals().path,
                listOf("page" to page.toString()),
            )
            val res = host.call(
                AppRoutes.appGetProfileReferrals(),
                AppGetProfileReferralsResponse.serializer(),
                pathOverride = path,
            )
            if (request != referralsRequest) return
            _state.update { it.copy(referralsLoading = false, referrals = res, error = null) }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == referralsRequest) { _state.update { it.copy(referralsLoading = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != referralsRequest) return
            val err = t.toUiError()
            _state.update { it.copy(referralsLoading = false, error = err, outcomeError = err) }
        }
    }

    suspend fun signOut() {
        if (_state.value.signingOut) return
        _state.update { it.copy(signingOut = true) }
        try {
            // The host locks the device session even when the server call fails.
            host.navigator.signOut()
        } finally {
            _state.update { it.copy(signingOut = false) }
        }
    }

    fun dismissOutcome() {
        _state.update { it.copy(outcomeError = null, outcomeSuccessMessage = null, biometricError = null) }
    }
}

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------

data class ReceiptUiState(
    val loading: Boolean = false,
    val receipt: ReceiptModel? = null,
    val serviceCode: String? = null,
    val transactionId: String? = null,
    val error: UiError? = null,
)

class ReceiptViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(ReceiptUiState())
    val state: StateFlow<ReceiptUiState> = _state.asStateFlow()

    private var loadRequest = 0

    suspend fun load(transactionId: String) {
        val request = ++loadRequest
        _state.update { it.copy(loading = true, error = null) }
        try {
            val response = host.call(
                AppRoutes.appGetTransaction(transactionId),
                AppGetTransactionResponse.serializer(),
            )
            if (request != loadRequest) return
            _state.update {
                it.copy(
                    loading = false,
                    receipt = response.toReceiptModel(host.language.value),
                    serviceCode = response.service.serviceCode(),
                    transactionId = response.id,
                    error = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == loadRequest) { _state.update { it.copy(loading = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != loadRequest) return
            _state.update {
                it.copy(
                    loading = false,
                    error = t.toUiError(),
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Commission & Devices
// ---------------------------------------------------------------------------

enum class CommissionTab {
    PLAN,
    EARNINGS,
}

data class CommissionUiState(
    val loading: Boolean = false,
    val selectedTab: CommissionTab = CommissionTab.PLAN,
    val preset: DatePreset = DatePreset.THIS_MONTH,
    val range: IstDateRange = istRange(DatePreset.THIS_MONTH),
    val plan: AppGetCommissionPlanResponse? = null,
    val earnings: AppGetCommissionEarningsResponse? = null,
    val error: UiError? = null,
)

class CommissionViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(CommissionUiState())
    val state: StateFlow<CommissionUiState> = _state.asStateFlow()

    private var loadRequest = 0

    fun selectTab(tab: CommissionTab) {
        _state.update { it.copy(selectedTab = tab) }
    }

    suspend fun load(preset: DatePreset = _state.value.preset) {
        val range = istRange(preset)
        val request = ++loadRequest
        _state.update { it.copy(loading = true, preset = preset, range = range, error = null) }
        try {
            coroutineScope {
                val planDef = async {
                    host.call(AppRoutes.appGetCommissionPlan(), AppGetCommissionPlanResponse.serializer())
                }
                val earningsPath = buildQueryPath(
                    AppRoutes.appGetCommissionEarnings().path,
                    listOf("from" to range.from, "to" to range.to),
                )
                val earningsDef = async {
                    host.call(
                        AppRoutes.appGetCommissionEarnings(),
                        AppGetCommissionEarningsResponse.serializer(),
                        pathOverride = earningsPath,
                    )
                }
                val plan = planDef.await()
                val earnings = earningsDef.await()
                if (request != loadRequest) return@coroutineScope
                _state.update {
                    it.copy(
                        loading = false,
                        plan = plan,
                        earnings = earnings,
                        error = null,
                    )
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == loadRequest) { _state.update { it.copy(loading = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != loadRequest) return
            _state.update {
                it.copy(
                    loading = false,
                    error = t.toUiError(),
                )
            }
        }
    }
}

enum class DevicesTab {
    ORDERS,
    SUBSCRIPTION,
    DISPATCH,
}

data class DispatchFieldErrors(
    val order: String? = null,
    val mobile: String? = null,
    val shipping: String? = null,
    val quantity: String? = null,
) {
    val hasErrors: Boolean
        get() = order != null || mobile != null || shipping != null || quantity != null
}

data class PendingDispatchState(
    val idempotencyKey: String,
    val dispatchId: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
)

data class DevicesUiState(
    val loading: Boolean = false,
    val isDistributor: Boolean = false,
    val selectedTab: DevicesTab = DevicesTab.ORDERS,
    val bookings: AppListDeviceBookingsResponse? = null,
    val catalogue: AppListDeviceCatalogueResponse? = null,
    val error: UiError? = null,
    val subscriptions: List<AppListDeviceSubscriptionsResponseItemsItem> = emptyList(),
    val subscriptionsLoaded: Boolean = false,
    val subscriptionsNextCursor: String? = null,
    val subscriptionsLoading: Boolean = false,
    val subscriptionsLoadingMore: Boolean = false,
    val subscriptionsError: UiError? = null,
    val dispatches: List<AppListDeviceDispatchesResponseItemsItem> = emptyList(),
    val dispatchesLoaded: Boolean = false,
    val dispatchesNextCursor: String? = null,
    val dispatchesLoading: Boolean = false,
    val dispatchesLoadingMore: Boolean = false,
    val dispatchesError: UiError? = null,
    val selectedBookingId: String? = null,
    val dispatchMobile: String = "",
    val dispatchLookingUp: Boolean = false,
    val dispatchRecipient: AppLookupDispatchRecipientResponse? = null,
    val dispatchShipping: String = "",
    val dispatchQuantity: String = "1",
    val dispatchFieldErrors: DispatchFieldErrors = DispatchFieldErrors(),
    val dispatchSubmitting: Boolean = false,
    val pendingDispatch: PendingDispatchState? = null,
    val dispatchOutcomeError: UiError? = null,
    val activeDispatchReceipt: ReceiptModel? = null,
    val dispatchDetailLoading: Boolean = false,
    // APP-14 device booking state
    val agentName: String = "",
    val walletAvailablePaise: Long? = null,
    val walletLoading: Boolean = false,
    val bookingDraft: DeviceBookingDraft? = null,
    val bookingFieldErrors: DeviceBookingFieldErrors = DeviceBookingFieldErrors(),
    val bookingProblem: String? = null,
    val bookingSubmitting: Boolean = false,
    val bookingAttemptKey: String? = null,
    val bookingResult: DeviceBookingResult? = null,
    val pendingBooking: PendingDeviceBookingUi? = null,
    val detailBookingId: String? = null,
    val detailBookingLoading: Boolean = false,
    val detailBooking: AppGetDeviceBookingResponse? = null,
    val detailBookingError: UiError? = null,
) {
    val eligibleBookings: List<AppListDeviceBookingsResponseItemsItem>
        get() = bookings?.items.orEmpty().filter { (it.remainingQuantity ?: 0L) > 0L }
}

class DevicesViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(DevicesUiState())
    val state: StateFlow<DevicesUiState> = _state.asStateFlow()
    private var lastDispatchAction: MoneyAction<AppDispatchDevicesRequest, AppDispatchDevicesResponse>? = null
    private var bookingAttemptPayload: String? = null
    /** Booking id per idempotency key, so a status check never reads another booking. */
    private val bookingIds = mutableMapOf<String, String>()
    private val bookingStrings get() = DeviceBookingStrings.forLang(host.language.value)

    private fun strings(): DashboardMessageSet = DashboardStrings.forLang(host.language.value)

    private var subscriptionsRequest = 0

    private var dispatchesRequest = 0

    private var dispatchDetailRequest = 0

    suspend fun load() {
        _state.update { it.copy(loading = true, error = null) }
        try {
            coroutineScope {
                val bookingsDef = async {
                    host.call(
                        AppRoutes.appListDeviceBookings(),
                        AppListDeviceBookingsResponse.serializer(),
                    )
                }
                val catalogueDef = async {
                    host.call(
                        AppRoutes.appListDeviceCatalogue(),
                        AppListDeviceCatalogueResponse.serializer(),
                    )
                }
                val profileDef = async {
                    runCatching {
                        host.call(
                            AppRoutes.appGetProfile(),
                            AppGetProfileResponse.serializer(),
                        )
                    }.getOrNull()
                }
                val walletDef = async {
                    runCatching {
                        host.call(
                            AppRoutes.appGetWallet(),
                            AppGetWalletResponse.serializer(),
                        )
                    }.getOrNull()
                }
                val bookings = bookingsDef.await()
                val catalogue = catalogueDef.await()
                val profile = profileDef.await()
                val wallet = walletDef.await()
                val isDistributor = profile?.role == "distributor"
                val savedPending = host.money.pendingRecords("devices").firstOrNull()
                _state.update { cur ->
                    val eligible = bookings.items.filter { (it.remainingQuantity ?: 0L) > 0L }
                    val selectedOrder = cur.selectedBookingId
                        ?.takeIf { id -> eligible.any { it.id == id } }
                        ?: eligible.firstOrNull()?.id
                    val nextTab = if (cur.selectedTab == DevicesTab.DISPATCH && !isDistributor) {
                        DevicesTab.ORDERS
                    } else {
                        cur.selectedTab
                    }
                    cur.copy(
                        loading = false,
                        isDistributor = isDistributor,
                        agentName = profile?.name.orEmpty(),
                        walletAvailablePaise = wallet?.available ?: wallet?.balance,
                        selectedTab = nextTab,
                        bookings = bookings,
                        catalogue = catalogue,
                        selectedBookingId = selectedOrder,
                        pendingBooking = savedPending?.let { PendingDeviceBookingUi(record = it) },
                        error = null,
                    )
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    loading = false,
                    error = t.toUiError(),
                )
            }
        }
    }

    fun selectTab(tab: DevicesTab) {
        if (tab == DevicesTab.DISPATCH && !_state.value.isDistributor) return
        _state.update { it.copy(selectedTab = tab) }
    }

    suspend fun loadSubscriptions(reset: Boolean = true) {
        val current = _state.value
        if (!reset && (current.subscriptionsLoading || current.subscriptionsLoadingMore)) return
        val cursor = if (reset) null else current.subscriptionsNextCursor ?: return
        val request = ++subscriptionsRequest
        _state.update {
            it.copy(
                subscriptionsLoading = reset,
                subscriptionsLoadingMore = !reset,
                subscriptionsError = if (reset) null else it.subscriptionsError,
            )
        }
        try {
            val path = buildQueryPath(
                AppRoutes.appListDeviceSubscriptions().path,
                listOf(
                    "cursor" to cursor,
                    "limit" to "25",
                ),
            )
            val response = host.call(
                AppRoutes.appListDeviceSubscriptions(),
                AppListDeviceSubscriptionsResponse.serializer(),
                pathOverride = path,
            )
            if (request != subscriptionsRequest) return
            _state.update { cur ->
                val merged = LinkedHashMap<String, AppListDeviceSubscriptionsResponseItemsItem>()
                if (!reset) cur.subscriptions.forEach { merged[it.id] = it }
                response.items.forEach { merged[it.id] = it }
                cur.copy(
                    subscriptions = merged.values.toList(),
                    subscriptionsLoaded = true,
                    subscriptionsNextCursor = response.nextCursor?.takeIf { it.isNotBlank() },
                    subscriptionsLoading = false,
                    subscriptionsLoadingMore = false,
                    subscriptionsError = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == subscriptionsRequest) { _state.update { it.copy(subscriptionsLoading = false, subscriptionsLoadingMore = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != subscriptionsRequest) return
            _state.update {
                it.copy(
                    subscriptionsLoading = false,
                    subscriptionsLoadingMore = false,
                    subscriptionsError = t.toUiError(),
                )
            }
        }
    }

    suspend fun loadMoreSubscriptions() {
        loadSubscriptions(reset = false)
    }

    suspend fun loadDispatches(reset: Boolean = true) {
        if (!_state.value.isDistributor) return
        val current = _state.value
        if (!reset && (current.dispatchesLoading || current.dispatchesLoadingMore)) return
        val cursor = if (reset) null else current.dispatchesNextCursor ?: return
        val request = ++dispatchesRequest
        _state.update {
            it.copy(
                dispatchesLoading = reset,
                dispatchesLoadingMore = !reset,
                dispatchesError = if (reset) null else it.dispatchesError,
            )
        }
        try {
            val path = buildQueryPath(
                AppRoutes.appListDeviceDispatches().path,
                listOf(
                    "cursor" to cursor,
                    "limit" to "25",
                ),
            )
            val response = host.call(
                AppRoutes.appListDeviceDispatches(),
                AppListDeviceDispatchesResponse.serializer(),
                pathOverride = path,
            )
            if (request != dispatchesRequest) return
            _state.update { cur ->
                val merged = LinkedHashMap<String, AppListDeviceDispatchesResponseItemsItem>()
                if (!reset) cur.dispatches.forEach { merged[it.id] = it }
                response.items.forEach { merged[it.id] = it }
                cur.copy(
                    dispatches = merged.values.toList(),
                    dispatchesLoaded = true,
                    dispatchesNextCursor = response.nextCursor?.takeIf { it.isNotBlank() },
                    dispatchesLoading = false,
                    dispatchesLoadingMore = false,
                    dispatchesError = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == dispatchesRequest) { _state.update { it.copy(dispatchesLoading = false, dispatchesLoadingMore = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != dispatchesRequest) return
            _state.update {
                it.copy(
                    dispatchesLoading = false,
                    dispatchesLoadingMore = false,
                    dispatchesError = t.toUiError(),
                )
            }
        }
    }

    suspend fun loadMoreDispatches() {
        loadDispatches(reset = false)
    }

    fun selectBooking(bookingId: String) {
        _state.update {
            it.copy(
                selectedBookingId = bookingId,
                dispatchFieldErrors = it.dispatchFieldErrors.copy(order = null, quantity = null),
            )
        }
    }

    fun updateDispatchMobile(value: String) {
        val digits = value.filter { it.isDigit() }.take(10)
        _state.update {
            val changed = digits != it.dispatchMobile
            it.copy(
                dispatchMobile = digits,
                dispatchRecipient = if (changed) null else it.dispatchRecipient,
                dispatchFieldErrors = it.dispatchFieldErrors.copy(mobile = null),
            )
        }
    }

    fun updateDispatchShipping(value: String) {
        _state.update {
            it.copy(
                dispatchShipping = value.take(500),
                dispatchFieldErrors = it.dispatchFieldErrors.copy(shipping = null),
            )
        }
    }

    fun updateDispatchQuantity(value: String) {
        val digits = value.filter { it.isDigit() }.take(2)
        _state.update {
            it.copy(
                dispatchQuantity = digits,
                dispatchFieldErrors = it.dispatchFieldErrors.copy(quantity = null),
            )
        }
    }

    suspend fun lookupRecipient() {
        val current = _state.value
        if (!current.isDistributor || current.dispatchLookingUp) return
        val mobile = current.dispatchMobile.trim()
        if (!DISPATCH_MOBILE_REGEX.matches(mobile)) {
            _state.update {
                it.copy(
                    dispatchRecipient = null,
                    dispatchFieldErrors = it.dispatchFieldErrors.copy(mobile = strings().devices.dispatchMobileInvalid),
                )
            }
            return
        }
        _state.update {
            it.copy(
                dispatchLookingUp = true,
                dispatchRecipient = null,
                dispatchFieldErrors = it.dispatchFieldErrors.copy(mobile = null),
            )
        }
        try {
            val recipient = host.call(
                route = AppRoutes.appLookupDispatchRecipient(),
                responseSerializer = AppLookupDispatchRecipientResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppLookupDispatchRecipientRequest.serializer(),
                    AppLookupDispatchRecipientRequest(mobile = mobile),
                ),
            )
            _state.update {
                it.copy(
                    dispatchLookingUp = false,
                    dispatchRecipient = recipient,
                    dispatchFieldErrors = it.dispatchFieldErrors.copy(mobile = null),
                )
            }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    dispatchLookingUp = false,
                    dispatchRecipient = null,
                    dispatchFieldErrors = it.dispatchFieldErrors.copy(mobile = t.toUiError().message),
                )
            }
        }
    }

    suspend fun submitDispatch() {
        val current = _state.value
        if (!current.isDistributor || current.dispatchSubmitting) return
        val s = strings()
        val ds = s.devices
        val booking = current.eligibleBookings.firstOrNull { it.id == current.selectedBookingId }
        val orderError = if (booking == null) ds.dispatchOrderRequired else null
        val mobile = current.dispatchMobile.trim()
        val mobileError = when {
            !DISPATCH_MOBILE_REGEX.matches(mobile) -> ds.dispatchMobileInvalid
            current.dispatchRecipient == null -> ds.dispatchRecipientRequired
            else -> null
        }
        val shipping = current.dispatchShipping.trim()
        val shippingError = when {
            shipping.isEmpty() -> ds.dispatchShippingRequired
            shipping.length > 500 || !PRINTABLE_ASCII_REGEX.matches(shipping) -> ds.dispatchShippingInvalid
            else -> null
        }
        val maxQty = (booking?.remainingQuantity ?: 10L).coerceIn(1L, 10L)
        val parsedQty = current.dispatchQuantity.trim().toLongOrNull()
        val quantityError = if (booking != null && (parsedQty == null || parsedQty < 1L || parsedQty > maxQty)) {
            ds.dispatchQuantityInvalidFormat.format(maxQty)
        } else {
            null
        }
        val fieldErrors = DispatchFieldErrors(
            order = orderError,
            mobile = mobileError,
            shipping = shippingError,
            quantity = quantityError,
        )
        if (fieldErrors.hasErrors || booking == null || current.dispatchRecipient == null || parsedQty == null) {
            _state.update { it.copy(dispatchFieldErrors = fieldErrors) }
            return
        }
        val recipient = current.dispatchRecipient
        val action = MoneyAction(
            serviceId = "devices",
            route = AppRoutes.appDispatchDevices(),
            title = ds.dispatchTpinTitle,
            amountPaise = null,
            buildBody = { tpin ->
                AppDispatchDevicesRequest(
                    bookingId = booking.id,
                    recipientId = recipient.id,
                    shippingDetails = shipping,
                    quantity = parsedQty,
                    tpin = tpin,
                )
            },
            serializer = AppDispatchDevicesRequest.serializer(),
            responseSerializer = AppDispatchDevicesResponse.serializer(),
            stateOf = { resp ->
                when {
                    resp.status.equals("pending", ignoreCase = true) -> TxnState.PENDING
                    resp.status.equals("recorded", ignoreCase = true) -> TxnState.SUCCESS
                    else -> TxnState.FAILED
                }
            },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        lastDispatchAction = action
        val key = UUID.randomUUID().toString()
        _state.update {
            it.copy(
                dispatchSubmitting = true,
                dispatchFieldErrors = DispatchFieldErrors(),
                dispatchOutcomeError = null,
            )
        }
        val outcome = host.money.submit(action, key)
        handleDispatchOutcome(outcome, key)
    }

    suspend fun retryPendingDispatch() {
        val pending = _state.value.pendingDispatch ?: return
        val action = lastDispatchAction ?: return
        if (_state.value.dispatchSubmitting) return
        _state.update { it.copy(dispatchSubmitting = true, dispatchOutcomeError = null) }
        val outcome = host.money.submit(action, pending.idempotencyKey)
        handleDispatchOutcome(outcome, pending.idempotencyKey)
    }

    suspend fun checkPendingDispatchStatus() {
        val pending = _state.value.pendingDispatch ?: return
        if (pending.checking) return
        _state.update { it.copy(pendingDispatch = pending.copy(checking = true)) }
        try {
            val dispatchId = pending.dispatchId
            if (dispatchId != null) {
                val detail = host.call(
                    route = AppRoutes.appGetDeviceDispatch(dispatchId),
                    responseSerializer = AppGetDeviceDispatchResponse.serializer(),
                )
                applyResolvedDispatch(
                    id = detail.id,
                    bookingId = detail.bookingId,
                    device = detail.device,
                    recipientName = detail.recipientName,
                    quantity = detail.quantity,
                    shippingDetails = detail.shippingDetails,
                    status = detail.status,
                    createdAt = detail.createdAt,
                    message = detail.message,
                )
            } else {
                val found = host.call(
                    route = AppRoutes.appFindDeviceDispatch(pending.idempotencyKey),
                    responseSerializer = AppFindDeviceDispatchResponse.serializer(),
                )
                val d = found.dispatch
                if (d == null) {
                    _state.update { it.copy(pendingDispatch = pending.copy(checking = false)) }
                } else {
                    applyResolvedDispatch(
                        id = d.id,
                        bookingId = d.bookingId,
                        device = d.device,
                        recipientName = d.recipientName,
                        quantity = d.quantity,
                        shippingDetails = d.shippingDetails,
                        status = d.status,
                        createdAt = d.createdAt,
                        message = d.message,
                    )
                }
            }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    pendingDispatch = pending.copy(checking = false),
                    dispatchOutcomeError = t.toUiError(),
                )
            }
        }
    }

    suspend fun openDispatchDetail(id: String) {
        val request = ++dispatchDetailRequest
        _state.update { it.copy(dispatchDetailLoading = true, dispatchOutcomeError = null) }
        try {
            val detail = host.call(
                route = AppRoutes.appGetDeviceDispatch(id),
                responseSerializer = AppGetDeviceDispatchResponse.serializer(),
            )
            if (request != dispatchDetailRequest) return
            _state.update {
                it.copy(
                    dispatchDetailLoading = false,
                    activeDispatchReceipt = buildDispatchReceiptModel(
                        id = detail.id,
                        bookingId = detail.bookingId,
                        device = detail.device,
                        recipientName = detail.recipientName,
                        quantity = detail.quantity,
                        shippingDetails = detail.shippingDetails,
                        status = detail.status,
                        createdAt = detail.createdAt,
                        message = detail.message,
                        lang = host.language.value,
                    ),
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == dispatchDetailRequest) { _state.update { it.copy(dispatchDetailLoading = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != dispatchDetailRequest) return
            _state.update {
                it.copy(
                    dispatchDetailLoading = false,
                    dispatchOutcomeError = t.toUiError(),
                )
            }
        }
    }

    fun dismissDispatchReceipt() {
        _state.update { it.copy(activeDispatchReceipt = null) }
    }

    // -----------------------------------------------------------------------
    // APP-14 Device Booking (money flow)
    // -----------------------------------------------------------------------

    suspend fun refreshWallet() {
        _state.update { it.copy(walletLoading = true) }
        try {
            val wallet = host.call(AppRoutes.appGetWallet(), AppGetWalletResponse.serializer())
            _state.update { it.copy(walletLoading = false, walletAvailablePaise = wallet.available ?: wallet.balance) }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(walletLoading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(walletLoading = false) }
        }
    }

    fun startBooking(model: AppListDeviceCatalogueResponseItemsItem) {
        if (!model.available) return
        val recipient = _state.value.agentName
        _state.update {
            it.copy(
                bookingDraft = DeviceBookingDraft(model = model, quantity = 1, recipient = recipient),
                bookingFieldErrors = DeviceBookingFieldErrors(),
                bookingProblem = null,
                bookingResult = null,
            )
        }
    }

    fun dismissBookingDialog() {
        if (_state.value.bookingSubmitting) return
        _state.update { it.copy(bookingDraft = null, bookingFieldErrors = DeviceBookingFieldErrors(), bookingProblem = null) }
    }

    fun updateBookingQuantity(quantity: Int) {
        val clamped = quantity.coerceIn(1, 10)
        _state.update { cur ->
            val draft = cur.bookingDraft ?: return@update cur
            cur.copy(bookingDraft = draft.copy(quantity = clamped), bookingProblem = null)
        }
    }

    fun updateBookingField(field: String, value: String) {
        _state.update { cur ->
            val draft = cur.bookingDraft ?: return@update cur
            val nextDraft = when (field) {
                "recipient" -> draft.copy(recipient = value)
                "line1" -> draft.copy(line1 = value)
                "line2" -> draft.copy(line2 = value)
                "city" -> draft.copy(city = value)
                "state" -> draft.copy(state = value)
                "postalCode" -> draft.copy(postalCode = value)
                else -> draft
            }
            val nextErrors = when (field) {
                "recipient" -> cur.bookingFieldErrors.copy(recipient = null)
                "line1" -> cur.bookingFieldErrors.copy(line1 = null)
                "city" -> cur.bookingFieldErrors.copy(city = null)
                "state" -> cur.bookingFieldErrors.copy(state = null)
                "postalCode" -> cur.bookingFieldErrors.copy(postalCode = null)
                else -> cur.bookingFieldErrors
            }
            cur.copy(bookingDraft = nextDraft, bookingFieldErrors = nextErrors, bookingProblem = null)
        }
    }

    suspend fun submitBooking() {
        val cur = _state.value
        val draft = cur.bookingDraft ?: return
        if (cur.bookingSubmitting) return
        val errors = validateDeviceBookingDraft(draft, bookingStrings)
        if (errors.hasAny) {
            _state.update { it.copy(bookingFieldErrors = errors, bookingProblem = null) }
            return
        }
        // The same order is still unconfirmed: continue it with its own key, never as a new payment.
        val unfinished = host.money.pendingRecords("devices")
            .firstOrNull { it.bookingRequest()?.copy(tpin = "") == draft.toRequest("") }
        if (unfinished != null) {
            _state.update { it.copy(pendingBooking = PendingDeviceBookingUi(record = unfinished)) }
            resumePendingBooking()
            return
        }
        val sig = draft.payloadSignature()
        val key = if (bookingAttemptPayload == sig && !cur.bookingAttemptKey.isNullOrBlank()) {
            cur.bookingAttemptKey
        } else {
            UUID.randomUUID().toString().also {
                bookingAttemptPayload = sig
            }
        }
        _state.update {
            it.copy(
                bookingSubmitting = true,
                bookingAttemptKey = key,
                bookingProblem = null,
            )
        }
        val action = bookingAction(draft.totalPaise) { tpin -> draft.toRequest(tpin) }
        val outcome = host.money.submit(action, key)
        handleBookingOutcome(outcome, fallbackKey = key)
    }

    suspend fun resumePendingBooking() {
        val cur = _state.value
        val pending = cur.pendingBooking ?: return
        if (cur.bookingSubmitting) return
        val savedReq = pending.record.bookingRequest() ?: return
        _state.update { it.copy(bookingSubmitting = true, bookingProblem = null) }
        val action = bookingAction(savedReq.total) { tpin -> savedReq.copy(tpin = tpin) }
        val outcome = host.money.resume(pending.record, action)
        handleBookingOutcome(outcome, fallbackKey = pending.record.idempotencyKey)
    }

    private fun PendingMoneyRecord.bookingRequest(): AppCreateDeviceBookingRequest? = runCatching {
        AppJson.decodeFromString(AppCreateDeviceBookingRequest.serializer(), bodyWithoutTpinJson)
    }.getOrNull()

    private fun bookingAction(
        amountPaise: Long,
        buildBody: (String) -> AppCreateDeviceBookingRequest,
    ) = MoneyAction(
        serviceId = "devices",
        route = AppRoutes.appCreateDeviceBooking(),
        title = bookingStrings.confirmTpinTitle,
        amountPaise = amountPaise,
        buildBody = buildBody,
        serializer = AppCreateDeviceBookingRequest.serializer(),
        responseSerializer = AppCreateDeviceBookingResponse.serializer(),
        stateOf = { res ->
            when (res.status) {
                AppCreateDeviceBookingResponseStatus.PENDING -> TxnState.PENDING
                AppCreateDeviceBookingResponseStatus.FAILED,
                AppCreateDeviceBookingResponseStatus.CANCELLED,
                -> TxnState.FAILED
                AppCreateDeviceBookingResponseStatus.BOOKED,
                AppCreateDeviceBookingResponseStatus.DISPATCHED,
                AppCreateDeviceBookingResponseStatus.DELIVERED,
                AppCreateDeviceBookingResponseStatus.REFUNDED,
                -> TxnState.SUCCESS
            }
        },
        referenceOf = { it.id },
        messageOf = { it.message },
    )

    /** The unfinished booking to show: the one just tried, else the next one still saved. */
    private fun pendingBookingUi(preferredKey: String? = null): PendingDeviceBookingUi? {
        val records = host.money.pendingRecords("devices")
        val record = records.firstOrNull { it.idempotencyKey == preferredKey } ?: records.firstOrNull()
        return record?.let { PendingDeviceBookingUi(record = it) }
    }

    private suspend fun handleBookingOutcome(
        outcome: MoneyOutcome<AppCreateDeviceBookingResponse>,
        fallbackKey: String,
    ) {
        when (outcome) {
            is MoneyOutcome.Cancelled -> {
                _state.update { it.copy(bookingSubmitting = false) }
            }
            is MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(bookingSubmitting = false) }
                host.navigator.sessionExpired()
            }
            is MoneyOutcome.Success -> {
                bookingAttemptPayload = null
                bookingIds.remove(fallbackKey)
                val detail = outcome.response.toBookingDetailFallback()
                _state.update {
                    it.copy(
                        bookingSubmitting = false,
                        bookingDraft = null,
                        bookingAttemptKey = null,
                        pendingBooking = pendingBookingUi(),
                        bookingProblem = null,
                        bookingResult = DeviceBookingResult(
                            kind = DeviceBookingOutcomeKind.SUCCESS,
                            booking = detail,
                            message = outcome.message ?: outcome.response.message,
                            requestId = outcome.requestId,
                        ),
                    )
                }
                reloadBookingsAndCatalogue()
                refreshWallet()
            }
            is MoneyOutcome.Pending -> {
                outcome.response?.id?.let { bookingIds[fallbackKey] = it }
                _state.update {
                    it.copy(
                        bookingSubmitting = false,
                        bookingDraft = null,
                        bookingAttemptKey = fallbackKey,
                        pendingBooking = pendingBookingUi(fallbackKey),
                        bookingResult = DeviceBookingResult(
                            kind = DeviceBookingOutcomeKind.PENDING,
                            booking = outcome.response?.toBookingDetailFallback(),
                            message = outcome.message ?: outcome.response?.message ?: bookingStrings.pendingBannerMessage,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            is MoneyOutcome.Failed -> {
                val code = outcome.code
                val keepKey = code in setOf("REQUEST_IN_PROGRESS", "SERVICE_UNAVAILABLE", "SERVICE_NOT_ENABLED")
                if (!keepKey) {
                    bookingAttemptPayload = null
                }
                val isCatalogueStale = code in setOf("DEVICE_PRICE_CHANGED", "DEVICE_UNAVAILABLE", "DEVICE_NOT_FOUND")
                val isInsufficient = code == "INSUFFICIENT_BALANCE"
                val isTpinLocked = code == "TPIN_LOCKED"
                val problemText = when {
                    code == "DEVICE_PRICE_CHANGED" -> outcome.message ?: bookingStrings.priceChangedNotice
                    isInsufficient -> outcome.message ?: bookingStrings.insufficientBalanceNotice
                    isTpinLocked -> outcome.message ?: bookingStrings.tpinLockedNotice
                    else -> outcome.message ?: code
                }
                val mappedErrors = DeviceBookingFieldErrors(
                    recipient = outcome.fieldErrors["address.recipient"]?.firstOrNull() ?: outcome.fieldErrors["recipient"]?.firstOrNull(),
                    line1 = outcome.fieldErrors["address.line1"]?.firstOrNull() ?: outcome.fieldErrors["line1"]?.firstOrNull(),
                    city = outcome.fieldErrors["address.city"]?.firstOrNull() ?: outcome.fieldErrors["city"]?.firstOrNull(),
                    state = outcome.fieldErrors["address.state"]?.firstOrNull() ?: outcome.fieldErrors["state"]?.firstOrNull(),
                    postalCode = outcome.fieldErrors["address.postalCode"]?.firstOrNull() ?: outcome.fieldErrors["postalCode"]?.firstOrNull(),
                )
                if (isCatalogueStale || outcome.fieldErrors.isEmpty()) {
                    reloadBookingsAndCatalogue()
                }
                _state.update { now ->
                    // Show the current price: an old one would be refused again.
                    val draft = now.bookingDraft?.let { open ->
                        val latest = now.catalogue?.items?.firstOrNull { it.id == open.model.id && it.available }
                        if (isCatalogueStale) latest?.let { open.copy(model = it) } else open
                    }?.takeUnless { isTpinLocked }
                    now.copy(
                        bookingSubmitting = false,
                        bookingAttemptKey = if (keepKey) fallbackKey else null,
                        bookingFieldErrors = if (mappedErrors.hasAny) mappedErrors else now.bookingFieldErrors,
                        bookingProblem = if (mappedErrors.hasAny || draft == null) null else problemText,
                        bookingDraft = draft,
                        pendingBooking = pendingBookingUi(),
                        // With no form open (a retry from the banner), the result dialog carries the reason.
                        bookingResult = if (draft == null) {
                            DeviceBookingResult(
                                kind = DeviceBookingOutcomeKind.FAILED,
                                message = problemText,
                                requestId = outcome.requestId,
                                code = code,
                            )
                        } else {
                            now.bookingResult
                        },
                    )
                }
            }
        }
    }

    suspend fun checkPendingBookingStatus() {
        val pending = _state.value.pendingBooking
        if (pending?.checking == true) return
        val bookingId = pending?.record?.idempotencyKey?.let { bookingIds[it] }
        if (pending != null) {
            _state.update { it.copy(pendingBooking = pending.copy(checking = true)) }
        }
        try {
            if (bookingId != null) {
                val detail = host.call(
                    AppRoutes.appGetDeviceBooking(bookingId),
                    AppGetDeviceBookingResponse.serializer(),
                )
                val isFinal = detail.status != AppGetDeviceBookingResponseStatus.PENDING
                if (isFinal && pending != null) {
                    host.money.clearAfterFinalStatus(pending.record)
                    bookingAttemptPayload = null
                }
                val kind = when (detail.status) {
                    AppGetDeviceBookingResponseStatus.PENDING -> DeviceBookingOutcomeKind.PENDING
                    AppGetDeviceBookingResponseStatus.FAILED,
                    AppGetDeviceBookingResponseStatus.CANCELLED,
                    -> DeviceBookingOutcomeKind.FAILED
                    AppGetDeviceBookingResponseStatus.BOOKED,
                    AppGetDeviceBookingResponseStatus.DISPATCHED,
                    AppGetDeviceBookingResponseStatus.DELIVERED,
                    AppGetDeviceBookingResponseStatus.REFUNDED,
                    -> DeviceBookingOutcomeKind.SUCCESS
                }
                _state.update {
                    it.copy(
                        pendingBooking = if (isFinal) pendingBookingUi() else pending?.copy(checking = false),
                        bookingAttemptKey = if (isFinal) null else it.bookingAttemptKey,
                        bookingResult = DeviceBookingResult(kind = kind, booking = detail),
                    )
                }
                if (isFinal) {
                    reloadBookingsAndCatalogue()
                    refreshWallet()
                }
            } else {
                reloadBookingsAndCatalogue()
                _state.update {
                    it.copy(pendingBooking = pending?.copy(checking = false))
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    pendingBooking = pending?.copy(checking = false),
                    bookingProblem = t.toUiError().message,
                )
            }
        }
    }

    fun dismissBookingResult() {
        _state.update { it.copy(bookingResult = null) }
    }

    suspend fun openBookingDetail(id: String) {
        _state.update {
            it.copy(
                detailBookingId = id,
                detailBookingLoading = true,
                detailBooking = null,
                detailBookingError = null,
            )
        }
        try {
            val detail = host.call(
                AppRoutes.appGetDeviceBooking(id),
                AppGetDeviceBookingResponse.serializer(),
            )
            _state.update {
                if (it.detailBookingId != id) it
                else it.copy(detailBookingLoading = false, detailBooking = detail, detailBookingError = null)
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(detailBookingLoading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update {
                if (it.detailBookingId != id) it
                else it.copy(detailBookingLoading = false, detailBookingError = t.toUiError())
            }
        }
    }

    fun closeBookingDetail() {
        _state.update {
            it.copy(
                detailBookingId = null,
                detailBookingLoading = false,
                detailBooking = null,
                detailBookingError = null,
            )
        }
    }

    private suspend fun reloadBookingsAndCatalogue() {
        runCatching {
            coroutineScope {
                val bDef = async { host.call(AppRoutes.appListDeviceBookings(), AppListDeviceBookingsResponse.serializer()) }
                val cDef = async { host.call(AppRoutes.appListDeviceCatalogue(), AppListDeviceCatalogueResponse.serializer()) }
                val b = bDef.await()
                val c = cDef.await()
                _state.update { it.copy(bookings = b, catalogue = c) }
            }
        }
    }

    private fun AppCreateDeviceBookingResponse.toBookingDetailFallback(): AppGetDeviceBookingResponse =
        AppJson.decodeFromString(
            AppGetDeviceBookingResponse.serializer(),
            AppJson.encodeToString(AppCreateDeviceBookingResponse.serializer(), this),
        )

    fun dismissDispatchOutcomeError() {
        _state.update { it.copy(dispatchOutcomeError = null) }
    }

    private suspend fun handleDispatchOutcome(
        outcome: MoneyOutcome<AppDispatchDevicesResponse>,
        key: String,
    ) {
        when (outcome) {
            is MoneyOutcome.Cancelled -> {
                _state.update { it.copy(dispatchSubmitting = false) }
            }
            is MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(dispatchSubmitting = false) }
                host.navigator.sessionExpired()
            }
            is MoneyOutcome.Success -> {
                val r = outcome.response
                applyResolvedDispatch(
                    id = r.id,
                    bookingId = r.bookingId,
                    device = r.device,
                    recipientName = r.recipientName,
                    quantity = r.quantity,
                    shippingDetails = r.shippingDetails,
                    status = r.status,
                    createdAt = r.createdAt,
                    message = r.message,
                )
            }
            is MoneyOutcome.Pending -> {
                val resp = outcome.response
                _state.update {
                    it.copy(
                        dispatchSubmitting = false,
                        pendingDispatch = PendingDispatchState(
                            idempotencyKey = key,
                            dispatchId = resp?.id,
                            message = outcome.message ?: resp?.message ?: "",
                            requestId = outcome.requestId,
                            checking = false,
                        ),
                    )
                }
            }
            is MoneyOutcome.Failed -> {
                val mappedFields = mapDispatchFieldErrors(outcome.fieldErrors)
                _state.update {
                    it.copy(
                        dispatchSubmitting = false,
                        dispatchFieldErrors = mappedFields,
                        dispatchOutcomeError = if (mappedFields.hasErrors) {
                            null
                        } else {
                            UiError(
                                code = outcome.code,
                                message = outcome.message ?: strings().errorTitle,
                                requestId = outcome.requestId,
                            )
                        },
                    )
                }
            }
        }
    }

    private suspend fun applyResolvedDispatch(
        id: String,
        bookingId: String,
        device: String,
        recipientName: String,
        quantity: Long,
        shippingDetails: String,
        status: String,
        createdAt: String,
        message: String,
    ) {
        if (status.equals("pending", ignoreCase = true)) {
            _state.update { cur ->
                cur.copy(
                    dispatchSubmitting = false,
                    pendingDispatch = cur.pendingDispatch?.copy(
                        dispatchId = id,
                        message = message,
                        checking = false,
                    ),
                )
            }
            return
        }
        val receipt = buildDispatchReceiptModel(
            id = id,
            bookingId = bookingId,
            device = device,
            recipientName = recipientName,
            quantity = quantity,
            shippingDetails = shippingDetails,
            status = status,
            createdAt = createdAt,
            message = message,
            lang = host.language.value,
        )
        _state.update { cur ->
            val updatedBookings = cur.bookings?.let { list ->
                list.copy(
                    items = list.items.map { b ->
                        val rem = b.remainingQuantity
                        if (b.id == bookingId && rem != null) {
                            b.copy(remainingQuantity = (rem - quantity).coerceAtLeast(0L))
                        } else {
                            b
                        }
                    },
                )
            }
            val nextSelected = updatedBookings?.items
                ?.firstOrNull { (it.remainingQuantity ?: 0L) > 0L }
                ?.id
            cur.copy(
                bookings = updatedBookings,
                selectedBookingId = nextSelected,
                dispatchMobile = "",
                dispatchRecipient = null,
                dispatchShipping = "",
                dispatchQuantity = "1",
                dispatchFieldErrors = DispatchFieldErrors(),
                dispatchSubmitting = false,
                pendingDispatch = null,
                dispatchOutcomeError = null,
                activeDispatchReceipt = receipt,
            )
        }
        loadDispatches(reset = true)
    }

    private fun mapDispatchFieldErrors(fieldErrors: Map<String, List<String>>): DispatchFieldErrors {
        if (fieldErrors.isEmpty()) return DispatchFieldErrors()
        return DispatchFieldErrors(
            order = fieldErrors["bookingId"]?.firstOrNull(),
            mobile = fieldErrors["recipientId"]?.firstOrNull() ?: fieldErrors["mobile"]?.firstOrNull(),
            shipping = fieldErrors["shippingDetails"]?.firstOrNull(),
            quantity = fieldErrors["quantity"]?.firstOrNull(),
        )
    }

    private companion object {
        val DISPATCH_MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
        val PRINTABLE_ASCII_REGEX = Regex("^[ -~]{1,500}$")
    }
}

private fun buildDispatchReceiptModel(
    id: String,
    bookingId: String,
    device: String,
    recipientName: String,
    quantity: Long,
    shippingDetails: String,
    status: String,
    createdAt: String,
    message: String,
    lang: String,
): ReceiptModel {
    val s = DashboardStrings.forLang(lang)
    val ds = s.devices
    val receiptStatus = when {
        status.equals("pending", ignoreCase = true) -> ReceiptStatus.PENDING
        status.equals("recorded", ignoreCase = true) -> ReceiptStatus.SUCCESS
        else -> ReceiptStatus.FAILED
    }
    return ReceiptModel(
        title = ds.dispatchReceiptTitle,
        status = receiptStatus,
        amountPaise = null,
        rows = listOf(
            ReceiptRow("device", ds.dispatchDeviceLabel, device, ReceiptAudience.Customer),
            ReceiptRow("recipient", ds.dispatchRecipientLabel, recipientName, ReceiptAudience.Customer),
            ReceiptRow("quantity", s.deviceQuantityLabel, quantity.toString(), ReceiptAudience.Customer),
            ReceiptRow("shipping", ds.dispatchShippingLabel, shippingDetails, ReceiptAudience.Customer),
            ReceiptRow("bookingId", ds.dispatchBookingIdLabel, bookingId, ReceiptAudience.Agent),
        ),
        reference = id,
        occurredAtMillis = parseIsoMillis(createdAt),
        message = message.takeIf { it.isNotBlank() },
    )
}

data class SecurityChangeUiState(
    val busy: Boolean = false,
    val otpSending: Boolean = false,
    val otpChallengeId: String? = null,
    val otpResendInSeconds: Int? = null,
    val otpSendsLeft: Int? = null,
    val currentPasswordError: String? = null,
    val newPasswordError: String? = null,
    val confirmPasswordError: String? = null,
    val otpError: String? = null,
    val newTpinError: String? = null,
    val confirmTpinError: String? = null,
    val outcomeSuccessTitle: String? = null,
    val outcomeSuccessMessage: String? = null,
    val outcomeError: UiError? = null,
)

class SecurityChangeViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(SecurityChangeUiState())
    val state: StateFlow<SecurityChangeUiState> = _state.asStateFlow()

    fun clearPasswordErrors() {
        _state.update {
            it.copy(
                currentPasswordError = null,
                newPasswordError = null,
                confirmPasswordError = null,
            )
        }
    }

    fun clearTpinErrors() {
        _state.update {
            it.copy(
                otpError = null,
                newTpinError = null,
                confirmTpinError = null,
            )
        }
    }

    fun tickResendTimer() {
        _state.update { current ->
            val left = current.otpResendInSeconds ?: return@update current
            if (left <= 1) current.copy(otpResendInSeconds = null)
            else current.copy(otpResendInSeconds = left - 1)
        }
    }

    fun dismissOutcome() {
        _state.update {
            it.copy(
                outcomeSuccessTitle = null,
                outcomeSuccessMessage = null,
                outcomeError = null,
            )
        }
    }

    suspend fun submitPasswordChange(
        currentPassword: String,
        newPassword: String,
        confirmPassword: String,
        lang: String = host.language.value,
    ): Boolean {
        if (_state.value.busy) return false
        val strings = SecurityChangeStrings.forLang(lang)
        val currentErr = if (currentPassword.isEmpty()) strings.currentPasswordRequired else null
        val newErr = if (!NewPasswordRule.isValid(newPassword)) strings.newPasswordTooShort else null
        val confirmErr = if (confirmPassword != newPassword) strings.confirmPasswordMismatch else null
        if (currentErr != null || newErr != null || confirmErr != null) {
            _state.update {
                it.copy(
                    currentPasswordError = currentErr,
                    newPasswordError = newErr,
                    confirmPasswordError = confirmErr,
                )
            }
            return false
        }
        _state.update {
            it.copy(
                busy = true,
                currentPasswordError = null,
                newPasswordError = null,
                confirmPasswordError = null,
                outcomeError = null,
            )
        }
        return try {
            val body = AppJson.encodeToString(AppChangePasswordRequest(currentPassword, newPassword))
            val res = host.call(
                AppRoutes.appChangePassword(),
                AppChangePasswordResponse.serializer(),
                jsonBody = body,
            )
            host.session.updateTokens(res.accessToken, res.refreshToken, res.expiresIn, res.agentCode)
            _state.update {
                it.copy(
                    busy = false,
                    outcomeSuccessTitle = strings.passwordChangedTitle,
                    outcomeSuccessMessage = strings.passwordChangedMessage,
                )
            }
            true
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            applyPasswordError(t, strings)
            false
        }
    }

    suspend fun sendTpinOtp() {
        if (_state.value.otpSending || _state.value.busy) return
        _state.update { it.copy(otpSending = true, otpError = null, outcomeError = null) }
        try {
            val res = host.call(
                AppRoutes.appIssueTpinChangeOtp(),
                AppIssueTpinChangeOtpResponse.serializer(),
            )
            _state.update {
                it.copy(
                    otpSending = false,
                    otpChallengeId = res.id,
                    otpResendInSeconds = res.resendIn?.toInt(),
                    otpSendsLeft = res.sendsLeft.toInt(),
                    otpError = null,
                )
            }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    otpSending = false,
                    outcomeError = t.toUiError(),
                )
            }
        }
    }

    suspend fun submitTpinChange(
        otp: String,
        newTpin: String,
        confirmTpin: String,
        lang: String = host.language.value,
    ): Boolean {
        if (_state.value.busy) return false
        val strings = SecurityChangeStrings.forLang(lang)
        val challengeId = _state.value.otpChallengeId
        val otpErr = when {
            challengeId == null -> strings.tpinChangeOtpHelp
            otp.length != 6 || !otp.all(Char::isDigit) -> strings.otpRequiredError
            else -> null
        }
        val newErr = if (newTpin.length != 6 || !newTpin.all(Char::isDigit)) strings.tpinSixDigitsError else null
        val confirmErr = if (confirmTpin != newTpin) strings.tpinConfirmMismatchError else null
        if (otpErr != null || newErr != null || confirmErr != null) {
            _state.update {
                it.copy(
                    otpError = otpErr,
                    newTpinError = newErr,
                    confirmTpinError = confirmErr,
                )
            }
            return false
        }
        _state.update {
            it.copy(
                busy = true,
                otpError = null,
                newTpinError = null,
                confirmTpinError = null,
                outcomeError = null,
            )
        }
        return try {
            val body = AppJson.encodeToString(AppChangeTpinRequest(id = challengeId!!, code = otp, newTpin = newTpin))
            val res = host.call(
                AppRoutes.appChangeTpin(),
                AppChangeTpinResponse.serializer(),
                jsonBody = body,
            )
            host.session.updateTokens(res.accessToken, res.refreshToken, res.expiresIn, res.agentCode)
            host.onTpinConfigured()
            _state.update {
                it.copy(
                    busy = false,
                    otpChallengeId = null,
                    outcomeSuccessTitle = strings.tpinChangedTitle,
                    outcomeSuccessMessage = strings.tpinChangedMessage,
                )
            }
            true
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            applyTpinError(t, strings)
            false
        }
    }

    suspend fun submitTpinSetup(
        newTpin: String,
        confirmTpin: String,
        lang: String = host.language.value,
    ): Boolean {
        if (_state.value.busy) return false
        val strings = SecurityChangeStrings.forLang(lang)
        val newErr = if (newTpin.length != 6 || !newTpin.all(Char::isDigit)) strings.tpinSixDigitsError else null
        val confirmErr = if (confirmTpin != newTpin) strings.tpinConfirmMismatchError else null
        if (newErr != null || confirmErr != null) {
            _state.update {
                it.copy(
                    newTpinError = newErr,
                    confirmTpinError = confirmErr,
                )
            }
            return false
        }
        _state.update {
            it.copy(
                busy = true,
                newTpinError = null,
                confirmTpinError = null,
                outcomeError = null,
            )
        }
        return try {
            val body = AppJson.encodeToString(AppSetupTpinRequest(tpin = newTpin))
            val res = host.call(
                AppRoutes.appSetupTpin(),
                AppSetupTpinResponse.serializer(),
                jsonBody = body,
            )
            host.session.updateTokens(res.accessToken, res.refreshToken, res.expiresIn, res.agentCode)
            host.onTpinConfigured()
            _state.update {
                it.copy(
                    busy = false,
                    outcomeSuccessTitle = strings.tpinSetupTitleSuccess,
                    outcomeSuccessMessage = strings.tpinSetupMessageSuccess,
                )
            }
            true
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            applyTpinError(t, strings)
            false
        }
    }

    private fun applyPasswordError(t: Throwable, strings: SecurityChangeMessageSet) {
        val ex = t as? AgentCallException
        val currentField = ex?.fieldErrors?.get("currentPassword")?.firstOrNull()
        val newField = ex?.fieldErrors?.get("newPassword")?.firstOrNull()
        val baseMsg = ex?.message?.takeIf { it.isNotBlank() }
        val withAttempts = if (baseMsg != null && ex?.attemptsLeft != null) {
            "$baseMsg (${String.format(strings.attemptsLeftFormat, ex.attemptsLeft)})"
        } else {
            baseMsg
        }
        when {
            currentField != null || ex?.code == "INVALID_CREDENTIALS" -> _state.update {
                it.copy(busy = false, currentPasswordError = currentField ?: withAttempts)
            }
            newField != null || ex?.code == "WEAK_PASSWORD" -> _state.update {
                it.copy(busy = false, newPasswordError = newField ?: baseMsg)
            }
            else -> _state.update {
                it.copy(busy = false, outcomeError = t.toUiError())
            }
        }
    }

    private fun applyTpinError(t: Throwable, strings: SecurityChangeMessageSet) {
        val ex = t as? AgentCallException
        val otpField = ex?.fieldErrors?.get("code")?.firstOrNull()
        val tpinField = ex?.fieldErrors?.get("newTpin")?.firstOrNull()
            ?: ex?.fieldErrors?.get("tpin")?.firstOrNull()
        val baseMsg = ex?.message?.takeIf { it.isNotBlank() }
        val withAttempts = if (baseMsg != null && ex?.attemptsLeft != null) {
            "$baseMsg (${String.format(strings.attemptsLeftFormat, ex.attemptsLeft)})"
        } else {
            baseMsg
        }
        when {
            ex?.code == "OTP_LIMIT_REACHED" -> _state.update {
                it.copy(busy = false, otpChallengeId = null, outcomeError = t.toUiError())
            }
            otpField != null || ex?.code == "OTP_INVALID" || ex?.code == "OTP_EXPIRED" -> _state.update {
                it.copy(busy = false, otpError = otpField ?: withAttempts)
            }
            tpinField != null || ex?.code == "PIN_TOO_WEAK" || ex?.code == "TPIN_SAME_AS_PIN" -> _state.update {
                it.copy(busy = false, newTpinError = tpinField ?: baseMsg)
            }
            else -> _state.update {
                it.copy(busy = false, outcomeError = t.toUiError())
            }
        }
    }
}
