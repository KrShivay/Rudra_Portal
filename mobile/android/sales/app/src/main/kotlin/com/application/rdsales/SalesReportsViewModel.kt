package com.application.rdsales

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldReportsDetailResponse
import com.application.rdsales.api.generated.FieldReportsDetailResponseDateMode
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemKind
import com.application.rdsales.api.generated.FieldReportsDownloadRequest
import com.application.rdsales.api.generated.FieldReportsDownloadRequestDate
import com.application.rdsales.api.generated.FieldReportsDownloadRequestFiltersItem
import com.application.rdsales.api.generated.FieldReportsExportCreateRequest
import com.application.rdsales.api.generated.FieldReportsExportCreateRequestDate
import com.application.rdsales.api.generated.FieldReportsExportCreateRequestFiltersItem
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItemStatus
import com.application.rdsales.api.generated.FieldReportsListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsLookupRequest
import com.application.rdsales.api.generated.FieldReportsLookupResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsRunRequest
import com.application.rdsales.api.generated.FieldReportsRunResponseItemsItem
import dev.rd.session.SessionAuthException
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class LookupFieldState(
    val search: String = "",
    val items: List<FieldReportsLookupResponseItemsItem> = emptyList(),
    val isLoading: Boolean = false,
    val error: String? = null,
)

data class CachedReportLevel(
    val rows: List<FieldReportsRunResponseItemsItem>,
    val nextCursor: Long?,
    val capped: Boolean,
)

/** Downloaded CSV held only in memory until the user saves or cancels. */
class PendingCsvSave(val name: String, val bytes: ByteArray, val token: String = UUID.randomUUID().toString())

enum class SaveCsvResult { SAVED, CANCELLED, FAILED }

data class OpenedReportState(
    val reportId: String,
    val reportName: String,
    val definition: FieldReportsDetailResponse? = null,
    val isDefinitionLoading: Boolean = true,
    val definitionError: String? = null,
    val definitionOffline: Boolean = false,
    val filterInputs: Map<String, ReportFilterInput> = emptyMap(),
    val dateFrom: String = "",
    val dateTo: String = "",
    val dateMonth: String = "",
    val fieldErrors: Map<String, String> = emptyMap(),
    val lookupStates: Map<String, LookupFieldState> = emptyMap(),
    val path: List<String> = emptyList(),
    val breadcrumbs: List<String> = emptyList(),
    val levelCache: List<CachedReportLevel> = emptyList(),
    val rows: List<FieldReportsRunResponseItemsItem> = emptyList(),
    val nextCursor: Long? = null,
    val capped: Boolean = false,
    val isRunning: Boolean = false,
    val isLoadingMore: Boolean = false,
    val hasRunOnce: Boolean = false,
    val runError: String? = null,
    val runOffline: Boolean = false,
    val notice: String? = null,
    /** What the rows on screen were asked with; edits in the form count from the next run. */
    val applied: SalesReportsHelper.ValidatedInputs? = null,
    val isDownloading: Boolean = false,
    val isPreparing: Boolean = false,
    val fileError: String? = null,
    val offerBackgroundOnTooLong: Boolean = false,
)

data class SalesReportsUiState(
    val reports: List<FieldReportsListResponseItemsItem> = emptyList(),
    val isListLoading: Boolean = false,
    val listError: String? = null,
    val listOffline: Boolean = false,
    val bannerMessage: String? = null,
    val opened: OpenedReportState? = null,
    val exports: List<FieldReportsExportListResponseItemsItem> = emptyList(),
    val isExportsLoading: Boolean = false,
    val exportsError: String? = null,
    val exportsOffline: Boolean = false,
    val downloadingExportIds: Set<String> = emptySet(),
    val pendingSave: PendingCsvSave? = null,
    val savedFileUri: String? = null,
    val saveError: String? = null,
    val openFileError: String? = null,
) {
    val groups: List<ReportGroup> get() = SalesReportsHelper.groupReports(reports)
}

