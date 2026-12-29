package com.application.rdsales

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldJoinersDetailResponse
import com.application.rdsales.api.generated.FieldJoinersListResponseItemsItem
import com.application.rdsales.api.generated.FieldJoinersSearchRequest
import com.application.rdsales.api.generated.FieldJoinersSearchResponseItemsItem
import com.application.rdsales.api.generated.FieldTeamListResponseItemsItem
import com.application.rdsales.api.generated.FieldVisitsListResponseItemsItem
import com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem
import dev.rd.kit.core.http.GeoFix
import dev.rd.session.SessionAuthException
import java.io.File
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** Shared row model for both GET /field/joiners/v1/ and POST /field/joiners/v1/search responses. */
data class JoinerRowModel(
    val agentId: String,
    val agentCode: String?,
    val leadId: String,
    val customerName: String,
    val shopName: String,
    val rmnMasked: String,
    val ownerEmployeeId: String,
    val ownerName: String,
    val ownerEmployeeCode: String,
    val approvedAt: String,
    val isBlocked: Boolean,
    val lastVisitAt: String?,
)

fun FieldJoinersListResponseItemsItem.toRowModel(): JoinerRowModel = JoinerRowModel(
    agentId = agentId,
    agentCode = agentCode,
    leadId = leadId,
    customerName = customerName,
    shopName = shopName,
    rmnMasked = rmnMasked,
    ownerEmployeeId = ownerEmployeeId,
    ownerName = ownerName,
    ownerEmployeeCode = ownerEmployeeCode,
    approvedAt = approvedAt,
    isBlocked = agentStatus.name.equals("BLOCKED", ignoreCase = true),
    lastVisitAt = lastVisitAt,
)

fun FieldJoinersSearchResponseItemsItem.toRowModel(): JoinerRowModel = JoinerRowModel(
    agentId = agentId,
    agentCode = agentCode,
    leadId = leadId,
    customerName = customerName,
    shopName = shopName,
    rmnMasked = rmnMasked,
    ownerEmployeeId = ownerEmployeeId,
    ownerName = ownerName,
    ownerEmployeeCode = ownerEmployeeCode,
    approvedAt = approvedAt,
    isBlocked = agentStatus.name.equals("BLOCKED", ignoreCase = true),
    lastVisitAt = lastVisitAt,
)

/** Shared state for the Record Visit screen (used by both Joiner detail and Lead detail). */
data class SalesVisitFormState(
    val draft: VisitFormDraft,
    val outcomes: List<FieldVisitsOptionsResponseOutcomesItem> = emptyList(),
    val isOutcomesLoading: Boolean = false,
    val outcomesError: String? = null,
    val fieldErrors: Map<String, String> = emptyMap(),
    val isSaving: Boolean = false,
    val locationNotice: String? = null,
    val showDiscardDialog: Boolean = false,
    val bannerMessage: String? = null,
    val bannerIsError: Boolean = false,
)

/** Shared state for the paged Visit History section. */
data class SalesVisitHistoryState(
    val items: List<FieldVisitsListResponseItemsItem> = emptyList(),
    val nextCursor: String? = null,
    val isLoading: Boolean = false,
    val isLoadingMore: Boolean = false,
    val error: String? = null,
    val loadedPhotos: Map<String, ByteArray> = emptyMap(),
    val loadingPhotoIds: Set<String> = emptySet(),
    val failedPhotoIds: Set<String> = emptySet(),
) {
    val canLoadMore: Boolean get() = !nextCursor.isNullOrBlank()
}

enum class SalesJoinersScreenMode { LIST, DETAIL, RECORD_VISIT }

