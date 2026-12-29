package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.BiometricResult
import com.application.rdagent.common.BiometricState
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.money.TpinRequest
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeDashboardHost(
    private val handler: (String) -> RawHttpResponse,
    enabledServices: Set<String> = setOf("recharge", "bbps", "bc", "credit"),
    override val biometric: AgentBiometric? = null,
) : AgentHost {
    var sessionExpiredCalls = 0
    var signOutCalls = 0
    var tpinConfiguredCalls = 0
    var updatedTokens: List<String>? = null
    val openedRoutes = mutableListOf<Pair<String, String?>>()

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
        override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) {
            updatedTokens = listOf(accessToken, refreshToken, agentCode)
        }
    }

    override fun onTpinConfigured() {
        tpinConfiguredCalls += 1
    }

    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            handler(pathOrUrl)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler(pathOrUrl)

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler(pathOrUrl)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler(pathOrUrl)
    }

    override val tpin: TpinPrompter = TpinPrompter { null }

    override val money: MoneySubmitter
        get() = error("Dashboard does not submit money")

    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(enabledServices))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) {
            openedRoutes.add(serviceId to route)
        }
        override fun back() = Unit
        override fun sessionExpired() {
            sessionExpiredCalls += 1
        }
        override suspend fun signOut() {
            signOutCalls += 1
        }
    }
}

private class FakeAgentBiometric : AgentBiometric {
    override val state = MutableStateFlow(BiometricState(available = true, enabled = false))
    var result: BiometricResult = BiometricResult.Success
    var onChange: () -> Unit = {}

    override suspend fun enable() = change(true)
    override suspend fun disable() = change(false)

    private fun change(enabled: Boolean): BiometricResult {
        onChange()
        if (result == BiometricResult.Success) state.value = state.value.copy(enabled = enabled)
        return result
    }
}

private fun okJson(body: String) = RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)
private fun errJson(status: Int, code: String, detail: String) = RawHttpResponse(
    status,
    """{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"}""".toByteArray(Charsets.UTF_8),
    null,
    "req-err",
    5,
)

class DashboardViewModelsTest {

    @Test
    fun homeLoadsDataThenFiltersAndHandlesErrorRetry() = runTest {
        var fail = false
        val host = FakeDashboardHost(
            handler = { path ->
                if (fail) return@FakeDashboardHost errJson(503, "DOWN", "Service unavailable")
                when {
                    path.startsWith("/app/wallet/v1/wallet") ->
                        okJson("""{"currency":"INR","balance":500000,"held":10000,"available":490000,"asOf":"2026-12-12T10:00:00Z"}""")
                    path.startsWith("/app/dashboard/v1/dashboard/summary") ->
                        okJson("""{"asOf":"2026-12-12T10:00:00Z","today":{"volume":20000,"count":2,"success":1,"pending":1,"failed":0,"reversed":0,"successRate":0.5},"yesterday":{"volume":10000,"count":1},"last7Days":[],"serviceMix":[],"todayReview":[]}""")
                    path.startsWith("/app/dashboard/v1/home") ->
                        okJson("""{"tiles":[],"banners":[],"notices":[],"recentTransactions":[]}""")
                    path.startsWith("/app/transactions/v1/transactions") ->
                        okJson("""{"items":[{"id":"t1","service":"recharge","amount":10000,"state":"success","reason":null,"partnerRef":"R1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:00Z","reversedAt":null},{"id":"t2","service":"bbps","amount":10000,"state":"pending","reason":null,"partnerRef":"R2","createdAt":"2026-12-12T10:01:00Z","updatedAt":"2026-12-12T10:01:00Z","completedAt":null,"reversedAt":null}],"nextCursor":null}""")
                    else -> okJson("{}")
                }
            },
        )
        val vm = HomeViewModel(host)
        vm.load()

        assertEquals(490000L, vm.state.value.wallet?.available)
        assertEquals(1, vm.state.value.filteredTransactions.size)
        assertEquals("t1", vm.state.value.filteredTransactions.first().id)

        fail = true
        vm.load(isRefresh = true)
        assertEquals("Service unavailable", vm.state.value.error?.message)
        assertNotNull(vm.state.value.outcomeError)
        vm.dismissOutcomeError()
        assertNull(vm.state.value.outcomeError)

        fail = false
        vm.load(isRefresh = true)
        assertNull(vm.state.value.error)
    }

