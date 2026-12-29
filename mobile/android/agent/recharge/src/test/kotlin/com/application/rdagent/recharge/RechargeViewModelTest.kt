package com.application.rdagent.recharge

import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertNotEquals
import com.application.rdagent.common.money.PendingMoneyRecord
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListRechargePlansResponseItemsItem
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

internal class FakeRechargeHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    tpinHandler: suspend () -> String? = { "123456" },
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
) : AgentHost {
    var sessionExpiredCalls = 0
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
    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = pendingStore,
    )
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_000_000L, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("recharge")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) {
            openedRoutes.add(serviceId to route)
        }
        override fun back() = Unit
        override fun sessionExpired() {
            sessionExpiredCalls += 1
        }
        override suspend fun signOut() = Unit
    }
}

private fun ok(body: String) = RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)
private fun err(status: Int, code: String, detail: String) = RawHttpResponse(
    status,
    """{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"}""".toByteArray(Charsets.UTF_8),
    null,
    "req-err",
    5,
)

class RechargeViewModelTest {

    private fun baseGet(path: String): RawHttpResponse = when {
        path.startsWith("/app/recharge/v1/operators") -> ok(
            """{"items":[{"code":"JIO","name":"Reliance Jio","kind":"prepaid"},{"code":"AIRTEL","name":"Airtel","kind":"prepaid"}]}""",
        )
        path.startsWith("/app/recharge/v1/circles") -> ok(
            """{"items":[{"code":"DEL","name":"Delhi NCR"},{"code":"MUM","name":"Mumbai"}]}""",
        )
        path.startsWith("/app/recharge/v1/suggestions") -> ok(
            """{"last":{"amount":29900,"operatorCode":"JIO","circleCode":"DEL","at":"2026-12-01T10:00:00Z"},"popular":[{"amount":29900,"count":5}]}""",
        )
        path.startsWith("/app/recharge/v1/plans") -> ok(
            """{"items":[{"id":"p1","category":"unlimited","amount":29900,"validity":"28 days","description":"2 GB/day unlimited calls"}],"version":"v1"}""",
        )
        else -> ok("{}")
    }

    @Test
    fun lookupAutoFillsOperatorAndCircleAndRespectsManualOverride() = runTest {
        val host = FakeRechargeHost(
            getHandler = ::baseGet,
            postHandler = { path, _, _ ->
                if (path == "/app/recharge/v1/lookup") {
                    ok("""{"operatorCode":"JIO","circleCode":"DEL"}""")
                } else {
                    ok("{}")
                }
            },
        )
        val vm = RechargeViewModel(host)
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.lookupNumber()

        assertEquals("JIO", vm.state.value.operatorCode)
        assertEquals("DEL", vm.state.value.circleCode)
        assertEquals(29900L, vm.state.value.suggestions?.last?.amount)

        vm.selectOperator("AIRTEL")
        vm.selectCircle("MUM")
        vm.updateNumber("9123456789")
        vm.lookupNumber()
        assertEquals("AIRTEL", vm.state.value.operatorCode)
        assertEquals("MUM", vm.state.value.circleCode)
    }

    @Test
    fun pickPlanAndValidateSuccessNavigatesToReceipt() = runTest {
        val host = FakeRechargeHost(
            getHandler = ::baseGet,
            postHandler = { path, _, key ->
                assertNotNull(key)
                if (path == "/app/transactions/v1/transactions") {
                    ok(
                        """{"id":"txn-1","service":"recharge","amount":29900,"state":"success","reason":null,"partnerRef":"OPR-1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Recharge successful"}""",
                    )
                } else {
                    ok("{}")
                }
            },
        )
        val vm = RechargeViewModel(host)
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.selectOperator("JIO")
        vm.selectCircle("DEL")
        vm.pickPlan(
            AppListRechargePlansResponseItemsItem(
                id = "p1",
                category = "unlimited",
                amount = 29900L,
                validity = "28 days",
                description = "2 GB/day",
            ),
        )
        assertTrue(vm.validateForConfirm())
        vm.submitPayment()

        assertEquals(listOf("recharge" to "dashboard/receipt/txn-1"), host.openedRoutes)
    }

    @Test
    fun moneyFailedShowsBackendMessageVerbatim() = runTest {
        val host = FakeRechargeHost(
            getHandler = ::baseGet,
            postHandler = { path, _, _ ->
                if (path == "/app/transactions/v1/transactions") {
                    err(429, "MONEY_COOLDOWN", "Please wait 30 seconds before trying again.")
                } else {
                    ok("{}")
                }
            },
        )
        val vm = RechargeViewModel(host)
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.selectOperator("JIO")
        vm.selectCircle("DEL")
        vm.pickPlan(
            AppListRechargePlansResponseItemsItem("p-199", "unlimited", 19900L, "28 days", "1.5 GB/day"),
        )
        assertTrue(vm.validateForConfirm())
        vm.submitPayment()

        assertEquals(
            "Please wait 30 seconds before trying again.",
            vm.state.value.outcomeDialog?.message,
        )
    }

