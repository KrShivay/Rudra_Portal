package com.application.rdagent.cms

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
import com.application.rdagent.common.ui.ReceiptStatus
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Instant
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeCmsHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    tpinHandler: suspend () -> String? = { "123456" },
    sessionActive: Boolean = true,
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
) : AgentHost {
    var sessionExpiredCalls = 0

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String>? =
            if (sessionActive) mapOf("Authorization" to "Bearer test") else null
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
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("cms")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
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

class CmsViewModelTest {

    private val billersJson = """
        {"items":[
            {"id":"bajaj","name":"Bajaj Finserv","fields":[
                {"id":"loan_no","label":"Loan account","format":"digits","required":true,"minLength":6,"maxLength":12}
            ]},
            {"id":"airtel","name":"Airtel CMS","fields":[
                {"id":"ref","label":"Collection ID","format":"alphanumeric","required":true,"minLength":6,"maxLength":12}
            ]}
        ]}
    """.trimIndent()

    private val fetchRangeJson = """
        {
            "billerId":"airtel",
            "billerName":"Airtel CMS",
            "reference":"ABC1234",
            "fetchRef":"11111111-1111-4111-8111-111111111111",
            "customerName":"Amit Kumar",
            "dueDate":"2026-12-20",
            "amountRule":{"kind":"range","minAmount":10000,"maxAmount":500000},
            "expiresAt":"2026-12-20T12:00:00Z"
        }
    """.trimIndent()

    private val quoteJson = """
        {
            "fetchRef":"11111111-1111-4111-8111-111111111111",
            "amount":25000,
            "fee":500,
            "total":25500,
            "expiresAt":"2026-12-20T12:00:00Z"
        }
    """.trimIndent()

    private fun paymentJson(status: String, message: String? = null): String = """
        {
            "billerId":"airtel",
            "billerName":"Airtel CMS",
            "reference":"ABC1234",
            "id":"22222222-2222-4222-8222-222222222222",
            "amount":25000,
            "fee":500,
            "total":25500,
            "status":"$status",
            "reason":${if (status == "failed") "\"BILLER_DECLINED\"" else "null"},
            "providerRef":${if (status == "success") "\"CMSREF123\"" else "null"},
            "createdAt":"2026-12-12T10:00:00Z",
            "completedAt":${if (status == "pending") "null" else "\"2026-12-12T10:00:05Z\""},
            "message":${message?.let { "\"$it\"" } ?: "null"}
        }
    """.trimIndent()

    @Test
    fun validatesBillerFieldsAndRangeAmount() = runTest {
        val host = FakeCmsHost(getHandler = { ok(billersJson) })
        val vm = CmsViewModel(host)
        vm.loadBillers()

        vm.fetchReference()
        assertEquals("Select a biller.", vm.state.value.billerError)

        vm.selectBiller(vm.state.value.billers.first())
        vm.updateField("loan_no", "12")
        vm.fetchReference()
        assertNotNull(vm.state.value.fieldErrors["loan_no"])

        val host2 = FakeCmsHost(
            getHandler = { ok(billersJson) },
            postHandler = { path, _, _ ->
                if (path == "/app/cms/v1/fetch") ok(fetchRangeJson) else ok(quoteJson)
            },
        )
        val vm2 = CmsViewModel(host2)
        vm2.loadBillers()
        vm2.selectBiller(vm2.state.value.billers[1])
        vm2.updateField("ref", "ABC1234")
        vm2.fetchReference()
        assertTrue(vm2.state.value.amountRule is CmsAmountRule.Range)

        vm2.updateAmountInput("50") // ₹50 < ₹100 min
        vm2.requestQuote()
        assertNotNull(vm2.state.value.amountError)
    }

    @Test
    fun submitPaymentHandlesSuccessPendingFailedCancelledAndSessionExpired() = runTest {
        suspend fun prepareVm(host: FakeCmsHost): CmsViewModel {
            val vm = CmsViewModel(host)
            vm.loadBillers()
            vm.selectBiller(vm.state.value.billers[1])
            vm.updateField("ref", "ABC1234")
            vm.fetchReference()
            vm.updateAmountInput("250")
            vm.requestQuote()
            return vm
        }

        // 1. Success
        val successHost = FakeCmsHost(
            getHandler = { ok(billersJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                    "/app/cms/v1/quote" -> ok(quoteJson)
                    "/app/cms/v1/payments" -> ok(paymentJson("success", "Cash collection completed."))
                    else -> ok("{}")
                }
            },
        )
        val vmSuccess = prepareVm(successHost)
        vmSuccess.submitPayment()
        assertEquals(ReceiptStatus.SUCCESS, vmSuccess.state.value.receipt?.status)
        assertEquals("Cash collection completed.", vmSuccess.state.value.receipt?.message)
        assertEquals(CmsNavEvent.OpenReceipt, vmSuccess.lastNavEvent.value)

        // 2. Failed -> verbatim message in outcomeDialog
        val failHost = FakeCmsHost(
            getHandler = { ok(billersJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                    "/app/cms/v1/quote" -> ok(quoteJson)
                    "/app/cms/v1/payments" -> err(400, "BILLER_DECLINED", "Biller rejected this reference.")
                    else -> ok("{}")
                }
            },
        )
        val vmFail = prepareVm(failHost)
        vmFail.submitPayment()
        assertEquals(ReceiptStatus.FAILED, vmFail.state.value.outcomeDialog?.status)
        assertEquals("Biller rejected this reference.", vmFail.state.value.outcomeDialog?.message)

        // 3. Cancelled -> keeps inputs
        val cancelHost = FakeCmsHost(
            getHandler = { ok(billersJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                    "/app/cms/v1/quote" -> ok(quoteJson)
                    else -> ok("{}")
                }
            },
            tpinHandler = { null },
        )
        val vmCancel = prepareVm(cancelHost)
        vmCancel.submitPayment()
        assertEquals("250", vmCancel.state.value.amountInput)
        assertNotNull(vmCancel.state.value.quote)
        assertNull(vmCancel.state.value.outcomeDialog)

        // 4. SessionExpired
        val expiredHost = FakeCmsHost(
            getHandler = { ok(billersJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                    "/app/cms/v1/quote" -> ok(quoteJson)
                    "/app/cms/v1/payments" -> err(401, "SESSION_EXPIRED", "Session expired")
                    else -> ok("{}")
                }
            },
        )
        val vmExpired = prepareVm(expiredHost)
        vmExpired.submitPayment()
        assertEquals(1, expiredHost.sessionExpiredCalls)
        assertEquals(CmsNavEvent.SessionExpired, vmExpired.lastNavEvent.value)
    }

    @Test
    fun pendingCheckStatusAndPendingResumeWork() = runTest {
        var firstSubmit = true
        var firstKey: String? = null
        val host = FakeCmsHost(
            getHandler = { path ->
                if (path.startsWith("/app/cms/v1/payments/")) ok(paymentJson("success", "Completed."))
                else ok(billersJson)
            },
            postHandler = { path, _, key ->
                when (path) {
                    "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                    "/app/cms/v1/quote" -> ok(quoteJson)
                    "/app/cms/v1/payments" -> {
                        if (firstSubmit) {
                            firstSubmit = false
                            firstKey = key
                            err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                        } else {
                            assertEquals(firstKey, key)
                            ok(paymentJson("success", "Completed."))
                        }
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = CmsViewModel(host)
        vm.loadBillers()
        vm.selectBiller(vm.state.value.billers[1])
        vm.updateField("ref", "ABC1234")
        vm.fetchReference()
        vm.updateAmountInput("250")
        vm.requestQuote()

        vm.submitPayment()
        assertEquals(CmsNavEvent.OpenPending, vm.lastNavEvent.value)

        vm.checkStoredPendingRecords()
        assertNotNull(vm.state.value.availablePendingRecord)
        vm.resumePending()
        assertEquals(ReceiptStatus.SUCCESS, vm.state.value.receipt?.status)
    }

    @Test
    fun reportsErrorRetryAndEmptyState() = runTest {
        var shouldFail = true
        val host = FakeCmsHost(
            getHandler = {
                if (shouldFail) err(500, "INTERNAL_ERROR", "Reports temporarily unavailable.")
                else ok("""{"items":[],"nextCursor":null}""")
            },
        )
        val vm = CmsViewModel(host)
        vm.loadReports()
        assertEquals("Reports temporarily unavailable.", vm.state.value.reportsError)

        shouldFail = false
        vm.loadReports()
        assertNull(vm.state.value.reportsError)
        assertTrue(vm.state.value.reports.isEmpty())
    }

    @Test
    fun cashPickupOtpThreeWrongAnswersExhaustsAndRestartResets() = runTest {
        var verifyAttempt = 0
        val employeeJson = """{"code":"1234567","name":"Ravi Kumar","branch":"Indiranagar","hub":"Bengaluru","state":"Karnataka","maskedMobile":"******4321"}"""
        val quoteJson = """{"employeeCode":"1234567","rupees":500,"amount":50000,"fee":0,"total":50000}"""
        fun depJson(status: String, attemptsLeft: Int?, reason: String?, message: String): String {
            val challengeBlock = if (attemptsLeft != null) {
                """{"challengeId":"33333333-3333-4333-8333-333333333333","attemptsLeft":$attemptsLeft,"resendsLeft":2,"resendAt":"2099-12-12T10:00:30Z","expiresAt":"2099-12-12T10:05:00Z"}"""
            } else {
                "null"
            }
            val reasonJson = reason?.let { "\"$it\"" } ?: "null"
            return """{"billerId":"cash_pickup","billerName":"Ravi Kumar","reference":"1234567","id":"44444444-4444-4444-8444-444444444444","kind":"cash_pickup","amount":50000,"fee":0,"total":50000,"status":"$status","reason":$reasonJson,"providerRef":null,"createdAt":"2026-12-12T10:00:00Z","completedAt":null,"challenge":$challengeBlock,"message":"$message"}"""
        }

        val host = FakeCmsHost(
            getHandler = { path ->
                when (path) {
                    "/app/cms/v1/employees/1234567" -> ok(employeeJson)
                    else -> ok(billersJson)
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/cms/v1/depositions/quote" -> ok(quoteJson)
                    "/app/cms/v1/depositions" -> ok(depJson("pending", 3, null, "OTP sent."))
                    "/app/cms/v1/depositions/44444444-4444-4444-8444-444444444444/verify" -> {
                        verifyAttempt++
                        when (verifyAttempt) {
                            1 -> ok(depJson("pending", 2, "CMS_DEPOSITION_OTP_INVALID", "Incorrect OTP. 2 attempts left."))
                            2 -> ok(depJson("pending", 1, "CMS_DEPOSITION_OTP_INVALID", "Incorrect OTP. 1 attempt left."))
                            else -> ok(depJson("failed", null, "CMS_DEPOSITION_OTP_EXHAUSTED", "OTP attempts exhausted."))
                        }
                    }
                    else -> ok("{}")
                }
            },
        )

        val vm = CmsViewModel(host)
        vm.selectTab(CmsTab.CASH_PICKUP)
        vm.updatePickupCode("1234567")
        vm.lookupPickupEmployee()
        assertEquals("Ravi Kumar", vm.state.value.pickupEmployee?.name)

        vm.updatePickupAmount("500")
        vm.proceedPickupToTpin()
        assertEquals(3L, vm.state.value.pickupDeposition?.challenge?.attemptsLeft)

        vm.updatePickupOtp("000001")
        vm.verifyPickupOtp()
        assertEquals(2L, vm.state.value.pickupDeposition?.challenge?.attemptsLeft)
        assertEquals("Incorrect OTP. 2 attempts left.", vm.state.value.pickupOtpError)

        vm.updatePickupOtp("000002")
        vm.verifyPickupOtp()
        assertEquals(1L, vm.state.value.pickupDeposition?.challenge?.attemptsLeft)

        vm.updatePickupOtp("000003")
        vm.verifyPickupOtp()
        assertEquals(
            com.application.rdagent.common.api.generated.AppGetCmsDepositionResponseStatus.FAILED,
            vm.state.value.pickupDeposition?.status,
        )
        assertNull(vm.state.value.pickupDeposition?.challenge)

        vm.resetPickup()
        assertNull(vm.state.value.pickupDeposition)
        assertNull(vm.state.value.pickupEmployee)
        assertEquals("", vm.state.value.pickupCode)
    }

    @Test
    fun cashPickupReportRowUsesCashPickupTitle() = runTest {
        val host = FakeCmsHost(
            getHandler = {
                ok("""{"items":[{"billerId":"cash_pickup","billerName":"Ravi Kumar","reference":"1234567","id":"dep-1","kind":"cash_pickup","amount":50000,"fee":0,"total":50000,"status":"success","reason":null,"providerRef":"PR-1","createdAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:05Z"}],"nextCursor":null}""")
            },
        )
        val vm = CmsViewModel(host)
        vm.loadReports()
        assertEquals(1, vm.state.value.reports.size)
        assertEquals("Cash pickup", vm.state.value.reports.first().title)
    }

    @Test
    fun reportsSendTheIstRangeAndKeepItOnLoadMore() = runTest {
        val paths = mutableListOf<String>()
        val host = FakeCmsHost(
            getHandler = { path ->
                paths.add(path)
                ok("""{"items":[],"nextCursor":"next-1"}""")
            },
        )
        // 18:45 UTC on 28 Dec is 00:15 on 29 Dec in India.
        var now = Instant.parse("2026-12-28T18:45:00Z").toEpochMilli()
        val vm = CmsViewModel(host, clock = { now })
        val base = "/app/cms/v1/payments"

        vm.loadReports()
        assertEquals("$base?from=2026-12-29&to=2026-12-29&limit=20", paths.last())

        // Load more stays on the first page's dates after the day changes.
        now = Instant.parse("2026-12-29T18:45:00Z").toEpochMilli()
        vm.loadReports(loadMore = true)
        assertEquals("$base?from=2026-12-29&to=2026-12-29&cursor=next-1&limit=20", paths.last())

        now = Instant.parse("2026-12-28T18:45:00Z").toEpochMilli()
        vm.loadReports(CmsReportRange.YESTERDAY)
        assertEquals("$base?from=2026-12-28&to=2026-12-28&limit=20", paths.last())
        vm.loadReports(CmsReportRange.LAST_7_DAYS)
        assertEquals("$base?from=2026-12-23&to=2026-12-29&limit=20", paths.last())
        vm.loadReports(CmsReportRange.THIS_MONTH)
        assertEquals("$base?from=2026-12-01&to=2026-12-29&limit=20", paths.last())
        vm.loadReports(loadMore = true)
        assertEquals("$base?from=2026-12-01&to=2026-12-29&cursor=next-1&limit=20", paths.last())
        assertEquals(CmsReportRange.THIS_MONTH, vm.state.value.reportRange)
    }

    private suspend fun CmsViewModel.enterCollection(amount: String) {
        loadBillers()
        selectBiller(state.value.billers[1])
        updateField("ref", "ABC1234")
        fetchReference()
        updateAmountInput(amount)
        requestQuote()
    }

    private fun unknownPaymentHost(
        writes: MutableList<Pair<String, String?>>,
        status: () -> String = { "pending" },
    ) = FakeCmsHost(
        getHandler = { path ->
            if (path.startsWith("/app/cms/v1/payments/")) ok(paymentJson(status())) else ok(billersJson)
        },
        postHandler = { path, body, key ->
            when (path) {
                "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                "/app/cms/v1/quote" -> ok(quoteJson)
                else -> {
                    writes.add(body to key)
                    err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                }
            }
        },
    )

    @Test
    fun pendingThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val vm = CmsViewModel(unknownPaymentHost(writes))
        vm.enterCollection("250")
        vm.submitPayment()
        vm.submitPayment()

        assertEquals(1, writes.size)
        assertNull(vm.state.value.quote)
        assertNull(vm.state.value.selectedBiller)
        assertEquals(writes[0].second, vm.state.value.pending?.record?.idempotencyKey)
    }

    @Test
    fun twoPendingPaymentsResumeWithTheirOwnBodyAndKey() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val host = unknownPaymentHost(writes)
        val vm = CmsViewModel(host)
        for (amount in listOf("250", "260")) {
            vm.enterCollection(amount)
            vm.submitPayment()
        }
        assertEquals(writes[1].second, vm.state.value.pending?.record?.idempotencyKey)

        val saved = host.money.pendingRecords("cms")
        val resumed = CmsViewModel(host)
        resumed.resumePending(saved[1])
        resumed.resumePending(saved[0])

        assertEquals(writes[1], writes[2])
        assertEquals(writes[0], writes[3])
    }

    @Test
    fun savedPaymentIsClearedOnlyByAFinalStatusCheck() = runTest {
        var status = "pending"
        val writes = mutableListOf<Pair<String, String?>>()
        val host = FakeCmsHost(
            getHandler = { path ->
                if (path.startsWith("/app/cms/v1/payments/")) ok(paymentJson(status)) else ok(billersJson)
            },
            postHandler = { path, body, key ->
                when (path) {
                    "/app/cms/v1/fetch" -> ok(fetchRangeJson)
                    "/app/cms/v1/quote" -> ok(quoteJson)
                    else -> {
                        writes.add(body to key)
                        ok(paymentJson("pending"))
                    }
                }
            },
        )
        val vm = CmsViewModel(host)
        vm.enterCollection("250")
        vm.submitPayment()

        vm.checkPendingStatus()
        assertEquals(1, host.money.pendingRecords("cms").size)

        status = "failed"
        vm.checkPendingStatus()
        assertEquals(0, host.money.pendingRecords("cms").size)
    }

    @Test
    fun unfinishedPickupBlocksANewOneAfterARestartAndResumesItsOwnKey() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val host = FakeCmsHost(
            postHandler = { path, body, key ->
                when (path) {
                    "/app/cms/v1/depositions/quote" ->
                        ok("""{"employeeCode":"1234567","rupees":500,"amount":50000,"fee":0,"total":50000}""")
                    else -> {
                        writes.add(body to key)
                        err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                    }
                }
            },
            getHandler = {
                ok("""{"code":"1234567","name":"A","branch":"B","hub":"H","state":"S","maskedMobile":"x"}""")
            },
        )
        val first = CmsViewModel(host)
        first.updatePickupCode("1234567")
        first.lookupPickupEmployee()
        first.updatePickupAmount("500")
        first.proceedPickupToTpin()
        assertEquals(1, writes.size)

        val restarted = CmsViewModel(host)
        restarted.updatePickupCode("1234567")
        restarted.lookupPickupEmployee()
        restarted.updatePickupAmount("500")
        restarted.proceedPickupToTpin()
        assertEquals(1, writes.size)
        assertEquals(writes[0].second, restarted.state.value.pickupPendingKey)

        restarted.retryPickupDeposition()
        assertEquals(writes[0], writes[1])
    }

    @Test
    fun loadTodayReloadsAfterCancellationAndIgnoresStaleResponse() = runTest {
        var cancelFirst = true
        val started = java.util.concurrent.CountDownLatch(1)
        val release = java.util.concurrent.CountDownLatch(1)
        var callCount = 0
        val host = FakeCmsHost(
            getHandler = { path ->
                if (path.startsWith("/app/cms/v1/payments")) {
                    callCount++
                    when (callCount) {
                        1 -> if (cancelFirst) {
                            cancelFirst = false
                            throw kotlinx.coroutines.CancellationException("left screen")
                        } else {
                            ok("""{"items":[]}""")
                        }
                        2 -> {
                            started.countDown()
                            release.await(2, java.util.concurrent.TimeUnit.SECONDS)
                            ok("""{"items":[${paymentJson("success").replace("22222222-2222-4222-8222-222222222222", "old-1")}]}""")
                        }
                        else -> ok("""{"items":[${paymentJson("success").replace("22222222-2222-4222-8222-222222222222", "new-1")}]}""")
                    }
                } else {
                    ok("""{"items":[]}""")
                }
            },
        )
        val vm = CmsViewModel(host)
        runCatching { vm.loadToday() }
        org.junit.Assert.assertFalse(vm.state.value.todayLoading)

        val stale = launch(kotlinx.coroutines.Dispatchers.IO) { vm.loadToday() }
        started.await(2, java.util.concurrent.TimeUnit.SECONDS)
        vm.loadToday()
        assertEquals(listOf("new-1"), vm.state.value.todayItems.map { it.id })
        release.countDown()
        stale.join()
        assertEquals(listOf("new-1"), vm.state.value.todayItems.map { it.id })
    }
}
