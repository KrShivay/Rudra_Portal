package com.application.rdagent.cms

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ShoppingCart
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
import com.application.rdagent.common.api.generated.AppGetCmsDepositionResponseStatus
import com.application.rdagent.common.ui.AgentLeaveGuard
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.rememberLocationSubmitGate
import java.util.WeakHashMap
import kotlinx.coroutines.launch

object CmsModule : AgentModule {
    override val id = "cms"
    override val titleKey = "service.cms.title"
    override val defaultTitle = "Cash collection"
    override fun localizedTitle(lang: String): String = CmsStrings.forLang(lang).title
    override val icon = Icons.Filled.ShoppingCart
    override val startRoute: String = CmsRoutes.HOME

    private val viewModels = WeakHashMap<AgentHost, CmsViewModel>()

    private fun viewModelFor(host: AgentHost): CmsViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) { CmsViewModel(host) }
    }

    /** Takes Amount and Confirm off the stack, so Back cannot reach a live Confirm. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, CmsRoutes.PENDING, CmsRoutes.HOME, inclusive = false)
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(CmsRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            val strings = rememberCmsStrings()
            AgentLeaveGuard(host.navigator, cmsLeavePolicy(state, strings))

            LaunchedEffect(state.activeTab) {
                if (state.activeTab == CmsTab.TODAY) vm.loadToday()
            }

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                if (state.billers.isEmpty() && !state.billersLoading) {
                    vm.loadBillers()
                }
            }

            LaunchedEffect(state.activeTab, state.pickupCode) {
                if (state.activeTab == CmsTab.CASH_PICKUP &&
                    state.pickupCode.length == 7 &&
                    state.pickupEmployee == null &&
                    !state.pickupLookingUp &&
                    state.pickupDeposition == null
                ) {
                    vm.lookupPickupEmployee()
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    CmsNavEvent.OpenAmount -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, CmsRoutes.AMOUNT)
                    }
                    CmsNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    CmsNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, CmsRoutes.RECEIPT)
                    }
                    CmsNavEvent.OpenHistoryReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, CmsRoutes.RECEIPT)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            val gatedPickupProceed = rememberLocationSubmitGate {
                host.scope.launch { vm.proceedPickupToTpin() }
            }
            val gatedPickupRetry = rememberLocationSubmitGate {
                host.scope.launch { vm.retryPickupDeposition() }
            }

            CmsHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onSelectTab = vm::selectTab,
                onRetryBillers = { scope.launch { vm.loadBillers() } },
                onSelectBiller = vm::selectBiller,
                onFieldChange = vm::updateField,
                onFetchReference = { scope.launch { vm.fetchReference() } },
                onOpenReports = { host.navigator.openService(id, CmsRoutes.REPORTS) },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissPendingBanner = vm::dismissPendingBanner,
                onDismissOutcome = vm::dismissOutcomeDialog,
                onPickupCodeChange = vm::updatePickupCode,
                onPickupAmountChange = vm::updatePickupAmount,
                onPickupProceed = gatedPickupProceed,
                onPickupBack = vm::resetPickup,
                onPickupRetryTpin = gatedPickupRetry,
                onPickupCheckPending = { scope.launch { vm.checkPickupByKey() } },
                onPickupOtpChange = vm::updatePickupOtp,
                onPickupVerifyOtp = { scope.launch { vm.verifyPickupOtp() } },
                onPickupResendOtp = { scope.launch { vm.resendPickupOtp() } },
                onPickupRestart = vm::resetPickup,
                onRefreshToday = { scope.launch { vm.loadToday() } },
                onLoadMoreToday = { scope.launch { vm.loadToday(loadMore = true) } },
                onOpenTodayPayment = { paymentId -> scope.launch { vm.openReportPayment(paymentId) } },
            )
        }

        graph.composable(CmsRoutes.AMOUNT) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                if (navEvent == CmsNavEvent.OpenConfirm) {
                    vm.consumeNavEvent()
                    host.navigator.openService(id, CmsRoutes.CONFIRM)
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, cmsLeavePolicy(state, rememberCmsStrings()))

            CmsAmountScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onAmountChange = vm::updateAmountInput,
                onContinue = { scope.launch { vm.requestQuote() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
                sessionLocked = sessionState !is SessionState.Active,
            )
        }

        graph.composable(CmsRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    CmsNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, CmsRoutes.RECEIPT)
                    }
                    CmsNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            val gatedPay = rememberLocationSubmitGate {
                host.scope.launch { vm.submitPayment() }
            }

            AgentLeaveGuard(host.navigator, cmsLeavePolicy(state, rememberCmsStrings()))

            CmsConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onConfirmPay = gatedPay,
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(CmsRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                if (navEvent == CmsNavEvent.OpenReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.completeAndOpen(id, CmsRoutes.RECEIPT)
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            CmsPendingScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onCheckStatus = { scope.launch { vm.checkPendingStatus() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(CmsRoutes.RECEIPT) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()

            CmsReceiptScreen(
                state = state,
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(CmsRoutes.REPORTS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()

            // Every opening reloads, so an earlier day's rows do not stay.
            LaunchedEffect(vm) {
                vm.loadReports()
            }

            LaunchedEffect(navEvent) {
                if (navEvent == CmsNavEvent.OpenHistoryReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.openService(id, CmsRoutes.RECEIPT)
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            CmsReportsScreen(
                state = state,
                onBack = host.navigator::back,
                onRangeChange = { range -> scope.launch { vm.loadReports(range) } },
                onRetry = { scope.launch { vm.loadReports() } },
                onLoadMore = { scope.launch { vm.loadReports(loadMore = true) } },
                onSelectPayment = { paymentId -> scope.launch { vm.openReportPayment(paymentId) } },
            )
        }
    }
}

internal fun cmsLeavePolicy(state: CmsUiState, strings: CmsMessageSet): AgentLeavePolicy? = when {
    state.submitting || state.pickupVerifying || state.pickupResending -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    state.fetchingReference || state.quoting || state.pickupQuoting -> AgentLeavePolicy.Block(strings.leaveFetching)
    state.pickupDeposition?.challenge != null &&
        state.pickupDeposition.status == AppGetCmsDepositionResponseStatus.PENDING ->
        AgentLeavePolicy.Confirm(strings.leaveOtp)
    else -> null
}
