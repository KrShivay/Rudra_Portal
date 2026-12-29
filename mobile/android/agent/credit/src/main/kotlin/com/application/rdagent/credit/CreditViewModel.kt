package com.application.rdagent.credit

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppCancelCreditRequestRequest
import com.application.rdagent.common.api.generated.AppCancelCreditRequestResponse
import com.application.rdagent.common.api.generated.AppCancelCreditRequestResponseMode
import com.application.rdagent.common.api.generated.AppCreateCreditRequestRequest
import com.application.rdagent.common.api.generated.AppCreateCreditRequestResponse
import com.application.rdagent.common.api.generated.AppCreateCreditRequestResponseState
import com.application.rdagent.common.api.generated.AppEditCreditRequestRequest
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponse
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppGetCreditRequestResponse
import com.application.rdagent.common.api.generated.AppGetCreditRequestResponseAccount
import com.application.rdagent.common.api.generated.AppGetCreditRequestResponseMode
import com.application.rdagent.common.api.generated.AppGetCreditRequestResponseReason
import com.application.rdagent.common.api.generated.AppGetCreditRequestResponseReasonCode
import com.application.rdagent.common.api.generated.AppGetCreditRequestResponseState
import com.application.rdagent.common.api.generated.AppGetProfileDetailsResponse
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponse
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItem
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItemModesItem
import com.application.rdagent.common.api.generated.AppListCreditDepositBranchesResponse
import com.application.rdagent.common.api.generated.AppListCreditDepositBranchesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCreditRequestsResponse
import com.application.rdagent.common.api.generated.AppListCreditRequestsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCreditRequestsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.upload
import com.application.rdagent.common.ui.ReceiptStatus
import java.net.URLDecoder
import java.net.URLEncoder
import java.time.Clock
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

data class CreditOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class CreditPendingState(
    val creditRequestId: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
)

data class CreditReceiptData(
    val id: String,
    val bankName: String,
    val accountLast4: String,
    val mode: String,
    val amountPaise: Long,
    val utrLast4: String?,
    val depositDate: String,
    val branch: String?,
    val remarks: String?,
    val hasSlip: Boolean,
    val state: String,
    val reasonCode: String?,
    val timestampIso: String,
    val message: String?,
)

data class CreditUiState(
    val tab: CreditTab = CreditTab.NEW_REQUEST,
    val accounts: List<AppGetCreditAccountsResponseAccountsItem> = emptyList(),
    val limits: AppGetCreditAccountsResponseLimits? = null,
    val loadingAccounts: Boolean = false,
    val accountsError: String? = null,
    val selectedAccountId: String = "",
    val lockedAccount: AppGetCreditAccountsResponseAccountsItem? = null,
    val selectedMode: AppGetCreditAccountsResponseAccountsItemModesItem? = null,
    val amountInput: String = "",
    val depositDate: String = "",
    val utr: String = "",
    val branchName: String = "",
    val branchCode: String = "",
    val remarks: String = "",
    val slip: CreditSlipDraft? = null,
    val existingSlipId: String? = null,
    val editingRequestId: String? = null,
    val loadingEdit: Boolean = false,
    val editIdempotencyKey: String? = null,
    val editKeyFingerprint: String? = null,
    val fieldErrors: CreditFieldErrors = CreditFieldErrors(),
    val prepared: PreparedCreditRequest? = null,
    val submitting: Boolean = false,
    val outcomeDialog: CreditOutcomeDialogState? = null,
    val pending: CreditPendingState? = null,
    val receipt: CreditReceiptData? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    // Today / requests list
    val requests: List<AppListCreditRequestsResponseItemsItem> = emptyList(),
    val loadingRequests: Boolean = false,
    val requestsError: String? = null,
    val requestStateFilter: AppListCreditRequestsResponseItemsItemState? = null,
    val nextCursor: String? = null,
    val cancellingId: String? = null,
    val cancelConfirmId: String? = null,
    val cancelRemarksInput: String = "",
    val cancelRemarksError: String? = null,
    // Request detail
    val detailId: String? = null,
    val detail: AppGetCreditRequestResponse? = null,
    val loadingDetail: Boolean = false,
    val detailError: String? = null,
    // Deposit banks, branches & challan
    val depositBanks: List<AppListCreditDepositBanksResponseBanksItem> = emptyList(),
    val depositBanksLoaded: Boolean = false,
    val loadingDepositBanks: Boolean = false,
    val depositBanksError: String? = null,
    val depositModeFilter: AppListCreditDepositBanksResponseBanksItemModesItem? = null,
    val branchesBank: AppListCreditDepositBanksResponseBanksItem? = null,
    val branchesQuery: String = "",
    val branches: List<AppListCreditDepositBranchesResponseItemsItem> = emptyList(),
    val branchesOffset: Long = 0L,
    val branchesNextOffset: Long? = null,
    val loadingBranches: Boolean = false,
    val branchesError: String? = null,
    val challanBank: AppListCreditDepositBanksResponseBanksItem? = null,
    val profileName: String? = null,
    val profileMobileLast4: String? = null,
    val loadingProfile: Boolean = false,
    val profileError: String? = null,
) {
    val isEditing: Boolean get() = editingRequestId != null

    val whitelistedAccounts: List<AppGetCreditAccountsResponseAccountsItem>
        get() {
            if (!depositBanksLoaded) return accounts
            val allowedIds = depositBanks.mapTo(HashSet()) { it.id }
            val filtered = accounts.filter { it.id in allowedIds }
            if (filtered.isNotEmpty() || accounts.isNotEmpty()) return filtered
            return depositBanks.map { bank ->
                AppGetCreditAccountsResponseAccountsItem(
                    id = bank.id,
                    bankName = bank.bankName,
                    accountLast4 = bank.accountLast4,
                    ifsc = bank.ifsc,
                    modes = bank.modes.mapNotNull { mode ->
                        when (mode) {
                            AppListCreditDepositBanksResponseBanksItemModesItem.NEFT -> AppGetCreditAccountsResponseAccountsItemModesItem.NEFT
                            AppListCreditDepositBanksResponseBanksItemModesItem.RTGS -> AppGetCreditAccountsResponseAccountsItemModesItem.RTGS
                            AppListCreditDepositBanksResponseBanksItemModesItem.IMPS -> AppGetCreditAccountsResponseAccountsItemModesItem.IMPS
                            AppListCreditDepositBanksResponseBanksItemModesItem.CASH -> AppGetCreditAccountsResponseAccountsItemModesItem.CASH
                            AppListCreditDepositBanksResponseBanksItemModesItem.CHEQUE -> null
                        }
                    },
                )
            }
        }

    val selectedAccount: AppGetCreditAccountsResponseAccountsItem?
        get() = whitelistedAccounts.firstOrNull { it.id == selectedAccountId } ?: lockedAccount

    val filteredDepositBanks: List<AppListCreditDepositBanksResponseBanksItem>
        get() = depositModeFilter?.let { mode ->
            depositBanks.filter { mode in it.modes }
        } ?: depositBanks
}

