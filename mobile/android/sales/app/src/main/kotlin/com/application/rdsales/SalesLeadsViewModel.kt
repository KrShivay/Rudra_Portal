package com.application.rdsales

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldLeadsDetailResponse
import com.application.rdsales.api.generated.FieldLeadsEditRequest
import com.application.rdsales.api.generated.FieldLeadsEditRequestCustomerType
import com.application.rdsales.api.generated.FieldLeadsEditRequestOutcome
import com.application.rdsales.api.generated.FieldLeadsListResponseItemsItem
import com.application.rdsales.api.generated.FieldLeadsMarkNotInterestedRequest
import com.application.rdsales.api.generated.FieldLeadsOptionsResponse
import com.application.rdsales.api.generated.FieldLeadsRemapOneRequest
import com.application.rdsales.api.generated.FieldLeadsReopenRequest
import com.application.rdsales.api.generated.FieldLeadsReopenRequestOutcome
import com.application.rdsales.api.generated.FieldLeadsSearchRequest
import com.application.rdsales.api.generated.FieldLeadsSearchResponseItemsItem
import com.application.rdsales.api.generated.FieldOnboardingAssistTicketResponseMode
import com.application.rdsales.api.generated.FieldTeamListResponseItemsItem
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.location.AddressResolution
import dev.rd.onboarding.OnboardingAssist
import dev.rd.onboarding.OnboardingAssistPrefill
import dev.rd.onboarding.OnboardingBackend
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.session.SessionAuthException
import java.io.File
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class SalesLeadScreenMode { LIST, CREATE, EDIT, DETAIL, RECORD_VISIT }

enum class SalesLeadsTab { ALL, SEARCH }

data class SalesLeadsUiState(
    val mode: SalesLeadScreenMode = SalesLeadScreenMode.LIST,
    val tab: SalesLeadsTab = SalesLeadsTab.ALL,
    // List state
    val isListLoading: Boolean = true,
    val isListLoadingMore: Boolean = false,
    val listError: String? = null,
    val items: List<FieldLeadsListResponseItemsItem> = emptyList(),
    val total: Long = 0L,
    val filterStatus: String? = null,
    val filterFromDate: String = "",
    val filterToDate: String = "",
    val queuedLeads: List<QueuedLead> = emptyList(),
    // Search state (never persisted in SavedStateHandle or routes)
    val searchRmn: String = "",
    val searchDate: String = "",
    val isSearching: Boolean = false,
    val searchHasRun: Boolean = false,
    val searchError: String? = null,
    val searchResults: List<FieldLeadsSearchResponseItemsItem> = emptyList(),
    // Options
    val options: FieldLeadsOptionsResponse? = null,
    val optionsError: String? = null,
    val isOptionsLoading: Boolean = false,
    // Form state (draft persisted encrypted in SalesLeadDraftStore, never plain Bundle)
    val draft: LeadFormDraft = LeadFormDraft(),
    val initialEditDraft: LeadFormDraft? = null,
    val fieldErrors: Map<String, String> = emptyMap(),
    val isLookingUpAddress: Boolean = false,
    val addressLookupMessage: String? = null,
    val isSavingForm: Boolean = false,
    val showDiscardDialog: Boolean = false,
    // Detail state
    val isDetailLoading: Boolean = false,
    val detail: FieldLeadsDetailResponse? = null,
    val detailPhotoBytes: ByteArray? = null,
    val detailError: String? = null,
    val isActionBusy: Boolean = false,
    val showNotInterestedDialog: Boolean = false,
    val showReopenDialog: Boolean = false,
    val showRemapDialog: Boolean = false,
    val teamMembers: List<FieldTeamListResponseItemsItem> = emptyList(),
    val isTeamLoading: Boolean = false,
    val teamError: String? = null,
    // Feedback
    val bannerMessage: String? = null,
    val bannerIsError: Boolean = false,
    val dialogErrorTitle: String? = null,
    val dialogErrorMessage: String? = null,
    val dialogErrorRequestId: String? = null,
    val isTailReadOnly: Boolean = false,
    val isStartingOnboarding: Boolean = false,
    val pendingOnboardingLaunch: PendingOnboardingLaunch? = null,
    val pendingCorrectionPreview: PendingCorrectionPreview? = null,
    val correctionLeadIds: Set<String> = emptySet(),
    // Visits (SALES-21)
    val selectedLeadRow: LeadOfflineSummary? = null,
    val queuedVisits: List<QueuedVisit> = emptyList(),
    val visitHistory: SalesVisitHistoryState = SalesVisitHistoryState(),
    val visitForm: SalesVisitFormState? = null,
) {
    val canLoadMore: Boolean get() = items.size < total
}

/** Minimal in-memory summary of the tapped list row so Record visit still works offline. */
data class LeadOfflineSummary(
    val id: String,
    val shopName: String,
    val status: String,
)

/** One-shot in-memory launch payload; cleared immediately after launching the Onboarding SDK. */
class PendingOnboardingLaunch(
    val leadId: String,
    val request: OnboardingRequest,
) {
    override fun toString(): String = "PendingOnboardingLaunch(leadId=$leadId)"
}

/** In-memory preview of rejected items held before the employee confirms opening the correction SDK. */
class PendingCorrectionPreview(
    val leadId: String,
    val items: List<SalesCorrectionItem>,
    val launch: PendingOnboardingLaunch,
) {
    override fun toString(): String = "PendingCorrectionPreview(leadId=$leadId, count=${items.size})"
}

