package com.application.rdagent.aeps

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.biometric.BiometricCaptureConfig
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.biometric.BiometricClient
import dev.rd.kit.biometric.ParsedDeviceInfo
import dev.rd.kit.biometric.PidDataSuccess
import dev.rd.kit.biometric.PidOptionsCaptureResult
import dev.rd.kit.biometric.RdDeviceRegistry
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeAepsHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    tpinHandler: suspend () -> String? = { "123456" },
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
) : AgentHost {
    val openedRoutes = mutableListOf<Pair<String, String?>>()
    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
    }
    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            getHandler(pathOrUrl)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = postHandler(pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = postHandler(pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = getHandler(pathOrUrl)
    }
    override val tpin: TpinPrompter = TpinPrompter { tpinHandler() }
    override val money: MoneySubmitter = MoneySubmitter(transport, session, tpin, pendingStore)
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_000_000L, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("aeps")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) {
            openedRoutes.add(serviceId to route)
        }
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

private fun ok(body: String, status: Int = 200) =
    RawHttpResponse(status, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)

class AepsViewModelTest {
    private val captures = object : BiometricClient {
        override suspend fun capture(
            config: BiometricCaptureConfig,
            onState: (BiometricCaptureState) -> Unit,
        ): BiometricCaptureState {
            val device = RdDeviceRegistry.byId("mantra-l1")!!
            val state = BiometricCaptureState.Captured(
                device = device,
                result = PidDataSuccess(
                    pidData = "<PidData/>",
                    qScore = 75,
                    nmPoints = 35,
                    fCount = 1,
                    deviceInfo = ParsedDeviceInfo("provider", "service", "2.0", "model", null, "device"),
                    hasSkey = true,
                    hasHmac = true,
                    hasData = true,
                ),
            )
            onState(state)
            return state
        }

        override suspend fun captureWithPidOptions(pidOptionsXml: String): PidOptionsCaptureResult =
            PidOptionsCaptureResult.Captured("<PidData/>")
    }

    private val limitsJson = """{"minAmount":10000,"maxAmount":1000000,"step":5000,"bankSteps":{"900002":10000}}"""
    private val banksJson = """{"items":[{"iin":"900001","name":"SBI"},{"iin":"900002","name":"HDFC"},{"iin":"900003","name":"ICICI"},{"iin":"900004","name":"Axis"}],"recent":[{"iin":"900001","name":"SBI"}]}"""
    private val validAadhaar = "999999990019" // Verhoeff valid

    @Test
    fun bankSpecificStepValidationRejectsNonMultiple() = runTest {
        val host = FakeAepsHost(
            getHandler = { path ->
                when (path) {
                    "/app/aeps/v1/authentication" -> ok("""{"authenticated":true,"validUntil":"2026-12-15T23:59:59Z"}""")
                    "/app/aeps/v1/banks" -> ok(banksJson)
                    "/app/aeps/v1/limits" -> ok(limitsJson)
                    else -> ok("{}")
                }
            },
        )
        val vm = AepsViewModel(host, captures)
        vm.loadInit()
        vm.selectKind(AepsKind.WITHDRAWAL)
        vm.selectBank("900002", "HDFC")
        vm.updateAadhaar(validAadhaar)
        vm.updateMobile("9876543210")
        vm.updateAmount("150") // 15000 paise: valid for 5000 step, invalid for 900002 (10000 step)
        vm.updateConsent(true)

        vm.startFlow()
        assertNotNull(vm.state.value.amountError)

        // 200 rupees (20000 paise) is valid for 900002
        vm.updateAmount("200")
        assertNull(vm.state.value.amountError)
    }

