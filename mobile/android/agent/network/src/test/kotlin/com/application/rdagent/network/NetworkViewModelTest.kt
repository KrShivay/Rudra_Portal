package com.application.rdagent.network

import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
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

internal class FakeNetworkHost(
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
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("network")))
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

class NetworkViewModelTest {

    private val distributorProfileJson = """
        {"id":"agent-1","name":"Dist","mobile":"9876543210","status":"active","role":"distributor","createdAt":"2026-01-01T00:00:00Z","entitlements":["network"],"factors":{"pinSet":true,"tpinSet":true,"tpinChangedAt":null},"moneyBlockedUntil":null}
    """.trimIndent()

    private val membersJson = """
        {"items":[{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233","status":"active","consented":true,"balance":250000,"reversible":true},{"id":"m-2","name":"Neha Ent","mobile":"9845098450","status":"active","consented":false,"balance":0,"reversible":false}],"nextCursor":null}
    """.trimIndent()

    private val quoteJson = """
        {"kind":"credit","recipientId":"m-1","amount":50000,"id":"q-1","recipient":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"fee":0,"total":50000,"minAmount":100,"maxAmount":5000000,"expiresAt":"2099-01-01T00:00:00Z"}
    """.trimIndent()

    @Test
    fun profileDistributorEnablesSendingAndHistoryErrorRetries() = runTest {
        var failHistory = true
        val host = FakeNetworkHost(
            getHandler = { path ->
                when {
                    path == "/app/dashboard/v1/profile" -> ok(distributorProfileJson)
                    path.startsWith("/app/network/v1/transfers") ->
                        if (failHistory) err(503, "UNAVAILABLE", "History unavailable") else ok("""{"items":[],"nextCursor":null}""")
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host)
        vm.loadProfile()
        assertTrue(vm.state.value.canSend)

        vm.loadHistory()
        assertEquals("History unavailable", vm.state.value.historyError)

        failHistory = false
        vm.loadHistory()
        assertNull(vm.state.value.historyError)
        assertTrue(vm.state.value.historyItems.isEmpty())
    }

    @Test
    fun creditValidationRejectsUnconsentedMemberAndLowAmount() = runTest {
        val host = FakeNetworkHost(
            postHandler = { path, _, _ ->
                if (path == "/app/network/v1/members/search") ok(membersJson) else ok("{}")
            },
        )
        val vm = NetworkViewModel(host)
        vm.searchMembers()

        val unconsented = vm.state.value.members[1]
        vm.selectMember(unconsented)
        vm.updateAmount("0.50")
        assertFalse(vm.reviewAndQuote())
        assertEquals("Consent required", vm.state.value.fieldErrors.recipient)
        assertNotNull(vm.state.value.fieldErrors.amount)
    }

    @Test
    fun transferSuccessOpensReceipt() = runTest {
        val host = FakeNetworkHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    "/app/network/v1/transfers" -> ok(
                        """{"id":"tr-1","kind":"credit","direction":"sent","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"success","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","message":"Network credit completed."}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host)
        vm.searchMembers()
        vm.selectMember(vm.state.value.members.first())
        vm.updateAmount("500")
        assertTrue(vm.reviewAndQuote())
        assertEquals(NetworkNavEvent.OpenConfirm, vm.lastNavEvent.value)
        vm.consumeNavEvent()

        vm.submitTransfer()
        assertEquals(NetworkNavEvent.OpenReceipt("tr-1"), vm.lastNavEvent.value)
        assertEquals("", vm.state.value.amountInput)
    }

    @Test
    fun transferPendingAndCheckStatusResolvesToReceipt() = runTest {
        var pollCount = 0
        val host = FakeNetworkHost(
            getHandler = { path ->
                if (path == "/app/network/v1/transfers/tr-p") {
                    pollCount += 1
                    if (pollCount < 7) {
                        ok("""{"id":"tr-p","kind":"credit","direction":"sent","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"pending","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":null,"message":"Still processing"}""")
                    } else {
                        ok("""{"id":"tr-p","kind":"credit","direction":"sent","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"success","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:05Z","message":"Done"}""")
                    }
                } else {
                    ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    "/app/network/v1/transfers" -> ok(
                        """{"id":"tr-p","kind":"credit","direction":"sent","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"pending","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":null,"message":"Processing"}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host)
        vm.searchMembers()
        vm.selectMember(vm.state.value.members.first())
        vm.updateAmount("500")
        assertTrue(vm.reviewAndQuote())
        vm.consumeNavEvent()

        vm.submitTransfer()
        assertEquals(NetworkNavEvent.OpenPending, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.pending)

        vm.checkPendingStatusById("tr-p")
        assertNull(vm.state.value.pending)
        assertEquals(NetworkNavEvent.OpenReceipt("tr-p"), vm.lastNavEvent.value)
    }

    @Test
    fun transferFailedShowsBackendMessageVerbatim() = runTest {
        val host = FakeNetworkHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    "/app/network/v1/transfers" -> ok(
                        """{"id":"tr-f","kind":"credit","direction":"sent","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"failed","reason":"INSUFFICIENT_BALANCE","createdAt":"2026-12-12T10:00:00Z","completedAt":null,"message":"Insufficient available wallet balance."}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host)
        vm.searchMembers()
        vm.selectMember(vm.state.value.members.first())
        vm.updateAmount("500")
        assertTrue(vm.reviewAndQuote())
        vm.submitTransfer()

        assertEquals("Insufficient available wallet balance.", vm.state.value.outcomeDialog?.message)
    }

    @Test
    fun transferCancelKeepsInputsAndSessionExpiredNotifiesNavigator() = runTest {
        val cancelHost = FakeNetworkHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    else -> ok("{}")
                }
            },
            tpinHandler = { null },
        )
        val vm1 = NetworkViewModel(cancelHost)
        vm1.searchMembers()
        vm1.selectMember(vm1.state.value.members.first())
        vm1.updateAmount("500")
        assertTrue(vm1.reviewAndQuote())
        vm1.submitTransfer()
        assertEquals("500", vm1.state.value.amountInput)
        assertNotNull(vm1.state.value.quote)

        val expiredHost = FakeNetworkHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    "/app/network/v1/transfers" -> err(401, "SESSION_EXPIRED", "Session expired")
                    else -> ok("{}")
                }
            },
        )
        val vm2 = NetworkViewModel(expiredHost)
        vm2.searchMembers()
        vm2.selectMember(vm2.state.value.members.first())
        vm2.updateAmount("500")
        assertTrue(vm2.reviewAndQuote())
        vm2.submitTransfer()
        assertEquals(1, expiredHost.sessionExpiredCalls)
    }

    @Test
    fun pendingRecordOfferedOnStartAndResumes() = runTest {
        val store = PendingMoneyStore.inMemory()
        var resolveNow = false
        val host = FakeNetworkHost(
            pendingStore = store,
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    "/app/network/v1/transfers" -> if (!resolveNow) {
                        err(500, "OUTCOME_UNKNOWN", "Outcome unknown")
                    } else {
                        ok("""{"id":"tr-resumed","kind":"credit","direction":"sent","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"success","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","message":"Done"}""")
                    }
                    else -> ok("{}")
                }
            },
        )
        val firstVm = NetworkViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("network") })
        firstVm.searchMembers()
        firstVm.selectMember(firstVm.state.value.members.first())
        firstVm.updateAmount("500")
        assertTrue(firstVm.reviewAndQuote())
        firstVm.submitTransfer()

        resolveNow = true
        val resumedVm = NetworkViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("network") })
        resumedVm.checkStoredPendingRecords()
        assertNotNull(resumedVm.state.value.availablePendingRecord)

        resumedVm.resumePending()
        assertEquals(NetworkNavEvent.OpenReceipt("tr-resumed"), resumedVm.lastNavEvent.value)
        assertNull(resumedVm.state.value.availablePendingRecord)
    }

    @Test
    fun reversalHappyPathSucceedsAndOpensReceipt() = runTest {
        val reversalQuoteJson = """{"kind":"reversal","recipientId":"m-1","amount":50000,"id":"q-rev-1","recipient":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"fee":0,"total":50000,"minAmount":100,"maxAmount":500000,"expiresAt":"2099-12-12T10:15:00Z"}"""
        val reversalSuccessJson = """{"id":"rev-1","kind":"reversal","direction":"received","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":"Excess credit","status":"success","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","message":"Reversal completed."}"""
        val host = FakeNetworkHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(reversalQuoteJson)
                    "/app/network/v1/reversals" -> ok(reversalSuccessJson)
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host)
        vm.selectKind(NetworkKind.REVERSAL)
        vm.searchMembers()
        vm.selectReversalMember(vm.state.value.members.first())
        vm.updateAmount("500")
        vm.updateRemarks("Excess credit")
        assertTrue(vm.reviewAndQuote())
        assertEquals(NetworkNavEvent.OpenConfirm, vm.lastNavEvent.value)

        vm.submitTransfer()
        assertEquals(NetworkNavEvent.OpenReceipt("rev-1"), vm.lastNavEvent.value)
        assertEquals("rev-1", vm.state.value.receiptTransfer?.id)
        assertNull(vm.state.value.pending)
    }

    @Test
    fun reversal202PendingResolvesViaByKey() = runTest {
        val reversalQuoteJson = """{"kind":"reversal","recipientId":"m-1","amount":50000,"id":"q-rev-2","recipient":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"fee":0,"total":50000,"minAmount":100,"maxAmount":500000,"expiresAt":"2099-12-12T10:15:00Z"}"""
        val host = FakeNetworkHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/network/v1/reversals/by-key/") -> ok(
                        """{"transfer":{"id":"rev-2","kind":"reversal","direction":"received","counterparty":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"amount":50000,"fee":0,"total":50000,"remarks":null,"status":"success","reason":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:05Z","message":"Reversal completed."}}""",
                    )
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(reversalQuoteJson)
                    "/app/network/v1/reversals" -> RawHttpResponse(
                        status = 202,
                        body = """{"message":"Reversal submitted and pending confirmation.","requestId":"req-202"}""".toByteArray(Charsets.UTF_8),
                        etag = null,
                        requestId = "req-202",
                        durationMs = 5L,
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host)
        vm.selectKind(NetworkKind.REVERSAL)
        vm.searchMembers()
        vm.selectReversalMember(vm.state.value.members.first())
        vm.updateAmount("500")
        assertTrue(vm.reviewAndQuote())
        vm.submitTransfer()

        assertEquals(NetworkNavEvent.OpenPending, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.pending?.idempotencyKey)
        assertNull(vm.state.value.pending?.transferId)

        vm.checkPendingStatus()
        assertEquals(NetworkNavEvent.OpenReceipt("rev-2"), vm.lastNavEvent.value)
        assertNull(vm.state.value.pending)
    }

    @Test
    fun resumeAsksFreshTpinAndReusesKeyAndBodyAndCancelKeepsRecord() = runTest {
        var nextTpin: String? = "111111"
        var prompts = 0
        val bodies = mutableListOf<String>()
        val keys = mutableListOf<String?>()
        val host = FakeNetworkHost(
            tpinHandler = {
                prompts++
                nextTpin
            },
            postHandler = { path, body, key ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    else -> {
                        bodies.add(body)
                        keys.add(key)
                        err(500, "OUTCOME_UNKNOWN", "Outcome unknown")
                    }
                }
            },
        )
        val records = { host.money.pendingRecords("network") }
        val firstVm = NetworkViewModel(host, pendingRecordsProvider = records)
        firstVm.searchMembers()
        firstVm.selectMember(firstVm.state.value.members.first())
        firstVm.updateAmount("500")
        assertTrue(firstVm.reviewAndQuote())
        firstVm.submitTransfer()

        val resumedVm = NetworkViewModel(host, pendingRecordsProvider = records)
        resumedVm.checkStoredPendingRecords()
        nextTpin = null
        resumedVm.resumePending()
        assertFalse(resumedVm.state.value.submitting)
        assertNotNull(resumedVm.state.value.availablePendingRecord)
        assertEquals(1, records().size)
        assertEquals(1, bodies.size)

        nextTpin = "222222"
        resumedVm.resumePending()
        assertEquals(3, prompts)
        assertTrue(bodies[1].contains("\"tpin\":\"222222\""))
        assertEquals(bodies[0].replace("111111", "222222"), bodies[1])
        assertEquals(keys[0], keys[1])

        nextTpin = "333333"
        resumedVm.resumePending()
        assertEquals(4, prompts)
        assertEquals(bodies[0].replace("111111", "333333"), bodies[2])
        assertEquals(keys[0], keys[2])
    }

    @Test
    fun resumedReversalUsesReversalRouteAndCancelledRetryKeepsRecord() = runTest {
        val reversalQuoteJson = """{"kind":"reversal","recipientId":"m-1","amount":50000,"id":"q-rev-3","recipient":{"id":"m-1","name":"Aarav Telecom","mobile":"9811122233"},"fee":0,"total":50000,"minAmount":100,"maxAmount":500000,"expiresAt":"2099-12-12T10:15:00Z"}"""
        val tpins = ArrayDeque<String?>(listOf("111111", "222222"))
        var reply = err(500, "OUTCOME_UNKNOWN", "Outcome unknown")
        val paths = mutableListOf<String>()
        val bodies = mutableListOf<String>()
        val keys = mutableListOf<String?>()
        val host = FakeNetworkHost(
            tpinHandler = { tpins.removeFirstOrNull() },
            postHandler = { path, body, key ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(reversalQuoteJson)
                    else -> {
                        paths.add(path)
                        bodies.add(body)
                        keys.add(key)
                        reply
                    }
                }
            },
        )
        val records = { host.money.pendingRecords("network") }
        val firstVm = NetworkViewModel(host, pendingRecordsProvider = records)
        firstVm.selectKind(NetworkKind.REVERSAL)
        firstVm.searchMembers()
        firstVm.selectReversalMember(firstVm.state.value.members.first())
        firstVm.updateAmount("500")
        assertTrue(firstVm.reviewAndQuote())
        firstVm.submitTransfer()

        val resumedVm = NetworkViewModel(host, pendingRecordsProvider = records)
        resumedVm.checkStoredPendingRecords()
        resumedVm.resumePending()
        assertEquals("/app/network/v1/reversals", paths[1])
        assertEquals(bodies[0].replace("111111", "222222"), bodies[1])
        assertEquals(keys[0], keys[1])
        assertEquals(true, resumedVm.state.value.pending?.isReversal)

        // Wrong TPIN, then the sheet is cancelled: the pending record stays.
        tpins.add("999999")
        reply = err(400, "TPIN_INVALID", "Wrong TPIN")
        resumedVm.retryPendingReversal()
        assertEquals("999999", Regex("\\d{6}(?=\"})").find(bodies.last())?.value)
        assertEquals(keys[0], keys.last())
        assertFalse(resumedVm.state.value.submitting)
        assertEquals(1, records().size)
    }

    @Test
    fun leaveGuardBlocksOnlyWhileARequestIsInFlight() {
        val idle = NetworkUiState()
        assertNull(networkLeavePolicy(idle, NetworkStrings.en))
        assertTrue(networkLeavePolicy(idle.copy(submitting = true), NetworkStrings.en) is AgentLeavePolicy.Block)
        assertTrue(networkLeavePolicy(idle.copy(quoting = true), NetworkStrings.hi) is AgentLeavePolicy.Block)
        // Once the outcome is known (pending screen, idle) the agent is free to leave.
        assertNull(networkLeavePolicy(idle.copy(pending = NetworkPendingState(message = "Processing")), NetworkStrings.en))
    }

    @Test
    fun pendingPollerIsSharedPerIdAndStopsAfterTheFinalStatus() = runTest {
        val vm = NetworkViewModel(FakeNetworkHost())
        val poller = vm.pendingPoller("tr-p")
        assertSame(poller, vm.pendingPoller("tr-p"))

        var checks = 0
        poller.poll { ++checks == 3 }
        assertEquals(3, checks)

        // The Check status button uses the same poller, so nothing runs after the final result.
        poller.checkNow { ++checks > 0 }
        assertEquals(3, checks)
    }

    @Test
    fun sentTransferIsSpentUntilANewReview() = runTest {
        val sent = mutableListOf<Pair<String?, String>>()
        val host = FakeNetworkHost(
            postHandler = { path, body, key ->
                when (path) {
                    "/app/network/v1/members/search" -> ok(membersJson)
                    "/app/network/v1/quote" -> ok(quoteJson)
                    "/app/network/v1/transfers" -> {
                        sent.add(key to body)
                        err(409, "OUTCOME_UNKNOWN", "Outcome unknown")
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = NetworkViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("network") })
        suspend fun review() {
            vm.searchMembers()
            vm.selectMember(vm.state.value.members.first())
            vm.updateAmount("500")
            assertTrue(vm.reviewAndQuote())
        }
        review()
        vm.submitTransfer()
        val first = host.money.pendingRecords("network").single()
        assertEquals(first, vm.state.value.pending?.record)

        // A stale Confirm screen cannot send it again.
        vm.submitTransfer()
        assertEquals(1, sent.size)
        assertEquals(listOf(first), host.money.pendingRecords("network"))

        review()
        vm.submitTransfer()
        assertEquals(2, sent.size)
        assertNotEquals(sent[0].first, sent[1].first)

        vm.resumePending(first)
        assertEquals(first.idempotencyKey, sent[2].first)
        assertEquals(withoutTpin(first.bodyWithoutTpinJson), withoutTpin(sent[2].second))
    }

    private fun withoutTpin(body: String) =
        JsonObject(AppJson.parseToJsonElement(body).jsonObject.filterKeys { it != "tpin" })
}
