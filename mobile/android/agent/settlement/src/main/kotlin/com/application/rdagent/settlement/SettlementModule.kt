package com.application.rdagent.settlement

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBox
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavType
import androidx.navigation.compose.composable
import androidx.navigation.navArgument
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.ui.AgentLeaveGuard
import com.application.rdagent.common.ui.ForegroundPendingStatus
import java.util.WeakHashMap
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object SettlementModule : AgentModule {
    override val id = "settlement"
    override val titleKey = "service.settlement.title"
    override val defaultTitle = "Settlement"
    override fun localizedTitle(lang: String): String = SettlementStrings.forLang(lang).title
    override val icon = Icons.Filled.AccountBox
    override val startRoute: String = SettlementRoutes.HOME

    private val viewModels = WeakHashMap<AgentHost, SettlementViewModel>()

    private fun viewModelFor(host: AgentHost): SettlementViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) {
            SettlementViewModel(
                host = host,
                pendingRecordsProvider = { host.money.pendingRecords("settlement") },
            )
        }
    }

    /** Opens Pending over Home only, so Back can never return to a sent payment's Confirm step. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, SettlementRoutes.PENDING, SettlementRoutes.HOME, inclusive = false)
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(SettlementRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val strings = rememberSettlementStrings()
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                if (state.accountsData == null && !state.loadingAccounts) {
                    vm.loadAccounts()
                }
            }

            LaunchedEffect(state.tab) {
                if (state.tab == SettlementTab.TODAY) {
                    vm.loadTodayTransactions()
                }
            }

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    SettlementNavEvent.OpenPayoutConfirm -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, SettlementRoutes.PAYOUT_CONFIRM)
                    }
                    SettlementNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is SettlementNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, SettlementRoutes.receipt(event.transactionId))
                    }
                    SettlementNavEvent.OpenVerified -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, SettlementRoutes.ADD_ACCOUNT)
                    }
                    SettlementNavEvent.CloseAddAccount,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, settlementLeavePolicy(state.copy(otpPrompt = null), strings))

            SettlementHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                sessionLocked = sessionState !is SessionState.Active,
                onSelectTab = vm::selectTab,
                onRetryAccounts = { scope.launch { vm.loadAccounts() } },
                onRefreshToday = { scope.launch { vm.loadTodayTransactions() } },
                onSelectAccount = vm::selectAccount,
                onAmountChange = vm::updateAmount,
                onApplyAvailable = vm::applyAvailableToSettle,
                onSelectMode = vm::selectMode,
                onReviewPayout = { scope.launch { vm.requestPayoutQuote() } },
                onOpenAddAccount = {
                    vm.resetAddAccount()
                    host.navigator.openService(id, SettlementRoutes.ADD_ACCOUNT)
                },
                onDeleteAccount = vm::requestDeleteAccount,
                onConfirmDeleteAccount = { accountId -> host.scope.launch { vm.deleteAccount(accountId) } },
                onCancelDeleteAccount = vm::cancelDeleteAccount,
                onOpenTransaction = { txnId ->
                    host.navigator.openService(id, SettlementRoutes.receipt(txnId))
                },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(SettlementRoutes.PAYOUT_CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val strings = rememberSettlementStrings()
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(state.payoutQuote?.quoteRef) {
                while (state.payoutQuote != null && !state.quoteExpired) {
                    vm.refreshQuoteCountdown()
                    delay(1_000L)
                }
            }

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    SettlementNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is SettlementNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, SettlementRoutes.receipt(event.transactionId))
                    }
                    SettlementNavEvent.OpenPayoutConfirm,
                    SettlementNavEvent.OpenVerified,
                    SettlementNavEvent.CloseAddAccount,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, settlementLeavePolicy(state.copy(otpPrompt = null), strings))

            SettlementPayoutConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRefreshQuote = { scope.launch { vm.requestPayoutQuote() } },
                onAuthorizePayout = { host.scope.launch { vm.submitPayout() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(SettlementRoutes.ADD_ACCOUNT) {
            val vm = remember(host) { viewModelFor(host) }
            val strings = rememberSettlementStrings()
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(state.ifscInput) {
                if (SettlementValidation.IFSC_REGEX.matches(state.ifscInput) &&
                    state.ifscBank?.ifsc != state.ifscInput
                ) {
                    delay(250L)
                    vm.lookupIfsc(state.ifscInput)
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    SettlementNavEvent.CloseAddAccount -> {
                        vm.consumeNavEvent()
                        host.navigator.back()
                    }
                    SettlementNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            LaunchedEffect(state.otpPrompt?.otpSent, state.otpPrompt?.challengeId) {
                while (state.otpPrompt?.otpSent == true &&
                    ((state.otpPrompt?.expiresRemainingSeconds ?: 0L) > 0L || (state.otpPrompt?.resendRemainingSeconds ?: 0L) > 0L)
                ) {
                    delay(1_000L)
                    vm.tickOtpTimers()
                }
            }

            AgentLeaveGuard(host.navigator, settlementLeavePolicy(state, strings))

            AddAccountScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onSelectAddMode = vm::selectAddMode,
                onBankNameChange = vm::updateBankName,
                onIfscChange = vm::updateIfsc,
                onRetryIfsc = { scope.launch { vm.lookupIfsc() } },
                onOpenDirectory = { scope.launch { vm.openBankDirectory() } },
                onCloseDirectory = vm::closeBankDirectory,
                onSelectDirectoryBank = { bank -> scope.launch { vm.selectDirectoryBank(bank) } },
                onSelectDirectoryState = { st -> scope.launch { vm.selectDirectoryState(st) } },
                onSelectDirectoryDistrict = { dist -> scope.launch { vm.selectDirectoryDistrict(dist) } },
                onSelectDirectoryBranch = { br -> scope.launch { vm.selectDirectoryBranch(br) } },
                onAccountNumberChange = vm::updateAccountNumber,
                onConfirmAccountNumberChange = vm::updateConfirmAccountNumber,
                onHolderNameChange = vm::updateHolderName,
                onManualSlipPicked = vm::setManualSlip,
                onClearManualSlip = vm::clearManualSlip,
                onNextToVerifyQuote = { scope.launch { vm.proceedToVerifyQuote() } },
                onBackToDetails = vm::backFromVerifyStep,
                onVerifyAccount = { host.scope.launch { vm.submitVerifyAccount() } },
                onConfirmAdd = { scope.launch { vm.confirmAddAccount() } },
                onSendOtp = { scope.launch { vm.sendQuickAddOtp() } },
                onOtpCodeChange = vm::updateOtpCode,
                onVerifyOtp = { scope.launch { vm.verifyQuickAddOtp() } },
                onSubmitManual = { host.scope.launch { vm.submitManualAccount() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(SettlementRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    is SettlementNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, SettlementRoutes.receipt(event.transactionId))
                    }
                    SettlementNavEvent.OpenVerified -> {
                        vm.consumeNavEvent()
                        host.navigator.openServicePopUpTo(id, SettlementRoutes.ADD_ACCOUNT, SettlementRoutes.HOME, inclusive = false)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            val transactionId = state.pending?.transactionId
            val poller = transactionId?.let { vm.pendingPoller(it) }
            if (transactionId != null && poller != null) {
                ForegroundPendingStatus(poller) { vm.checkPendingStatusById(transactionId, automatic = true) }
            }

            SettlementPendingScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onCheckStatus = {
                    host.scope.launch {
                        if (transactionId != null && poller != null) {
                            poller.checkNow { vm.checkPendingStatusById(transactionId) }
                        } else {
                            vm.resumePending(state.pending?.record ?: state.availablePendingRecord)
                        }
                    }
                },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(
            route = SettlementRoutes.RECEIPT,
            arguments = listOf(navArgument("transactionId") { type = NavType.StringType }),
        ) { backStackEntry ->
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            val txnId = backStackEntry.arguments?.getString("transactionId").orEmpty()

            LaunchedEffect(txnId) {
                if (txnId.isNotBlank()) vm.loadReceipt(txnId)
            }

            SettlementReceiptScreen(
                state = state,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadReceipt(txnId) } },
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }
    }
}
