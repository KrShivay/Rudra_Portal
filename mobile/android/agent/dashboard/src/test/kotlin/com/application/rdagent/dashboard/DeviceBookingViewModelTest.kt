package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentBiometric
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
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeBookingHost(
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
    private val tpinQueue: ArrayDeque<String?> = ArrayDeque(listOf("123456")),
    private val handler: suspend (method: String, path: String, body: String?, idempotencyKey: String?) -> RawHttpResponse,
) : AgentHost {
    var tpinPrompts = 0
    val submittedKeys = mutableListOf<String>()
    val submittedBodies = mutableListOf<String>()

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
        override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) = Unit
    }

    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("GET", pathOrUrl, null, null)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ): RawHttpResponse {
            if (pathOrUrl == "/app/devices/v1/bookings" && idempotencyKey != null) {
                submittedKeys.add(idempotencyKey)
                submittedBodies.add(jsonBody)
            }
            return handler("POST", pathOrUrl, jsonBody, idempotencyKey)
        }

        override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("PUT", pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("DELETE", pathOrUrl, null, idempotencyKey)
    }

    override val tpin: TpinPrompter = TpinPrompter {
        tpinPrompts += 1
        tpinQueue.removeFirstOrNull()
    }

    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = pendingStore,
    )

    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("aeps", "dashboard")))
    override val biometric: AgentBiometric? = null
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

class DeviceBookingViewModelTest {
    private val catalogueJson = """
        {
          "items": [
            {
              "id": "m-1",
              "name": "Mantra L1 RD",
              "kind": "rd",
              "price": 150000,
              "deposit": 0,
              "subscription": { "name": "Annual RD", "durationMonths": 12, "price": 50000 },
              "gst": 36000,
              "total": 236000,
              "available": true
            }
          ]
        }
    """.trimIndent()

    private val emptyBookingsJson = """{"items":[],"nextCursor":null}"""
    private val profileJson = """
        {
          "id": "agent-1",
          "name": "Test Agent",
          "mobile": "9876543210",
          "status": "active",
          "role": "retailer",
          "createdAt": "2026-01-01T00:00:00Z",
          "entitlements": ["aeps"],
          "factors": { "pinSet": true, "tpinSet": true, "tpinChangedAt": null },
          "moneyBlockedUntil": null
        }
    """.trimIndent()
    private val walletJson = """{"balance":500000,"held":0,"available":500000,"currency":"INR","asOf":"2026-12-29T04:00:00Z"}"""

    private fun bookingJson(id: String = "bk-100", status: String = "booked") = """
        {
          "id": "$id",
          "model": {
            "id": "m-1",
            "name": "Mantra L1 RD",
            "kind": "rd",
            "price": 150000,
            "deposit": 0,
            "subscription": { "name": "Annual RD", "durationMonths": 12, "price": 50000 },
            "gst": 36000,
            "total": 236000,
            "available": true
          },
          "quantity": 1,
          "total": 236000,
          "remainingQuantity": 1,
          "status": "$status",
          "createdAt": "2026-12-29T04:00:00Z",
          "courier": "BlueDart",
          "trackingNumber": "BD12345",
          "dispatchedAt": null,
          "deliveredAt": null,
          "address": {
            "recipient": "Test Agent",
            "line1": "12 MG Road",
            "line2": null,
            "city": "Pune",
            "state": "MH",
            "postalCode": "411001"
          },
          "payment": { "id": "pay-1", "state": "success", "reason": null },
          "events": [{ "status": "$status", "at": "2026-12-29T04:00:00Z" }]
        }
    """.trimIndent()

