package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseSessionStep
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseStatus
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeKycHost(
    override val rdCaptureProvider: RdCaptureProvider? = null,
    private val handler: (method: String, path: String, body: String?) -> RawHttpResponse,
) : AgentHost {
    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
        override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) = Unit
    }
    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("GET", pathOrUrl, null)
        override suspend fun postJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("POST", pathOrUrl, jsonBody)
        override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
            error("unused")
        override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
            error("unused")
    }
    override val tpin: TpinPrompter = TpinPrompter { null }
    override val money: MoneySubmitter = MoneySubmitter(transport, session, tpin, PendingMoneyStore.inMemory())
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("dashboard")))
    override val biometric: AgentBiometric? = null
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

class KycViewModelTest {
    private val rekycDueJson = """
        {
          "status": "rekyc_due",
          "verifiedAt": "2025-12-01T00:00:00Z",
          "rekycDueAt": "2026-12-01T00:00:00Z",
          "reason": null,
          "partners": [],
          "session": null
        }
    """.trimIndent()

    private val otpSessionJson = """
        {
          "sessionRef": "33333333-3333-4333-8333-333333333333",
          "step": "otp",
          "mode": "rekyc",
          "aadhaarMasked": "XXXXXXXX1234",
          "expiresAt": "2026-12-29T05:00:00Z",
          "resendAvailableAt": null,
          "sendsLeft": 3
        }
    """.trimIndent()

    private val biometricSessionJson = """
        {
          "sessionRef": "33333333-3333-4333-8333-333333333333",
          "step": "biometric",
          "mode": "rekyc",
          "aadhaarMasked": "XXXXXXXX1234",
          "expiresAt": "2026-12-29T05:00:00Z",
          "resendAvailableAt": null,
          "sendsLeft": 2
        }
    """.trimIndent()

    private val verifiedJson = """
        {
          "status": "verified",
          "verifiedAt": "2026-12-29T04:50:00Z",
          "rekycDueAt": "2027-12-29T04:50:00Z",
          "reason": null,
          "partners": [],
          "session": null
        }
    """.trimIndent()

    @Test
    fun validatesAadhaarAndConsentThenClearsAadhaarOnSubmit() = runTest {
        val fakeRd = object : RdCaptureProvider {
            override suspend fun capture(profile: RdDeviceProfile, wadh: String?): RdCaptureOutcome =
                RdCaptureOutcome.Success(
                    RdCaptureResult(
                        pidData = "<PidData/>",
                        deviceInfo = RdDeviceInfo("DP1", "RDS1", "MI1", "DC1", profile, 75),
                    ),
                )
        }
        var step = 0
        val host = FakeKycHost(rdCaptureProvider = fakeRd) { method, path, _ ->
            when {
                method == "GET" && path == "/app/kyc/v1" ->
                    RawHttpResponse(200, (if (step == 0) rekycDueJson else verifiedJson).toByteArray(), null, "r1", 5)
                method == "GET" && path == "/app/kyc/v1/record" ->
                    RawHttpResponse(200, """{"captured":[],"documents":[]}""".toByteArray(), null, "r2", 5)
                method == "POST" && path == "/app/kyc/v1/otp" ->
                    RawHttpResponse(200, otpSessionJson.toByteArray(), null, "r3", 5)
                method == "POST" && path == "/app/kyc/v1/otp/verify" ->
                    RawHttpResponse(200, biometricSessionJson.toByteArray(), null, "r4", 5)
                method == "POST" && path == "/app/kyc/v1/biometric" -> {
                    step = 1
                    RawHttpResponse(200, verifiedJson.toByteArray(), null, "r5", 5)
                }
                else -> error("Unexpected $method $path")
            }
        }

        val vm = KycViewModel(host)
        vm.load()
        assertEquals(AppGetAgentKycResponseStatus.REKYC_DUE, vm.state.value.kyc?.status)
        assertTrue(vm.state.value.isRekyc)

        // Validation catches missing Aadhaar and consent.
        vm.startOtp()
        assertNotNull(vm.state.value.aadhaarError)
        assertNotNull(vm.state.value.consentError)

        vm.updateAadhaar("123456789012")
        vm.toggleConsent(true)
        vm.startOtp()
        // Aadhaar cleared immediately for privacy.
        assertEquals("", vm.state.value.aadhaarInput)
        assertEquals(AppGetAgentKycResponseSessionStep.OTP, vm.state.value.session?.step)

        vm.updateOtp("654321")
        vm.verifyOtp()
        assertEquals(AppGetAgentKycResponseSessionStep.BIOMETRIC, vm.state.value.session?.step)

        vm.captureFingerprint()
        assertNotNull(vm.state.value.captured)

        vm.submitBiometric()
        assertEquals(AppGetAgentKycResponseStatus.VERIFIED, vm.state.value.kyc?.status)
        assertNull(vm.state.value.captured)
    }
}
