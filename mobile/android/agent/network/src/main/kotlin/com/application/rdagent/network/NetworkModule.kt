package com.application.rdagent.network

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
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

object NetworkModule : AgentModule {
    override val id = "network"
    override val titleKey = "service.network.title"
    override val defaultTitle = "My network"
    override fun localizedTitle(lang: String): String =
        if (lang.equals("hi", ignoreCase = true)) "मेरा नेटवर्क" else defaultTitle
    override val icon = Icons.Filled.AccountCircle
    override val startRoute: String = NetworkRoutes.HOME

    /** Opens Pending over Home only, so Back can never return to a sent payment's Confirm step. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, NetworkRoutes.PENDING, NetworkRoutes.HOME, inclusive = false)
    }

    private val viewModels = WeakHashMap<AgentHost, NetworkViewModel>()

    private fun viewModelFor(host: AgentHost): NetworkViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) {
            NetworkViewModel(
                host = host,
                pendingRecordsProvider = { host.money.pendingRecords("network") },
            )
        }
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(NetworkRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                if (!state.profileLoaded && !state.loadingProfile) {
                    vm.loadProfile()
                }
            }

            LaunchedEffect(state.kind, state.profileLoaded, state.canSend) {
                if (state.profileLoaded) {
                    vm.loadHistory()
                    if (state.canSend && (state.kind == NetworkKind.CREDIT || state.kind == NetworkKind.REVERSAL)) {
                        vm.searchMembers()
                    }
                }
            }

            LaunchedEffect(state.memberSearch) {
                if (state.profileLoaded && state.canSend && (state.kind == NetworkKind.CREDIT || state.kind == NetworkKind.REVERSAL)) {
                    delay(300L)
                    vm.searchMembers(search = state.memberSearch, cursor = null)
                }
            }

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    NetworkNavEvent.OpenConfirm -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, NetworkRoutes.CONFIRM)
                    }
                    NetworkNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is NetworkNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, NetworkRoutes.receipt(event.transferId))
                    }
                    null -> Unit
                }
            }

            AgentLeaveGuard(host.navigator, networkLeavePolicy(state, rememberNetworkStrings()))

            NetworkHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onSelectKind = vm::selectKind,
                onMemberSearchChange = vm::updateMemberSearch,
                onRetryMembers = { scope.launch { vm.searchMembers() } },
                onSelectMember = vm::selectMember,
                onSelectReversalMember = vm::selectReversalMember,
                onClearReversalMember = vm::clearReversalMember,
                onNextMembersPage = { scope.launch { vm.nextMembersPage() } },
                onResetMembersPage = { scope.launch { vm.resetMembersPage() } },
                onIdentifierChange = vm::updateIdentifier,
                onAmountChange = vm::updateAmount,
                onRemarksChange = vm::updateRemarks,
                onReviewAndQuote = { scope.launch { vm.reviewAndQuote() } },
                onSelectDirectionFilter = { filter -> scope.launch { vm.selectDirectionFilter(filter) } },
                onRefreshHistory = { scope.launch { vm.loadHistory() } },
                onPreviousHistoryPage = { scope.launch { vm.previousHistoryPage() } },
                onNextHistoryPage = { scope.launch { vm.nextHistoryPage() } },
                onOpenTransfer = { transferId ->
                    host.navigator.openService(id, NetworkRoutes.receipt(transferId))
                },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(NetworkRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    NetworkNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is NetworkNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, NetworkRoutes.receipt(event.transferId))
                    }
                    NetworkNavEvent.OpenConfirm,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, networkLeavePolicy(state, rememberNetworkStrings()))

            NetworkConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onAuthorizeTransfer = { host.scope.launch { vm.submitTransfer() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(NetworkRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    is NetworkNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, NetworkRoutes.receipt(event.transferId))
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, networkLeavePolicy(state, rememberNetworkStrings()))
            val statusId = state.pending?.statusId
            val poller = statusId?.let { vm.pendingPoller(it) }
            if (poller != null) {
                ForegroundPendingStatus(poller) { vm.checkPendingStatus(automatic = true) }
            }

            NetworkPendingScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onCheckStatus = {
                    val pending = state.pending
                    host.scope.launch {
                        if (poller != null) {
                            poller.checkNow { vm.checkPendingStatus() }
                        } else {
                            vm.resumePending(pending?.record ?: state.availablePendingRecord)
                        }
                    }
                },
                onRetryReversal = { host.scope.launch { vm.retryPendingReversal() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(
            route = NetworkRoutes.RECEIPT,
            arguments = listOf(navArgument("transferId") { type = NavType.StringType }),
        ) { backStackEntry ->
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            val transferId = backStackEntry.arguments?.getString("transferId").orEmpty()

            LaunchedEffect(transferId) {
                if (transferId.isNotBlank()) vm.loadTransferDetail(transferId)
            }

            NetworkReceiptScreen(
                state = state,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadTransferDetail(transferId) } },
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }
    }
}