data class SalesJoinersUiState(
    val mode: SalesJoinersScreenMode = SalesJoinersScreenMode.LIST,
    // List state
    val isListLoading: Boolean = true,
    val isListLoadingMore: Boolean = false,
    val listError: String? = null,
    val items: List<JoinerRowModel> = emptyList(),
    val nextCursor: String? = null,
    val filterOwnerId: String = "",
    val filterFromDate: String = "",
    val filterToDate: String = "",
    val filterDateError: String? = null,
    val searchInput: String = "",
    val appliedSearchQuery: String = "",
    val teamMembers: List<FieldTeamListResponseItemsItem> = emptyList(),
    val isTeamLoading: Boolean = false,
    // Waiting/expired/refused visits
    val queuedVisits: List<QueuedVisit> = emptyList(),
    // Detail state
    val activeAgentId: String? = null,
    val selectedRow: JoinerRowModel? = null,
    val isDetailLoading: Boolean = false,
    val detail: FieldJoinersDetailResponse? = null,
    val detailPhotoBytes: ByteArray? = null,
    val detailError: String? = null,
    val isTailReadOnly: Boolean = false,
    // Visit history on detail
    val visitHistory: SalesVisitHistoryState = SalesVisitHistoryState(),
    // Record visit form
    val visitForm: SalesVisitFormState? = null,
    // Feedback
    val bannerMessage: String? = null,
    val bannerIsError: Boolean = false,
) {
    val canLoadMore: Boolean get() = !nextCursor.isNullOrBlank()
}

