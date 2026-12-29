package com.application.rdagent.upi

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
import com.application.rdagent.common.ui.ReceiptStatus
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Clock
import java.time.Instant
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

internal class FakeUpiHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    tpinHandler: suspend () -> String? = { "123456" },
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
    private val authHeadersProvider: suspend () -> Map<String, String>? = { mapOf("Authorization" to "Bearer test") },
) : AgentHost {
    var sessionExpiredCalls = 0
    var tpinPromptCalls = 0

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String>? = authHeadersProvider()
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

    override val tpin: TpinPrompter = TpinPrompter {
        tpinPromptCalls += 1
        tpinHandler()
    }
    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = pendingStore,
    )
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_000_000L, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("upi")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() {
            sessionExpiredCalls += 1
        }
        override suspend fun signOut() = Unit
    }
}

private fun ok(body: String, status: Int = 200) =
    RawHttpResponse(status, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)

private fun err(status: Int, code: String, detail: String) = RawHttpResponse(
    status,
    """{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"}""".toByteArray(Charsets.UTF_8),
    null,
    "req-err",
    5,
)

private val fixedClock = Clock.fixed(Instant.parse("2026-12-12T10:00:00Z"), UpiValidation.IST_ZONE)

private val limitsJson = """
    {
      "minAmount": 10000,
      "maxAmount": 1000000,
      "step": 10000,
      "dailyMax": 5000000,
      "dailyUsed": 500000,
      "quickAmounts": [20000, 50000, 100000],
      "qrValiditySeconds": 300
    }
""".trimIndent()

private val quoteJson = """
    {
      "amount": 50000,
      "fee": 750,
      "payable": 50750,
      "commission": 250,
      "walletCredit": 50250,
      "qrValiditySeconds": 300
    }
""".trimIndent()

private fun collectionJson(status: String = "pending", utr: String? = null) = """
    {
      "id": "22222222-2222-4222-8222-222222222201",
      "clientRef": "22222222-2222-4222-8222-222222222202",
      "customerMobile": "9876543210",
      "amount": 50000,
      "fee": 750,
      "payable": 50750,
      "commission": 250,
      "status": "$status",
      "reason": null,
      "qrPayload": "upi://pay?pa=rudra.agent@yesbank&tr=RD1&am=507.50&cu=INR",
      "expiresAt": "2026-12-12T10:05:00Z",
      "utr": ${utr?.let { "\"$it\"" } ?: "null"},
      "walletCredit": ${if (status == "success") "50250" else "null"},
      "createdAt": "2026-12-12T10:00:00Z",
      "updatedAt": "2026-12-12T10:00:00Z",
      "paidAt": ${if (status == "success") "\"2026-12-12T10:01:00Z\"" else "null"},
      "completedAt": ${if (status == "success") "\"2026-12-12T10:01:00Z\"" else "null"},
      "message": "${if (status == "success") "Payment received and credited to your wallet." else "Waiting for payment"}"
    }
""".trimIndent()

class UpiViewModelTest {

    @Test
    fun validationRejectsInvalidMobileAndAmountStep() = runTest {
        val host = FakeUpiHost(getHandler = { ok(limitsJson) })
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()

        vm.updateCustomerMobile("5123456789") // rejected (does not start with 6-9)
        vm.updateAmount("150") // not multiple of 100
        vm.requestQuoteAndContinue()

        assertNotNull(vm.state.value.fieldErrors.mobile)
        assertNotNull(vm.state.value.fieldErrors.amount)
        assertNull(vm.state.value.quote)
    }