    @Test
    fun cancelKeepsFormInputs() = runTest {
        val host = FakeRechargeHost(
            getHandler = ::baseGet,
            tpinHandler = { null },
        )
        val vm = RechargeViewModel(host)
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.selectOperator("JIO")
        vm.selectCircle("DEL")
        vm.pickPlan(
            AppListRechargePlansResponseItemsItem("p-299", "unlimited", 29900L, "28 days", "2 GB/day"),
        )
        assertTrue(vm.validateForConfirm())
        vm.submitPayment()

        assertEquals("9876543210", vm.state.value.number)
        assertEquals("JIO", vm.state.value.operatorCode)
        assertEquals("299.00", vm.state.value.amountInput)
        assertNull(vm.state.value.outcomeDialog)
        assertTrue(host.openedRoutes.isEmpty())
    }

    @Test
    fun sessionExpiredTriggersNavigator() = runTest {
        val host = FakeRechargeHost(
            getHandler = ::baseGet,
            postHandler = { path, _, _ ->
                if (path == "/app/transactions/v1/transactions") {
                    err(401, "SESSION_EXPIRED", "Session expired")
                } else {
                    ok("{}")
                }
            },
        )
        val vm = RechargeViewModel(host)
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.selectOperator("JIO")
        vm.selectCircle("DEL")
        vm.pickPlan(
            AppListRechargePlansResponseItemsItem("p-299", "unlimited", 29900L, "28 days", "2 GB/day"),
        )
        assertTrue(vm.validateForConfirm())
        vm.submitPayment()

        assertEquals(1, host.sessionExpiredCalls)
    }

    @Test
    fun leaveGuardBlocksOnlyWhileARequestIsInFlight() {
        val idle = RechargeUiState()
        assertNull(rechargeLeavePolicy(idle, RechargeStrings.en))
        assertTrue(rechargeLeavePolicy(idle.copy(submitting = true), RechargeStrings.en) is AgentLeavePolicy.Block)
        assertTrue(rechargeLeavePolicy(idle.copy(dthInfoLoading = true), RechargeStrings.hi) is AgentLeavePolicy.Block)
        assertNull(rechargeLeavePolicy(idle.copy(pending = RechargePendingState(message = "Processing")), RechargeStrings.en))
    }

    @Test
    fun lateSuggestionsForAnOldOperatorAreDropped() = runTest {
        var changeOperatorWhileLoading = false
        lateinit var vm: RechargeViewModel
        val host = FakeRechargeHost(
            getHandler = { path ->
                if (changeOperatorWhileLoading && path.startsWith("/app/recharge/v1/suggestions")) {
                    vm.selectOperator("AIRTEL")
                }
                baseGet(path)
            },
        )
        vm = RechargeViewModel(host)
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.selectOperator("JIO")
        vm.reloadSuggestions()
        assertNotNull(vm.state.value.suggestions)
        assertEquals("", vm.state.value.amountInput)

        vm.selectCircle("MUM")
        assertNull(vm.state.value.suggestions)

        changeOperatorWhileLoading = true
        vm.reloadSuggestions()
        assertNull(vm.state.value.suggestions)
    }

    @Test
    fun todayListAsksForIstTodayAndAppendsTheNextPage() = runTest {
        val paths = mutableListOf<String>()
        val host = FakeRechargeHost(
            getHandler = { path ->
                paths.add(path)
                ok("""{"items":[],"nextCursor":"next-1"}""")
            },
        )
        val vm = RechargeViewModel(host, clock = { java.time.Instant.parse("2026-12-27T20:00:00Z").toEpochMilli() })
        vm.loadToday()
        vm.loadToday(vm.state.value.todayNextCursor)

        assertTrue(paths[0].contains("service=recharge"))
        assertTrue(paths[0].contains("from=2026-12-28&to=2026-12-28"))
        assertTrue(paths[1].contains("cursor=next-1"))
    }

    @Test
    fun pendingPollerIsSharedPerIdAndStopsAfterTheFinalStatus() = runTest {
        val vm = RechargeViewModel(FakeRechargeHost())
        val poller = vm.pendingPoller("txn-1")
        assertSame(poller, vm.pendingPoller("txn-1"))

        var checks = 0
        poller.poll { ++checks == 3 }
        poller.checkNow { ++checks > 0 }
        assertEquals(3, checks)
    }

    private suspend fun review(vm: RechargeViewModel, amount: Long) {
        vm.loadCatalogue()
        vm.updateNumber("9876543210")
        vm.selectOperator("JIO")
        vm.selectCircle("DEL")
        vm.pickPlan(
            AppListRechargePlansResponseItemsItem(
                id = "p-$amount",
                category = "unlimited",
                amount = amount,
                validity = "28 days",
                description = "2 GB/day",
            ),
        )
        assertTrue(vm.validateForConfirm())
    }

