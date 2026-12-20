package com.application.rdagent.recharge

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppGetDthCustomerInfoRequest
import com.application.rdagent.common.api.generated.AppGetDthCustomerInfoResponse
import com.application.rdagent.common.api.generated.AppGetRechargeSuggestionsResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListOttPlansResponse
import com.application.rdagent.common.api.generated.AppListRechargeCirclesResponse
import com.application.rdagent.common.api.generated.AppListRechargeCirclesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponse
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargePlansResponse
import com.application.rdagent.common.api.generated.AppListRechargePlansResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupRechargeNumberRequest
import com.application.rdagent.common.api.generated.AppLookupRechargeNumberResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

data class RechargeOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
    val transactionId: String? = null,
)

data class RechargePendingState(
    val transactionId: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
)

data class RechargeUiState(
    val kind: RechargeKind = RechargeKind.PREPAID,
    val number: String = "",
    val operatorCode: String = "",
    val circleCode: String = "",
    val email: String = "",
    val amountInput: String = "",
    val selectedPlan: AppListRechargePlansResponseItemsItem? = null,
    val operators: List<AppListRechargeOperatorsResponseItemsItem> = emptyList(),
    val circles: List<AppListRechargeCirclesResponseItemsItem> = emptyList(),
    val loadingCatalogue: Boolean = false,
    val catalogueError: String? = null,
    val lookingUp: Boolean = false,
    val lookupCompletedForNumber: String? = null,
    val operatorManuallySelected: Boolean = false,
    val circleManuallySelected: Boolean = false,
    val suggestions: AppGetRechargeSuggestionsResponse? = null,
    val dthCustomerInfo: AppGetDthCustomerInfoResponse? = null,
    val dthInfoLoading: Boolean = false,
    val dthInfoError: String? = null,
    val plans: List<AppListRechargePlansResponseItemsItem> = emptyList(),
    val plansLoading: Boolean = false,
    val plansError: String? = null,
    val selectedPlanCategory: String = "",
    val planSearchQuery: String = "",
    val fieldErrors: RechargeFieldErrors = RechargeFieldErrors(),
    val validationErrorTick: Int = 0,
    val prepared: PreparedRecharge? = null,
    val submitting: Boolean = false,
    val outcomeDialog: RechargeOutcomeDialogState? = null,
    val pending: RechargePendingState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
) {
    val selectedOperator: AppListRechargeOperatorsResponseItemsItem?
        get() = operators.firstOrNull { it.code == operatorCode }

    val selectedCircle: AppListRechargeCirclesResponseItemsItem?
        get() = circles.firstOrNull { it.code == circleCode }

    val planCategories: List<String>
        get() = plans.map { it.category }.distinct()

    val filteredPlans: List<AppListRechargePlansResponseItemsItem>
        get() {
            val q = planSearchQuery.trim().lowercase()
            return plans.filter { plan ->
                val catOk = selectedPlanCategory.isEmpty() || plan.category == selectedPlanCategory
                val queryOk = q.isEmpty() ||
                    "${plan.amount / 100} ${plan.description} ${plan.validity} ${RechargeValidation.planCategoryLabel(plan.category)}"
                        .lowercase()
                        .contains(q)
                catOk && queryOk
            }
        }
}

sealed interface RechargeNavEvent {
    data class OpenReceipt(val transactionId: String) : RechargeNavEvent
    data object OpenPending : RechargeNavEvent
    data object BackToHome : RechargeNavEvent
    data object SessionExpired : RechargeNavEvent
}

class RechargeViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
) {
    private val _state = MutableStateFlow(RechargeUiState())
    val state: StateFlow<RechargeUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<RechargeNavEvent?>(null)
    val lastNavEvent: StateFlow<RechargeNavEvent?> = _lastNavEvent.asStateFlow()

    private var lastPrepared: PreparedRecharge? = null
    private var lastPendingAction: MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse>? = null

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "recharge" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    fun dismissAvailablePendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    suspend fun loadCatalogue(kind: RechargeKind = _state.value.kind) {
        _state.update { it.copy(loadingCatalogue = true, catalogueError = null) }
        try {
            val opPath = "${AppRoutes.appListRechargeOperators().path}?${encodeQuery("kind" to kind.apiValue)}"
            val ops = host.call(
                route = AppRoutes.appListRechargeOperators(),
                responseSerializer = AppListRechargeOperatorsResponse.serializer(),
                pathOverride = opPath,
            ).items
            val circles = if (kind == RechargeKind.PREPAID) {
                host.call(
                    route = AppRoutes.appListRechargeCircles(),
                    responseSerializer = AppListRechargeCirclesResponse.serializer(),
                ).items
            } else {
                emptyList()
            }
            _state.update {
                val validOp = if (ops.any { o -> o.code == it.operatorCode }) it.operatorCode else ""
                val validCircle = if (kind == RechargeKind.PREPAID && circles.any { c -> c.code == it.circleCode }) {
                    it.circleCode
                } else {
                    ""
                }
                it.copy(
                    kind = kind,
                    operators = ops,
                    circles = circles,
                    operatorCode = validOp,
                    circleCode = validCircle,
                    loadingCatalogue = false,
                    catalogueError = null,
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(loadingCatalogue = false, catalogueError = error.message) }
        }
    }

    suspend fun selectKind(kind: RechargeKind) {
        if (_state.value.kind == kind) return
        _state.update {
            it.copy(
                kind = kind,
                number = "",
                operatorCode = "",
                circleCode = "",
                email = "",
                amountInput = "",
                selectedPlan = null,
                suggestions = null,
                dthCustomerInfo = null,
                dthInfoLoading = false,
                dthInfoError = null,
                plans = emptyList(),
                lookupCompletedForNumber = null,
                operatorManuallySelected = false,
                circleManuallySelected = false,
                fieldErrors = RechargeFieldErrors(),
                prepared = null,
            )
        }
        loadCatalogue(kind)
    }

    fun updateNumber(value: String) {
        val kind = _state.value.kind
        val maxLen = if (kind == RechargeKind.DTH) 16 else 10
        val sanitized = if (kind == RechargeKind.DTH) {
            value.filter { it.isLetterOrDigit() }.take(maxLen)
        } else {
            value.filter { it.isDigit() }.take(maxLen)
        }
        _state.update {
            it.copy(
                number = sanitized,
                selectedPlan = null,
                amountInput = if (kind == RechargeKind.PREPAID || kind == RechargeKind.OTT) "" else it.amountInput,
                lookupCompletedForNumber = if (sanitized == it.lookupCompletedForNumber) it.lookupCompletedForNumber else null,
                suggestions = if (sanitized == it.number) it.suggestions else null,
                dthCustomerInfo = if (sanitized == it.number) it.dthCustomerInfo else null,
                dthInfoError = if (sanitized == it.number) it.dthInfoError else null,
                fieldErrors = it.fieldErrors.copy(number = null),
            )
        }
    }

    fun selectOperator(code: String) {
        _state.update {
            val planOnly = it.kind == RechargeKind.PREPAID || it.kind == RechargeKind.OTT
            it.copy(
                operatorCode = code,
                operatorManuallySelected = true,
                selectedPlan = null,
                amountInput = if (planOnly) "" else it.amountInput,
                plans = emptyList(),
                dthCustomerInfo = null,
                dthInfoError = null,
                fieldErrors = it.fieldErrors.copy(operatorCode = null),
            )
        }
    }

    fun selectCircle(code: String) {
        _state.update {
            it.copy(
                circleCode = code,
                circleManuallySelected = true,
                selectedPlan = null,
                amountInput = if (it.kind == RechargeKind.PREPAID) "" else it.amountInput,
                plans = emptyList(),
                fieldErrors = it.fieldErrors.copy(circleCode = null),
            )
        }
    }

    fun updateEmail(value: String) {
        _state.update {
            it.copy(
                email = value.take(100),
                fieldErrors = it.fieldErrors.copy(email = null),
            )
        }
    }

    fun updateAmount(value: String) {
        val kind = _state.value.kind
        if (kind == RechargeKind.PREPAID || kind == RechargeKind.OTT) return
        _state.update {
            it.copy(
                amountInput = value,
                selectedPlan = null,
                fieldErrors = it.fieldErrors.copy(amount = null),
            )
        }
    }

    fun applySuggestedAmount(amountPaise: Long) {
        val current = _state.value
        if (current.kind == RechargeKind.OTT) return
        if (current.kind == RechargeKind.PREPAID) {
            val match = current.plans.firstOrNull { it.amount == amountPaise } ?: return
            pickPlan(match)
            return
        }
        _state.update {
            it.copy(
                amountInput = RechargeValidation.formatPaiseAsInput(amountPaise),
                selectedPlan = null,
                fieldErrors = it.fieldErrors.copy(amount = null),
            )
        }
    }

    suspend fun lookupNumber(number: String = _state.value.number) {
        val current = _state.value
        if (current.kind == RechargeKind.OTT) return
        if (current.kind == RechargeKind.DTH) {
            if (RechargeValidation.DTH_REGEX.matches(number)) {
                loadSuggestions(number, current.operatorCode.ifBlank { null }, null)
            }
            return
        }
        if (!RechargeValidation.MOBILE_REGEX.matches(number)) return
        if (current.lookupCompletedForNumber == number) return

        _state.update { it.copy(lookingUp = true) }
        try {
            val req = AppJson.encodeToString(AppLookupRechargeNumberRequest(number = number))
            val result = host.call(
                route = AppRoutes.appLookupRechargeNumber(),
                responseSerializer = AppLookupRechargeNumberResponse.serializer(),
                jsonBody = req,
            )
            var resolvedOp = current.operatorCode
            var resolvedCircle = current.circleCode
            _state.update { s ->
                if (s.number != number) return@update s.copy(lookingUp = false)
                val opCode = if (!s.operatorManuallySelected && s.operators.any { it.code == result.operatorCode }) {
                    result.operatorCode
                } else {
                    s.operatorCode
                }
                val circleCode = if (
                    s.kind == RechargeKind.PREPAID &&
                    !s.circleManuallySelected &&
                    s.circles.any { it.code == result.circleCode }
                ) {
                    result.circleCode
                } else {
                    s.circleCode
                }
                resolvedOp = opCode
                resolvedCircle = circleCode
                s.copy(
                    operatorCode = opCode,
                    circleCode = circleCode,
                    lookingUp = false,
                    lookupCompletedForNumber = number,
                    fieldErrors = s.fieldErrors.copy(
                        operatorCode = if (opCode.isNotBlank()) null else s.fieldErrors.operatorCode,
                        circleCode = if (circleCode.isNotBlank()) null else s.fieldErrors.circleCode,
                    ),
                )
            }
            loadSuggestions(
                number = number,
                operatorCode = resolvedOp.ifBlank { null },
                circleCode = if (_state.value.kind == RechargeKind.PREPAID) resolvedCircle.ifBlank { null } else null,
            )
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(lookingUp = false, lookupCompletedForNumber = number) }
        }
    }

    suspend fun loadSuggestions(number: String, operatorCode: String?, circleCode: String?) {
        val query = encodeQuery(
            "number" to number,
            "operatorCode" to operatorCode,
            "circleCode" to circleCode,
        )
        try {
            val data = host.call(
                route = AppRoutes.appGetRechargeSuggestions(),
                responseSerializer = AppGetRechargeSuggestionsResponse.serializer(),
                pathOverride = "${AppRoutes.appGetRechargeSuggestions().path}?$query",
            )
            _state.update {
                if (it.number == number) it.copy(suggestions = data) else it
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
            }
        }
    }

    suspend fun fetchDthCustomerInfo(strings: RechargeMessageSet = RechargeStrings.en) {
        val current = _state.value
        if (current.kind != RechargeKind.DTH) return
        val numberErr = if (!RechargeValidation.DTH_REGEX.matches(current.number.trim())) strings.dthInvalid else null
        val opErr = if (current.operatorCode.isBlank()) strings.operatorRequired else null
        if (numberErr != null || opErr != null) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(number = numberErr, operatorCode = opErr),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(dthInfoLoading = true, dthInfoError = null) }
        try {
            val req = AppJson.encodeToString(
                AppGetDthCustomerInfoRequest(
                    operatorCode = current.operatorCode,
                    number = current.number.trim(),
                ),
            )
            val info = host.call(
                route = AppRoutes.appGetDthCustomerInfo(),
                responseSerializer = AppGetDthCustomerInfoResponse.serializer(),
                jsonBody = req,
            )
            _state.update {
                if (it.number.trim() == info.number && it.operatorCode == info.operatorCode) {
                    it.copy(dthCustomerInfo = info, dthInfoLoading = false, dthInfoError = null)
                } else {
                    it.copy(dthInfoLoading = false)
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    dthInfoLoading = false,
                    dthCustomerInfo = null,
                    dthInfoError = error.message,
                )
            }
        }
    }

    suspend fun loadPlans() {
        val current = _state.value
        when (current.kind) {
            RechargeKind.PREPAID -> {
                if (current.operatorCode.isBlank() || current.circleCode.isBlank()) return
            }
            RechargeKind.OTT -> {
                if (current.operatorCode.isBlank()) return
            }
            RechargeKind.POSTPAID, RechargeKind.DTH -> return
        }
        _state.update { it.copy(plansLoading = true, plansError = null) }
        try {
            val items = if (current.kind == RechargeKind.OTT) {
                val query = encodeQuery("operatorCode" to current.operatorCode)
                host.call(
                    route = AppRoutes.appListOttPlans(),
                    responseSerializer = AppListOttPlansResponse.serializer(),
                    pathOverride = "${AppRoutes.appListOttPlans().path}?$query",
                ).items.map {
                    AppListRechargePlansResponseItemsItem(
                        id = it.id,
                        category = it.category,
                        amount = it.amount,
                        validity = it.validity,
                        description = it.description,
                    )
                }
            } else {
                val query = encodeQuery(
                    "operatorCode" to current.operatorCode,
                    "circleCode" to current.circleCode,
                )
                host.call(
                    route = AppRoutes.appListRechargePlans(),
                    responseSerializer = AppListRechargePlansResponse.serializer(),
                    pathOverride = "${AppRoutes.appListRechargePlans().path}?$query",
                ).items
            }
            _state.update { it.copy(plans = items, plansLoading = false, plansError = null) }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(plansLoading = false, plansError = error.message) }
        }
    }

    fun selectPlanCategory(category: String) {
        _state.update { it.copy(selectedPlanCategory = category) }
    }

    fun updatePlanSearchQuery(query: String) {
        _state.update { it.copy(planSearchQuery = query) }
    }

    fun pickPlan(plan: AppListRechargePlansResponseItemsItem) {
        _state.update {
            it.copy(
                selectedPlan = plan,
                amountInput = RechargeValidation.formatPaiseAsInput(plan.amount),
                fieldErrors = it.fieldErrors.copy(amount = null),
            )
        }
    }

    fun validateForConfirm(strings: RechargeMessageSet = RechargeStrings.en): Boolean {
        val s = _state.value
        val op = s.selectedOperator
        val (errors, prepared) = RechargeValidation.validate(
            kind = s.kind,
            number = s.number,
            operatorCode = s.operatorCode,
            circleCode = s.circleCode,
            amountInput = s.selectedPlan?.let { RechargeValidation.formatPaiseAsInput(it.amount) } ?: s.amountInput,
            email = s.email,
            planId = s.selectedPlan?.id,
            minAmountPaise = op?.minAmountPaise ?: 1L,
            maxAmountPaise = op?.maxAmountPaise ?: RechargeValidation.MAX_TRANSACTION_PAISE,
            strings = strings,
        )
        _state.update {
            it.copy(
                fieldErrors = errors,
                prepared = prepared,
                validationErrorTick = if (errors.hasErrors) it.validationErrorTick + 1 else it.validationErrorTick,
            )
        }
        lastPrepared = prepared
        return !errors.hasErrors && prepared != null
    }

    suspend fun submitPayment() {
        val prepared = _state.value.prepared ?: lastPrepared ?: return
        if (_state.value.submitting) return

        val action = buildMoneyAction(prepared)
        lastPendingAction = action
        _state.update { it.copy(submitting = true, outcomeDialog = null) }

        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome, null)
    }

    suspend fun resumePending(record: PendingMoneyRecord? = _state.value.pending?.record ?: _state.value.availablePendingRecord) {
        if (record == null) return
        val action = lastPendingAction ?: buildResumeActionFromRecord(record) ?: return
        _state.update {
            it.copy(
                submitting = true,
                pending = (it.pending ?: RechargePendingState(message = "Checking status…", record = record)).copy(
                    checking = true,
                    record = record,
                ),
            )
        }
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome, record)
    }

    suspend fun checkPendingStatusById(transactionId: String) {
        _state.update { it.copy(pending = it.pending?.copy(checking = true)) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetTransaction(transactionId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            when (latest.state) {
                AppGetTransactionResponseState.SUCCESS -> {
                    _state.update { it.copy(pending = null, submitting = false) }
                    host.navigator.openService("dashboard", "dashboard/receipt/${latest.id}")
                    _lastNavEvent.value = RechargeNavEvent.OpenReceipt(latest.id)
                }
                AppGetTransactionResponseState.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = it.pending?.copy(
                                checking = false,
                                message = latest.message ?: "The recharge is still pending.",
                            ),
                        )
                    }
                }
                AppGetTransactionResponseState.FAILED,
                AppGetTransactionResponseState.REVERSED,
                -> {
                    _state.update {
                        it.copy(
                            pending = null,
                            outcomeDialog = RechargeOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = if (latest.state == AppGetTransactionResponseState.REVERSED) {
                                    "Recharge reversed"
                                } else {
                                    "Recharge failed"
                                },
                                message = latest.message ?: "The recharge could not be completed.",
                                transactionId = latest.id,
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    pending = it.pending?.copy(checking = false, message = error.message),
                )
            }
        }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    private fun handleMoneyOutcome(
        outcome: MoneyOutcome<AppCreateTransactionResponse>,
        record: PendingMoneyRecord?,
    ) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                _state.update { it.copy(submitting = false, pending = null, availablePendingRecord = null) }
                host.navigator.openService("dashboard", "dashboard/receipt/${outcome.response.id}")
                _lastNavEvent.value = RechargeNavEvent.OpenReceipt(outcome.response.id)
            }
            is MoneyOutcome.Pending -> {
                val msg = outcome.message
                    ?: "The recharge status is pending. Check status before trying again."
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = RechargePendingState(
                            transactionId = outcome.response?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            checking = false,
                            record = record ?: it.availablePendingRecord,
                        ),
                    )
                }
                _lastNavEvent.value = RechargeNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                val mapped = mapServerFieldErrors(outcome.fieldErrors, outcome.code, outcome.message)
                if (mapped.hasErrors) {
                    _state.update {
                        it.copy(
                            submitting = false,
                            fieldErrors = mapped,
                            validationErrorTick = it.validationErrorTick + 1,
                        )
                    }
                    _lastNavEvent.value = RechargeNavEvent.BackToHome
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            outcomeDialog = RechargeOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = "Recharge failed",
                                message = outcome.message ?: "The recharge could not be completed.",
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
                _lastNavEvent.value = RechargeNavEvent.SessionExpired
            }
        }
    }

    private fun buildMoneyAction(
        prepared: PreparedRecharge,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse> = MoneyAction(
        serviceId = "recharge",
        route = AppRoutes.appCreateTransaction(),
        title = "Confirm recharge",
        amountPaise = prepared.amountPaise,
        buildBody = { tpin ->
            AppCreateTransactionRequest(
                service = AppCreateTransactionRequestService.RECHARGE,
                amount = prepared.amountPaise,
                details = prepared.details,
                tpin = tpin,
            )
        },
        serializer = AppCreateTransactionRequest.serializer(),
        responseSerializer = AppCreateTransactionResponse.serializer(),
        stateOf = { res ->
            when (res.state) {
                AppCreateTransactionResponseState.SUCCESS -> TxnState.SUCCESS
                AppCreateTransactionResponseState.PENDING -> TxnState.PENDING
                AppCreateTransactionResponseState.FAILED,
                AppCreateTransactionResponseState.REVERSED,
                -> TxnState.FAILED
            }
        },
        referenceOf = { it.partnerRef ?: it.id },
        messageOf = { it.message },
        poll = { prev ->
            val latest = host.call(
                route = AppRoutes.appGetTransaction(prev.id),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            prev.copy(
                state = when (latest.state) {
                    AppGetTransactionResponseState.SUCCESS -> AppCreateTransactionResponseState.SUCCESS
                    AppGetTransactionResponseState.PENDING -> AppCreateTransactionResponseState.PENDING
                    AppGetTransactionResponseState.FAILED -> AppCreateTransactionResponseState.FAILED
                    AppGetTransactionResponseState.REVERSED -> AppCreateTransactionResponseState.REVERSED
                },
                partnerRef = latest.partnerRef ?: prev.partnerRef,
                updatedAt = latest.updatedAt,
                completedAt = latest.completedAt,
                reversedAt = latest.reversedAt,
                message = latest.message ?: prev.message,
            )
        },
    )

    private fun mapServerFieldErrors(
        serverErrors: Map<String, List<String>>,
        code: String,
        message: String?,
    ): RechargeFieldErrors {
        val numberErr = (serverErrors["details.number"] ?: serverErrors["number"])?.firstOrNull()
        val opErr = (serverErrors["details.operatorCode"] ?: serverErrors["operatorCode"])?.firstOrNull()
        val circleErr = (serverErrors["details.circleCode"] ?: serverErrors["circleCode"])?.firstOrNull()
        val emailErr = (serverErrors["details.email"] ?: serverErrors["email"])?.firstOrNull()
        val amountErr = serverErrors["amount"]?.firstOrNull()
            ?: if (code == "AMOUNT_NOT_ALLOWED") (message ?: RechargeStrings.en.chooseAnotherAmount) else null
        return RechargeFieldErrors(
            number = numberErr,
            operatorCode = opErr,
            circleCode = circleErr,
            email = emailErr,
            amount = amountErr,
        )
    }

    private fun buildResumeActionFromRecord(
        record: PendingMoneyRecord,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse>? = try {
        val base = AppJson.decodeFromString(AppCreateTransactionRequest.serializer(), record.bodyWithoutTpinJson)
        buildMoneyAction(PreparedRecharge(amountPaise = base.amount, details = base.details as kotlinx.serialization.json.JsonObject))
    } catch (_: Exception) {
        null
    }
}