    @Test
    fun quoteThenPendingQrThenPollSuccessAndReceipt() = runTest {
        val host = FakeUpiHost(
            getHandler = { path ->
                when {
                    path == "/app/upi/v1/limits" -> ok(limitsJson)
                    path.startsWith("/app/upi/v1/collections/") -> ok(collectionJson("success", "434712345678"))
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, key ->
                when (path) {
                    "/app/upi/v1/quote" -> ok(quoteJson)
                    "/app/upi/v1/collections" -> {
                        assertNotNull(key)
                        ok(collectionJson("pending"), 201)
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()
        vm.updateCustomerMobile("9876543210")
        vm.selectQuickAmount(50_000L)
        vm.requestQuoteAndContinue()

        assertEquals(UpiNavEvent.OpenConfirm, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.quote)

        vm.setConsent(true)
        vm.generateQr()

        assertEquals(1, host.tpinPromptCalls)
        assertEquals(UpiNavEvent.OpenQrPanel, vm.lastNavEvent.value)
        assertEquals("pending", vm.state.value.activeCollection?.status)

        vm.refreshActiveCollection()
        assertEquals("success", vm.state.value.activeCollection?.status)
        assertEquals("434712345678", vm.state.value.activeCollection?.utr)

        vm.openReceiptForActive()
        assertEquals(UpiNavEvent.OpenReceipt, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.receiptCollection)
    }

    @Test
    fun immediateSuccessOpensReceiptDirectly() = runTest {
        val host = FakeUpiHost(
            getHandler = { ok(limitsJson) },
            postHandler = { path, _, _ ->
                if (path == "/app/upi/v1/quote") ok(quoteJson)
                else ok(collectionJson("success", "434712345678"), 201)
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()
        vm.updateCustomerMobile("9876543210")
        vm.selectQuickAmount(50_000L)
        vm.requestQuoteAndContinue()
        vm.setConsent(true)
        vm.generateQr()

        assertEquals(UpiNavEvent.OpenReceipt, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.receiptCollection)
    }

    @Test
    fun failureShowsBackendMessageVerbatimAndKeepsInputs() = runTest {
        val host = FakeUpiHost(
            getHandler = { ok(limitsJson) },
            postHandler = { path, _, _ ->
                if (path == "/app/upi/v1/quote") ok(quoteJson)
                else err(422, "UPI_DUPLICATE_COLLECTION", "A QR for this customer and amount is already waiting for payment")
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()
        vm.updateCustomerMobile("9876543210")
        vm.selectQuickAmount(50_000L)
        vm.requestQuoteAndContinue()
        vm.setConsent(true)
        vm.generateQr()

        val dialog = vm.state.value.outcomeDialog
        assertNotNull(dialog)
        assertEquals(ReceiptStatus.FAILED, dialog?.status)
        assertEquals("A QR for this customer and amount is already waiting for payment", dialog?.message)
        assertEquals("9876543210", vm.state.value.customerMobile)
        assertEquals("500", vm.state.value.amountInput)
    }

    @Test
    fun cancelActiveQrUpdatesStatus() = runTest {
        val host = FakeUpiHost(
            getHandler = { ok(limitsJson) },
            postHandler = { path, _, _ ->
                when {
                    path == "/app/upi/v1/quote" -> ok(quoteJson)
                    path == "/app/upi/v1/collections" -> ok(collectionJson("pending"), 201)
                    path.endsWith("/cancel") -> ok(collectionJson("cancelled"))
                    else -> ok("{}")
                }
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()
        vm.updateCustomerMobile("9876543210")
        vm.selectQuickAmount(50_000L)
        vm.requestQuoteAndContinue()
        vm.setConsent(true)
        vm.generateQr()
        vm.cancelActiveCollection()

        assertEquals("cancelled", vm.state.value.activeCollection?.status)
    }

    @Test
    fun sessionExpiredNotifiesNavigator() = runTest {
        val host = FakeUpiHost(
            getHandler = { ok(limitsJson) },
            authHeadersProvider = { null },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()

        assertEquals(1, host.sessionExpiredCalls)
        assertEquals(UpiNavEvent.SessionExpired, vm.lastNavEvent.value)
    }

    @Test
    fun pendingResumeReusesIdempotencyKey() = runTest {
        val keysSeen = mutableListOf<String?>()
        val host = FakeUpiHost(
            getHandler = { ok(limitsJson) },
            postHandler = { path, _, key ->
                if (path == "/app/upi/v1/quote") return@FakeUpiHost ok(quoteJson)
                keysSeen.add(key)
                if (keysSeen.size == 1) {
                    err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                } else {
                    ok(collectionJson("pending"), 201)
                }
            },
        )
        val vm = UpiViewModel(
            host,
            pendingRecordsProvider = { host.money.pendingRecords("upi") },
            clock = fixedClock,
        )
        vm.loadLimits()
        vm.updateCustomerMobile("9876543210")
        vm.selectQuickAmount(50_000L)
        vm.requestQuoteAndContinue()
        vm.setConsent(true)
        vm.generateQr()

        vm.checkStoredPendingRecords()
        assertNotNull(vm.state.value.availablePendingRecord)

        vm.resumePending()
        assertEquals(2, keysSeen.size)
        assertEquals(keysSeen[0], keysSeen[1])
        assertEquals(UpiNavEvent.OpenQrPanel, vm.lastNavEvent.value)
    }

    @Test
    fun historyEmptyAndErrorRetry() = runTest {
        var shouldFail = true
        val host = FakeUpiHost(
            getHandler = { path ->
                if (path.startsWith("/app/upi/v1/collections")) {
                    if (shouldFail) err(500, "SERVER_ERROR", "Withdrawals unavailable")
                    else ok("""{"items":[],"nextCursor":null}""")
                } else {
                    ok(limitsJson)
                }
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadHistory()
        assertEquals("Withdrawals unavailable", vm.state.value.historyError)

        shouldFail = false
        vm.loadHistory()
        assertNull(vm.state.value.historyError)
        assertTrue(vm.state.value.historyItems.isEmpty())
    }

    @Test
    fun cashWithdrawalRequiresTpinOnCreate() = runTest {
        var sentBody = ""
        val host = FakeUpiHost(
            getHandler = { ok(limitsJson) },
            postHandler = { path, body, _ ->
                if (path == "/app/upi/v1/quote") {
                    ok(quoteJson)
                } else {
                    sentBody = body
                    ok(collectionJson("success"), 201)
                }
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadLimits()
        vm.updateCustomerMobile("9876543210")
        vm.selectQuickAmount(50_000L)
        vm.requestQuoteAndContinue()
        vm.setConsent(true)
        vm.generateQr()

        assertEquals(1, host.tpinPromptCalls)
        assertTrue(sentBody.contains("\"tpin\":\"123456\""))
    }

    @Test
    fun mobilePasteNormalizesPrefixAndLeadingZero() = runTest {
        val vm = UpiViewModel(FakeUpiHost(), clock = fixedClock)
        vm.updateCustomerMobile("+919876543210")
        assertEquals("9876543210", vm.state.value.customerMobile)

        vm.updateCustomerMobile("09876543210")
        assertEquals("9876543210", vm.state.value.customerMobile)
    }

    @Test
    fun dynamicQrCreateAndRetryUsesFreshKey() = runTest {
        val keys = mutableListOf<String>()
        val dynLimitsJson = """{"minAmount":10000,"maxAmount":1000000,"step":100,"qrValiditySeconds":120,"fee":500}"""
        val host = FakeUpiHost(
            getHandler = { path ->
                if (path == "/app/upi/v1/dynamic-qr/limits") ok(dynLimitsJson) else ok(limitsJson)
            },
            postHandler = { path, body, key ->
                if (path == "/app/upi/v1/dynamic-qr") {
                    key?.let { keys.add(it) }
                    assertTrue(body.contains("\"tpin\":\"123456\""))
                    assertTrue(body.contains("\"payable\":100500"))
                    ok("""{"id":"dyn-${keys.size}","clientRef":"ref-${keys.size}","amount":100000,"fee":500,"payable":100500,"commission":0,"status":"pending","reason":null,"qrPayload":"upi://pay?pa=merchant","expiresAt":"2026-12-15T12:02:00Z","utr":null,"walletCredit":null,"createdAt":"2026-12-15T12:00:00Z","updatedAt":"2026-12-15T12:00:00Z","paidAt":null,"completedAt":null,"message":"Scan to pay"}""", 201)
                } else {
                    ok("{}")
                }
            },
        )
        val vm = UpiViewModel(host, clock = fixedClock)
        vm.loadDynamicQrLimits()
        vm.updateDynamicQrAmount("1000")
        vm.submitDynamicQr()

        assertEquals(UpiNavEvent.OpenQrPanel, vm.lastNavEvent.value)
        assertTrue(vm.state.value.activeCollection?.isDynamicQr == true)

        vm.retryDynamicQr()
        assertEquals(2, keys.size)
        assertTrue(keys[0] != keys[1])
    }

    @Test
    fun handoffPrefillsWithdrawAmount() = runTest {
        val vm = UpiViewModel(FakeUpiHost(), clock = fixedClock)
        vm.selectTab(UpiTab.DYNAMIC_QR)
        vm.prefillFromHandoff(250_000L)
        assertEquals(UpiTab.WITHDRAW, vm.state.value.tab)
        assertEquals("2500", vm.state.value.amountInput)
    }

    @Test
    fun leaveGuardBlocksInFlightAndConfirmsOnlyALiveQr() {
        val s = UpiStrings.en
        val now = Instant.parse("2026-12-12T10:00:00Z").toEpochMilli()
        val idle = UpiUiState()
        val live = UpiCollectionView(
            id = "c-1", clientRef = "r-1", customerMobile = "9876543210", amount = 50_000L, fee = 0L,
            payable = 50_000L, commission = 0L, status = "pending", reasonMessage = null, qrPayload = "upi://pay",
            expiresAt = "2026-12-12T10:05:00Z", utr = null, walletCredit = null,
            createdAt = "2026-12-12T10:00:00Z", updatedAt = "2026-12-12T10:00:00Z", completedAt = null, message = null,
        )
        assertNull(upiLeavePolicy(idle, s))
        assertTrue(upiLeavePolicy(idle.copy(submitting = true), s) is AgentLeavePolicy.Block)
        assertTrue(upiLeavePolicy(idle.copy(quoting = true), s) is AgentLeavePolicy.Block)
        assertTrue(upiQrLeavePolicy(idle.copy(activeCollection = live), s, now) is AgentLeavePolicy.Confirm)
        assertNull(upiQrLeavePolicy(idle.copy(activeCollection = live.copy(status = "success")), s, now))
        assertNull(upiQrLeavePolicy(idle.copy(activeCollection = live), s, now + 600_000L))
    }

    @Test
    fun anOldHistoryReceiptIsNotTreatedAsANewCompletion() {
        val vm = UpiViewModel(FakeUpiHost(), clock = fixedClock)
        val old = UpiCollectionView(
            id = "c-old", clientRef = "r-old", customerMobile = "9876543210", amount = 50_000L, fee = 0L,
            payable = 50_000L, commission = 0L, status = "success", reasonMessage = null, qrPayload = "",
            expiresAt = "2026-12-12T09:05:00Z", utr = "1", walletCredit = 50_000L,
            createdAt = "2026-12-12T09:00:00Z", updatedAt = "2026-12-12T09:00:00Z", completedAt = null, message = null,
        )
        vm.openHistoryItem(old)
        assertEquals(UpiNavEvent.OpenHistoryReceipt, vm.lastNavEvent.value)
    }
}
