package com.application.rdagent.sandbox

import androidx.navigation.NavController
import com.application.rdagent.aeps.SimulatedRdCaptureProvider
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.biometric.BiometricClient
import dev.rd.kit.biometric.SimulatedBiometricClient
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

class SandboxAgentHost(
    private val navController: NavController,
    val tpinController: SandboxTpinController = SandboxTpinController(),
) : AgentHost {
    override val session = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = emptyMap()
    }
    override val transport: com.application.rdagent.common.net.AppTransport = SandboxTransport
    override val tpin = tpinController
    override val biometricClient: BiometricClient = SimulatedBiometricClient()
    override val rdCaptureProvider = SimulatedRdCaptureProvider()
    override val money = MoneySubmitter(SandboxTransport, session, tpin, PendingMoneyStore.inMemory())
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_250_000, 0))
    override val services = MutableStateFlow(ServiceConfig(sandboxModules.map { it.id }.toSet()))
    override val navigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) {
            navController.navigate(route ?: sandboxModules.first { it.id == serviceId }.startRoute)
        }
        override fun back() { navController.popBackStack() }
        override fun sessionExpired() { navController.popBackStack("services", inclusive = false) }
        override suspend fun signOut() = sessionExpired()
    }
}

private object SandboxTransport : AppTransport {
    override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) = success()

    override suspend fun postJson(
        pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>,
    ) = success()

    override suspend fun putJson(
        pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>,
    ) = success()

    override suspend fun delete(
        pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>,
    ) = success()

    private fun success() = RawHttpResponse(
        status = 200,
        body = """{"id":"sandbox-transaction","state":"success","status":"success","message":"Sandbox transaction completed"}"""
            .toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "sandbox",
        durationMs = 0,
    )
}
