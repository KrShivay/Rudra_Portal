package com.application.rdsales

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldOverdueDetailResponse
import com.application.rdsales.api.generated.FieldOverdueHistoryResponseFigureHistoryItem
import com.application.rdsales.api.generated.FieldOverdueHistoryResponseItemsItem
import com.application.rdsales.api.generated.FieldOverdueOptionsResponse
import com.application.rdsales.api.generated.FieldTeamListResponseItemsItem
import dev.rd.kit.core.http.GeoFix
import dev.rd.session.SessionAuthException
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class SalesOverdueScreenMode { LIST, DETAIL, RECORD }

data class OverdueHistoryState(
    val items: List<FieldOverdueHistoryResponseItemsItem> = emptyList(),
    val figures: List<FieldOverdueHistoryResponseFigureHistoryItem> = emptyList(),
    val nextCursor: String? = null,
    val isLoading: Boolean = false,
    val error: String? = null,
    /** Keys are "recordId/proof" and "recordId/shop". */
    val photos: Map<String, ByteArray> = emptyMap(),
    val loadingPhotos: Set<String> = emptySet(),
    val failedPhotos: Set<String> = emptySet(),
)

data class OverdueFormState(
    val draft: VisitFormDraft,
    val options: FieldOverdueOptionsResponse? = null,
    val isOptionsLoading: Boolean = false,
    val optionsError: String? = null,
    val fieldErrors: Map<String, String> = emptyMap(),
    val isLocating: Boolean = false,
    val locationNotice: String? = null,
    val isSaving: Boolean = false,
    val showDiscardDialog: Boolean = false,
) {
    val requiresNextDate: Boolean
        get() = options?.outcomes?.any { it.value == draft.outcome && it.requiresNextDate } == true
}

data class SalesOverdueUiState(
    val mode: SalesOverdueScreenMode = SalesOverdueScreenMode.LIST,
    val isListLoading: Boolean = true,
    val isLoadingMore: Boolean = false,
    val listError: String? = null,
    val items: List<OverdueRow> = emptyList(),
    val nextCursor: String? = null,
    val filters: OverdueFilters = OverdueFilters(),
    val filterError: String? = null,
    val searchInput: String = "",
    val appliedSearch: String = "",
    val teamMembers: List<FieldTeamListResponseItemsItem> = emptyList(),
    val queued: List<QueuedVisit> = emptyList(),
    val activeId: String? = null,
    val row: OverdueRow? = null,
    val isDetailLoading: Boolean = false,
    val detail: FieldOverdueDetailResponse? = null,
    val detailError: String? = null,
    /** True when the server did not answer, so the last list row may still be used to record. */
    val isDetailOffline: Boolean = false,
    val history: OverdueHistoryState = OverdueHistoryState(),
    val form: OverdueFormState? = null,
    val bannerMessage: String? = null,
    val bannerIsError: Boolean = false,
)