class SalesLeadsViewModel(
    private val employeeId: String,
    private val permissions: List<String>,
    private val api: SalesLeadsApi,
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val sdkSessions: SalesSdkSessionManager,
    private val draftStore: SalesLeadDraftStore,
    private val queueStore: SalesLeadQueueStore,
    private val mediaStore: SalesEncryptedMediaStore,
    private val queueSender: SalesLeadQueueSender,
    private val enqueueWorker: (String) -> Unit,
    private val geoProvider: suspend () -> GeoFix?,
    private val resolveAddress: suspend (GeoFix) -> AddressResolution? = { null },
    private val onSessionExpired: (SessionAuthException?) -> Unit = {},
    private val readPlainFile: (String) -> ByteArray? = { path ->
        runCatching { File(path).takeIf { it.isFile }?.readBytes() }.getOrNull()
    },
    private val deletePlainFile: (String) -> Unit = { path ->
        runCatching { File(path).takeIf { it.exists() }?.delete() }
    },
    private val langProvider: () -> String = { "en" },
    private val newIdempotencyKey: () -> String = { UUID.randomUUID().toString() },
    private val initialMode: SalesLeadScreenMode = SalesLeadScreenMode.LIST,
    private val onboardingBaseUrl: String = BuildConfig.DEFAULT_BASE_URL,
    private val onboardingDebugHostAddress: String? = null,
    private val onboardingBackend: OnboardingBackend = OnboardingBackend.LIVE,
    private val visitsApi: SalesVisitsApi? = null,
    private val visitQueueStore: SalesVisitQueueStore? = null,
    private val visitQueueSender: SalesVisitQueueSender? = null,
    private val visitOptionsCache: SalesVisitOptionsCache? = null,
    private val clock: () -> Long = System::currentTimeMillis,
) : ViewModel() {
    val currentEmployeeId: String = employeeId
    val canCreate: Boolean = permissions.contains("sales.leads.create")
    val canRead: Boolean = permissions.contains("sales.leads.read")
    val canRemap: Boolean = permissions.contains("sales.leads.remap")
    val canReadVisits: Boolean = permissions.contains("sales.visits.read") && visitsApi != null
    val canRecordVisit: Boolean = permissions.contains("sales.visits.create") &&
        visitsApi != null && visitQueueStore != null && visitQueueSender != null

    private var listRequestSeq = 0L
    private var detailRequestSeq = 0L
    private var visitsRequestSeq = 0L
    private var activeDetailLeadId: String? = null

    private fun v(): SalesVisitsStrings = SalesStrings.forLang(langProvider()).visits

    private val mutableState = MutableStateFlow(
        SalesLeadsUiState(
            mode = initialMode,
            draft = if (initialMode == SalesLeadScreenMode.CREATE) {
                draftStore.load(employeeId) ?: LeadFormDraft()
            } else {
                LeadFormDraft()
            },
            queuedLeads = queueStore.list(employeeId),
            queuedVisits = visitQueueStore?.listActionable(employeeId).orEmpty(),
        ),
    )
    val state: StateFlow<SalesLeadsUiState> = mutableState.asStateFlow()

    private fun s(): SalesLeadsStrings = SalesStrings.forLang(langProvider()).leads
    private fun all(): SalesMessageSet = SalesStrings.forLang(langProvider())

    fun start() {
        refreshQueue()
        if (canRead && mutableState.value.mode == SalesLeadScreenMode.LIST) {
            loadList(reset = true)
        } else {
            mutableState.value = mutableState.value.copy(isListLoading = false)
        }
        loadOptions()
    }

    /** The view model outlives the screen: the next visit starts where its menu entry points. */
    fun resetScreen() {
        listRequestSeq++
        detailRequestSeq++
        visitsRequestSeq++
        activeDetailLeadId = null
        mutableState.value = SalesLeadsUiState(
            mode = initialMode,
            draft = if (initialMode == SalesLeadScreenMode.CREATE) {
                draftStore.load(employeeId) ?: LeadFormDraft()
            } else {
                LeadFormDraft()
            },
            options = mutableState.value.options,
            queuedLeads = queueStore.list(employeeId),
        )
    }

    fun refreshQueue() {
        queueStore.pruneOldSent(employeeId)
        visitQueueStore?.pruneOldSent(employeeId)
        val current = queueStore.list(employeeId)
        mutableState.value = mutableState.value.copy(
            queuedLeads = current,
            queuedVisits = visitQueueStore?.listActionable(employeeId).orEmpty(),
        )
    }

    /** Drops SENT entries after the employee has seen them on the list. */
    fun markSentSeen() {
        queueStore.dropSent(employeeId)
        mutableState.value = mutableState.value.copy(queuedLeads = queueStore.list(employeeId))
    }

    fun setTab(tab: SalesLeadsTab) {
        mutableState.value = mutableState.value.copy(tab = tab, searchError = null)
    }

    fun setFilters(status: String?, fromDate: String, toDate: String) {
        mutableState.value = mutableState.value.copy(
            filterStatus = status,
            filterFromDate = fromDate,
            filterToDate = toDate,
        )
    }

    fun applyFilters() {
        loadList(reset = true)
    }

    fun clearFilters() {
        mutableState.value = mutableState.value.copy(
            filterStatus = null,
            filterFromDate = "",
            filterToDate = "",
        )
        loadList(reset = true)
    }

    fun loadList(reset: Boolean = true) {
        if (!canRead) return
        val seq = ++listRequestSeq
        viewModelScope.launch {
            val prev = mutableState.value
            val offset = if (reset) 0 else prev.items.size
            mutableState.value = prev.copy(
                isListLoading = reset && prev.items.isEmpty(),
                isListLoadingMore = !reset,
                listError = null,
                queuedLeads = queueStore.list(employeeId),
            )
            val headers = authHeadersProvider() ?: run {
                if (seq != listRequestSeq) return@launch
                onSessionExpired(null)
                return@launch
            }
            try {
                val res = api.list(
                    headers = headers,
                    status = prev.filterStatus,
                    fromDate = prev.filterFromDate.trim().takeIf { it.isNotEmpty() },
                    toDate = prev.filterToDate.trim().takeIf { it.isNotEmpty() },
                    limit = PAGE_SIZE,
                    offset = offset,
                )
                if (seq != listRequestSeq) return@launch
                val merged = if (reset) res.items else (prev.items + res.items)
                mutableState.value = mutableState.value.copy(
                    isListLoading = false,
                    isListLoadingMore = false,
                    items = merged,
                    total = res.total,
                    listError = null,
                )
            } catch (error: SalesLeadApiException) {
                if (seq != listRequestSeq) return@launch
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    mutableState.value = mutableState.value.copy(
                        isListLoading = false,
                        isListLoadingMore = false,
                        listError = if (error.auth.status == null) all().noNetworkMessage else s().loadFailed,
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

    fun loadOptions() {
        viewModelScope.launch {
            mutableState.value = mutableState.value.copy(isOptionsLoading = true, optionsError = null)
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isOptionsLoading = false)
                return@launch
            }
            try {
                val opts = api.options(headers)
                mutableState.value = mutableState.value.copy(
                    options = opts,
                    isOptionsLoading = false,
                    optionsError = null,
                )
            } catch (error: SalesLeadApiException) {
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    mutableState.value = mutableState.value.copy(
                        isOptionsLoading = false,
                        optionsError = s().leadOptionsLoadFailed,
                    )
                }
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isOptionsLoading = false,
                    optionsError = s().leadOptionsLoadFailed,
                )
            }
        }
    }

    // ---- Search ----
    fun updateSearchRmn(value: String) {
        mutableState.value = mutableState.value.copy(
            searchRmn = value.filter { it.isDigit() }.take(10),
            searchError = null,
        )
    }

    fun updateSearchDate(value: String) {
        mutableState.value = mutableState.value.copy(searchDate = value.trim(), searchError = null)
    }

    fun runSearch() {
        if (!canRead || mutableState.value.isSearching) return
        val rmn = mutableState.value.searchRmn.trim().takeIf { it.isNotEmpty() }
        val date = mutableState.value.searchDate.trim().takeIf { it.isNotEmpty() }
        if (rmn == null && date == null) {
            mutableState.value = mutableState.value.copy(searchError = s().searchCriteriaRequired)
            return
        }
        if (rmn != null && !SalesLeadValidation.isValidRmn(rmn)) {
            mutableState.value = mutableState.value.copy(searchError = s().leadErrRmn)
            return
        }
        viewModelScope.launch {
            mutableState.value = mutableState.value.copy(
                isSearching = true,
                searchError = null,
                searchHasRun = true,
            )
            val headers = authHeadersProvider() ?: run {
                onSessionExpired(null)
                return@launch
            }
            try {
                val res = api.search(
                    headers = headers,
                    request = FieldLeadsSearchRequest(rmn = rmn, submittedDate = date, limit = 50, offset = 0),
                )
                mutableState.value = mutableState.value.copy(
                    isSearching = false,
                    searchResults = res.items,
                    searchError = null,
                )
            } catch (error: SalesLeadApiException) {
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    mutableState.value = mutableState.value.copy(
                        isSearching = false,
                        searchError = error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code }
                            ?: s().loadFailed,
                    )
                }
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isSearching = false,
                    searchError = all().noNetworkMessage,
                )
            }
        }
    }

    // ---- Navigation / Back / Discard ----
    fun openCreate() {
        if (!canCreate) return
        val saved = draftStore.load(employeeId) ?: LeadFormDraft()
        mutableState.value = mutableState.value.copy(
            mode = SalesLeadScreenMode.CREATE,
            draft = saved,
            fieldErrors = emptyMap(),
            addressLookupMessage = null,
            bannerMessage = null,
            showDiscardDialog = false,
        )
        if (mutableState.value.options == null) loadOptions()
    }

    fun openQueuedLeadForEdit(localId: String) {
        val item = queueStore.get(employeeId, localId) ?: return
        // Only NEEDS_ATTENTION leads may be opened for editing.
        if (item.state != QueuedLeadState.NEEDS_ATTENTION) return
        val editDraft = item.draft.copy(
            editingQueueLocalId = item.localId,
            idempotencyKey = item.idempotencyKey,
        )
        mutableState.value = mutableState.value.copy(
            mode = SalesLeadScreenMode.CREATE,
            draft = editDraft,
            initialEditDraft = editDraft,
            fieldErrors = item.fieldErrors,
            bannerMessage = item.errorMessage,
            bannerIsError = true,
            showDiscardDialog = false,
        )
        if (mutableState.value.options == null) loadOptions()
    }

    fun openEditCurrentDetail() {
        val d = mutableState.value.detail ?: return
        if (!canCreate) return
        val (datePart, timePart) = SalesDateTime.isoUtcToIstDateAndTime(d.nextVisitAt) ?: ("" to "")
        val editDraft = LeadFormDraft(
            customerType = d.customerType.name.lowercase(),
            outcome = d.outcome.name.lowercase(),
            customerName = d.customerName,
            shopName = d.shopName,
            rmn = d.rmn,
            shopAddress = d.shopAddress,
            pincode = d.pincode,
            city = d.city,
            district = d.district,
            state = d.state,
            businessType = d.businessType,
            businessPotential = d.businessPotential,
            remarks = d.remarks.orEmpty(),
            nextVisitDate = datePart,
            nextVisitTime = timePart,
            email = d.email.orEmpty(),
            alternateMobile = d.alternateMobile.orEmpty(),
            productsInterested = d.productsInterested,
            competitor = d.competitor.orEmpty(),
            uploadedPhotoFileId = d.shopPhotoFileId,
            latitude = d.latitude,
            longitude = d.longitude,
            accuracyM = d.accuracyM.toInt(),
        )
        mutableState.value = mutableState.value.copy(
            mode = SalesLeadScreenMode.EDIT,
            draft = editDraft,
            initialEditDraft = editDraft,
            fieldErrors = emptyMap(),
            bannerMessage = null,
            showDiscardDialog = false,
        )
        if (mutableState.value.options == null) loadOptions()
    }

    fun requestBackFromForm(onExitList: () -> Unit) {
        if (mutableState.value.isSavingForm) return
        val current = mutableState.value
        val isEditingQueued = current.draft.editingQueueLocalId != null
        val dirty = when {
            current.mode == SalesLeadScreenMode.EDIT -> current.draft != current.initialEditDraft
            isEditingQueued -> current.draft != current.initialEditDraft
            else -> current.draft.hasUserInput()
        }
        if (dirty) {
            mutableState.value = current.copy(showDiscardDialog = true)
            return
        }
        exitForm(onExitList)
    }

    fun confirmDiscardForm(onExitList: () -> Unit) {
        val current = mutableState.value
        val isEditingQueued = current.draft.editingQueueLocalId != null
        if (current.mode == SalesLeadScreenMode.CREATE) {
            val mediaKey = current.draft.photoMediaKey
            if (!queueStore.isMediaReferenced(employeeId, mediaKey)) {
                mediaStore.delete(employeeId, mediaKey)
            }
            if (!isEditingQueued) draftStore.clear(employeeId)
        }
        mutableState.value = current.copy(
            showDiscardDialog = false,
            fieldErrors = emptyMap(),
            initialEditDraft = null,
        )
        exitForm(onExitList)
    }

    fun dismissDiscardDialog() {
        mutableState.value = mutableState.value.copy(showDiscardDialog = false)
    }

    private fun exitForm(onExitList: () -> Unit) {
        if (mutableState.value.mode == SalesLeadScreenMode.EDIT && mutableState.value.detail != null) {
            mutableState.value = mutableState.value.copy(mode = SalesLeadScreenMode.DETAIL, fieldErrors = emptyMap())
        } else if (canRead) {
            mutableState.value = mutableState.value.copy(mode = SalesLeadScreenMode.LIST, fieldErrors = emptyMap())
            refreshQueue()
        } else {
            onExitList()
        }
    }

    // ---- Draft updates (saved encrypted immediately for process death, except when editing a queued lead) ----
    fun updateDraft(transform: (LeadFormDraft) -> LeadFormDraft) {
        val current = mutableState.value
        val updated = transform(current.draft)
        if (current.mode == SalesLeadScreenMode.CREATE && updated.editingQueueLocalId == null) {
            draftStore.save(employeeId, updated)
        }
        mutableState.value = current.copy(
            draft = updated,
            fieldErrors = current.fieldErrors - changedKeys(current.draft, updated),
        )
    }

    private fun changedKeys(before: LeadFormDraft, after: LeadFormDraft): Set<String> = buildSet {
        if (before.customerName != after.customerName) add("customerName")
        if (before.shopName != after.shopName) add("shopName")
        if (before.rmn != after.rmn) add("rmn")
        if (before.shopAddress != after.shopAddress) add("shopAddress")
        if (before.pincode != after.pincode) add("pincode")
        if (before.city != after.city) add("city")
        if (before.district != after.district) add("district")
        if (before.state != after.state) add("state")
        if (before.businessType != after.businessType) add("businessType")
        if (before.businessPotential != after.businessPotential) add("businessPotential")
        if (before.remarks != after.remarks || before.outcome != after.outcome) add("remarks")
        if (before.nextVisitDate != after.nextVisitDate || before.nextVisitTime != after.nextVisitTime || before.outcome != after.outcome) add("nextVisitAt")
        if (before.email != after.email) add("email")
        if (before.alternateMobile != after.alternateMobile) add("alternateMobile")
        if (before.competitor != after.competitor) add("competitor")
        if (before.photoMediaKey != after.photoMediaKey) add("shopPhotoFileId")
    }

    fun onShopPhotoCaptured(path: String, mimeType: String) {
        val oldMediaKey = mutableState.value.draft.photoMediaKey
        val newMediaKey = mediaStore.ingestAndDeleteFile(
            employeeId = employeeId,
            sourcePath = path,
            readFile = readPlainFile,
            deleteFile = deletePlainFile,
        ) ?: return
        if (oldMediaKey != null && oldMediaKey != newMediaKey && !queueStore.isMediaReferenced(employeeId, oldMediaKey)) {
            mediaStore.delete(employeeId, oldMediaKey)
        }
        viewModelScope.launch {
            val fix = geoProvider()
            updateDraft { d ->
                d.copy(
                    photoMediaKey = newMediaKey,
                    photoMimeType = mimeType,
                    uploadedPhotoFileId = null,
                    latitude = fix?.latitude,
                    longitude = fix?.longitude,
                    accuracyM = fix?.accuracyM,
                    fixAtEpochMs = fix?.fixAtEpochMs,
                    precision = fix?.precision ?: "precise",
                    mock = fix?.mock ?: false,
                )
            }
            if (fix != null) {
                val resolution = runCatching { resolveAddress(fix) }.getOrNull()
                if (resolution is AddressResolution.Resolved) {
                    val addr = resolution.address
                    updateDraft { d ->
                        d.copy(
                            shopAddress = d.shopAddress.ifBlank { addr.line },
                            pincode = d.pincode.ifBlank { addr.pincode },
                            city = d.city.ifBlank { addr.city },
                            district = d.district.ifBlank { addr.district },
                            state = d.state.ifBlank { addr.state },
                        )
                    }
                }
            }
        }
    }

    fun lookupPincode() {
        val pincode = mutableState.value.draft.pincode.trim()
        if (!Regex("^\\d{6}$").matches(pincode)) {
            mutableState.value = mutableState.value.copy(
                fieldErrors = mutableState.value.fieldErrors + ("pincode" to s().leadErrPincode),
            )
            return
        }
        viewModelScope.launch {
            mutableState.value = mutableState.value.copy(isLookingUpAddress = true, addressLookupMessage = null)
            val token = sdkSessions.getOrMintToken(employeeId, forceRefresh = false)
            val res = if (token != null) runCatching { api.lookupPincode(token, pincode) }.getOrNull() else null
            val first = res?.postOffices?.firstOrNull()
            if (first != null) {
                updateDraft { d ->
                    d.copy(
                        city = first.city.ifBlank { d.city },
                        district = first.district.ifBlank { d.district },
                        state = first.state.ifBlank { d.state },
                    )
                }
                mutableState.value = mutableState.value.copy(isLookingUpAddress = false, addressLookupMessage = null)
            } else {
                mutableState.value = mutableState.value.copy(
                    isLookingUpAddress = false,
                    addressLookupMessage = s().lookupAddressFailed,
                )
            }
        }
    }

    // ---- Submit Create or Edit ----
    fun submitForm() {
        val current = mutableState.value
        if (current.isSavingForm) return
        if (current.mode == SalesLeadScreenMode.EDIT) {
            submitEdit()
        } else {
            submitCreate()
        }
    }

    private fun submitCreate() {
        val current = mutableState.value
        val draft = current.draft
        val errors = SalesLeadValidation.validate(
            draft = draft,
            strings = s(),
            requirePhoto = true,
            requireLocation = true,
        )
        if (errors.isNotEmpty()) {
            mutableState.value = current.copy(fieldErrors = errors)
            return
        }
        // Assign localId & idempotencyKey before first send so NEEDS_ATTENTION retries reuse them.
        val localId = draft.editingQueueLocalId?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val idemKey = draft.idempotencyKey?.takeIf { it.isNotBlank() } ?: newIdempotencyKey()
        val preparedDraft = draft.copy(editingQueueLocalId = localId, idempotencyKey = idemKey)
        // From here the queue holds the lead, so "New lead" must not offer the same draft again.
        val queued = queueStore.enqueueNew(employeeId, preparedDraft, idemKey)
        if (draft.editingQueueLocalId == null) draftStore.clear(employeeId)
        // Set busy synchronously before launching to prevent double taps.
        mutableState.value = current.copy(
            isSavingForm = true,
            draft = preparedDraft,
            initialEditDraft = preparedDraft,
            fieldErrors = emptyMap(),
            bannerMessage = null,
        )
        viewModelScope.launch {
            val result = queueSender.sendOne(employeeId, queued)
            when (result) {
                SalesLeadQueueSender.SendOneResult.SENT,
                SalesLeadQueueSender.SendOneResult.SKIPPED,
                -> {
                    mutableState.value = mutableState.value.copy(
                        isSavingForm = false,
                        mode = SalesLeadScreenMode.LIST,
                        draft = LeadFormDraft(),
                        initialEditDraft = null,
                        queuedLeads = queueStore.list(employeeId),
                        bannerMessage = s().leadSavedSuccess,
                        bannerIsError = false,
                    )
                    if (canRead) loadList(reset = true)
                }
                SalesLeadQueueSender.SendOneResult.RETRY -> {
                    enqueueWorker(employeeId)
                    mutableState.value = mutableState.value.copy(
                        isSavingForm = false,
                        mode = SalesLeadScreenMode.LIST,
                        draft = LeadFormDraft(),
                        initialEditDraft = null,
                        queuedLeads = queueStore.list(employeeId),
                        bannerMessage = s().leadQueuedMessage,
                        bannerIsError = false,
                    )
                }
                SalesLeadQueueSender.SendOneResult.NEEDS_ATTENTION -> {
                    val refreshed = queueStore.get(employeeId, queued.localId)
                    mutableState.value = mutableState.value.copy(
                        isSavingForm = false,
                        queuedLeads = queueStore.list(employeeId),
                        fieldErrors = refreshed?.fieldErrors.orEmpty(),
                        bannerMessage = refreshed?.errorMessage ?: s().loadFailed,
                        bannerIsError = true,
                    )
                }
                SalesLeadQueueSender.SendOneResult.OWNER_CHANGED -> {
                    mutableState.value = mutableState.value.copy(isSavingForm = false)
                }
            }
        }
    }

    private fun submitEdit() {
        val current = mutableState.value
        val detail = current.detail ?: return
        val draft = current.draft
        val rmnLocked = detail.status.name != "NEW"
        val errors = SalesLeadValidation.validate(
            draft = draft,
            strings = s(),
            requirePhoto = false,
            requireLocation = false,
            rmnLocked = rmnLocked,
            originalRmn = detail.rmn,
        )
        if (errors.isNotEmpty()) {
            mutableState.value = current.copy(fieldErrors = errors)
            return
        }
        // Set busy synchronously before launching to block double taps.
        mutableState.value = current.copy(isSavingForm = true, fieldErrors = emptyMap(), bannerMessage = null)
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isSavingForm = false)
                onSessionExpired(null)
                return@launch
            }
            val type = if (draft.customerType == "merchant") {
                FieldLeadsEditRequestCustomerType.MERCHANT
            } else {
                FieldLeadsEditRequestCustomerType.AGENT
            }
            val outcome = when (draft.outcome) {
                "onboarding" -> FieldLeadsEditRequestOutcome.ONBOARDING
                "not_interested" -> FieldLeadsEditRequestOutcome.NOT_INTERESTED
                else -> FieldLeadsEditRequestOutcome.PROSPECT
            }
            val req = FieldLeadsEditRequest(
                expectedVersion = detail.version,
                customerType = type,
                outcome = outcome,
                customerName = draft.customerName.trim(),
                shopName = draft.shopName.trim(),
                rmn = if (rmnLocked) null else draft.rmn.trim(),
                shopAddress = draft.shopAddress.trim(),
                pincode = draft.pincode.trim(),
                city = draft.city.trim(),
                district = draft.district.trim(),
                state = draft.state.trim(),
                businessType = draft.businessType,
                businessPotential = draft.businessPotential,
                remarks = draft.remarks.trim().takeIf { it.isNotEmpty() },
                nextVisitAt = SalesDateTime.istDateTimeToIsoUtc(draft.nextVisitDate, draft.nextVisitTime),
                email = draft.email.trim().takeIf { it.isNotEmpty() },
                alternateMobile = draft.alternateMobile.trim().takeIf { it.isNotEmpty() },
                productsInterested = draft.productsInterested.takeIf { it.isNotEmpty() },
                competitor = draft.competitor.trim().takeIf { it.isNotEmpty() },
            )
            try {
                api.edit(headers, detail.id, req)
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    mode = SalesLeadScreenMode.DETAIL,
                    bannerMessage = s().leadSavedSuccess,
                    bannerIsError = false,
                )
                openDetail(detail.id)
            } catch (error: SalesLeadApiException) {
                handleDetailWriteError(detail.id, error, formEdit = true)
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    dialogErrorTitle = s().formEditTitle,
                    dialogErrorMessage = all().noNetworkMessage,
                    dialogErrorRequestId = null,
                )
            }
        }
    }

    fun retryQueuedLead(localId: String) {
        if (mutableState.value.isSavingForm) return
        val item = queueStore.get(employeeId, localId) ?: return
        // Set busy synchronously before launching to prevent double taps.
        mutableState.value = mutableState.value.copy(isSavingForm = true)
        viewModelScope.launch {
            val outcome = queueSender.sendOne(employeeId, item)
            if (outcome == SalesLeadQueueSender.SendOneResult.SENT || outcome == SalesLeadQueueSender.SendOneResult.SKIPPED) {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    queuedLeads = queueStore.list(employeeId),
                    bannerMessage = s().leadSavedSuccess,
                    bannerIsError = false,
                )
                if (canRead) loadList(reset = true)
            } else {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    queuedLeads = queueStore.list(employeeId),
                )
            }
        }
    }

    fun discardQueuedLead(localId: String) {
        queueStore.remove(employeeId, localId, deletePhoto = true)
        refreshQueue()
    }

    // ---- Detail & actions ----
    fun openDetail(leadId: String) {
        val seq = ++detailRequestSeq
        visitsRequestSeq++
        activeDetailLeadId = leadId
        val rowSummary = mutableState.value.items.firstOrNull { it.id == leadId }?.let {
            LeadOfflineSummary(it.id, it.shopName, it.status.name.lowercase())
        } ?: mutableState.value.searchResults.firstOrNull { it.id == leadId }?.let {
            LeadOfflineSummary(it.id, it.shopName, it.status.name.lowercase())
        } ?: mutableState.value.selectedLeadRow?.takeIf { it.id == leadId }
        viewModelScope.launch {
            mutableState.value = mutableState.value.copy(
                mode = SalesLeadScreenMode.DETAIL,
                selectedLeadRow = rowSummary,
                isDetailLoading = true,
                detail = null,
                detailError = null,
                detailPhotoBytes = null,
                isTailReadOnly = false,
                visitHistory = SalesVisitHistoryState(),
                queuedVisits = visitQueueStore?.listActionable(employeeId).orEmpty(),
            )
            val headers = authHeadersProvider() ?: run {
                if (seq != detailRequestSeq || activeDetailLeadId != leadId) return@launch
                mutableState.value = mutableState.value.copy(isDetailLoading = false)
                onSessionExpired(null)
                return@launch
            }
            try {
                val detail = api.detail(headers, leadId)
                if (seq != detailRequestSeq || activeDetailLeadId != leadId) return@launch
                val photo = runCatching { api.photoBytes(headers, leadId) }.getOrNull()
                if (seq != detailRequestSeq || activeDetailLeadId != leadId) return@launch
                mutableState.value = mutableState.value.copy(
                    isDetailLoading = false,
                    detail = detail,
                    detailPhotoBytes = photo,
                    detailError = null,
                    visitHistory = SalesVisitHistoryState(),
                    queuedVisits = visitQueueStore?.listActionable(employeeId).orEmpty(),
                )
                if (canReadVisits) loadLeadVisits(reset = true)
            } catch (error: SalesLeadApiException) {
                if (seq != detailRequestSeq || activeDetailLeadId != leadId) return@launch
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    mutableState.value = mutableState.value.copy(
                        isDetailLoading = false,
                        detailError = if (error.auth.status == null) all().noNetworkMessage else s().loadFailed,
                    )
                }
            } catch (_: Exception) {
                if (seq != detailRequestSeq || activeDetailLeadId != leadId) return@launch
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
        activeDetailLeadId = null
        mutableState.value = mutableState.value.copy(
            mode = SalesLeadScreenMode.LIST,
            selectedLeadRow = null,
            detailError = null,
            showNotInterestedDialog = false,
            showReopenDialog = false,
            showRemapDialog = false,
            isTailReadOnly = false,
            pendingOnboardingLaunch = null,
            pendingCorrectionPreview = null,
        )
        refreshQueue()
    }

    fun openNotInterestedDialog() {
        mutableState.value = mutableState.value.copy(showNotInterestedDialog = true)
    }

    fun dismissNotInterestedDialog() {
        mutableState.value = mutableState.value.copy(showNotInterestedDialog = false)
    }

    fun confirmNotInterested(remark: String) {
        val detail = mutableState.value.detail ?: return
        if (remark.trim().isEmpty() || mutableState.value.isActionBusy) return
        mutableState.value = mutableState.value.copy(isActionBusy = true, showNotInterestedDialog = false)
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isActionBusy = false)
                onSessionExpired(null)
                return@launch
            }
            try {
                api.markNotInterested(headers, detail.id, FieldLeadsMarkNotInterestedRequest(remark.trim()))
                mutableState.value = mutableState.value.copy(
                    isActionBusy = false,
                    bannerMessage = s().leadSavedSuccess,
                    bannerIsError = false,
                )
                openDetail(detail.id)
            } catch (error: SalesLeadApiException) {
                handleDetailWriteError(detail.id, error, formEdit = false)
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isActionBusy = false,
                    dialogErrorTitle = s().detailTitle,
                    dialogErrorMessage = all().noNetworkMessage,
                    dialogErrorRequestId = null,
                )
            }
        }
    }

    fun openReopenDialog() {
        mutableState.value = mutableState.value.copy(showReopenDialog = true)
    }

    fun dismissReopenDialog() {
        mutableState.value = mutableState.value.copy(showReopenDialog = false)
    }

    fun confirmReopen(outcome: String, nextVisitDate: String, nextVisitTime: String, remark: String) {
        val detail = mutableState.value.detail ?: return
        if (mutableState.value.isActionBusy) return
        val nextVisitIso = if (outcome == "prospect") {
            SalesDateTime.istDateTimeToIsoUtc(nextVisitDate, nextVisitTime) ?: return
        } else {
            null
        }
        mutableState.value = mutableState.value.copy(isActionBusy = true, showReopenDialog = false)
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isActionBusy = false)
                onSessionExpired(null)
                return@launch
            }
            val req = FieldLeadsReopenRequest(
                outcome = if (outcome == "onboarding") FieldLeadsReopenRequestOutcome.ONBOARDING else FieldLeadsReopenRequestOutcome.PROSPECT,
                nextVisitAt = nextVisitIso,
                remark = remark.trim().takeIf { it.isNotEmpty() },
            )
            try {
                api.reopen(headers, detail.id, req)
                mutableState.value = mutableState.value.copy(
                    isActionBusy = false,
                    bannerMessage = s().leadSavedSuccess,
                    bannerIsError = false,
                )
                openDetail(detail.id)
            } catch (error: SalesLeadApiException) {
                handleDetailWriteError(detail.id, error, formEdit = false)
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isActionBusy = false,
                    dialogErrorTitle = s().detailTitle,
                    dialogErrorMessage = all().noNetworkMessage,
                    dialogErrorRequestId = null,
                )
            }
        }
    }

    fun openRemapDialog() {
        if (!canRemap) return
        mutableState.value = mutableState.value.copy(showRemapDialog = true, isTeamLoading = true, teamError = null)
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                onSessionExpired(null)
                return@launch
            }
            try {
                val team = api.teamList(headers, limit = 100, offset = 0)
                mutableState.value = mutableState.value.copy(
                    teamMembers = team.items,
                    isTeamLoading = false,
                    teamError = null,
                )
            } catch (error: SalesLeadApiException) {
                if (error.auth.isSessionExpired) {
                    onSessionExpired(error.auth)
                } else {
                    mutableState.value = mutableState.value.copy(
                        isTeamLoading = false,
                        teamError = s().remapTeamLoadFailed,
                    )
                }
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isTeamLoading = false,
                    teamError = s().remapTeamLoadFailed,
                )
            }
        }
    }

    fun dismissRemapDialog() {
        mutableState.value = mutableState.value.copy(showRemapDialog = false)
    }

    fun confirmRemap(newOwnerId: String, remark: String) {
        val detail = mutableState.value.detail ?: return
        if (newOwnerId.isBlank() || remark.trim().isEmpty() || mutableState.value.isActionBusy) return
        mutableState.value = mutableState.value.copy(isActionBusy = true, showRemapDialog = false)
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isActionBusy = false)
                onSessionExpired(null)
                return@launch
            }
            try {
                api.remapOne(headers, detail.id, FieldLeadsRemapOneRequest(newOwnerId = newOwnerId, remark = remark.trim()))
                mutableState.value = mutableState.value.copy(
                    isActionBusy = false,
                    bannerMessage = s().leadSavedSuccess,
                    bannerIsError = false,
                )
                openDetail(detail.id)
            } catch (error: SalesLeadApiException) {
                handleDetailWriteError(detail.id, error, formEdit = false)
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isActionBusy = false,
                    dialogErrorTitle = s().detailTitle,
                    dialogErrorMessage = all().noNetworkMessage,
                    dialogErrorRequestId = null,
                )
            }
        }
    }

    private fun handleDetailWriteError(leadId: String, error: SalesLeadApiException, formEdit: Boolean) {
        val code = error.auth.code
        val status = error.auth.status
        when {
            error.auth.isSessionExpired -> onSessionExpired(error.auth)
            code == "SALES_LEAD_TAIL_READ_ONLY" -> {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    isActionBusy = false,
                    mode = SalesLeadScreenMode.DETAIL,
                    isTailReadOnly = true,
                    bannerMessage = s().tailReadOnlyError,
                    bannerIsError = true,
                )
            }
            status == 409 && code == "VERSION_CONFLICT" -> {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    isActionBusy = false,
                    mode = SalesLeadScreenMode.DETAIL,
                    bannerMessage = s().versionConflictMessage,
                    bannerIsError = true,
                )
                openDetail(leadId)
            }
            code == "LEAD_RMN_EXISTS" && formEdit -> {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    fieldErrors = mapOf("rmn" to s().leadDuplicateRmnError),
                    bannerMessage = s().leadDuplicateRmnError,
                    bannerIsError = true,
                )
            }
            formEdit && status == 422 -> {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    fieldErrors = SalesLeadValidation.parseFieldErrors(error.fieldErrorsElement, s()),
                    bannerMessage = error.auth.message.takeIf { it.isNotBlank() && it != code },
                    bannerIsError = true,
                )
            }
            else -> {
                mutableState.value = mutableState.value.copy(
                    isSavingForm = false,
                    isActionBusy = false,
                    dialogErrorTitle = s().detailTitle,
                    dialogErrorMessage = error.auth.message.takeIf { it.isNotBlank() && it != code }
                        ?: if (status == null) all().noNetworkMessage else s().loadFailed,
                    dialogErrorRequestId = error.auth.requestId,
                )
            }
        }
    }

    fun startAssistedOnboarding() {
        val current = mutableState.value
        val detail = current.detail ?: return
        if (!canCreate || detail.ownerEmployeeId != employeeId || current.isTailReadOnly) return
        val statusName = detail.status.name.lowercase()
        if (statusName != "new" && statusName != "onboarding_in_progress" && statusName != "rejected") return
        if (current.isStartingOnboarding || current.isActionBusy) return
        val isRejected = statusName == "rejected"
        val titleForError = when {
            isRejected -> s().actionCorrectApplication
            statusName == "onboarding_in_progress" && detail.id in current.correctionLeadIds -> s().actionContinueCorrection
            statusName == "onboarding_in_progress" -> s().actionContinueOnboarding
            else -> s().actionStartOnboarding
        }
        // Set busy synchronously before launching to prevent double taps.
        mutableState.value = current.copy(
            isStartingOnboarding = true,
            bannerMessage = null,
            bannerIsError = false,
            pendingCorrectionPreview = null,
        )
        viewModelScope.launch {
            val headers = authHeadersProvider() ?: run {
                mutableState.value = mutableState.value.copy(isStartingOnboarding = false)
                onSessionExpired(null)
                return@launch
            }
            try {
                val res = api.issueAssistTicket(headers, detail.id)
                val isCorrection = res.mode == FieldOnboardingAssistTicketResponseMode.CORRECTION
                val mode = if (statusName == "onboarding_in_progress" || isCorrection) {
                    OnboardingMode.Resume()
                } else {
                    OnboardingMode.NewAgent
                }
                val locale = if (langProvider() == "hi") OnboardingLocale.HI else OnboardingLocale.EN
                // No prefill from the lead in a correction: the merchant's saved values stand.
                val prefill = if (isCorrection) {
                    OnboardingAssistPrefill()
                } else {
                    OnboardingAssistPrefill(
                        customerName = res.prefill.customerName,
                        shopName = res.prefill.shopName,
                        shopAddress = res.prefill.shopAddress,
                        pincode = res.prefill.pincode,
                        city = res.prefill.city,
                        district = res.prefill.district,
                        state = res.prefill.state,
                        email = res.prefill.email,
                    )
                }
                val request = OnboardingRequest(
                    mode = mode,
                    baseUrl = onboardingBaseUrl,
                    prefillMobile = detail.rmn,
                    locale = locale,
                    backend = onboardingBackend,
                    debugHostAddress = onboardingDebugHostAddress,
                    assist = OnboardingAssist(
                        ticket = res.ticket,
                        mobile = detail.rmn,
                        prefill = prefill,
                    ),
                )
                val launch = PendingOnboardingLaunch(leadId = detail.id, request = request)
                val nextCorrectionIds = if (isCorrection) {
                    mutableState.value.correctionLeadIds + detail.id
                } else {
                    mutableState.value.correctionLeadIds - detail.id
                }
                val correctionItems = if (isCorrection) {
                    SalesCorrectionParser.parse(res.corrections, s())
                } else {
                    emptyList()
                }
                if (isCorrection && correctionItems.isNotEmpty()) {
                    mutableState.value = mutableState.value.copy(
                        isStartingOnboarding = false,
                        correctionLeadIds = nextCorrectionIds,
                        pendingCorrectionPreview = PendingCorrectionPreview(
                            leadId = detail.id,
                            items = correctionItems,
                            launch = launch,
                        ),
                    )
                } else {
                    mutableState.value = mutableState.value.copy(
                        isStartingOnboarding = false,
                        correctionLeadIds = nextCorrectionIds,
                        pendingOnboardingLaunch = launch,
                    )
                }
            } catch (error: SalesLeadApiException) {
                if (error.auth.isSessionExpired) {
                    mutableState.value = mutableState.value.copy(
                        isStartingOnboarding = false,
                        pendingOnboardingLaunch = null,
                        pendingCorrectionPreview = null,
                    )
                    onSessionExpired(error.auth)
                } else {
                    val isCorrectionError = isRejected || detail.id in mutableState.value.correctionLeadIds
                    val msg = assistTicketErrorMessage(error.auth.code, error.auth.status, isCorrectionError)
                    mutableState.value = mutableState.value.copy(
                        isStartingOnboarding = false,
                        dialogErrorTitle = titleForError,
                        dialogErrorMessage = msg,
                        dialogErrorRequestId = error.auth.requestId,
                    )
                }
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isStartingOnboarding = false,
                    dialogErrorTitle = titleForError,
                    dialogErrorMessage = all().noNetworkMessage,
                    dialogErrorRequestId = null,
                )
            }
        }
    }

    fun confirmCorrectionPreview() {
        val preview = mutableState.value.pendingCorrectionPreview ?: return
        mutableState.value = mutableState.value.copy(
            pendingCorrectionPreview = null,
            pendingOnboardingLaunch = preview.launch,
        )
    }

    fun dismissCorrectionPreview() {
        mutableState.value = mutableState.value.copy(pendingCorrectionPreview = null)
    }

    fun consumePendingOnboardingLaunch(): PendingOnboardingLaunch? {
        val pending = mutableState.value.pendingOnboardingLaunch ?: return null
        mutableState.value = mutableState.value.copy(pendingOnboardingLaunch = null)
        return pending
    }

    fun onAssistedOnboardingResult(leadId: String, result: OnboardingResult) {
        val (message, isError) = when (result) {
            is OnboardingResult.Pending -> s().onboardingResultPending to false
            OnboardingResult.Completed -> s().onboardingResultCompleted to false
            OnboardingResult.Rejected -> s().onboardingResultRejected to true
            OnboardingResult.Cancelled -> null to false
            OnboardingResult.LocationDenied -> s().onboardingResultLocationDenied to true
            is OnboardingResult.Failed -> onboardingFailureMessage(result.code) to true
        }
        mutableState.value = mutableState.value.copy(
            isStartingOnboarding = false,
            pendingOnboardingLaunch = null,
            pendingCorrectionPreview = null,
            bannerMessage = message,
            bannerIsError = isError,
        )
        // Always reload both the lead detail and list after the SDK closes, for any reason.
        openDetail(leadId)
        if (canRead) loadList(reset = true)
    }

    private fun assistTicketErrorMessage(code: String?, status: Int?, isCorrection: Boolean): String = when (code) {
        "SALES_ASSIST_NOT_OWNER" -> s().onboardingTicketNotOwner
        "SALES_ASSIST_STATUS_UNAVAILABLE" -> if (isCorrection) {
            s().onboardingTicketCorrectionUnavailable
        } else {
            s().onboardingTicketStatusUnavailable
        }
        "SALES_ASSIST_EMPLOYEE_RMN_FORBIDDEN" -> s().onboardingTicketEmployeeRmn
        "SALES_ASSIST_AGENT_ALREADY_EXISTS" -> s().onboardingTicketAgentExists
        "SALES_LEAD_NOT_FOUND" -> s().onboardingTicketLeadNotFound
        "SALES_LEAD_FORBIDDEN" -> s().onboardingTicketForbidden
        else -> if (status == null) all().noNetworkMessage else s().onboardingTicketFailed
    }

    private fun onboardingFailureMessage(code: String): String = when (code) {
        "ASSIST_TICKET_INVALID" -> s().onboardingResultTicketInvalid
        "ASSIST_TICKET_RMN_MISMATCH" -> s().onboardingResultRmnMismatch
        "ASSIST_APPLICATION_SUBMITTED" -> s().onboardingResultSubmittedClosed
        "ONBOARDING_STEP_UNAVAILABLE" -> s().onboardingResultCorrectionUnavailable
        "APPLICANT_REQUIRED", "SESSION_EXPIRED" -> s().onboardingResultSessionEnded
        else -> s().onboardingResultFailed
    }

    fun dismissBanner() {
        mutableState.value = mutableState.value.copy(bannerMessage = null, bannerIsError = false)
    }

    fun dismissErrorDialog() {
        mutableState.value = mutableState.value.copy(
            dialogErrorTitle = null,
            dialogErrorMessage = null,
            dialogErrorRequestId = null,
        )
    }

    // ---- Visits on open leads (SALES-21) ----
    fun loadLeadVisits(reset: Boolean = true) {
        val leadId = mutableState.value.detail?.id ?: activeDetailLeadId ?: return
        val api = visitsApi ?: return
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
                if (seq != visitsRequestSeq || activeDetailLeadId != leadId) return@launch
                onSessionExpired(null)
                return@launch
            }
            try {
                val res = api.list(
                    headers = headers,
                    subjectType = "lead",
                    subjectId = leadId,
                    cursor = cursor,
                    limit = PAGE_SIZE,
                )
                if (seq != visitsRequestSeq || activeDetailLeadId != leadId) return@launch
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
                if (seq != visitsRequestSeq || activeDetailLeadId != leadId) return@launch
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
                if (seq != visitsRequestSeq || activeDetailLeadId != leadId) return@launch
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

    fun loadLeadVisitPhoto(visitId: String) {
        val leadIdAtStart = activeDetailLeadId ?: return
        val api = visitsApi ?: return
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
                if (activeDetailLeadId != leadIdAtStart) return@launch
                val latest = mutableState.value.visitHistory
                mutableState.value = mutableState.value.copy(
                    visitHistory = latest.copy(loadingPhotoIds = latest.loadingPhotoIds - visitId),
                )
                return@launch
            }
            val bytes = runCatching { api.photoBytes(headers, visitId) }.getOrNull()
            if (activeDetailLeadId != leadIdAtStart) return@launch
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

    fun openRecordVisit() {
        val d = mutableState.value.detail
        val row = mutableState.value.selectedLeadRow
        val targetId = d?.id ?: row?.id ?: return
        val targetLabel = d?.shopName ?: row?.shopName.orEmpty()
        val statusName = d?.status?.name?.lowercase() ?: row?.status.orEmpty()
        val isOpen = statusName in OPEN_LEAD_STATUSES
        if (!canRecordVisit || d?.canRecordVisit == false || !isOpen || mutableState.value.isTailReadOnly) return
        val cached = visitOptionsCache?.load(langProvider()).orEmpty()
        mutableState.value = mutableState.value.copy(
            mode = SalesLeadScreenMode.RECORD_VISIT,
            visitForm = SalesVisitFormState(
                draft = VisitFormDraft(
                    subjectType = "lead",
                    subjectId = targetId,
                    subjectLabel = targetLabel,
                ),
                outcomes = cached,
            ),
        )
        loadVisitOptions()
    }

    fun loadVisitOptions() {
        val api = visitsApi ?: return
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
                val opts = api.options(headers)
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
            visitForm = cur.copy(draft = updated, fieldErrors = cur.fieldErrors - cleared),
        )
    }

    fun requestBackFromVisitForm() {
        val form = mutableState.value.visitForm ?: return
        if (form.isSaving) return
        if (form.draft.hasUserInput()) {
            mutableState.value = mutableState.value.copy(visitForm = form.copy(showDiscardDialog = true))
        } else {
            mutableState.value = mutableState.value.copy(mode = SalesLeadScreenMode.DETAIL, visitForm = null)
        }
    }

    fun confirmDiscardVisitForm() {
        val form = mutableState.value.visitForm
        mediaStore.delete(employeeId, form?.draft?.photoMediaKey)
        mutableState.value = mutableState.value.copy(mode = SalesLeadScreenMode.DETAIL, visitForm = null)
    }

    fun dismissDiscardVisitDialog() {
        val form = mutableState.value.visitForm ?: return
        mutableState.value = mutableState.value.copy(visitForm = form.copy(showDiscardDialog = false))
    }

    fun submitVisit() {
        val store = visitQueueStore ?: return
        val sender = visitQueueSender ?: return
        val form = mutableState.value.visitForm ?: return
        if (form.isSaving) return
        val errors = SalesVisitValidation.validate(form.draft, v())
        if (errors.isNotEmpty()) {
            mutableState.value = mutableState.value.copy(visitForm = form.copy(fieldErrors = errors))
            return
        }
        val queued = store.enqueueNew(employeeId, form.draft, newIdempotencyKey())
        mutableState.value = mutableState.value.copy(
            visitForm = form.copy(isSaving = true, fieldErrors = emptyMap(), bannerMessage = null),
        )
        viewModelScope.launch {
            when (sender.sendOne(employeeId, queued)) {
                SalesVisitQueueSender.SendOneResult.SENT -> {
                    mutableState.value = mutableState.value.copy(
                        mode = SalesLeadScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = store.listActionable(employeeId),
                        bannerMessage = v().visitSavedSuccess,
                        bannerIsError = false,
                    )
                    if (canReadVisits) loadLeadVisits(reset = true)
                }
                SalesVisitQueueSender.SendOneResult.SKIPPED -> {
                    val latest = store.get(employeeId, queued.localId)
                    val (msg, isErr) = when (latest?.state) {
                        null -> v().visitRemovedMessage to false
                        QueuedVisitState.SENT -> v().visitSavedSuccess to false
                        QueuedVisitState.EXPIRED -> (latest.errorMessage ?: v().visitExpiredReason) to true
                        QueuedVisitState.REFUSED -> (latest.errorMessage ?: v().refusedGeneric) to true
                        else -> v().visitQueuedMessage to false
                    }
                    mutableState.value = mutableState.value.copy(
                        mode = SalesLeadScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = store.listActionable(employeeId),
                        bannerMessage = msg,
                        bannerIsError = isErr,
                    )
                }
                SalesVisitQueueSender.SendOneResult.RETRY -> {
                    enqueueWorker(employeeId)
                    mutableState.value = mutableState.value.copy(
                        mode = SalesLeadScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = store.listActionable(employeeId),
                        bannerMessage = v().visitQueuedMessage,
                        bannerIsError = false,
                    )
                }
                SalesVisitQueueSender.SendOneResult.EXPIRED -> {
                    val refreshed = store.get(employeeId, queued.localId)
                    mutableState.value = mutableState.value.copy(
                        mode = SalesLeadScreenMode.DETAIL,
                        visitForm = null,
                        queuedVisits = store.listActionable(employeeId),
                        bannerMessage = refreshed?.errorMessage ?: v().visitExpiredReason,
                        bannerIsError = true,
                    )
                }
                SalesVisitQueueSender.SendOneResult.REFUSED -> {
                    val refreshed = store.get(employeeId, queued.localId)
                    val isTail = refreshed?.errorCode == "SALES_VISIT_TAIL_READ_ONLY"
                    mutableState.value = mutableState.value.copy(
                        mode = SalesLeadScreenMode.DETAIL,
                        visitForm = null,
                        isTailReadOnly = isTail || mutableState.value.isTailReadOnly,
                        queuedVisits = store.listActionable(employeeId),
                        bannerMessage = refreshed?.errorMessage ?: v().refusedGeneric,
                        bannerIsError = true,
                    )
                }
                SalesVisitQueueSender.SendOneResult.OWNER_CHANGED -> {
                    mutableState.value = mutableState.value.copy(
                        mode = SalesLeadScreenMode.DETAIL,
                        visitForm = null,
                    )
                }
            }
        }
    }

    fun retryQueuedVisit(localId: String) {
        val store = visitQueueStore ?: return
        val sender = visitQueueSender ?: return
        val item = store.get(employeeId, localId) ?: return
        if (item.state != QueuedVisitState.WAITING && item.state != QueuedVisitState.SENDING) return
        viewModelScope.launch {
            sender.sendOne(employeeId, item)
            refreshQueue()
            if (mutableState.value.mode == SalesLeadScreenMode.DETAIL && canReadVisits) {
                loadLeadVisits(reset = true)
            }
        }
    }

    fun removeQueuedVisit(localId: String) {
        visitQueueStore?.remove(employeeId, localId, deletePhoto = true)
        refreshQueue()
    }

    companion object {
        const val PAGE_SIZE = 20
        val OPEN_LEAD_STATUSES = setOf("new", "onboarding_in_progress", "kyc_submitted", "rejected")
    }
}
