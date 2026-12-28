package com.application.rdagent.recharge

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Phone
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
import com.application.rdagent.common.ui.ForegroundPendingStatus
import com.application.rdagent.common.ui.rememberLocationSubmitGate
import java.util.WeakHashMap
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object RechargeModule : AgentModule {
    override val id = "recharge"
    override val titleKey = "service.recharge.title"
    override val defaultTitle = "Recharge"
    override fun localizedTitle(lang: String): String =
        if (lang.equals("hi", ignoreCase = true)) "रीचार्ज" else defaultTitle
    override val icon = Icons.Filled.Phone
    override val startRoute: String = RechargeRoutes.HOME

    /** Opens Pending over Home only, so Back can never return to a sent payment's Confirm step. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, RechargeRoutes.PENDING, RechargeRoutes.HOME, inclusive = false)
    }

    private val viewModels = WeakHashMap<AgentHost, RechargeViewModel>()

    private fun viewModelFor(host: AgentHost): RechargeViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) { RechargeViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("recharge") }) }
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(RechargeRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberRechargeStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                if (state.operators.isEmpty() && !state.loadingCatalogue) {
                    vm.loadCatalogue()
                }
            }

            // Debounced lookup on valid 10-digit mobile number or DTH account
            LaunchedEffect(state.number, state.kind, state.operators.size) {
                if (state.operators.isEmpty()) return@LaunchedEffect
                if (state.kind == RechargeKind.DTH && RechargeValidation.DTH_REGEX.matches(state.number)) {
                    delay(350)
                    vm.lookupNumber(state.number)
                } else if (state.kind != RechargeKind.DTH && RechargeValidation.MOBILE_REGEX.matches(state.number)) {
                    delay(350)
                    vm.lookupNumber(state.number)
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    is RechargeNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is RechargeNavEvent.OpenReceipt,
                    RechargeNavEvent.BackToHome,
                    RechargeNavEvent.SessionExpired,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            LaunchedEffect(state.homeTab) {
                if (state.homeTab == RechargeHomeTab.TODAY) vm.loadToday()
            }

            AgentLeaveGuard(host.navigator, rechargeLeavePolicy(state, strings))

            RechargeHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetryCatalogue = { scope.launch { vm.loadCatalogue() } },
                onSelectKind = { kind -> scope.launch { vm.selectKind(kind) } },
                onNumberChange = vm::updateNumber,
                onSelectOperator = { code ->
                    vm.selectOperator(code)
                    scope.launch { vm.reloadSuggestions() }
                },
                onSelectCircle = { code ->
                    vm.selectCircle(code)
                    scope.launch { vm.reloadSuggestions() }
                },
                onEmailChange = vm::updateEmail,
                onAmountChange = vm::updateAmount,
                onApplySuggestion = vm::applySuggestedAmount,
                onCheckDthInfo = { scope.launch { vm.fetchDthCustomerInfo(strings) } },
                onBrowsePlans = {
                    scope.launch { vm.loadPlans() }
                    host.navigator.openService(id, RechargeRoutes.PLANS)
                },
                onContinueToConfirm = {
                    if (vm.validateForConfirm(strings)) {
                        host.navigator.openService(id, RechargeRoutes.CONFIRM)
                    }
                },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissPendingBanner = vm::dismissAvailablePendingBanner,
                onDismissOutcome = vm::dismissOutcomeDialog,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
                onSelectTab = vm::selectHomeTab,
                onRefreshToday = { scope.launch { vm.loadToday() } },
                onLoadMoreToday = { scope.launch { vm.loadToday(state.todayNextCursor) } },
                onOpenTodayReceipt = { txnId -> host.navigator.openService("dashboard", "dashboard/receipt/$txnId") },
            )
        }

        graph.composable(RechargeRoutes.PLANS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()

            LaunchedEffect(vm) {
                if (state.plans.isEmpty() && !state.plansLoading) {
                    vm.loadPlans()
                }
            }

            RechargePlansScreen(
                state = state,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadPlans() } },
                onSearchChange = vm::updatePlanSearchQuery,
                onSelectCategory = vm::selectPlanCategory,
                onSelectPlan = { plan ->
                    vm.pickPlan(plan)
                    host.navigator.back()
                },
            )
        }

        graph.composable(RechargeRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberRechargeStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    is RechargeNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    RechargeNavEvent.BackToHome -> {
                        vm.consumeNavEvent()
                        host.navigator.back()
                    }
                    is RechargeNavEvent.OpenReceipt,
                    RechargeNavEvent.SessionExpired,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            val gatedPay = rememberLocationSubmitGate {
                host.scope.launch { vm.submitPayment() }
            }

            AgentLeaveGuard(host.navigator, rechargeLeavePolicy(state, strings))

            RechargeConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onPay = gatedPay,
                onDismissOutcome = vm::dismissOutcomeDialog,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(RechargeRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberRechargeStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            AgentLeaveGuard(host.navigator, rechargeLeavePolicy(state, strings))
            val transactionId = state.pending?.transactionId
            val poller = transactionId?.let { vm.pendingPoller(it) }
            if (transactionId != null && poller != null) {
                ForegroundPendingStatus(poller) { vm.checkPendingStatusById(transactionId, automatic = true) }
            }

            RechargePendingScreen(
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
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }
    }
}