    private fun ok(body: String) = RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)

    private fun defaultRoute(path: String): RawHttpResponse? = when (path) {
        "/app/devices/v1/bookings" -> ok(emptyBookingsJson)
        "/app/devices/v1/catalogue" -> ok(catalogueJson)
        "/app/dashboard/v1/profile" -> ok(profileJson)
        "/app/wallet/v1/wallet" -> ok(walletJson)
        else -> null
    }

    private fun fillValidDraft(vm: DevicesViewModel) {
        val model = vm.state.value.catalogue!!.items.first()
        vm.startBooking(model)
        vm.updateBookingField("line1", "12 MG Road")
        vm.updateBookingField("city", "Pune")
        vm.updateBookingField("state", "MH")
        vm.updateBookingField("postalCode", "411001")
    }

    @Test
    fun successfulBookingSubmitsWithTpinAndOpensResult() = runTest {
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("123456"))) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") ok(bookingJson())
            else defaultRoute(path) ?: error("Unexpected $method $path")
        }
        val vm = DevicesViewModel(host)
        vm.load()
        assertEquals(500000L, vm.state.value.walletAvailablePaise)

        fillValidDraft(vm)
        vm.submitBooking()

        assertEquals(1, host.tpinPrompts)
        assertEquals(1, host.submittedKeys.size)
        assertEquals(DeviceBookingOutcomeKind.SUCCESS, vm.state.value.bookingResult?.kind)
        assertNull(vm.state.value.bookingDraft)
    }

    @Test
    fun doubleTapGuardsSecondSubmission() = runTest {
        val gate = CompletableDeferred<Unit>()
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("123456", "123456"))) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                gate.await()
                ok(bookingJson())
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)

        val first = async { vm.submitBooking() }
        // Let first enter submitting state
        kotlinx.coroutines.yield()
        vm.submitBooking()
        gate.complete(Unit)
        first.await()

        assertEquals(1, host.submittedKeys.size)
        assertEquals(1, host.tpinPrompts)
    }

    @Test
    fun lostAnswerShowsPendingThenRetryUsesSameKeyAndFreshTpin() = runTest {
        var calls = 0
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("111111", "222222"))) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                calls += 1
                // MoneySubmitter retries network/timeout twice before returning Pending.
                if (calls <= 3) {
                    throw KitError.Timeout("timeout", null)
                }
                ok(bookingJson(status = "booked"))
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)

        vm.submitBooking()
        assertEquals(DeviceBookingOutcomeKind.PENDING, vm.state.value.bookingResult?.kind)
        assertNotNull(vm.state.value.pendingBooking)
        val firstKey = host.submittedKeys.first()

        // Retry asks for a fresh TPIN and keeps the exact same idempotency key.
        vm.resumePendingBooking()
        assertEquals(2, host.tpinPrompts)
        assertEquals(firstKey, host.submittedKeys.last())
        assertTrue(host.submittedBodies.last().contains("\"tpin\":\"222222\""))
        assertEquals(DeviceBookingOutcomeKind.SUCCESS, vm.state.value.bookingResult?.kind)
        assertNull(vm.state.value.pendingBooking)
    }

    @Test
    fun restartWhilePendingLoadsEncryptedRecordAndResumes() = runTest {
        val store = PendingMoneyStore.inMemory()
        // First run times out, saving the pending record into the store via MoneySubmitter.
        val firstHost = FakeBookingHost(
            pendingStore = store,
            tpinQueue = ArrayDeque(listOf("111111")),
        ) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                throw KitError.Timeout("lost answer", null)
            }
            defaultRoute(path) ?: error("Unexpected $method $path")
        }
        val firstVm = DevicesViewModel(firstHost)
        firstVm.load()
        fillValidDraft(firstVm)
        firstVm.submitBooking()
        val savedKey = firstHost.submittedKeys.first()
        assertEquals(1, store.records().size)

        // Simulate app restart with a fresh ViewModel and Host sharing the same store.
        val secondHost = FakeBookingHost(
            pendingStore = store,
            tpinQueue = ArrayDeque(listOf("654321")),
        ) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") ok(bookingJson())
            else defaultRoute(path) ?: error("Unexpected $method $path")
        }

        val restartedVm = DevicesViewModel(secondHost)
        restartedVm.load()
        assertNotNull(restartedVm.state.value.pendingBooking)
        assertEquals(savedKey, restartedVm.state.value.pendingBooking!!.record.idempotencyKey)

        restartedVm.resumePendingBooking()
        assertEquals(savedKey, secondHost.submittedKeys.single())
        assertEquals(1, secondHost.tpinPrompts)
        assertEquals(DeviceBookingOutcomeKind.SUCCESS, restartedVm.state.value.bookingResult?.kind)
        assertTrue(store.records().isEmpty())
    }

    @Test
    fun wrongTpinRepromptsAndKeepsSameKey() = runTest {
        var attempt = 0
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("000000", "123456"))) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                attempt += 1
                if (attempt == 1) {
                    RawHttpResponse(
                        403,
                        """{"code":"TPIN_INVALID","detail":"Wrong TPIN","attemptsLeft":2}""".toByteArray(),
                        null,
                        "req-bad-tpin",
                        5,
                    )
                } else {
                    ok(bookingJson())
                }
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)
        vm.submitBooking()

        assertEquals(2, host.tpinPrompts)
        assertEquals(host.submittedKeys[0], host.submittedKeys[1])
        assertEquals(DeviceBookingOutcomeKind.SUCCESS, vm.state.value.bookingResult?.kind)
    }

    @Test
    fun insufficientBalanceShowsProblemAndClearsKey() = runTest {
        val host = FakeBookingHost { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                RawHttpResponse(
                    422,
                    """{"code":"INSUFFICIENT_BALANCE","detail":"Not enough balance"}""".toByteArray(),
                    null,
                    "req-bal",
                    5,
                )
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)
        vm.submitBooking()

        assertNotNull(vm.state.value.bookingProblem)
        assertNull(vm.state.value.bookingAttemptKey)
        assertFalse(vm.state.value.bookingSubmitting)
    }

    @Test
    fun priceChangeRefreshesCatalogueAndShowsProblem() = runTest {
        var catalogueCalls = 0
        val host = FakeBookingHost { method, path, _, _ ->
            when {
                method == "POST" && path == "/app/devices/v1/bookings" -> RawHttpResponse(
                    409,
                    """{"code":"DEVICE_PRICE_CHANGED","detail":"Price updated"}""".toByteArray(),
                    null,
                    "req-price",
                    5,
                )
                path == "/app/devices/v1/catalogue" -> {
                    catalogueCalls += 1
                    ok(if (catalogueCalls == 1) catalogueJson else catalogueJson.replace("236000", "246000"))
                }
                else -> defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)
        vm.submitBooking()

        assertEquals(2, catalogueCalls)
        assertEquals(246000L, vm.state.value.bookingDraft?.totalPaise)
        assertNotNull(vm.state.value.bookingProblem)
        assertNull(vm.state.value.bookingAttemptKey)
    }

    @Test
    fun statusCheckNeverReadsAnEarlierBooking() = runTest {
        var posts = 0
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("111111", "222222"))) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                posts += 1
                if (posts == 1) ok(bookingJson("bk-old")) else throw KitError.Timeout("lost answer", null)
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)
        vm.submitBooking()
        vm.dismissBookingResult()
        fillValidDraft(vm)
        vm.submitBooking()
        vm.checkPendingBookingStatus()

        assertNotNull(vm.state.value.pendingBooking)
        assertEquals(1, host.pendingStore.records().size)
        assertEquals(DeviceBookingOutcomeKind.PENDING, vm.state.value.bookingResult?.kind)
    }

    @Test
    fun sameOrderWhilePendingKeepsItsKeyAndRecordAfterCancelledTpin() = runTest {
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("111111", "000000", null, "222222"))) { method, path, body, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                when {
                    body!!.contains("111111") -> throw KitError.Timeout("lost answer", null)
                    body.contains("000000") -> RawHttpResponse(
                        403,
                        """{"code":"TPIN_INVALID","attemptsLeft":2}""".toByteArray(),
                        null,
                        "req-bad-tpin",
                        5,
                    )
                    else -> ok(bookingJson())
                }
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)
        vm.submitBooking()
        fillValidDraft(vm)
        vm.submitBooking()
        assertEquals(1, host.pendingStore.records().size)

        vm.submitBooking()
        assertEquals(1, host.submittedKeys.toSet().size)
        assertEquals(DeviceBookingOutcomeKind.SUCCESS, vm.state.value.bookingResult?.kind)
        assertTrue(host.pendingStore.records().isEmpty())
    }

    @Test
    fun rejectedResumeClearsBannerAndShowsReason() = runTest {
        var lost = true
        val host = FakeBookingHost(tpinQueue = ArrayDeque(listOf("111111", "222222"))) { method, path, _, _ ->
            if (method == "POST" && path == "/app/devices/v1/bookings") {
                if (lost) throw KitError.Timeout("lost answer", null)
                RawHttpResponse(
                    422,
                    """{"code":"INSUFFICIENT_BALANCE","detail":"Not enough balance"}""".toByteArray(),
                    null,
                    "req-bal",
                    5,
                )
            } else {
                defaultRoute(path) ?: error("Unexpected $method $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        fillValidDraft(vm)
        vm.submitBooking()
        lost = false
        vm.resumePendingBooking()

        assertNull(vm.state.value.pendingBooking)
        assertEquals(DeviceBookingOutcomeKind.FAILED, vm.state.value.bookingResult?.kind)
    }

    @Test
    fun opensBookingDetail() = runTest {
        val host = FakeBookingHost { method, path, _, _ ->
            if (method == "GET" && path == "/app/devices/v1/bookings/bk-100") ok(bookingJson("bk-100", "dispatched"))
            else defaultRoute(path) ?: error("Unexpected $method $path")
        }
        val vm = DevicesViewModel(host)
        vm.load()
        vm.openBookingDetail("bk-100")

        assertEquals("bk-100", vm.state.value.detailBooking?.id)
        assertEquals("BlueDart", vm.state.value.detailBooking?.courier)
        vm.closeBookingDetail()
        assertNull(vm.state.value.detailBookingId)
    }
}
