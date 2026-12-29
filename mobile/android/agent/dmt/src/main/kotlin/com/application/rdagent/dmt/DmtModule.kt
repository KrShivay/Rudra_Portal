package com.application.rdagent.dmt

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Send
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
import java.util.WeakHashMap
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object DmtModule : AgentModule {
    override val id = "dmt"
    override val titleKey = "service.dmt.title"
    override val defaultTitle = "Money transfer"
    override fun localizedTitle(lang: String): String = DmtStrings.forLang(lang).moneyTransferTitle
    override val icon = Icons.Filled.Send
    override val startRoute: String = DmtRoutes.HOME

    /** Opens Pending over Home only, so Back can never return to a sent payment's Confirm step. */
    private fun openPending(host: AgentHost) {
        host.navigator.openServicePopUpTo(id, DmtRoutes.PENDING, DmtRoutes.HOME, inclusive = false)
    }

    private val viewModels = WeakHashMap<AgentHost, DmtViewModel>()

    private fun viewModelFor(host: AgentHost): DmtViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) {
            DmtViewModel(
                host = host,
                pendingRecordsProvider = { host.money.pendingRecords("dmt") },
            )
        }
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(DmtRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.checkStoredPendingRecords()
                vm.loadConfigAndBanks()
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    DmtNavEvent.OpenBeneficiaries -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, DmtRoutes.BENEFICIARIES)
                    }
                    DmtNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    DmtNavEvent.OpenSplitResult -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, DmtRoutes.PENDING)
                    }
                    DmtNavEvent.OpenAmount,
                    DmtNavEvent.OpenConfirm,
                    is DmtNavEvent.OpenReceipt,
                    DmtNavEvent.SessionExpired,
                    null,
                    -> vm.consumeNavEvent()
                }
            }

            LaunchedEffect(state.homeTab) {
                if (state.homeTab == DmtHomeTab.TODAY) vm.loadToday()
            }

            AgentLeaveGuard(host.navigator, dmtLeavePolicy(state, rememberDmtStrings()))

            DmtSenderScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onMobileChange = vm::updateMobileInput,
                onLookupSender = { scope.launch { vm.lookupSender() } },
                onClearSender = vm::clearSender,
                onRegisterNameChange = vm::updateRegisterName,
                onRegisterAddressChange = vm::updateRegisterAddress,
                onRegisterDobChange = vm::updateRegisterDob,
                onRegisterPincodeChange = vm::updateRegisterPincode,
                onRegisterSender = { scope.launch { vm.registerSender() } },
                onRegisterOtpChange = vm::updateRegisterOtp,
                onVerifySenderOtp = { scope.launch { vm.verifySenderOtp() } },
                onOpenKyc = vm::openKyc,
                onSelectKycTab = vm::selectKycTab,
                onKycAadhaarChange = vm::updateKycAadhaar,
                onKycConsentChange = vm::updateKycConsent,
                onStartKycOtp = { scope.launch { vm.startKycOtp() } },
                onKycOtpChange = vm::updateKycOtp,
                onVerifyKycOtp = { scope.launch { vm.verifyKycOtp() } },
                onResetKycOtp = vm::resetKycOtpStep,
                onCaptureKycBiometric = { scope.launch { vm.captureKycBiometric() } },
                onSubmitKycBiometric = { scope.launch { vm.submitKycBiometric() } },
                onContinueToBeneficiaries = { scope.launch { vm.proceedToBeneficiaries() } },
                onResumePending = { host.scope.launch { vm.resumePending() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
                onSelectTab = vm::selectHomeTab,
                onRefreshToday = { scope.launch { vm.loadToday() } },
                onLoadMoreToday = { scope.launch { vm.loadToday(state.todayNextCursor) } },
                onOpenTodayReceipt = { txnId -> host.navigator.openService("dashboard", "dashboard/receipt/$txnId") },
            )
        }

        graph.composable(DmtRoutes.BENEFICIARIES) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm, state.sender?.mobile) {
                vm.loadBeneficiaries()
            }

            LaunchedEffect(state.addIfsc, state.showAddBeneficiary) {
                if (state.showAddBeneficiary && DmtValidation.IFSC_REGEX.matches(state.addIfsc)) {
                    delay(250)
                    vm.lookupIfsc(state.addIfsc)
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    DmtNavEvent.OpenAmount -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, DmtRoutes.AMOUNT)
                    }
                    DmtNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, dmtLeavePolicy(state, rememberDmtStrings()))

            DmtBeneficiariesScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onRetryBeneficiaries = { scope.launch { vm.loadBeneficiaries() } },
                onSearchChange = vm::updateBeneficiarySearch,
                onSelectBeneficiary = vm::selectBeneficiary,
                onOpenAddBeneficiary = vm::openAddBeneficiary,
                onVerifyExisting = { item -> scope.launch { vm.startVerifyExisting(item) } },
                onRequestDelete = vm::requestDeleteBeneficiary,
                onConfirmDelete = { scope.launch { vm.confirmDeleteBeneficiary() } },
                onCancelDelete = vm::cancelDeleteBeneficiary,
                onContinueToAmount = { vm.validateBeneficiarySelection() },
                onAddNameChange = vm::updateAddName,
                onAddAccountChange = vm::updateAddAccount,
                onAddConfirmAccountChange = vm::updateAddConfirmAccount,
                onAddIfscChange = vm::updateAddIfsc,
                onBankSearchChange = vm::updateBankSearchQuery,
                onSelectBank = vm::selectBank,
                onRetryIfsc = { scope.launch { vm.lookupIfsc() } },
                onAddDirectly = { scope.launch { vm.addBeneficiaryDirectly() } },
                onVerifyAndAdd = { scope.launch { vm.startVerifyAndAdd() } },
                onCloseAdd = vm::closeAddBeneficiary,
                onRetryVerifyQuote = { scope.launch { vm.fetchVerifyQuote() } },
                onSubmitVerify = { host.scope.launch { vm.submitVerification() } },
                onSaveVerifiedDraft = { withRef -> scope.launch { vm.saveVerifiedDraftBeneficiary(withRef) } },
                onCloseVerify = vm::closeVerifyDialog,
                onDismissOutcome = vm::dismissOutcomeDialog,
            )
        }

        graph.composable(DmtRoutes.AMOUNT) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()

            LaunchedEffect(state.selectedBeneficiaryId) {
                vm.loadRecentToBeneficiary()
            }

            LaunchedEffect(state.amountInput, state.mode, wallet?.availablePaise) {
                if (state.amountInput.isNotBlank()) {
                    delay(300)
                    vm.fetchTransferQuote(wallet?.availablePaise)
                }
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    DmtNavEvent.OpenConfirm -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, DmtRoutes.CONFIRM)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, dmtLeavePolicy(state, rememberDmtStrings()))

            DmtAmountScreen(
                state = state,
                wallet = wallet,
                onBack = host.navigator::back,
                onChangeSender = {
                    host.navigator.openService(id, DmtRoutes.HOME)
                },
                onChangeBeneficiary = host.navigator::back,
                onAmountChange = vm::updateAmountInput,
                onApplyQuickAmount = vm::applyQuickAmount,
                onSelectMode = vm::selectMode,
                onRefreshQuote = { scope.launch { vm.fetchTransferQuote(wallet?.availablePaise) } },
                onContinueToConfirm = { vm.validateAmountForConfirm(wallet?.availablePaise) },
                sessionLocked = sessionState !is SessionState.Active,
            )
        }

        graph.composable(DmtRoutes.CONFIRM) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    DmtNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        openPending(host)
                    }
                    DmtNavEvent.OpenSplitResult -> {
                        vm.consumeNavEvent()
                        host.navigator.completeAndOpen(id, DmtRoutes.PENDING)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            AgentLeaveGuard(host.navigator, dmtLeavePolicy(state, rememberDmtStrings()))

            DmtConfirmScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onChangeSender = { host.navigator.openService(id, DmtRoutes.HOME) },
                onChangeBeneficiary = { host.navigator.openService(id, DmtRoutes.BENEFICIARIES) },
                onGetNewFee = host.navigator::back,
                onSubmitTransfer = { host.scope.launch { vm.submitTransfer() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(DmtRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            AgentLeaveGuard(host.navigator, dmtLeavePolicy(state, rememberDmtStrings()))
            val transactionId = state.pending?.transactionId
            val poller = transactionId?.let { vm.pendingPoller(it) }
            if (transactionId != null && poller != null) {
                ForegroundPendingStatus(poller) { vm.checkPendingStatusById(transactionId, automatic = true) }
            }

            DmtPendingScreen(
                state = state,
                agentCode = agentCode,
                onBack = host.navigator::back,
                onCheckStatus = {
                    if (transactionId != null && poller != null) {
                        host.scope.launch { poller.checkNow { vm.checkPendingStatusById(transactionId) } }
                    } else {
                        host.scope.launch { vm.resumePending(state.pending?.record ?: state.availablePendingRecord) }
                    }
                },
                onCheckChunkStatus = { chunkId -> scope.launch { vm.checkChunkStatus(chunkId) } },
                onOpenChunkReceipt = { chunkId -> scope.launch { vm.openChunkReceipt(chunkId) } },
                onDismissChunkReceipt = vm::dismissChunkReceipt,
                onDismissOutcome = vm::dismissOutcomeDialog,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }
    }
}
