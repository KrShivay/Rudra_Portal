package com.application.rdagent.network

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponseStatus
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
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import java.net.URLEncoder
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

data class NetworkOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class NetworkPendingState(
    val transferId: String? = null,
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

    private var lastTransferAction: MoneyAction<AppCreateNetworkTransferRequest, AppCreateNetworkTransferResponse>? = null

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

    fun updateIdentifier(input: String) {
        _state.update {
            it.copy(
                identifierInput = input.take(36),
                fieldErrors = it.fieldErrors.copy(recipient = null),
            )
        }
    }

    fun updateAmount(input: String) {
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
        _state.update { it.copy(remarksInput = input.take(140)) }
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

    suspend fun reviewAndQuote(): Boolean {
        val current = _state.value
        val paise = NetworkValidation.parsePaise(current.amountInput)
        val amountErr = if (paise == null || paise < 100L) {
            "Enter at least ₹1, with up to two decimal places."
        } else {
            null
        }

        val resolvedRecipient: NetworkRecipient? = if (current.kind == NetworkKind.CREDIT) {
            val member = current.selectedMember
            when {
                member == null -> {
                    _state.update {
                        it.copy(fieldErrors = NetworkFieldErrors("Select a network agent.", amountErr))
                    }
                    null
                }
                member.status != AppListNetworkMembersResponseItemsItemStatus.ACTIVE || !member.consented -> {
                    _state.update {
                        it.copy(
                            fieldErrors = NetworkFieldErrors(
                                NetworkValidation.memberStatusLabel(member.status, member.consented),
                                amountErr,
                            ),
                        )
                    }
                    null
                }
                else -> NetworkRecipient(member.id, member.name, member.mobile)
            }
        } else {
            val trimmed = current.identifierInput.trim()
            if (!NetworkValidation.IDENTIFIER_REGEX.matches(trimmed)) {
                _state.update {
                    it.copy(
                        fieldErrors = NetworkFieldErrors(
                            "Enter a valid agent ID or 10-digit mobile number.",
                            amountErr,
                        ),
                    )
                }
                null
            } else {
                _state.update { it.copy(quoting = true, fieldErrors = NetworkFieldErrors(null, amountErr)) }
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
                                fieldErrors = NetworkFieldErrors("This agent is inactive.", amountErr),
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
                            fieldErrors = NetworkFieldErrors(error.message, amountErr),
                        )
                    }
                    null
                }
            }
        }

        if (resolvedRecipient == null || amountErr != null || paise == null) {
            if (amountErr != null && _state.value.fieldErrors.amount == null) {
                _state.update { it.copy(fieldErrors = it.fieldErrors.copy(amount = amountErr)) }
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
            _state.update {
                it.copy(
                    quoting = false,
                    outcomeDialog = NetworkOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = "Quote failed",
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
            false
        }
    }

    suspend fun submitTransfer() {
        val current = _state.value
        val quote = current.quote ?: return
        if (current.submitting) return

        val action = MoneyAction(
            serviceId = "network",
            route = AppRoutes.appCreateNetworkTransfer(),
            title = if (current.kind == NetworkKind.CREDIT) "Authorize network credit" else "Authorize inter-network transfer",
            amountPaise = quote.total,
            buildBody = { tpin ->
                NetworkRequests.createTransferBody(
                    quoteId = quote.id,
                    expectedTotal = quote.total,
                    remarks = current.remarksInput,
                    tpin = tpin,
                )
            },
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
        lastTransferAction = action
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome)
    }

    suspend fun resumePending() {
        val record = _state.value.availablePendingRecord ?: _state.value.pending?.record ?: return
        if (_state.value.submitting) return
        _state.update { it.copy(submitting = true) }
        val action = lastTransferAction ?: MoneyAction(
            serviceId = "network",
            route = AppRoutes.appCreateNetworkTransfer(),
            title = "Resume network transfer",
            amountPaise = null,
            buildBody = {
                AppJson.decodeFromString(AppCreateNetworkTransferRequest.serializer(), record.bodyWithoutTpinJson)
            },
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
            tpinRequired = false,
        )
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome)
    }

    suspend fun checkPendingStatusById(transferId: String) {
        val pendingState = _state.value.pending ?: return
        _state.update { it.copy(pending = pendingState.copy(checking = true)) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetNetworkTransfer(transferId),
                responseSerializer = AppGetNetworkTransferResponse.serializer(),
            )
            when (latest.status) {
                AppGetNetworkTransferResponseStatus.SUCCESS -> {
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
                            pending = pendingState.copy(
                                checking = false,
                                message = latest.message ?: pendingState.message,
                            ),
                        )
                    }
                }
                AppGetNetworkTransferResponseStatus.FAILED -> {
                    _state.update {
                        it.copy(
                            pending = null,
                            submitting = false,
                            outcomeDialog = NetworkOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = "Transfer failed",
                                message = latest.message ?: "The transfer could not be completed.",
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update {
                it.copy(
                    pending = pendingState.copy(checking = false),
                    outcomeDialog = NetworkOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = "Status check failed",
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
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
            val direction = if (!current.canSend && current.profileLoaded) {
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
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingReceipt = false, receiptError = error.message) }
        }
    }

    private fun handleMoneyOutcome(outcome: MoneyOutcome<AppCreateNetworkTransferResponse>) {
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
                val msg = outcome.message?.takeUnless { it == "money.outcome_unknown" }
                    ?: "The transfer is processing. Check status before trying again."
                _state.update {
                    it.copy(
                        submitting = false,
                        availablePendingRecord = null,
                        pending = NetworkPendingState(
                            transferId = outcome.response?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            record = pendingRecordsProvider().firstOrNull { r -> r.serviceId == "network" },
                        ),
                    )
                }
                _lastNavEvent.value = NetworkNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = NetworkOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = "Transfer failed",
                            message = outcome.message ?: "The transfer could not be completed.",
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
