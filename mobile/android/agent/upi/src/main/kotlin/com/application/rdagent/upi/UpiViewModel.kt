package com.application.rdagent.upi

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCancelUpiCollectionResponse
import com.application.rdagent.common.api.generated.AppCreateDynamicQrRequest
import com.application.rdagent.common.api.generated.AppCreateDynamicQrResponse
import com.application.rdagent.common.api.generated.AppCreateDynamicQrResponseStatus
import com.application.rdagent.common.api.generated.AppCreateUpiCollectionRequest
import com.application.rdagent.common.api.generated.AppCreateUpiCollectionResponse
import com.application.rdagent.common.api.generated.AppCreateUpiCollectionResponseStatus
import com.application.rdagent.common.api.generated.AppGetDynamicQrLimitsResponse
import com.application.rdagent.common.api.generated.AppGetDynamicQrResponse
import com.application.rdagent.common.api.generated.AppGetUpiCollectionResponse
import com.application.rdagent.common.api.generated.AppGetUpiLimitsResponse
import com.application.rdagent.common.api.generated.AppListDynamicQrResponse
import com.application.rdagent.common.api.generated.AppListDynamicQrResponseItemsItem
import com.application.rdagent.common.api.generated.AppListUpiCollectionsResponse
import com.application.rdagent.common.api.generated.AppListUpiCollectionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListUpiCollectionsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppQuoteUpiResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.ReceiptStatus
import java.net.URLEncoder
import java.time.Clock
import java.time.Instant
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

data class UpiOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class UpiCollectionView(
    val id: String,
    val clientRef: String,
    val customerMobile: String,
    val amount: Long,
    val fee: Long,
    val payable: Long,
    val commission: Long,
    val status: String,
    val reasonMessage: String?,
    val qrPayload: String,
    val expiresAt: String,
    val utr: String?,
    val walletCredit: Long?,
    val createdAt: String,
    val updatedAt: String,
    val completedAt: String?,
    val message: String?,
    val isDynamicQr: Boolean = false,
    val kind: String = "cash_withdrawal",
)

data class UpiUiState(
    val tab: UpiTab = UpiTab.WITHDRAW,
    val limits: AppGetUpiLimitsResponse? = null,
    val loadingLimits: Boolean = false,
    val limitsError: String? = null,
    val customerMobile: String = "",
    val amountInput: String = "",
    val fieldErrors: UpiFieldErrors = UpiFieldErrors(),
    val quote: AppQuoteUpiResponse? = null,
    val quoting: Boolean = false,
    val quoteError: String? = null,
    val consent: Boolean = false,
    val submitting: Boolean = false,
    val activeCollection: UpiCollectionView? = null,
    val pollingError: String? = null,
    val checkingStatus: Boolean = false,
    val cancelling: Boolean = false,
    val cancelError: String? = null,
    val receiptCollection: UpiCollectionView? = null,
    val outcomeDialog: UpiOutcomeDialogState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    // Dynamic QR
    val dynamicQrLimits: AppGetDynamicQrLimitsResponse? = null,
    val loadingDynamicQrLimits: Boolean = false,
    val dynamicQrLimitsError: String? = null,
    val dynamicQrAmountInput: String = "",
    val dynamicQrAmountError: String? = null,
    val lastDynamicQrAmountPaise: Long? = null,
    val lastDynamicQrPayablePaise: Long? = null,
    // History
    val historyItems: List<UpiCollectionView> = emptyList(),
    val loadingHistory: Boolean = false,
    val historyError: String? = null,
    val historyStatusFilter: AppListUpiCollectionsResponseItemsItemStatus? = null,
    val historyNextCursor: String? = null,
)

sealed interface UpiNavEvent {
    data object OpenConfirm : UpiNavEvent
    data object OpenQrPanel : UpiNavEvent
    data object OpenReceipt : UpiNavEvent
    /** An old receipt opened from History: Back returns to the list. */
    data object OpenHistoryReceipt : UpiNavEvent
    data object SessionExpired : UpiNavEvent
}

