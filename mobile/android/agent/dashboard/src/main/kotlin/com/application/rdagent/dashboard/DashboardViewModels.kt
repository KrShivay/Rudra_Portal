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
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponse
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
import com.application.rdagent.common.api.generated.AppListDeviceBookingsResponse
import com.application.rdagent.common.api.generated.AppListDeviceCatalogueResponse
import com.application.rdagent.common.api.generated.AppListReportResponse
import com.application.rdagent.common.api.generated.AppListReportResponseCounts
import com.application.rdagent.common.api.generated.AppListReportResponseFiltersItem
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReportRow
import java.net.URLEncoder
import java.util.Collections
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
        if (_state.value.loading || _state.value.refreshing) return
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
            val enabled = host.services.value.enabledServices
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
    val iibf: AppGetIibfCertificateResponse? = null,
    val iibfLoading: Boolean = false,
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

    suspend fun load() {
        if (_state.value.loading) return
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

    suspend fun loadIibf() {
        if (_state.value.iibfLoading) return
        _state.update { it.copy(iibfLoading = true) }
        try {
            val res = host.call(AppRoutes.appGetIibfCertificate(), AppGetIibfCertificateResponse.serializer())
            _state.update { it.copy(iibfLoading = false, iibf = res) }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            _state.update { it.copy(iibfLoading = false) }
        }
    }

    suspend fun loadReferrals(page: Int = 1) {
        if (_state.value.referralsLoading) return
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
            _state.update { it.copy(referralsLoading = false, referrals = res, error = null) }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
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

    suspend fun load(transactionId: String) {
        if (_state.value.loading) return
        _state.update { it.copy(loading = true, error = null) }
        try {
            val response = host.call(
                AppRoutes.appGetTransaction(transactionId),
                AppGetTransactionResponse.serializer(),
            )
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
            handlePossibleExpiry(host, t)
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

    fun selectTab(tab: CommissionTab) {
        _state.update { it.copy(selectedTab = tab) }
    }

    suspend fun load(preset: DatePreset = _state.value.preset) {
        if (_state.value.loading) return
        val range = istRange(preset)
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
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    loading = false,
                    error = t.toUiError(),
                )
            }
        }
    }
}

data class DevicesUiState(
    val loading: Boolean = false,
    val bookings: AppListDeviceBookingsResponse? = null,
    val catalogue: AppListDeviceCatalogueResponse? = null,
    val error: UiError? = null,
)

class DevicesViewModel(private val host: AgentHost) {
    private val _state = MutableStateFlow(DevicesUiState())
    val state: StateFlow<DevicesUiState> = _state.asStateFlow()

    suspend fun load() {
        if (_state.value.loading) return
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
                val bookings = bookingsDef.await()
                val catalogue = catalogueDef.await()
                _state.update {
                    it.copy(
                        loading = false,
                        bookings = bookings,
                        catalogue = catalogue,
                        error = null,
                    )
                }
            }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    loading = false,
                    error = t.toUiError(),
                )
            }
        }
    }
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
        val newErr = if (newPassword.length < 12) strings.newPasswordTooShort else null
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
