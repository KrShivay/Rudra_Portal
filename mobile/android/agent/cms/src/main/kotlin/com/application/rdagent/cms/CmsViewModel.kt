package com.application.rdagent.cms

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppFetchCmsReferenceResponse
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppListCmsBillersResponse
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponse
import com.application.rdagent.common.api.generated.AppPayCmsRequest
import com.application.rdagent.common.api.generated.AppPayCmsResponse
import com.application.rdagent.common.api.generated.AppPayCmsResponseStatus
import com.application.rdagent.common.api.generated.AppQuoteCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.net.URLEncoder
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

class CmsViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { host.money.pendingRecords("cms") },
) {
    private val _state = MutableStateFlow(CmsUiState())
    val state: StateFlow<CmsUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<CmsNavEvent?>(null)
    val lastNavEvent: StateFlow<CmsNavEvent?> = _lastNavEvent.asStateFlow()

    private var lastPendingAction: MoneyAction<AppPayCmsRequest, AppPayCmsResponse>? = null

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "cms" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    fun dismissPendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    suspend fun loadBillers() {
        _state.update { it.copy(billersLoading = true, billersError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appListCmsBillers(),
                responseSerializer = AppListCmsBillersResponse.serializer(),
            )
            _state.update {
                it.copy(
                    billers = response.items,
                    billersLoading = false,
                    billersError = null,
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(billersLoading = false, billersError = error.message) }
        }
    }

    fun selectBiller(biller: AppListCmsBillersResponseItemsItem?) {
        _state.update {
            it.copy(
                selectedBiller = biller,
                billerError = null,
                fieldValues = emptyMap(),
                fieldErrors = emptyMap(),
                reference = null,
                amountRule = null,
                amountInput = "",
                amountError = null,
                quote = null,
            )
        }
    }

    fun updateField(fieldId: String, value: String) {
        _state.update { s ->
            val maxLen = s.selectedBiller?.fields?.firstOrNull { it.id == fieldId }?.maxLength?.toInt() ?: 64
            s.copy(
                fieldValues = s.fieldValues + (fieldId to value.take(maxLen)),
                fieldErrors = s.fieldErrors - fieldId,
                reference = null,
                amountRule = null,
                quote = null,
            )
        }
    }

    suspend fun fetchReference() {
        val biller = _state.value.selectedBiller
        if (biller == null) {
            _state.update { it.copy(billerError = "Select a biller.") }
            return
        }
        val errors = mutableMapOf<String, String>()
        biller.fields.forEach { field ->
            val msg = CmsValidation.fieldError(field, _state.value.fieldValues[field.id].orEmpty())
            if (msg != null) errors[field.id] = msg
        }
        if (errors.isNotEmpty()) {
            _state.update { it.copy(fieldErrors = errors) }
            return
        }

        _state.update { it.copy(fetchingReference = true, billerError = null, fieldErrors = emptyMap()) }
        try {
            val req = CmsRequestBuilders.buildFetchRequest(biller.id, biller.fields, _state.value.fieldValues)
            val response = host.call(
                route = AppRoutes.appFetchCmsReference(),
                responseSerializer = AppFetchCmsReferenceResponse.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            val rule = CmsValidation.parseAmountRule(response.amountRule)
            _state.update {
                it.copy(
                    fetchingReference = false,
                    reference = response,
                    amountRule = rule,
                    amountInput = if (rule is CmsAmountRule.Fixed) {
                        CmsValidation.formatPaiseAsInput(rule.amountPaise)
                    } else {
                        ""
                    },
                    amountError = null,
                    quote = null,
                )
            }
            _lastNavEvent.value = CmsNavEvent.OpenAmount
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    fetchingReference = false,
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = "Reference lookup failed",
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    fun updateAmountInput(input: String) {
        _state.update { it.copy(amountInput = input, amountError = null, quote = null) }
    }

    suspend fun requestQuote() {
        val ref = _state.value.reference ?: return
        val rule = _state.value.amountRule ?: return
        val amountPaise = when (rule) {
            is CmsAmountRule.Fixed -> rule.amountPaise
            is CmsAmountRule.Range -> {
                val parsed = CmsValidation.parseRupeesToPaise(_state.value.amountInput)
                if (parsed == null || parsed < rule.minPaise || parsed > rule.maxPaise) {
                    _state.update {
                        it.copy(
                            amountError = "Enter an amount from ${formatRupees(rule.minPaise)} to ${formatRupees(rule.maxPaise)}.",
                        )
                    }
                    return
                }
                parsed
            }
        }
        _state.update { it.copy(quoting = true, amountError = null) }
        try {
            val req = CmsRequestBuilders.buildQuoteRequest(ref.fetchRef, amountPaise)
            val quote = host.call(
                route = AppRoutes.appQuoteCmsPayment(),
                responseSerializer = AppQuoteCmsPaymentResponse.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update { it.copy(quoting = false, quote = quote) }
            _lastNavEvent.value = CmsNavEvent.OpenConfirm
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    quoting = false,
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = "Quote failed",
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun submitPayment() {
        val quote = _state.value.quote ?: return
        if (_state.value.submitting) return
        val action = buildPayAction(
            fetchRef = quote.fetchRef,
            amountPaise = quote.amount,
            expectedTotalPaise = quote.total,
        )
        lastPendingAction = action
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome)
    }

    suspend fun resumePending() {
        val record = _state.value.availablePendingRecord ?: return
        val action = lastPendingAction ?: runCatching {
            val body = AppJson.decodeFromString(AppPayCmsRequest.serializer(), record.bodyWithoutTpinJson)
            buildPayAction(body.fetchRef, body.amount, body.expectedTotal)
        }.getOrNull() ?: return
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome)
    }

    private fun buildPayAction(
        fetchRef: String,
        amountPaise: Long,
        expectedTotalPaise: Long,
    ): MoneyAction<AppPayCmsRequest, AppPayCmsResponse> = MoneyAction(
        serviceId = "cms",
        route = AppRoutes.appPayCms(),
        title = "Confirm cash collection",
        amountPaise = expectedTotalPaise,
        buildBody = { tpin ->
            CmsRequestBuilders.buildPayRequest(fetchRef, amountPaise, expectedTotalPaise, tpin)
        },
        serializer = AppPayCmsRequest.serializer(),
        responseSerializer = AppPayCmsResponse.serializer(),
        stateOf = { res ->
            when (res.status) {
                AppPayCmsResponseStatus.SUCCESS -> TxnState.SUCCESS
                AppPayCmsResponseStatus.PENDING -> TxnState.PENDING
                AppPayCmsResponseStatus.FAILED -> TxnState.FAILED
            }
        },
        referenceOf = { res -> res.providerRef ?: res.id },
        messageOf = { res -> res.message },
        poll = { res ->
            val polled = host.call(
                route = AppRoutes.appGetCmsPayment(res.id),
                responseSerializer = AppGetCmsPaymentResponse.serializer(),
            )
            res.copy(
                status = when (polled.status) {
                    AppGetCmsPaymentResponseStatus.SUCCESS -> AppPayCmsResponseStatus.SUCCESS
                    AppGetCmsPaymentResponseStatus.PENDING -> AppPayCmsResponseStatus.PENDING
                    AppGetCmsPaymentResponseStatus.FAILED -> AppPayCmsResponseStatus.FAILED
                },
                providerRef = polled.providerRef,
                completedAt = polled.completedAt,
                message = polled.message,
                reason = polled.reason,
            )
        },
        tpinRequired = true,
    )

    private fun handleMoneyOutcome(outcome: MoneyOutcome<AppPayCmsResponse>) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        receipt = outcome.response.toReceiptModel(host.language.value),
                        pending = null,
                        availablePendingRecord = null,
                        selectedBiller = null,
                        fieldValues = emptyMap(),
                        reference = null,
                        amountRule = null,
                        amountInput = "",
                        quote = null,
                    )
                }
                _lastNavEvent.value = CmsNavEvent.OpenReceipt
            }
            is MoneyOutcome.Pending -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = CmsPendingState(
                            paymentId = outcome.response?.id,
                            message = outcome.message ?: "Collection is pending confirmation.",
                            requestId = outcome.requestId,
                            record = pendingRecordsProvider().firstOrNull { r -> r.serviceId == "cms" },
                        ),
                    )
                }
                _lastNavEvent.value = CmsNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = CmsOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = "Collection failed",
                            message = outcome.message ?: "The biller declined this payment.",
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                // Keep all entered inputs on TPIN cancel
                _state.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
            }
        }
    }

    suspend fun checkPendingStatus() {
        val pending = _state.value.pending ?: return
        val id = pending.paymentId
        if (id == null) {
            if (pending.record != null) resumePending()
            return
        }
        _state.update { it.copy(pending = pending.copy(checking = true)) }
        try {
            val res = host.call(
                route = AppRoutes.appGetCmsPayment(id),
                responseSerializer = AppGetCmsPaymentResponse.serializer(),
            )
            when (res.status) {
                AppGetCmsPaymentResponseStatus.SUCCESS -> {
                    _state.update {
                        it.copy(
                            pending = null,
                            receipt = res.toReceiptModel(host.language.value),
                        )
                    }
                    _lastNavEvent.value = CmsNavEvent.OpenReceipt
                }
                AppGetCmsPaymentResponseStatus.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = pending.copy(
                                checking = false,
                                message = res.message ?: pending.message,
                            ),
                        )
                    }
                }
                AppGetCmsPaymentResponseStatus.FAILED -> {
                    _state.update {
                        it.copy(
                            pending = null,
                            outcomeDialog = CmsOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = "Collection failed",
                                message = res.message ?: "The biller declined this payment.",
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    pending = pending.copy(checking = false),
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = "Status check failed",
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun loadReports(statusFilter: String? = _state.value.reportStatusFilter, loadMore: Boolean = false) {
        val cursor = if (loadMore) _state.value.reportsNextCursor else null
        if (loadMore && cursor == null) return
        _state.update {
            it.copy(
                reportStatusFilter = statusFilter,
                reportsLoading = true,
                reportsError = null,
            )
        }
        val params = buildList {
            if (!statusFilter.isNullOrBlank()) add("status=${URLEncoder.encode(statusFilter, "UTF-8")}")
            if (!cursor.isNullOrBlank()) add("cursor=${URLEncoder.encode(cursor, "UTF-8")}")
            add("limit=20")
        }.joinToString("&")
        val path = "${AppRoutes.appListCmsPayments().path}?$params"
        try {
            val res = host.call(
                route = AppRoutes.appListCmsPayments(),
                responseSerializer = AppListCmsPaymentsResponse.serializer(),
                pathOverride = path,
            )
            val rows = res.items.map { it.toReportRow() }
            _state.update {
                it.copy(
                    reports = if (loadMore) it.reports + rows else rows,
                    reportsNextCursor = res.nextCursor,
                    reportsLoading = false,
                    reportsError = null,
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    reportsLoading = false,
                    reportsError = error.message,
                )
            }
        }
    }

    suspend fun openReportPayment(id: String) {
        try {
            val res = host.call(
                route = AppRoutes.appGetCmsPayment(id),
                responseSerializer = AppGetCmsPaymentResponse.serializer(),
            )
            _state.update { it.copy(receipt = res.toReceiptModel(host.language.value)) }
            _lastNavEvent.value = CmsNavEvent.OpenReceipt
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = "Could not load payment",
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }
}