class SalesOverdueViewModel(
    private val employeeId: String,
    permissions: List<String>,
    private val api: SalesOverdueApi,
    private val teamList: suspend (headers: Map<String, String>) -> List<FieldTeamListResponseItemsItem> = { emptyList() },
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val mediaStore: SalesEncryptedMediaStore,
    private val queueStore: SalesVisitQueueStore,
    private val queueSender: SalesVisitQueueSender,
    private val optionsCache: SalesOverdueOptionsCache,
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
    val canReadTeam: Boolean = "sales.team.read" in permissions
    private val canRead = "sales.overdue.read" in permissions
    private val canCapture = "sales.overdue.capture" in permissions

    private val mutableState = MutableStateFlow(SalesOverdueUiState(queued = queued()))
    val state: StateFlow<SalesOverdueUiState> = mutableState.asStateFlow()

    private var listSeq = 0L
    private var detailSeq = 0L
    private var historySeq = 0L
    private var formSeq = 0L

    private fun strings() = SalesStrings.forLang(langProvider())
    private fun queued() = queueStore.listActionable(employeeId).filter { it.draft.isOverdue }

    /** Runs one server call and turns every failure into a short text, or into the sign-in screen. */
    private suspend fun <T> attempt(fallback: String, onError: (message: String, offline: Boolean) -> Unit, block: suspend (Map<String, String>) -> T): T? {
        val headers = authHeadersProvider() ?: run {
            onError(strings().sessionExpiredMessage, false)
            onSessionExpired(null)
            return null
        }
        return try {
            block(headers)
        } catch (error: CancellationException) {
            throw error
        } catch (error: SalesLeadApiException) {
            when {
                error.auth.isSessionExpired -> {
                    onError(strings().sessionExpiredMessage, false)
                    onSessionExpired(error.auth)
                }
                error.auth.status == null -> onError(strings().noNetworkMessage, true)
                else -> onError(error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code } ?: fallback, false)
            }
            null
        } catch (_: Exception) {
            onError(strings().noNetworkMessage, true)
            null
        }
    }

    fun start() {
        refreshQueue()
        if (!canRead) {
            mutableState.update { it.copy(isListLoading = false) }
            return
        }
        loadList()
        if (canReadTeam && mutableState.value.teamMembers.isEmpty()) {
            viewModelScope.launch {
                val headers = authHeadersProvider() ?: return@launch
                val members = runCatching { teamList(headers) }.getOrDefault(emptyList())
                mutableState.update { it.copy(teamMembers = members) }
            }
        }
    }

    fun resetScreen() {
        listSeq++
        detailSeq++
        historySeq++
        discardForm()
        mutableState.update { SalesOverdueUiState(queued = queued(), teamMembers = it.teamMembers) }
    }

    private fun refreshQueue() {
        queueStore.pruneOldSent(employeeId)
        mutableState.update { it.copy(queued = queued()) }
    }

    // ---- List ----
    fun updateFilters(filters: OverdueFilters) = mutableState.update { it.copy(filters = filters, filterError = null) }

    fun applyFilters() {
        if (!mutableState.value.filters.isValid()) {
            mutableState.update { it.copy(filterError = strings().overdue.filterInvalid) }
            return
        }
        loadList()
    }

    fun clearFilters() {
        updateFilters(OverdueFilters())
        loadList()
    }

    fun updateSearch(value: String) = mutableState.update { it.copy(searchInput = value.take(100)) }

    fun runSearch() {
        mutableState.update { it.copy(appliedSearch = it.searchInput.trim()) }
        applyFilters()
    }

    fun clearSearch() {
        mutableState.update { it.copy(searchInput = "", appliedSearch = "") }
        applyFilters()
    }

    fun loadList(more: Boolean = false) {
        if (!canRead) return
        val before = mutableState.value
        if (more && (before.isLoadingMore || before.nextCursor == null)) return
        // A half-typed filter must not break refresh or paging.
        val filters = before.filters.takeIf { it.isValid() } ?: OverdueFilters()
        val seq = ++listSeq
        mutableState.update { it.copy(isListLoading = !more, isLoadingMore = more, listError = null, queued = queued()) }
        viewModelScope.launch {
            val answer = attempt(
                fallback = strings().overdue.loadFailed,
                onError = { message, _ ->
                    if (seq == listSeq) {
                        mutableState.update { it.copy(isListLoading = false, isLoadingMore = false, listError = message) }
                    }
                },
            ) { headers ->
                api.list(headers, filters, before.appliedSearch.ifEmpty { null }, if (more) before.nextCursor else null)
            } ?: return@launch
            if (seq != listSeq) return@launch
            mutableState.update {
                it.copy(
                    isListLoading = false,
                    isLoadingMore = false,
                    items = if (more) (it.items + answer.first).distinctBy(OverdueRow::id) else answer.first,
                    nextCursor = answer.second,
                )
            }
        }
    }

    // ---- Detail ----
    fun openDetail(id: String) {
        if (!canRead) return
        val seq = ++detailSeq
        historySeq++
        mutableState.update { cur ->
            cur.copy(
                mode = SalesOverdueScreenMode.DETAIL,
                activeId = id,
                row = cur.items.firstOrNull { it.id == id } ?: cur.row?.takeIf { it.id == id },
                isDetailLoading = true,
                detail = null,
                detailError = null,
                isDetailOffline = false,
                history = OverdueHistoryState(),
                queued = queued(),
            )
        }
        viewModelScope.launch {
            val detail = attempt(
                fallback = strings().overdue.loadFailed,
                onError = { message, offline ->
                    if (seq == detailSeq) {
                        mutableState.update { it.copy(isDetailLoading = false, detailError = message, isDetailOffline = offline) }
                    }
                },
            ) { api.detail(it, id) } ?: return@launch
            if (seq != detailSeq) return@launch
            mutableState.update { it.copy(isDetailLoading = false, detail = detail) }
            loadHistory()
        }
    }

    fun backFromDetail() {
        detailSeq++
        historySeq++
        mutableState.update {
            it.copy(
                mode = SalesOverdueScreenMode.LIST,
                activeId = null,
                row = null,
                detail = null,
                detailError = null,
                history = OverdueHistoryState(),
                bannerMessage = null,
                queued = queued(),
            )
        }
    }

    fun loadHistory(more: Boolean = false) {
        val id = mutableState.value.activeId ?: return
        val before = mutableState.value.history
        if (more && (before.isLoading || before.nextCursor == null)) return
        val seq = ++historySeq
        mutableState.update { it.copy(history = it.history.copy(isLoading = true, error = null)) }
        viewModelScope.launch {
            val answer = attempt(
                fallback = overdueRecordStrings(langProvider(), strings().visits).historyLoadFailed,
                onError = { message, _ ->
                    if (seq == historySeq) {
                        mutableState.update { it.copy(history = it.history.copy(isLoading = false, error = message)) }
                    }
                },
            ) { api.history(it, id, if (more) before.nextCursor else null) } ?: return@launch
            if (seq != historySeq) return@launch
            mutableState.update {
                it.copy(
                    history = it.history.copy(
                        isLoading = false,
                        items = if (more) (it.history.items + answer.items).distinctBy { item -> item.id } else answer.items,
                        figures = answer.figureHistory,
                        nextCursor = answer.nextCursor,
                    ),
                )
            }
        }
    }

    fun loadPhoto(recordId: String, kind: String) {
        val key = "$recordId/$kind"
        val loan = mutableState.value.activeId ?: return
        val history = mutableState.value.history
        if (key in history.photos || key in history.loadingPhotos) return
        mutableState.update {
            it.copy(history = it.history.copy(loadingPhotos = it.history.loadingPhotos + key, failedPhotos = it.history.failedPhotos - key))
        }
        viewModelScope.launch {
            val bytes = authHeadersProvider()?.let { headers -> runCatching { api.photoBytes(headers, recordId, kind) }.getOrNull() }
            mutableState.update { cur ->
                if (cur.activeId != loan) return@update cur
                cur.copy(
                    history = cur.history.copy(
                        loadingPhotos = cur.history.loadingPhotos - key,
                        photos = if (bytes != null) cur.history.photos + (key to bytes) else cur.history.photos,
                        failedPhotos = if (bytes == null) cur.history.failedPhotos + key else cur.history.failedPhotos,
                    ),
                )
            }
        }
    }

    // ---- Record a call or visit ----
    /** The server decides; without an answer the last list row is enough to record offline. */
    fun canRecord(state: SalesOverdueUiState): Boolean =
        canCapture && (state.detail?.canRecordVisit ?: (state.isDetailOffline && state.row != null))

    fun openRecord(call: Boolean) {
        val cur = mutableState.value
        if (!canRecord(cur)) return
        val id = cur.activeId ?: return
        val owner = cur.detail?.ownerEmployeeId ?: cur.row?.ownerEmployeeId ?: return
        val o = strings().overdue
        val name = cur.detail?.customerName ?: cur.row?.customerName.orEmpty()
        formSeq++
        mutableState.update {
            it.copy(
                mode = SalesOverdueScreenMode.RECORD,
                bannerMessage = null,
                form = OverdueFormState(
                    draft = VisitFormDraft(
                        subjectType = VisitFormDraft.SUBJECT_OVERDUE,
                        subjectId = id,
                        subjectLabel = "$name · ${if (call) o.typeCall else o.typeVisit}",
                        interaction = if (call) "call" else "visit",
                        loanOwnerId = owner,
                    ),
                    options = optionsCache.load(langProvider()),
                ),
            )
        }
        loadOptions()
        // A visit takes its location with the shop photo.
        if (call) refreshLocation()
    }

    private fun updateForm(change: (OverdueFormState) -> OverdueFormState) =
        mutableState.update { it.copy(form = it.form?.let(change)) }

    fun loadOptions() {
        val seq = formSeq
        val lang = langProvider()
        updateForm { it.copy(isOptionsLoading = it.options == null, optionsError = null) }
        viewModelScope.launch {
            val records = overdueRecordStrings(lang, strings().visits)
            val answer = attempt(
                fallback = records.outcomesLoadFailed,
                onError = { _, offline ->
                    if (seq == formSeq) {
                        updateForm {
                            it.copy(
                                isOptionsLoading = false,
                                optionsError = when {
                                    it.options != null -> null
                                    offline -> records.outcomesOfflineNeedOnce
                                    else -> records.outcomesLoadFailed
                                },
                            )
                        }
                    }
                },
            ) { api.options(it) } ?: return@launch
            optionsCache.save(lang, answer)
            if (seq == formSeq) updateForm { it.copy(options = answer, isOptionsLoading = false, optionsError = null) }
        }
    }

    fun updateDraft(change: (VisitFormDraft) -> VisitFormDraft) = updateForm { form ->
        if (form.isSaving) return@updateForm form
        // Errors of the other fields stay until the next save.
        val next = change(form.draft)
        val old = form.draft
        val touched = buildSet {
            if (old.outcome != next.outcome) addAll(listOf("outcome", "nextVisitAt"))
            if (old.nextVisitDate != next.nextVisitDate || old.nextVisitTime != next.nextVisitTime) add("nextVisitAt")
            if (old.paymentMade != next.paymentMade) {
                addAll(listOf("paymentMade", "paymentAmountPaise", "paymentProofFileId", "nonPaymentReason", "remarks"))
            }
            if (old.paymentAmount != next.paymentAmount) add("paymentAmountPaise")
            if (old.nonPaymentReason != next.nonPaymentReason) add("nonPaymentReason")
            if (old.remarks != next.remarks) add("remarks")
            if (old.pincode != next.pincode) add("pincode")
            if (old.alternateMobile != next.alternateMobile) add("alternateMobile")
        }
        form.copy(draft = next, fieldErrors = form.fieldErrors - touched)
    }

    fun onPhotoCaptured(path: String, mimeType: String, proof: Boolean) {
        val key = mediaStore.ingestAndDeleteFile(employeeId, path, readPlainFile, deletePlainFile) ?: return
        val form = mutableState.value.form
        if (form == null || form.isSaving) {
            mediaStore.delete(employeeId, key)
            return
        }
        if (proof) {
            mediaStore.delete(employeeId, form.draft.proofMediaKey)
            updateForm {
                it.copy(
                    draft = it.draft.copy(proofMediaKey = key, proofMimeType = mimeType),
                    fieldErrors = it.fieldErrors - "paymentProofFileId",
                )
            }
            return
        }
        mediaStore.delete(employeeId, form.draft.photoMediaKey)
        updateForm {
            it.copy(
                draft = it.draft.copy(photoMediaKey = key, photoMimeType = mimeType),
                fieldErrors = it.fieldErrors - "shopPhotoFileId",
            )
        }
        refreshLocation()
    }

    fun refreshLocation() {
        val seq = formSeq
        val photo = mutableState.value.form?.draft?.photoMediaKey
        updateForm {
            it.copy(
                isLocating = true,
                locationNotice = null,
                draft = it.draft.copy(latitude = null, longitude = null, accuracyM = null, fixAtEpochMs = null, capturedAtEpochMs = clock(), mock = false),
            )
        }
        viewModelScope.launch {
            val fix = geoProvider()
            // A late location never lands on another form or on a newer photo.
            if (seq != formSeq || mutableState.value.form?.draft?.photoMediaKey != photo) return@launch
            val records = overdueRecordStrings(langProvider(), strings().visits)
            val good = fix?.takeIf { !it.mock }
            updateForm {
                it.copy(
                    isLocating = false,
                    locationNotice = if (fix == null) records.locationRequiredError else if (fix.mock) records.mockLocationError else null,
                    fieldErrors = if (good != null) it.fieldErrors - "location" else it.fieldErrors,
                    draft = it.draft.copy(
                        latitude = good?.latitude,
                        longitude = good?.longitude,
                        accuracyM = good?.accuracyM,
                        fixAtEpochMs = good?.fixAtEpochMs,
                        capturedAtEpochMs = good?.fixAtEpochMs ?: it.draft.capturedAtEpochMs,
                        precision = fix?.precision ?: "precise",
                        mock = fix?.mock ?: false,
                    ),
                )
            }
        }
    }

    fun requestBackFromForm() {
        val form = mutableState.value.form ?: return
        if (form.isSaving) return
        if (form.draft.hasUserInput()) updateForm { it.copy(showDiscardDialog = true) } else confirmDiscard()
    }

    fun dismissDiscard() = updateForm { it.copy(showDiscardDialog = false) }

    fun confirmDiscard() {
        discardForm()
        mutableState.update { it.copy(mode = SalesOverdueScreenMode.DETAIL) }
    }

    /** Photos of a form that is being saved belong to the queue and stay. */
    private fun discardForm() {
        val form = mutableState.value.form ?: return
        formSeq++
        if (!form.isSaving) {
            mediaStore.delete(employeeId, form.draft.photoMediaKey)
            mediaStore.delete(employeeId, form.draft.proofMediaKey)
        }
        mutableState.update { it.copy(form = null) }
    }

    fun submit() {
        val form = mutableState.value.form ?: return
        if (form.isSaving || form.isLocating) return
        val records = overdueRecordStrings(langProvider(), strings().visits)
        val errors = SalesOverdueValidation.validate(form.draft, form.requiresNextDate, strings().overdue, records)
        if (errors.isNotEmpty()) {
            updateForm { it.copy(fieldErrors = errors) }
            return
        }
        val saved = queueStore.enqueueNew(employeeId, form.draft, newIdempotencyKey())
        updateForm { it.copy(isSaving = true, fieldErrors = emptyMap()) }
        val seq = formSeq
        viewModelScope.launch {
            val result = queueSender.sendOne(employeeId, saved)
            if (result == SalesVisitQueueSender.SendOneResult.RETRY) enqueueWorker(employeeId)
            mutableState.update { it.copy(queued = queued()) }
            if (seq != formSeq) return@launch
            // The background sender may have finished this record first, so read what was stored.
            val latest = queueStore.get(employeeId, saved.localId)
            val (message, isError) = when (latest?.state) {
                null -> records.visitRemovedMessage to false
                QueuedVisitState.SENT -> records.visitSavedSuccess to false
                QueuedVisitState.EXPIRED -> (latest.errorMessage ?: records.visitExpiredReason) to true
                QueuedVisitState.REFUSED -> (latest.errorMessage ?: records.refusedGeneric) to true
                else -> records.visitQueuedMessage to false
            }
            formSeq++
            mutableState.update {
                it.copy(mode = SalesOverdueScreenMode.DETAIL, form = null, bannerMessage = message, bannerIsError = isError)
            }
            // After an answer the loan may have changed; without one keep what is on screen.
            val answered = latest?.state == QueuedVisitState.SENT || latest?.state == QueuedVisitState.REFUSED
            if (answered) mutableState.value.activeId?.let(::openDetail)
        }
    }

    fun retryQueued(localId: String) {
        val item = queueStore.get(employeeId, localId) ?: return
        viewModelScope.launch {
            val result = queueSender.sendOne(employeeId, item)
            refreshQueue()
            if (result == SalesVisitQueueSender.SendOneResult.SENT && mutableState.value.activeId == item.draft.subjectId) loadHistory()
        }
    }

    fun removeQueued(localId: String) {
        queueStore.remove(employeeId, localId)
        refreshQueue()
    }

    fun dismissBanner() = mutableState.update { it.copy(bannerMessage = null, bannerIsError = false) }
}
