package com.application.rdagent.settlement

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppAddManualSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppAddSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppAddSettlementAccountRequestOtp
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppDeleteSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponse
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListSettlementBankBranchesResponse
import com.application.rdagent.common.api.generated.AppListSettlementBankBranchesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementBankDistrictsResponse
import com.application.rdagent.common.api.generated.AppListSettlementBankDistrictsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementBankStatesResponse
import com.application.rdagent.common.api.generated.AppListSettlementBankStatesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementBanksResponse
import com.application.rdagent.common.api.generated.AppListSettlementBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupSettlementIfscResponse
import com.application.rdagent.common.api.generated.AppQuoteSettlementResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingStatusPoller
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.upload
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatMillisToIstIsoDate
import com.application.rdagent.common.ui.formatRupees
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

data class SettlementOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

enum class SettlementPendingKind { PAYOUT, VERIFY }

data class SettlementPendingState(
    val kind: SettlementPendingKind,
    val transactionId: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
)

data class SettlementUiState(
    val tab: SettlementTab = SettlementTab.PAYOUT,
    val accountsData: AppListSettlementAccountsResponse? = null,
    val loadingAccounts: Boolean = false,
    val accountsError: String? = null,
    val selectedAccountId: String? = null,
    val amountInput: String = "",
    val mode: SettlementMode = SettlementMode.IMPS,
    val payoutError: String? = null,
    val payoutQuote: AppQuoteSettlementResponse? = null,
    val quotingPayout: Boolean = false,
    val quoteRemainingSeconds: Long = 0L,
    val quoteExpired: Boolean = false,
    val submitting: Boolean = false,
    val addMode: AddAccountMode = AddAccountMode.QUICK,
    val addStep: Int = 0,
    val bankNameInput: String = "",
    val ifscInput: String = "",
    val ifscBank: AppLookupSettlementIfscResponse? = null,
    val lookingUpIfsc: Boolean = false,
    val ifscLookupError: String? = null,
    val accountNumberInput: String = "",
    val confirmAccountNumberInput: String = "",
    val holderNameInput: String = "",
    val manualSlip: SettlementSlipDraft? = null,
    val addFieldErrors: AddAccountFieldErrors = AddAccountFieldErrors(),
    val verifyQuote: AppQuoteSettlementResponse? = null,
    val verifyFeeUpdated: Boolean = false,
    val quotingVerify: Boolean = false,
    val verifiedName: String? = null,
    val verificationRef: String? = null,
    val verificationInvalid: Boolean = false,
    val addingAccount: Boolean = false,
    val otpPrompt: SettlementAddOtpState? = null,
    val directoryOpen: Boolean = false,
    val directoryBanks: List<AppListSettlementBanksResponseItemsItem> = emptyList(),
    val loadingDirectoryBanks: Boolean = false,
    val selectedDirectoryBank: AppListSettlementBanksResponseItemsItem? = null,
    val directoryStates: List<AppListSettlementBankStatesResponseItemsItem> = emptyList(),
    val loadingDirectoryStates: Boolean = false,
    val selectedDirectoryState: AppListSettlementBankStatesResponseItemsItem? = null,
    val directoryDistricts: List<AppListSettlementBankDistrictsResponseItemsItem> = emptyList(),
    val loadingDirectoryDistricts: Boolean = false,
    val selectedDirectoryDistrict: AppListSettlementBankDistrictsResponseItemsItem? = null,
    val directoryBranches: List<AppListSettlementBankBranchesResponseItemsItem> = emptyList(),
    val loadingDirectoryBranches: Boolean = false,
    val directoryError: String? = null,
    val deleteConfirmationAccountId: String? = null,
    val todayItems: List<AppListTransactionsResponseItemsItem> = emptyList(),
    val loadingToday: Boolean = false,
    val todayError: String? = null,
    val receiptTxn: AppGetTransactionResponse? = null,
    val loadingReceipt: Boolean = false,
    val receiptError: String? = null,
    val pending: SettlementPendingState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    val outcomeDialog: SettlementOutcomeDialogState? = null,
) {
    val activeAccounts: List<AppListSettlementAccountsResponseItemsItem>
        get() = accountsData?.items?.filter { it.status == AppListSettlementAccountsResponseItemsItemStatus.ACTIVE }.orEmpty()

    val pendingAccounts: List<AppListSettlementAccountsResponseItemsItem>
        get() = accountsData?.items?.filter { it.status == AppListSettlementAccountsResponseItemsItemStatus.PENDING }.orEmpty()

    val deniedAccounts: List<AppListSettlementAccountsResponseItemsItem>
        get() = accountsData?.items?.filter { it.status == AppListSettlementAccountsResponseItemsItemStatus.DENIED }.orEmpty()

    val deletedAccounts: List<AppListSettlementAccountsResponseItemsItem>
        get() = accountsData?.items?.filter { it.status == AppListSettlementAccountsResponseItemsItemStatus.DELETED }.orEmpty()

    val selectedAccount: AppListSettlementAccountsResponseItemsItem?
        get() = activeAccounts.firstOrNull { it.id == selectedAccountId }

    val atAccountLimit: Boolean
        get() {
            val limits = accountsData?.limits ?: return false
            val used = activeAccounts.size + pendingAccounts.size
            return used >= SettlementValidation.maxAccounts(limits)
        }

    fun availableToSettlePaise(walletAvailablePaise: Long?): Long {
        val limits = accountsData?.limits ?: return 0L
        val balance = walletAvailablePaise ?: return 0L
        val daily = max(0L, limits.dailyMaxPaise - limits.dailyUsedPaise)
        val modeMax = if (mode == SettlementMode.IMPS) limits.impsMaxPaise else limits.neftMaxPaise
        return min(balance, min(daily, modeMax)).coerceAtLeast(0L)
    }
}

sealed interface SettlementNavEvent {
    data object OpenPayoutConfirm : SettlementNavEvent
    data object OpenPending : SettlementNavEvent
    data class OpenReceipt(val transactionId: String) : SettlementNavEvent
    data object CloseAddAccount : SettlementNavEvent
    /** A penny drop that finished after Pending: reopen Add account on its name step. */
    data object OpenVerified : SettlementNavEvent
}