    @Test
    fun otpPerTxnCaptureEkycAndHandoffWorkEndToEnd() = runTest {
        val proofActions = mutableListOf<String>()
        val host = FakeAepsHost(
            getHandler = { path ->
                when (path) {
                    "/app/aeps/v1/authentication" -> ok("""{"authenticated":true,"validUntil":"2026-12-15T23:59:59Z"}""")
                    "/app/aeps/v1/banks" -> ok(banksJson)
                    "/app/aeps/v1/limits" -> ok(limitsJson)
                    else -> ok("{}")
                }
            },
            postHandler = { path, body, _ ->
                when {
                    path == "/app/aeps/v1/intents" ->
                        ok("""{"intentId":"intent-1","customerOtpRequired":true,"perTxn2faRequired":true,"ekycRequired":true,"expiresAt":"2026-12-15T12:10:00Z"}""")
                    path == "/app/aeps/v1/intents/intent-1/proofs" -> {
                        proofActions.add(body)
                        ok("""{"accepted":true}""")
                    }
                    path == "/app/transactions/v1/transactions" ->
                        ok("""{"id":"txn-aeps-1","service":"aeps","amount":20000,"state":"failed","reason":{"code":"PARTNER_DECLINED"},"partnerRef":"P1","createdAt":"2026-12-15T12:00:00Z","updatedAt":"2026-12-15T12:00:00Z","completedAt":"2026-12-15T12:00:00Z","reversedAt":null,"message":"Withdrawal declined","handoff":{"service":"upi_cash_withdrawal","amount":20000}}""", 201)
                    else -> ok("{}")
                }
            },
        )
        val vm = AepsViewModel(host, captures)
        vm.loadInit()
        vm.selectKind(AepsKind.WITHDRAWAL)
        vm.selectBank("900004", "Axis")
        vm.updateAadhaar(validAadhaar)
        vm.updateMobile("9876543210")
        vm.updateAmount("200")
        vm.updateConsent(true)
        vm.startFlow()

        assertEquals(AepsNavEvent.OpenProofs, vm.lastNavEvent.value)
        assertFalse(vm.state.value.canSubmit)

        vm.sendCustomerOtp()
        assertTrue(vm.state.value.otpSent)
        vm.updateOtpInput("123456")
        vm.verifyCustomerOtp()
        assertTrue(vm.state.value.otpVerified)

        vm.captureAndSubmitEkyc()
        assertTrue(vm.state.value.ekycCompleted)

        vm.captureAgentPerTxn()
        assertNotNull(vm.state.value.agentCapture)

        vm.captureCustomer()
        assertTrue(vm.state.value.canSubmit)

        vm.submitTransaction()
        assertEquals(20000L, vm.state.value.outcomeDialog?.handoffAmountPaise)

        vm.openUpiHandoff(20000L)
        assertTrue(host.openedRoutes.contains("upi" to "upi/home?amount=20000"))
        assertEquals(3, proofActions.size)
    }

