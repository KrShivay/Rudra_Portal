package com.application.rdagent.common

import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.LifecycleOwner
import androidx.navigation.NavGraphBuilder
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.TpinPrompter
import dev.rd.kit.biometric.BiometricClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** One service SDK module plugged into the wrapper. `id` equals the backend service code. */
interface AgentModule {
    val id: String
    val titleKey: String
    val defaultTitle: String
    fun localizedTitle(lang: String): String = defaultTitle
    val icon: ImageVector
    /** Start route; all routes of a module start with "$id/". */
    val startRoute: String get() = "$id/home"
    fun register(graph: NavGraphBuilder, host: AgentHost)
    /** The session locked or ended: drop per-agent screen state kept outside the composition. */
    fun onSessionEnded() {}
}

/** Everything the wrapper gives a module. TPIN prompter and outcome host are added in A3. */
interface AgentHost {
    val session: AgentSession
    /** BFF transport for module calls; use [com.application.rdagent.common.net.call]. */
    val transport: com.application.rdagent.common.net.AppTransport
    val tpin: TpinPrompter
    val money: MoneySubmitter
    val wallet: StateFlow<WalletBalance?>
    val services: StateFlow<ServiceConfig>
    val language: StateFlow<String> get() = DEFAULT_AGENT_LANGUAGE
    val navigator: AgentNavigator
    /** Ids of the modules in this build; null when unknown (nothing is hidden). */
    val moduleIds: Set<String>? get() = null
    val biometric: AgentBiometric? get() = null
    val biometricClient: BiometricClient? get() = null
    val rdCaptureProvider: RdCaptureProvider? get() = null
    /**
     * Lives as long as the app process. Launch money submits and resumes here so leaving the
     * screen or an Activity recreation does not cancel a payment in flight.
     */
    val scope: CoroutineScope get() = AgentProcessScope
    fun onTpinConfigured() {}
}

interface AgentBiometric {
    val state: StateFlow<BiometricState>
    suspend fun enable(): BiometricResult
    suspend fun disable(): BiometricResult
}

data class BiometricState(val available: Boolean, val enabled: Boolean)

sealed interface BiometricResult {
    data object Success : BiometricResult
    data object Cancelled : BiometricResult
    data class Failed(val message: String, val requestId: String? = null) : BiometricResult
}

/** Process-wide scope behind [AgentHost.scope]. */
object AgentProcessScope : CoroutineScope by CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

private val DEFAULT_AGENT_LANGUAGE: StateFlow<String> = MutableStateFlow("en")
interface AgentSession {
    val state: StateFlow<SessionState>
    /** Headers for a BFF request, or null when signed out/locked. */
    suspend fun authHeaders(): Map<String, String>?
    fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) {}
    fun markSessionReplaced() {}
    fun consumeSessionReplaced(): Boolean = false
}
sealed interface SessionState {
    data object SignedOut : SessionState
    data object Locked : SessionState
    data class Active(val agentCode: String) : SessionState
}
data class WalletBalance(val availablePaise: Long, val asOfEpochMs: Long)
data class ServiceConfig(
    val enabledServices: Set<String> = emptySet(),
    /** Not yet active for this agent but shown with a Register button. */
    val registerServices: Set<String> = emptySet(),
    /** The agent has a record of them, but they are off for this agent or everyone. Earlier payments stay open. */
    val switchedOffServices: Set<String> = emptySet(),
)
interface AgentNavigator {
    /** Opens a destination normally, including historical receipts. */
    fun openService(serviceId: String, route: String? = null)

    /** Opens the support tickets screen, optionally prefilling service and transaction reference. */
    fun openSupport(service: String? = null, reference: String? = null) {
        val params = buildList {
            service?.trim()?.takeIf { it.isNotEmpty() }?.let {
                add("service=${java.net.URLEncoder.encode(it, "UTF-8")}")
            }
            reference?.trim()?.takeIf { it.isNotEmpty() }?.let {
                add("reference=${java.net.URLEncoder.encode(it, "UTF-8")}")
            }
        }
        val route = if (params.isEmpty()) {
            "dashboard/profile/support"
        } else {
            "dashboard/profile/support?${params.joinToString("&")}"
        }
        openService("dashboard", route)
    }

    /** Opens [route] after popping back to [popUpToRoute] (or [popUpToRoute] itself when [inclusive]). */
    fun openServicePopUpTo(
        serviceId: String,
        route: String,
        popUpToRoute: String,
        inclusive: Boolean = false,
    ) = openService(serviceId, route)

    /** Opens a fresh final receipt after removing the completed service branch. */
    fun completeAndOpen(serviceId: String, route: String) = openService(serviceId, route)

    /** Resets terminal module state and replaces the completion destination with the service start. */
    fun newTransaction(serviceId: String, reset: () -> Unit) {
        reset()
        openService(serviceId)
    }

    fun back()

    /** Registers a policy for this destination's toolbar Back and returns its cleanup callback. */
    fun registerLeaveGuard(owner: LifecycleOwner, onBack: (leave: () -> Unit) -> Unit): () -> Unit = {}

    fun sessionExpired()
    /** Agent chose to sign out: ends the server session and locks the app. */
    suspend fun signOut()
}
sealed interface AgentModuleResult {
    data class Completed(val reference: String, val message: String?) : AgentModuleResult
    data class Pending(val reference: String, val message: String?) : AgentModuleResult
    data object Cancelled : AgentModuleResult
    data object SessionExpired : AgentModuleResult
    data class Failed(val code: String, val message: String?) : AgentModuleResult
}
