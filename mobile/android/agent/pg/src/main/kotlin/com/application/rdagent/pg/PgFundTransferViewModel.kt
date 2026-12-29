package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCreatePgInterTransferRequest
import com.application.rdagent.common.api.generated.AppCreatePgInterTransferResponse
import com.application.rdagent.common.api.generated.AppCreatePgIntraTransferRequest
import com.application.rdagent.common.api.generated.AppCreatePgIntraTransferResponse
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgWalletResponse
import com.application.rdagent.common.api.generated.AppListPgInterAgentsResponse
import com.application.rdagent.common.api.generated.AppLookupPgIntraRecipientResponse
import com.application.rdagent.common.api.generated.AppQuotePgIntraTransferResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSearchPgInterAgentResponse
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

data class PgInterPullPrefill(
    val originalTransferId: String,
    val counterpartyId: String,
    val counterpartyName: String,
    val remainingPaise: Long?,
)

class PgFundTransferViewModel(
    private val host: AgentHost,
    private val onWalletBalanceUpdated: (Long) -> Unit = {},
) {
    private val _intraState = MutableStateFlow(PgIntraFtUiState())
    val intraState: StateFlow<PgIntraFtUiState> = _intraState.asStateFlow()

    private val _interState = MutableStateFlow(PgInterFtUiState())
    val interState: StateFlow<PgInterFtUiState> = _interState.asStateFlow()

    private val _navEvent = MutableStateFlow<PgTransferNavEvent?>(null)
    val navEvent: StateFlow<PgTransferNavEvent?> = _navEvent.asStateFlow()

    fun consumeNavEvent() {
        _navEvent.value = null
    }

    fun dismissIntraOutcome() = _intraState.update { it.copy(outcomeDialog = null) }
    fun dismissInterOutcome() = _interState.update { it.copy(outcomeDialog = null) }

    // --- Intra FT ---
    suspend fun loadIntraInitial() {
        _intraState.update { it.copy(loadingConfig = true) }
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
            _intraState.update {
                it.copy(
                    transferConfig = config,
                    walletBalancePaise = wallet?.balance ?: it.walletBalancePaise,
                    loadingConfig = false,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _intraState.update { it.copy(loadingConfig = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _intraState.update {
                it.copy(
                    loadingConfig = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, PgStrings.en.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    suspend fun refreshIntraWallet() {
        _intraState.update { it.copy(walletLoading = true) }
        try {
            val wallet = host.call(
                route = AppRoutes.appGetPgWallet(),
                responseSerializer = AppGetPgWalletResponse.serializer(),
            )
            onWalletBalanceUpdated(wallet.balance)
            _intraState.update { it.copy(walletBalancePaise = wallet.balance, walletLoading = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _intraState.update { it.copy(walletLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _intraState.update { it.copy(walletLoading = false) }
        }
    }

    fun updateIntraMobile(v: String) = _intraState.update {
        it.copy(
            recipientMobileInput = v.filter { ch -> ch.isDigit() }.take(10),
            fieldErrors = it.fieldErrors.copy(recipientMobile = null),
        )
    }

    fun clearIntraRecipient() = _intraState.update {
        it.copy(
            recipient = null,
            quote = null,
            idempotencyKey = null,
            fieldErrors = PgIntraFieldErrors(),
        )
    }

    fun updateIntraAmount(v: String) = _intraState.update {
        it.copy(
            amountInput = v,
            quote = null,
            idempotencyKey = null,
            fieldErrors = it.fieldErrors.copy(amount = null),
        )
    }

    fun updateIntraCustomCharge(v: String) = _intraState.update {
        it.copy(
            customChargeInput = v,
            quote = null,
            idempotencyKey = null,
            fieldErrors = it.fieldErrors.copy(customCharge = null),
        )
    }

    suspend fun lookupIntraRecipient(strings: PgMessageSet = PgStrings.en) {
        val s = _intraState.value
        if (!PgValidation.validMobile(s.recipientMobileInput)) {
            _intraState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(recipientMobile = strings.mobileInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _intraState.update { it.copy(lookingUpRecipient = true, fieldErrors = it.fieldErrors.copy(recipientMobile = null)) }
        try {
            val recipient = host.call(
                route = AppRoutes.appLookupPgIntraRecipient(),
                responseSerializer = AppLookupPgIntraRecipientResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildLookupIntraRecipientRequest(s.recipientMobileInput),
                ),
            )
            _intraState.update {
                it.copy(
                    lookingUpRecipient = false,
                    recipient = recipient,
                    quote = null,
                    idempotencyKey = null,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapIntraFieldErrors(error.fieldErrors)
            _intraState.update {
                it.copy(
                    lookingUpRecipient = false,
                    fieldErrors = it.fieldErrors.copy(recipientMobile = mapped.recipientMobile ?: error.message),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
        }
    }

    suspend fun quoteIntraTransfer(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _intraState.value
        val recipient = s.recipient ?: run {
            _intraState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(recipientMobile = strings.mobileInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        val amountPaise = PgValidation.parseRupeesToPaise(s.amountInput)
        val minAmt = s.transferConfig?.intra?.minAmount ?: 0L
        val maxAmt = s.transferConfig?.intra?.maxAmount ?: Long.MAX_VALUE
        val amtErr = if (amountPaise == null || amountPaise < minAmt || amountPaise > maxAmt) strings.amountInvalid else null
        val bps = PgTransferValidation.parsePercentToBasisPoints(s.customChargeInput)
        val bpsErr = if (bps == null) tStrings.customChargeInvalid else null
        if (amtErr != null || bpsErr != null) {
            _intraState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(amount = amtErr, customCharge = bpsErr),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _intraState.update { it.copy(quoting = true, quote = null) }
        try {
            val quote = host.call(
                route = AppRoutes.appQuotePgIntraTransfer(),
                responseSerializer = AppQuotePgIntraTransferResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildQuoteIntraRequest(recipient.id, amountPaise!!, bps!!),
                ),
            )
            _intraState.update {
                it.copy(
                    quoting = false,
                    quote = quote,
                    idempotencyKey = UUID.randomUUID().toString(),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapIntraFieldErrors(error.fieldErrors)
            val hasField = mapped.amount != null || mapped.customCharge != null
            _intraState.update {
                it.copy(
                    quoting = false,
                    fieldErrors = it.fieldErrors.copy(amount = mapped.amount, customCharge = mapped.customCharge),
                    validationErrorTick = if (hasField) it.validationErrorTick + 1 else it.validationErrorTick,
                    outcomeDialog = if (!hasField) {
                        PgOutcomeDialogState(ReceiptStatus.FAILED, strings.quoteFailedTitle, error.message, error.requestId)
                    } else null,
                )
            }
        }
    }

    suspend fun submitIntraTransfer(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _intraState.value
        val recipient = s.recipient ?: return
        val quote = s.quote ?: return
        val idempKey = s.idempotencyKey ?: UUID.randomUUID().toString()
        _intraState.update { it.copy(submitting = true, idempotencyKey = idempKey) }
        val action = MoneyAction(
            serviceId = "pg",
            route = AppRoutes.appCreatePgIntraTransfer(),
            title = tStrings.intraFtTitle,
            amountPaise = quote.finalAmount,
            buildBody = { tpin ->
                PgTransferBuilders.buildCreateIntraRequest(
                    recipientId = recipient.id,
                    amountPaise = quote.amount,
                    customBasisPoints = quote.customBasisPoints,
                    expectedFinalAmountPaise = quote.finalAmount,
                    tpin = tpin,
                )
            },
            serializer = AppCreatePgIntraTransferRequest.serializer(),
            responseSerializer = AppCreatePgIntraTransferResponse.serializer(),
            stateOf = { res ->
                if (res.status.equals("success", ignoreCase = true)) TxnState.SUCCESS else TxnState.FAILED
            },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action, idempKey)) {
            is MoneyOutcome.Success -> applyIntraTransferResponse(outcome.response, recipient.zone)
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    applyIntraTransferResponse(res, recipient.zone)
                } else {
                    _intraState.update {
                        it.copy(
                            submitting = false,
                            idempotencyKey = null,
                            quote = null,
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
                val keepKey = outcome.code in KEEP_IDEMPOTENCY_CODES || outcome.code.startsWith("HTTP_5")
                _intraState.update {
                    it.copy(
                        submitting = false,
                        idempotencyKey = if (keepKey) idempKey else UUID.randomUUID().toString(),
                        outcomeDialog = PgOutcomeDialogState(
                            ReceiptStatus.FAILED,
                            strings.paymentFailedTitle,
                            outcome.message ?: strings.paymentFailedTitle,
                            outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _intraState.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _intraState.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _navEvent.value = PgTransferNavEvent.SessionExpired
            }
        }
    }

    private suspend fun applyIntraTransferResponse(
        res: AppCreatePgIntraTransferResponse,
        fallbackZone: String,
    ) {
        val postTransferBalance = runCatching {
            host.call(
                route = AppRoutes.appGetPgWallet(),
                responseSerializer = AppGetPgWalletResponse.serializer(),
            ).balance
        }.getOrNull() ?: res.balance
        onWalletBalanceUpdated(postTransferBalance)
        _intraState.update {
            it.copy(
                submitting = false,
                walletBalancePaise = postTransferBalance,
                idempotencyKey = null,
                quote = null,
                receipt = res.toReceiptModel(
                    lang = host.language.value,
                    balancePaise = postTransferBalance,
                    fallbackZone = fallbackZone,
                ),
            )
        }
        _navEvent.value = PgTransferNavEvent.OpenIntraReceipt
    }

    // --- Inter FT ---
    suspend fun loadInterInitial(prefill: PgInterPullPrefill? = null) {
        _interState.update { it.copy(loadingInitial = true) }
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
            val agents = host.call(
                route = AppRoutes.appListPgInterAgents(),
                responseSerializer = AppListPgInterAgentsResponse.serializer(),
            ).items.map { it.toInterParty() }

            _interState.update { cur ->
                val matched = prefill?.let { p ->
                    agents.firstOrNull { it.id == p.counterpartyId } ?: PgInterParty(
                        id = p.counterpartyId,
                        name = p.counterpartyName.ifBlank { p.counterpartyId },
                        mobile = "",
                        zone = "",
                        balancePaise = null,
                        relationship = "sub_agent",
                    )
                }
                cur.copy(
                    transferConfig = config,
                    walletBalancePaise = wallet?.balance ?: cur.walletBalancePaise,
                    mappedAgents = agents,
                    loadingInitial = false,
                    selectedParty = matched ?: cur.selectedParty,
                    mode = if (prefill != null) PgInterMode.PULL else cur.mode,
                    originalTransferIdInput = prefill?.originalTransferId ?: cur.originalTransferIdInput,
                    reportPullCapPaise = prefill?.remainingPaise ?: cur.reportPullCapPaise,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _interState.update { it.copy(loadingInitial = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _interState.update {
                it.copy(
                    loadingInitial = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, PgStrings.en.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun applyReportPullPrefill(prefill: PgInterPullPrefill) {
        _interState.update { cur ->
            val matched = cur.mappedAgents.firstOrNull { it.id == prefill.counterpartyId } ?: PgInterParty(
                id = prefill.counterpartyId,
                name = prefill.counterpartyName.ifBlank { prefill.counterpartyId },
                mobile = "",
                zone = "",
                balancePaise = null,
                relationship = "sub_agent",
            )
            cur.copy(
                selectedParty = matched,
                mode = PgInterMode.PULL,
                originalTransferIdInput = prefill.originalTransferId,
                reportPullCapPaise = prefill.remainingPaise,
                amountInput = "",
                fieldErrors = PgInterFieldErrors(),
            )
        }
    }

    fun updateInterSearchMobile(v: String) = _interState.update {
        it.copy(
            searchMobileInput = v.filter { ch -> ch.isDigit() }.take(10),
            fieldErrors = it.fieldErrors.copy(searchMobile = null),
        )
    }

    suspend fun searchInterAgent(strings: PgMessageSet = PgStrings.en) {
        val s = _interState.value
        if (!PgValidation.validMobile(s.searchMobileInput)) {
            _interState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(searchMobile = strings.mobileInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _interState.update { it.copy(searchingAgent = true, fieldErrors = it.fieldErrors.copy(searchMobile = null)) }
        try {
            val found = host.call(
                route = AppRoutes.appSearchPgInterAgent(),
                responseSerializer = AppSearchPgInterAgentResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgTransferBuilders.buildSearchInterAgentRequest(s.searchMobileInput)),
            ).toInterParty()
            _interState.update {
                it.copy(
                    searchingAgent = false,
                    selectedParty = found,
                    reportPullCapPaise = null,
                    fieldErrors = it.fieldErrors.copy(counterparty = null),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _interState.update {
                it.copy(
                    searchingAgent = false,
                    fieldErrors = it.fieldErrors.copy(searchMobile = error.message),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
        }
    }

    fun selectInterParty(party: PgInterParty) = _interState.update {
        it.copy(
            selectedParty = party,
            reportPullCapPaise = null,
            fieldErrors = it.fieldErrors.copy(counterparty = null),
        )
    }

    fun selectInterMode(mode: PgInterMode) = _interState.update {
        it.copy(
            mode = mode,
            fieldErrors = it.fieldErrors.copy(mode = null, originalTransferId = null, amount = null),
        )
    }

    fun updateInterOriginalTransferId(v: String) = _interState.update {
        it.copy(
            originalTransferIdInput = v.trim(),
            fieldErrors = it.fieldErrors.copy(originalTransferId = null),
        )
    }

    fun updateInterAmount(v: String) = _interState.update {
        it.copy(
            amountInput = v,
            idempotencyKey = null,
            fieldErrors = it.fieldErrors.copy(amount = null),
        )
    }

    suspend fun submitInterTransfer(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _interState.value
        val party = s.selectedParty
        val partyErr = if (party == null) tStrings.counterpartyRequired else null
        val origErr = if (s.mode == PgInterMode.PULL && s.originalTransferIdInput.isBlank()) tStrings.originalTransferRequired else null
        val amountPaise = PgValidation.parseRupeesToPaise(s.amountInput)
        val minAmt = s.transferConfig?.inter?.minAmount ?: 0L
        val maxCap = s.effectiveMaxCapPaise()
        val step = s.transferConfig?.inter?.step ?: 100L
        val amtErr = if (
            amountPaise == null ||
            amountPaise < minAmt ||
            amountPaise > maxCap ||
            (step > 0L && amountPaise % step != 0L)
        ) {
            strings.amountInvalid
        } else null

        if (listOfNotNull(partyErr, origErr, amtErr).isNotEmpty()) {
            _interState.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(
                        counterparty = partyErr,
                        originalTransferId = origErr,
                        amount = amtErr,
                    ),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }

        val idempKey = s.idempotencyKey ?: UUID.randomUUID().toString()
        _interState.update { it.copy(submitting = true, idempotencyKey = idempKey) }
        val action = MoneyAction(
            serviceId = "pg",
            route = AppRoutes.appCreatePgInterTransfer(),
            title = tStrings.interFtTitle,
            amountPaise = amountPaise!!,
            buildBody = { tpin ->
                PgTransferBuilders.buildCreateInterRequest(
                    counterpartyId = party!!.id,
                    amountPaise = amountPaise,
                    mode = s.mode,
                    originalTransferId = s.originalTransferIdInput,
                    tpin = tpin,
                )
            },
            serializer = AppCreatePgInterTransferRequest.serializer(),
            responseSerializer = AppCreatePgInterTransferResponse.serializer(),
            stateOf = { res ->
                if (res.status.equals("success", ignoreCase = true)) TxnState.SUCCESS else TxnState.FAILED
            },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action, idempKey)) {
            is MoneyOutcome.Success -> applyInterTransferResponse(outcome.response)
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    applyInterTransferResponse(res)
                } else {
                    _interState.update {
                        it.copy(
                            submitting = false,
                            idempotencyKey = null,
                            amountInput = "",
                            selectedParty = null,
                            originalTransferIdInput = "",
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
                val mapped = PgTransferValidation.mapInterFieldErrors(outcome.fieldErrors)
                val hasField = listOfNotNull(mapped.counterparty, mapped.mode, mapped.originalTransferId, mapped.amount).isNotEmpty()
                val keepKey = outcome.code in KEEP_IDEMPOTENCY_CODES || outcome.code.startsWith("HTTP_5")
                _interState.update {
                    it.copy(
                        submitting = false,
                        idempotencyKey = if (keepKey) idempKey else UUID.randomUUID().toString(),
                        fieldErrors = it.fieldErrors.copy(
                            counterparty = mapped.counterparty,
                            mode = mapped.mode,
                            originalTransferId = mapped.originalTransferId,
                            amount = mapped.amount,
                        ),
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
                _interState.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _interState.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _navEvent.value = PgTransferNavEvent.SessionExpired
            }
        }
    }

    private suspend fun applyInterTransferResponse(res: AppCreatePgInterTransferResponse) {
        _interState.update {
            it.copy(
                submitting = false,
                idempotencyKey = null,
                receipt = res.toReceiptModel(host.language.value),
                amountInput = "",
            )
        }
        _navEvent.value = PgTransferNavEvent.OpenInterReceipt
        loadInterInitial()
    }

    private fun handleSessionExpired(error: AgentCallException): Boolean {
        if (!error.isSessionExpired) return false
        host.navigator.sessionExpired()
        _navEvent.value = PgTransferNavEvent.SessionExpired
        return true
    }
}
