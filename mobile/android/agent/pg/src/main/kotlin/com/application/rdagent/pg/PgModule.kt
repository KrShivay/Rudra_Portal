package com.application.rdagent.pg

import android.content.Context
import android.net.Uri
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentModule
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponseStatus
import com.application.rdagent.common.ui.AgentLeaveGuard
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.ForegroundPendingStatus
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.money.PendingMoneyRecord
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme
import java.util.WeakHashMap
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object PgModule : AgentModule {
    override val id = "pg"
    override val titleKey = "service.pg.title"
    override val defaultTitle = "Card payments"
    override fun localizedTitle(lang: String): String = PgStrings.forLang(lang).title
    override val icon = Icons.Filled.AccountBox
    override val startRoute: String = PgRoutes.HOME

    private class PgModuleHolders(host: AgentHost) {
        val pgVm: PgViewModel = PgViewModel(host)
        val impsVm: PgImpsViewModel = PgImpsViewModel(host) { pgVm.updateWalletBalanceFromTransfer(it) }
        val ftVm: PgFundTransferViewModel = PgFundTransferViewModel(host) { pgVm.updateWalletBalanceFromTransfer(it) }
        val topUpCreditVm: PgTopUpCreditViewModel = PgTopUpCreditViewModel(host) { pgVm.updateWalletBalanceFromTransfer(it) }
        val resumeVm: PgResumeViewModel = PgResumeViewModel(host, pgVm, topUpCreditVm)
    }

    private const val PG_RESUME_RECEIPT = "pg/resume-receipt"
    private val PG_ACCOUNT_KINDS = setOf(
        PgPendingKind.ADD_ACCOUNT,
        PgPendingKind.ADD_CUSTOMER_ACCOUNT,
        PgPendingKind.ACCOUNT_STATUS,
    )

    private val holders = WeakHashMap<AgentHost, PgModuleHolders>()

    private fun holdersFor(host: AgentHost): PgModuleHolders = synchronized(holders) {
        holders.getOrPut(host) { PgModuleHolders(host) }
    }

    private fun viewModelFor(host: AgentHost): PgViewModel = holdersFor(host).pgVm

    override fun onSessionEnded() {
        synchronized(holders) { holders.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(PgRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                if (state.config == null && !state.loadingInitial) {
                    vm.loadInitial()
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    PgNavEvent.OpenConfirm -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, PgRoutes.CONFIRM)
                    }
                    PgNavEvent.OpenHosted -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, PgRoutes.HOSTED)
                    }
                    PgNavEvent.OpenHistoryReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, PgRoutes.RECEIPT)
                    }
                    else -> if (navEvent != null) vm.consumeNavEvent()
                }
            }

            LaunchedEffect(vm) { vm.loadToday() }

            AgentLeaveGuard(host.navigator, pgLeavePolicy(state, strings, otpWait = false, resuming = resuming(host)))

            PgResumeFrame(host, null, refreshKey = state.outcomeDialog) {
                PgHomeScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onRetryInitial = { scope.launch { vm.loadInitial() } },
                    onRefreshWallet = { scope.launch { vm.refreshWallet() } },
                    onOpenSettle = { host.navigator.openService(id, PgRoutes.SETTLE) },
                    onOpenAccounts = {
                        vm.setAccountScope(PgAccountOwnerScope.AGENT)
                        host.navigator.openService(id, PgRoutes.ACCOUNTS)
                    },
                    onOpenReports = { host.navigator.openService(id, PgRoutes.REPORTS) },
                    onOpenDmp = { host.navigator.openService(id, PgRoutes.DMP) },
                    onOpenVendorTransfer = { host.navigator.openService(id, PgRoutes.VENDOR_TRANSFER) },
                    onOpenIntraFt = { host.navigator.openService(id, PgRoutes.INTRA_FT) },
                    onOpenInterFt = { host.navigator.openService(id, PgRoutes.INTER_FT) },
                    onOpenAddFunds = { host.navigator.openService(id, PgRoutes.ADD_FUNDS) },
                    onOpenCreditRequest = { host.navigator.openService(id, PgRoutes.CREDIT_REQUEST) },
                    onSelectStatsPeriod = { period -> scope.launch { vm.selectStatsPeriod(period) } },
                    onSelectMode = vm::selectMode,
                    onCustomerMobileChange = vm::updateCustomerMobile,
                    onLookupCustomer = { scope.launch { vm.lookupCustomer(strings) } },
                    onChangeCustomer = vm::changeCustomer,
                    onSendOnboardingOtp = { scope.launch { vm.sendOnboardingOtp(strings) } },
                    onOnboardingOtpChange = vm::updateOnboardingOtp,
                    onVerifyOnboardingOtp = { scope.launch { vm.verifyOnboardingOtp(strings) } },
                    onStartKyc = { scope.launch { vm.startCustomerKyc(strings) } },
                    onCheckKycStatus = { scope.launch { vm.checkCustomerKycStatus(strings = strings) } },
                    onCustomerEmailChange = vm::updateCustomerEmailInput,
                    onSaveCustomerEmail = { scope.launch { vm.saveCustomerEmail(strings) } },
                    onSelectCustomerAccount = vm::selectCustomerAccount,
                    onAddCustomerAccount = {
                        vm.setAccountScope(PgAccountOwnerScope.CUSTOMER)
                        host.navigator.openService(id, PgRoutes.ACCOUNTS)
                    },
                    onPayerMobileChange = vm::updatePayerMobile,
                    onSelectMethod = vm::selectMethod,
                    onSelectCategory = vm::selectCategory,
                    onBinChange = vm::updateBin,
                    onLast4Change = vm::updateLast4,
                    onAmountChange = vm::updateAmountInput,
                    onSelectSuggestedAmount = vm::selectSuggestedAmount,
                    onContinue = { scope.launch { vm.requestQuote(strings) } },
                    onDismissOutcome = vm::dismissOutcomeDialog,
                    onRefreshToday = { scope.launch { vm.loadToday() } },
                    onLoadMoreToday = { scope.launch { vm.loadToday(loadMore = true) } },
                    onOpenTodayReceipt = { paymentId -> scope.launch { vm.openPaymentReceipt(paymentId, strings) } },
                )
            }
        }

        graph.composable(PgRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val context = LocalContext.current
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    PgNavEvent.OpenHosted -> {
                        vm.consumeNavEvent()
                        val url = state.hostedUrl
                        if (url != null && tryLaunchCustomTab(context, url)) {
                            host.navigator.openServicePopUpTo(id, PgRoutes.STATUS, PgRoutes.HOME)
                        } else {
                            host.navigator.openServicePopUpTo(id, PgRoutes.HOSTED, PgRoutes.HOME)
                        }
                    }
                    PgNavEvent.ReturnHome -> {
                        vm.consumeNavEvent()
                        host.navigator.openServicePopUpTo(id, PgRoutes.HOME, PgRoutes.HOME, inclusive = true)
                    }
                    PgNavEvent.OpenStatus -> {
                        vm.consumeNavEvent()
                        host.navigator.openServicePopUpTo(id, PgRoutes.STATUS, PgRoutes.HOME)
                    }
                    else -> if (navEvent != null) vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, pgLeavePolicy(state, strings, otpWait = state.paymentOtpRef != null, resuming = resuming(host)))

            PgResumeFrame(host, setOf(PgPendingKind.SESSION), refreshKey = state.submitting) {
                PgConfirmScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onSendPaymentOtp = { scope.launch { vm.sendPaymentOtp(strings) } },
                    onPaymentOtpChange = vm::updatePaymentOtp,
                    onVerifyAndPay = { host.scope.launch { vm.verifyPaymentOtpAndPay(strings) } },
                    onConfirmPay = { host.scope.launch { vm.createSession(strings) } },
                    onDismissOutcome = vm::dismissOutcomeDialog,
                )
            }
        }

        graph.composable(PgRoutes.HOSTED) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val strings = rememberPgStrings()

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    PgNavEvent.OpenStatus -> {
                        vm.consumeNavEvent()
                        host.navigator.openServicePopUpTo(id, PgRoutes.STATUS, PgRoutes.HOME)
                    }
                    PgNavEvent.CloseHostedToHome -> {
                        vm.consumeNavEvent()
                        host.navigator.back()
                        host.scope.launch { vm.checkCustomerKycStatus(strings = strings) }
                    }
                    else -> if (navEvent != null) vm.consumeNavEvent()
                }
            }

            PgHostedWebViewScreen(
                hostedKind = state.hostedKind,
                url = state.hostedUrl,
                paymentId = state.activePaymentId,
                customerId = state.customer?.id,
                onReturnDetected = { pid, cid -> vm.onHostedReturn(pid, cid) },
                onRejectedUrl = { msg ->
                    vm.onHostedRejected(msg, strings)
                    host.navigator.back()
                },
                onCancel = { vm.onHostedReturn(state.activePaymentId, state.customer?.id) },
            )
        }

        graph.composable(PgRoutes.STATUS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(state.activePaymentId) {
                if (state.activePaymentId != null && state.paymentStatus == null) {
                    vm.pollPaymentStatus()
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    PgNavEvent.OpenReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, PgRoutes.RECEIPT)
                    }
                    PgNavEvent.OpenHistoryReceipt -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, PgRoutes.RECEIPT)
                    }
                    else -> if (navEvent != null) vm.consumeNavEvent()
                }
            }

            // Checks stay on while the payment window is open; the button works after it closes.
            val paymentId = state.activePaymentId
            val expiresAt = state.paymentStatus?.expiresAt
            var windowOpen by remember(paymentId, expiresAt) { mutableStateOf(true) }
            LaunchedEffect(paymentId, expiresAt) {
                if (expiresAt != null) {
                    delay((parseIsoMillis(expiresAt) - System.currentTimeMillis()).coerceAtLeast(0L))
                    windowOpen = false
                }
            }
            val poller = remember(vm, paymentId) { paymentId?.let(vm::pendingPoller) }
            if (poller != null) {
                val status = state.paymentStatus?.status
                ForegroundPendingStatus(
                    poller = poller,
                    enabled = windowOpen && (status == null || status == AppGetPgPaymentResponseStatus.PENDING),
                ) { vm.pollPaymentStatus(automatic = true) }
            }

            PgStatusScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onCheckStatus = {
                    scope.launch {
                        if (poller == null || state.paymentStatus == null) {
                            vm.pollPaymentStatus()
                        } else {
                            poller.checkNow { vm.pollPaymentStatus() }
                        }
                    }
                },
                onViewReceipt = vm::openReceiptForCurrentPayment,
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(PgRoutes.RECEIPT) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            PgReceiptScreen(
                state = state,
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(PgRoutes.ACCOUNTS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm, state.accountScope) {
                vm.loadAccounts()
            }

            LaunchedEffect(navEvent) {
                if (navEvent == PgNavEvent.CloseAccountsToHome) {
                    vm.consumeNavEvent()
                    host.navigator.back()
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, pgLeavePolicy(state, strings, otpWait = false, resuming = resuming(host)))

            PgResumeFrame(host, PG_ACCOUNT_KINDS, refreshKey = state.addingAccount) {
                PgAccountsScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onRetry = { scope.launch { vm.loadAccounts() } },
                    onIfscChange = vm::updateIfsc,
                    onLookupIfsc = { scope.launch { vm.lookupIfsc(strings) } },
                    onAccountNumberChange = vm::updateAccountNumber,
                    onSelectAccountType = vm::selectAccountType,
                    onVerifyPennyDrop = { scope.launch { vm.verifyPennyDrop(strings) } },
                    onConfirmAddAccount = { host.scope.launch { vm.confirmAddAccount(strings) } },
                    onOpenOtp = vm::openOtpForAccount,
                    onOtpChange = vm::updateOtpInput,
                    onVerifyOtp = { scope.launch { vm.verifyAccountOtp(strings) } },
                    onDismissOtp = { vm.openOtpForAccount(null) },
                    onToggleStatus = { account -> host.scope.launch { vm.toggleAccountStatus(account, strings) } },
                    onDismissOutcome = vm::dismissOutcomeDialog,
                )
            }
        }

        graph.composable(PgRoutes.SETTLE) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.refreshWallet()
                if (state.accounts.isEmpty()) vm.loadAccounts()
            }

            LaunchedEffect(navEvent) {
                if (navEvent == PgNavEvent.OpenReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.completeAndOpen(id, PgRoutes.RECEIPT)
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, pgLeavePolicy(state, strings, otpWait = false, resuming = resuming(host)))

            PgResumeFrame(host, setOf(PgPendingKind.SETTLEMENT), refreshKey = state.settlingWallet) {
                PgSettleScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onRefreshWallet = { scope.launch { vm.refreshWallet() } },
                    onSelectAccount = vm::selectSettleAccount,
                    onOpenAccounts = {
                        vm.setAccountScope(PgAccountOwnerScope.AGENT)
                        host.navigator.openService(id, PgRoutes.ACCOUNTS)
                    },
                    onAmountChange = vm::updateSettleAmount,
                    onCalculateCharges = { scope.launch { vm.quoteSettlement(strings) } },
                    onConfirmSettle = { host.scope.launch { vm.confirmSettlement(strings) } },
                    onDismissOutcome = vm::dismissOutcomeDialog,
                )
            }
        }

        graph.composable(PgRoutes.REPORTS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val context = LocalContext.current
            val strings = rememberPgStrings()

            LaunchedEffect(vm) {
                if (state.reportCatalogue.isEmpty() && !state.reportsLoading) {
                    vm.loadReportCatalogue(strings)
                }
            }

            LaunchedEffect(navEvent) {
                when (val ev = navEvent) {
                    PgNavEvent.OpenStatus -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, PgRoutes.STATUS)
                    }
                    is PgNavEvent.OpenImpsInvoice -> {
                        vm.consumeNavEvent()
                        scope.launch {
                            val impsVm = holdersFor(host).impsVm
                            impsVm.openTransferReceipt(ev.transferId, strings)
                            if (impsVm.navEvent.value == PgTransferNavEvent.OpenImpsHistoryReceipt) {
                                impsVm.consumeNavEvent()
                                host.navigator.openService(id, "pg/imps-receipt")
                            }
                        }
                    }
                    is PgNavEvent.OpenInterFtPull -> {
                        vm.consumeNavEvent()
                        holdersFor(host).ftVm.applyReportPullPrefill(ev.prefill)
                        host.navigator.openService(id, PgRoutes.INTER_FT)
                    }
                    is PgNavEvent.OpenCreditDetails -> {
                        vm.consumeNavEvent()
                        scope.launch {
                            holdersFor(host).topUpCreditVm.openCreditRequestDetails(ev.requestId, strings)
                            host.navigator.openService(id, PgRoutes.CREDIT_REQUEST)
                        }
                    }
                    else -> if (ev != null) vm.consumeNavEvent()
                }
            }

            PgReportsScreen(
                state = state,
                onBack = host.navigator::back,
                onSelectReport = { reportId -> scope.launch { vm.selectReport(reportId, strings) } },
                onFromDateChange = vm::updateReportFromDate,
                onToDateChange = vm::updateReportToDate,
                onSearchFieldChange = vm::updateReportSearchField,
                onSearchValueChange = vm::updateReportSearchValue,
                onApplyFilters = { scope.launch { vm.loadReport(loadMore = false, strings = strings) } },
                onExportCsv = { scope.launch { vm.exportReportCsv(context, strings) } },
                onLoadMore = { scope.launch { vm.loadReport(loadMore = true, strings = strings) } },
                onRowAction = vm::triggerReportAction,
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(PG_RESUME_RECEIPT) {
            val vm = remember(host) { holdersFor(host).resumeVm }
            val state by vm.state.collectAsState()
            val strings = rememberPgStrings()
            PgTransferReceiptScreen(
                receipt = state.receipt,
                title = state.receiptKind?.let { strings.kindLabel(it) } ?: strings.title,
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        registerPgTransferRoutes(graph, host)
    }

    @Composable
    private fun resuming(host: AgentHost): Boolean {
        val state by remember(host) { holdersFor(host).resumeVm }.state.collectAsState()
        return state.resuming
    }

    /**
     * Adds the unfinished-payment notice to a PG screen and handles what a resume produces.
     * [kinds] null lists every unfinished payment; otherwise the screen warns about its own types.
     */
    @Composable
    private fun PgResumeFrame(
        host: AgentHost,
        kinds: Set<PgPendingKind>?,
        refreshKey: Any?,
        content: @Composable () -> Unit,
    ) {
        val vm = remember(host) { holdersFor(host).resumeVm }
        val state by vm.state.collectAsState()
        val event by vm.event.collectAsState()
        val sessionState by host.session.state.collectAsState()
        val context = LocalContext.current
        val strings = rememberPgStrings()

        LaunchedEffect(vm, refreshKey) { vm.refresh() }
        LaunchedEffect(event) {
            when (val next = vm.takeEvent()) {
                PgResumeEvent.OpenReceipt -> host.navigator.completeAndOpen(id, PG_RESUME_RECEIPT)
                is PgResumeEvent.OpenHostedPayment -> {
                    val route = if (tryLaunchCustomTab(context, next.url)) PgRoutes.STATUS else PgRoutes.HOSTED
                    host.navigator.openServicePopUpTo(id, route, PgRoutes.HOME)
                }
                PgResumeEvent.OpenPaymentStatus -> host.navigator.openServicePopUpTo(id, PgRoutes.STATUS, PgRoutes.HOME)
                // Already on that screen: it shows the result itself, and reopening would drop its hosted page.
                PgResumeEvent.OpenTopUp -> if (kinds != setOf(PgPendingKind.TOP_UP)) {
                    host.navigator.openServicePopUpTo(id, PgRoutes.ADD_FUNDS, PgRoutes.HOME)
                }
                PgResumeEvent.OpenCreditRequest -> if (kinds != setOf(PgPendingKind.CREDIT)) {
                    host.navigator.openServicePopUpTo(id, PgRoutes.CREDIT_REQUEST, PgRoutes.HOME)
                }
                null -> Unit
            }
        }

        val resume: (PendingMoneyRecord) -> Unit = { record -> host.scope.launch { vm.resume(record) } }
        CompositionLocalProvider(
            LocalPgPendingBanner provides {
                if (kinds == null) {
                    PgPendingList(state, resume)
                } else {
                    PgPendingWarning(state, kinds, resume) {
                        host.navigator.openServicePopUpTo(id, PgRoutes.HOME, PgRoutes.HOME, inclusive = true)
                    }
                }
            },
            content = content,
        )

        state.dialog?.let { dialog ->
            if (dialog.beneficiary != null) {
                KitModalDialog(
                    title = dialog.title,
                    onDismissRequest = {},
                    confirmLabel = strings.saveBeneficiaryAction,
                    onConfirm = { host.scope.launch { vm.saveBeneficiary() } },
                    dismissLabel = strings.cancel,
                    onDismiss = vm::dismissDialog,
                    modifier = Modifier.testTag("pg-pending-save-beneficiary"),
                ) {
                    Text(text = dialog.message, style = KitTheme.type.body, color = KitTheme.colors.textPrimary)
                }
            } else {
                AgentOutcomeDialog(
                    status = dialog.status,
                    title = dialog.title,
                    message = dialog.message,
                    onClose = vm::dismissDialog,
                    support = SupportDetails(
                        agentCode = (sessionState as? SessionState.Active)?.agentCode,
                        requestId = dialog.requestId,
                    ),
                )
            }
        }
    }

    private fun registerPgTransferRoutes(graph: NavGraphBuilder, host: AgentHost) {
        val registerImps = { route: String, service: PgImpsService ->
            graph.composable(route) {
                val h = remember(host) { holdersFor(host) }
                val vm = h.impsVm
                val state by vm.state.collectAsState()
                val sessionState by host.session.state.collectAsState()
                val navEvent by vm.navEvent.collectAsState()
                val scope = rememberCoroutineScope()
                val strings = rememberPgStrings()
                val tStrings = rememberPgTransferStrings()
                val agentCode = (sessionState as? SessionState.Active)?.agentCode

                LaunchedEffect(vm, service) {
                    vm.loadInitial(service)
                }
                LaunchedEffect(navEvent) {
                    if (navEvent == PgTransferNavEvent.OpenImpsReceipt) {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, "pg/imps-receipt")
                    } else if (navEvent == PgTransferNavEvent.OpenImpsHistoryReceipt) {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, "pg/imps-receipt")
                    } else if (navEvent != null) {
                        vm.consumeNavEvent()
                    }
                }

                AgentLeaveGuard(
                    host.navigator,
                    pgBusyPolicy(
                        sending = state.submittingTransfer || state.verifyingPennyDrop || state.registeringSender ||
                            state.confirmingBeneficiary || state.verifyingTransferOtp || resuming(host),
                        loading = state.quotingTransfer || state.quotingPennyDrop || state.sendingTransferOtp,
                        otpWait = state.transferOtpRef != null,
                        strings = strings,
                    ),
                )

                PgResumeFrame(host, setOf(PgPendingKind.PENNY_DROP, PgPendingKind.IMPS_TRANSFER), refreshKey = state.submittingTransfer to state.verifyingPennyDrop) {
                PgImpsScreen(
                        state = state,
                        agentCode = agentCode,
                        onBack = host.navigator::back,
                        onRefreshWallet = { scope.launch { vm.refreshWallet() } },
                        onSenderMobileChange = vm::updateSenderMobile,
                        onLookupSender = { scope.launch { vm.lookupSender(strings) } },
                        onChangeSender = vm::changeSender,
                        onSendViewOtp = { scope.launch { vm.sendViewOtp(strings) } },
                        onViewOtpChange = vm::updateViewOtp,
                        onVerifyViewOtp = { scope.launch { vm.verifyViewOtp(strings) } },
                        onRegFirstNameChange = vm::updateRegFirstName,
                        onRegLastNameChange = vm::updateRegLastName,
                        onRegDobChange = vm::updateRegDob,
                        onRegGenderSelect = vm::selectRegGender,
                        onRegPincodeChange = vm::updateRegPincode,
                        onLookupPincode = { scope.launch { vm.lookupPincode(strings, tStrings) } },
                        onRegStateChange = vm::updateRegStateName,
                        onRegDistrictChange = vm::updateRegDistrict,
                        onRegCityChange = vm::updateRegCity,
                        onRegAddress1Change = vm::updateRegAddress1,
                        onRegAddress2Change = vm::updateRegAddress2,
                        onRegDocTypeSelect = vm::selectRegDocType,
                        onRegDocNumberChange = vm::updateRegDocNumber,
                        onRegisterSender = { scope.launch { vm.registerSender(strings, tStrings) } },
                        onToggleAddBeneficiary = vm::toggleAddBeneficiary,
                        onSelectBank = vm::selectBank,
                        onBeneAccountChange = vm::updateBeneAccountNumber,
                        onBeneIfscChange = vm::updateBeneIfsc,
                        onBeneNicknameChange = vm::updateBeneNickname,
                        onQuotePennyDrop = { scope.launch { vm.quotePennyDrop(strings, tStrings) } },
                        onVerifyPennyDrop = { host.scope.launch { vm.verifyPennyDrop(strings, tStrings) } },
                        onConfirmBeneficiary = { scope.launch { vm.confirmBeneficiary(strings) } },
                        onDeactivateBeneficiary = { beneId -> scope.launch { vm.deactivateBeneficiary(beneId, strings) } },
                        onSelectBeneficiary = vm::selectBeneficiaryForTransfer,
                        onClearSelectedBeneficiary = vm::clearSelectedBeneficiary,
                        onTransferNicknameChange = vm::updateTransferNickname,
                        onTransferAmountChange = vm::updateTransferAmount,
                        onSetMerchantOtp = vm::setMerchantOtp,
                        onQuoteTransfer = { scope.launch { vm.quoteTransfer(strings, tStrings) } },
                        onSendTransferOtp = { scope.launch { vm.sendTransferOtp(strings) } },
                        onTransferOtpChange = vm::updateTransferOtp,
                        onVerifyTransferOtp = { scope.launch { vm.verifyTransferOtp(strings) } },
                        onSubmitTransfer = { host.scope.launch { vm.submitTransfer(strings, tStrings) } },
                        onOpenRecentReceipt = { txId -> scope.launch { vm.openTransferReceipt(txId, strings) } },
                        onDismissOutcome = vm::dismissOutcomeDialog,
                    )
            }
        }
        }
        registerImps(PgRoutes.DMP, PgImpsService.SENDER_TRANSFER)
        registerImps(PgRoutes.VENDOR_TRANSFER, PgImpsService.VENDOR_TRANSFER)

        graph.composable("pg/imps-receipt") {
            val vm = remember(host) { holdersFor(host).impsVm }
            val state by vm.state.collectAsState()
            val tStrings = rememberPgTransferStrings()
            val title = if (state.service == PgImpsService.VENDOR_TRANSFER) tStrings.vendorTransferTitle else tStrings.dmpTitle
            PgTransferReceiptScreen(
                receipt = state.receipt,
                title = title,
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(PgRoutes.INTRA_FT) {
            val vm = remember(host) { holdersFor(host).ftVm }
            val state by vm.intraState.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.navEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val tStrings = rememberPgTransferStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                if (state.transferConfig == null && !state.loadingConfig) vm.loadIntraInitial()
            }
            LaunchedEffect(navEvent) {
                if (navEvent == PgTransferNavEvent.OpenIntraReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.completeAndOpen(id, "pg/intra-receipt")
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, pgBusyPolicy(state.submitting || resuming(host), state.quoting, false, strings))

            PgResumeFrame(host, setOf(PgPendingKind.INTRA), refreshKey = state.submitting) {
                PgIntraFtScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onRefreshWallet = { scope.launch { vm.refreshIntraWallet() } },
                    onMobileChange = vm::updateIntraMobile,
                    onLookupRecipient = { scope.launch { vm.lookupIntraRecipient(strings) } },
                    onClearRecipient = vm::clearIntraRecipient,
                    onAmountChange = vm::updateIntraAmount,
                    onCustomChargeChange = vm::updateIntraCustomCharge,
                    onQuote = { scope.launch { vm.quoteIntraTransfer(strings, tStrings) } },
                    onSubmit = { host.scope.launch { vm.submitIntraTransfer(strings, tStrings) } },
                    onDismissOutcome = vm::dismissIntraOutcome,
                )
            }
        }

        graph.composable("pg/intra-receipt") {
            val vm = remember(host) { holdersFor(host).ftVm }
            val state by vm.intraState.collectAsState()
            val tStrings = rememberPgTransferStrings()
            PgTransferReceiptScreen(
                receipt = state.receipt,
                title = tStrings.intraFtTitle,
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(PgRoutes.INTER_FT) {
            val vm = remember(host) { holdersFor(host).ftVm }
            val state by vm.interState.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.navEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val tStrings = rememberPgTransferStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                if (state.transferConfig == null && !state.loadingInitial) vm.loadInterInitial()
            }
            LaunchedEffect(navEvent) {
                if (navEvent == PgTransferNavEvent.OpenInterReceipt) {
                    vm.consumeNavEvent()
                    host.navigator.completeAndOpen(id, "pg/inter-receipt")
                } else if (navEvent != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, pgBusyPolicy(state.submitting || resuming(host), false, false, strings))

            PgResumeFrame(host, setOf(PgPendingKind.INTER), refreshKey = state.submitting) {
                PgInterFtScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onSearchMobileChange = vm::updateInterSearchMobile,
                    onSearchAgent = { scope.launch { vm.searchInterAgent(strings) } },
                    onSelectParty = vm::selectInterParty,
                    onSelectMode = vm::selectInterMode,
                    onOriginalTransferIdChange = vm::updateInterOriginalTransferId,
                    onAmountChange = vm::updateInterAmount,
                    onSubmit = { host.scope.launch { vm.submitInterTransfer(strings, tStrings) } },
                    onDismissOutcome = vm::dismissInterOutcome,
                )
            }
        }

        graph.composable("pg/inter-receipt") {
            val vm = remember(host) { holdersFor(host).ftVm }
            val state by vm.interState.collectAsState()
            val tStrings = rememberPgTransferStrings()
            PgTransferReceiptScreen(
                receipt = state.receipt,
                title = tStrings.interFtTitle,
                onDone = host.navigator::back,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(PgRoutes.ADD_FUNDS) {
            val vm = remember(host) { holdersFor(host).topUpCreditVm }
            val state by vm.addFundsState.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.navEvent.collectAsState()
            val context = LocalContext.current
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val tStrings = rememberPgTransferStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                if (state.transferConfig == null && !state.loadingInitial) vm.loadAddFundsInitial()
            }
            LaunchedEffect(navEvent) {
                val ev = navEvent
                if (ev is PgTransferNavEvent.OpenTopUpHosted) {
                    vm.consumeNavEvent()
                    if (!tryLaunchCustomTab(context, ev.url)) {
                        host.navigator.openService(id, "pg/topup-hosted")
                    }
                } else if (ev != null) {
                    vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, pgBusyPolicy(state.submitting || resuming(host), false, false, strings))

            PgResumeFrame(host, setOf(PgPendingKind.TOP_UP), refreshKey = state.submitting to state.topUpStatus?.status) {
                PgAddFundsScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onAmountChange = vm::updateAddFundsAmount,
                    onStartTopUp = { host.scope.launch { vm.startTopUp(strings, tStrings) } },
                    onCheckStatus = { scope.launch { vm.refreshTopUpStatus() } },
                    onAddMore = vm::resetAddFunds,
                    onDismissOutcome = vm::dismissAddFundsOutcome,
                )
            }
        }

        graph.composable("pg/topup-hosted") {
            val vm = remember(host) { holdersFor(host).topUpCreditVm }
            val state by vm.addFundsState.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            PgHostedWebViewScreen(
                hostedKind = PgHostedKind.TOPUP,
                url = state.hostedUrl,
                paymentId = state.activeTopUpId,
                customerId = null,
                onReturnDetected = { topUpId, _ ->
                    host.scope.launch { vm.onTopUpReturn(topUpId) }
                    host.navigator.back()
                },
                onRejectedUrl = { msg ->
                    vm.onTopUpHostedRejected(msg, strings)
                    host.navigator.back()
                },
                onCancel = {
                    host.scope.launch { vm.onTopUpReturn(state.activeTopUpId) }
                    host.navigator.back()
                },
            )
        }

        graph.composable(PgRoutes.CREDIT_REQUEST) {
            val vm = remember(host) { holdersFor(host).topUpCreditVm }
            val state by vm.creditState.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val strings = rememberPgStrings()
            val tStrings = rememberPgTransferStrings()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                if (state.accounts.isEmpty() && !state.loadingAccounts) vm.loadCreditAccounts()
            }

            AgentLeaveGuard(host.navigator, pgBusyPolicy(state.submitting || resuming(host), false, false, strings))

            PgResumeFrame(host, setOf(PgPendingKind.CREDIT), refreshKey = state.submitting to state.activeRequest?.state) {
                PgCreditRequestScreen(
                    state = state,
                    agentCode = agentCode,
                    onBack = host.navigator::back,
                    onSelectAccount = vm::selectCreditAccount,
                    onSelectMode = vm::selectCreditMode,
                    onAmountChange = vm::updateCreditAmount,
                    onDepositDateChange = vm::updateCreditDepositDate,
                    onUtrChange = vm::updateCreditUtr,
                    onBranchNameChange = vm::updateCreditBranchName,
                    onBranchCodeChange = vm::updateCreditBranchCode,
                    onRemarksChange = vm::updateCreditRemarks,
                    onSlipPicked = { bytes, contentType, name -> vm.onSlipPicked(bytes, contentType, name, tStrings) },
                    onClearSlip = vm::clearSlip,
                    onSubmit = { host.scope.launch { vm.submitCreditRequest(strings, tStrings) } },
                    onRefreshStatus = { scope.launch { vm.refreshCreditRequestStatus() } },
                    onNewRequest = vm::clearActiveCreditRequest,
                    onDismissOutcome = vm::dismissCreditOutcome,
                )
            }
        }
    }

    private fun tryLaunchCustomTab(context: Context, url: String): Boolean {
        if (!url.startsWith("https://", ignoreCase = true)) return false
        return runCatching {
            val builderClass = Class.forName("androidx.browser.customtabs.CustomTabsIntent\$Builder")
            val builder = builderClass.getDeclaredConstructor().newInstance()
            val customTabsIntent = builderClass.getMethod("build").invoke(builder)
            customTabsIntent.javaClass
                .getMethod("launchUrl", Context::class.java, Uri::class.java)
                .invoke(customTabsIntent, context, Uri.parse(url))
            true
        }.getOrDefault(false)
    }
}

internal fun pgBusyPolicy(
    sending: Boolean,
    loading: Boolean,
    otpWait: Boolean,
    strings: PgMessageSet,
): AgentLeavePolicy? = when {
    sending -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    loading -> AgentLeavePolicy.Block(strings.leaveFetching)
    otpWait -> AgentLeavePolicy.Confirm(strings.leaveOtp)
    else -> null
}

internal fun pgLeavePolicy(
    state: PgUiState,
    strings: PgMessageSet,
    otpWait: Boolean,
    resuming: Boolean = false,
): AgentLeavePolicy? = pgBusyPolicy(
    sending = resuming || state.submitting || state.settlingWallet || state.addingAccount || state.verifyingPennyDrop ||
        state.verifyingOtp || state.verifyingPaymentOtp,
    loading = state.quoting || state.quotingSettlement || state.sendingPaymentOtp,
    otpWait = otpWait,
    strings = strings,
)