sealed interface CreditNavEvent {
    data object OpenHome : CreditNavEvent
    data object OpenReceipt : CreditNavEvent
    data object OpenPending : CreditNavEvent
    data object OpenDetail : CreditNavEvent
    data object SessionExpired : CreditNavEvent
}

class CreditViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { host.money.pendingRecords("credit") },
    private val clock: Clock = Clock.system(CreditValidation.IST_ZONE),
) {
    private fun strings(): CreditMessageSet = CreditStrings.forLang(host.language.value)

    private val _state = MutableStateFlow(CreditUiState())
    val state: StateFlow<CreditUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<CreditNavEvent?>(null)
    val lastNavEvent: StateFlow<CreditNavEvent?> = _lastNavEvent.asStateFlow()
    private var accountsRequest = 0
    private var requestsRequest = 0
    private var detailRequest = 0
    private var depositBanksRequest = 0

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "credit" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    fun dismissAvailablePendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    fun selectTab(tab: CreditTab) {
        _state.update { it.copy(tab = tab) }
    }

    suspend fun loadAccounts() {
        val request = ++accountsRequest
        _state.update { it.copy(loadingAccounts = true, accountsError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appGetCreditAccounts(),
                responseSerializer = AppGetCreditAccountsResponse.serializer(),
            )
            if (request != accountsRequest) return
            _state.update { current ->
                if (current.isEditing) {
                    current.copy(
                        accounts = response.accounts,
                        limits = response.limits,
                        loadingAccounts = false,
                        accountsError = null,
                    )
                } else {
                    val validAccount = current.selectedAccountId.takeIf { id ->
                        response.accounts.any { it.id == id }
                    } ?: ""
                    val validMode = if (validAccount.isEmpty()) null else current.selectedMode
                    current.copy(
                        accounts = response.accounts,
                        limits = response.limits,
                        selectedAccountId = validAccount,
                        selectedMode = validMode,
                        loadingAccounts = false,
                        accountsError = null,
                    )
                }
            }
            preselectSingle()
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == accountsRequest) {
                _state.update { it.copy(loadingAccounts = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            if (request != accountsRequest) return
            _state.update { it.copy(loadingAccounts = false, accountsError = error.message) }
        }
    }

    /** With only one account, or one mode on it, there is nothing to choose. */
    private fun preselectSingle() = _state.update { current ->
        if (current.isEditing) return@update current
        val account = current.selectedAccount ?: current.whitelistedAccounts.singleOrNull() ?: return@update current
        current.copy(
            selectedAccountId = account.id,
            selectedMode = current.selectedMode ?: account.modes.singleOrNull(),
        )
    }

    fun selectAccount(accountId: String) {
        if (_state.value.isEditing) return
        if (_state.value.whitelistedAccounts.none { it.id == accountId }) return
        _state.update {
            it.copy(
                selectedAccountId = accountId,
                selectedMode = null,
                utr = "",
                fieldErrors = it.fieldErrors.copy(accountId = null, mode = null, utr = null),
            )
        }
        preselectSingle()
    }

    fun selectMode(mode: AppGetCreditAccountsResponseAccountsItemModesItem) {
        if (_state.value.isEditing) return
        _state.update {
            it.copy(
                selectedMode = mode,
                utr = "",
                fieldErrors = it.fieldErrors.copy(mode = null, utr = null),
            )
        }
    }

    fun updateAmount(value: String) {
        if (_state.value.isEditing) return
        _state.update {
            it.copy(
                amountInput = value,
                fieldErrors = it.fieldErrors.copy(amount = null),
            )
        }
    }

    fun updateDepositDate(yyyyMmDd: String) {
        _state.update {
            it.copy(
                depositDate = yyyyMmDd,
                fieldErrors = it.fieldErrors.copy(depositDate = null),
            )
        }
    }

    fun updateUtr(value: String) {
        val sanitized = value.uppercase().filter { it.isLetterOrDigit() }.take(22)
        _state.update {
            it.copy(
                utr = sanitized,
                fieldErrors = it.fieldErrors.copy(utr = null),
            )
        }
    }

    fun updateBranchName(value: String) {
        val sanitized = value.filter { it.isLetter() || it == ' ' }.take(55)
        _state.update {
            it.copy(
                branchName = sanitized,
                fieldErrors = it.fieldErrors.copy(branchName = null),
            )
        }
    }

    fun updateBranchCode(value: String) {
        val sanitized = value.filter { it.isLetterOrDigit() }.take(15)
        _state.update {
            it.copy(
                branchCode = sanitized,
                fieldErrors = it.fieldErrors.copy(branchCode = null),
            )
        }
    }

    fun updateRemarks(value: String) {
        val sanitized = value.filter { it.isLetterOrDigit() || it == ',' || it == '.' || it == ' ' }.take(140)
        _state.update {
            it.copy(
                remarks = sanitized,
                fieldErrors = it.fieldErrors.copy(remarks = null),
            )
        }
    }

    fun setSlip(bytes: ByteArray, contentType: String, fileName: String) {
        val err = CreditValidation.validateSlip(bytes, contentType, host.language.value)
        if (err != null) {
            _state.update {
                it.copy(
                    slip = null,
                    fieldErrors = it.fieldErrors.copy(slip = err),
                )
            }
            return
        }
        _state.update {
            it.copy(
                slip = CreditSlipDraft(bytes = bytes, contentType = contentType, fileName = fileName),
                fieldErrors = it.fieldErrors.copy(slip = null),
            )
        }
    }

    fun clearSlip() {
        _state.update {
            it.copy(
                slip = null,
                fieldErrors = it.fieldErrors.copy(slip = null),
            )
        }
    }

    suspend fun startEdit(id: String) {
        if (_state.value.loadingEdit) return
        _state.update { it.copy(loadingEdit = true, outcomeDialog = null) }
        try {
            if (_state.value.accounts.isEmpty()) {
                loadAccounts()
            }
            val detail = host.call(
                route = AppRoutes.appGetCreditRequest(id),
                responseSerializer = AppGetCreditRequestResponse.serializer(),
            )
            if (detail.state != AppGetCreditRequestResponseState.PENDING) {
                _state.update {
                    it.copy(
                        loadingEdit = false,
                        outcomeDialog = CreditOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().cannotEditTitle,
                            message = strings().cannotEditMessage,
                        ),
                    )
                }
                return
            }
            val mappedMode = when (detail.mode) {
                AppGetCreditRequestResponseMode.NEFT -> AppGetCreditAccountsResponseAccountsItemModesItem.NEFT
                AppGetCreditRequestResponseMode.RTGS -> AppGetCreditAccountsResponseAccountsItemModesItem.RTGS
                AppGetCreditRequestResponseMode.IMPS -> AppGetCreditAccountsResponseAccountsItemModesItem.IMPS
                AppGetCreditRequestResponseMode.CASH -> AppGetCreditAccountsResponseAccountsItemModesItem.CASH
            }
            val matchedAccount = _state.value.accounts.firstOrNull {
                it.bankName == detail.account.bankName && it.accountLast4 == detail.account.accountLast4
            }
            val fallbackAccount = matchedAccount ?: AppGetCreditAccountsResponseAccountsItem(
                id = "locked-${detail.id}",
                bankName = detail.account.bankName,
                accountLast4 = detail.account.accountLast4,
                ifsc = "",
                modes = listOf(mappedMode),
            )
            val amountStr = "${detail.amount / 100}.${(detail.amount % 100).toString().padStart(2, '0')}"
            _state.update {
                it.copy(
                    loadingEdit = false,
                    tab = CreditTab.NEW_REQUEST,
                    editingRequestId = detail.id,
                    selectedAccountId = fallbackAccount.id,
                    lockedAccount = if (matchedAccount == null) fallbackAccount else null,
                    selectedMode = mappedMode,
                    amountInput = amountStr,
                    depositDate = detail.depositDate,
                    utr = detail.utr.orEmpty(),
                    branchName = detail.branchName ?: detail.branch.orEmpty(),
                    branchCode = detail.branchCode.orEmpty(),
                    remarks = detail.remarks.orEmpty(),
                    slip = null,
                    existingSlipId = detail.slipId,
                    editIdempotencyKey = null,
                    editKeyFingerprint = null,
                    prepared = null,
                    fieldErrors = CreditFieldErrors(),
                )
            }
            _lastNavEvent.value = CreditNavEvent.OpenHome
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingEdit = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                _state.update { it.copy(loadingEdit = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    loadingEdit = false,
                    outcomeDialog = CreditOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().couldNotLoadRequest,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    fun cancelEdit() {
        _state.update {
            it.copy(
                editingRequestId = null,
                lockedAccount = null,
                existingSlipId = null,
                editIdempotencyKey = null,
                editKeyFingerprint = null,
                amountInput = "",
                depositDate = "",
                utr = "",
                branchName = "",
                branchCode = "",
                remarks = "",
                slip = null,
                prepared = null,
                fieldErrors = CreditFieldErrors(),
            )
        }
    }

    fun validateForConfirm(): Boolean {
        val current = _state.value
        val (errors, prepared) = CreditValidation.validateForm(
            account = current.selectedAccount,
            mode = current.selectedMode,
            amountInput = current.amountInput,
            depositDate = current.depositDate,
            utr = current.utr,
            branchName = current.branchName,
            branchCode = current.branchCode,
            remarks = current.remarks,
            slip = current.slip,
            limits = current.limits,
            editingRequestId = current.editingRequestId,
            existingSlipId = current.existingSlipId,
            clock = clock,
            lang = host.language.value,
        )
        _state.update { it.copy(fieldErrors = errors, prepared = prepared) }
        return prepared != null
    }

    suspend fun submitCreditRequest() {
        val current = _state.value
        val prepared = current.prepared ?: run {
            if (!validateForConfirm()) return
            _state.value.prepared ?: return
        }
        if (current.submitting) return
        _state.update { it.copy(submitting = true, outcomeDialog = null) }

        var slipId = current.slip?.slipId
        val slipDraft = current.slip
        if (slipDraft != null && slipId == null) {
            try {
                val uploaded = host.upload(
                    route = AppRoutes.appUploadCreditSlip(),
                    bytes = slipDraft.bytes,
                    contentType = slipDraft.contentType,
                    responseSerializer = CreditSlipUploadResponse.serializer(),
                )
                slipId = uploaded.slipId
                _state.update {
                    it.copy(slip = it.slip?.copy(slipId = slipId))
                }
            } catch (error: AgentCallException) {
                if (error.isSessionExpired) {
                    _state.update { it.copy(submitting = false) }
                    host.navigator.sessionExpired()
                    _lastNavEvent.value = CreditNavEvent.SessionExpired
                    return
                }
                val mapped = CreditValidation.mapServerFieldErrors(error.fieldErrors, error.code, error.message)
                if (mapped != null) {
                    _state.update {
                        it.copy(
                            submitting = false,
                            fieldErrors = mapped,
                            outcomeDialog = CreditOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().slipUploadFailedTitle,
                                message = mapped.slip ?: error.message,
                                requestId = error.requestId,
                            ),
                        )
                    }
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            outcomeDialog = CreditOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().slipUploadFailedTitle,
                                message = error.message,
                                requestId = error.requestId,
                            ),
                        )
                    }
                }
                return
            }
        }

        if (prepared.isEditing) {
            submitEditRequest(prepared = prepared, uploadedSlipId = slipId)
            return
        }

        val action = createMoneyAction(
            amountPaise = prepared.amountPaise,
            buildBody = { tpin -> prepared.toRequestJson(slipId = slipId, tpin = tpin) },
        )
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome)
    }

    private suspend fun submitEditRequest(
        prepared: PreparedCreditRequest,
        uploadedSlipId: String?,
    ) {
        val editId = prepared.editingRequestId ?: return
        val resolvedSlipId = uploadedSlipId ?: prepared.existingSlipId
        val fingerprint = listOf(
            editId,
            prepared.depositDate,
            prepared.branchName,
            prepared.branchCode,
            prepared.remarks,
            if (prepared.mode == AppGetCreditAccountsResponseAccountsItemModesItem.CASH) "" else prepared.utr,
            resolvedSlipId.orEmpty(),
        ).joinToString("|")

        val stateBefore = _state.value
        val idempotencyKey = if (
            stateBefore.editIdempotencyKey != null &&
            stateBefore.editKeyFingerprint == fingerprint
        ) {
            stateBefore.editIdempotencyKey
        } else {
            UUID.randomUUID().toString()
        }
        _state.update {
            it.copy(
                editIdempotencyKey = idempotencyKey,
                editKeyFingerprint = fingerprint,
            )
        }

        val action = MoneyAction<AppEditCreditRequestRequest, JsonElement>(
            serviceId = "credit",
            route = AppRoutes.appEditCreditRequest(editId),
            title = strings().updateTpinTitle,
            amountPaise = prepared.amountPaise,
            buildBody = { tpin ->
                AppJson.decodeFromJsonElement(
                    AppEditCreditRequestRequest.serializer(),
                    prepared.toEditJson(slipId = resolvedSlipId, tpin = tpin),
                )
            },
            serializer = AppEditCreditRequestRequest.serializer(),
            responseSerializer = JsonElement.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { editId },
            messageOf = { strings().updateSuccessMessage },
            tpinRequired = true,
        )

        when (val outcome = host.money.submit(action, idempotencyKey)) {
            is MoneyOutcome.Success -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        editingRequestId = null,
                        lockedAccount = null,
                        existingSlipId = null,
                        editIdempotencyKey = null,
                        editKeyFingerprint = null,
                        amountInput = "",
                        depositDate = "",
                        utr = "",
                        branchName = "",
                        branchCode = "",
                        remarks = "",
                        slip = null,
                        prepared = null,
                        fieldErrors = CreditFieldErrors(),
                        tab = CreditTab.TODAY,
                        outcomeDialog = CreditOutcomeDialogState(
                            status = ReceiptStatus.SUCCESS,
                            title = strings().requestUpdatedTitle,
                            message = outcome.message ?: strings().updateSuccessMessage,
                        ),
                    )
                }
                loadRequests()
                _lastNavEvent.value = CreditNavEvent.OpenHome
            }
            is MoneyOutcome.Pending -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = CreditOutcomeDialogState(
                            status = ReceiptStatus.PENDING,
                            title = strings().updatePendingTitle,
                            message = outcome.message ?: strings().updatePendingMessage,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            is MoneyOutcome.Failed -> {
                val mapped = CreditValidation.mapServerFieldErrors(
                    fieldErrors = outcome.fieldErrors,
                    code = outcome.code,
                    detail = outcome.message,
                )
                _state.update {
                    it.copy(
                        submitting = false,
                        fieldErrors = mapped ?: it.fieldErrors,
                        slip = if (mapped?.slip != null) it.slip?.copy(slipId = null) else it.slip,
                        outcomeDialog = CreditOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().couldNotUpdateTitle,
                            message = outcome.message ?: strings().couldNotUpdateTitle,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
            }
        }
    }

    suspend fun resumePending(
        record: PendingMoneyRecord? = _state.value.availablePendingRecord ?: _state.value.pending?.record,
    ) {
        if (record == null || _state.value.submitting) return
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val saved = runCatching { AppJson.parseToJsonElement(record.bodyWithoutTpinJson) as JsonObject }.getOrNull()
        if (saved != null && record.routePath != AppRoutes.appCreateCreditRequest().path) {
            resumeEdit(record, saved)
            return
        }
        if (saved == null) {
            showCannotResume()
            return
        }
        val action = createMoneyAction(
            amountPaise = null,
            buildBody = { tpin -> saved.withTpin(tpin) },
        )
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome, resumedRecord = record)
        checkStoredPendingRecords()
    }

    private fun showCannotResume() {
        _state.update {
            it.copy(
                submitting = false,
                availablePendingRecord = null,
                outcomeDialog = CreditOutcomeDialogState(
                    status = ReceiptStatus.FAILED,
                    title = strings().cannotResumeTitle,
                    message = strings().cannotResumeMessage,
                ),
            )
        }
    }

    /** A saved edit is sent again to the same request with its own key. */
    private suspend fun resumeEdit(record: PendingMoneyRecord, saved: JsonObject) {
        val editId = URLDecoder.decode(record.routePath.substringAfterLast('/'), "UTF-8")
        val body = runCatching {
            AppJson.decodeFromJsonElement(AppEditCreditRequestRequest.serializer(), saved.withTpin(""))
        }.getOrNull()
        if (body == null) {
            showCannotResume()
            return
        }
        val action = MoneyAction<AppEditCreditRequestRequest, JsonElement>(
            serviceId = "credit",
            route = AppRoutes.appEditCreditRequest(editId),
            title = strings().updateTpinTitle,
            amountPaise = null,
            buildBody = { tpin ->
                AppJson.decodeFromJsonElement(AppEditCreditRequestRequest.serializer(), saved.withTpin(tpin))
            },
            serializer = AppEditCreditRequestRequest.serializer(),
            responseSerializer = JsonElement.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { editId },
            messageOf = { strings().updateSuccessMessage },
            tpinRequired = true,
        )
        val outcome = host.money.resume(record, action)
        _state.update {
            it.copy(
                submitting = false,
                outcomeDialog = when (outcome) {
                    is MoneyOutcome.Success -> CreditOutcomeDialogState(
                        ReceiptStatus.SUCCESS, strings().requestUpdatedTitle, strings().updateSuccessMessage,
                    )
                    is MoneyOutcome.Pending -> CreditOutcomeDialogState(
                        ReceiptStatus.PENDING,
                        strings().updatePendingTitle,
                        outcome.message ?: strings().updatePendingMessage,
                        outcome.requestId,
                    )
                    is MoneyOutcome.Failed -> CreditOutcomeDialogState(
                        ReceiptStatus.FAILED,
                        strings().couldNotUpdateTitle,
                        outcome.message ?: strings().couldNotUpdateTitle,
                        outcome.requestId,
                    )
                    else -> null
                },
            )
        }
        checkStoredPendingRecords()
        if (outcome == MoneyOutcome.SessionExpired) {
            host.navigator.sessionExpired()
            _lastNavEvent.value = CreditNavEvent.SessionExpired
        }
    }

    private fun createMoneyAction(
        amountPaise: Long?,
        buildBody: (tpin: String?) -> AppCreateCreditRequestRequest,
    ): MoneyAction<AppCreateCreditRequestRequest, AppCreateCreditRequestResponse> = MoneyAction(
        serviceId = "credit",
        route = AppRoutes.appCreateCreditRequest(),
        title = strings().screenTitle,
        amountPaise = amountPaise,
        buildBody = buildBody,
        serializer = AppCreateCreditRequestRequest.serializer(),
        responseSerializer = AppCreateCreditRequestResponse.serializer(),
        stateOf = { res ->
            when (res.state) {
                AppCreateCreditRequestResponseState.SUCCESS -> TxnState.SUCCESS
                AppCreateCreditRequestResponseState.PENDING -> TxnState.PENDING
                AppCreateCreditRequestResponseState.FAILED -> TxnState.FAILED
            }
        },
        referenceOf = { it.id },
        messageOf = { it.message },
        tpinRequired = true,
    )

    private fun handleMoneyOutcome(
        outcome: MoneyOutcome<AppCreateCreditRequestResponse>,
        resumedRecord: PendingMoneyRecord? = null,
    ) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                val res = outcome.response
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = null,
                        availablePendingRecord = null,
                        receipt = res.toReceiptData(outcome.message),
                        amountInput = "",
                        depositDate = "",
                        utr = "",
                        branchName = "",
                        branchCode = "",
                        remarks = "",
                        slip = null,
                        prepared = null,
                        fieldErrors = CreditFieldErrors(),
                    )
                }
                _lastNavEvent.value = CreditNavEvent.OpenReceipt
            }
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                val msg = outcome.message
                    ?: res?.message
                    ?: strings().createSuccessFallback
                val record = resumedRecord ?: pendingRecordsProvider().lastOrNull {
                    it.serviceId == "credit" && it.routePath == AppRoutes.appCreateCreditRequest().path
                }
                _state.update {
                    val next = it.copy(
                        submitting = false,
                        pending = CreditPendingState(
                            creditRequestId = res?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            record = record,
                        ),
                    )
                    // A sent request leaves the entry, so it cannot be sent again under a new key.
                    if (resumedRecord != null) next else next.copy(
                        amountInput = "",
                        depositDate = "",
                        utr = "",
                        branchName = "",
                        branchCode = "",
                        remarks = "",
                        slip = null,
                        prepared = null,
                        fieldErrors = CreditFieldErrors(),
                    )
                }
                _lastNavEvent.value = CreditNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                val mapped = CreditValidation.mapServerFieldErrors(
                    fieldErrors = outcome.fieldErrors,
                    code = outcome.code,
                    detail = outcome.message,
                )
                _state.update {
                    it.copy(
                        submitting = false,
                        fieldErrors = mapped ?: it.fieldErrors,
                        slip = if (mapped?.slip != null) it.slip?.copy(slipId = null) else it.slip,
                        outcomeDialog = CreditOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().requestFailedTitle,
                            message = outcome.message ?: strings().requestFailedTitle,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
            }
        }
    }

    suspend fun checkPendingStatus() {
        val pending = _state.value.pending ?: return
        val id = pending.creditRequestId
        if (id == null && pending.record != null) {
            resumePending(pending.record)
            return
        }
        if (id == null) {
            _state.update {
                it.copy(
                    outcomeDialog = CreditOutcomeDialogState(
                        status = ReceiptStatus.PENDING,
                        title = strings().statusPendingTitle,
                        message = strings().statusPendingMissingId,
                        requestId = pending.requestId,
                    ),
                )
            }
            return
        }
        _state.update { it.copy(pending = pending.copy(checking = true)) }
        try {
            val res = host.call(
                route = AppRoutes.appGetCreditRequest(id),
                responseSerializer = AppGetCreditRequestResponse.serializer(),
            )
            when (res.state) {
                AppGetCreditRequestResponseState.SUCCESS -> {
                    _state.update {
                        it.copy(
                            pending = null,
                            receipt = res.toReceiptData(),
                        )
                    }
                    clearFinishedRecord(pending.record)
                    _lastNavEvent.value = CreditNavEvent.OpenReceipt
                }
                AppGetCreditRequestResponseState.FAILED -> {
                    _state.update {
                        it.copy(
                            pending = null,
                            outcomeDialog = CreditOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().requestRejectedTitle,
                                message = res.message
                                    ?: CreditValidation.reasonMessage(res.reason?.code?.name, host.language.value)
                                    ?: strings().requestFailedTitle,
                            ),
                        )
                    }
                    clearFinishedRecord(pending.record)
                }
                AppGetCreditRequestResponseState.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = pending.copy(
                                checking = false,
                                message = res.message ?: pending.message,
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    pending = pending.copy(checking = false),
                    outcomeDialog = CreditOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().statusCheckFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun loadRequests(
        stateFilter: AppListCreditRequestsResponseItemsItemState? = _state.value.requestStateFilter,
        loadMore: Boolean = false,
    ) {
        val cursor = if (loadMore) _state.value.nextCursor else null
        if (loadMore && (cursor == null || _state.value.loadingRequests)) return
        val request = ++requestsRequest
        _state.update {
            it.copy(
                loadingRequests = true,
                requestsError = null,
                requestStateFilter = stateFilter,
            )
        }
        try {
            val today = CreditValidation.istToday(0, clock)
            val queryParams = buildList {
                add("from=${urlEncode(today)}")
                add("to=${urlEncode(today)}")
                if (stateFilter != null) {
                    val stateStr = when (stateFilter) {
                        AppListCreditRequestsResponseItemsItemState.PENDING -> "pending"
                        AppListCreditRequestsResponseItemsItemState.SUCCESS -> "success"
                        AppListCreditRequestsResponseItemsItemState.FAILED -> "failed"
                    }
                    add("state=${urlEncode(stateStr)}")
                }
                if (cursor != null) add("cursor=${urlEncode(cursor)}")
            }.joinToString("&")
            val route = AppRoutes.appListCreditRequests()
            val response = host.call(
                route = route,
                responseSerializer = AppListCreditRequestsResponse.serializer(),
                pathOverride = "${route.path}?$queryParams",
            )
            if (request != requestsRequest) return
            _state.update {
                it.copy(
                    requests = if (loadMore) it.requests + response.items else response.items,
                    nextCursor = response.nextCursor,
                    loadingRequests = false,
                    requestsError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == requestsRequest) {
                _state.update { it.copy(loadingRequests = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            if (request != requestsRequest) return
            _state.update { it.copy(loadingRequests = false, requestsError = error.message) }
        }
    }

    fun promptCancelRequest(id: String?) {
        _state.update {
            it.copy(
                cancelConfirmId = id,
                cancelRemarksInput = "",
                cancelRemarksError = null,
            )
        }
    }

    fun updateCancelRemarks(value: String) {
        val sanitized = value.filter { it.isLetterOrDigit() || it == ',' || it == ' ' }.take(140)
        _state.update {
            it.copy(
                cancelRemarksInput = sanitized,
                cancelRemarksError = null,
            )
        }
    }

    suspend fun confirmCancelRequest() {
        val current = _state.value
        val id = current.cancelConfirmId ?: return
        val remarksErr = CreditValidation.validateCancelRemarks(current.cancelRemarksInput, lang = host.language.value)
        if (remarksErr != null) {
            _state.update { it.copy(cancelRemarksError = remarksErr) }
            return
        }
        val body = AppJson.encodeToString(
            AppCancelCreditRequestRequest.serializer(),
            AppCancelCreditRequestRequest(remarks = current.cancelRemarksInput.trim()),
        )
        _state.update { it.copy(cancellingId = id, cancelConfirmId = null, cancelRemarksError = null) }
        try {
            val updated = host.call(
                route = AppRoutes.appCancelCreditRequest(id),
                responseSerializer = AppCancelCreditRequestResponse.serializer(),
                jsonBody = body,
            )
            _state.update { state ->
                state.copy(
                    cancellingId = null,
                    cancelRemarksInput = "",
                    detail = if (state.detail?.id == id) updated.toDetailResponse() else state.detail,
                )
            }
            loadRequests()
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            val serverRemarkErr = error.fieldErrors["remarks"]?.firstOrNull()
                ?: if (error.code == "FIELD_CANCEL_REMARKS") error.message else null
            if (serverRemarkErr != null) {
                _state.update {
                    it.copy(
                        cancellingId = null,
                        cancelConfirmId = id,
                        cancelRemarksError = serverRemarkErr,
                    )
                }
            } else {
                _state.update {
                    it.copy(
                        cancellingId = null,
                        outcomeDialog = CreditOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().cancelFailedTitle,
                            message = error.message,
                            requestId = error.requestId,
                        ),
                    )
                }
            }
        }
    }

    fun openDetail(id: String) {
        _state.update { it.copy(detailId = id, detail = null, loadingDetail = false, detailError = null) }
        _lastNavEvent.value = CreditNavEvent.OpenDetail
    }

    suspend fun loadDetail(id: String) {
        val request = ++detailRequest
        _state.update { it.copy(detailId = id, detail = null, loadingDetail = true, detailError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appGetCreditRequest(id),
                responseSerializer = AppGetCreditRequestResponse.serializer(),
            )
            if (request != detailRequest) return
            _state.update { it.copy(detail = response, loadingDetail = false, detailError = null) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == detailRequest) {
                _state.update { it.copy(loadingDetail = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            if (request != detailRequest) return
            _state.update { it.copy(loadingDetail = false, detailError = error.message) }
        }
    }

    suspend fun loadDepositBanks() {
        val request = ++depositBanksRequest
        _state.update { it.copy(loadingDepositBanks = true, depositBanksError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appListCreditDepositBanks(),
                responseSerializer = AppListCreditDepositBanksResponse.serializer(),
            )
            if (request != depositBanksRequest) return
            _state.update { current ->
                val allowedIds = response.banks.mapTo(HashSet()) { it.id }
                val keepSelection = current.isEditing ||
                    current.selectedAccountId.isEmpty() ||
                    current.selectedAccountId in allowedIds
                current.copy(
                    depositBanks = response.banks,
                    depositBanksLoaded = true,
                    loadingDepositBanks = false,
                    depositBanksError = null,
                    selectedAccountId = if (keepSelection) current.selectedAccountId else "",
                    selectedMode = if (keepSelection) current.selectedMode else null,
                )
            }
            preselectSingle()
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == depositBanksRequest) {
                _state.update { it.copy(loadingDepositBanks = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            if (request != depositBanksRequest) return
            _state.update { it.copy(loadingDepositBanks = false, depositBanksError = error.message) }
        }
    }

    fun selectDepositModeFilter(mode: AppListCreditDepositBanksResponseBanksItemModesItem?) {
        _state.update { it.copy(depositModeFilter = mode) }
    }

    suspend fun openBranches(bank: AppListCreditDepositBanksResponseBanksItem) {
        _state.update {
            it.copy(
                branchesBank = bank,
                branchesQuery = "",
                branches = emptyList(),
                branchesOffset = 0L,
                branchesNextOffset = null,
            )
        }
        loadBranches(bank.id, "", 0L)
    }

    fun updateBranchesQuery(query: String) {
        _state.update { it.copy(branchesQuery = query.take(100)) }
    }

    suspend fun loadBranches(bankId: String, query: String, offset: Long) {
        _state.update { it.copy(loadingBranches = true, branchesError = null, branchesOffset = offset) }
        try {
            val route = AppRoutes.appListCreditDepositBranches(bankId)
            val path = "${route.path}?search=${urlEncode(query.trim())}&offset=$offset"
            val response = host.call(
                route = route,
                responseSerializer = AppListCreditDepositBranchesResponse.serializer(),
                pathOverride = path,
            )
            _state.update {
                it.copy(
                    branches = response.items,
                    branchesNextOffset = response.nextOffset,
                    loadingBranches = false,
                    branchesError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingBranches = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(loadingBranches = false, branchesError = error.message) }
        }
    }

    fun closeBranches() {
        _state.update { it.copy(branchesBank = null) }
    }

    suspend fun openChallan(bank: AppListCreditDepositBanksResponseBanksItem) {
        _state.update { it.copy(challanBank = bank) }
        if (_state.value.profileName == null) {
            loadProfileForChallan()
        }
    }

    suspend fun loadProfileForChallan() {
        _state.update { it.copy(loadingProfile = true, profileError = null) }
        try {
            val profile = host.call(
                route = AppRoutes.appGetProfileDetails(),
                responseSerializer = AppGetProfileDetailsResponse.serializer(),
            )
            _state.update {
                it.copy(
                    profileName = profile.ownerName,
                    profileMobileLast4 = profile.mobileLast4,
                    loadingProfile = false,
                    profileError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingProfile = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CreditNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(loadingProfile = false, profileError = error.message) }
        }
    }

    fun closeChallan() {
        _state.update { it.copy(challanBank = null) }
    }

    private fun clearFinishedRecord(record: PendingMoneyRecord?) {
        if (record == null) return
        host.money.clearAfterFinalStatus(record)
        checkStoredPendingRecords()
    }

    fun currentAgentCode(): String? = (host.session.state.value as? SessionState.Active)?.agentCode

    private fun urlEncode(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")
}

private fun AppCancelCreditRequestResponse.toDetailResponse() = AppGetCreditRequestResponse(
    id = id,
    account = AppGetCreditRequestResponseAccount(
        bankName = account.bankName,
        accountLast4 = account.accountLast4,
    ),
    mode = when (mode) {
        AppCancelCreditRequestResponseMode.NEFT -> AppGetCreditRequestResponseMode.NEFT
        AppCancelCreditRequestResponseMode.RTGS -> AppGetCreditRequestResponseMode.RTGS
        AppCancelCreditRequestResponseMode.IMPS -> AppGetCreditRequestResponseMode.IMPS
        AppCancelCreditRequestResponseMode.CASH -> AppGetCreditRequestResponseMode.CASH
    },
    amount = amount,
    utrLast4 = utrLast4,
    utr = utr,
    depositDate = depositDate,
    branch = branch,
    branchName = branchName,
    branchCode = branchCode,
    remarks = remarks,
    hasSlip = hasSlip,
    slipId = slipId,
    state = AppGetCreditRequestResponseState.FAILED,
    reason = reason?.let { AppGetCreditRequestResponseReason(AppGetCreditRequestResponseReasonCode.valueOf(it.code.name)) },
    createdAt = createdAt,
    updatedAt = updatedAt,
    decidedAt = decidedAt,
    message = message,
)

private fun AppCreateCreditRequestResponse.toReceiptData(overrideMessage: String? = null) = CreditReceiptData(
    id = id,
    bankName = account.bankName,
    accountLast4 = account.accountLast4,
    mode = mode.name.lowercase(),
    amountPaise = amount,
    utrLast4 = utrLast4,
    depositDate = depositDate,
    branch = branchName ?: branch,
    remarks = remarks,
    hasSlip = hasSlip,
    state = state.name.lowercase(),
    reasonCode = reason?.code?.name,
    timestampIso = decidedAt ?: createdAt,
    message = overrideMessage ?: message,
)

private fun AppGetCreditRequestResponse.toReceiptData() = CreditReceiptData(
    id = id,
    bankName = account.bankName,
    accountLast4 = account.accountLast4,
    mode = mode.name.lowercase(),
    amountPaise = amount,
    utrLast4 = utrLast4,
    depositDate = depositDate,
    branch = branchName ?: branch,
    remarks = remarks,
    hasSlip = hasSlip,
    state = state.name.lowercase(),
    reasonCode = reason?.code?.name,
    timestampIso = decidedAt ?: createdAt,
    message = message,
)

private fun JsonObject.withTpin(tpin: String?): JsonObject =
    if (tpin == null) this else JsonObject(this + ("tpin" to JsonPrimitive(tpin)))