class SalesReportsViewModel(
    permissions: List<String>,
    private val api: SalesReportsApi,
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val onSessionExpired: (SessionAuthException?) -> Unit = {},
    private val langProvider: () -> String = { "en" },
    private val lookupDebounceMs: Long = 300L,
    private val pollIntervalMs: Long = SalesReportsHelper.EXPORT_POLL_INTERVAL_MS,
    private val nowMsProvider: () -> Long = { System.currentTimeMillis() },
) : ViewModel() {
    private val canRead = "sales.reports.read" in permissions

    private val mutableState = MutableStateFlow(SalesReportsUiState())
    val state: StateFlow<SalesReportsUiState> = mutableState.asStateFlow()

    private val calls = SalesFieldCalls(authHeadersProvider, { strings() }, onSessionExpired)
    private var listSeq = 0L
    private var detailSeq = 0L
    private var runSeq = 0L
    private var fileSeq = 0L
    private var exportSeq = 0L
    private var isScreenStarted = false
    private var pollJob: Job? = null
    private var exportFileJob: Job? = null
    private val lookupJobs = mutableMapOf<String, Job>()
    private val lookupSeqs = mutableMapOf<String, Long>()

    private fun strings() = SalesStrings.forLang(langProvider())
    private fun r() = strings().reports

    fun start() {
        if (!canRead) return
        val current = mutableState.value
        if (current.reports.isEmpty() && !current.isListLoading && current.listError == null) {
            loadList()
        } else if (current.exports.isEmpty() && !current.isExportsLoading && current.exportsError == null) {
            loadExports()
        }
    }

    fun setScreenStarted(started: Boolean) {
        if (isScreenStarted == started) return
        isScreenStarted = started
        if (!started) {
            pollJob?.cancel()
            pollJob = null
            return
        }
        if (canRead && mutableState.value.opened == null && hasActiveExports(mutableState.value.exports)) {
            if (mutableState.value.exportsOffline) {
                loadExports(silent = true)
            } else {
                syncPolling()
            }
        }
    }

    fun resetScreen() {
        listSeq++
        detailSeq++
        runSeq++
        fileSeq++
        exportSeq++
        cancelExportFile()
        pollJob?.cancel()
        pollJob = null
        cancelAllLookups()
        mutableState.value = SalesReportsUiState()
    }

    private fun cancelAllLookups() {
        lookupJobs.values.forEach { it.cancel() }
        lookupJobs.clear()
        lookupSeqs.keys.forEach { key -> lookupSeqs[key] = (lookupSeqs[key] ?: 0L) + 1L }
    }

    fun dismissBanner() = mutableState.update { it.copy(bannerMessage = null) }

    fun dismissNotice() = mutableState.update { state ->
        state.copy(opened = state.opened?.copy(notice = null))
    }

    fun loadList() {
        if (!canRead) return
        val seq = ++listSeq
        mutableState.update { it.copy(isListLoading = true, listError = null, listOffline = false) }
        viewModelScope.launch {
            val items = calls.attempt(
                fallback = r().loadFailed,
                onError = { message, offline ->
                    if (seq == listSeq) {
                        mutableState.update {
                            it.copy(isListLoading = false, listError = message, listOffline = offline)
                        }
                    }
                },
            ) { headers -> api.list(headers) } ?: return@launch
            if (seq != listSeq) return@launch
            mutableState.update {
                it.copy(reports = items, isListLoading = false, listError = null, listOffline = false)
            }
        }
        loadExports()
    }

    fun loadExports(silent: Boolean = false) {
        if (!canRead) return
        val seq = ++exportSeq
        if (!silent) {
            mutableState.update { it.copy(isExportsLoading = true, exportsError = null, exportsOffline = false) }
        }
        viewModelScope.launch {
            fetchExportsOnce(seq, silent)
        }
    }

    private suspend fun fetchExportsOnce(seq: Long = ++exportSeq, silent: Boolean = false): Boolean {
        val items = calls.attempt(
            fallback = r().myFilesLoadFailed,
            onError = { message, offline ->
                if (seq == exportSeq) {
                    mutableState.update {
                        it.copy(
                            isExportsLoading = false,
                            exportsError = if (silent && it.exports.isNotEmpty() && !offline) it.exportsError else message,
                            exportsOffline = offline,
                        )
                    }
                    syncPolling()
                }
            },
        ) { headers -> api.listExports(headers) } ?: return false
        if (seq != exportSeq) return false
        mutableState.update {
            it.copy(
                exports = items,
                isExportsLoading = false,
                exportsError = null,
                exportsOffline = false,
            )
        }
        syncPolling()
        return true
    }

    private fun hasActiveExports(items: List<FieldReportsExportListResponseItemsItem>): Boolean =
        items.any {
            it.status == FieldReportsExportListResponseItemsItemStatus.QUEUED ||
                it.status == FieldReportsExportListResponseItemsItemStatus.RUNNING
        }

    private fun shouldPollExports(): Boolean {
        val current = mutableState.value
        return canRead &&
            isScreenStarted &&
            current.opened == null &&
            !current.exportsOffline &&
            hasActiveExports(current.exports)
    }

    private fun syncPolling() {
        if (!shouldPollExports()) {
            pollJob?.cancel()
            pollJob = null
            return
        }
        if (pollJob?.isActive == true) return
        pollJob = viewModelScope.launch {
            while (isActive && shouldPollExports()) {
                delay(pollIntervalMs)
                if (!isActive || !shouldPollExports()) break
                fetchExportsOnce(silent = true)
            }
            pollJob = null
        }
    }

    fun openReport(reportId: String) {
        if (!canRead) return
        val item = mutableState.value.reports.firstOrNull { it.id == reportId }
        loadDefinition(reportId, item?.name ?: "", keepNotice = null)
    }

    fun retryDefinition() {
        val opened = mutableState.value.opened ?: return
        loadDefinition(opened.reportId, opened.reportName, keepNotice = opened.notice)
    }

    private fun loadDefinition(
        reportId: String,
        reportName: String,
        keepNotice: String?,
        rejectedVersionId: String? = null,
    ) {
        val seq = ++detailSeq
        runSeq++
        fileSeq++
        cancelAllLookups()
        pollJob?.cancel()
        pollJob = null
        mutableState.update {
            it.copy(
                bannerMessage = null,
                opened = OpenedReportState(
                    reportId = reportId,
                    reportName = reportName,
                    isDefinitionLoading = true,
                    notice = keepNotice,
                ),
            )
        }
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq == detailSeq) {
                    mutableState.update {
                        it.copy(
                            opened = it.opened?.copy(
                                isDefinitionLoading = false,
                                definitionError = strings().sessionExpiredMessage,
                            ),
                        )
                    }
                }
                onSessionExpired(null)
                return@launch
            }
            val detail = try {
                api.detail(headers, reportId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: SalesLeadApiException) {
                if (seq != detailSeq) return@launch
                when {
                    e.auth.isSessionExpired -> {
                        mutableState.update {
                            it.copy(
                                opened = it.opened?.copy(
                                    isDefinitionLoading = false,
                                    definitionError = strings().sessionExpiredMessage,
                                ),
                            )
                        }
                        onSessionExpired(e.auth)
                    }
                    e.auth.status == 404 || e.auth.code == "SALES_REPORT_NOT_FOUND" -> {
                        mutableState.update {
                            it.copy(opened = null, bannerMessage = r().reportUnavailable)
                        }
                        loadList()
                    }
                    e.auth.status == null -> {
                        mutableState.update {
                            it.copy(
                                opened = it.opened?.copy(
                                    isDefinitionLoading = false,
                                    definitionError = strings().noNetworkMessage,
                                    definitionOffline = true,
                                ),
                            )
                        }
                    }
                    else -> {
                        val msg = e.auth.message.takeIf { it.isNotBlank() && it != e.auth.code } ?: r().detailLoadFailed
                        mutableState.update {
                            it.copy(
                                opened = it.opened?.copy(
                                    isDefinitionLoading = false,
                                    definitionError = msg,
                                    definitionOffline = false,
                                ),
                            )
                        }
                    }
                }
                return@launch
            } catch (_: Exception) {
                if (seq == detailSeq) {
                    mutableState.update {
                        it.copy(
                            opened = it.opened?.copy(
                                isDefinitionLoading = false,
                                definitionError = strings().noNetworkMessage,
                                definitionOffline = true,
                            ),
                        )
                    }
                }
                return@launch
            }
            if (seq != detailSeq) return@launch
            val start = detail.date?.start
            val dateFrom = if (detail.date?.mode == FieldReportsDetailResponseDateMode.RANGE) start?.from.orEmpty() else ""
            val dateTo = if (detail.date?.mode == FieldReportsDetailResponseDateMode.RANGE) start?.to.orEmpty() else ""
            val dateMonth = if (detail.date?.mode == FieldReportsDetailResponseDateMode.MONTH) start?.month.orEmpty() else ""

            mutableState.update {
                it.copy(
                    opened = OpenedReportState(
                        reportId = detail.id,
                        reportName = detail.name,
                        definition = detail,
                        isDefinitionLoading = false,
                        dateFrom = dateFrom,
                        dateTo = dateTo,
                        dateMonth = dateMonth,
                        notice = keepNotice,
                    ),
                )
            }

            // Still the refused version: leave the next try to the person instead of looping.
            if (detail.output.table && detail.versionId != rejectedVersionId) {
                val validated = SalesReportsHelper.validateAndBuild(
                    definition = detail,
                    filterInputs = emptyMap(),
                    dateFrom = dateFrom,
                    dateTo = dateTo,
                    dateMonth = dateMonth,
                    strings = r(),
                )
                if (validated.fieldErrors.isEmpty()) {
                    runReport(more = false, keepNotice = keepNotice)
                }
            }
        }
    }

    fun toggleSelectOption(filterKey: String, option: ReportOption) {
        updateOpened { opened ->
            val current = opened.filterInputs[filterKey] ?: ReportFilterInput()
            val exists = current.selected.any { it.value == option.value }
            val nextSelected = if (exists) {
                current.selected.filterNot { it.value == option.value }
            } else {
                if (current.selected.size >= SalesReportsHelper.MAX_SELECT_VALUES) {
                    return@updateOpened opened.copy(
                        fieldErrors = opened.fieldErrors + (filterKey to r().maxSelectedError),
                    )
                }
                current.selected + option
            }
            opened.copy(
                filterInputs = opened.filterInputs + (filterKey to current.copy(selected = nextSelected)),
                fieldErrors = opened.fieldErrors - filterKey,
            )
        }
    }

    fun updateTextFilter(filterKey: String, text: String) {
        updateOpened { opened ->
            val current = opened.filterInputs[filterKey] ?: ReportFilterInput()
            opened.copy(
                filterInputs = opened.filterInputs + (filterKey to current.copy(text = text)),
                fieldErrors = opened.fieldErrors - filterKey,
            )
        }
    }

    fun updateNumberFilter(filterKey: String, min: String, max: String) {
        updateOpened { opened ->
            val current = opened.filterInputs[filterKey] ?: ReportFilterInput()
            opened.copy(
                filterInputs = opened.filterInputs + (filterKey to current.copy(min = min, max = max)),
                fieldErrors = opened.fieldErrors - filterKey,
            )
        }
    }

    fun updateDateRange(from: String, to: String) {
        updateOpened { opened ->
            opened.copy(
                dateFrom = from.take(10),
                dateTo = to.take(10),
                fieldErrors = opened.fieldErrors - "date",
            )
        }
    }

    fun updateDateMonth(month: String) {
        updateOpened { opened ->
            opened.copy(
                dateMonth = month.take(7),
                fieldErrors = opened.fieldErrors - "date",
            )
        }
    }

    fun updateLookupSearch(filterKey: String, query: String) {
        val opened = mutableState.value.opened ?: return
        val definition = opened.definition ?: return
        val filter = definition.filters.firstOrNull {
            it.key == filterKey && it.kind == FieldReportsDetailResponseFiltersItemKind.LOOKUP
        } ?: return

        lookupJobs[filterKey]?.cancel()
        val seq = (lookupSeqs[filterKey] ?: 0L) + 1L
        lookupSeqs[filterKey] = seq

        val trimmed = query.take(SalesReportsHelper.MAX_TEXT_LENGTH)
        updateOpened { current ->
            val prevLookup = current.lookupStates[filterKey] ?: LookupFieldState()
            current.copy(
                lookupStates = current.lookupStates + (
                    filterKey to prevLookup.copy(search = trimmed, isLoading = true, error = null)
                ),
            )
        }

        val versionId = definition.versionId
        val reportId = definition.id
        lookupJobs[filterKey] = viewModelScope.launch {
            if (lookupDebounceMs > 0L) delay(lookupDebounceMs)
            val headers = authHeadersProvider() ?: run {
                if (lookupSeqs[filterKey] == seq) {
                    updateLookup(filterKey) { it.copy(isLoading = false, error = strings().sessionExpiredMessage) }
                }
                onSessionExpired(null)
                return@launch
            }
            val items = try {
                api.lookup(
                    headers = headers,
                    id = reportId,
                    request = FieldReportsLookupRequest(
                        versionId = versionId,
                        filter = filter.key,
                        search = trimmed.trim().ifEmpty { null },
                    ),
                )
            } catch (e: CancellationException) {
                throw e
            } catch (e: SalesLeadApiException) {
                if (lookupSeqs[filterKey] != seq) return@launch
                if (e.auth.isSessionExpired) {
                    updateLookup(filterKey) { it.copy(isLoading = false, error = strings().sessionExpiredMessage) }
                    onSessionExpired(e.auth)
                } else if (e.auth.status == 404 || e.auth.code == "SALES_REPORT_CHANGED") {
                    handleRunError(definition, e)
                } else {
                    val msg = if (e.auth.status == null) strings().noNetworkMessage else r().lookupFailed
                    updateLookup(filterKey) { it.copy(isLoading = false, error = msg) }
                }
                return@launch
            } catch (_: Exception) {
                if (lookupSeqs[filterKey] == seq) {
                    updateLookup(filterKey) { it.copy(isLoading = false, error = strings().noNetworkMessage) }
                }
                return@launch
            }
            // Drop stale lookup answers if a newer search started or definition changed.
            val latestDef = mutableState.value.opened?.definition
            if (lookupSeqs[filterKey] != seq || latestDef?.versionId != versionId) return@launch
            updateLookup(filterKey) { it.copy(items = items, isLoading = false, error = null) }
        }
    }

    private fun updateLookup(filterKey: String, transform: (LookupFieldState) -> LookupFieldState) {
        updateOpened { opened ->
            val current = opened.lookupStates[filterKey] ?: LookupFieldState()
            opened.copy(lookupStates = opened.lookupStates + (filterKey to transform(current)))
        }
    }

    fun applyAndRun() {
        val opened = mutableState.value.opened ?: return
        val definition = opened.definition ?: return
        if (!definition.output.table) {
            updateOpened { it.copy(runError = r().noTable, runOffline = false) }
            return
        }
        // Changing filters resets drill-down to top level.
        updateOpened {
            it.copy(
                path = emptyList(),
                breadcrumbs = emptyList(),
                levelCache = emptyList(),
                rows = emptyList(),
                nextCursor = null,
                capped = false,
            )
        }
        runReport(more = false)
    }

    fun loadMore() {
        val opened = mutableState.value.opened ?: return
        if (opened.isRunning || opened.isLoadingMore || opened.nextCursor == null) return
        runReport(more = true)
    }

    fun retryRun() {
        val opened = mutableState.value.opened ?: return
        if (opened.isRunning || opened.isLoadingMore) return
        runReport(more = opened.rows.isNotEmpty() && opened.nextCursor != null)
    }

    fun openRow(index: Int) {
        val opened = mutableState.value.opened ?: return
        val definition = opened.definition ?: return
        val row = opened.rows.getOrNull(index) ?: return
        val key = row.key ?: return
        val nextDepth = opened.path.size + 1
        if (nextDepth >= definition.levels.size) return

        val currentLevel = definition.levels.getOrNull(opened.path.size)
        val firstColType = currentLevel?.columns?.firstOrNull()?.type
        val rowLabel = if (firstColType != null) {
            SalesReportsHelper.formatCell(row.cells.firstOrNull(), firstColType, r().dash)
        } else {
            row.cells.firstOrNull() ?: r().dash
        }

        updateOpened { current ->
            current.copy(
                levelCache = current.levelCache + CachedReportLevel(
                    rows = current.rows,
                    nextCursor = current.nextCursor,
                    capped = current.capped,
                ),
                path = current.path + key,
                breadcrumbs = current.breadcrumbs + rowLabel,
                rows = emptyList(),
                nextCursor = null,
                capped = false,
                hasRunOnce = false,
                runError = null,
                runOffline = false,
            )
        }
        runReport(more = false)
    }

    /** Returns true if Back was handled inside Reports (up one level, or back to report list). */
    fun back(): Boolean {
        val opened = mutableState.value.opened ?: return false
        runSeq++
        if (opened.path.isNotEmpty()) {
            val cached = opened.levelCache.lastOrNull()
            updateOpened { current ->
                current.copy(
                    path = current.path.dropLast(1),
                    breadcrumbs = current.breadcrumbs.dropLast(1),
                    levelCache = if (current.levelCache.isNotEmpty()) current.levelCache.dropLast(1) else emptyList(),
                    rows = cached?.rows ?: emptyList(),
                    nextCursor = cached?.nextCursor,
                    capped = cached?.capped ?: false,
                    isRunning = false,
                    isLoadingMore = false,
                    hasRunOnce = true,
                    runError = null,
                    runOffline = false,
                )
            }
            return true
        }
        fileSeq++
        cancelAllLookups()
        mutableState.update { it.copy(opened = null, savedFileUri = null, saveError = null, openFileError = null) }
        if (isScreenStarted) {
            loadExports(silent = true)
        } else {
            syncPolling()
        }
        return true
    }

    fun downloadReport() {
        val opened = mutableState.value.opened ?: return
        val definition = opened.definition ?: return
        if (!definition.output.download) return
        if (opened.isDownloading || opened.isPreparing || mutableState.value.pendingSave != null) return

        val validated = resolveFileInputs(opened, definition) ?: return
        val seq = ++fileSeq
        val pathSnapshot = opened.path
        // One file at a time: the picker must save the bytes it was opened for.
        cancelExportFile()
        updateOpened {
            it.copy(
                fieldErrors = emptyMap(),
                isDownloading = true,
                fileError = null,
                offerBackgroundOnTooLong = false,
                notice = null,
            )
        }

        val request = FieldReportsDownloadRequest(
            versionId = definition.versionId,
            filters = validated.filters.map {
                FieldReportsDownloadRequestFiltersItem(
                    key = it.key,
                    values = it.values,
                    text = it.text,
                    min = it.min,
                    max = it.max,
                )
            },
            date = validated.date?.let {
                FieldReportsDownloadRequestDate(from = it.from, to = it.to, month = it.month)
            },
            path = pathSnapshot,
        )

        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq == fileSeq) {
                    updateOpened { it.copy(isDownloading = false, fileError = strings().sessionExpiredMessage) }
                }
                onSessionExpired(null)
                return@launch
            }
            val bytes = try {
                api.download(headers, definition.id, request)
            } catch (e: CancellationException) {
                throw e
            } catch (e: SalesLeadApiException) {
                if (seq != fileSeq) return@launch
                handleFileActionError(definition, e, isPrepare = false)
                return@launch
            } catch (_: Exception) {
                if (seq == fileSeq) {
                    updateOpened { it.copy(isDownloading = false, fileError = strings().noNetworkMessage) }
                }
                return@launch
            }
            if (seq != fileSeq) return@launch
            val filename = SalesReportsHelper.safeCsvFileName(
                reportName = definition.name,
                datePart = SalesReportsHelper.datePartForFile(validated.date, SalesDateTime.istDateString(nowMsProvider())),
            )
            updateOpened { it.copy(isDownloading = false, fileError = null, offerBackgroundOnTooLong = false) }
            mutableState.update {
                it.copy(
                    pendingSave = PendingCsvSave(filename, bytes),
                    savedFileUri = null,
                    saveError = null,
                    openFileError = null,
                )
            }
        }
    }

    fun prepareExport() {
        val opened = mutableState.value.opened ?: return
        val definition = opened.definition ?: return
        if (!definition.output.background) return
        if (opened.isPreparing || opened.isDownloading) return

        val validated = resolveFileInputs(opened, definition) ?: return
        val seq = ++fileSeq
        val pathSnapshot = opened.path
        updateOpened {
            it.copy(
                fieldErrors = emptyMap(),
                isPreparing = true,
                fileError = null,
                offerBackgroundOnTooLong = false,
                notice = null,
            )
        }

        val request = FieldReportsExportCreateRequest(
            versionId = definition.versionId,
            filters = validated.filters.map {
                FieldReportsExportCreateRequestFiltersItem(
                    key = it.key,
                    values = it.values,
                    text = it.text,
                    min = it.min,
                    max = it.max,
                )
            },
            date = validated.date?.let {
                FieldReportsExportCreateRequestDate(from = it.from, to = it.to, month = it.month)
            },
            path = pathSnapshot,
        )

        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq == fileSeq) {
                    updateOpened { it.copy(isPreparing = false, fileError = strings().sessionExpiredMessage) }
                }
                onSessionExpired(null)
                return@launch
            }
            val item = try {
                api.createExport(headers, definition.id, request)
            } catch (e: CancellationException) {
                throw e
            } catch (e: SalesLeadApiException) {
                if (seq != fileSeq) return@launch
                handleFileActionError(definition, e, isPrepare = true)
                return@launch
            } catch (_: Exception) {
                if (seq == fileSeq) {
                    updateOpened { it.copy(isPreparing = false, fileError = strings().noNetworkMessage) }
                }
                return@launch
            }
            if (seq != fileSeq) return@launch
            updateOpened {
                it.copy(
                    isPreparing = false,
                    fileError = null,
                    offerBackgroundOnTooLong = false,
                    notice = r().exportStarted,
                )
            }
            mutableState.update { state ->
                val updatedExports = listOf(item) + state.exports.filterNot { it.id == item.id }
                state.copy(exports = updatedExports, exportsError = null, exportsOffline = false)
            }
        }
    }

    private fun cancelExportFile() {
        exportFileJob?.cancel()
        exportFileJob = null
        mutableState.update { it.copy(downloadingExportIds = emptySet()) }
    }

    fun downloadExport(exportId: String) {
        if (!canRead) return
        val current = mutableState.value
        if (current.downloadingExportIds.isNotEmpty() || current.pendingSave != null) return
        val item = current.exports.firstOrNull { it.id == exportId } ?: return
        if (item.status != FieldReportsExportListResponseItemsItemStatus.READY) return

        mutableState.update {
            it.copy(
                downloadingExportIds = it.downloadingExportIds + exportId,
                bannerMessage = null,
                saveError = null,
                openFileError = null,
            )
        }

        exportFileJob = viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                mutableState.update {
                    it.copy(
                        downloadingExportIds = it.downloadingExportIds - exportId,
                        bannerMessage = strings().sessionExpiredMessage,
                    )
                }
                onSessionExpired(null)
                return@launch
            }
            val bytes = try {
                api.downloadExportFile(headers, exportId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: SalesLeadApiException) {
                val msg = when {
                    e.auth.isSessionExpired -> {
                        onSessionExpired(e.auth)
                        strings().sessionExpiredMessage
                    }
                    e.auth.code == "SALES_REPORT_EXPORT_EXPIRED" -> {
                        loadExports(silent = true)
                        r().exportExpired
                    }
                    e.auth.code == "SALES_REPORT_EXPORT_NOT_READY" -> {
                        loadExports(silent = true)
                        r().exportNotReady
                    }
                    e.auth.status == 404 || e.auth.code == "SALES_REPORT_EXPORT_NOT_FOUND" -> {
                        loadExports(silent = true)
                        r().exportUnavailable
                    }
                    e.auth.status == null -> strings().noNetworkMessage
                    else -> e.auth.message.takeIf { it.isNotBlank() && it != e.auth.code } ?: r().downloadFailed
                }
                mutableState.update {
                    it.copy(
                        downloadingExportIds = it.downloadingExportIds - exportId,
                        bannerMessage = msg,
                    )
                }
                return@launch
            } catch (_: Exception) {
                mutableState.update {
                    it.copy(
                        downloadingExportIds = it.downloadingExportIds - exportId,
                        bannerMessage = strings().noNetworkMessage,
                    )
                }
                return@launch
            }

            val filename = SalesReportsHelper.safeCsvFileName(
                reportName = item.name,
                datePart = SalesReportsHelper.datePartFromIsoInstant(
                    item.createdAt,
                    SalesDateTime.istDateString(nowMsProvider()),
                ),
            )
            mutableState.update {
                it.copy(
                    downloadingExportIds = it.downloadingExportIds - exportId,
                    pendingSave = PendingCsvSave(filename, bytes),
                    savedFileUri = null,
                    saveError = null,
                    openFileError = null,
                )
            }
        }
    }

    fun onSaveResult(result: SaveCsvResult, savedUri: String?) {
        mutableState.update {
            it.copy(
                pendingSave = null,
                savedFileUri = if (result == SaveCsvResult.SAVED) savedUri else null,
                saveError = if (result == SaveCsvResult.FAILED) r().fileSaveFailed else null,
                openFileError = null,
            )
        }
    }

    fun onOpenFileFailed() {
        mutableState.update { it.copy(openFileError = r().noAppToOpenFile) }
    }

    fun dismissSaveNotice() {
        mutableState.update { it.copy(savedFileUri = null, saveError = null, openFileError = null) }
    }

    private fun resolveFileInputs(
        opened: OpenedReportState,
        definition: FieldReportsDetailResponse,
    ): SalesReportsHelper.ValidatedInputs? {
        if (definition.output.table && opened.applied != null) {
            return opened.applied
        }
        val validated = SalesReportsHelper.validateAndBuild(
            definition = definition,
            filterInputs = opened.filterInputs,
            dateFrom = opened.dateFrom,
            dateTo = opened.dateTo,
            dateMonth = opened.dateMonth,
            strings = r(),
        )
        if (validated.fieldErrors.isNotEmpty()) {
            updateOpened { it.copy(fieldErrors = validated.fieldErrors) }
            return null
        }
        return validated
    }

    private fun handleFileActionError(
        definition: FieldReportsDetailResponse,
        error: SalesLeadApiException,
        isPrepare: Boolean,
    ) {
        when {
            !isPrepare && error.auth.code == "SALES_REPORT_FILE_TOO_LONG" -> {
                updateOpened {
                    it.copy(
                        isDownloading = false,
                        fileError = if (definition.output.background) r().downloadTooLong else r().downloadTooLongNoBackground,
                        offerBackgroundOnTooLong = definition.output.background,
                    )
                }
            }
            isPrepare && error.auth.code == "SALES_REPORT_EXPORT_BUSY" -> {
                updateOpened { it.copy(isPreparing = false, fileError = r().exportBusy) }
            }
            error.auth.code == "SALES_REPORT_NO_FILE" -> {
                updateOpened {
                    it.copy(
                        isDownloading = false,
                        isPreparing = false,
                        fileError = if (isPrepare) r().exportFailed else r().downloadFailed,
                    )
                }
            }
            else -> handleCommonReportError(
                definition = definition,
                error = error,
                fallback = if (isPrepare) r().exportFailed else r().downloadFailed,
                onFailure = { message, _, fieldErrors ->
                    updateOpened {
                        it.copy(
                            isDownloading = false,
                            isPreparing = false,
                            fieldErrors = fieldErrors ?: it.fieldErrors,
                            fileError = message,
                        )
                    }
                },
            )
        }
    }

    private fun runReport(more: Boolean, keepNotice: String? = null) {
        val opened = mutableState.value.opened ?: return
        val definition = opened.definition ?: return
        if (!definition.output.table) {
            updateOpened { it.copy(runError = r().noTable, runOffline = false) }
            return
        }

        val inFlow = more || opened.path.isNotEmpty()
        val validated = opened.applied.takeIf { inFlow } ?: SalesReportsHelper.validateAndBuild(
            definition = definition,
            filterInputs = opened.filterInputs,
            dateFrom = opened.dateFrom,
            dateTo = opened.dateTo,
            dateMonth = opened.dateMonth,
            strings = r(),
        )
        if (validated.fieldErrors.isNotEmpty()) {
            updateOpened {
                it.copy(
                    fieldErrors = validated.fieldErrors,
                    isRunning = false,
                    isLoadingMore = false,
                )
            }
            return
        }

        val seq = ++runSeq
        val cursor = if (more) opened.nextCursor else null
        updateOpened {
            it.copy(
                fieldErrors = emptyMap(),
                isRunning = !more,
                isLoadingMore = more,
                runError = null,
                runOffline = false,
                notice = keepNotice,
                applied = validated,
            )
        }

        val request = FieldReportsRunRequest(
            versionId = definition.versionId,
            filters = validated.filters,
            date = validated.date,
            path = opened.path,
            limit = SalesReportsHelper.PAGE_LIMIT,
            cursor = cursor,
        )

        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq == runSeq) {
                    updateOpened {
                        it.copy(isRunning = false, isLoadingMore = false, runError = strings().sessionExpiredMessage)
                    }
                }
                onSessionExpired(null)
                return@launch
            }
            val response = try {
                api.run(headers, definition.id, request)
            } catch (e: CancellationException) {
                throw e
            } catch (e: SalesLeadApiException) {
                if (seq != runSeq) return@launch
                handleRunError(definition, e)
                return@launch
            } catch (_: Exception) {
                if (seq == runSeq) {
                    updateOpened {
                        it.copy(
                            isRunning = false,
                            isLoadingMore = false,
                            runError = strings().noNetworkMessage,
                            runOffline = true,
                        )
                    }
                }
                return@launch
            }
            if (seq != runSeq) return@launch
            updateOpened { current ->
                current.copy(
                    rows = if (more) current.rows + response.items else response.items,
                    nextCursor = response.nextCursor,
                    capped = response.capped,
                    isRunning = false,
                    isLoadingMore = false,
                    hasRunOnce = true,
                    runError = null,
                    runOffline = false,
                )
            }
        }
    }

    private fun handleRunError(definition: FieldReportsDetailResponse, error: SalesLeadApiException) {
        handleCommonReportError(
            definition = definition,
            error = error,
            fallback = r().runFailed,
            onFailure = { message, offline, fieldErrors ->
                updateOpened {
                    it.copy(
                        isRunning = false,
                        isLoadingMore = false,
                        fieldErrors = fieldErrors ?: it.fieldErrors,
                        runError = message,
                        runOffline = offline,
                    )
                }
            },
        )
    }

    private fun handleCommonReportError(
        definition: FieldReportsDetailResponse,
        error: SalesLeadApiException,
        fallback: String,
        onFailure: (message: String?, offline: Boolean, fieldErrors: Map<String, String>?) -> Unit,
    ) {
        when {
            error.auth.isSessionExpired -> {
                onFailure(strings().sessionExpiredMessage, false, null)
                onSessionExpired(error.auth)
            }
            error.auth.status == 404 || error.auth.code == "SALES_REPORT_NOT_FOUND" -> {
                mutableState.update { it.copy(opened = null, bannerMessage = r().reportUnavailable) }
                loadList()
            }
            error.auth.code == "SALES_REPORT_CHANGED" -> {
                loadDefinition(
                    definition.id,
                    definition.name,
                    keepNotice = r().reportUpdated,
                    rejectedVersionId = definition.versionId,
                )
            }
            error.auth.code == "SALES_REPORT_FILE_ONLY" -> onFailure(r().noTable, false, null)
            error.auth.status == 503 || error.auth.code == "SALES_REPORT_TOO_LARGE" ->
                onFailure(r().tooLarge, false, null)
            error.auth.status == 422 || error.auth.code == "VALIDATION_ERROR" -> {
                val parsed = SalesReportsHelper.parseServerFieldErrors(error.fieldErrorsElement)
                val fallbackMsg = error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code } ?: fallback
                onFailure(if (parsed.isEmpty()) fallbackMsg else null, false, parsed)
            }
            error.auth.status == null -> onFailure(strings().noNetworkMessage, true, null)
            else -> {
                val msg = error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code } ?: fallback
                onFailure(msg, false, null)
            }
        }
    }

    private fun updateOpened(transform: (OpenedReportState) -> OpenedReportState) {
        mutableState.update { state ->
            val current = state.opened ?: return@update state
            state.copy(opened = transform(current))
        }
    }
}
