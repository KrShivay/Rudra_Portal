package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCreatePgCreditRequestResponse
import com.application.rdagent.common.api.generated.AppCreatePgCreditRequestResponseState
import com.application.rdagent.common.api.generated.AppCreatePgTopUpRequest
import com.application.rdagent.common.api.generated.AppCreatePgTopUpResponse
import com.application.rdagent.common.api.generated.AppCreatePgTopUpResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponse
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseAccount
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseMode
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseReason
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseReasonCode
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseState
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponse
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgWalletResponse
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponse
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.upload
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
private data class PgSlipUploadResponse(val slipId: String)

class PgTopUpCreditViewModel(
    private val host: AgentHost,
    private val onWalletBalanceUpdated: (Long) -> Unit = {},
) {
    /** Idempotency keys of requests that were still pending, by their ID. */
    private val pendingKeys = mutableMapOf<String, String>()

    private fun clearFinishedRecord(id: String) {
        val key = pendingKeys.remove(id) ?: return
        host.money.pendingRecords("pg").firstOrNull { it.idempotencyKey == key }
            ?.let { host.money.clearAfterFinalStatus(it) }
    }

    /** Shows a resumed top-up; a pending one opens the same hosted page again. */
    suspend fun adoptResumedTopUp(
        response: AppCreatePgTopUpResponse,
        requestId: String?,
        idempotencyKey: String,
        pending: Boolean,
    ) {
        if (pending) pendingKeys[response.id] = idempotencyKey
        applyTopUpResponse(if (pending) response else response.copy(redirectUrl = null), requestId)
    }

    fun adoptResumedCredit(response: AppCreatePgCreditRequestResponse, idempotencyKey: String, pending: Boolean) {
        if (pending) pendingKeys[response.id] = idempotencyKey
        applyCreditResponse(response)
    }

    private val _addFundsState = MutableStateFlow(PgAddFundsUiState())
    val addFundsState: StateFlow<PgAddFundsUiState> = _addFundsState.asStateFlow()

    private val _creditState = MutableStateFlow(PgCreditUiState())
    val creditState: StateFlow<PgCreditUiState> = _creditState.asStateFlow()

    private val _navEvent = MutableStateFlow<PgTransferNavEvent?>(null)
    val navEvent: StateFlow<PgTransferNavEvent?> = _navEvent.asStateFlow()

    fun consumeNavEvent() {
        _navEvent.value = null
    }

    fun dismissAddFundsOutcome() = _addFundsState.update { it.copy(outcomeDialog = null) }
    fun dismissCreditOutcome() = _creditState.update { it.copy(outcomeDialog = null) }

    // --- Add Funds ---
    suspend fun loadAddFundsInitial() {
        _addFundsState.update { it.copy(loadingInitial = true) }
        try {
            val config = host.call(
                route = AppRoutes.appGetPgTransferConfig(),
                responseSerializer = AppGetPgTransferConfigResponse.serializer(),
            )
            val wallet = runCatching {
                host.call(
                    route = AppRoutes.appGetPgWallet(),
                    responseSerializer = AppGetPgWalletResponse.serializer(),
                )
            }.getOrNull()
            wallet?.let { onWalletBalanceUpdated(it.balance) }
            _addFundsState.update {
                it.copy(
                    transferConfig = config,
                    walletBalancePaise = wallet?.balance ?: it.walletBalancePaise,
                    loadingInitial = false,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _addFundsState.update { it.copy(loadingInitial = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _addFundsState.update {
                it.copy(
                    loadingInitial = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, PgStrings.en.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun updateAddFundsAmount(v: String) = _addFundsState.update {
        it.copy(
            amountInput = v,
            idempotencyKey = null,
            fieldErrors = it.fieldErrors.copy(amount = null),
        )
    }

    fun resetAddFunds() = _addFundsState.update {
        it.copy(
            amountInput = "",
            idempotencyKey = null,
            activeTopUpId = null,
            activeTopUpRequestId = null,
            hostedUrl = null,
            topUpStatus = null,
            fieldErrors = PgAddFundsFieldErrors(),
        )
    }

    suspend fun startTopUp(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _addFundsState.value
        val cfg = s.transferConfig?.topUp
        val amountPaise = PgValidation.parseRupeesToPaise(s.amountInput)
        val minAmt = cfg?.minAmount ?: 0L
        val maxAmt = cfg?.maxAmount ?: Long.MAX_VALUE
        val step = cfg?.step ?: 100L
        if (amountPaise == null || amountPaise < minAmt || amountPaise > maxAmt || (step > 0L && amountPaise % step != 0L)) {
            _addFundsState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(amount = strings.amountInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }

        val idempKey = s.idempotencyKey ?: UUID.randomUUID().toString()
        _addFundsState.update { it.copy(submitting = true, idempotencyKey = idempKey) }
        val action = MoneyAction(
            serviceId = "pg",
            route = AppRoutes.appCreatePgTopUp(),
            title = tStrings.addFundsTitle,
            amountPaise = amountPaise,
            buildBody = { tpin -> PgTransferBuilders.buildCreateTopUpRequest(amountPaise, tpin) },
            serializer = AppCreatePgTopUpRequest.serializer(),
            responseSerializer = AppCreatePgTopUpResponse.serializer(),
            stateOf = { res ->
                when {
                    !res.redirectUrl.isNullOrBlank() -> TxnState.SUCCESS
                    res.status == AppCreatePgTopUpResponseStatus.SUCCESS -> TxnState.SUCCESS
                    res.status == AppCreatePgTopUpResponseStatus.PENDING -> TxnState.PENDING
                    else -> TxnState.FAILED
                }
            },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action, idempKey)) {
            is MoneyOutcome.Success -> applyTopUpResponse(outcome.response, outcome.requestId)
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    pendingKeys[res.id] = idempKey
                    applyTopUpResponse(res, outcome.requestId)
                } else {
                    _addFundsState.update {
                        it.copy(
                            submitting = false,
                            idempotencyKey = null,
                            amountInput = "",
                            outcomeDialog = PgOutcomeDialogState(
                                ReceiptStatus.PENDING,
                                strings.paymentPendingTitle,
                                outcome.message ?: strings.paymentPendingTitle,
                                outcome.requestId,
                            ),
                        )
                    }
                }
            }
            is MoneyOutcome.Failed -> {
                val mapped = PgTransferValidation.mapAddFundsFieldErrors(outcome.fieldErrors)
                val keepKey = outcome.code in KEEP_IDEMPOTENCY_CODES || outcome.code.startsWith("HTTP_5")
                _addFundsState.update {
                    it.copy(
                        submitting = false,
                        idempotencyKey = if (keepKey) idempKey else UUID.randomUUID().toString(),
                        fieldErrors = it.fieldErrors.copy(amount = mapped.amount),
                        validationErrorTick = if (mapped.amount != null) it.validationErrorTick + 1 else it.validationErrorTick,
                        outcomeDialog = if (mapped.amount == null) {
                            PgOutcomeDialogState(
                                ReceiptStatus.FAILED,
                                strings.paymentFailedTitle,
                                outcome.message ?: strings.paymentFailedTitle,
                                outcome.requestId,
                            )
                        } else null,
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _addFundsState.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _addFundsState.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _navEvent.value = PgTransferNavEvent.SessionExpired
            }
        }
    }

    private suspend fun applyTopUpResponse(res: AppCreatePgTopUpResponse, reqId: String?) {
        _addFundsState.update {
            it.copy(
                submitting = false,
                idempotencyKey = null,
                activeTopUpId = res.id,
                activeTopUpRequestId = reqId,
                hostedUrl = res.redirectUrl,
                topUpStatus = AppGetPgTopUpResponse(
                    id = res.id,
                    amount = res.amount,
                    status = when (res.status) {
                        AppCreatePgTopUpResponseStatus.PENDING -> AppGetPgTopUpResponseStatus.PENDING
                        AppCreatePgTopUpResponseStatus.SUCCESS -> AppGetPgTopUpResponseStatus.SUCCESS
                        AppCreatePgTopUpResponseStatus.FAILED -> AppGetPgTopUpResponseStatus.FAILED
                        AppCreatePgTopUpResponseStatus.EXPIRED -> AppGetPgTopUpResponseStatus.EXPIRED
                    },
                    redirectUrl = res.redirectUrl,
                    expiresAt = res.expiresAt,
                    createdAt = res.createdAt,
                    completedAt = res.completedAt,
                    message = res.message,
                ),
            )
        }
        val url = res.redirectUrl
        if (!url.isNullOrBlank()) {
            _navEvent.value = PgTransferNavEvent.OpenTopUpHosted(url)
        } else {
            refreshTopUpStatus(res.id)
        }
    }

    suspend fun onTopUpReturn(topUpId: String?) {
        val id = topUpId ?: _addFundsState.value.activeTopUpId ?: return
        _addFundsState.update { it.copy(activeTopUpId = id, hostedUrl = null) }
        refreshTopUpStatus(id)
    }

    fun onTopUpHostedRejected(message: String, strings: PgMessageSet = PgStrings.en) {
        _addFundsState.update {
            it.copy(
                hostedUrl = null,
                outcomeDialog = PgOutcomeDialogState(
                    status = ReceiptStatus.FAILED,
                    title = strings.blockedUrlTitle,
                    message = message,
                    requestId = it.activeTopUpRequestId,
                ),
            )
        }
    }

    suspend fun refreshTopUpStatus(topUpId: String? = _addFundsState.value.activeTopUpId) {
        val id = topUpId ?: return
        _addFundsState.update { it.copy(pollingStatus = true) }
        try {
            val status = host.call(
                route = AppRoutes.appGetPgTopUp(id),
                responseSerializer = AppGetPgTopUpResponse.serializer(),
            )
            _addFundsState.update { it.copy(topUpStatus = status, pollingStatus = false) }
            if (status.status != AppGetPgTopUpResponseStatus.PENDING) clearFinishedRecord(id)
            if (status.status == AppGetPgTopUpResponseStatus.SUCCESS) {
                runCatching {
                    val wallet = host.call(
                        route = AppRoutes.appGetPgWallet(),
                        responseSerializer = AppGetPgWalletResponse.serializer(),
                    )
                    onWalletBalanceUpdated(wallet.balance)
                    _addFundsState.update { it.copy(walletBalancePaise = wallet.balance) }
                }
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _addFundsState.update {
                it.copy(
                    pollingStatus = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, PgStrings.en.paymentFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    // --- PG Credit Request ---
    suspend fun loadCreditAccounts() {
        _creditState.update { it.copy(loadingAccounts = true) }
        try {
            val res = host.call(
                route = AppRoutes.appListPgCreditAccounts(),
                responseSerializer = AppListPgCreditAccountsResponse.serializer(),
            )
            _creditState.update { cur ->
                val defaultAcct = cur.selectedAccountId?.let { id -> res.accounts.firstOrNull { it.id == id } } ?: res.accounts.firstOrNull()
                val defaultMode = cur.selectedMode?.takeIf { m -> defaultAcct?.modes?.contains(m) == true } ?: defaultAcct?.modes?.firstOrNull()
                cur.copy(
                    loadingAccounts = false,
                    accounts = res.accounts,
                    limits = res.limits,
                    selectedAccountId = defaultAcct?.id,
                    selectedMode = defaultMode,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _creditState.update { it.copy(loadingAccounts = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _creditState.update {
                it.copy(
                    loadingAccounts = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, PgStrings.en.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun selectCreditAccount(accountId: String) {
        _creditState.update { cur ->
            val acct = cur.accounts.firstOrNull { it.id == accountId }
            val nextMode = cur.selectedMode?.takeIf { m -> acct?.modes?.contains(m) == true } ?: acct?.modes?.firstOrNull()
            cur.copy(
                selectedAccountId = accountId,
                selectedMode = nextMode,
                fieldErrors = cur.fieldErrors.copy(accountId = null, mode = null),
            )
        }
    }

    fun selectCreditMode(mode: AppListPgCreditAccountsResponseAccountsItemModesItem) {
        _creditState.update {
            it.copy(selectedMode = mode, fieldErrors = it.fieldErrors.copy(mode = null))
        }
    }

    fun updateCreditAmount(v: String) = _creditState.update {
        it.copy(amountInput = v, idempotencyKey = null, fieldErrors = it.fieldErrors.copy(amount = null))
    }

    fun updateCreditDepositDate(v: String) = _creditState.update {
        it.copy(depositDateInput = v.take(10), fieldErrors = it.fieldErrors.copy(depositDate = null))
    }

    fun updateCreditUtr(v: String) = _creditState.update {
        it.copy(utrInput = v.take(35), fieldErrors = it.fieldErrors.copy(utr = null))
    }

    fun updateCreditBranchName(v: String) = _creditState.update {
        it.copy(branchNameInput = v.take(60), fieldErrors = it.fieldErrors.copy(branchName = null))
    }

    fun updateCreditBranchCode(v: String) = _creditState.update {
        it.copy(branchCodeInput = v.take(15), fieldErrors = it.fieldErrors.copy(branchCode = null))
    }

    fun updateCreditRemarks(v: String) = _creditState.update {
        it.copy(remarksInput = v.take(140), fieldErrors = it.fieldErrors.copy(remarks = null))
    }

    fun onSlipPicked(bytes: ByteArray, contentType: String, fileName: String, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val err = PgTransferValidation.validateSlip(bytes, contentType, tStrings)
        if (err != null) {
            _creditState.update {
                it.copy(
                    slip = null,
                    fieldErrors = it.fieldErrors.copy(slip = err),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _creditState.update {
            it.copy(
                slip = PgSlipDraft(bytes = bytes, contentType = contentType.lowercase(), fileName = fileName),
                fieldErrors = it.fieldErrors.copy(slip = null),
            )
        }
    }

    fun clearSlip() = _creditState.update {
        it.copy(slip = null, fieldErrors = it.fieldErrors.copy(slip = null))
    }

    suspend fun submitCreditRequest(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _creditState.value
        val accountErr = if (s.selectedAccountId.isNullOrBlank()) strings.accountRequired else null
        val modeErr = if (s.selectedMode == null) tStrings.modeRequired else null
        val amountPaise = PgValidation.parseRupeesToPaise(s.amountInput)
        val minAmt = s.limits?.minAmount ?: 0L
        val maxAmt = s.limits?.maxAmount ?: Long.MAX_VALUE
        val amtErr = if (amountPaise == null || amountPaise < minAmt || amountPaise > maxAmt) strings.amountInvalid else null
        val dateErr = if (!PgValidation.validDate(s.depositDateInput)) tStrings.depositDateLabel else null
        val utrErr = if (!PgTransferValidation.validUtr(s.utrInput)) tStrings.utrRequired else null
        val branchNameErr = if (!PgTransferValidation.validBranchName(s.branchNameInput)) tStrings.branchNameRequired else null
        val branchCodeErr = if (!PgTransferValidation.validBranchCode(s.branchCodeInput)) tStrings.branchCodeRequired else null
        val slipErr = if (s.slip == null) tStrings.slipRequired else PgTransferValidation.validateSlip(s.slip.bytes, s.slip.contentType, tStrings)

        if (listOfNotNull(accountErr, modeErr, amtErr, dateErr, utrErr, branchNameErr, branchCodeErr, slipErr).isNotEmpty()) {
            _creditState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(
                        accountId = accountErr,
                        mode = modeErr,
                        amount = amtErr,
                        depositDate = dateErr,
                        utr = utrErr,
                        branchName = branchNameErr,
                        branchCode = branchCodeErr,
                        slip = slipErr,
                    ),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }

        val idempKey = s.idempotencyKey ?: UUID.randomUUID().toString()
        _creditState.update { it.copy(submitting = true, idempotencyKey = idempKey) }

        var slipId = s.slip?.slipId
        val draft = s.slip
        if (draft != null && slipId == null) {
            try {
                val uploaded = host.upload(
                    route = AppRoutes.appUploadPgCreditSlip(),
                    bytes = draft.bytes,
                    contentType = draft.contentType,
                    responseSerializer = PgSlipUploadResponse.serializer(),
                )
                slipId = uploaded.slipId
                _creditState.update { it.copy(slip = it.slip?.copy(slipId = slipId)) }
            } catch (error: AgentCallException) {
                if (handleSessionExpired(error)) return
                val mapped = PgTransferValidation.mapCreditFieldErrors(error.fieldErrors)
                _creditState.update {
                    it.copy(
                        submitting = false,
                        fieldErrors = it.fieldErrors.copy(slip = mapped.slip ?: error.message),
                        validationErrorTick = it.validationErrorTick + 1,
                    )
                }
                return
            }
        }

        val action = MoneyAction(
            serviceId = "pg",
            route = AppRoutes.appCreatePgCreditRequest(),
            title = tStrings.pgCreditTitle,
            amountPaise = amountPaise!!,
            buildBody = { tpin ->
                PgTransferBuilders.buildCreatePgCreditRequestJson(
                    accountId = s.selectedAccountId!!,
                    mode = s.selectedMode!!,
                    amountPaise = amountPaise,
                    depositDate = s.depositDateInput,
                    utr = s.utrInput,
                    branchName = s.branchNameInput,
                    branchCode = s.branchCodeInput,
                    remarks = s.remarksInput,
                    slipId = slipId,
                    tpin = tpin,
                )
            },
            serializer = JsonElement.serializer(),
            responseSerializer = AppCreatePgCreditRequestResponse.serializer(),
            stateOf = { res ->
                when (res.state) {
                    AppCreatePgCreditRequestResponseState.SUCCESS -> TxnState.SUCCESS
                    AppCreatePgCreditRequestResponseState.PENDING -> TxnState.PENDING
                    AppCreatePgCreditRequestResponseState.FAILED -> TxnState.FAILED
                }
            },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action, idempKey)) {
            is MoneyOutcome.Success -> applyCreditResponse(outcome.response)
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    pendingKeys[res.id] = idempKey
                    applyCreditResponse(res)
                } else {
                    _creditState.update {
                        it.copy(
                            submitting = false,
                            idempotencyKey = null,
                            amountInput = "",
                            utrInput = "",
                            slip = null,
                            outcomeDialog = PgOutcomeDialogState(
                                ReceiptStatus.PENDING,
                                strings.paymentPendingTitle,
                                outcome.message ?: strings.paymentPendingTitle,
                                outcome.requestId,
                            ),
                        )
                    }
                }
            }
            is MoneyOutcome.Failed -> {
                val mapped = PgTransferValidation.mapCreditFieldErrors(outcome.fieldErrors)
                val hasField = listOfNotNull(
                    mapped.accountId, mapped.mode, mapped.amount, mapped.depositDate,
                    mapped.utr, mapped.branchName, mapped.branchCode, mapped.remarks, mapped.slip,
                ).isNotEmpty()
                val keepKey = outcome.code in KEEP_IDEMPOTENCY_CODES || outcome.code.startsWith("HTTP_5")
                _creditState.update {
                    it.copy(
                        submitting = false,
                        idempotencyKey = if (keepKey) idempKey else UUID.randomUUID().toString(),
                        fieldErrors = mapped,
                        validationErrorTick = if (hasField) it.validationErrorTick + 1 else it.validationErrorTick,
                        outcomeDialog = if (!hasField) {
                            PgOutcomeDialogState(
                                ReceiptStatus.FAILED,
                                strings.paymentFailedTitle,
                                outcome.message ?: strings.paymentFailedTitle,
                                outcome.requestId,
                            )
                        } else null,
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _creditState.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _creditState.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _navEvent.value = PgTransferNavEvent.SessionExpired
            }
        }
    }

    private fun applyCreditResponse(res: AppCreatePgCreditRequestResponse) {
        _creditState.update {
            it.copy(
                submitting = false,
                idempotencyKey = null,
                activeRequest = res.toGetResponse(),
                slip = null,
                utrInput = "",
                amountInput = "",
                remarksInput = "",
            )
        }
    }

    suspend fun refreshCreditRequestStatus(id: String? = _creditState.value.activeRequest?.id) {
        val targetId = id ?: return
        _creditState.update { it.copy(loadingStatus = true) }
        try {
            val res = host.call(
                route = AppRoutes.appGetPgCreditRequest(targetId),
                responseSerializer = AppGetPgCreditRequestResponse.serializer(),
            )
            _creditState.update { it.copy(activeRequest = res, loadingStatus = false) }
            if (!res.state.name.equals("pending", ignoreCase = true)) clearFinishedRecord(targetId)
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _creditState.update { it.copy(loadingStatus = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _creditState.update {
                it.copy(
                    loadingStatus = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, PgStrings.en.reportFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    suspend fun openCreditRequestDetails(id: String, strings: PgMessageSet = PgStrings.en) {
        _creditState.update { it.copy(loadingStatus = true) }
        try {
            val res = host.call(
                route = AppRoutes.appGetPgCreditRequest(id),
                responseSerializer = AppGetPgCreditRequestResponse.serializer(),
            )
            _creditState.update { it.copy(activeRequest = res, loadingStatus = false) }
            _navEvent.value = PgTransferNavEvent.OpenCreditStatus
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _creditState.update { it.copy(loadingStatus = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _creditState.update {
                it.copy(
                    loadingStatus = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.reportFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun clearActiveCreditRequest() {
        _creditState.update { it.copy(activeRequest = null) }
    }

    private fun handleSessionExpired(error: AgentCallException): Boolean {
        if (!error.isSessionExpired) return false
        host.navigator.sessionExpired()
        _navEvent.value = PgTransferNavEvent.SessionExpired
        return true
    }
}

private fun AppCreatePgCreditRequestResponse.toGetResponse(): AppGetPgCreditRequestResponse =
    AppGetPgCreditRequestResponse(
        id = id,
        account = AppGetPgCreditRequestResponseAccount(
            bankName = account.bankName,
            accountLast4 = account.accountLast4,
        ),
        mode = AppGetPgCreditRequestResponseMode.valueOf(mode.name),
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
        state = AppGetPgCreditRequestResponseState.valueOf(state.name),
        reason = reason?.let {
            AppGetPgCreditRequestResponseReason(
                code = AppGetPgCreditRequestResponseReasonCode.valueOf(it.code.name),
            )
        },
        createdAt = createdAt,
        updatedAt = updatedAt,
        decidedAt = null,
        message = message,
    )
