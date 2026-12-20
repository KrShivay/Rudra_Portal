package com.application.rdagent.aeps

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Face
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
import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.aeps.RdDeviceProfile
import java.util.WeakHashMap
import kotlinx.coroutines.launch

object AepsModule : AgentModule {
    override val id = "aeps"
    override val titleKey = "service.aeps.title"
    override val defaultTitle = "AePS"
    override val icon = Icons.Filled.Face
    override val startRoute: String = AepsRoutes.HOME

    private val viewModels = WeakHashMap<AgentHost, AepsViewModel>()

    private fun viewModelFor(host: AgentHost): AepsViewModel = synchronized(viewModels) {
        viewModels.getOrPut(host) {
            AepsViewModel(
                host = host,
                captureProvider = host.rdCaptureProvider ?: UnavailableRdCaptureProvider { host.language.value },
                pendingRecordsProvider = { host.money.pendingRecords("aeps") },
                langProvider = { host.language.value },
            )
        }
    }

    override fun onSessionEnded() {
        synchronized(viewModels) { viewModels.clear() }
    }

    override fun register(graph: NavGraphBuilder, host: AgentHost) {
        graph.composable(AepsRoutes.HOME) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val wallet by host.wallet.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val lang by host.language.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(vm) {
                vm.loadInit()
            }

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    AepsNavEvent.OpenProofs -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, AepsRoutes.PROOFS)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            AepsHomeScreen(
                state = state,
                wallet = wallet,
                agentCode = agentCode,
                lang = lang,
                onBack = host.navigator::back,
                onRetryInit = { scope.launch { vm.loadInit() } },
                onPerformDailyAuth = { scope.launch { vm.performDailyAuth() } },
                onSelectKind = vm::selectKind,
                onSelectBank = vm::selectBank,
                onBankSearchChange = vm::updateBankSearch,
                onAadhaarChange = vm::updateAadhaar,
                onToggleAadhaarVisibility = vm::toggleAadhaarVisibility,
                onMobileChange = vm::updateMobile,
                onAmountChange = vm::updateAmount,
                onQuickAmount = vm::applyQuickAmount,
                onConsentChange = vm::updateConsent,
                onSelectDeviceProfile = vm::selectDeviceProfile,
                onContinue = { scope.launch { vm.startFlow() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
                onOpenUpiHandoff = vm::openUpiHandoff,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(AepsRoutes.PROOFS) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val navEvent by vm.lastNavEvent.collectAsState()
            val scope = rememberCoroutineScope()
            val lang by host.language.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            LaunchedEffect(navEvent) {
                when (navEvent) {
                    AepsNavEvent.OpenPending -> {
                        vm.consumeNavEvent()
                        host.navigator.openService(id, AepsRoutes.PENDING)
                    }
                    else -> vm.consumeNavEvent()
                }
            }

            AepsProofsAndCaptureScreen(
                state = state,
                agentCode = agentCode,
                lang = lang,
                onBack = host.navigator::back,
                onSendOtp = { scope.launch { vm.sendCustomerOtp() } },
                onOtpChange = vm::updateOtpInput,
                onVerifyOtp = { scope.launch { vm.verifyCustomerOtp() } },
                onCaptureEkyc = { scope.launch { vm.captureAndSubmitEkyc() } },
                onCaptureAgentPerTxn = { scope.launch { vm.captureAgentPerTxn() } },
                onCaptureCustomer = { scope.launch { vm.captureCustomer() } },
                onSubmit = { host.scope.launch { vm.submitTransaction() } },
                onDismissOutcome = vm::dismissOutcomeDialog,
                onOpenUpiHandoff = vm::openUpiHandoff,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }

        graph.composable(AepsRoutes.PENDING) {
            val vm = remember(host) { viewModelFor(host) }
            val state by vm.state.collectAsState()
            val sessionState by host.session.state.collectAsState()
            val scope = rememberCoroutineScope()
            val lang by host.language.collectAsState()
            val agentCode = (sessionState as? SessionState.Active)?.agentCode

            AepsPendingScreen(
                state = state,
                agentCode = agentCode,
                lang = lang,
                onBack = host.navigator::back,
                onCheckStatus = {
                    val txnId = state.pendingTransactionId
                    if (txnId != null) {
                        scope.launch { vm.checkPendingStatus(txnId) }
                    }
                },
                onDismissOutcome = vm::dismissOutcomeDialog,
                onOpenUpiHandoff = vm::openUpiHandoff,
                onRaiseComplaint = { ref -> host.navigator.openSupport(service = id, reference = ref) },
            )
        }
    }
}

private class UnavailableRdCaptureProvider(
    private val langProvider: () -> String,
) : RdCaptureProvider {
    override suspend fun capture(profile: RdDeviceProfile, wadh: String?): RdCaptureOutcome =
        RdCaptureOutcome.Failed(AepsStrings.rdCaptureUnavailable(langProvider()))
}