    @Test
    fun reportsPagesAndKeepsFilters() = runTest {
        val requestedPaths = mutableListOf<String>()
        val host = FakeDashboardHost(
            handler = { path ->
                requestedPaths.add(path)
                if (path.contains("cursor=c2")) {
                    okJson("""{"service":"bbps","items":[{"id":"r2","service":"bbps","createdAt":"2026-12-12T09:00:00Z","completedAt":null,"amount":5000,"total":5000,"state":"pending","reasonCode":null,"reference":"REF2"},{"id":"r3","service":"bbps","createdAt":"2026-12-12T08:00:00Z","completedAt":null,"amount":7500,"total":7500,"state":"success","reasonCode":null,"reference":"REF3"}],"nextCursor":null,"counts":{"pending":1,"success":2,"failed":0,"reversed":0}}""")
                } else {
                    okJson("""{"service":"bbps","items":[{"id":"r1","service":"bbps","createdAt":"2026-12-12T10:00:00Z","completedAt":null,"amount":10000,"total":10000,"state":"success","reasonCode":null,"reference":"REF1"}],"nextCursor":"c2","counts":{"pending":1,"success":1,"failed":0,"reversed":0}}""")
                }
            },
        )
        val vm = ReportsViewModel(host)
        vm.applyFilters("bbps", ReportStateFilter.ALL, DatePreset.LAST_7_DAYS, null)
        assertEquals("bbps", vm.state.value.selectedService)
        assertEquals(DatePreset.LAST_7_DAYS, vm.state.value.selectedPreset)
        assertEquals(1, vm.state.value.rows.size)
        assertEquals("c2", vm.state.value.nextCursor)

        vm.loadMore()
        assertEquals(listOf("r1", "r3"), vm.state.value.rows.map { it.id })
        assertTrue(vm.state.value.endReached)
        assertTrue(requestedPaths.last().contains("cursor=c2"))
        assertTrue(requestedPaths.last().contains("service=bbps"))
    }

    @Test
    fun statementHandlesEmptyAndPaging() = runTest {
        var empty = false
        val host = FakeDashboardHost(
            handler = { path ->
                if (empty) {
                    okJson("""{"items":[],"nextCursor":null}""")
                } else if (path.contains("cursor=s2")) {
                    okJson("""{"items":[{"id":"st2","direction":"credit","amount":5000,"balanceAfter":15000,"narration":"Top up","at":"2026-12-12T09:00:00Z","transactionReference":null,"service":null}],"nextCursor":null}""")
                } else {
                    okJson("""{"items":[{"id":"st1","direction":"debit","amount":1000,"balanceAfter":10000,"narration":"Recharge","at":"2026-12-12T10:00:00Z","transactionReference":"t1","service":"recharge"}],"nextCursor":"s2"}""")
                }
            },
        )
        val vm = StatementViewModel(host)
        vm.loadInitial()
        assertEquals(1, vm.state.value.items.size)
        vm.loadMore()
        assertEquals(2, vm.state.value.items.size)
        assertTrue(vm.state.value.endReached)

        empty = true
        vm.applyRange(DatePreset.TODAY, null)
        assertTrue(vm.state.value.items.isEmpty())
    }