internal fun settlementLeavePolicy(state: SettlementUiState, strings: SettlementMessageSet): AgentLeavePolicy? = when {
    state.submitting || state.addingAccount -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    state.quotingVerify -> AgentLeavePolicy.Block(strings.leaveFetching)
    state.otpPrompt?.otpSent == true -> AgentLeavePolicy.Confirm(strings.leaveOtp)
    else -> null
}

class SettlementViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private fun strings(): SettlementMessageSet = SettlementStrings.forLang(host.language.value)

    private val _state = MutableStateFlow(SettlementUiState())
    val state: StateFlow<SettlementUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<SettlementNavEvent?>(null)
    val lastNavEvent: StateFlow<SettlementNavEvent?> = _lastNavEvent.asStateFlow()

    private val pendingPollers = mutableMapOf<String, PendingStatusPoller>()

    /** One poller per pending ID, shared by the automatic checks and the Check status button. */
    fun pendingPoller(transactionId: String): PendingStatusPoller =
        pendingPollers.getOrPut(transactionId) { PendingStatusPoller() }

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val record = pendingRecordsProvider().firstOrNull { it.serviceId == "settlement" }
        _state.update { it.copy(availablePendingRecord = record) }
    }

    fun dismissAvailablePendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    fun selectTab(tab: SettlementTab) {
        if (_state.value.submitting) return
        _state.update { it.copy(tab = tab) }
    }

    suspend fun loadAccounts() {
        _state.update { it.copy(loadingAccounts = true, accountsError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appListSettlementAccounts(),
                responseSerializer = AppListSettlementAccountsResponse.serializer(),
            )
            _state.update { current ->
                val active = response.items.filter { it.status == AppListSettlementAccountsResponseItemsItemStatus.ACTIVE }
                val keepSelected = current.selectedAccountId?.takeIf { id -> active.any { it.id == id } }
                val autoSelected = keepSelected ?: active.singleOrNull { !SettlementValidation.isCoolingDown(it, clock()) }?.id
                current.copy(
                    accountsData = response,
                    loadingAccounts = false,
                    accountsError = null,
                    selectedAccountId = autoSelected,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingAccounts = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update {
                it.copy(
                    loadingAccounts = false,
                    accountsError = error.message,
                )
            }
        }
    }

    suspend fun loadTodayTransactions() {
        _state.update { it.copy(loadingToday = true, todayError = null) }
        try {
            val route = AppRoutes.appListTransactions()
            val today = formatMillisToIstIsoDate(clock())
            val response = host.call(
                route = route,
                responseSerializer = AppListTransactionsResponse.serializer(),
                pathOverride = "${route.path}?from=$today&to=$today&service=settlement",
            )
            _state.update {
                it.copy(
                    todayItems = response.items,
                    loadingToday = false,
                    todayError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingToday = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update {
                it.copy(
                    loadingToday = false,
                    todayError = error.message,
                )
            }
        }
    }

    fun selectAccount(account: AppListSettlementAccountsResponseItemsItem) {
        if (SettlementValidation.isCoolingDown(account, clock())) return
        _state.update { it.copy(selectedAccountId = account.id, payoutError = null) }
    }

    fun updateAmount(input: String) {
        val cleaned = input.filter { it.isDigit() || it == '.' }
        if (cleaned.count { it == '.' } > 1) return
        _state.update { it.copy(amountInput = cleaned.take(12), payoutError = null) }
    }

    fun applyAvailableToSettle() {
        val available = _state.value.availableToSettlePaise(host.wallet.value?.availablePaise)
        if (available <= 0L) return
        val whole = available / 100L
        val frac = (available % 100L).toInt().toString().padStart(2, '0')
        _state.update { it.copy(amountInput = "$whole.$frac", payoutError = null) }
    }

    fun selectMode(mode: SettlementMode) {
        _state.update { it.copy(mode = mode, payoutError = null) }
    }

    suspend fun requestPayoutQuote(): Boolean {
        val current = _state.value
        val account = current.selectedAccount
        if (account == null || SettlementValidation.isCoolingDown(account, clock())) {
            _state.update { it.copy(payoutError = strings().selectAccountError) }
            return false
        }
        val limits = current.accountsData?.limits
        val paise = SettlementValidation.parsePaise(current.amountInput)
        val balance = host.wallet.value?.availablePaise
        if (limits != null) {
            val modeMax = if (current.mode == SettlementMode.IMPS) limits.impsMaxPaise else limits.neftMaxPaise
            val daily = max(0L, limits.dailyMaxPaise - limits.dailyUsedPaise)
            val err = when {
                paise == null || paise < limits.minPaise || paise > modeMax ->
                    strings().amountRangeError(formatRupees(limits.minPaise), formatRupees(modeMax))
                paise > daily ->
                    strings().dailyLimitError(formatRupees(daily))
                balance != null && paise > balance ->
                    strings().balanceExceededError
                else -> null
            }
            if (err != null) {
                _state.update { it.copy(payoutError = err) }
                return false
            }
        } else if (paise == null || paise <= 0L) {
            _state.update { it.copy(payoutError = strings().invalidAmountError) }
            return false
        }
        if (paise == null) return false

        _state.update { it.copy(quotingPayout = true, payoutError = null) }
        return try {
            val quote = host.call(
                route = AppRoutes.appQuoteSettlement(),
                responseSerializer = AppQuoteSettlementResponse.serializer(),
                jsonBody = SettlementRequests.quotePayoutBody(current.mode, account.id, paise).toString(),
            )
            if (balance != null && quote.total > balance) {
                _state.update {
                    it.copy(
                        quotingPayout = false,
                        payoutError = strings().totalExceedsBalanceError,
                    )
                }
                return false
            }
            val remaining = computeRemainingSeconds(quote.expiresAt)
            _state.update {
                it.copy(
                    quotingPayout = false,
                    payoutQuote = quote,
                    quoteRemainingSeconds = remaining,
                    quoteExpired = remaining <= 0L,
                )
            }
            _lastNavEvent.value = SettlementNavEvent.OpenPayoutConfirm
            true
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return false
            }
            _state.update {
                it.copy(
                    quotingPayout = false,
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().quoteFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
            false
        }
    }

    fun refreshQuoteCountdown() {
        val quote = _state.value.payoutQuote ?: return
        val remaining = computeRemainingSeconds(quote.expiresAt)
        _state.update {
            it.copy(
                quoteRemainingSeconds = remaining,
                quoteExpired = remaining <= 0L,
            )
        }
    }

    private fun computeRemainingSeconds(expiresAt: String): Long {
        val expMs = SettlementValidation.parseIsoMillis(expiresAt) ?: return 0L
        return ((expMs - clock()) / 1000L).coerceAtLeast(0L)
    }

    suspend fun submitPayout() {
        val current = _state.value
        val account = current.selectedAccount ?: return
        val quote = current.payoutQuote ?: return
        if (current.submitting || current.quoteExpired || computeRemainingSeconds(quote.expiresAt) <= 0L) {
            _state.update { it.copy(quoteExpired = true, quoteRemainingSeconds = 0L) }
            return
        }

        val action = buildPayoutAction(
            accountId = account.id,
            mode = current.mode,
            quote = quote,
        )
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome, SettlementPendingKind.PAYOUT)
    }

    fun requestDeleteAccount(accountId: String) {
        if (_state.value.submitting) return
        if (_state.value.activeAccounts.any { it.id == accountId }) {
            _state.update { it.copy(deleteConfirmationAccountId = accountId) }
        }
    }

    fun cancelDeleteAccount() {
        _state.update { it.copy(deleteConfirmationAccountId = null) }
    }

    suspend fun deleteAccount(accountId: String) {
        val account = _state.value.activeAccounts.firstOrNull { it.id == accountId } ?: return
        if (_state.value.submitting) return
        _state.update { it.copy(deleteConfirmationAccountId = null, submitting = true, outcomeDialog = null) }
        val action = MoneyAction(
            // Own id so an unresolved delete never appears among resumable payouts.
            serviceId = "settlement-account",
            route = AppRoutes.appDeleteSettlementAccount(account.id),
            title = strings().confirmDeleteTpinTitle,
            amountPaise = null,
            buildBody = { tpin -> AppDeleteSettlementAccountRequest(tpin = tpin) },
            serializer = AppDeleteSettlementAccountRequest.serializer(),
            responseSerializer = JsonElement.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { null },
            messageOf = { null },
        )
        when (val outcome = host.money.submit(action)) {
            is MoneyOutcome.Success -> {
                _state.update { it.copy(submitting = false) }
                loadAccounts()
            }
            is MoneyOutcome.Failed -> _state.update {
                it.copy(
                    submitting = false,
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().deleteAccountFailedTitle,
                        message = outcome.message ?: strings().accountNotDeletedMessage,
                        requestId = outcome.requestId,
                    ),
                )
            }
            is MoneyOutcome.Pending -> _state.update {
                it.copy(
                    submitting = false,
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.PENDING,
                        title = strings().deleteAccountPendingTitle,
                        message = outcome.message ?: strings().accountDeletePendingMessage,
                        requestId = outcome.requestId,
                    ),
                )
            }
            MoneyOutcome.Cancelled -> _state.update { it.copy(submitting = false) }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
            }
        }
    }

    private fun buildPayoutAction(
        accountId: String,
        mode: SettlementMode,
        quote: AppQuoteSettlementResponse,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse> = settlementAction(
        title = strings().authorizePayoutTpinTitle,
        amountPaise = quote.total,
    ) { tpin ->
        AppCreateTransactionRequest(
            service = AppCreateTransactionRequestService.SETTLEMENT,
            amount = quote.total,
            details = SettlementRequests.payoutDetailsBody(accountId, mode, quote.quoteRef),
            tpin = tpin,
        )
    }

    private fun settlementAction(
        title: String,
        amountPaise: Long?,
        buildBody: (tpin: String) -> AppCreateTransactionRequest,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse> = MoneyAction(
        serviceId = "settlement",
        route = AppRoutes.appCreateTransaction(),
        title = title,
        amountPaise = amountPaise,
        buildBody = buildBody,
        serializer = AppCreateTransactionRequest.serializer(),
        responseSerializer = AppCreateTransactionResponse.serializer(),
        stateOf = { resp ->
            when (resp.state) {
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
            val route = AppRoutes.appGetTransaction(prev.id)
            val latest = host.call(route, AppGetTransactionResponse.serializer())
            prev.copy(
                state = when (latest.state) {
                    AppGetTransactionResponseState.SUCCESS -> AppCreateTransactionResponseState.SUCCESS
                    AppGetTransactionResponseState.PENDING -> AppCreateTransactionResponseState.PENDING
                    AppGetTransactionResponseState.FAILED -> AppCreateTransactionResponseState.FAILED
                    AppGetTransactionResponseState.REVERSED -> AppCreateTransactionResponseState.REVERSED
                },
                partnerRef = latest.partnerRef,
                updatedAt = latest.updatedAt,
                completedAt = latest.completedAt,
                reversedAt = latest.reversedAt,
                message = latest.message,
            )
        },
        tpinRequired = true,
    )

    // ---- Add Account Flow ----

    fun resetAddAccount(mode: AddAccountMode = AddAccountMode.QUICK) {
        _state.update {
            it.copy(
                addMode = mode,
                addStep = 0,
                bankNameInput = "",
                ifscInput = "",
                ifscBank = null,
                lookingUpIfsc = false,
                ifscLookupError = null,
                accountNumberInput = "",
                confirmAccountNumberInput = "",
                holderNameInput = "",
                manualSlip = null,
                addFieldErrors = AddAccountFieldErrors(),
                verifyQuote = null,
                verifyFeeUpdated = false,
                quotingVerify = false,
                verifiedName = null,
                verificationRef = null,
                verificationInvalid = false,
                addingAccount = false,
                otpPrompt = null,
                directoryOpen = false,
                selectedDirectoryBank = null,
                directoryStates = emptyList(),
                selectedDirectoryState = null,
                directoryDistricts = emptyList(),
                selectedDirectoryDistrict = null,
                directoryBranches = emptyList(),
                directoryError = null,
            )
        }
    }

    fun selectAddMode(mode: AddAccountMode) {
        if (_state.value.submitting || _state.value.addingAccount) return
        _state.update {
            it.copy(
                addMode = mode,
                addStep = 0,
                addFieldErrors = AddAccountFieldErrors(),
                otpPrompt = null,
            )
        }
    }

    fun updateBankName(input: String) {
        _state.update {
            it.copy(
                bankNameInput = input.take(80),
                addFieldErrors = it.addFieldErrors.copy(bankName = null),
            )
        }
    }

    fun updateIfsc(input: String) {
        val cleaned = input.trim().uppercase().filter { it.isLetterOrDigit() }.take(11)
        _state.update {
            it.copy(
                ifscInput = cleaned,
                ifscBank = if (cleaned == it.ifscBank?.ifsc) it.ifscBank else null,
                ifscLookupError = null,
                addFieldErrors = it.addFieldErrors.copy(ifsc = null),
            )
        }
    }

    fun updateAccountNumber(input: String) {
        val cleaned = input.filter { it.isLetterOrDigit() }.uppercase().take(25)
        _state.update {
            it.copy(
                accountNumberInput = cleaned,
                addFieldErrors = it.addFieldErrors.copy(accountNumber = null),
            )
        }
    }

    fun updateConfirmAccountNumber(input: String) {
        val cleaned = input.filter { it.isLetterOrDigit() }.uppercase().take(25)
        _state.update {
            it.copy(
                confirmAccountNumberInput = cleaned,
                addFieldErrors = it.addFieldErrors.copy(confirmAccountNumber = null),
            )
        }
    }

    fun updateHolderName(input: String) {
        _state.update {
            it.copy(
                holderNameInput = input.take(80),
                addFieldErrors = it.addFieldErrors.copy(holderName = null),
            )
        }
    }

    fun setManualSlip(bytes: ByteArray, contentType: String, fileName: String) {
        val err = SettlementValidation.validateSlip(bytes, contentType, host.language.value)
        if (err != null) {
            _state.update {
                it.copy(
                    manualSlip = null,
                    addFieldErrors = it.addFieldErrors.copy(slip = err),
                )
            }
            return
        }
        _state.update {
            it.copy(
                manualSlip = SettlementSlipDraft(bytes = bytes, contentType = contentType, fileName = fileName),
                addFieldErrors = it.addFieldErrors.copy(slip = null),
            )
        }
    }

    fun clearManualSlip() {
        _state.update {
            it.copy(
                manualSlip = null,
                addFieldErrors = it.addFieldErrors.copy(slip = null),
            )
        }
    }

    fun updateOtpCode(input: String) {
        val digits = input.filter { it.isDigit() }.take(6)
        _state.update {
            it.copy(
                otpPrompt = it.otpPrompt?.copy(codeInput = digits),
                addFieldErrors = it.addFieldErrors.copy(otpCode = null),
            )
        }
    }

    fun tickOtpTimers() {
        _state.update { current ->
            val otp = current.otpPrompt ?: return@update current
            if (!otp.otpSent) return@update current
            current.copy(
                otpPrompt = otp.copy(
                    expiresRemainingSeconds = (otp.expiresRemainingSeconds - 1L).coerceAtLeast(0L),
                    resendRemainingSeconds = (otp.resendRemainingSeconds - 1L).coerceAtLeast(0L),
                ),
            )
        }
    }

    suspend fun openBankDirectory() {
        _state.update {
            it.copy(
                directoryOpen = true,
                directoryError = null,
            )
        }
        if (_state.value.directoryBanks.isEmpty()) {
            loadDirectoryBanks()
        }
    }

    fun closeBankDirectory() {
        _state.update { it.copy(directoryOpen = false, directoryError = null) }
    }

    suspend fun loadDirectoryBanks() {
        _state.update { it.copy(loadingDirectoryBanks = true, directoryError = null) }
        try {
            val resp = host.call(
                route = AppRoutes.appListSettlementBanks(),
                responseSerializer = AppListSettlementBanksResponse.serializer(),
            )
            _state.update { it.copy(directoryBanks = resp.items, loadingDirectoryBanks = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingDirectoryBanks = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingDirectoryBanks = false, directoryError = error.message) }
        }
    }

    suspend fun selectDirectoryBank(bank: AppListSettlementBanksResponseItemsItem) {
        _state.update {
            it.copy(
                selectedDirectoryBank = bank,
                selectedDirectoryState = null,
                directoryStates = emptyList(),
                selectedDirectoryDistrict = null,
                directoryDistricts = emptyList(),
                directoryBranches = emptyList(),
                loadingDirectoryStates = true,
                directoryError = null,
            )
        }
        try {
            val resp = host.call(
                route = AppRoutes.appListSettlementBankStates(bank.id),
                responseSerializer = AppListSettlementBankStatesResponse.serializer(),
            )
            _state.update { it.copy(directoryStates = resp.items, loadingDirectoryStates = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingDirectoryStates = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingDirectoryStates = false, directoryError = error.message) }
        }
    }

    suspend fun selectDirectoryState(stateItem: AppListSettlementBankStatesResponseItemsItem) {
        val bank = _state.value.selectedDirectoryBank ?: return
        _state.update {
            it.copy(
                selectedDirectoryState = stateItem,
                selectedDirectoryDistrict = null,
                directoryDistricts = emptyList(),
                directoryBranches = emptyList(),
                loadingDirectoryDistricts = true,
                directoryError = null,
            )
        }
        try {
            val resp = host.call(
                route = AppRoutes.appListSettlementBankDistricts(bank.id, stateItem.id),
                responseSerializer = AppListSettlementBankDistrictsResponse.serializer(),
            )
            _state.update { it.copy(directoryDistricts = resp.items, loadingDirectoryDistricts = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingDirectoryDistricts = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingDirectoryDistricts = false, directoryError = error.message) }
        }
    }

    suspend fun selectDirectoryDistrict(district: AppListSettlementBankDistrictsResponseItemsItem) {
        val bank = _state.value.selectedDirectoryBank ?: return
        val stateItem = _state.value.selectedDirectoryState ?: return
        _state.update {
            it.copy(
                selectedDirectoryDistrict = district,
                directoryBranches = emptyList(),
                loadingDirectoryBranches = true,
                directoryError = null,
            )
        }
        try {
            val resp = host.call(
                route = AppRoutes.appListSettlementBankBranches(bank.id, stateItem.id, district.id),
                responseSerializer = AppListSettlementBankBranchesResponse.serializer(),
            )
            _state.update { it.copy(directoryBranches = resp.items, loadingDirectoryBranches = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingDirectoryBranches = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loadingDirectoryBranches = false, directoryError = error.message) }
        }
    }

    suspend fun selectDirectoryBranch(branch: AppListSettlementBankBranchesResponseItemsItem) {
        val bank = _state.value.selectedDirectoryBank
        _state.update {
            it.copy(
                ifscInput = branch.ifsc,
                bankNameInput = bank?.name ?: it.bankNameInput,
                ifscLookupError = null,
                addFieldErrors = it.addFieldErrors.copy(ifsc = null, bankName = null),
                directoryOpen = false,
            )
        }
        lookupIfsc(branch.ifsc)
    }

    suspend fun lookupIfsc(ifsc: String = _state.value.ifscInput) {
        val code = ifsc.trim().uppercase()
        if (!SettlementValidation.IFSC_REGEX.matches(code)) return
        _state.update { it.copy(lookingUpIfsc = true, ifscLookupError = null) }
        try {
            val bank = host.call(
                route = AppRoutes.appLookupSettlementIfsc(code),
                responseSerializer = AppLookupSettlementIfscResponse.serializer(),
            )
            _state.update {
                if (it.ifscInput != code) it
                else it.copy(
                    lookingUpIfsc = false,
                    ifscBank = bank,
                    bankNameInput = if (it.bankNameInput.isBlank()) bank.bank else it.bankNameInput,
                    ifscLookupError = null,
                    addFieldErrors = it.addFieldErrors.copy(ifsc = null, bankName = null),
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update {
                if (it.ifscInput != code) it
                else it.copy(
                    lookingUpIfsc = false,
                    ifscBank = null,
                    ifscLookupError = if (error.code == "NOT_FOUND") strings().ifscNotFound else error.message,
                )
            }
        }
    }

    suspend fun proceedToVerifyQuote(): Boolean {
        val current = _state.value
        val ifscErr = when {
            !SettlementValidation.IFSC_REGEX.matches(current.ifscInput) -> strings().ifscFormatError
            current.ifscLookupError != null -> current.ifscLookupError
            current.ifscBank == null -> strings().ifscLookupRequiredError
            else -> null
        }
        val accErr = if (!SettlementValidation.ACCOUNT_REGEX.matches(current.accountNumberInput)) {
            strings().accountNumberError
        } else {
            null
        }
        val confirmErr = if (current.confirmAccountNumberInput != current.accountNumberInput) {
            strings().confirmAccountNumberError
        } else {
            null
        }
        val errors = AddAccountFieldErrors(ifsc = ifscErr, accountNumber = accErr, confirmAccountNumber = confirmErr)
        _state.update { it.copy(addFieldErrors = errors) }
        if (ifscErr != null || accErr != null || confirmErr != null) return false

        _state.update { it.copy(quotingVerify = true, verifyFeeUpdated = false) }
        return try {
            val quote = host.call(
                route = AppRoutes.appQuoteSettlement(),
                responseSerializer = AppQuoteSettlementResponse.serializer(),
                jsonBody = SettlementRequests.quoteVerifyBody().toString(),
            )
            _state.update {
                it.copy(
                    quotingVerify = false,
                    verifyQuote = quote,
                    addStep = 1,
                )
            }
            true
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return false
            }
            _state.update {
                it.copy(
                    quotingVerify = false,
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().verificationQuoteFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
            false
        }
    }

    fun backFromVerifyStep() {
        _state.update {
            it.copy(
                addStep = 0,
                verifyQuote = null,
                verifyFeeUpdated = false,
                verificationInvalid = false,
            )
        }
    }

    suspend fun submitVerifyAccount() {
        val current = _state.value
        var quote = current.verifyQuote ?: return
        if (current.submitting) return
        if (computeRemainingSeconds(quote.expiresAt) <= 0L) {
            _state.update { it.copy(quotingVerify = true) }
            try {
                val fresh = host.call(
                    route = AppRoutes.appQuoteSettlement(),
                    responseSerializer = AppQuoteSettlementResponse.serializer(),
                    jsonBody = SettlementRequests.quoteVerifyBody().toString(),
                )
                val changed = fresh.fee != quote.fee || fresh.gst != quote.gst || fresh.total != quote.total
                _state.update { it.copy(quotingVerify = false, verifyQuote = fresh, verifyFeeUpdated = changed) }
                if (changed) return
                quote = fresh
            } catch (error: AgentCallException) {
                if (error.isSessionExpired) {
                    host.navigator.sessionExpired()
                    return
                }
                _state.update {
                    it.copy(
                        quotingVerify = false,
                        outcomeDialog = SettlementOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().verificationQuoteFailedTitle,
                            message = error.message,
                            requestId = error.requestId,
                        ),
                    )
                }
                return
            }
        }

        val action = settlementAction(
            title = strings().authorizeVerificationTpinTitle,
            amountPaise = quote.total,
        ) { tpin ->
            AppCreateTransactionRequest(
                service = AppCreateTransactionRequestService.SETTLEMENT,
                amount = quote.total,
                details = SettlementRequests.verifyDetailsBody(current.accountNumberInput, current.ifscInput),
                tpin = tpin,
            )
        }
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome, SettlementPendingKind.VERIFY)
    }

    suspend fun confirmAddAccount(
        sendOtp: Boolean = false,
        otp: AppAddSettlementAccountRequestOtp? = null,
    ): Boolean {
        val current = _state.value
        val ref = current.verificationRef ?: return false
        if (current.addingAccount || current.verificationInvalid) return false

        if (!SettlementValidation.isValidHolderName(current.holderNameInput)) {
            _state.update {
                it.copy(addFieldErrors = it.addFieldErrors.copy(holderName = strings().holderNameError))
            }
            return false
        }
        if (otp != null && !SettlementValidation.OTP_REGEX.matches(otp.code)) {
            _state.update {
                it.copy(addFieldErrors = it.addFieldErrors.copy(otpCode = strings().otpCodeError))
            }
            return false
        }

        _state.update { it.copy(addingAccount = true, addFieldErrors = AddAccountFieldErrors()) }
        return try {
            val req = SettlementRequests.addAccountBody(
                accountNumber = current.accountNumberInput,
                ifsc = current.ifscInput,
                verificationRef = ref,
                holderName = current.holderNameInput,
                sendOtp = if (sendOtp) true else null,
                otp = otp,
            )
            val raw = host.call(
                route = AppRoutes.appAddSettlementAccount(),
                responseSerializer = JsonElement.serializer(),
                jsonBody = AppJson.encodeToString(AppAddSettlementAccountRequest.serializer(), req),
            )
            val obj = raw.jsonObject
            if (obj.containsKey("otpSent")) {
                val prompt202 = AppJson.decodeFromJsonElement(SettlementAddOtp202Response.serializer(), raw)
                _state.update { state ->
                    state.copy(
                        addingAccount = false,
                        otpPrompt = SettlementAddOtpState(
                            mobileMasked = prompt202.mobileMasked,
                            message = prompt202.message,
                            otpSent = prompt202.otpSent,
                            challengeId = prompt202.challengeId,
                            expiresRemainingSeconds = prompt202.expiresIn ?: 0L,
                            resendRemainingSeconds = prompt202.resendIn ?: 0L,
                            sendsLeft = prompt202.sendsLeft ?: 0,
                            codeInput = if (sendOtp) "" else (state.otpPrompt?.codeInput ?: ""),
                            attemptsLeft = state.otpPrompt?.attemptsLeft,
                        ),
                    )
                }
                false
            } else {
                val added = AppJson.decodeFromJsonElement(AppListSettlementAccountsResponseItemsItem.serializer(), raw)
                _state.update { state ->
                    val existing = state.accountsData
                    val updatedItems = if (existing != null) {
                        listOf(added) + existing.items.filterNot { it.id == added.id }
                    } else {
                        listOf(added)
                    }
                    state.copy(
                        addingAccount = false,
                        accountsData = existing?.copy(items = updatedItems) ?: AppListSettlementAccountsResponse(
                            items = updatedItems,
                            limits = com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseLimits(
                                minPaise = 10_000L,
                                impsMaxPaise = 2_000_000L,
                                neftMaxPaise = 50_000_000L,
                                dailyMaxPaise = 100_000_000L,
                                dailyUsedPaise = 0L,
                                maxAccounts = kotlinx.serialization.json.JsonPrimitive(5),
                                payoutWaitHours = 24L,
                            ),
                        ),
                        selectedAccountId = added.id,
                    )
                }
                resetAddAccount()
                _lastNavEvent.value = SettlementNavEvent.CloseAddAccount
                true
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return false
            }
            if (error.code == "VERIFICATION_INVALID") {
                _state.update { it.copy(addingAccount = false, verificationInvalid = true) }
            } else {
                val mapped = SettlementValidation.mapServerFieldErrors(error.fieldErrors, error.code, error.message, host.language.value)
                val isOtpProblem = error.code == "OTP_INVALID" || error.code == "FIELD_SMS_OTP" || mapped?.otpCode != null
                _state.update { state ->
                    state.copy(
                        addingAccount = false,
                        addFieldErrors = mapped ?: state.addFieldErrors,
                        otpPrompt = if (isOtpProblem && state.otpPrompt != null) {
                            state.otpPrompt.copy(
                                attemptsLeft = extractAttemptsLeft(error) ?: state.otpPrompt.attemptsLeft,
                            )
                        } else {
                            state.otpPrompt
                        },
                        outcomeDialog = if (mapped == null && !isOtpProblem) {
                            SettlementOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().addAccountFailedTitle,
                                message = error.message,
                                requestId = error.requestId,
                            )
                        } else {
                            null
                        },
                    )
                }
            }
            false
        }
    }

    suspend fun sendQuickAddOtp(): Boolean = confirmAddAccount(sendOtp = true, otp = null)

    suspend fun verifyQuickAddOtp(): Boolean {
        val otp = _state.value.otpPrompt ?: return false
        val challengeId = otp.challengeId ?: return false
        return confirmAddAccount(
            sendOtp = false,
            otp = AppAddSettlementAccountRequestOtp(
                challengeId = challengeId,
                code = otp.codeInput.trim(),
            ),
        )
    }

    suspend fun submitManualAccount(): Boolean {
        val current = _state.value
        if (current.submitting || current.addingAccount) return false

        val bankNameErr = if (!SettlementValidation.isValidBankName(current.bankNameInput)) {
            strings().bankNameError
        } else {
            null
        }
        val ifscErr = if (!SettlementValidation.IFSC_REGEX.matches(current.ifscInput)) {
            strings().ifscFormatError
        } else {
            null
        }
        val accErr = if (!SettlementValidation.ACCOUNT_REGEX.matches(current.accountNumberInput)) {
            strings().accountNumberError
        } else {
            null
        }
        val confirmErr = if (current.confirmAccountNumberInput != current.accountNumberInput) {
            strings().confirmAccountNumberError
        } else {
            null
        }
        val holderErr = if (!SettlementValidation.isValidHolderName(current.holderNameInput)) {
            strings().holderNameError
        } else {
            null
        }
        val slipErr = if (current.manualSlip == null) {
            strings().slipRequiredError
        } else {
            SettlementValidation.validateSlip(current.manualSlip.bytes, current.manualSlip.contentType, host.language.value)
        }

        val errors = AddAccountFieldErrors(
            bankName = bankNameErr,
            ifsc = ifscErr,
            accountNumber = accErr,
            confirmAccountNumber = confirmErr,
            holderName = holderErr,
            slip = slipErr,
        )
        _state.update { it.copy(addFieldErrors = errors) }
        if (errors.hasAny) return false

        _state.update { it.copy(addingAccount = true, submitting = true, outcomeDialog = null) }
        val slipDraft = current.manualSlip ?: return false
        var slipId = slipDraft.slipId
        if (slipId == null) {
            try {
                val uploaded = host.upload(
                    route = AppRoutes.appUploadSettlementSlip(),
                    bytes = slipDraft.bytes,
                    contentType = slipDraft.contentType,
                    responseSerializer = SettlementSlipUploadResponse.serializer(),
                )
                slipId = uploaded.slipId
                _state.update { it.copy(manualSlip = it.manualSlip?.copy(slipId = slipId)) }
            } catch (error: AgentCallException) {
                if (error.isSessionExpired) {
                    _state.update { it.copy(addingAccount = false, submitting = false) }
                    host.navigator.sessionExpired()
                    return false
                }
                val mapped = SettlementValidation.mapServerFieldErrors(error.fieldErrors, error.code, error.message, host.language.value)
                _state.update {
                    it.copy(
                        addingAccount = false,
                        submitting = false,
                        addFieldErrors = mapped ?: it.addFieldErrors,
                        outcomeDialog = if (mapped == null) {
                            SettlementOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().slipUploadFailedTitle,
                                message = error.message,
                                requestId = error.requestId,
                            )
                        } else {
                            null
                        },
                    )
                }
                return false
            }
        }

        val action = MoneyAction(
            serviceId = "settlement-manual-account",
            route = AppRoutes.appAddManualSettlementAccount(),
            title = strings().authorizeManualTitle,
            amountPaise = null,
            buildBody = { tpin ->
                SettlementRequests.addManualAccountBody(
                    bankName = current.bankNameInput,
                    ifsc = current.ifscInput,
                    accountNumber = current.accountNumberInput,
                    holderName = current.holderNameInput,
                    slipId = slipId,
                    tpin = tpin,
                )
            },
            serializer = AppAddManualSettlementAccountRequest.serializer(),
            responseSerializer = AppListSettlementAccountsResponseItemsItem.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { it.id },
            messageOf = { it.remarks },
            tpinRequired = true,
        )

        return when (val outcome = host.money.submit(action)) {
            is MoneyOutcome.Success -> {
                val added = outcome.response
                _state.update { state ->
                    val existing = state.accountsData
                    val updatedItems = if (existing != null) {
                        listOf(added) + existing.items.filterNot { it.id == added.id }
                    } else {
                        listOf(added)
                    }
                    state.copy(
                        addingAccount = false,
                        submitting = false,
                        accountsData = existing?.copy(items = updatedItems),
                        tab = SettlementTab.ACCOUNTS,
                    )
                }
                resetAddAccount()
                _lastNavEvent.value = SettlementNavEvent.CloseAddAccount
                true
            }
            is MoneyOutcome.Failed -> {
                val mapped = SettlementValidation.mapServerFieldErrors(outcome.fieldErrors, outcome.code, outcome.message, host.language.value)
                _state.update { state ->
                    state.copy(
                        addingAccount = false,
                        submitting = false,
                        addFieldErrors = mapped ?: state.addFieldErrors,
                        manualSlip = if (mapped?.slip != null) state.manualSlip?.copy(slipId = null) else state.manualSlip,
                        outcomeDialog = if (mapped == null) {
                            SettlementOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = strings().addAccountFailedTitle,
                                message = outcome.message ?: strings().accountNotSubmittedMessage,
                                requestId = outcome.requestId,
                            )
                        } else {
                            null
                        },
                    )
                }
                false
            }
            is MoneyOutcome.Pending -> {
                _state.update {
                    it.copy(
                        addingAccount = false,
                        submitting = false,
                        outcomeDialog = SettlementOutcomeDialogState(
                            status = ReceiptStatus.PENDING,
                            title = strings().submissionPendingTitle,
                            message = outcome.message ?: strings().accountRequestProcessing,
                            requestId = outcome.requestId,
                        ),
                    )
                }
                false
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(addingAccount = false, submitting = false) }
                false
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(addingAccount = false, submitting = false) }
                host.navigator.sessionExpired()
                false
            }
        }
    }

    private fun extractAttemptsLeft(error: AgentCallException): Int? {
        val match = Regex("(\\d+)\\s+attempt").find(error.message) ?: return null
        return match.groupValues[1].toIntOrNull()
    }

    // ---- Pending & Receipt ----

    /** Always rebuilt from the saved record: fresh TPIN, same idempotency key and fields. */
    suspend fun resumePending(
        record: PendingMoneyRecord? = _state.value.availablePendingRecord ?: _state.value.pending?.record,
    ) {
        if (record == null || _state.value.submitting) return
        val saved = decodeSaved(record)
        if (saved == null) {
            // The record stays: the payment may have reached the server.
            _state.update {
                it.copy(
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cannotResumeTitle,
                        message = strings().cannotResumeMessage,
                    ),
                )
            }
            return
        }
        val kind = if (savedVerifyAccount(saved) != null) SettlementPendingKind.VERIFY else SettlementPendingKind.PAYOUT
        val action = settlementAction(strings().resumeSettlementTitle, saved.amount) { tpin -> saved.copy(tpin = tpin) }
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome, kind, record)
    }

    private fun decodeSaved(record: PendingMoneyRecord): AppCreateTransactionRequest? = try {
        AppJson.decodeFromString(AppCreateTransactionRequest.serializer(), record.bodyWithoutTpinJson)
    } catch (_: Exception) {
        null
    }

    /** Account number and IFSC of a saved penny drop, or null when the saved body is a payout. */
    private fun savedVerifyAccount(body: AppCreateTransactionRequest): Pair<String, String>? {
        val details = body.details as? JsonObject ?: return null
        val account = details["account"] as? JsonObject ?: return null
        val number = (account["accountNumber"] as? JsonPrimitive)?.content ?: return null
        val ifsc = (account["ifsc"] as? JsonPrimitive)?.content ?: return null
        return number to ifsc
    }

    /** The name step needs the verified account: take it from the saved payment, not from the form. */
    private fun restoreVerifiedEntry(record: PendingMoneyRecord?) {
        val (number, ifsc) = record?.let(::decodeSaved)?.let(::savedVerifyAccount) ?: return
        resetAddAccount()
        _state.update { it.copy(accountNumberInput = number, confirmAccountNumberInput = number, ifscInput = ifsc) }
    }

    /** Returns true once there is nothing left to check. [automatic] checks stay quiet on errors. */
    suspend fun checkPendingStatusById(transactionId: String, automatic: Boolean = false): Boolean {
        val pendingState = _state.value.pending ?: return true
        if (!automatic) _state.update { it.copy(pending = pendingState.copy(checking = true)) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetTransaction(transactionId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            // A second check (timer and button) may already have finished this one.
            if (_state.value.pending?.transactionId != pendingState.transactionId) return true
            val isFinal = latest.state != AppGetTransactionResponseState.PENDING
            val record = pendingState.record?.takeIf { pendingState.transactionId == transactionId }
            if (isFinal && record != null) {
                host.money.clearAfterFinalStatus(record)
                checkStoredPendingRecords()
            }
            when (latest.state) {
                AppGetTransactionResponseState.SUCCESS -> {
                    _state.update { it.copy(pending = null, submitting = false) }
                    if (pendingState.kind == SettlementPendingKind.VERIFY) {
                        restoreVerifiedEntry(pendingState.record)
                        applyVerifiedReceipt(latest)
                    } else {
                        _state.update { it.copy(receiptTxn = latest, amountInput = "", payoutQuote = null) }
                        _lastNavEvent.value = SettlementNavEvent.OpenReceipt(latest.id)
                    }
                }
                AppGetTransactionResponseState.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = pendingState.copy(
                                checking = false,
                                message = latest.message ?: pendingState.message,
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
                            submitting = false,
                            outcomeDialog = SettlementOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = failedTitle(pendingState.kind),
                                message = latest.message ?: strings().transactionIncompleteMessage,
                            ),
                        )
                    }
                }
            }
            return isFinal
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return true
            }
            if (automatic) return false
            _state.update {
                it.copy(
                    pending = pendingState.copy(checking = false),
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().statusCheckFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
            return false
        }
    }

    private fun failedTitle(kind: SettlementPendingKind): String =
        if (kind == SettlementPendingKind.VERIFY) strings().verificationFailedTitle else strings().payoutFailedTitle

    suspend fun loadReceipt(transactionId: String) {
        if (_state.value.receiptTxn?.id == transactionId && _state.value.receiptTxn?.settlementReceipt != null) {
            return
        }
        _state.update { it.copy(loadingReceipt = true, receiptError = null) }
        try {
            val txn = host.call(
                route = AppRoutes.appGetTransaction(transactionId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            _state.update { it.copy(receiptTxn = txn, loadingReceipt = false, receiptError = null) }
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

    private suspend fun handleMoneyOutcome(
        outcome: MoneyOutcome<AppCreateTransactionResponse>,
        kind: SettlementPendingKind,
        resumed: PendingMoneyRecord? = null,
    ) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                _state.update { it.copy(submitting = false, pending = null, availablePendingRecord = null) }
                if (kind == SettlementPendingKind.VERIFY) {
                    restoreVerifiedEntry(resumed)
                    val txn = try {
                        host.call(
                            route = AppRoutes.appGetTransaction(outcome.response.id),
                            responseSerializer = AppGetTransactionResponse.serializer(),
                        )
                    } catch (error: AgentCallException) {
                        if (error.isSessionExpired) {
                            host.navigator.sessionExpired()
                            return
                        }
                        null
                    }
                    if (txn != null) {
                        applyVerifiedReceipt(txn)
                    } else {
                        _state.update {
                            it.copy(
                                outcomeDialog = SettlementOutcomeDialogState(
                                    status = ReceiptStatus.FAILED,
                                    title = strings().verificationIncompleteTitle,
                                    message = strings().verificationIncompleteMessage,
                                    requestId = outcome.requestId,
                                ),
                            )
                        }
                    }
                } else {
                    _state.update { it.copy(amountInput = "", payoutQuote = null) }
                    _lastNavEvent.value = SettlementNavEvent.OpenReceipt(outcome.response.id)
                }
            }
            is MoneyOutcome.Pending -> {
                val msg = outcome.message
                    ?: strings().transactionPendingMessage
                val sent = resumed ?: pendingRecordsProvider().lastOrNull { r -> r.serviceId == "settlement" }
                // A sent entry is spent: another payment needs a new review and quote.
                if (resumed == null) {
                    if (kind == SettlementPendingKind.VERIFY) {
                        resetAddAccount()
                    } else {
                        _state.update { it.copy(amountInput = "", payoutQuote = null) }
                    }
                }
                _state.update {
                    it.copy(
                        submitting = false,
                        availablePendingRecord = null,
                        pending = SettlementPendingState(
                            kind = kind,
                            transactionId = outcome.response?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            record = sent,
                        ),
                    )
                }
                _lastNavEvent.value = SettlementNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                // A resume that ends here may have removed the record: refresh the banner and drop the spinner.
                if (resumed != null) checkStoredPendingRecords()
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = if (resumed != null) it.pending?.copy(checking = false) else it.pending,
                        outcomeDialog = SettlementOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = failedTitle(kind),
                            message = outcome.message ?: strings().transactionIncompleteMessage,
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

    private fun applyVerifiedReceipt(txn: AppGetTransactionResponse) {
        val receipt = txn.settlementReceipt
        if (receipt?.kind == AppGetTransactionResponseSettlementReceiptKind.VERIFY &&
            !receipt.verifiedName.isNullOrBlank() &&
            !receipt.verificationRef.isNullOrBlank()
        ) {
            _state.update {
                it.copy(
                    addStep = 2,
                    verifiedName = receipt.verifiedName,
                    verificationRef = receipt.verificationRef,
                    verificationInvalid = false,
                )
            }
            _lastNavEvent.value = SettlementNavEvent.OpenVerified
        } else {
            _state.update {
                it.copy(
                    outcomeDialog = SettlementOutcomeDialogState(
                        status = ReceiptStatus.PENDING,
                        title = strings().verificationPendingTitle,
                        message = txn.message ?: strings().waitingNameMessage,
                    ),
                )
            }
        }
    }
}