    private fun moneyHost(sent: MutableList<Pair<String?, String>>, answer: () -> RawHttpResponse) =
        FakeRechargeHost(
            getHandler = ::baseGet,
            postHandler = { path, body, key ->
                if (path == "/app/transactions/v1/transactions") {
                    sent.add(key to body)
                    answer()
                } else {
                    ok("{}")
                }
            },
        )

    @Test
    fun sentRechargeIsSpentUntilANewReviewAndResumeUsesItsOwnRecord() = runTest {
        val sent = mutableListOf<Pair<String?, String>>()
        val host = moneyHost(sent) { err(409, "OUTCOME_UNKNOWN", "Outcome unknown") }
        val vm = RechargeViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("recharge") })
        review(vm, 29_900L)
        vm.submitPayment()
        val first = host.money.pendingRecords("recharge").single()
        assertEquals(first, vm.state.value.pending?.record)

        vm.submitPayment()
        assertEquals(1, sent.size)
        assertEquals(listOf(first), host.money.pendingRecords("recharge"))

        review(vm, 49_900L)
        vm.submitPayment()
        assertEquals(2, sent.size)
        assertNotEquals(sent[0].first, sent[1].first)

        vm.resumePending(first)
        assertEquals(first.idempotencyKey, sent[2].first)
        assertEquals(withoutTpin(first.bodyWithoutTpinJson), withoutTpin(sent[2].second))
    }

    @Test
    fun failedResumeRechecksTheBannerAndStopsChecking() = runTest {
        val sent = mutableListOf<Pair<String?, String>>()
        var fail = false
        val host = moneyHost(sent) {
            if (fail) err(422, "LIMIT_EXCEEDED", "Rejected") else err(409, "OUTCOME_UNKNOWN", "Outcome unknown")
        }
        val vm = RechargeViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("recharge") })
        review(vm, 29_900L)
        vm.submitPayment()
        vm.checkStoredPendingRecords()
        fail = true
        vm.resumePending()
        assertNull(vm.state.value.availablePendingRecord)
        assertFalse(vm.state.value.pending?.checking == true)
    }

    @Test
    fun unreadableSavedBodyShowsAMessageAndKeepsTheRecord() = runTest {
        val host = FakeRechargeHost()
        val vm = RechargeViewModel(host)
        vm.resumePending(PendingMoneyRecord("recharge", "key-1", "/app/transactions/v1/transactions", "not json", 0L))
        assertEquals(RechargeStrings.en.cannotResumeTitle, vm.state.value.outcomeDialog?.title)
        assertFalse(vm.state.value.submitting)
    }

    @Test
    fun loadPlansResetsLoadingWhenCancelled() = runTest {
        val host = FakeRechargeHost(getHandler = { route ->
            if (route.contains("plans")) throw kotlinx.coroutines.CancellationException("left screen")
            ok("""{"items":[]}""")
        })
        val vm = RechargeViewModel(host)
        vm.selectOperator("OP1")
        vm.selectCircle("C1")
        runCatching { vm.loadPlans() }
        assertFalse(vm.state.value.plansLoading)
    }

    @Test
    fun loadPlansIgnoresStaleResponseWhenOverlapped() = runTest {
        val started = java.util.concurrent.CountDownLatch(1)
        val release = java.util.concurrent.CountDownLatch(1)
        var callCount = 0
        val host = FakeRechargeHost(getHandler = { route ->
            if (route.contains("plans")) {
                if (++callCount == 1) {
                    started.countDown()
                    release.await(2, java.util.concurrent.TimeUnit.SECONDS)
                    ok("""{"items":[{"id":"plan-old","category":"Topup","amount":1000,"validity":"28d","description":"Old"}],"version":"v1"}""")
                } else {
                    ok("""{"items":[{"id":"plan-new","category":"Topup","amount":2000,"validity":"28d","description":"New"}],"version":"v1"}""")
                }
            } else {
                ok("""{"items":[]}""")
            }
        })
        val vm = RechargeViewModel(host)
        vm.selectOperator("OP1")
        vm.selectCircle("C1")
        val stale = launch(kotlinx.coroutines.Dispatchers.IO) { vm.loadPlans() }
        started.await(2, java.util.concurrent.TimeUnit.SECONDS)
        vm.loadPlans()
        assertEquals(listOf("plan-new"), vm.state.value.plans.map { it.id })
        release.countDown()
        stale.join()
        assertEquals(listOf("plan-new"), vm.state.value.plans.map { it.id })
    }

    private fun withoutTpin(body: String) =
        JsonObject(AppJson.parseToJsonElement(body).jsonObject.filterKeys { it != "tpin" })
}
