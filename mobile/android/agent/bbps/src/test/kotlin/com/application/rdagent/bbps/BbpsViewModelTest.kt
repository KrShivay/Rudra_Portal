package com.application.rdagent.bbps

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

private class FakeBbpsHost(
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
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("bbps")))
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

class BbpsViewModelTest {

    private fun baseGet(path: String): RawHttpResponse = when {
        path.startsWith("/app/bbps/v1/categories") -> ok(
            """{"items":[{"code":"ELEC","name":"Electricity"},{"code":"GAS","name":"Gas"}]}""",
        )
        path.startsWith("/app/bbps/v1/billers") -> ok(
            """{"items":[{"id":"elec-bses","name":"BSES Rajdhani","category":"ELEC","fetchRequired":true,"amountRule":"exact","params":[{"name":"consumerNo","label":"Consumer number","regex":"^[0-9]{10}$","required":true,"maxLength":10}]}],"nextCursor":null}""",
        )
        else -> ok("{}")
    }

    @Test
    fun fetchQuoteAndPaySuccessNavigatesToReceipt() = runTest {
        val host = FakeBbpsHost(
            getHandler = ::baseGet,
            postHandler = { path, _, key ->
                when (path) {
                    "/app/bbps/v1/bills/fetch" -> ok(
                        """{"fetchRef":"f-1","customerName":"Amit Kumar","billNumber":"B-100","dueDate":"2026-12-25","amount":125000,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/bbps/v1/payments/quote" -> ok(
                        """{"quoteRef":"11111111-1111-1111-1111-111111111111","billAmount":125000,"fee":500,"total":125500,"payerRequired":false,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> {
                        assertNotNull(key)
                        ok(
                            """{"id":"bbps-txn-1","service":"bbps","amount":125500,"state":"success","reason":null,"partnerRef":"BBPS-REF-1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Bill paid"}""",
                        )
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = BbpsViewModel(host)
        vm.loadCategories()
        assertEquals(2, vm.state.value.categories.size)

        vm.selectCategory("ELEC")
        vm.loadBillers("ELEC")
        vm.selectBiller("elec-bses")
        vm.updateParam("consumerNo", "1234567890")
        vm.fetchBill()
        assertEquals("Amit Kumar", vm.state.value.fetchedBill?.customerName)

        assertTrue(vm.prepareReview())
        assertEquals(125500L, vm.state.value.prepared?.totalAmountPaise)

        vm.submitPayment()
        assertEquals(BbpsNavEvent.OpenReceipt("bbps-txn-1"), vm.lastNavEvent.value)
    }

    @Test
    fun cancelKeepsFetchedBillAndParams() = runTest {
        val host = FakeBbpsHost(
            getHandler = ::baseGet,
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/bbps/v1/bills/fetch" -> ok(
                        """{"fetchRef":"f-1","customerName":"Amit Kumar","amount":125000,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/bbps/v1/payments/quote" -> ok(
                        """{"quoteRef":"11111111-1111-1111-1111-111111111111","billAmount":125000,"fee":0,"total":125000,"payerRequired":false,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    else -> ok("{}")
                }
            },
            tpinHandler = { null },
        )
        val vm = BbpsViewModel(host)
        vm.loadCategories()
        vm.selectCategory("ELEC")
        vm.loadBillers("ELEC")
        vm.selectBiller("elec-bses")
        vm.updateParam("consumerNo", "1234567890")
        vm.fetchBill()
        assertTrue(vm.prepareReview())
        vm.submitPayment()

        assertEquals("1234567890", vm.state.value.paramValues["consumerNo"])
        assertNotNull(vm.state.value.fetchedBill)
        assertNull(vm.state.value.outcomeDialog)
        assertTrue(host.openedRoutes.isEmpty())
    }

    @Test
    fun failedPaymentShowsBackendMessageVerbatim() = runTest {
        val host = FakeBbpsHost(
            getHandler = ::baseGet,
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/bbps/v1/bills/fetch" -> ok(
                        """{"fetchRef":"f-1","customerName":"Amit","amount":125000,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/bbps/v1/payments/quote" -> ok(
                        """{"quoteRef":"11111111-1111-1111-1111-111111111111","billAmount":125000,"fee":0,"total":125000,"payerRequired":false,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> err(403, "SERVICE_NOT_ENABLED", "BBPS is disabled for your account.")
                    else -> ok("{}")
                }
            },
        )
        val vm = BbpsViewModel(host)
        vm.loadCategories()
        vm.selectCategory("ELEC")
        vm.loadBillers("ELEC")
        vm.selectBiller("elec-bses")
        vm.updateParam("consumerNo", "1234567890")
        vm.fetchBill()
        assertTrue(vm.prepareReview())
        vm.submitPayment()

        assertEquals("BBPS is disabled for your account.", vm.state.value.outcomeDialog?.message)
    }

    @Test
    fun sessionExpiredTriggersNavigator() = runTest {
        val host = FakeBbpsHost(
            getHandler = { err(401, "SESSION_EXPIRED", "Session expired") },
        )
        val vm = BbpsViewModel(host)
        vm.loadCategories()
        assertEquals(1, host.sessionExpiredCalls)
    }

    @Test
    fun consentPendingThenAcceptLoadsCategories() = runTest {
        var consentAccepted = false
        val host = FakeBbpsHost(
            getHandler = { path ->
                when {
                    path == "/app/bbps/v1/consent" -> ok(
                        """{"status":"${if (consentAccepted) "accepted" else "pending"}","message":"Accept BBPS terms.","acceptedAt":null}""",
                    )
                    else -> baseGet(path)
                }
            },
            postHandler = { path, _, _ ->
                if (path == "/app/bbps/v1/consent") {
                    consentAccepted = true
                    ok("""{"status":"accepted","message":"Accepted","acceptedAt":"2026-12-14T10:00:00Z"}""")
                } else {
                    ok("{}")
                }
            },
        )
        val vm = BbpsViewModel(host)
        vm.loadConsent()
        assertEquals(BbpsConsentStatus.PENDING, vm.state.value.consentStatus)
        assertTrue(vm.state.value.categories.isEmpty())

        vm.submitConsent()
        assertEquals(BbpsStrings.en.consentCheckboxError, vm.state.value.consentCheckboxError)

        vm.updateConsentChecked(true)
        vm.submitConsent()
        assertEquals(BbpsConsentStatus.ACCEPTED, vm.state.value.consentStatus)
        assertEquals(2, vm.state.value.categories.size)
    }

    @Test
    fun bbpsConsentRequiredFromFetchReopensConsent() = runTest {
        val host = FakeBbpsHost(
            getHandler = { path ->
                when {
                    path == "/app/bbps/v1/consent" -> ok("""{"status":"pending","message":"Re-accept terms.","acceptedAt":null}""")
                    else -> baseGet(path)
                }
            },
            postHandler = { path, _, _ ->
                if (path == "/app/bbps/v1/bills/fetch") {
                    err(403, "BBPS_CONSENT_REQUIRED", "Accept BBPS terms before continuing.")
                } else {
                    ok("{}")
                }
            },
        )
        val vm = BbpsViewModel(host)
        vm.loadCategories()
        vm.selectCategory("ELEC")
        vm.loadBillers("ELEC")
        vm.selectBiller("elec-bses")
        vm.updateParam("consumerNo", "1234567890")
        vm.fetchBill()

        assertEquals(BbpsConsentStatus.PENDING, vm.state.value.consentStatus)
        assertEquals(BbpsNavEvent.RequireConsent, vm.lastNavEvent.value)
    }

    @Test
    fun raiseComplaintValidatesInlineAndSubmits() = runTest {
        val host = FakeBbpsHost(
            getHandler = { path ->
                when {
                    path == "/app/bbps/v1/complaints/reasons" -> ok(
                        """{"items":[{"code":"TXN_FAILED_DEBITED","label":"Transaction failed, amount debited"}]}""",
                    )
                    path.startsWith("/app/bbps/v1/complaints") -> ok(
                        """{"items":[{"id":"c-1","complaintRef":"CMP-1001","transactionId":"11111111-1111-1111-1111-111111111111","disposition":"TXN_FAILED_DEBITED","dispositionLabel":"Transaction failed, amount debited","description":"Amount debited","status":"open","resolution":null,"createdAt":"2026-12-14T10:00:00Z","updatedAt":"2026-12-14T10:00:00Z"}],"nextCursor":"cur-2"}""",
                    )
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                if (path == "/app/bbps/v1/complaints") {
                    ok(
                        """{"id":"c-1","complaintRef":"CMP-1001","transactionId":"11111111-1111-1111-1111-111111111111","disposition":"TXN_FAILED_DEBITED","dispositionLabel":"Transaction failed, amount debited","description":"Amount debited","status":"open","resolution":null,"createdAt":"2026-12-14T10:00:00Z","updatedAt":"2026-12-14T10:00:00Z"}""",
                    )
                } else {
                    ok("{}")
                }
            },
        )
        val vm = BbpsViewModel(host)
        vm.openRaiseComplaint("11111111-1111-1111-1111-111111111111")
        assertEquals(1, vm.state.value.complaintReasons.size)

        vm.submitComplaint()
        assertNotNull(vm.state.value.complaintErrors.disposition)
        assertNotNull(vm.state.value.complaintErrors.description)

        vm.updateComplaintDisposition("TXN_FAILED_DEBITED")
        vm.updateComplaintDescription("Amount debited from wallet")
        assertTrue(vm.submitComplaint())
        assertNull(vm.state.value.complaintDialogTxnId)
        assertEquals(BbpsHomeTab.COMPLAINTS, vm.state.value.homeTab)
        assertEquals("cur-2", vm.state.value.complaintsNextCursor)
    }

    @Test
    fun leaveGuardBlocksInFlightAndConfirmsTypedPayerDetails() {
        val idle = BbpsUiState()
        val s = BbpsStrings.en
        assertNull(bbpsLeavePolicy(idle, s))
        assertNull(bbpsPayerLeavePolicy(idle, s))
        assertTrue(bbpsLeavePolicy(idle.copy(fetchingBill = true), s) is AgentLeavePolicy.Block)
        assertTrue(bbpsLeavePolicy(idle.copy(quoting = true), s) is AgentLeavePolicy.Block)
        assertTrue(bbpsLeavePolicy(idle.copy(submitting = true), s) is AgentLeavePolicy.Block)
        val typed = idle.copy(payerValues = PayerFormValues(name = "Asha"))
        assertTrue(bbpsPayerLeavePolicy(typed, s) is AgentLeavePolicy.Confirm)
        assertNull(bbpsLeavePolicy(idle.copy(pending = BbpsPendingState(message = "Processing")), s))
    }

    @Test
    fun todayListAsksForIstTodayAndAppendsTheNextPage() = runTest {
        val paths = mutableListOf<String>()
        val host = FakeBbpsHost(
            getHandler = { path ->
                paths.add(path)
                ok("""{"items":[],"nextCursor":"next-1"}""")
            },
        )
        val vm = BbpsViewModel(host, nowEpochMs = { java.time.Instant.parse("2026-12-27T20:00:00Z").toEpochMilli() })
        vm.loadTodayPayments()
        vm.loadTodayPayments(vm.state.value.todayNextCursor)

        assertTrue(paths[0].contains("service=bbps"))
        assertTrue(paths[0].contains("from=2026-12-28&to=2026-12-28"))
        assertTrue(paths[1].contains("cursor=next-1"))
    }

    @Test
    fun pendingPollerIsSharedPerIdAndStopsAfterTheFinalStatus() = runTest {
        val vm = BbpsViewModel(FakeBbpsHost())
        val poller = vm.pendingPoller("bbps-1")
        assertSame(poller, vm.pendingPoller("bbps-1"))

        var checks = 0
        poller.poll { ++checks == 3 }
        poller.checkNow { ++checks > 0 }
        assertEquals(3, checks)
    }

    private fun moneyHost(sent: MutableList<Pair<String?, String>>, answer: () -> RawHttpResponse): FakeBbpsHost {
        var quotes = 0
        return FakeBbpsHost(
            getHandler = ::baseGet,
            postHandler = { path, body, key ->
                when (path) {
                    "/app/bbps/v1/bills/fetch" -> ok(
                        """{"fetchRef":"f-1","customerName":"Amit Kumar","billNumber":"B-100","dueDate":"2026-12-25","amount":125000,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/bbps/v1/payments/quote" -> ok(
                        """{"quoteRef":"11111111-1111-1111-1111-11111111111${++quotes}","billAmount":125000,"fee":500,"total":125500,"payerRequired":false,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> {
                        sent.add(key to body)
                        answer()
                    }
                    else -> ok("{}")
                }
            },
        )
    }

    private suspend fun review(vm: BbpsViewModel) {
        vm.loadCategories()
        vm.selectCategory("ELEC")
        vm.loadBillers("ELEC")
        vm.selectBiller("elec-bses")
        vm.updateParam("consumerNo", "1234567890")
        vm.fetchBill()
        assertTrue(vm.prepareReview())
    }

    @Test
    fun sentBillPaymentIsSpentUntilANewReviewAndResumeUsesItsOwnRecord() = runTest {
        val sent = mutableListOf<Pair<String?, String>>()
        val host = moneyHost(sent) { err(409, "OUTCOME_UNKNOWN", "Outcome unknown") }
        val vm = BbpsViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("bbps") })
        review(vm)
        vm.submitPayment()
        val first = host.money.pendingRecords("bbps").single()
        assertEquals(first, vm.state.value.pending?.record)

        vm.submitPayment()
        assertEquals(1, sent.size)
        assertEquals(listOf(first), host.money.pendingRecords("bbps"))

        review(vm)
        vm.submitPayment()
        assertEquals(2, sent.size)
        assertNotEquals(sent[0].first, sent[1].first)

        vm.resumePending(first)
        assertEquals(first.idempotencyKey, sent[2].first)
        assertEquals(withoutTpin(first.bodyWithoutTpinJson), withoutTpin(sent[2].second))
    }

    @Test
    fun successfulPaymentClearsTheBillerInputs() = runTest {
        val host = moneyHost(mutableListOf()) {
            ok(
                """{"id":"bbps-txn-1","service":"bbps","amount":125500,"state":"success","reason":null,"partnerRef":"BBPS-REF-1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Bill paid"}""",
            )
        }
        val vm = BbpsViewModel(host)
        review(vm)
        vm.submitPayment()
        assertEquals("", vm.state.value.paramValues["consumerNo"])
        assertEquals("", vm.state.value.amountInput)
        assertNull(vm.state.value.fetchedBill)
        assertNull(vm.state.value.prepared)
    }

    @Test
    fun failedResumeRechecksTheBannerAndStopsChecking() = runTest {
        var fail = false
        val host = moneyHost(mutableListOf()) {
            if (fail) err(422, "LIMIT_EXCEEDED", "Rejected") else err(409, "OUTCOME_UNKNOWN", "Outcome unknown")
        }
        val vm = BbpsViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("bbps") })
        review(vm)
        vm.submitPayment()
        vm.checkStoredPendingRecords()
        fail = true
        vm.resumePending()
        assertNull(vm.state.value.availablePendingRecord)
        assertFalse(vm.state.value.pending?.checking == true)
    }

    @Test
    fun unreadableSavedBodyShowsAMessageAndKeepsTheRecord() = runTest {
        val vm = BbpsViewModel(FakeBbpsHost())
        vm.resumePending(PendingMoneyRecord("bbps", "key-1", "/app/transactions/v1/transactions", "not json", 0L))
        assertEquals(BbpsStrings.en.cannotResumeTitle, vm.state.value.outcomeDialog?.title)
        assertFalse(vm.state.value.submitting)
    }

    @Test
    fun loadConsentResetsLoadingWhenCancelledAndSecondVisitLoads() = runTest {
        var cancelFirst = true
        val host = FakeBbpsHost(
            getHandler = { path ->
                if (path == "/app/bbps/v1/consent") {
                    if (cancelFirst) {
                        cancelFirst = false
                        throw kotlinx.coroutines.CancellationException("left screen")
                    }
                    ok("""{"status":"accepted","message":"Accepted","acceptedAt":"2026-12-14T10:00:00Z"}""")
                } else if (path == "/app/bbps/v1/categories") {
                    ok("""{"items":[{"code":"ELEC","name":"Electricity"}]}""")
                } else {
                    ok("""{"items":[]}""")
                }
            },
        )
        val vm = BbpsViewModel(host)
        runCatching { vm.loadConsent() }
        assertFalse(vm.state.value.consentLoading)
        vm.loadConsent()
        assertEquals(BbpsConsentStatus.ACCEPTED, vm.state.value.consentStatus)
        assertEquals(listOf("ELEC"), vm.state.value.categories.map { it.code })
    }

    @Test
    fun loadCategoriesIgnoresStaleResponseWhenOverlapped() = runTest {
        val started = java.util.concurrent.CountDownLatch(1)
        val release = java.util.concurrent.CountDownLatch(1)
        var callIndex = 0
        val host = FakeBbpsHost(
            getHandler = { path ->
                if (path == "/app/bbps/v1/categories") {
                    val idx = ++callIndex
                    if (idx == 1) {
                        started.countDown()
                        release.await(2, java.util.concurrent.TimeUnit.SECONDS)
                        ok("""{"items":[{"code":"OLD","name":"Old"}]}""")
                    } else {
                        ok("""{"items":[{"code":"NEW","name":"New"}]}""")
                    }
                } else {
                    ok("""{"items":[]}""")
                }
            },
        )
        val vm = BbpsViewModel(host)
        val first = launch(kotlinx.coroutines.Dispatchers.IO) { vm.loadCategories() }
        started.await(2, java.util.concurrent.TimeUnit.SECONDS)
        vm.loadCategories()
        assertEquals(listOf("NEW"), vm.state.value.categories.map { it.code })
        release.countDown()
        first.join()
        assertEquals(listOf("NEW"), vm.state.value.categories.map { it.code })
    }

    private fun withoutTpin(body: String) =
        JsonObject(AppJson.parseToJsonElement(body).jsonObject.filterKeys { it != "tpin" })
}