internal fun upiLeavePolicy(state: UpiUiState, strings: UpiMessageSet): AgentLeavePolicy? = when {
    state.submitting -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    state.quoting -> AgentLeavePolicy.Block(strings.leaveQuoting)
    state.cancelling -> AgentLeavePolicy.Block(strings.leaveCancelling)
    else -> null
}

/** On the QR screen, a QR the customer can still pay needs a confirmation before leaving. */
internal fun upiQrLeavePolicy(
    state: UpiUiState,
    strings: UpiMessageSet,
    nowMillis: Long = System.currentTimeMillis(),
): AgentLeavePolicy? {
    upiLeavePolicy(state, strings)?.let { return it }
    val live = state.activeCollection?.let { collection ->
        collection.status == "pending" &&
            runCatching { Instant.parse(collection.expiresAt).toEpochMilli() > nowMillis }.getOrDefault(true)
    } == true
    return if (live) AgentLeavePolicy.Confirm(strings.leaveLiveQr) else null
}

class UpiViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
    private val clock: Clock = Clock.system(UpiValidation.IST_ZONE),
    private val langProvider: () -> String = { "en" },
) {
    private fun strings(): UpiMessageSet = UpiStrings.forLang(langProvider())
    private val _state = MutableStateFlow(UpiUiState())
    val state: StateFlow<UpiUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<UpiNavEvent?>(null)
    val lastNavEvent: StateFlow<UpiNavEvent?> = _lastNavEvent.asStateFlow()

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "upi" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    fun dismissAvailablePendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    fun selectTab(tab: UpiTab) {
        _state.update { it.copy(tab = tab) }
    }

    suspend fun loadLimits() {
        _state.update { it.copy(loadingLimits = true, limitsError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appGetUpiLimits(),
                responseSerializer = AppGetUpiLimitsResponse.serializer(),
            )
            _state.update { it.copy(limits = response, loadingLimits = false, limitsError = null) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingLimits = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = UpiNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(loadingLimits = false, limitsError = error.message) }
        }
    }

    fun prefillFromHandoff(amountPaise: Long) {
        if (amountPaise <= 0L) return
        val rupees = (amountPaise / 100L).coerceAtLeast(1L).toString()
        _state.update {
            it.copy(
                tab = UpiTab.WITHDRAW,
                amountInput = rupees,
                fieldErrors = it.fieldErrors.copy(amount = null),
                quote = null,
                quoteError = null,
            )
        }
    }

    fun updateCustomerMobile(value: String) {
        val allDigits = value.filter { it.isDigit() }
        val stripped = when {
            allDigits.length > 10 && allDigits.startsWith("91") -> allDigits.drop(2)
            allDigits.length > 10 && allDigits.startsWith("0") -> allDigits.drop(1)
            else -> allDigits
        }.take(10)
        val sanitized = if (stripped.isEmpty() || stripped.first() in '6'..'9') stripped else ""
        _state.update {
            it.copy(
                customerMobile = sanitized,
                fieldErrors = it.fieldErrors.copy(mobile = null),
                quoteError = null,
            )
        }
    }

    suspend fun loadDynamicQrLimits() {
        _state.update { it.copy(loadingDynamicQrLimits = true, dynamicQrLimitsError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appGetDynamicQrLimits(),
                responseSerializer = AppGetDynamicQrLimitsResponse.serializer(),
            )
            _state.update {
                it.copy(dynamicQrLimits = response, loadingDynamicQrLimits = false, dynamicQrLimitsError = null)
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingDynamicQrLimits = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = UpiNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(loadingDynamicQrLimits = false, dynamicQrLimitsError = error.message) }
        }
    }

    fun updateDynamicQrAmount(value: String) {
        val digits = value.filter { it.isDigit() }.trimStart('0').take(6)
        _state.update {
            it.copy(dynamicQrAmountInput = digits, dynamicQrAmountError = null)
        }
    }

    fun applyDynamicQrQuickAmount(rupees: Long) {
        _state.update {
            it.copy(dynamicQrAmountInput = rupees.toString(), dynamicQrAmountError = null)
        }
    }

    suspend fun submitDynamicQr(overrideAmountPaise: Long? = null, overridePayablePaise: Long? = null) {
        val limits = _state.value.dynamicQrLimits
        val s = strings()
        val (amountPaise, payablePaise) = if (overrideAmountPaise != null && overridePayablePaise != null) {
            overrideAmountPaise to overridePayablePaise
        } else {
            val (err, paise) = UpiValidation.validateDynamicQrAmount(_state.value.dynamicQrAmountInput, limits, s)
            if (err != null || paise == null) {
                _state.update { it.copy(dynamicQrAmountError = err) }
                return
            }
            paise to (paise + (limits?.fee ?: 0L))
        }

        _state.update {
            it.copy(
                submitting = true,
                lastDynamicQrAmountPaise = amountPaise,
                lastDynamicQrPayablePaise = payablePaise,
            )
        }
        val action = MoneyAction(
            serviceId = "upi_dynamic_qr",
            route = AppRoutes.appCreateDynamicQr(),
            title = s.tpinDynamicQrTitle,
            amountPaise = payablePaise,
            buildBody = { tpin ->
                AppCreateDynamicQrRequest(
                    amount = amountPaise,
                    payable = payablePaise,
                    tpin = tpin,
                )
            },
            serializer = AppCreateDynamicQrRequest.serializer(),
            responseSerializer = AppCreateDynamicQrResponse.serializer(),
            stateOf = { res ->
                when (res.status) {
                    AppCreateDynamicQrResponseStatus.SUCCESS,
                    AppCreateDynamicQrResponseStatus.LATE_CREDITED,
                    AppCreateDynamicQrResponseStatus.LATE_REFUNDED,
                    -> TxnState.SUCCESS
                    AppCreateDynamicQrResponseStatus.PENDING -> TxnState.PENDING
                    AppCreateDynamicQrResponseStatus.FAILED,
                    AppCreateDynamicQrResponseStatus.EXPIRED,
                    AppCreateDynamicQrResponseStatus.CANCELLED,
                    -> TxnState.FAILED
                }
            },
            referenceOf = { it.id },
            messageOf = { it.message },
        )
        val outcome = host.money.submit(action)
        handleDynamicQrOutcome(outcome)
    }

    suspend fun retryDynamicQr() {
        val amt = _state.value.lastDynamicQrAmountPaise ?: return
        val pay = _state.value.lastDynamicQrPayablePaise ?: return
        submitDynamicQr(overrideAmountPaise = amt, overridePayablePaise = pay)
    }

    private fun handleDynamicQrOutcome(outcome: MoneyOutcome<AppCreateDynamicQrResponse>) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                val view = outcome.response.toView(outcome.message)
                _state.update {
                    it.copy(
                        submitting = false,
                        activeCollection = view,
                        receiptCollection = view,
                        dynamicQrAmountInput = "",
                        dynamicQrAmountError = null,
                    )
                }
                _lastNavEvent.value = UpiNavEvent.OpenReceipt
            }
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    val view = res.toView(outcome.message)
                    _state.update {
                        it.copy(
                            submitting = false,
                            activeCollection = view,
                            pollingError = null,
                            cancelError = null,
                            dynamicQrAmountInput = "",
                            dynamicQrAmountError = null,
                        )
                    }
                    _lastNavEvent.value = UpiNavEvent.OpenQrPanel
                } else {
                    val s = strings()
                    _state.update {
                        it.copy(
                            submitting = false,
                            outcomeDialog = UpiOutcomeDialogState(
                                status = ReceiptStatus.PENDING,
                                title = s.dynamicQrPendingTitle,
                                message = outcome.message ?: s.paymentStatusUnknown,
                                requestId = outcome.requestId,
                            ),
                        )
                    }
                }
            }
            is MoneyOutcome.Failed -> {
                val s = strings()
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = UpiOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = s.dynamicQrFailedTitle,
                            message = outcome.message ?: s.requestFailedFallback,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> _state.update { it.copy(submitting = false) }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = UpiNavEvent.SessionExpired
            }
        }
    }

    fun updateAmount(value: String) {
        val digits = value.filter { it.isDigit() }.trimStart('0').take(6)
        _state.update {
            it.copy(
                amountInput = digits,
                fieldErrors = it.fieldErrors.copy(amount = null),
                quoteError = null,
            )
        }
    }

    fun selectQuickAmount(paise: Long) {
        _state.update {
            it.copy(
                amountInput = (paise / 100L).toString(),
                fieldErrors = it.fieldErrors.copy(amount = null),
                quoteError = null,
            )
        }
    }

    fun setConsent(checked: Boolean) {
        _state.update {
            it.copy(
                consent = checked,
                fieldErrors = it.fieldErrors.copy(consent = null),
            )
        }
    }

    suspend fun requestQuoteAndContinue() = try {
        requestQuote()
    } finally {
        _state.update { it.copy(quoting = false) }
    }

    private suspend fun requestQuote() {
        val current = _state.value
        val (errors, paise) = UpiValidation.validateWithdrawForm(
            mobile = current.customerMobile,
            amountInput = current.amountInput,
            limits = current.limits,
            strings = strings(),
        )
        _state.update { it.copy(fieldErrors = errors, quoteError = null) }
        if (errors.hasAny || paise == null) return

        _state.update { it.copy(quoting = true, quoteError = null) }
        try {
            val req = UpiValidation.buildQuoteRequest(paise, current.customerMobile)
            val quote = host.call(
                route = AppRoutes.appQuoteUpi(),
                responseSerializer = AppQuoteUpiResponse.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update {
                it.copy(
                    quoting = false,
                    quote = quote,
                    consent = false,
                    fieldErrors = UpiFieldErrors(),
                )
            }
            _lastNavEvent.value = UpiNavEvent.OpenConfirm
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                _state.update { it.copy(quoting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = UpiNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(quoting = false, quoteError = error.message) }
        }
    }

    suspend fun generateQr() {
        val current = _state.value
        val quote = current.quote ?: return
        if (!current.consent) {
            _state.update {
                it.copy(fieldErrors = it.fieldErrors.copy(consent = strings().consentRequiredError))
            }
            return
        }
        if (current.submitting) return
        _state.update { it.copy(submitting = true, outcomeDialog = null) }

        val req = UpiValidation.buildCreateCollectionRequest(
            amountPaise = quote.amount,
            payablePaise = quote.payable,
            customerMobile = current.customerMobile,
        )
        val action = createMoneyAction(amountPaise = quote.amount, req = req)
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome)
    }

    suspend fun resumePending() {
        val record = _state.value.availablePendingRecord ?: return
        if (_state.value.submitting) return
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val req = runCatching {
            AppJson.decodeFromString(AppCreateUpiCollectionRequest.serializer(), record.bodyWithoutTpinJson)
        }.getOrNull()
        if (req == null) {
            val s = strings()
            _state.update {
                it.copy(
                    submitting = false,
                    availablePendingRecord = null,
                    outcomeDialog = UpiOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = s.cannotResumeTitle,
                        message = s.cannotResumeMessage,
                    ),
                )
            }
            return
        }
        val action = createMoneyAction(amountPaise = req.amount, req = req)
        val outcome = host.money.resume(record, action)
        _state.update { it.copy(availablePendingRecord = null) }
        handleMoneyOutcome(outcome)
    }

    private fun createMoneyAction(
        amountPaise: Long?,
        req: AppCreateUpiCollectionRequest,
    ): MoneyAction<AppCreateUpiCollectionRequest, AppCreateUpiCollectionResponse> = MoneyAction(
        serviceId = "upi",
        route = AppRoutes.appCreateUpiCollection(),
        title = strings().tpinWithdrawalTitle,
        amountPaise = amountPaise,
        buildBody = { tpin -> req.copy(tpin = tpin) },
        serializer = AppCreateUpiCollectionRequest.serializer(),
        responseSerializer = AppCreateUpiCollectionResponse.serializer(),
        stateOf = { res ->
            when (res.status) {
                AppCreateUpiCollectionResponseStatus.SUCCESS,
                AppCreateUpiCollectionResponseStatus.LATE_CREDITED,
                AppCreateUpiCollectionResponseStatus.LATE_REFUNDED,
                -> TxnState.SUCCESS
                AppCreateUpiCollectionResponseStatus.PENDING -> TxnState.PENDING
                AppCreateUpiCollectionResponseStatus.FAILED,
                AppCreateUpiCollectionResponseStatus.EXPIRED,
                AppCreateUpiCollectionResponseStatus.CANCELLED,
                -> TxnState.FAILED
            }
        },
        referenceOf = { it.id },
        messageOf = { it.message },
    )

    private fun handleMoneyOutcome(outcome: MoneyOutcome<AppCreateUpiCollectionResponse>) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                val view = outcome.response.toView(outcome.message)
                _state.update {
                    it.copy(
                        submitting = false,
                        activeCollection = view,
                        receiptCollection = view,
                        customerMobile = "",
                        amountInput = "",
                        quote = null,
                        consent = false,
                        fieldErrors = UpiFieldErrors(),
                    )
                }
                _lastNavEvent.value = UpiNavEvent.OpenReceipt
            }
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    val view = res.toView(outcome.message)
                    _state.update {
                        it.copy(
                            submitting = false,
                            activeCollection = view,
                            pollingError = null,
                            cancelError = null,
                            customerMobile = "",
                            amountInput = "",
                            quote = null,
                            consent = false,
                            fieldErrors = UpiFieldErrors(),
                        )
                    }
                    _lastNavEvent.value = UpiNavEvent.OpenQrPanel
                } else {
                    val s = strings()
                    _state.update {
                        it.copy(
                            submitting = false,
                            outcomeDialog = UpiOutcomeDialogState(
                                status = ReceiptStatus.PENDING,
                                title = s.statusUnknownTitle,
                                message = outcome.message ?: s.statusUnknownMessage,
                                requestId = outcome.requestId,
                            ),
                        )
                    }
                }
            }
            is MoneyOutcome.Failed -> {
                val s = strings()
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = UpiOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = s.generateQrFailedTitle,
                            message = outcome.message ?: s.requestFailedFallback,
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
                _lastNavEvent.value = UpiNavEvent.SessionExpired
            }
        }
    }

    suspend fun refreshActiveCollection() {
        val active = _state.value.activeCollection ?: return
        _state.update { it.copy(checkingStatus = true, pollingError = null) }
        try {
            val updated = if (active.isDynamicQr) {
                host.call(
                    route = AppRoutes.appGetDynamicQr(active.id),
                    responseSerializer = AppGetDynamicQrResponse.serializer(),
                ).toView()
            } else {
                host.call(
                    route = AppRoutes.appGetUpiCollection(active.id),
                    responseSerializer = AppGetUpiCollectionResponse.serializer(),
                ).toView()
            }
            _state.update {
                it.copy(
                    checkingStatus = false,
                    activeCollection = updated,
                    receiptCollection = if (updated.status == "success") updated else it.receiptCollection,
                    pollingError = null,
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                _state.update { it.copy(checkingStatus = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = UpiNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    checkingStatus = false,
                    pollingError = error.message,
                )
            }
        }
    }

    suspend fun cancelActiveCollection() {
        val active = _state.value.activeCollection ?: return
        if (_state.value.cancelling) return
        _state.update { it.copy(cancelling = true, cancelError = null) }
        try {
            val res = host.call(
                route = AppRoutes.appCancelUpiCollection(active.id),
                responseSerializer = AppCancelUpiCollectionResponse.serializer(),
                jsonBody = "{}",
            )
            _state.update {
                it.copy(
                    cancelling = false,
                    activeCollection = res.toView(),
                    cancelError = null,
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                _state.update { it.copy(cancelling = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = UpiNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(cancelling = false, cancelError = error.message) }
        }
    }

    fun openReceiptForActive() {
        val active = _state.value.activeCollection ?: return
        _state.update { it.copy(receiptCollection = active) }
        _lastNavEvent.value = UpiNavEvent.OpenReceipt
    }

    fun clearActiveAndStartNew() {
        _state.update {
            it.copy(
                activeCollection = null,
                pollingError = null,
                cancelError = null,
            )
        }
    }

    suspend fun loadHistory(
        statusFilter: AppListUpiCollectionsResponseItemsItemStatus? = _state.value.historyStatusFilter,
        cursor: String? = null,
    ) {
        _state.update {
            it.copy(
                loadingHistory = true,
                historyError = null,
                historyStatusFilter = statusFilter,
            )
        }
        try {
            val today = UpiValidation.istToday(clock)
            val query = buildList {
                add("from=${urlEncode(today)}")
                add("to=${urlEncode(today)}")
                add("limit=10")
                if (statusFilter != null) {
                    add("status=${urlEncode(statusFilter.apiValue)}")
                }
                if (!cursor.isNullOrBlank()) {
                    add("cursor=${urlEncode(cursor)}")
                }
            }.joinToString("&")
            val route = AppRoutes.appListUpiCollections()
            val response = host.call(
                route = route,
                responseSerializer = AppListUpiCollectionsResponse.serializer(),
                pathOverride = "${route.path}?$query",
            )
            val dynamicMapped = if (cursor == null) {
                runCatching {
                    val dynPath = "${AppRoutes.appListDynamicQr().path}?from=${urlEncode(today)}&to=${urlEncode(today)}&limit=10"
                    host.call(
                        route = AppRoutes.appListDynamicQr(),
                        responseSerializer = AppListDynamicQrResponse.serializer(),
                        pathOverride = dynPath,
                    ).items.map { it.toView() }
                }.getOrDefault(emptyList())
            } else {
                emptyList()
            }
            val mapped = (response.items.map { it.toView() } + dynamicMapped)
                .filter { statusFilter == null || it.status == statusFilter.apiValue }
                .sortedByDescending { it.createdAt }
            _state.update {
                it.copy(
                    historyItems = if (cursor == null) mapped else it.historyItems + mapped,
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
                _lastNavEvent.value = UpiNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(loadingHistory = false, historyError = error.message) }
        }
    }

    fun openHistoryItem(item: UpiCollectionView) {
        if (item.status == "success") {
            _state.update { it.copy(receiptCollection = item) }
            _lastNavEvent.value = UpiNavEvent.OpenHistoryReceipt
        } else {
            _state.update { it.copy(activeCollection = item, pollingError = null, cancelError = null) }
            _lastNavEvent.value = UpiNavEvent.OpenQrPanel
        }
    }

    private fun urlEncode(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")
}

private val AppListUpiCollectionsResponseItemsItemStatus.apiValue: String
    get() = when (this) {
        AppListUpiCollectionsResponseItemsItemStatus.PENDING -> "pending"
        AppListUpiCollectionsResponseItemsItemStatus.SUCCESS -> "success"
        AppListUpiCollectionsResponseItemsItemStatus.FAILED -> "failed"
        AppListUpiCollectionsResponseItemsItemStatus.EXPIRED -> "expired"
        AppListUpiCollectionsResponseItemsItemStatus.CANCELLED -> "cancelled"
        AppListUpiCollectionsResponseItemsItemStatus.LATE_REFUNDED -> "late_refunded"
        AppListUpiCollectionsResponseItemsItemStatus.LATE_CREDITED -> "late_credited"
    }

private fun AppCreateUpiCollectionResponse.toView(overrideMessage: String? = null) = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = customerMobile,
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = overrideMessage ?: message,
)

private fun AppGetUpiCollectionResponse.toView() = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = customerMobile,
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = message,
)

private fun AppCancelUpiCollectionResponse.toView() = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = customerMobile,
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = message,
)

private fun AppListUpiCollectionsResponseItemsItem.toView() = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = customerMobile,
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = null,
)

private fun AppCreateDynamicQrResponse.toView(overrideMessage: String? = null) = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = "",
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = overrideMessage ?: message,
    isDynamicQr = true,
    kind = "dynamic_qr",
)

private fun AppGetDynamicQrResponse.toView() = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = "",
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = message,
    isDynamicQr = true,
    kind = "dynamic_qr",
)

private fun AppListDynamicQrResponseItemsItem.toView() = UpiCollectionView(
    id = id,
    clientRef = clientRef,
    customerMobile = "",
    amount = amount,
    fee = fee,
    payable = payable,
    commission = commission,
    status = status.name.lowercase(),
    reasonMessage = reason?.message,
    qrPayload = qrPayload,
    expiresAt = expiresAt,
    utr = utr,
    walletCredit = walletCredit,
    createdAt = createdAt,
    updatedAt = updatedAt,
    completedAt = completedAt,
    message = null,
    isDynamicQr = true,
    kind = "dynamic_qr",
)
