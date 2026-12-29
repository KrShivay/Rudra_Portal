package com.application.rdagent.cms

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppFetchCmsReferenceResponse
import com.application.rdagent.common.api.generated.AppFindCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponseStatus
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppGetCmsPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppInitiateCmsDepositionRequest
import com.application.rdagent.common.api.generated.AppInitiateCmsDepositionResponseStatus
import com.application.rdagent.common.api.generated.AppListCmsBillersResponse
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsPaymentsResponse
import com.application.rdagent.common.api.generated.AppLookupCmsEmployeeResponse
import com.application.rdagent.common.api.generated.AppPayCmsRequest
import com.application.rdagent.common.api.generated.AppPayCmsResponse
import com.application.rdagent.common.api.generated.AppPayCmsResponseStatus
import com.application.rdagent.common.api.generated.AppQuoteCmsDepositionRequest
import com.application.rdagent.common.api.generated.AppQuoteCmsDepositionResponse
import com.application.rdagent.common.api.generated.AppQuoteCmsPaymentResponse
import com.application.rdagent.common.api.generated.AppResendCmsDepositionOtpRequest
import com.application.rdagent.common.api.generated.AppResendCmsDepositionOtpResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppVerifyCmsDepositionRequest
import com.application.rdagent.common.api.generated.AppVerifyCmsDepositionResponseStatus
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatMillisToIstIsoDate
import com.application.rdagent.common.ui.formatRupees
import java.net.URLEncoder
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

class CmsViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { host.money.pendingRecords("cms") },
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow(CmsUiState())
    val state: StateFlow<CmsUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<CmsNavEvent?>(null)
    val lastNavEvent: StateFlow<CmsNavEvent?> = _lastNavEvent.asStateFlow()

    /** Saved pickup record whose deposition a status check found but that is not final yet. */
    private var pickupRecord: PendingMoneyRecord? = null

    private var reportsRequest = 0
    private var todayRequest = 0

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val records = pendingRecordsProvider().filter { it.serviceId == "cms" }
        val pay = records.firstOrNull { it.routePath == AppRoutes.appPayCms().path }
        _state.update { it.copy(availablePendingRecord = pay) }
        restorePendingPickup(records)
    }

    /** A saved pickup keeps the tab locked on its key, so a restart cannot start a second one. */
    private fun restorePendingPickup(records: List<PendingMoneyRecord>) {
        val current = _state.value
        if (current.pickupPendingKey != null || current.pickupDeposition != null || current.submitting) return
        val record = records.firstOrNull { it.routePath == AppRoutes.appInitiateCmsDeposition().path } ?: return
        val saved = decodePickup(record)
        _state.update {
            it.copy(
                pickupPendingKey = record.idempotencyKey,
                pickupCode = saved?.employeeCode ?: it.pickupCode,
                pickupAmount = saved?.rupees?.toString() ?: it.pickupAmount,
            )
        }
    }

    private fun decodePickup(record: PendingMoneyRecord): AppInitiateCmsDepositionRequest? = runCatching {
        AppJson.decodeFromString(AppInitiateCmsDepositionRequest.serializer(), record.bodyWithoutTpinJson.withBlankTpin())
    }.getOrNull()

    private fun storedRecord(key: String): PendingMoneyRecord? =
        pendingRecordsProvider().firstOrNull { it.idempotencyKey == key }

    private fun clearFinishedRecord(record: PendingMoneyRecord?) {
        if (record == null) return
        host.money.clearAfterFinalStatus(record)
        checkStoredPendingRecords()
    }

    private fun strings(): CmsMessageSet = CmsStrings.forLang(host.language.value)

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
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(billersLoading = false) }
            throw cancelled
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
            _state.update { it.copy(billerError = strings().selectBillerError) }
            return
        }
        val errors = mutableMapOf<String, String>()
        biller.fields.forEach { field ->
            val msg = CmsValidation.fieldError(field, _state.value.fieldValues[field.id].orEmpty(), strings())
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
                        title = strings().referenceLookupFailedTitle,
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
                            amountError = strings().amountRangeError(formatRupees(rule.minPaise), formatRupees(rule.maxPaise)),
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
                        title = strings().quoteFailedTitle,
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
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome, resumed = null)
    }

    suspend fun resumePending(
        record: PendingMoneyRecord? = _state.value.availablePendingRecord ?: _state.value.pending?.record,
    ) {
        if (record == null || _state.value.submitting) return
        val body = runCatching {
            AppJson.decodeFromString(AppPayCmsRequest.serializer(), record.bodyWithoutTpinJson.withBlankTpin())
        }.getOrNull()
        if (body == null) {
            _state.update {
                it.copy(
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cannotResumeTitle,
                        message = strings().cannotResumeMessage,
                    ),
                )
            }
            return
        }
        val action = buildPayAction(body.fetchRef, body.amount, body.expectedTotal)
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome, resumed = record)
    }

    private fun buildPayAction(
        fetchRef: String,
        amountPaise: Long,
        expectedTotalPaise: Long,
    ): MoneyAction<AppPayCmsRequest, AppPayCmsResponse> = MoneyAction(
        serviceId = "cms",
        route = AppRoutes.appPayCms(),
        title = strings().confirmTpinTitle,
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

    private fun handleMoneyOutcome(outcome: MoneyOutcome<AppPayCmsResponse>, resumed: PendingMoneyRecord?) {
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
                checkStoredPendingRecords()
                _lastNavEvent.value = CmsNavEvent.OpenReceipt
            }
            is MoneyOutcome.Pending -> {
                // The record just saved (not the banner's) is what the pending screen resumes.
                val record = resumed ?: pendingRecordsProvider().lastOrNull { r ->
                    r.serviceId == "cms" && r.routePath == AppRoutes.appPayCms().path
                }
                _state.update {
                    val next = it.copy(
                        submitting = false,
                        pending = CmsPendingState(
                            paymentId = outcome.response?.id,
                            message = outcome.message ?: strings().pendingDefaultMessage,
                            requestId = outcome.requestId,
                            record = record,
                        ),
                    )
                    // A sent collection leaves the entry, so Confirm cannot send it again under a new key.
                    if (resumed != null) next else next.copy(
                        selectedBiller = null,
                        fieldValues = emptyMap(),
                        reference = null,
                        amountRule = null,
                        amountInput = "",
                        quote = null,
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
                            title = strings().collectionFailedTitle,
                            message = outcome.message ?: strings().billerDeclinedMessage,
                            requestId = outcome.requestId,
                        ),
                    )
                }
                if (resumed != null) {
                    checkStoredPendingRecords()
                    _state.update { it.copy(pending = null) }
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
            if (pending.record != null) resumePending(pending.record)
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
                    clearFinishedRecord(pending.record)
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
                                title = strings().collectionFailedTitle,
                                message = res.message ?: strings().billerDeclinedMessage,
                            ),
                        )
                    }
                    clearFinishedRecord(pending.record)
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
                        title = strings().statusCheckFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun loadReports(range: CmsReportRange = _state.value.reportRange, loadMore: Boolean = false) {
        val current = _state.value
        val cursor = if (loadMore) current.reportsNextCursor else null
        if (loadMore && (cursor == null || current.reportsLoading)) return
        // Load more stays on the first page's dates, even if the IST day has changed since.
        val (from, to) = if (loadMore) {
            current.reportsFrom to current.reportsTo
        } else {
            range.dates(formatMillisToIstIsoDate(clock()))
        }
        val sameDates = from == current.reportsFrom && to == current.reportsTo
        val request = ++reportsRequest
        _state.update {
            it.copy(
                reportRange = range,
                reportsFrom = from,
                reportsTo = to,
                reports = if (sameDates) it.reports else emptyList(),
                reportsNextCursor = if (sameDates) it.reportsNextCursor else null,
                reportsLoading = true,
                reportsError = null,
            )
        }
        val params = buildList {
            add("from=$from")
            add("to=$to")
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
            if (request != reportsRequest) return
            val rows = res.items.map { it.toReportRow(host.language.value) }
            _state.update {
                it.copy(
                    reports = if (loadMore) it.reports + rows else rows,
                    reportsNextCursor = res.nextCursor,
                    reportsLoading = false,
                    reportsError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(reportsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            if (request != reportsRequest) return
            _state.update {
                it.copy(
                    reportsLoading = false,
                    reportsError = error.message,
                )
            }
        }
    }

    suspend fun loadToday(loadMore: Boolean = false) {
        val current = _state.value
        val cursor = if (loadMore) current.todayNextCursor else null
        if (loadMore && (cursor == null || current.todayLoading)) return
        val request = ++todayRequest
        _state.update { it.copy(todayLoading = true, todayError = null) }
        val today = formatMillisToIstIsoDate(clock())
        val params = buildList {
            add("from=$today")
            add("to=$today")
            if (!cursor.isNullOrBlank()) add("cursor=${URLEncoder.encode(cursor, "UTF-8")}")
            add("limit=25")
        }.joinToString("&")
        try {
            val res = host.call(
                route = AppRoutes.appListCmsPayments(),
                responseSerializer = AppListCmsPaymentsResponse.serializer(),
                pathOverride = "${AppRoutes.appListCmsPayments().path}?$params",
            )
            if (request != todayRequest) return
            _state.update {
                it.copy(
                    todayItems = if (loadMore) it.todayItems + res.items else res.items,
                    todayNextCursor = res.nextCursor,
                    todayLoading = false,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == todayRequest) {
                _state.update { it.copy(todayLoading = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            if (request != todayRequest) return
            _state.update { it.copy(todayLoading = false, todayError = error.message) }
        }
    }

    suspend fun openReportPayment(id: String) {
        try {
            val res = host.call(
                route = AppRoutes.appGetCmsPayment(id),
                responseSerializer = AppGetCmsPaymentResponse.serializer(),
            )
            _state.update { it.copy(receipt = res.toReceiptModel(host.language.value)) }
            _lastNavEvent.value = CmsNavEvent.OpenHistoryReceipt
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
                        title = strings().loadPaymentFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    // ---- Cash pickup ----

    fun selectTab(tab: CmsTab) {
        if (_state.value.submitting || _state.value.pickupVerifying) return
        _state.update { it.copy(activeTab = tab) }
    }

    fun updatePickupCode(input: String) {
        val cleaned = input.filter { it.isDigit() }.take(7)
        _state.update {
            it.copy(
                pickupCode = cleaned,
                pickupCodeError = null,
                pickupEmployee = if (cleaned.length < 7) null else it.pickupEmployee,
            )
        }
    }

    fun updatePickupAmount(input: String) {
        val cleaned = input.filter { it.isDigit() }.take(8).trimStart('0')
        _state.update { it.copy(pickupAmount = cleaned, pickupAmountError = null) }
    }

    fun updatePickupOtp(input: String) {
        val cleaned = input.filter { it.isDigit() }.take(6)
        _state.update { it.copy(pickupOtp = cleaned, pickupOtpError = null) }
    }

    fun resetPickup() {
        pickupRecord = null
        _state.update {
            it.copy(
                pickupCode = "",
                pickupCodeError = null,
                pickupLookingUp = false,
                pickupEmployee = null,
                pickupAmount = "",
                pickupAmountError = null,
                pickupQuoting = false,
                pickupQuote = null,
                pickupDeposition = null,
                pickupOtp = "",
                pickupOtpError = null,
                pickupVerifying = false,
                pickupResending = false,
                pickupPendingKey = null,
                pickupCheckingPending = false,
            )
        }
    }

    suspend fun lookupPickupEmployee() {
        val code = _state.value.pickupCode
        if (code.length != 7 || _state.value.pickupLookingUp || _state.value.pickupDeposition != null) return
        _state.update { it.copy(pickupLookingUp = true, pickupCodeError = null, pickupEmployee = null) }
        try {
            val employee = host.call(
                route = AppRoutes.appLookupCmsEmployee(code),
                responseSerializer = AppLookupCmsEmployeeResponse.serializer(),
            )
            _state.update {
                it.copy(
                    pickupLookingUp = false,
                    pickupEmployee = employee,
                    pickupCodeError = null,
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
                    pickupLookingUp = false,
                    pickupEmployee = null,
                    pickupCodeError = error.message,
                )
            }
        }
    }

    suspend fun proceedPickupToTpin() {
        restorePendingPickup(pendingRecordsProvider().filter { it.serviceId == "cms" })
        val current = _state.value
        if (current.pickupQuoting || current.submitting || current.pickupPendingKey != null) return
        if (current.pickupEmployee == null) {
            val msg = if (current.pickupCode.length == 7) {
                current.pickupCodeError ?: strings().employeeCodeError
            } else {
                strings().employeeCodeError
            }
            _state.update { it.copy(pickupCodeError = msg) }
            return
        }
        val rupees = CmsValidation.parsePickupRupees(current.pickupAmount)
        if (rupees == null) {
            _state.update {
                it.copy(pickupAmountError = strings().pickupAmountError)
            }
            return
        }
        _state.update { it.copy(pickupQuoting = true, pickupAmountError = null, outcomeDialog = null) }
        val quote = try {
            host.call(
                route = AppRoutes.appQuoteCmsDeposition(),
                responseSerializer = AppQuoteCmsDepositionResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppQuoteCmsDepositionRequest.serializer(),
                    AppQuoteCmsDepositionRequest(
                        employeeCode = current.pickupEmployee.code,
                        rupees = rupees,
                    ),
                ),
            )
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            val rupeesErr = error.fieldErrors["rupees"]?.firstOrNull()
            if (rupeesErr != null) {
                _state.update { it.copy(pickupQuoting = false, pickupAmountError = rupeesErr) }
            } else {
                _state.update {
                    it.copy(
                        pickupQuoting = false,
                        outcomeDialog = CmsOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().cashPickupTitle,
                            message = error.message,
                            requestId = error.requestId,
                        ),
                    )
                }
            }
            return
        }
        _state.update { it.copy(pickupQuoting = false, pickupQuote = quote) }
        val key = UUID.randomUUID().toString()
        submitPickup(quote.employeeCode, quote.rupees, quote.total, key, record = null)
    }

    suspend fun retryPickupDeposition() {
        val current = _state.value
        val key = current.pickupPendingKey ?: return
        if (current.submitting) return
        val record = storedRecord(key)
        val saved = record?.let(::decodePickup)
        val quote = current.pickupQuote
        when {
            saved != null -> submitPickup(saved.employeeCode, saved.rupees, saved.expectedTotal, key, record)
            record == null && quote != null ->
                submitPickup(quote.employeeCode, quote.rupees, quote.total, key, record = null)
            else -> _state.update {
                it.copy(
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cannotResumeTitle,
                        message = strings().cannotResumeMessage,
                    ),
                )
            }
        }
    }

    private suspend fun submitPickup(
        employeeCode: String,
        rupees: Long,
        total: Long,
        key: String,
        record: PendingMoneyRecord?,
    ) {
        val action = MoneyAction(
            serviceId = "cms",
            route = AppRoutes.appInitiateCmsDeposition(),
            title = strings().pickupTpinTitle,
            amountPaise = total,
            buildBody = { tpin ->
                AppInitiateCmsDepositionRequest(
                    employeeCode = employeeCode,
                    rupees = rupees,
                    expectedTotal = total,
                    tpin = tpin,
                )
            },
            serializer = AppInitiateCmsDepositionRequest.serializer(),
            responseSerializer = CmsDepositionSubmitResponseSerializer,
            stateOf = { resp ->
                when (resp) {
                    is CmsDepositionSubmitResponse.AcceptedPending -> TxnState.PENDING
                    is CmsDepositionSubmitResponse.Confirmed -> when (resp.deposition.status) {
                        AppInitiateCmsDepositionResponseStatus.SUCCESS -> TxnState.SUCCESS
                        AppInitiateCmsDepositionResponseStatus.PENDING ->
                            if (resp.deposition.challenge != null) TxnState.SUCCESS else TxnState.PENDING
                        AppInitiateCmsDepositionResponseStatus.FAILED -> TxnState.FAILED
                    }
                }
            },
            referenceOf = { (it as? CmsDepositionSubmitResponse.Confirmed)?.deposition?.id },
            messageOf = {
                when (it) {
                    is CmsDepositionSubmitResponse.Confirmed -> it.deposition.message
                    is CmsDepositionSubmitResponse.AcceptedPending -> it.message
                }
            },
            tpinRequired = true,
        )
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = if (record == null) host.money.submit(action, key) else host.money.resume(record, action)
        when (outcome) {
            is MoneyOutcome.Success -> {
                val dep = (outcome.response as? CmsDepositionSubmitResponse.Confirmed)?.deposition?.toDeposition()
                if (dep != null && dep.status == AppGetCmsDepositionResponseStatus.SUCCESS) {
                    val receipt = dep.toReceiptModel(host.language.value)
                    resetPickup()
                    _state.update { it.copy(submitting = false, receipt = receipt) }
                    checkStoredPendingRecords()
                    _lastNavEvent.value = CmsNavEvent.OpenReceipt
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            pickupDeposition = dep,
                            pickupPendingKey = null,
                        )
                    }
                }
            }
            is MoneyOutcome.Pending -> {
                val dep = (outcome.response as? CmsDepositionSubmitResponse.Confirmed)?.deposition?.toDeposition()
                if (dep != null && dep.challenge != null) {
                    _state.update {
                        it.copy(
                            submitting = false,
                            pickupDeposition = dep,
                            pickupPendingKey = null,
                        )
                    }
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            pickupPendingKey = key,
                        )
                    }
                }
            }
            is MoneyOutcome.Failed -> {
                // Only a removed record frees the tab for a new pickup.
                if (storedRecord(key) == null) _state.update { it.copy(pickupPendingKey = null) }
                val rupeesErr = outcome.fieldErrors["rupees"]?.firstOrNull()
                if (rupeesErr != null) {
                    _state.update { it.copy(submitting = false, pickupAmountError = rupeesErr) }
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            outcomeDialog = CmsOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().cashPickupTitle,
                                message = outcome.message ?: strings().pickupDeclined,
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
                _lastNavEvent.value = CmsNavEvent.SessionExpired
            }
        }
    }

    suspend fun checkPickupByKey() {
        val key = _state.value.pickupPendingKey ?: return
        if (_state.value.pickupCheckingPending) return
        _state.update { it.copy(pickupCheckingPending = true) }
        try {
            val found = host.call(
                route = AppRoutes.appFindCmsDeposition(key),
                responseSerializer = AppFindCmsDepositionResponse.serializer(),
            )
            val dep = found.deposition?.toDeposition()
            if (dep == null) {
                _state.update { it.copy(pickupCheckingPending = false) }
                return
            }
            if (dep.status == AppGetCmsDepositionResponseStatus.SUCCESS) {
                val receipt = dep.toReceiptModel(host.language.value)
                val record = storedRecord(key)
                resetPickup()
                _state.update { it.copy(receipt = receipt) }
                clearFinishedRecord(record)
                _lastNavEvent.value = CmsNavEvent.OpenReceipt
            } else {
                val record = storedRecord(key)
                _state.update {
                    it.copy(
                        pickupCheckingPending = false,
                        pickupPendingKey = null,
                        pickupDeposition = dep,
                    )
                }
                if (dep.status == AppGetCmsDepositionResponseStatus.PENDING) {
                    pickupRecord = record
                } else {
                    clearFinishedRecord(record)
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
                    pickupCheckingPending = false,
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cashPickupTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun verifyPickupOtp() {
        val current = _state.value
        val dep = current.pickupDeposition ?: return
        val challenge = dep.challenge ?: return
        if (current.pickupVerifying || current.pickupResending) return
        val otp = current.pickupOtp
        if (otp.length != 6) {
            _state.update { it.copy(pickupOtpError = strings().pickupOtpError) }
            return
        }
        _state.update { it.copy(pickupVerifying = true, pickupOtp = "", pickupOtpError = null) }
        try {
            val res = host.call(
                route = AppRoutes.appVerifyCmsDeposition(dep.id),
                responseSerializer = CmsDepositionVerifyResponseSerializer,
                jsonBody = AppJson.encodeToString(
                    AppVerifyCmsDepositionRequest.serializer(),
                    AppVerifyCmsDepositionRequest(
                        challengeId = challenge.challengeId,
                        attemptsLeft = challenge.attemptsLeft,
                        otp = otp,
                    ),
                ),
            )
            when (res) {
                is CmsDepositionVerifyResponse.AcceptedPending -> {
                    _state.update {
                        it.copy(
                            pickupVerifying = false,
                            pickupCheckingPending = true,
                        )
                    }
                    checkPickupDepositionStatus()
                }
                is CmsDepositionVerifyResponse.Confirmed -> {
                    val updated = res.deposition.toDeposition()
                    if (updated.status == AppGetCmsDepositionResponseStatus.SUCCESS) {
                        val receipt = updated.toReceiptModel(host.language.value)
                        confirmPickupRecord(updated.id)
                        resetPickup()
                        _state.update { it.copy(receipt = receipt) }
                        _lastNavEvent.value = CmsNavEvent.OpenReceipt
                    } else {
                        _state.update {
                            it.copy(
                                pickupVerifying = false,
                                pickupDeposition = updated,
                                pickupOtpError = if (updated.reason == "CMS_DEPOSITION_OTP_INVALID") updated.message else null,
                            )
                        }
                        if (updated.status == AppGetCmsDepositionResponseStatus.FAILED) confirmPickupRecord(updated.id)
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = CmsNavEvent.SessionExpired
                return
            }
            val otpErr = error.fieldErrors["otp"]?.firstOrNull()
            if (otpErr != null) {
                _state.update { it.copy(pickupVerifying = false, pickupOtpError = otpErr) }
            } else {
                _state.update {
                    it.copy(
                        pickupVerifying = false,
                        outcomeDialog = CmsOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().cashPickupTitle,
                            message = error.message,
                            requestId = error.requestId,
                        ),
                    )
                }
            }
        }
    }

    suspend fun resendPickupOtp() {
        val current = _state.value
        val dep = current.pickupDeposition ?: return
        val challenge = dep.challenge ?: return
        if (current.pickupVerifying || current.pickupResending) return
        _state.update { it.copy(pickupResending = true, pickupOtp = "", pickupOtpError = null) }
        try {
            val res = host.call(
                route = AppRoutes.appResendCmsDepositionOtp(dep.id),
                responseSerializer = AppResendCmsDepositionOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppResendCmsDepositionOtpRequest.serializer(),
                    AppResendCmsDepositionOtpRequest(challengeId = challenge.challengeId),
                ),
            )
            _state.update {
                it.copy(
                    pickupResending = false,
                    pickupDeposition = res.toDeposition(),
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
                    pickupResending = false,
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cashPickupTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun checkPickupDepositionStatus() {
        val dep = _state.value.pickupDeposition ?: return
        _state.update { it.copy(pickupCheckingPending = true) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetCmsDeposition(dep.id),
                responseSerializer = AppGetCmsDepositionResponse.serializer(),
            )
            val record = pickupRecord
            if (latest.status == AppGetCmsDepositionResponseStatus.SUCCESS) {
                val receipt = latest.toReceiptModel(host.language.value)
                resetPickup()
                _state.update { it.copy(receipt = receipt) }
                clearFinishedRecord(record)
                _lastNavEvent.value = CmsNavEvent.OpenReceipt
            } else {
                _state.update {
                    it.copy(
                        pickupCheckingPending = false,
                        pickupDeposition = latest,
                    )
                }
                if (latest.status == AppGetCmsDepositionResponseStatus.FAILED) {
                    pickupRecord = null
                    clearFinishedRecord(record)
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
                    pickupCheckingPending = false,
                    outcomeDialog = CmsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cashPickupTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    /** The OTP answer ended the deposition: confirm it by ID before forgetting the saved record. */
    private suspend fun confirmPickupRecord(depositionId: String) {
        val record = pickupRecord ?: return
        val latest = try {
            host.call(
                route = AppRoutes.appGetCmsDeposition(depositionId),
                responseSerializer = AppGetCmsDepositionResponse.serializer(),
            )
        } catch (_: AgentCallException) {
            return
        }
        if (latest.status != AppGetCmsDepositionResponseStatus.PENDING) {
            pickupRecord = null
            host.money.clearAfterFinalStatus(record)
        }
    }
}

/** The saved body has no TPIN; a blank one lets it decode. The sheet supplies the real one. */
private fun String.withBlankTpin(): String = JsonObject(
    AppJson.parseToJsonElement(this).jsonObject + ("tpin" to JsonPrimitive("")),
).toString()