    @Test
    fun profileAcceptsTermsAndSignsOut() = runTest {
        val host = FakeDashboardHost(
            handler = { path ->
                when {
                    path.startsWith("/app/dashboard/v1/profile") ->
                        okJson("""{"id":"u1","name":"Agent","mobile":"9876543210","status":"active","role":"agent","createdAt":"2026-01-01T00:00:00Z","entitlements":["recharge"],"factors":{"pinSet":true,"tpinSet":true,"tpinChangedAt":null},"moneyBlockedUntil":null}""")
                    path.startsWith("/app/profile/v1/me/profile/details") ->
                        okJson("""{"ownerName":"Agent","mobileLast4":"3210","businessName":"Shop","email":null,"address":null,"updatedAt":null}""")
                    path.startsWith("/app/profile/v1/me/profile/terms") ->
                        okJson("""{"documents":[{"document":"terms","currentVersion":"2.0","acceptedVersion":"2.0","acceptedAt":"2026-12-12T10:00:00Z"}]}""")
                    path.startsWith("/app/auth/v1/logout") ->
                        okJson("""{"status":"ok"}""")
                    else -> okJson("{}")
                }
            },
        )
        val vm = ProfileViewModel(host)
        vm.load()
        assertEquals("Agent", vm.state.value.profile?.name)

        vm.acceptTerms(AppGetProfileTermsResponseDocumentsItemDocument.TERMS, "2.0")
        assertEquals("Terms accepted.", vm.state.value.outcomeSuccessMessage)

        vm.signOut()
        assertEquals(1, host.signOutCalls)
        assertEquals(0, host.sessionExpiredCalls)
    }

    @Test
    fun profileTogglesBiometricsAndShowsBusyDuringUpdate() = runTest {
        val biometric = FakeAgentBiometric()
        val vm = ProfileViewModel(FakeDashboardHost(handler = { error("Unexpected request") }, biometric = biometric))
        biometric.onChange = { assertTrue(vm.state.value.biometricBusy) }

        vm.setBiometricEnabled(true)
        assertEquals(true, vm.biometricState?.value?.enabled)
        assertFalse(vm.state.value.biometricBusy)

        vm.setBiometricEnabled(false)
        assertEquals(false, vm.biometricState?.value?.enabled)
        assertFalse(vm.state.value.biometricBusy)
    }

    @Test
    fun profileKeepsBiometricSettingOnCancelOrFailure() = runTest {
        val biometric = FakeAgentBiometric()
        val vm = ProfileViewModel(FakeDashboardHost(handler = { error("Unexpected request") }, biometric = biometric))
        biometric.result = BiometricResult.Cancelled

        vm.setBiometricEnabled(true)
        assertEquals(false, vm.biometricState?.value?.enabled)
        assertNull(vm.state.value.biometricError)
        assertFalse(vm.state.value.biometricBusy)

        biometric.state.value = BiometricState(available = true, enabled = true)
        val failure = BiometricResult.Failed("Please try again later.", "req-biometric")
        biometric.result = failure
        vm.setBiometricEnabled(false)
        assertEquals(true, vm.biometricState?.value?.enabled)
        assertEquals(failure, vm.state.value.biometricError)
        assertFalse(vm.state.value.biometricBusy)
    }

    @Test
    fun olderReceiptAnswerCannotReplaceTheNewerOne() = runTest {
        lateinit var vm: ReceiptViewModel
        val host = FakeDashboardHost(
            handler = { path ->
                val id = path.substringAfterLast("/")
                // The agent opens t2 while the answer for t1 is still on its way.
                if (id == "t1") kotlinx.coroutines.runBlocking { vm.load("t2") }
                okJson("""{"id":"$id","service":"recharge","amount":19900,"state":"success","reason":null,"partnerRef":"OP1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:00Z","reversedAt":null}""")
            },
        )
        vm = ReceiptViewModel(host)
        vm.load("t1")
        assertEquals("t2", vm.state.value.transactionId)
        assertFalse(vm.state.value.loading)
    }

