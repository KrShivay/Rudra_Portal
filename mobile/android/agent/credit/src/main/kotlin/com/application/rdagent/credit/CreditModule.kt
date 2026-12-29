package com.application.rdagent.credit

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.ui.AgentLeaveGuard
import com.application.rdagent.common.ui.AgentLeavePolicy
import java.util.WeakHashMap
import kotlinx.coroutines.launch

object CreditModule : AgentModule {
    override val id = "credit"
    override val titleKey = "service.credit.title"
    override val defaultTitle = "Credit"
    override fun localizedTitle(lang: String): String =
        if (lang.equals("hi", ignoreCase = true)) "क्रेडिट" else defaultTitle
    override val icon = Icons.Filled.AddCircle
    override val startRoute: String = CreditRoutes.HOME

    private val viewModels = WeakHashMap<AgentHost, CreditViewModel>()

    private fun viewModelFor(host: AgentHost): CreditViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) {
            CreditViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("credit") })
        }
    }

    /** Takes Confirm off the stack, so Back cannot reach it after a sent request. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, CreditRoutes.PENDING, CreditRoutes.HOME, inclusive = false)
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(CreditRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                if (state.accounts.isEmpty()) {
                    vm.loadAccounts()
                }
                if (!state.depositBanksLoaded) {
                    vm.loadDepositBanks()
                }
            }

            LaunchedEffect(state.tab) {
                if (state.tab == CreditTab.TODAY && state.requests.isEmpty()) {
                    vm.loadRequests()
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    CreditNavEvent.OpenHome -> vm.consumeNavEvent()
                    CreditNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, CreditRoutes.RECEIPT)
                    }
                    CreditNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    CreditNavEvent.OpenDetail -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, CreditRoutes.DETAIL)
                    }
                    CreditNavEvent.SessionExpired, null -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, creditLeavePolicy(state, rememberCreditStrings()))

            CreditHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onOpenDepositBanks = {
                    host.navigator.openService(id, CreditRoutes.DEPOSIT_BANKS)
                },
                onSelectTab = { tab ->
                    vm.selectTab(tab)
                    if (tab == CreditTab.TODAY) {
                        scope.launch { vm.loadRequests() }
                    }
                },
                onRetryAccounts = { scope.launch { vm.loadAccounts() } },
                onSelectAccount = vm::selectAccount,
                onSelectMode = vm::selectMode,
                onAmountChange = vm::updateAmount,
                onDepositDateChange = vm::updateDepositDate,
                onUtrChange = vm::updateUtr,
                onBranchNameChange = vm::updateBranchName,
                onBranchCodeChange = vm::updateBranchCode,
                onRemarksChange = vm::updateRemarks,
                onSlipPicked = vm::setSlip,
                onClearSlip = vm::clearSlip,
                onCancelEdit = vm::cancelEdit,
                onContinueToConfirm = {
                    if (vm.validateForConfirm()) {
                        host.navigator.openService(id, CreditRoutes.CONFIRM)
                    }
                },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissPendingBanner = vm::dismissAvailablePendingBanner,
                onRetryRequests = { scope.launch { vm.loadRequests() } },
                onFilterRequests = { filter -> scope.launch { vm.loadRequests(filter) } },
                onOpenDetail = { reqId -> vm.openDetail(reqId) },
                onEditRequest = { reqId -> scope.launch { vm.startEdit(reqId) } },
                onPromptCancelRequest = vm::promptCancelRequest,
                onCancelRemarksChange = vm::updateCancelRemarks,
                onConfirmCancelRequest = { scope.launch { vm.confirmCancelRequest() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
                onLoadMoreRequests = { scope.launch { vm.loadRequests(loadMore = true) } },
            )
        }

        graph.composable(CreditRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    CreditNavEvent.OpenHome -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, CreditRoutes.HOME)
                    }
                    CreditNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, CreditRoutes.RECEIPT)
                    }
                    CreditNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    CreditNavEvent.OpenDetail, CreditNavEvent.SessionExpired, null -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, creditLeavePolicy(state, rememberCreditStrings()))

            CreditConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onSubmit = { host.scope.launch { vm.submitCreditRequest() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(CreditRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                if (navEvent == CreditNavEvent.OpenReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.completeAndOpen(id, CreditRoutes.RECEIPT)
                } else {
                    vm.consumeNavEvent()
                }
            }

            CreditPendingScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onCheckStatus = { scope.launch { vm.checkPendingStatus() } },
                onDone = {
                    vm.selectTab(CreditTab.TODAY)
                    host.navigator.openService(id, CreditRoutes.HOME)
                },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(CreditRoutes.RECEIPT) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()

            CreditReceiptScreen(
                receiptData = state.receipt,
                onBack = host.navigator::back,
                onDone = {
                    vm.selectTab(CreditTab.NEW_REQUEST)
                    host.navigator.openService(id, CreditRoutes.HOME)
                },
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(CreditRoutes.DETAIL) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm, state.detailId) {
                val reqId = state.detailId ?: state.detail?.id
                if (reqId != null && state.detail == null) {
                    vm.loadDetail(reqId)
                }
            }

            LaunchedEffect(navEvent) {
                if (navEvent == CreditNavEvent.OpenHome) {
                    vm.consumeNavEvent()
                    host.navigator.openService(id, CreditRoutes.HOME)
                } else if (navEvent != CreditNavEvent.OpenDetail) {
                    vm.consumeNavEvent()
                }
            }

            CreditDetailScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetry = {
                    val reqId = state.detailId ?: state.detail?.id
                    if (reqId != null) scope.launch { vm.loadDetail(reqId) }
                },
                onEdit = { reqId -> scope.launch { vm.startEdit(reqId) } },
                onPromptCancel = vm::promptCancelRequest,
                onCancelRemarksChange = vm::updateCancelRemarks,
                onConfirmCancel = { scope.launch { vm.confirmCancelRequest() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(CreditRoutes.DEPOSIT_BANKS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                if (state.depositBanks.isEmpty()) {
                    vm.loadDepositBanks()
                }
            }

            CreditDepositBanksScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadDepositBanks() } },
                onSelectModeFilter = vm::selectDepositModeFilter,
                onOpenBranches = { bank -> scope.launch { vm.openBranches(bank) } },
                onBranchesQueryChange = vm::updateBranchesQuery,
                onSearchBranches = {
                    state.branchesBank?.let { bank ->
                        scope.launch { vm.loadBranches(bank.id, state.branchesQuery, 0L) }
                    }
                },
                onPageBranches = { offset ->
                    state.branchesBank?.let { bank ->
                        scope.launch { vm.loadBranches(bank.id, state.branchesQuery, offset) }
                    }
                },
                onCloseBranches = vm::closeBranches,
                onOpenChallan = { bank -> scope.launch { vm.openChallan(bank) } },
                onRetryProfile = { scope.launch { vm.loadProfileForChallan() } },
                onCloseChallan = vm::closeChallan,
            )
        }
    }
}

internal fun creditLeavePolicy(state: CreditUiState, strings: CreditMessageSet): AgentLeavePolicy? = when {
    state.submitting || state.cancellingId != null -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    state.loadingEdit -> AgentLeavePolicy.Block(strings.leaveFetching)
    else -> null
}