class SalesJoinersViewModel(
    private val employeeId: String,
    private val permissions: List<String>,
    private val joinersApi: SalesJoinersApi,
    private val visitsApi: SalesVisitsApi,
    private val leadPhotoBytes: suspend (headers: Map<String, String>, leadId: String) -> ByteArray? = { _, _ -> null },
    private val teamList: suspend (headers: Map<String, String>) -> List<FieldTeamListResponseItemsItem> = { emptyList() },
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val mediaStore: SalesEncryptedMediaStore,
    private val visitQueueStore: SalesVisitQueueStore,
    private val visitQueueSender: SalesVisitQueueSender,
    private val visitOptionsCache: SalesVisitOptionsCache? = null,
    private val enqueueWorker: (String) -> Unit,
    private val geoProvider: suspend () -> GeoFix?,
    private val onSessionExpired: (SessionAuthException?) -> Unit = {},
    private val readPlainFile: (String) -> ByteArray? = { path ->
        runCatching { File(path).takeIf { it.isFile }?.readBytes() }.getOrNull()
    },
    private val deletePlainFile: (String) -> Unit = { path ->
        runCatching { File(path).takeIf { it.exists() }?.delete() }
    },
    private val langProvider: () -> String = { "en" },
    private val newIdempotencyKey: () -> String = { UUID.randomUUID().toString() },
    private val clock: () -> Long = System::currentTimeMillis,
) : ViewModel() {
    val canReadJoiners: Boolean = permissions.contains("sales.joiners.read")
    val canReadLeads: Boolean = permissions.contains("sales.leads.read")
    val canReadTeam: Boolean = permissions.contains("sales.team.read")
    val canReadVisits: Boolean = permissions.contains("sales.visits.read")
    val canRecordVisit: Boolean = permissions.contains("sales.visits.create")

    private val mutableState = MutableStateFlow(
        SalesJoinersUiState(
            queuedVisits = visitQueueStore.listActionable(employeeId),
        ),
    )
    val state: StateFlow<SalesJoinersUiState> = mutableState.asStateFlow()

    private var listRequestSeq = 0L
    private var detailRequestSeq = 0L
    private var visitsRequestSeq = 0L

    private fun j(): SalesJoinersStrings = SalesStrings.forLang(langProvider()).joiners
    private fun v(): SalesVisitsStrings = SalesStrings.forLang(langProvider()).visits
    private fun all(): SalesMessageSet = SalesStrings.forLang(langProvider())

    fun start() {
        refreshQueue()
        if (canReadJoiners) {
            loadList(reset = true)
            if (canReadTeam) loadTeamForFilter()
        } else {
            mutableState.value = mutableState.value.copy(isListLoading = false)
        }
    }

    fun resetScreen() {
        listRequestSeq++
        detailRequestSeq++
        visitsRequestSeq++
        mutableState.value = SalesJoinersUiState(
            queuedVisits = visitQueueStore.listActionable(employeeId),
            teamMembers = mutableState.value.teamMembers,
        )
    }

    fun refreshQueue() {
        visitQueueStore.pruneOldSent(employeeId)
        mutableState.value = mutableState.value.copy(
            queuedVisits = visitQueueStore.listActionable(employeeId),
        )
    }

    private fun loadTeamForFilter() {
        if (!canReadTeam) return
        viewModelScope.launch {
            mutableState.value = mutableState.value.copy(isTeamLoading = true)
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isTeamLoading = false)
                return@launch
            }
            val members = runCatching { teamList(headers) }.getOrDefault(emptyList())
            mutableState.value = mutableState.value.copy(teamMembers = members, isTeamLoading = false)
        }
    }

    fun updateFilters(ownerId: String, fromDate: String, toDate: String) {
        mutableState.value = mutableState.value.copy(
            filterOwnerId = ownerId,
            filterFromDate = fromDate,
            filterToDate = toDate,
            filterDateError = null,
        )
    }

    fun applyFilters() {
        val cur = mutableState.value
        val from = cur.filterFromDate.trim()
        val to = cur.filterToDate.trim()
        if (from.isNotEmpty() && to.isNotEmpty() && from > to) {
            mutableState.value = cur.copy(filterDateError = j().invalidDates)
            return
        }
        mutableState.value = cur.copy(filterDateError = null)
        loadList(reset = true)
    }

    fun clearFilters() {
        mutableState.value = mutableState.value.copy(
            filterOwnerId = "",
            filterFromDate = "",
            filterToDate = "",
            filterDateError = null,
        )
        loadList(reset = true)
    }

    fun updateSearchInput(value: String) {
        mutableState.value = mutableState.value.copy(searchInput = value.take(100))
    }

    fun runSearch() {
        val q = mutableState.value.searchInput.trim()
        mutableState.value = mutableState.value.copy(appliedSearchQuery = q)
        loadList(reset = true)
    }

    fun clearSearch() {
        mutableState.value = mutableState.value.copy(searchInput = "", appliedSearchQuery = "")
        loadList(reset = true)
    }

    fun loadList(reset: Boolean = true) {
        if (!canReadJoiners) return
        val prev = mutableState.value
        if (!reset && (prev.isListLoadingMore || prev.nextCursor.isNullOrBlank())) return
        val seq = ++listRequestSeq
        val cursor = if (reset) null else prev.nextCursor
        val ownerId = prev.filterOwnerId.trim().takeIf { it.isNotEmpty() }
        val fromDate = prev.filterFromDate.trim().takeIf { it.isNotEmpty() }
        val toDate = prev.filterToDate.trim().takeIf { it.isNotEmpty() }
        val query = prev.appliedSearchQuery.trim().takeIf { it.isNotEmpty() }

        mutableState.value = prev.copy(
            isListLoading = reset && prev.items.isEmpty(),
            isListLoadingMore = !reset,
            listError = null,
            queuedVisits = visitQueueStore.listActionable(employeeId),
        )
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq != listRequestSeq) return@launch
                mutableState.value = mutableState.value.copy(isListLoading = false, isListLoadingMore = false)
                onSessionExpired(null)
                return@launch
            }
            try {
                val (pageItems, nextCursor) = if (query != null) {
                    val res = joinersApi.search(
                        headers = headers,
                        request = FieldJoinersSearchRequest(
                            query = query,
                            ownerId = ownerId,
                            fromDate = fromDate,
                            toDate = toDate,
                            cursor = cursor,
                            limit = PAGE_SIZE.toLong(),
                        ),
                    )
                    res.items.map { it.toRowModel() } to res.nextCursor
                } else {
                    val res = joinersApi.list(
                        headers = headers,
                        ownerId = ownerId,
                        fromDate = fromDate,
                        toDate = toDate,
                        cursor = cursor,
                        limit = PAGE_SIZE,
                    )
                    res.items.map { it.toRowModel() } to res.nextCursor
                }
                if (seq != listRequestSeq) return@launch
                val merged = if (reset) pageItems else (mutableState.value.items + pageItems)
                mutableState.value = mutableState.value.copy(
                    isListLoading = false,
                    isListLoadingMore = false,
                    items = merged,
                    nextCursor = nextCursor,
                    listError = null,
                )
            } catch (error: SalesLeadApiException) {
                if (seq != listRequestSeq) return@launch
                if (error.auth.isSessionExpired) {
                    mutableState.value = mutableState.value.copy(isListLoading = false, isListLoadingMore = false)
                    onSessionExpired(error.auth)
                } else {
                    val msg = if (error.auth.status == null) {
                        all().noNetworkMessage
                    } else {
                        error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code } ?: j().loadFailed
                    }
                    mutableState.value = mutableState.value.copy(
                        isListLoading = false,
                        isListLoadingMore = false,
                        listError = msg,
                    )
                }
            } catch (_: Exception) {
                if (seq != listRequestSeq) return@launch
                mutableState.value = mutableState.value.copy(
                    isListLoading = false,
                    isListLoadingMore = false,
                    listError = all().noNetworkMessage,
                )
            }
        }
    }

    fun openDetail(agentId: String) {
        if (!canReadJoiners) return
        val seq = ++detailRequestSeq
        visitsRequestSeq++
        val cachedRow = mutableState.value.items.firstOrNull { it.agentId == agentId }
            ?: mutableState.value.selectedRow?.takeIf { it.agentId == agentId }
        mutableState.value = mutableState.value.copy(
            mode = SalesJoinersScreenMode.DETAIL,
            activeAgentId = agentId,
            selectedRow = cachedRow,
            isDetailLoading = true,
            detail = null,
            detailPhotoBytes = null,
            detailError = null,
            isTailReadOnly = false,
            visitHistory = SalesVisitHistoryState(),
            queuedVisits = visitQueueStore.listActionable(employeeId),
        )
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq != detailRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                mutableState.value = mutableState.value.copy(isDetailLoading = false)
                onSessionExpired(null)
                return@launch
            }
            try {
                val detail = joinersApi.detail(headers, agentId)
                if (seq != detailRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                val photo = if (canReadLeads) {
                    runCatching { leadPhotoBytes(headers, detail.leadId) }.getOrNull()
                } else {
                    null
                }
                if (seq != detailRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                mutableState.value = mutableState.value.copy(
                    isDetailLoading = false,
                    detail = detail,
                    detailPhotoBytes = photo,
                    detailError = null,
                )
                if (canReadVisits) loadVisits(reset = true)
            } catch (error: SalesLeadApiException) {
                if (seq != detailRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                if (error.auth.isSessionExpired) {
                    mutableState.value = mutableState.value.copy(isDetailLoading = false)
                    onSessionExpired(error.auth)
                } else {
                    val msg = if (error.auth.status == null) {
                        all().noNetworkMessage
                    } else {
                        error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code } ?: j().loadFailed
                    }
                    mutableState.value = mutableState.value.copy(
                        isDetailLoading = false,
                        detailError = msg,
                    )
                }
            } catch (_: Exception) {
                if (seq != detailRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                mutableState.value = mutableState.value.copy(
                    isDetailLoading = false,
                    detailError = all().noNetworkMessage,
                )
            }
        }
    }

    fun backFromDetail() {
        detailRequestSeq++
        visitsRequestSeq++
        mutableState.value = mutableState.value.copy(
            mode = SalesJoinersScreenMode.LIST,
            activeAgentId = null,
            selectedRow = null,
            detailError = null,
            visitForm = null,
            isTailReadOnly = false,
            queuedVisits = visitQueueStore.listActionable(employeeId),
        )
    }

    fun loadVisits(reset: Boolean = true) {
        val agentId = mutableState.value.activeAgentId ?: return
        if (!canReadVisits) return
        val prev = mutableState.value.visitHistory
        if (!reset && (prev.isLoadingMore || prev.nextCursor.isNullOrBlank())) return
        val seq = ++visitsRequestSeq
        val cursor = if (reset) null else prev.nextCursor
        mutableState.value = mutableState.value.copy(
            visitHistory = prev.copy(
                isLoading = reset && prev.items.isEmpty(),
                isLoadingMore = !reset,
                error = null,
            ),
        )
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (seq != visitsRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                onSessionExpired(null)
                return@launch
            }
            try {
                val res = visitsApi.list(
                    headers = headers,
                    subjectType = "joiner",
                    subjectId = agentId,
                    cursor = cursor,
                    limit = PAGE_SIZE,
                )
                if (seq != visitsRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                val cur = mutableState.value.visitHistory
                mutableState.value = mutableState.value.copy(
                    visitHistory = cur.copy(
                        items = if (reset) res.items else (cur.items + res.items),
                        nextCursor = res.nextCursor,
                        isLoading = false,
                        isLoadingMore = false,
                        error = null,
                    ),
                )
            } catch (error: SalesLeadApiException) {
                if (seq != visitsRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    val cur = mutableState.value.visitHistory
                    mutableState.value = mutableState.value.copy(
                        visitHistory = cur.copy(
                            isLoading = false,
                            isLoadingMore = false,
                            error = if (error.auth.status == null) all().noNetworkMessage else v().historyLoadFailed,
                        ),
                    )
                }
            } catch (_: Exception) {
                if (seq != visitsRequestSeq || mutableState.value.activeAgentId != agentId) return@launch
                val cur = mutableState.value.visitHistory
                mutableState.value = mutableState.value.copy(
                    visitHistory = cur.copy(
                        isLoading = false,
                        isLoadingMore = false,
                        error = all().noNetworkMessage,
                    ),
                )
            }
        }
    }

    fun loadVisitPhoto(visitId: String) {
        val agentIdAtStart = mutableState.value.activeAgentId ?: return
        val cur = mutableState.value.visitHistory
        if (visitId in cur.loadedPhotos || visitId in cur.loadingPhotoIds) return
        mutableState.value = mutableState.value.copy(
            visitHistory = cur.copy(
                loadingPhotoIds = cur.loadingPhotoIds + visitId,
                failedPhotoIds = cur.failedPhotoIds - visitId,
            ),
        )
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                if (mutableState.value.activeAgentId != agentIdAtStart) return@launch
                val latest = mutableState.value.visitHistory
                mutableState.value = mutableState.value.copy(
                    visitHistory = latest.copy(loadingPhotoIds = latest.loadingPhotoIds - visitId),
                )
                return@launch
            }
            val bytes = runCatching { visitsApi.photoBytes(headers, visitId) }.getOrNull()
            if (mutableState.value.activeAgentId != agentIdAtStart) return@launch
            val latest = mutableState.value.visitHistory
            mutableState.value = mutableState.value.copy(
                visitHistory = if (bytes != null) {
                    latest.copy(
                        loadedPhotos = latest.loadedPhotos + (visitId to bytes),
                        loadingPhotoIds = latest.loadingPhotoIds - visitId,
                    )
                } else {
                    latest.copy(
                        loadingPhotoIds = latest.loadingPhotoIds - visitId,
                        failedPhotoIds = latest.failedPhotoIds + visitId,
                    )
                },
            )
        }
    }

    // ---- Record Visit ----
    fun openRecordVisit() {
        val detail = mutableState.value.detail
        val row = mutableState.value.selectedRow
        val targetId = detail?.agentId ?: row?.agentId ?: return
        val targetLabel = detail?.shopName ?: row?.shopName.orEmpty()
        if (!canRecordVisit || detail?.canRecordVisit == false || mutableState.value.isTailReadOnly) return
        val cached = visitOptionsCache?.load(langProvider()).orEmpty()
        mutableState.value = mutableState.value.copy(
            mode = SalesJoinersScreenMode.RECORD_VISIT,
            visitForm = SalesVisitFormState(
                draft = VisitFormDraft(
                    subjectType = "joiner",
                    subjectId = targetId,
                    subjectLabel = targetLabel,
                ),
                outcomes = cached,
            ),
        )
        loadVisitOptions()
    }

    fun loadVisitOptions() {
        val form = mutableState.value.visitForm ?: return
        val lang = langProvider()
        val cached = form.outcomes.ifEmpty { visitOptionsCache?.load(lang).orEmpty() }
        mutableState.value = mutableState.value.copy(
            visitForm = form.copy(outcomes = cached, isOutcomesLoading = cached.isEmpty(), outcomesError = null),
        )
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                val cur = mutableState.value.visitForm ?: return@launch
                val fallback = cur.outcomes.ifEmpty { visitOptionsCache?.load(lang).orEmpty() }
                mutableState.value = mutableState.value.copy(
                    visitForm = cur.copy(
                        outcomes = fallback,
                        isOutcomesLoading = false,
                        outcomesError = if (fallback.isEmpty()) v().outcomesOfflineNeedOnce else null,
                    ),
                )
                return@launch
            }
            try {
                val opts = visitsApi.options(headers)
                visitOptionsCache?.save(lang, opts.outcomes)
                val cur = mutableState.value.visitForm ?: return@launch
                mutableState.value = mutableState.value.copy(
                    visitForm = cur.copy(
                        outcomes = opts.outcomes,
                        isOutcomesLoading = false,
                        outcomesError = null,
                    ),
                )
            } catch (error: SalesLeadApiException) {
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    val cur = mutableState.value.visitForm ?: return@launch
                    val fallback = cur.outcomes.ifEmpty { visitOptionsCache?.load(lang).orEmpty() }
                    mutableState.value = mutableState.value.copy(
                        visitForm = cur.copy(
                            outcomes = fallback,
                            isOutcomesLoading = false,
                            outcomesError = if (fallback.isNotEmpty()) {
                                null
                            } else if (error.auth.status == null) {
                                v().outcomesOfflineNeedOnce
                            } else {
                                v().outcomesLoadFailed
                            },
                        ),
                    )
                }
            } catch (_: Exception) {
                val cur = mutableState.value.visitForm ?: return@launch
                val fallback = cur.outcomes.ifEmpty { visitOptionsCache?.load(lang).orEmpty() }
                mutableState.value = mutableState.value.copy(
                    visitForm = cur.copy(
                        outcomes = fallback,
                        isOutcomesLoading = false,
                        outcomesError = if (fallback.isEmpty()) v().outcomesOfflineNeedOnce else null,
                    ),
                )
            }
        }
    }

    fun onVisitPhotoCaptured(path: String, mimeType: String) {
        val form = mutableState.value.visitForm ?: return
        val oldKey = form.draft.photoMediaKey
        val newKey = mediaStore.ingestAndDeleteFile(
            employeeId = employeeId,
            sourcePath = path,
            readFile = readPlainFile,
            deleteFile = deletePlainFile,
        ) ?: return
        if (oldKey != null && oldKey != newKey) {
            mediaStore.delete(employeeId, oldKey)
        }
        // Store the encrypted photo key immediately so Back or a second photo never orphans it.
        mutableState.value = mutableState.value.copy(
            visitForm = form.copy(
                draft = form.draft.copy(
                    photoMediaKey = newKey,
                    photoMimeType = mimeType,
                    uploadedPhotoFileId = null,
                    latitude = null,
                    longitude = null,
                    accuracyM = null,
                    fixAtEpochMs = null,
                    capturedAtEpochMs = clock(),
                    mock = false,
                ),
                locationNotice = null,
                fieldErrors = form.fieldErrors - "shopPhotoFileId" - "location",
            ),
        )
        viewModelScope.launch {
            val fix = geoProvider()
            val cur = mutableState.value.visitForm ?: return@launch
            // Ignore late location if a newer photo replaced this one.
            if (cur.draft.photoMediaKey != newKey) return@launch
            val capturedAt = fix?.fixAtEpochMs ?: cur.draft.capturedAtEpochMs ?: clock()
            val locNotice = when {
                fix == null -> v().locationRequiredError
                fix.mock -> v().mockLocationError
                else -> null
            }
            mutableState.value = mutableState.value.copy(
                visitForm = cur.copy(
                    draft = cur.draft.copy(
                        latitude = if (fix != null && !fix.mock) fix.latitude else null,
                        longitude = if (fix != null && !fix.mock) fix.longitude else null,
                        accuracyM = if (fix != null && !fix.mock) fix.accuracyM else null,
                        fixAtEpochMs = if (fix != null && !fix.mock) fix.fixAtEpochMs else null,
                        capturedAtEpochMs = capturedAt,
                        precision = fix?.precision ?: "precise",
                        mock = fix?.mock ?: false,
                    ),
                    locationNotice = locNotice,
                    fieldErrors = if (fix != null && !fix.mock) cur.fieldErrors - "location" else cur.fieldErrors,
                ),
            )
        }
    }

    fun retryVisitLocation() {
        viewModelScope.launch {
            val fix = geoProvider()
            val cur = mutableState.value.visitForm ?: return@launch
            val locNotice = when {
                fix == null -> v().locationRequiredError
                fix.mock -> v().mockLocationError
                else -> null
            }
            mutableState.value = mutableState.value.copy(
                visitForm = cur.copy(
                    draft = cur.draft.copy(
                        latitude = if (fix != null && !fix.mock) fix.latitude else null,
                        longitude = if (fix != null && !fix.mock) fix.longitude else null,
                        accuracyM = if (fix != null && !fix.mock) fix.accuracyM else null,
                        fixAtEpochMs = if (fix != null && !fix.mock) fix.fixAtEpochMs else null,
                        capturedAtEpochMs = if (fix != null && !fix.mock) fix.fixAtEpochMs else cur.draft.capturedAtEpochMs,
                        precision = fix?.precision ?: "precise",
                        mock = fix?.mock ?: false,
                    ),
                    locationNotice = locNotice,
                    fieldErrors = if (fix != null && !fix.mock) cur.fieldErrors - "location" else cur.fieldErrors,
                ),
            )
        }
    }

    fun updateVisitDraft(transform: (VisitFormDraft) -> VisitFormDraft) {
        val cur = mutableState.value.visitForm ?: return
        val updated = transform(cur.draft)
        val cleared = buildSet {
            if (cur.draft.outcome != updated.outcome) add("outcome")
            if (cur.draft.remarks != updated.remarks) add("remarks")
            if (cur.draft.nextVisitDate != updated.nextVisitDate || cur.draft.nextVisitTime != updated.nextVisitTime) {
                add("nextVisitAt")
            }
        }
        mutableState.value = mutableState.value.copy(
            visitForm = cur.copy(
                draft = updated,
                fieldErrors = cur.fieldErrors - cleared,
            ),
        )
    }

    fun requestBackFromVisitForm() {
        val form = mutableState.value.visitForm ?: return
        if (form.isSaving) return
        if (form.draft.hasUserInput()) {
            mutableState.value = mutableState.value.copy(visitForm = form.copy(showDiscardDialog = true))
        } else {
            mutableState.value = mutableState.value.copy(
                mode = SalesJoinersScreenMode.DETAIL,
                visitForm = null,
            )
        }
    }

    fun confirmDiscardVisitForm() {
        val form = mutableState.value.visitForm
        mediaStore.delete(employeeId, form?.draft?.photoMediaKey)
        mutableState.value = mutableState.value.copy(
            mode = SalesJoinersScreenMode.DETAIL,
            visitForm = null,
        )
    }

    fun dismissDiscardVisitDialog() {
        val form = mutableState.value.visitForm ?: return
        mutableState.value = mutableState.value.copy(visitForm = form.copy(showDiscardDialog = false))
    }

    fun submitVisit() {
        val form = mutableState.value.visitForm ?: return
        if (form.isSaving) return
        val errors = SalesVisitValidation.validate(form.draft, v())
        if (errors.isNotEmpty()) {
            mutableState.value = mutableState.value.copy(visitForm = form.copy(fieldErrors = errors))
            return
        }
        val idemKey = newIdempotencyKey()
        val queued = visitQueueStore.enqueueNew(employeeId, form.draft, idemKey)
        // Set busy synchronously before launching to prevent double taps.
        mutableState.value = mutableState.value.copy(
            visitForm = form.copy(isSaving = true, fieldErrors = emptyMap(), bannerMessage = null),
        )
        viewModelScope.launch {
            when (visitQueueSender.sendOne(employeeId, queued)) {
                SalesVisitQueueSender.SendOneResult.SENT -> {
                    mutableState.value = mutableState.value.copy(
                        mode = SalesJoinersScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = visitQueueStore.listActionable(employeeId),
                        bannerMessage = v().visitSavedSuccess,
                        bannerIsError = false,
                    )
                    val agentId = mutableState.value.activeAgentId
                    if (agentId != null && canReadJoiners) {
                        openDetail(agentId)
                    } else if (canReadVisits) {
                        loadVisits(reset = true)
                    }
                }
                SalesVisitQueueSender.SendOneResult.SKIPPED -> {
                    val latest = visitQueueStore.get(employeeId, queued.localId)
                    val (msg, isErr) = when (latest?.state) {
                        null -> v().visitRemovedMessage to false
                        QueuedVisitState.SENT -> v().visitSavedSuccess to false
                        QueuedVisitState.EXPIRED -> (latest.errorMessage ?: v().visitExpiredReason) to true
                        QueuedVisitState.REFUSED -> (latest.errorMessage ?: v().refusedGeneric) to true
                        else -> v().visitQueuedMessage to false
                    }
                    mutableState.value = mutableState.value.copy(
                        mode = SalesJoinersScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = visitQueueStore.listActionable(employeeId),
                        bannerMessage = msg,
                        bannerIsError = isErr,
                    )
                }
                SalesVisitQueueSender.SendOneResult.RETRY -> {
                    enqueueWorker(employeeId)
                    mutableState.value = mutableState.value.copy(
                        mode = SalesJoinersScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = visitQueueStore.listActionable(employeeId),
                        bannerMessage = v().visitQueuedMessage,
                        bannerIsError = false,
                    )
                }
                SalesVisitQueueSender.SendOneResult.EXPIRED -> {
                    val refreshed = visitQueueStore.get(employeeId, queued.localId)
                    mutableState.value = mutableState.value.copy(
                        mode = SalesJoinersScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = visitQueueStore.listActionable(employeeId),
                        bannerMessage = refreshed?.errorMessage ?: v().visitExpiredReason,
                        bannerIsError = true,
                    )
                }
                SalesVisitQueueSender.SendOneResult.REFUSED -> {
                    val refreshed = visitQueueStore.get(employeeId, queued.localId)
                    val isTail = refreshed?.errorCode == "SALES_VISIT_TAIL_READ_ONLY"
                    mutableState.value = mutableState.value.copy(
                        mode = SalesJoinersScreenMode.DETAIL,
                        visitForm = null,
                        isTailReadOnly = isTail || mutableState.value.isTailReadOnly,
                        queuedVisits = visitQueueStore.listActionable(employeeId),
                        bannerMessage = refreshed?.errorMessage ?: v().refusedGeneric,
                        bannerIsError = true,
                    )
                }
                SalesVisitQueueSender.SendOneResult.OWNER_CHANGED -> {
                    mutableState.value = mutableState.value.copy(
                        mode = SalesJoinersScreenMode.DETAIL,
                        visitForm = null,
                    )
                }
            }
        }
    }

    fun retryQueuedVisit(localId: String) {
        val item = visitQueueStore.get(employeeId, localId) ?: return
        if (item.state != QueuedVisitState.WAITING && item.state != QueuedVisitState.SENDING) return
        viewModelScope.launch {
            visitQueueSender.sendOne(employeeId, item)
            refreshQueue()
            if (mutableState.value.mode == SalesJoinersScreenMode.DETAIL && canReadVisits) {
                loadVisits(reset = true)
            }
        }
    }

    fun removeQueuedVisit(localId: String) {
        visitQueueStore.remove(employeeId, localId, deletePhoto = true)
        refreshQueue()
    }

    fun dismissBanner() {
        mutableState.value = mutableState.value.copy(bannerMessage = null, bannerIsError = false)
    }

    companion object {
        const val PAGE_SIZE = 20
    }
}
