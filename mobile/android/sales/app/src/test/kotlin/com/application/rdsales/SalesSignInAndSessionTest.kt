package com.application.rdsales

import androidx.lifecycle.SavedStateHandle
import com.application.rdsales.api.generated.FieldAuthRefreshRequest
import dev.rd.kit.core.KitError
import dev.rd.session.SessionJson
import dev.rd.session.TokenStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

@OptIn(ExperimentalCoroutinesApi::class)
class SalesSignInAndSessionTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun refreshesOnceForConcurrentCallersAtSkewBoundary() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        val transport = RecordingFieldTransport { call ->
            when {
                call.path.endsWith("/nonce") -> okResponse("""{"nonceId":"n-1","nonce":"proof-1","expiresIn":60}""")
                call.path.endsWith("/refresh") -> {
                    val body = SessionJson.decodeFromString(FieldAuthRefreshRequest.serializer(), requireNotNull(call.body))
                    assertEquals("old-refresh", body.refreshToken)
                    assertTrue(keys.verify("proof-1.dev-1.refresh", body.signature))
                    delay(100)
                    okResponse(
                        """{"accessToken":"${"slfa_" + "n".repeat(43)}","refreshToken":"${"slfr_" + "r".repeat(43)}","expiresIn":600,"employeeCode":"EMP001"}""",
                    )
                }
                else -> error("Unexpected path: ${call.path}")
            }
        }
        var now = 0L
        val tokens = TokenStore(testSecureStore(folder.newFolder("s1")), keyPrefix = "sales") { "inst-1" }
        val session = SalesSessionManager(SalesAuthApi(transport), tokens, keys, clock = { now })
        session.activateBoundSession(
            deviceId = "dev-1",
            accessToken = "slfa_" + "a".repeat(43),
            refreshToken = "old-refresh",
            expiresIn = 100,
            employeeCode = "EMP001",
        )

        now = 69_999L
        assertEquals(mapOf("Authorization" to "Bearer ${"slfa_" + "a".repeat(43)}"), session.authHeaders())
        assertEquals(0, transport.calls.size)

        now = 70_000L
        val results = List(10) { async { session.authHeaders() } }
        val headers = results.awaitAll()
        assertTrue(headers.all { it == mapOf("Authorization" to "Bearer ${"slfa_" + "n".repeat(43)}") })
        assertEquals(1, transport.calls.count { it.path.endsWith("/nonce") })
        assertEquals(1, transport.calls.count { it.path.endsWith("/refresh") })
        assertEquals("slfr_" + "r".repeat(43), tokens.refreshToken)
    }

    @Test
    fun replacedSessionOnRefreshSignsOutAndSetsNoticeFlag() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        val transport = RecordingFieldTransport { call ->
            if (call.path.endsWith("/nonce")) {
                okResponse("""{"nonceId":"n-1","nonce":"proof-1","expiresIn":60}""")
            } else {
                problemResponse(401, "SESSION_REPLACED", "Signed in on another phone")
            }
        }
        var now = 0L
        val tokens = TokenStore(testSecureStore(folder.newFolder("s2")), keyPrefix = "sales") { "inst-1" }
        val session = SalesSessionManager(SalesAuthApi(transport), tokens, keys, clock = { now })
        session.activateBoundSession("dev-1", "slfa_" + "a".repeat(43), "old-refresh", 100, "EMP001")

        now = 90_000L
        assertNull(session.authHeaders())
        assertEquals(SalesSessionState.SignedOut, session.state.value)
        assertNull(tokens.deviceId)
        assertNull(tokens.refreshToken)
        assertTrue(session.consumeSessionReplaced())
        assertFalse(session.consumeSessionReplaced())
    }

    @Test
    fun signInFlowWithResendSendsLeftAndDeviceBind() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        var resendCalls = 0
        val transport = RecordingFieldTransport { call ->
            when (call.path) {
                "/field/auth/v1/captcha" -> okResponse("""{"id":"cap-1","image":"2 + 3","length":1,"expiresIn":300}""")
                "/field/auth/v1/login" -> okResponse("""{"expiresIn":300,"resendIn":0,"sendsLeft":2,"challengeId":"ch-1","maskedMobile":"******4321"}""")
                "/field/auth/v1/challenge/ch-1/otp/resend" -> {
                    resendCalls += 1
                    okResponse("""{"expiresIn":300,"resendIn":0,"sendsLeft":1}""")
                }
                "/field/auth/v1/challenge/ch-1/otp/verify" -> okResponse("""{"status":"verified"}""")
                "/field/auth/v1/device" -> okResponse(
                    """{"accessToken":"${"slfa_" + "a".repeat(43)}","refreshToken":"${"slfr_" + "r".repeat(43)}","expiresIn":600,"employeeCode":"EMP001","deviceId":"dev-1"}""",
                )
                else -> error("Unexpected path ${call.path}")
            }
        }
        val tokens = TokenStore(testSecureStore(folder.newFolder("s3")), keyPrefix = "sales") { "inst-1" }
        val api = SalesAuthApi(transport)
        val session = SalesSessionManager(api, tokens, keys)
        val vm = SalesSignInViewModel(SavedStateHandle(), api, session, tokens, keys, "Pixel", "0.1.0")

        vm.bootstrap()
        advanceUntilIdle()
        assertEquals("cap-1", vm.state.value.captchaId)

        vm.submitLogin("9876543210", "5")
        advanceUntilIdle()
        assertEquals(SalesSignInStep.OTP, vm.state.value.step)
        assertEquals(2, vm.state.value.sendsLeft)

        vm.resendOtp()
        advanceUntilIdle()
        assertEquals(1, resendCalls)
        assertEquals(1, vm.state.value.sendsLeft)

        vm.submitOtp("123456")
        advanceUntilIdle()
        assertTrue(vm.state.value.authenticated)
        assertEquals(SalesSessionState.Active("EMP001"), session.state.value)
        assertEquals("dev-1", tokens.deviceId)
    }

    @Test
    fun inactiveEmployeeAndRateLimitAndNoNetworkShowExpectedMessages() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        var mode = "inactive"
        val transport = RecordingFieldTransport { call ->
            if (call.path == "/field/auth/v1/captcha") {
                okResponse("""{"id":"cap-1","image":"2 + 3","length":1,"expiresIn":300}""")
            } else {
                when (mode) {
                    "inactive" -> problemResponse(422, "EMPLOYEE_INACTIVE", "Your employee account is inactive.")
                    "rate_limit" -> throw KitError.RateLimited(retryAfterSeconds = 45, message = "Too many requests", requestId = "req-429")
                    else -> throw KitError.Network("offline")
                }
            }
        }
        val tokens = TokenStore(testSecureStore(folder.newFolder("s4")), keyPrefix = "sales") { "inst-1" }
        val api = SalesAuthApi(transport)
        val vm = SalesSignInViewModel(SavedStateHandle(), api, SalesSessionManager(api, tokens, keys), tokens, keys, "Pixel", "0.1.0")

        vm.bootstrap()
        advanceUntilIdle()

        vm.submitLogin("9876543210", "5")
        advanceUntilIdle()
        assertEquals("Your employee account is inactive.", vm.state.value.outcomeError?.message)
        vm.dismissOutcomeError()

        mode = "rate_limit"
        vm.submitLogin("9876543210", "5")
        advanceUntilIdle()
        assertNotNull(vm.state.value.outcomeError)
        assertTrue(vm.state.value.outcomeError!!.message.contains("Too many"))
        vm.dismissOutcomeError()

        mode = "network"
        vm.submitLogin("9876543210", "5")
        advanceUntilIdle()
        assertEquals(SalesStrings.forLang("en").noNetworkMessage, vm.state.value.outcomeError?.message)
    }

    @Test
    fun processDeathDuringOtpRestoresChallengeWithoutStoringOtp() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        val transport = RecordingFieldTransport { call ->
            when (call.path) {
                "/field/auth/v1/captcha" -> okResponse("""{"id":"cap-1","image":"2 + 3","length":1,"expiresIn":300}""")
                "/field/auth/v1/login" -> okResponse("""{"expiresIn":300,"resendIn":0,"sendsLeft":2,"challengeId":"ch-restore","maskedMobile":"******4321"}""")
                else -> error("Unexpected path ${call.path}")
            }
        }
        val savedState = SavedStateHandle()
        val tokens = TokenStore(testSecureStore(folder.newFolder("s5")), keyPrefix = "sales") { "inst-1" }
        val api = SalesAuthApi(transport)
        val session = SalesSessionManager(api, tokens, keys)

        val vm1 = SalesSignInViewModel(savedState, api, session, tokens, keys, "Pixel", "0.1.0")
        vm1.bootstrap()
        advanceUntilIdle()
        vm1.submitLogin("9876543210", "5")
        advanceUntilIdle()
        assertEquals(SalesSignInStep.OTP, vm1.state.value.step)

        // Simulate process recreation with the same SavedStateHandle.
        val vm2 = SalesSignInViewModel(savedState, api, session, tokens, keys, "Pixel", "0.1.0")
        assertEquals(SalesSignInStep.OTP, vm2.state.value.step)
        assertEquals("ch-restore", vm2.state.value.challengeId)
        assertEquals("******4321", vm2.state.value.maskedMobile)
        assertEquals(2, vm2.state.value.sendsLeft)
        assertFalse(savedState.keys().any { it.contains("otp", ignoreCase = true) && it != "sales.signin.step" })
    }

    @Test
    fun cancellingCallerDuringRefreshCompletesRotationAndKeepsEmployeeSignedIn() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        var refreshStarted = false
        val transport = RecordingFieldTransport { call ->
            when {
                call.path.endsWith("/nonce") -> okResponse("""{"nonceId":"n-1","nonce":"proof-1","expiresIn":60}""")
                call.path.endsWith("/refresh") -> {
                    refreshStarted = true
                    delay(500)
                    okResponse(
                        """{"accessToken":"${"slfa_" + "n".repeat(43)}","refreshToken":"${"slfr_" + "r".repeat(43)}","expiresIn":600,"employeeCode":"EMP001"}""",
                    )
                }
                else -> error("Unexpected path ${call.path}")
            }
        }
        var now = 0L
        val tokens = TokenStore(testSecureStore(folder.newFolder("s6")), keyPrefix = "sales") { "inst-1" }
        val session = SalesSessionManager(SalesAuthApi(transport), tokens, keys, clock = { now })
        session.activateBoundSession("dev-1", "slfa_" + "a".repeat(43), "old-refresh", 100, "EMP001")

        now = 90_000L
        val callerJob = launch { session.authHeaders() }
        // Advance past nonce into refresh delay, then cancel caller (simulating closing a screen).
        testDispatcher.scheduler.advanceTimeBy(100)
        assertTrue(refreshStarted)
        callerJob.cancel()
        advanceUntilIdle()

        assertTrue(session.state.value is SalesSessionState.Active)
        assertEquals("slfr_" + "r".repeat(43), tokens.refreshToken)
        assertEquals(
            mapOf("Authorization" to "Bearer ${"slfa_" + "n".repeat(43)}"),
            session.authHeaders(),
        )
    }

    @Test
    fun signOutTellsTheTrackerOnceAndServerFaultDoesNotSignOut() = runTest(testDispatcher) {
        val cases = listOf(
            problemResponse(401, "SESSION_EXPIRED", "Ended") to 1,
            okResponse("not json") to 1,
            problemResponse(503, "NOT_READY", "Restarting") to 0,
        )
        for ((index, case) in cases.withIndex()) {
            val (refreshAnswer, expectedEnds) = case
            val transport = RecordingFieldTransport { call ->
                if (call.path.endsWith("/nonce")) {
                    okResponse("""{"nonceId":"n-1","nonce":"proof-1","expiresIn":60}""")
                } else {
                    refreshAnswer
                }
            }
            var now = 0L
            var ended = 0
            val tokens = TokenStore(testSecureStore(folder.newFolder("end$index")), keyPrefix = "sales") { "inst-1" }
            val session = SalesSessionManager(
                SalesAuthApi(transport), tokens, JvmSalesKeys(), clock = { now }, onSessionEnded = { ended++ },
            )
            session.activateBoundSession("dev-1", "slfa_" + "a".repeat(43), "old-refresh", 100, "EMP001")
            now = 90_000L
            runCatching { session.authHeaders() }
            assertEquals(expectedEnds, ended)
            assertEquals(expectedEnds == 1, session.state.value == SalesSessionState.SignedOut)
        }
    }

    @Test
    fun failedNonceOnNetworkOrServerErrorKeepsEmployeeSignedIn() = runTest(testDispatcher) {
        for (kind in listOf("network", "500")) {
            val keys = JvmSalesKeys()
            val transport = RecordingFieldTransport {
                if (kind == "network") throw KitError.Network("offline")
                else problemResponse(500, "SERVER_ERROR", "Server down")
            }
            var now = 0L
            val tokens = TokenStore(testSecureStore(folder.newFolder("s7-$kind")), keyPrefix = "sales") { "inst-1" }
            val session = SalesSessionManager(SalesAuthApi(transport), tokens, keys, clock = { now })
            session.activateBoundSession("dev-1", "slfa_" + "a".repeat(43), "old-refresh", 100, "EMP001")

            now = 90_000L
            val thrown = try {
                session.authHeaders()
                null
            } catch (e: dev.rd.session.SessionAuthException) {
                e
            }
            assertNotNull("Expected SessionAuthException for $kind", thrown)
            assertTrue("Expected Active session for $kind", session.state.value is SalesSessionState.Active)
            assertEquals("dev-1", tokens.deviceId)
            assertEquals("old-refresh", tokens.refreshToken)
        }
    }

    @Test
    fun loadProfileKeepsLastLoadedProfileOnFailedReloadAndShowsOfflineRetryOnProcessStart() = runTest(testDispatcher) {
        val keys = JvmSalesKeys()
        var online = false
        val transport = RecordingFieldTransport { call ->
            if (!online) throw KitError.Network("offline")
            when {
                call.path.endsWith("/nonce") -> okResponse("""{"nonceId":"n-1","nonce":"proof-1","expiresIn":60}""")
                call.path.endsWith("/refresh") -> okResponse(
                    """{"accessToken":"${"slfa_" + "n".repeat(43)}","refreshToken":"${"slfr_" + "r".repeat(43)}","expiresIn":600,"employeeCode":"EMP001"}""",
                )
                call.path == "/field/me/v1/" -> okResponse(
                    """{"employeeId":"emp-1","employeeCode":"EMP001","name":"Asha Verma","levelLabel":"Field Officer","permissions":[],"maskedMobile":"******4321"}""",
                )
                else -> error("Unexpected path ${call.path}")
            }
        }
        // Simulate process start with persisted binding & refresh token while offline.
        val dir = folder.newFolder("s8")
        TokenStore(testSecureStore(dir), keyPrefix = "sales") { "inst-1" }.apply {
            deviceId = "dev-1"
            refreshToken = "old-refresh"
        }
        val tokens = TokenStore(testSecureStore(dir), keyPrefix = "sales") { "inst-1" }
        val api = SalesAuthApi(transport)
        val session = SalesSessionManager(api, tokens, keys)
        val homeVm = SalesHomeViewModel(api, session)

        homeVm.loadProfile()
        advanceUntilIdle()
        assertTrue(homeVm.state.value is SalesHomeUiState.Error)
        assertTrue(session.state.value is SalesSessionState.Active)

        // Recover network and retry.
        online = true
        homeVm.loadProfile()
        advanceUntilIdle()
        val ready = homeVm.state.value as SalesHomeUiState.Ready
        assertEquals("Asha Verma", ready.profile.name)
        assertNull(ready.refreshError)

        // Fail reload: last loaded profile must remain visible with refreshError.
        online = false
        homeVm.loadProfile()
        advanceUntilIdle()
        val stillReady = homeVm.state.value as SalesHomeUiState.Ready
        assertEquals("Asha Verma", stillReady.profile.name)
        assertNotNull(stillReady.refreshError)
    }
}
