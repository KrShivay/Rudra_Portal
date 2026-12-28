package com.application.rdagent

import androidx.compose.runtime.Composable
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.LifecycleOwner
import androidx.navigation.NavController
import com.application.rdagent.common.AgentBackGuards
import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.ServiceOffer
import com.application.rdagent.common.serviceOffer
import com.application.rdagent.frame.ServiceOffRoutes
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.openCompletedMoneyRoute
import com.application.rdagent.common.restartCompletedMoneyRoute
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.TpinPrompter
import kotlinx.coroutines.flow.MutableStateFlow
import dev.rd.kit.biometric.BiometricClient
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.SessionEndInfo
import kotlinx.coroutines.flow.StateFlow

/**
 * One host per process, so module state and payments in flight survive Activity recreation.
 * The current Activity attaches its NavController; navigation while none is attached is dropped
 * (module view models keep their navigation events until a screen consumes them).
 */
class AppAgentHost(
    private val graph: AppGraph = AppGraph,
) : AgentHost {
    private var navController: NavController? = null
    private var onSessionExpired: () -> Unit = {}
    private val leaveGuards = AgentBackGuards()

    private val biometricController = AppAgentBiometric({ graph.session }, graph.deviceKeys, graph.tokenStore)
    override val biometric: AgentBiometric = biometricController

    private val rdActivityResults = RdActivityResultBridge()
    override val biometricClient: BiometricClient =
        graph.backendFactory.createBiometricClient(rdActivityResults::launch)
    override val rdCaptureProvider: RdCaptureProvider =
        graph.backendFactory.createRdCaptureProvider(rdActivityResults::launch)

    @Composable
    internal fun BindRdActivityResult(activity: FragmentActivity?) {
        rdActivityResults.Bind { activity?.isChangingConfigurations == true }
    }

    internal fun refreshBiometricState() = biometricController.refreshState()

    fun attach(controller: NavController, activity: FragmentActivity?, sessionExpired: () -> Unit) {
        navController = controller
        onSessionExpired = sessionExpired
        biometricController.attach(activity)
    }

    fun detach(controller: NavController) {
        if (navController === controller) {
            navController = null
            onSessionExpired = {}
            leaveGuards.clear()
            biometricController.attach(null)
        }
    }

    override val session: AgentSession
        get() = graph.session

    override val transport: com.application.rdagent.common.net.AppTransport
        get() = graph.transport

    override val tpin: TpinPrompter
        get() = graph.tpinController

    override val money: MoneySubmitter
        get() = graph.moneySubmitter

    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)

    override val services: StateFlow<ServiceConfig>
        get() = graph.services

    override val language: StateFlow<String>
        get() = graph.language

    override val moduleIds: Set<String> by lazy { allAgentModules.map { it.id }.toSet() }

    override fun onTpinConfigured() {
        graph.setTpinSetupRequired(false)
    }

    /** The one gate to a service's start: DMT/AePS offer Register, a switched-off one explains. */
    private fun entryRoute(serviceId: String, start: String): String =
        when (serviceOffer(serviceId, graph.services.value, money.pendingRecords(serviceId).isNotEmpty())) {
            ServiceOffer.OPEN, ServiceOffer.RESUME_ONLY -> start
            ServiceOffer.REGISTER, ServiceOffer.UNAVAILABLE -> ServiceOffRoutes.of(serviceId)
        }

    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) {
            val start = allAgentModules.firstOrNull { it.id == serviceId }?.startRoute
            val target = route ?: start ?: return
            navController?.navigate(if (target == start) entryRoute(serviceId, target) else target)
        }

        override fun openServicePopUpTo(
            serviceId: String,
            route: String,
            popUpToRoute: String,
            inclusive: Boolean,
        ) {
            navController?.navigate(route) {
                popUpTo(popUpToRoute) { this.inclusive = inclusive }
            }
        }

        override fun completeAndOpen(serviceId: String, route: String) {
            navController?.openCompletedMoneyRoute(serviceId, route)
        }

        override fun newTransaction(serviceId: String, reset: () -> Unit) {
            val startRoute = allAgentModules.firstOrNull { it.id == serviceId }?.startRoute ?: return
            navController?.restartCompletedMoneyRoute(serviceId, startRoute, reset)
        }

        override fun registerLeaveGuard(
            owner: LifecycleOwner,
            onBack: (leave: () -> Unit) -> Unit,
        ): () -> Unit = leaveGuards.register(owner, onBack)

        override fun back() {
            val controller = navController ?: return
            val entry = controller.currentBackStackEntry ?: return
            val leave: () -> Unit = {
                if (navController === controller && controller.currentBackStackEntry === entry) {
                    controller.popBackStack()
                }
            }
            leaveGuards.requestBack(entry, leave)
        }

        override fun sessionExpired() {
            Diagnostics.shared.sessionEnded(SessionEndInfo(source = "module_call"))
            val strings = AppStrings.forLang(graph.language.value)
            graph.setSessionNotice(
                if (graph.session.consumeSessionReplaced()) strings.sessionReplaced else strings.sessionExpiredDefault,
            )
            onSessionExpired()
        }

        override suspend fun signOut() {
            graph.session.logout()
        }
    }
}
