package com.application.rdagent.network

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCreateNetworkReversalRequest
import com.application.rdagent.common.api.generated.AppCreateNetworkReversalResponseStatus
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppFindNetworkReversalResponse
import com.application.rdagent.common.api.generated.AppFindNetworkReversalResponseTransferStatus
import com.application.rdagent.common.api.generated.AppGetNetworkReversalResponse
import com.application.rdagent.common.api.generated.AppGetNetworkReversalResponseStatus
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppGetProfileResponse
import com.application.rdagent.common.api.generated.AppListNetworkMembersRequest
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponse
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponse
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientRequest
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientResponse
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientResponseStatus
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingStatusPoller
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.ReceiptStatus
import java.net.URLEncoder
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.KSerializer
import kotlinx.serialization.encodeToString

data class NetworkOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class NetworkPendingState(
    val transferId: String? = null,
    val idempotencyKey: String? = null,
    val isReversal: Boolean = false,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
)

data class NetworkUiState(
    val kind: NetworkKind = NetworkKind.CREDIT,
    val canSend: Boolean = false,
    val loadingProfile: Boolean = false,
    val profileLoaded: Boolean = false,
    val memberSearch: String = "",
    val members: List<AppListNetworkMembersResponseItemsItem> = emptyList(),
    val membersNextCursor: String? = null,
    val membersCursorStack: List<String> = emptyList(),
    val loadingMembers: Boolean = false,
    val membersError: String? = null,
    val selectedMember: AppListNetworkMembersResponseItemsItem? = null,
    val identifierInput: String = "",
    val amountInput: String = "",
    val remarksInput: String = "",
    val fieldErrors: NetworkFieldErrors = NetworkFieldErrors(),
    val recipient: NetworkRecipient? = null,
    val quote: AppQuoteNetworkTransferResponse? = null,
    val quoting: Boolean = false,
    val submitting: Boolean = false,
    val directionFilter: NetworkDirectionFilter = NetworkDirectionFilter.ALL,
    val historyItems: List<AppListNetworkTransfersResponseItemsItem> = emptyList(),
    val historyNextCursor: String? = null,
    val historyCursorStack: List<String> = emptyList(),
    val loadingHistory: Boolean = false,
    val historyError: String? = null,
    val receiptTransfer: AppGetNetworkTransferResponse? = null,
    val loadingReceipt: Boolean = false,
    val receiptError: String? = null,
    val pending: NetworkPendingState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    val outcomeDialog: NetworkOutcomeDialogState? = null,
)

/** The ID a status check can use; a reversal accepted without one is found by its request key. */
internal val NetworkPendingState.statusId: String?
    get() = transferId ?: idempotencyKey?.takeIf { isReversal }

internal fun networkLeavePolicy(state: NetworkUiState, strings: NetworkMessageSet): AgentLeavePolicy? = when {
    state.submitting -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    state.quoting -> AgentLeavePolicy.Block(strings.leaveQuoting)
    else -> null
}

sealed interface NetworkNavEvent {
    data object OpenConfirm : NetworkNavEvent
    data object OpenPending : NetworkNavEvent
    data class OpenReceipt(val transferId: String) : NetworkNavEvent
}

class NetworkViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow(NetworkUiState())
    val state: StateFlow<NetworkUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<NetworkNavEvent?>(null)
    val lastNavEvent: StateFlow<NetworkNavEvent?> = _lastNavEvent.asStateFlow()

    private val pendingPollers = mutableMapOf<String, PendingStatusPoller>()

    private fun strings(): NetworkMessageSet = NetworkStrings.forLang(host.language.value)

    /** One poller per pending ID, shared by the automatic checks and the Check status button. */
    fun pendingPoller(statusId: String): PendingStatusPoller =
        pendingPollers.getOrPut(statusId) { PendingStatusPoller() }

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val record = pendingRecordsProvider().firstOrNull { it.serviceId == "network" }
        _state.update { it.copy(availablePendingRecord = record) }
    }

    fun dismissAvailablePendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    fun selectKind(kind: NetworkKind) {
        if (_state.value.submitting || _state.value.kind == kind) return
        _state.update {
            it.copy(
                kind = kind,
                selectedMember = null,
                identifierInput = "",
                amountInput = "",
                remarksInput = "",
                fieldErrors = NetworkFieldErrors(),
                recipient = null,
                quote = null,
                historyCursorStack = emptyList(),
                historyNextCursor = null,
            )
        }
    }

    suspend fun loadProfile() {
        _state.update { it.copy(loadingProfile = true) }
        try {
            val profile = host.call(
                route = AppRoutes.appGetProfile(),
                responseSerializer = AppGetProfileResponse.serializer(),
            )
            _state.update {
                it.copy(
                    loadingProfile = false,
                    profileLoaded = true,
                    canSend = profile.role == "distributor",
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingProfile = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingProfile = false, profileLoaded = true) }
        }
    }

    suspend fun searchMembers(
        search: String = _state.value.memberSearch,
        cursor: String? = _state.value.membersCursorStack.lastOrNull(),
    ) {
        _state.update { it.copy(loadingMembers = true, membersError = null) }
        try {
            val req = NetworkRequests.membersSearchBody(search = search, cursor = cursor)
            val response = host.call(
                route = AppRoutes.appListNetworkMembers(),
                responseSerializer = AppListNetworkMembersResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppListNetworkMembersRequest.serializer(), req),
            )
            _state.update {
                it.copy(
                    members = response.items,
                    membersNextCursor = response.nextCursor,
                    loadingMembers = false,
                    membersError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingMembers = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingMembers = false, membersError = error.message) }
        }
    }

    fun updateMemberSearch(query: String) {
        _state.update { it.copy(memberSearch = query.take(100), membersCursorStack = emptyList()) }
    }

    fun selectMember(member: AppListNetworkMembersResponseItemsItem) {
        _state.update {
            it.copy(
                selectedMember = member,
                fieldErrors = it.fieldErrors.copy(recipient = null),
            )
        }
    }

    fun selectReversalMember(member: AppListNetworkMembersResponseItemsItem) {
        if (member.status != AppListNetworkMembersResponseItemsItemStatus.ACTIVE || !member.reversible) return
        _state.update {
            it.copy(
                selectedMember = member,
                amountInput = "",
                remarksInput = "",
                fieldErrors = NetworkFieldErrors(),
            )
        }
    }

    fun clearReversalMember() {
        _state.update {
            it.copy(
                selectedMember = null,
                amountInput = "",
                remarksInput = "",
                fieldErrors = NetworkFieldErrors(),
                quote = null,
            )
        }
    }

    fun updateIdentifier(input: String) {
        _state.update {
            it.copy(
                identifierInput = input.take(36),
                fieldErrors = it.fieldErrors.copy(recipient = null),
            )
        }
    }

    fun updateAmount(input: String) {
        if (_state.value.kind == NetworkKind.REVERSAL) {
            val cleaned = input.filter { it.isDigit() }.take(6)
            _state.update {
                it.copy(
                    amountInput = cleaned,
                    fieldErrors = it.fieldErrors.copy(amount = null),
                )
            }
            return
        }
        val cleaned = input.filter { it.isDigit() || it == '.' }
        if (cleaned.count { it == '.' } > 1) return
        _state.update {
            it.copy(
                amountInput = cleaned.take(10),
                fieldErrors = it.fieldErrors.copy(amount = null),
            )
        }
    }

    fun updateRemarks(input: String) {
        val maxLen = if (_state.value.kind == NetworkKind.REVERSAL) 30 else 140
        _state.update {
            it.copy(
                remarksInput = input.take(maxLen),
                fieldErrors = it.fieldErrors.copy(remarks = null),
            )
        }
    }

    suspend fun nextMembersPage() {
        val next = _state.value.membersNextCursor ?: return
        _state.update { it.copy(membersCursorStack = it.membersCursorStack + next) }
        searchMembers(cursor = next)
    }

    suspend fun resetMembersPage() {
        _state.update { it.copy(membersCursorStack = emptyList()) }
        searchMembers(cursor = null)
    }

    suspend fun reviewAndQuote(): Boolean = try {
        quoteTransfer()
    } finally {
        _state.update { it.copy(quoting = false) }
    }

    private suspend fun quoteTransfer(): Boolean {
        val strings = strings()
        val current = _state.value
        val isReversal = current.kind == NetworkKind.REVERSAL
        val paise = if (isReversal) {
            NetworkValidation.parseWholeRupeesPaise(current.amountInput)
        } else {
            NetworkValidation.parsePaise(current.amountInput)
        }
        val amountErr = if (isReversal) {
            if (paise == null) strings.reversalAmountError else null
        } else {
            if (paise == null || paise < 100L) strings.amountError else null
        }
        val remarksErr = if (isReversal && !NetworkValidation.isValidReversalRemarks(current.remarksInput)) {
            strings.reversalRemarksError
        } else {
            null
        }

        val resolvedRecipient: NetworkRecipient? = when (current.kind) {
            NetworkKind.CREDIT -> {
                val member = current.selectedMember
                when {
                    member == null -> {
                        _state.update {
                            it.copy(fieldErrors = NetworkFieldErrors(strings.selectAgentError, amountErr, remarksErr))
                        }
                        null
                    }
                    member.status != AppListNetworkMembersResponseItemsItemStatus.ACTIVE || !member.consented -> {
                        _state.update {
                            it.copy(
                                fieldErrors = NetworkFieldErrors(
                                    NetworkValidation.memberStatusLabel(member.status, member.consented, strings),
                                    amountErr,
                                    remarksErr,
                                ),
                            )
                        }
                        null
                    }
                    else -> NetworkRecipient(member.id, member.name, member.mobile)
                }
            }
            NetworkKind.REVERSAL -> {
                val member = current.selectedMember
                when {
                    member == null -> {
                        _state.update {
                            it.copy(fieldErrors = NetworkFieldErrors(strings.selectAgentError, amountErr, remarksErr))
                        }
                        null
                    }
                    member.status != AppListNetworkMembersResponseItemsItemStatus.ACTIVE || !member.reversible -> {
                        _state.update {
                            it.copy(
                                fieldErrors = NetworkFieldErrors(
                                    NetworkValidation.memberStatusLabel(member.status, member.reversible, strings),
                                    amountErr,
                                    remarksErr,
                                ),
                            )
                        }
                        null
                    }
                    else -> NetworkRecipient(member.id, member.name, member.mobile)
                }
            }
            NetworkKind.INTER_NETWORK -> {
                val trimmed = current.identifierInput.trim()
                if (!NetworkValidation.IDENTIFIER_REGEX.matches(trimmed)) {
                    _state.update {
                        it.copy(
                            fieldErrors = NetworkFieldErrors(
                                strings.identifierError,
                                amountErr,
                                remarksErr,
                            ),
                        )
                    }
                    null
                } else {
                    _state.update { it.copy(quoting = true, fieldErrors = NetworkFieldErrors(null, amountErr, remarksErr)) }
                    try {
                        val req = NetworkRequests.lookupRecipientBody(trimmed)
                        val found = host.call(
                            route = AppRoutes.appLookupNetworkRecipient(),
                            responseSerializer = AppLookupNetworkRecipientResponse.serializer(),
                            jsonBody = AppJson.encodeToString(AppLookupNetworkRecipientRequest.serializer(), req),
                        )
                        if (found.status != AppLookupNetworkRecipientResponseStatus.ACTIVE) {
                            _state.update {
                                it.copy(
                                    quoting = false,
                                    fieldErrors = NetworkFieldErrors(strings.agentInactiveError, amountErr, remarksErr),
                                )
                            }
                            null
                        } else {
                            NetworkRecipient(found.id, found.name, found.mobile)
                        }
                    } catch (error: AgentCallException) {
                        if (error.isSessionExpired) {
                            host.navigator.sessionExpired()
                            return false
                        }
                        _state.update {
                            it.copy(
                                quoting = false,
                                fieldErrors = NetworkFieldErrors(error.message, amountErr, remarksErr),
                            )
                        }
                        null
                    }
                }
            }
        }

        if (resolvedRecipient == null || amountErr != null || remarksErr != null || paise == null) {
            _state.update {
                it.copy(
                    quoting = false,
                    fieldErrors = it.fieldErrors.copy(
                        amount = amountErr ?: it.fieldErrors.amount,
                        remarks = remarksErr ?: it.fieldErrors.remarks,
                    ),
                )
            }
            return false
        }

        _state.update { it.copy(quoting = true, fieldErrors = NetworkFieldErrors()) }
        return try {
            val quoteReq = NetworkRequests.quoteBody(current.kind, resolvedRecipient.id, paise)
            val quote = host.call(
                route = AppRoutes.appQuoteNetworkTransfer(),
                responseSerializer = AppQuoteNetworkTransferResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppQuoteNetworkTransferRequest.serializer(), quoteReq),
            )
            _state.update {
                it.copy(
                    quoting = false,
                    recipient = resolvedRecipient,
                    quote = quote,
                )
            }
            _lastNavEvent.value = NetworkNavEvent.OpenConfirm
            true
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return false
            }
            val amountFieldErr = error.fieldErrors["amount"]?.firstOrNull()
                ?: if (isReversal && error.code == "NETWORK_LIMIT_EXCEEDED") error.message else null
            val remarksFieldErr = error.fieldErrors["remarks"]?.firstOrNull()
            if (amountFieldErr != null || remarksFieldErr != null) {
                _state.update {
                    it.copy(
                        quoting = false,
                        fieldErrors = NetworkFieldErrors(amount = amountFieldErr, remarks = remarksFieldErr),
                    )
                }
            } else {
                _state.update {
                    it.copy(
                        quoting = false,
                        outcomeDialog = NetworkOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings.quoteFailedTitle,
                            message = error.message,
                            requestId = error.requestId,
                        ),
                    )
                }
            }
            false
        }
    }

    suspend fun submitTransfer() {
        val current = _state.value
        val quote = current.quote ?: return
        if (current.submitting) return

        if (current.kind == NetworkKind.REVERSAL) {
            val key = UUID.randomUUID().toString()
            val action = reversalAction(strings().tpinReversalTitle, quote.total) { tpin ->
                NetworkRequests.createReversalBody(
                    quoteId = quote.id,
                    expectedTotal = quote.total,
                    remarks = current.remarksInput,
                    tpin = tpin,
                )
            }
            _state.update { it.copy(submitting = true, outcomeDialog = null) }
            val outcome = host.money.submit(action, key)
            handleReversalOutcome(outcome, key)
            return
        }

        val action = transferAction(
            title = if (current.kind == NetworkKind.CREDIT) strings().tpinCreditTitle else strings().tpinInterNetworkTitle,
            amountPaise = quote.total,
        ) { tpin ->
            NetworkRequests.createTransferBody(
                quoteId = quote.id,
                expectedTotal = quote.total,
                remarks = current.remarksInput,
                tpin = tpin,
            )
        }
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome)
    }

    /** Always rebuilt from the saved record: fresh TPIN, same idempotency key and fields. */
    suspend fun resumePending(
        record: PendingMoneyRecord? = _state.value.availablePendingRecord ?: _state.value.pending?.record,
    ) {
        if (record == null || _state.value.submitting) return
        if (record.routePath == AppRoutes.appCreateNetworkReversal().path) {
            val saved = decodeSaved(AppCreateNetworkReversalRequest.serializer(), record) ?: return
            val action = reversalAction(strings().tpinResumeReversalTitle, saved.expectedTotal) { tpin -> saved.copy(tpin = tpin) }
            _state.update { it.copy(submitting = true, outcomeDialog = null) }
            handleReversalOutcome(host.money.resume(record, action), record.idempotencyKey, record)
        } else {
            val saved = decodeSaved(AppCreateNetworkTransferRequest.serializer(), record) ?: return
            val action = transferAction(strings().tpinResumeTransferTitle, saved.expectedTotal) { tpin -> saved.copy(tpin = tpin) }
            _state.update { it.copy(submitting = true, outcomeDialog = null) }
            handleMoneyOutcome(host.money.resume(record, action), record)
        }
    }

    /** Same rebuild as [resumePending]: the body and key come from the saved record. */
    suspend fun retryPendingReversal() {
        val pendingState = _state.value.pending?.takeIf { it.isReversal } ?: return
        val record = pendingState.record
            ?: pendingRecordsProvider().firstOrNull { it.idempotencyKey == pendingState.idempotencyKey }
            ?: return
        resumePending(record)
    }

    private fun <T> decodeSaved(serializer: KSerializer<T>, record: PendingMoneyRecord): T? = try {
        AppJson.decodeFromString(serializer, record.bodyWithoutTpinJson)
    } catch (_: Exception) {
        // The record stays: the payment may have reached the server.
        _state.update {
            it.copy(
                outcomeDialog = NetworkOutcomeDialogState(
                    status = ReceiptStatus.FAILED,
                    title = strings().cannotResumeTitle,
                    message = strings().cannotResumeMessage,
                ),
            )
        }
        null
    }

    private fun reversalAction(
        title: String,
        amountPaise: Long?,
        buildBody: (tpin: String) -> AppCreateNetworkReversalRequest,
    ): MoneyAction<AppCreateNetworkReversalRequest, NetworkReversalSubmitResponse> = MoneyAction(
        serviceId = "network",
        route = AppRoutes.appCreateNetworkReversal(),
        title = title,
        amountPaise = amountPaise,
        buildBody = buildBody,
        serializer = AppCreateNetworkReversalRequest.serializer(),
        responseSerializer = NetworkReversalSubmitResponseSerializer,
        stateOf = { resp ->
            when (resp) {
                is NetworkReversalSubmitResponse.AcceptedPending -> TxnState.PENDING
                is NetworkReversalSubmitResponse.Confirmed -> when (resp.transfer.status) {
                    AppCreateNetworkReversalResponseStatus.SUCCESS -> TxnState.SUCCESS
                    AppCreateNetworkReversalResponseStatus.PENDING -> TxnState.PENDING
                    AppCreateNetworkReversalResponseStatus.FAILED -> TxnState.FAILED
                }
            }
        },
        referenceOf = { (it as? NetworkReversalSubmitResponse.Confirmed)?.transfer?.id },
        messageOf = {
            when (it) {
                is NetworkReversalSubmitResponse.Confirmed -> it.transfer.message
                is NetworkReversalSubmitResponse.AcceptedPending -> it.message
            }
        },
        poll = { prev ->
            if (prev !is NetworkReversalSubmitResponse.Confirmed) {
                prev
            } else {
                val latest = host.call(
                    route = AppRoutes.appGetNetworkReversal(prev.transfer.id),
                    responseSerializer = AppGetNetworkReversalResponse.serializer(),
                )
                NetworkReversalSubmitResponse.Confirmed(
                    prev.transfer.copy(
                        status = when (latest.status) {
                            AppGetNetworkReversalResponseStatus.SUCCESS -> AppCreateNetworkReversalResponseStatus.SUCCESS
                            AppGetNetworkReversalResponseStatus.PENDING -> AppCreateNetworkReversalResponseStatus.PENDING
                            AppGetNetworkReversalResponseStatus.FAILED -> AppCreateNetworkReversalResponseStatus.FAILED
                        },
                        completedAt = latest.completedAt,
                        reason = latest.reason,
                        message = latest.message,
                    ),
                )
            }
        },
        tpinRequired = true,
    )

    private fun transferAction(
        title: String,
        amountPaise: Long?,
        buildBody: (tpin: String) -> AppCreateNetworkTransferRequest,
    ): MoneyAction<AppCreateNetworkTransferRequest, AppCreateNetworkTransferResponse> = MoneyAction(
        serviceId = "network",
        route = AppRoutes.appCreateNetworkTransfer(),
        title = title,
        amountPaise = amountPaise,
        buildBody = buildBody,
        serializer = AppCreateNetworkTransferRequest.serializer(),
        responseSerializer = AppCreateNetworkTransferResponse.serializer(),
        stateOf = { resp ->
            when (resp.status) {
                AppCreateNetworkTransferResponseStatus.SUCCESS -> TxnState.SUCCESS
                AppCreateNetworkTransferResponseStatus.PENDING -> TxnState.PENDING
                AppCreateNetworkTransferResponseStatus.FAILED -> TxnState.FAILED
            }
        },
        referenceOf = { it.id },
        messageOf = { it.message },
        poll = { prev ->
            val latest = host.call(
                route = AppRoutes.appGetNetworkTransfer(prev.id),
                responseSerializer = AppGetNetworkTransferResponse.serializer(),
            )
            prev.copy(
                status = when (latest.status) {
                    AppGetNetworkTransferResponseStatus.SUCCESS -> AppCreateNetworkTransferResponseStatus.SUCCESS
                    AppGetNetworkTransferResponseStatus.PENDING -> AppCreateNetworkTransferResponseStatus.PENDING
                    AppGetNetworkTransferResponseStatus.FAILED -> AppCreateNetworkTransferResponseStatus.FAILED
                },
                completedAt = latest.completedAt,
                reason = latest.reason,
                message = latest.message,
            )
        },
        tpinRequired = true,
    )

    /** Returns true once there is nothing left to check. [automatic] checks stay quiet on errors. */
    suspend fun checkPendingStatus(automatic: Boolean = false): Boolean {
        val pendingState = _state.value.pending ?: return true
        val transferId = pendingState.transferId
        if (transferId != null) return checkPendingStatusById(transferId, automatic)
        val key = pendingState.idempotencyKey ?: return false
        if (!pendingState.isReversal) return false
        if (!automatic) _state.update { it.copy(pending = it.pending?.copy(checking = true)) }
        try {
            val found = host.call(
                route = AppRoutes.appFindNetworkReversal(key),
                responseSerializer = AppFindNetworkReversalResponse.serializer(),
            )
            val transfer = found.transfer
            val failed = found.failed
            when {
                transfer != null -> when (transfer.status) {
                    AppFindNetworkReversalResponseTransferStatus.SUCCESS -> {
                        clearFinishedRecord(pendingState)
                        val mapped = transfer.toGetTransferResponse()
                        _state.update {
                            it.copy(
                                pending = null,
                                submitting = false,
                                receiptTransfer = mapped,
                                selectedMember = null,
                                identifierInput = "",
                                amountInput = "",
                                remarksInput = "",
                                recipient = null,
                                quote = null,
                            )
                        }
                        _lastNavEvent.value = NetworkNavEvent.OpenReceipt(mapped.id)
                    }
                    AppFindNetworkReversalResponseTransferStatus.PENDING -> {
                        _state.update {
                            it.copy(
                                pending = it.pending?.copy(
                                    transferId = transfer.id,
                                    checking = false,
                                    message = transfer.message ?: pendingState.message,
                                ),
                            )
                        }
                    }
                    AppFindNetworkReversalResponseTransferStatus.FAILED -> {
                        clearFinishedRecord(pendingState)
                        _state.update {
                            it.copy(
                                pending = null,
                                submitting = false,
                                outcomeDialog = NetworkOutcomeDialogState(
                                    status = ReceiptStatus.FAILED,
                                    title = strings().reversalFailedTitle,
                                    message = transfer.message ?: strings().reversalFailedMessage,
                                ),
                            )
                        }
                    }
                }
                failed != null -> {
                    clearFinishedRecord(pendingState)
                    _state.update {
                        it.copy(
                            pending = null,
                            submitting = false,
                            outcomeDialog = NetworkOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().reversalFailedTitle,
                                message = failed.message,
                                requestId = failed.requestId,
                            ),
                        )
                    }
                }
                else -> {
                    _state.update { it.copy(pending = it.pending?.copy(checking = false)) }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return true
            }
            if (automatic) return false
            _state.update {
                it.copy(
                    pending = it.pending?.copy(checking = false),
                    outcomeDialog = NetworkOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().statusCheckFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
        return _state.value.pending == null
    }

    /** A status check returned a final result: the saved payment behind it is no longer needed. */
    private fun clearFinishedRecord(checked: NetworkPendingState) {
        val record = checked.record ?: return
        host.money.clearAfterFinalStatus(record)
        checkStoredPendingRecords()
    }

    suspend fun checkPendingStatusById(transferId: String, automatic: Boolean = false): Boolean {
        val pendingState = _state.value.pending ?: return true
        if (!automatic) _state.update { it.copy(pending = it.pending?.copy(checking = true)) }
        try {
            val latest = if (pendingState.isReversal) {
                host.call(
                    route = AppRoutes.appGetNetworkReversal(transferId),
                    responseSerializer = AppGetNetworkReversalResponse.serializer(),
                ).toGetTransferResponse()
            } else {
                host.call(
                    route = AppRoutes.appGetNetworkTransfer(transferId),
                    responseSerializer = AppGetNetworkTransferResponse.serializer(),
                )
            }
            when (latest.status) {
                AppGetNetworkTransferResponseStatus.SUCCESS -> {
                    if (pendingState.transferId == transferId) clearFinishedRecord(pendingState)
                    _state.update {
                        it.copy(
                            pending = null,
                            submitting = false,
                            receiptTransfer = latest,
                            selectedMember = null,
                            identifierInput = "",
                            amountInput = "",
                            remarksInput = "",
                            recipient = null,
                            quote = null,
                        )
                    }
                    _lastNavEvent.value = NetworkNavEvent.OpenReceipt(latest.id)
                }
                AppGetNetworkTransferResponseStatus.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = it.pending?.copy(
                                checking = false,
                                message = latest.message ?: pendingState.message,
                            ),
                        )
                    }
                }
                AppGetNetworkTransferResponseStatus.FAILED -> {
                    if (pendingState.transferId == transferId) clearFinishedRecord(pendingState)
                    _state.update {
                        it.copy(
                            pending = null,
                            submitting = false,
                            outcomeDialog = NetworkOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().transferFailedTitle,
                                message = latest.message ?: strings().transferFailedMessage,
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return true
            }
            if (automatic) return false
            _state.update {
                it.copy(
                    pending = it.pending?.copy(checking = false),
                    outcomeDialog = NetworkOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().statusCheckFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
        return _state.value.pending == null
    }

    // ---- History & Receipt ----

    suspend fun selectDirectionFilter(filter: NetworkDirectionFilter) {
        _state.update {
            it.copy(
                directionFilter = filter,
                historyCursorStack = emptyList(),
                historyNextCursor = null,
            )
        }
        loadHistory(cursor = null)
    }

    suspend fun loadHistory(cursor: String? = _state.value.historyCursorStack.lastOrNull()) {
        val current = _state.value
        _state.update { it.copy(loadingHistory = true, historyError = null) }
        try {
            val today = NetworkValidation.istToday(clock())
            val direction = if (!current.canSend && current.profileLoaded && current.kind != NetworkKind.REVERSAL) {
                "received"
            } else {
                current.directionFilter.apiValue
            }
            val query = buildList {
                add("from=${enc(today)}")
                add("to=${enc(today)}")
                add("kind=${enc(current.kind.apiValue)}")
                if (direction != null) add("direction=${enc(direction)}")
                if (!cursor.isNullOrBlank()) add("cursor=${enc(cursor)}")
            }.joinToString("&")
            val route = AppRoutes.appListNetworkTransfers()
            val response = host.call(
                route = route,
                responseSerializer = AppListNetworkTransfersResponse.serializer(),
                pathOverride = "${route.path}?$query",
            )
            _state.update {
                it.copy(
                    historyItems = response.items,
                    historyNextCursor = response.nextCursor,
                    loadingHistory = false,
                    historyError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingHistory = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingHistory = false, historyError = error.message) }
        }
    }

    suspend fun nextHistoryPage() {
        val next = _state.value.historyNextCursor ?: return
        _state.update { it.copy(historyCursorStack = it.historyCursorStack + next) }
        loadHistory(cursor = next)
    }

    suspend fun previousHistoryPage() {
        val stack = _state.value.historyCursorStack
        if (stack.isEmpty()) return
        val updated = stack.dropLast(1)
        _state.update { it.copy(historyCursorStack = updated) }
        loadHistory(cursor = updated.lastOrNull())
    }

    suspend fun loadTransferDetail(transferId: String) {
        _state.update { it.copy(loadingReceipt = true, receiptError = null) }
        try {
            val transfer = host.call(
                route = AppRoutes.appGetNetworkTransfer(transferId),
                responseSerializer = AppGetNetworkTransferResponse.serializer(),
            )
            _state.update {
                it.copy(
                    receiptTransfer = transfer,
                    loadingReceipt = false,
                    receiptError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingReceipt = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingReceipt = false, receiptError = error.message) }
        }
    }

    private fun handleReversalOutcome(
        outcome: MoneyOutcome<NetworkReversalSubmitResponse>,
        idempotencyKey: String,
        resumed: PendingMoneyRecord? = null,
    ) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                val transfer = (outcome.response as? NetworkReversalSubmitResponse.Confirmed)?.transfer?.toGetTransferResponse()
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = null,
                        availablePendingRecord = null,
                        receiptTransfer = transfer ?: it.receiptTransfer,
                        selectedMember = null,
                        identifierInput = "",
                        amountInput = "",
                        remarksInput = "",
                        recipient = null,
                        quote = null,
                    )
                }
                if (transfer != null) {
                    _lastNavEvent.value = NetworkNavEvent.OpenReceipt(transfer.id)
                }
            }
            is MoneyOutcome.Pending -> {
                val confirmed = (outcome.response as? NetworkReversalSubmitResponse.Confirmed)?.transfer
                val accepted = outcome.response as? NetworkReversalSubmitResponse.AcceptedPending
                val msg = outcome.message
                    ?: accepted?.message
                    ?: strings().reversalPendingMessage
                _state.update {
                    it.copy(
                        submitting = false,
                        availablePendingRecord = null,
                        // A sent entry is spent: another payment needs a new review.
                        amountInput = if (resumed == null) "" else it.amountInput,
                        quote = if (resumed == null) null else it.quote,
                        pending = NetworkPendingState(
                            transferId = confirmed?.id,
                            idempotencyKey = idempotencyKey,
                            isReversal = true,
                            message = msg,
                            requestId = accepted?.requestId ?: outcome.requestId,
                            record = resumed ?: pendingRecordsProvider().lastOrNull { r -> r.serviceId == "network" },
                        ),
                    )
                }
                _lastNavEvent.value = NetworkNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                if (resumed != null) checkStoredPendingRecords()
                val amountErr = outcome.fieldErrors["amount"]?.firstOrNull()
                val remarksErr = outcome.fieldErrors["remarks"]?.firstOrNull()
                if (resumed == null && (amountErr != null || remarksErr != null)) {
                    _state.update {
                        it.copy(
                            submitting = false,
                            fieldErrors = NetworkFieldErrors(amount = amountErr, remarks = remarksErr),
                        )
                    }
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            outcomeDialog = NetworkOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().reversalFailedTitle,
                                message = outcome.message ?: strings().reversalFailedMessage,
                                requestId = outcome.requestId,
                            ),
                        )
                    }
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
            }
        }
    }

    private fun handleMoneyOutcome(
        outcome: MoneyOutcome<AppCreateNetworkTransferResponse>,
        resumed: PendingMoneyRecord? = null,
    ) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = null,
                        availablePendingRecord = null,
                        selectedMember = null,
                        identifierInput = "",
                        amountInput = "",
                        remarksInput = "",
                        recipient = null,
                        quote = null,
                    )
                }
                _lastNavEvent.value = NetworkNavEvent.OpenReceipt(outcome.response.id)
            }
            is MoneyOutcome.Pending -> {
                val msg = outcome.message
                    ?: strings().pendingFallback
                _state.update {
                    it.copy(
                        submitting = false,
                        availablePendingRecord = null,
                        // A sent entry is spent: another payment needs a new review.
                        amountInput = if (resumed == null) "" else it.amountInput,
                        quote = if (resumed == null) null else it.quote,
                        pending = NetworkPendingState(
                            transferId = outcome.response?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            record = resumed ?: pendingRecordsProvider().lastOrNull { r -> r.serviceId == "network" },
                        ),
                    )
                }
                _lastNavEvent.value = NetworkNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                if (resumed != null) checkStoredPendingRecords()
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = NetworkOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().transferFailedTitle,
                            message = outcome.message ?: strings().transferFailedMessage,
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
            }
        }
    }

    private fun enc(value: String): String = URLEncoder.encode(value, Charsets.UTF_8.name())
}
