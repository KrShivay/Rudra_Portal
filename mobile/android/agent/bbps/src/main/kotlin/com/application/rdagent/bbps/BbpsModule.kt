package com.application.rdagent.bbps

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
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
import com.application.rdagent.common.ui.rememberLocationSubmitGate
import java.util.WeakHashMap
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object BbpsModule : AgentModule {
    override val id = "bbps"
    override val titleKey = "service.bbps.title"
    override val defaultTitle = "Bill payments"
    override fun localizedTitle(lang: String): String = BbpsStrings.forLang(lang).title
    override val icon = Icons.Filled.Build
    override val startRoute: String = BbpsRoutes.HOME

    /** Opens Pending over Home only, so Back can never return to a sent payment's Confirm step. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, BbpsRoutes.PENDING, BbpsRoutes.HOME, inclusive = false)
    }

    private val viewModels = WeakHashMap<AgentHost, BbpsViewModel>()

    private fun viewModelFor(host: AgentHost): BbpsViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) { BbpsViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("bbps") }) }
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(BbpsRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberBbpsStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                vm.loadConsent()
            }

            LaunchedEffect(state.homeTab, state.consentStatus) {
                if (state.consentStatus != BbpsConsentStatus.ACCEPTED) return@LaunchedEffect
                when (state.homeTab) {
                    BbpsHomeTab.PAY -> if (state.categories.isEmpty() && !state.categoriesLoading) vm.loadCategories()
                    BbpsHomeTab.TODAY -> vm.loadTodayPayments()
                    BbpsHomeTab.COMPLAINTS -> vm.loadComplaints()
                }
            }

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    is BbpsNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is BbpsNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, BbpsRoutes.receipt(event.transactionId))
                    }
                    else -> if (navEvent != null) vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, bbpsLeavePolicy(state, strings))

            BbpsCategoriesScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadCategories() } },
                onRetryConsent = { scope.launch { vm.loadConsent(force = true) } },
                onConsentCheckedChange = vm::updateConsentChecked,
                onSubmitConsent = { scope.launch { vm.submitConsent(strings) } },
                onSelectTab = vm::selectHomeTab,
                onSelectCategory = { code ->
                    vm.selectCategory(code)
                    host.navigator.openService(id, BbpsRoutes.billers(code))
                },
                onRefreshToday = { scope.launch { vm.loadTodayPayments() } },
                onLoadMoreToday = { scope.launch { vm.loadTodayPayments(state.todayNextCursor) } },
                onOpenReceipt = { txnId -> host.navigator.openService(id, BbpsRoutes.receipt(txnId)) },
                onRaiseComplaint = { txnId -> scope.launch { vm.openRaiseComplaint(txnId) } },
                onDismissRaiseComplaint = vm::dismissRaiseComplaint,
                onRetryComplaintReasons = { scope.launch { vm.loadComplaintReasons() } },
                onComplaintDispositionChange = vm::updateComplaintDisposition,
                onComplaintDescriptionChange = vm::updateComplaintDescription,
                onSubmitComplaint = { scope.launch { vm.submitComplaint(strings) } },
                onComplaintSearchChange = vm::updateComplaintSearchDraft,
                onApplyComplaintSearch = { scope.launch { vm.applyComplaintSearch() } },
                onSelectComplaintStatus = { status -> scope.launch { vm.selectComplaintStatus(status) } },
                onClearComplaintFilters = { scope.launch { vm.clearComplaintFilters() } },
                onRefreshComplaints = { scope.launch { vm.loadComplaints() } },
                onLoadMoreComplaints = {
                    val cursor = state.complaintsNextCursor ?: return@BbpsCategoriesScreen
                    scope.launch { vm.loadComplaints(cursor = cursor) }
                },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(
            route = BbpsRoutes.BILLERS_PATTERN,
            arguments = listOf(navArgument(BbpsRoutes.BILLERS_ARG_CATEGORY) { type = NavType.StringType }),
        ) { backStackEntry ->
            val category = backStackEntry.arguments?.getString(BbpsRoutes.BILLERS_ARG_CATEGORY).orEmpty()
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()

            LaunchedEffect(category, state.billerSearchQuery) {
                if (state.billerSearchQuery.trim().length >= 2) delay(300)
                vm.loadBillers(categoryCode = category, query = state.billerSearchQuery)
            }

            BbpsBillersScreen(
                state = state,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadBillers(category) } },
                onSearchChange = vm::updateBillerSearchQuery,
                onSelectBiller = { billerId ->
                    vm.selectBiller(billerId)
                    host.navigator.openService(id, BbpsRoutes.pay(billerId))
                },
                onLoadMore = {
                    val cursor = state.billersNextCursor ?: return@BbpsBillersScreen
                    scope.launch { vm.loadBillers(category, cursor = cursor) }
                },
            )
        }

        graph.composable(
            route = BbpsRoutes.PAY_PATTERN,
            arguments = listOf(navArgument(BbpsRoutes.PAY_ARG_BILLER_ID) { type = NavType.StringType }),
        ) { backStackEntry ->
            val billerId = backStackEntry.arguments?.getString(BbpsRoutes.PAY_ARG_BILLER_ID).orEmpty()
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(billerId) {
                vm.selectBiller(billerId)
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    BbpsNavEvent.OpenPayer -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, BbpsRoutes.PAYER)
                    }
                    BbpsNavEvent.OpenConfirm -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, BbpsRoutes.CONFIRM)
                    }
                    BbpsNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    BbpsNavEvent.RequireConsent -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, BbpsRoutes.HOME)
                    }
                    is BbpsNavEvent.OpenReceipt -> {
                        val txnId = (navEvent as BbpsNavEvent.OpenReceipt).transactionId
                        vm.consumeNavEvent()
                        host.navigator.openService(id, BbpsRoutes.receipt(txnId))
                    }
                    BbpsNavEvent.SessionExpired,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, bbpsLeavePolicy(state, rememberBbpsStrings()))

            BbpsPayScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onParamChange = vm::updateParam,
                onAmountChange = vm::updateAmount,
                onUseBillAmount = vm::applyFetchedBillAmount,
                onFetchBill = { scope.launch { vm.fetchBill() } },
                onReviewPayment = { scope.launch { vm.prepareReview() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(BbpsRoutes.PAYER) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()

            LaunchedEffect(state.payerValues.pinCode) {
                if (BbpsValidation.PIN_REGEX.matches(state.payerValues.pinCode)) {
                    vm.lookupPostalCode(state.payerValues.pinCode)
                }
            }

            LaunchedEffect(navEvent) {
                if (navEvent is BbpsNavEvent.OpenConfirm) {
                    vm.consumeNavEvent()
                    host.navigator.openService(id, BbpsRoutes.CONFIRM)
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, bbpsPayerLeavePolicy(state, rememberBbpsStrings()))

            BbpsPayerScreen(
                state = state,
                onBack = host.navigator::back,
                onUpdate = vm::updatePayerField,
                onContinue = { vm.validatePayerForConfirm() },
            )
        }

        graph.composable(BbpsRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    is BbpsNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    is BbpsNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, BbpsRoutes.receipt(event.transactionId))
                    }
                    BbpsNavEvent.RequireConsent -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, BbpsRoutes.HOME)
                    }
                    else -> if (event != null) vm.consumeNavEvent()
                }
            }

            val gatedPay = rememberLocationSubmitGate {
                host.scope.launch { vm.submitPayment() }
            }

            AgentLeaveGuard(host.navigator, bbpsLeavePolicy(state, rememberBbpsStrings()))

            BbpsConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onPay = gatedPay,
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(BbpsRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (val event = navEvent) {
                    is BbpsNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, BbpsRoutes.receipt(event.transactionId))
                    }
                    BbpsNavEvent.RequireConsent -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, BbpsRoutes.HOME)
                    }
                    else -> if (event != null) vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, bbpsLeavePolicy(state, rememberBbpsStrings()))
            val transactionId = state.pending?.transactionId
            val poller = transactionId?.let { vm.pendingPoller(it) }
            if (transactionId != null && poller != null) {
                ForegroundPendingStatus(poller) { vm.checkPendingStatusById(transactionId, automatic = true) }
            }

            BbpsPendingScreen(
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
            route = BbpsRoutes.RECEIPT_PATTERN,
            arguments = listOf(navArgument(BbpsRoutes.RECEIPT_ARG_TXN_ID) { type = NavType.StringType }),
        ) { backStackEntry ->
            val txnId = backStackEntry.arguments?.getString(BbpsRoutes.RECEIPT_ARG_TXN_ID).orEmpty()
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberBbpsStrings()

            LaunchedEffect(txnId) {
                vm.loadReceipt(txnId)
            }

            BbpsReceiptScreen(
                state = state,
                onBack = host.navigator::back,
                onRetry = { scope.launch { vm.loadReceipt(txnId) } },
                onRaiseComplaint = { scope.launch { vm.openRaiseComplaint(txnId) } },
                onDismissRaiseComplaint = vm::dismissRaiseComplaint,
                onRetryComplaintReasons = { scope.launch { vm.loadComplaintReasons() } },
                onComplaintDispositionChange = vm::updateComplaintDisposition,
                onComplaintDescriptionChange = vm::updateComplaintDescription,
                onSubmitComplaint = {
                    scope.launch {
                        if (vm.submitComplaint(strings)) {
                            host.navigator.openService(id, BbpsRoutes.HOME)
                        }
                    }
                },
            )
        }
    }
}