    @Test
    fun receiptLoadsAndMapsError() = runTest {
        var fail = false
        val host = FakeDashboardHost(
            handler = {
                if (fail) errJson(404, "NOT_FOUND", "Transaction not found")
                else okJson("""{"id":"t1","service":"recharge","amount":19900,"state":"success","reason":null,"partnerRef":"OP1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:00Z","reversedAt":null}""")
            },
        )
        val vm = ReceiptViewModel(host)
        vm.load("t1")
        assertNotNull(vm.state.value.receipt)
        assertNull(vm.state.value.error)

        fail = true
        vm.load("t2")
        assertEquals("Transaction not found", vm.state.value.error?.message)
    }

    @Test
    fun reportsFiltersReachQueryAndStaleResponseIsIgnored() = runTest {
        val requestedPaths = mutableListOf<String>()
        val firstResponseGate = CompletableDeferred<Unit>()
        var callCount = 0

        val suspendingTransport = object : AppTransport {
            override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse {
                requestedPaths.add(pathOrUrl)
                callCount += 1
                return if (callCount == 1) {
                    firstResponseGate.await()
                    okJson("""{"service":"recharge","items":[{"id":"stale-1","service":"recharge","createdAt":"2026-12-12T09:00:00Z","state":"pending","amount":1000,"total":1000}],"nextCursor":null,"counts":{"pending":1,"success":0,"failed":0,"reversed":0}}""")
                } else if (pathOrUrl.startsWith("/app/transactions/v1/transactions")) {
                    okJson("""{"items":[{"id":"all-1","service":"bbps","amount":5000,"state":"success","reason":null,"partnerRef":"BB1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:00Z","reversedAt":null}],"nextCursor":null}""")
                } else {
                    okJson("""{"service":"bbps","items":[{"id":"fresh-2","service":"bbps","createdAt":"2026-12-12T11:00:00Z","state":"success","amount":5000,"total":5000}],"nextCursor":null,"counts":{"pending":0,"success":1,"failed":0,"reversed":0}}""")
                }
            }

            override suspend fun postJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
                error("Unused")
            override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
                error("Unused")
            override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
                error("Unused")
        }

        val host = object : AgentHost {
            override val session = object : AgentSession {
                override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
                override suspend fun authHeaders() = emptyMap<String, String>()
            }
            override val transport: AppTransport = suspendingTransport
            override val tpin: TpinPrompter = TpinPrompter { null }
            override val money: MoneySubmitter get() = error("Unused")
            override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
            override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("recharge", "bbps")))
            override val navigator: AgentNavigator = object : AgentNavigator {
                override fun openService(serviceId: String, route: String?) = Unit
                override fun back() = Unit
                override fun sessionExpired() = Unit
                override suspend fun signOut() = Unit
            }
        }

        val vm = ReportsViewModel(host)
        val staleJob = launch {
            vm.applyFilters(
                service = "recharge",
                status = ReportStateFilter.ALL,
                preset = DatePreset.TODAY,
                customRange = null,
            )
        }
        testScheduler.runCurrent()

        vm.applyFilters(
            service = "bbps",
            status = ReportStateFilter.SUCCESS,
            preset = DatePreset.CUSTOM,
            customRange = IstDateRange("2026-12-01", "2026-12-12"),
            searchQuery = "98765",
            serviceFilters = mapOf("category" to "electricity"),
        )
        firstResponseGate.complete(Unit)
        staleJob.join()

        assertEquals(listOf("fresh-2"), vm.state.value.rows.map { it.id })
        val bbpsQuery = requestedPaths.last()
        assertTrue(bbpsQuery.contains("service=bbps"))
        assertTrue(bbpsQuery.contains("state=success"))
        assertTrue(bbpsQuery.contains("from=2026-12-01"))
        assertTrue(bbpsQuery.contains("to=2026-12-12"))
        assertTrue(bbpsQuery.contains("search=98765"))
        assertTrue(bbpsQuery.contains("category=electricity"))

        // Switching to "All" queries /app/transactions/v1/transactions with YYYY-MM-DD dates
        vm.selectService(null)
        assertEquals(listOf("all-1"), vm.state.value.rows.map { it.id })
        val allQuery = requestedPaths.last()
        assertTrue(allQuery.startsWith("/app/transactions/v1/transactions"))
        assertTrue(allQuery.contains("from=2026-12-01"))
        assertTrue(allQuery.contains("to=2026-12-12"))
        assertFalse(allQuery.contains("T00:00:00"))
        assertFalse(allQuery.contains("state="))
    }

    @Test
    fun dateRangeValidationEnforcesMax31Days() {
        assertNull(validateDateRange("2026-12-01", "2026-12-31"))
        assertEquals(DashboardStrings.dateRangeTooLong, validateDateRange("2026-11-01", "2026-12-15"))
        assertEquals(DashboardStrings.invalidDateRange, validateDateRange("2026-12-15", "2026-12-01"))
    }

    @Test
    fun newPasswordNeedsEightToTwentyWithALetterAndADigit() = runTest {
        val vm = SecurityChangeViewModel(FakeDashboardHost(handler = { error("nothing is sent: $it") }))
        suspend fun errorFor(password: String): String? {
            // The confirmation never matches, so nothing is sent.
            assertFalse(vm.submitPasswordChange("x".repeat(30), password, "", "en"))
            assertNull(vm.state.value.currentPasswordError)
            return vm.state.value.newPasswordError
        }
        listOf("abcde12", "a".repeat(20) + "1", "abcdefgh", "12345678").forEach {
            assertEquals(it, DashboardStrings.newPasswordTooShort, errorFor(it))
        }
        listOf("abcdefg1", "a".repeat(19) + "1", "Ab#1 !@-", "  abc123  ").forEach {
            assertNull(it, errorFor(it))
        }
    }

    @Test
    fun securityChangeValidatesAndRotatesTokensOnSuccess() = runTest {
        val host = FakeDashboardHost(
            handler = { path ->
                when (path) {
                    "/app/auth/v1/password/change" -> okJson(
                        """{"status":"ok","accessToken":"app_new","refreshToken":"apr_new","expiresIn":600,"agentCode":"10000001"}""",
                    )
                    "/app/auth/v1/tpin/change/otp" -> okJson(
                        """{"id":"11111111-1111-1111-1111-111111111111","expiresIn":300,"resendIn":30,"sendsLeft":2}""",
                    )
                    "/app/auth/v1/tpin/change" -> RawHttpResponse(
                        422,
                        """{"code":"OTP_INVALID","detail":"Invalid OTP","attemptsLeft":4}""".toByteArray(Charsets.UTF_8),
                        null,
                        "req-1",
                        5,
                    )
                    "/app/auth/v1/tpin/setup" -> okJson(
                        """{"status":"ok","accessToken":"app_tpin","refreshToken":"apr_tpin","expiresIn":600,"agentCode":"10000001"}""",
                    )
                    else -> errJson(404, "NOT_FOUND", "Not found")
                }
            },
        )
        val vm = SecurityChangeViewModel(host)

        // Multi-field password validation sets all errors at once
        assertFalse(vm.submitPasswordChange("", "short", "mismatch", "en"))
        assertNotNull(vm.state.value.currentPasswordError)
        assertNotNull(vm.state.value.newPasswordError)
        assertNotNull(vm.state.value.confirmPasswordError)

        // Valid password change updates tokens
        assertTrue(vm.submitPasswordChange("Current#Pass2026", "Fresh#Unique2026", "Fresh#Unique2026", "en"))
        assertEquals(listOf("app_new", "apr_new", "10000001"), host.updatedTokens)
        assertNotNull(vm.state.value.outcomeSuccessMessage)
        vm.dismissOutcome()

        // TPIN OTP + attemptsLeft error mapping
        vm.sendTpinOtp()
        assertEquals("11111111-1111-1111-1111-111111111111", vm.state.value.otpChallengeId)
        assertFalse(vm.submitTpinChange("000000", "847261", "847261", "en"))
        assertTrue(vm.state.value.otpError?.contains("4 attempts left") == true)

        // TPIN setup updates tokens and clears tpinSetupRequired
        assertTrue(vm.submitTpinSetup("847261", "847261", "en"))
        assertEquals(listOf("app_tpin", "apr_tpin", "10000001"), host.updatedTokens)
        assertEquals(1, host.tpinConfiguredCalls)
    }

    @Test
    fun moneyTransferHasAReportFilterUnderItsAppName() {
        val host = FakeDashboardHost({ error("no call expected") }, enabledServices = setOf("recharge", "dmt"))

        assertEquals(setOf("recharge", "bc", "credit"), ReportsViewModel(host).availableServices.toSet())
    }

    @Test
    fun homeAndProfileReloadAfterCancellation() = runTest {
        var cancelHome = true
        var cancelProfile = true
        val host = FakeDashboardHost(
            handler = { path ->
                when {
                    path.startsWith("/app/wallet/v1/wallet") -> {
                        if (cancelHome) {
                            cancelHome = false
                            throw kotlinx.coroutines.CancellationException("left home")
                        }
                        okJson("""{"currency":"INR","balance":1000,"held":0,"available":1000,"asOf":"2026-12-12T10:00:00Z"}""")
                    }
                    path.startsWith("/app/dashboard/v1/dashboard/summary") ->
                        okJson("""{"asOf":"2026-12-12T10:00:00Z","today":{"volume":20000,"count":2,"success":1,"pending":1,"failed":0,"reversed":0,"successRate":0.5},"yesterday":{"volume":10000,"count":1},"last7Days":[],"serviceMix":[],"todayReview":[]}""")
                    path.startsWith("/app/dashboard/v1/home") ->
                        okJson("""{"tiles":[],"banners":[],"notices":[],"recentTransactions":[]}""")
                    path.startsWith("/app/transactions/v1/transactions") -> okJson("""{"items":[],"nextCursor":null}""")
                    path.startsWith("/app/dashboard/v1/profile") -> {
                        if (cancelProfile) {
                            cancelProfile = false
                            throw kotlinx.coroutines.CancellationException("left profile")
                        }
                        okJson("""{"id":"u1","name":"Agent","mobile":"9876543210","status":"active","role":"agent","createdAt":"2026-01-01T00:00:00Z","entitlements":["recharge"],"factors":{"pinSet":true,"tpinSet":true,"tpinChangedAt":null},"moneyBlockedUntil":null}""")
                    }
                    path.startsWith("/app/profile/v1/me/profile/details") ->
                        okJson("""{"ownerName":"Agent","mobileLast4":"3210","businessName":"Shop","email":null,"address":null,"updatedAt":null}""")
                    path.startsWith("/app/profile/v1/me/profile/terms") ->
                        okJson("""{"documents":[{"document":"terms","currentVersion":"2.0","acceptedVersion":"2.0","acceptedAt":"2026-12-12T10:00:00Z"}]}""")
                    else -> okJson("{}")
                }
            },
        )
        val homeVm = HomeViewModel(host)
        runCatching { homeVm.load(isRefresh = false) }
        assertFalse(homeVm.state.value.loading)
        assertNull(homeVm.state.value.error)
        homeVm.load(isRefresh = false)
        assertFalse(homeVm.state.value.loading)
        assertEquals(1000L, homeVm.state.value.wallet?.available)

        val profileVm = ProfileViewModel(host)
        runCatching { profileVm.load() }
        assertNull(profileVm.state.value.error)
        assertNull(profileVm.state.value.outcomeError)
        profileVm.load()
        assertFalse(profileVm.state.value.loading)
        assertEquals("u1", profileVm.state.value.profile?.id)
    }
}
