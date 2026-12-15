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
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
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
}
