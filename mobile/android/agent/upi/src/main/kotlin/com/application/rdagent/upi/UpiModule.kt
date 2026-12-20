package com.application.rdagent.upi

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Share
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
import java.util.WeakHashMap
import kotlinx.coroutines.launch

object UpiModule : AgentModule {
    override val id = "upi"
    override val titleKey = "service.upi.title"
    override val defaultTitle = "UPI"
    override val icon = Icons.Filled.Share
    override val startRoute: String = UpiRoutes.HOME

    private val viewModels = WeakHashMap<AgentHost, UpiViewModel>()

    private fun viewModelFor(host: AgentHost): UpiViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) {
            UpiViewModel(
                host = host,
                pendingRecordsProvider = { host.money.pendingRecords("upi") },
                langProvider = { host.language.value },
            )
        }
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(
            route = "${UpiRoutes.HOME}?amount={amount}",
            arguments = listOf(
                navArgument("amount") {
                    type = NavType.StringType
                    nullable = true
                    defaultValue = null
                },
            ),
        ) { backStackEntry ->
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode
            val handoffAmount = backStackEntry.arguments?.getString("amount")?.toLongOrNull()

            LaunchedEffect(vm, handoffAmount) {
                vm.checkStoredPendingRecords()
                if (handoffAmount != null && handoffAmount > 0L) {
                    vm.prefillFromHandoff(handoffAmount)
                }
                if (state.limits == null && !state.loadingLimits) {
                    vm.loadLimits()
                }
                if (state.dynamicQrLimits == null && !state.loadingDynamicQrLimits) {
                    vm.loadDynamicQrLimits()
                }
            }

            LaunchedEffect(state.tab) {
                if (state.tab == UpiTab.HISTORY && state.historyItems.isEmpty() && !state.loadingHistory) {
                    vm.loadHistory()
                }
                if (state.tab == UpiTab.DYNAMIC_QR && state.dynamicQrLimits == null && !state.loadingDynamicQrLimits) {
                    vm.loadDynamicQrLimits()
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    UpiNavEvent.OpenConfirm -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, UpiRoutes.CONFIRM)
                    }
                    UpiNavEvent.OpenQrPanel -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, UpiRoutes.QR_PANEL)
                    }
                    UpiNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, UpiRoutes.RECEIPT)
                    }
                    UpiNavEvent.SessionExpired, null -> vm.consumeNavEvent()
                }
            }

            UpiHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onSelectTab = { tab ->
                    vm.selectTab(tab)
                    if (tab == UpiTab.HISTORY) {
                        scope.launch { vm.loadHistory() }
                    }
                },
                onRetryLimits = { scope.launch { vm.loadLimits() } },
                onMobileChange = vm::updateCustomerMobile,
                onAmountChange = vm::updateAmount,
                onQuickAmountSelect = vm::selectQuickAmount,
                onReview = { scope.launch { vm.requestQuoteAndContinue() } },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissPendingBanner = vm::dismissAvailablePendingBanner,
                onRetryHistory = { scope.launch { vm.loadHistory() } },
                onFilterHistory = { status -> scope.launch { vm.loadHistory(statusFilter = status, cursor = null) } },
                onLoadMoreHistory = {
                    state.historyNextCursor?.let { cursor ->
                        scope.launch { vm.loadHistory(cursor = cursor) }
                    }
                },
                onOpenHistoryItem = vm::openHistoryItem,
                onRetryDynamicQrLimits = { scope.launch { vm.loadDynamicQrLimits() } },
                onDynamicQrAmountChange = vm::updateDynamicQrAmount,
                onDynamicQrQuickAmount = vm::applyDynamicQrQuickAmount,
                onSubmitDynamicQr = { host.scope.launch { vm.submitDynamicQr() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(UpiRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    UpiNavEvent.OpenQrPanel -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, UpiRoutes.QR_PANEL)
                    }
                    UpiNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, UpiRoutes.RECEIPT)
                    }
                    UpiNavEvent.OpenConfirm, UpiNavEvent.SessionExpired, null -> vm.consumeNavEvent()
                }
            }

            UpiConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onConsentChange = vm::setConsent,
                onGenerateQr = { host.scope.launch { vm.generateQr() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(UpiRoutes.QR_PANEL) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()

            LaunchedEffect(navEvent) {
                if (navEvent == UpiNavEvent.OpenReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.openService(id, UpiRoutes.RECEIPT)
                } else {
                    vm.consumeNavEvent()
                }
            }

            UpiQrPanelScreen(
                state = state,
                onBack = host.navigator::back,
                onRefreshStatus = { scope.launch { vm.refreshActiveCollection() } },
                onCancelQr = { scope.launch { vm.cancelActiveCollection() } },
                onRetryDynamicQr = { host.scope.launch { vm.retryDynamicQr() } },
                onViewReceipt = vm::openReceiptForActive,
                onDone = {
                    vm.clearActiveAndStartNew()
                    vm.selectTab(UpiTab.WITHDRAW)
                    host.navigator.openService(id, UpiRoutes.HOME)
                },
            )
        }

        graph.composable(UpiRoutes.RECEIPT) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()

            UpiReceiptScreen(
                collection = state.receiptCollection,
                onBack = host.navigator::back,
                onDone = {
                    vm.clearActiveAndStartNew()
                    vm.selectTab(UpiTab.WITHDRAW)
                    host.navigator.openService(id, UpiRoutes.HOME)
                },
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }
    }
}