    @Test
    fun balanceEnquiryAndCashDepositKindsSubmitCleanly() = runTest {
        var lastBody = ""
        val host = FakeAepsHost(
            getHandler = { path ->
                when (path) {
                    "/app/aeps/v1/authentication" -> ok("""{"authenticated":true,"validUntil":"2026-12-15T23:59:59Z"}""")
                    "/app/aeps/v1/banks" -> ok(banksJson)
                    "/app/aeps/v1/limits" -> ok(limitsJson)
                    else -> ok("{}")
                }
            },
            postHandler = { path, body, _ ->
                when (path) {
                    "/app/aeps/v1/intents" ->
                        ok("""{"intentId":"intent-cd","customerOtpRequired":false,"perTxn2faRequired":false,"ekycRequired":false,"expiresAt":"2026-12-15T12:10:00Z"}""")
                    "/app/transactions/v1/transactions" -> {
                        lastBody = body
                        ok("""{"id":"txn-cd-1","service":"aeps","amount":50000,"state":"success","reason":null,"partnerRef":"P2","createdAt":"2026-12-15T12:00:00Z","updatedAt":"2026-12-15T12:00:00Z","completedAt":"2026-12-15T12:00:00Z","reversedAt":null,"message":"Success"}""", 201)
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = AepsViewModel(host, captures)
        vm.loadInit()

        // Balance enquiry skips intent
        vm.selectKind(AepsKind.BALANCE)
        vm.selectBank("900001", "SBI")
        vm.updateAadhaar(validAadhaar)
        vm.updateMobile("9876543210")
        vm.updateConsent(true)
        vm.startFlow()
        assertNull(vm.state.value.intent)
        vm.captureCustomer()
        vm.submitTransaction()
        assertTrue(lastBody.contains("\"kind\":\"balance\""))

        // Cash deposit starts intent and submits
        vm.selectKind(AepsKind.CASH_DEPOSIT)
        vm.updateAmount("500")
        vm.startFlow()
        assertNotNull(vm.state.value.intent)
        vm.captureCustomer()
        vm.submitTransaction()
        assertTrue(lastBody.contains("\"kind\":\"cash_deposit\""))
    }

    @Test
    fun dailyAuthBlocksMoneyFlowUntilVerifiedAndAuthenticatesWithBiometric() = runTest {
        var authPosted = false
        val host = FakeAepsHost(
            getHandler = { path ->
                when (path) {
                    "/app/aeps/v1/authentication" -> ok("""{"authenticated":false,"validUntil":null}""")
                    "/app/aeps/v1/banks" -> ok(banksJson)
                    "/app/aeps/v1/limits" -> ok(limitsJson)
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/aeps/v1/authenticate" -> {
                        authPosted = true
                        ok("""{"validUntil":"2026-12-23T23:59:59Z"}""")
                    }
                    "/app/aeps/v1/intents" ->
                        ok("""{"intentId":"intent-2fa","customerOtpRequired":false,"perTxn2faRequired":false,"ekycRequired":false,"expiresAt":"2026-12-23T12:10:00Z"}""")
                    else -> ok("{}")
                }
            },
        )
        val vm = AepsViewModel(host, captures)
        vm.loadInit()
        assertFalse(vm.state.value.dailyAuthenticated)

        vm.selectKind(AepsKind.WITHDRAWAL)
        vm.selectBank("900001", "SBI")
        vm.updateAadhaar(validAadhaar)
        vm.updateMobile("9876543210")
        vm.updateAmount("200")
        vm.updateConsent(true)
        vm.startFlow()

        assertNull(vm.lastNavEvent.value)
        assertNotNull(vm.state.value.dailyAuthError)

        vm.performDailyAuth()
        assertTrue(authPosted)
        assertTrue(vm.state.value.dailyAuthenticated)
        assertNull(vm.state.value.dailyAuthError)

        vm.startFlow()
        assertEquals(AepsNavEvent.OpenProofs, vm.lastNavEvent.value)
    }

    @Test
    fun customerCapturePropagatesGuidedBiometricFailureStates() = runTest {
        var nextState: BiometricCaptureState = BiometricCaptureState.QualityTooLow(
            RdDeviceRegistry.byId("mantra-l1")!!,
            qScore = 25,
            minQuality = 40,
        )
        val guidedClient = object : BiometricClient {
            override suspend fun capture(
                config: BiometricCaptureConfig,
                onState: (BiometricCaptureState) -> Unit,
            ): BiometricCaptureState {
                onState(nextState)
                return nextState
            }

            override suspend fun captureWithPidOptions(pidOptionsXml: String) =
                PidOptionsCaptureResult.Cancelled
        }
        val host = FakeAepsHost()
        val vm = AepsViewModel(host, guidedClient)

        vm.captureCustomer()
        assertTrue(vm.state.value.customerBiometricState is BiometricCaptureState.QualityTooLow)
        assertNull(vm.state.value.customerCapture)

        nextState = BiometricCaptureState.NoRdApp(listOf(RdDeviceRegistry.byId("mantra-l1")!!))
        vm.captureCustomer()
        assertTrue(vm.state.value.customerBiometricState is BiometricCaptureState.NoRdApp)
        assertNull(vm.state.value.customerCapture)

        nextState = BiometricCaptureState.Cancelled
        vm.captureCustomer()
        assertEquals(BiometricCaptureState.Cancelled, vm.state.value.customerBiometricState)
    }
}
