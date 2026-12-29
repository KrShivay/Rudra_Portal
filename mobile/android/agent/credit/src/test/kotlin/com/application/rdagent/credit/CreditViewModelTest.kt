package com.application.rdagent.credit

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItemModesItem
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeCreditHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    private val patchHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("", 204) },
    private val bytesHandler: (String, ByteArray, String) -> RawHttpResponse = { _, _, _ ->
        ok("""{"slipId":"cccccccc-cccc-4ccc-8ccc-ccccccccccc1"}""", 201)
    },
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

        override suspend fun patchJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = patchHandler(pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = getHandler(pathOrUrl)

        override suspend fun postBytes(
            pathOrUrl: String,
            bytes: ByteArray,
            contentType: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = bytesHandler(pathOrUrl, bytes, contentType)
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
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("credit")))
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

private fun err(
    status: Int,
    code: String,
    detail: String,
    fieldsJson: String? = null,
) = RawHttpResponse(
    status,
    buildString {
        append("""{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"""")
        if (fieldsJson != null) {
            append(""","fields":$fieldsJson""")
        }
        append("}")
    }.toByteArray(Charsets.UTF_8),
    null,
    "req-err",
    5,
)

private val fixedClock = Clock.fixed(Instant.parse("2026-12-12T10:00:00Z"), CreditValidation.IST_ZONE)

private fun accountsJson(windowDays: Long = 30L) = """
    {
      "accounts": [
        {
          "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          "bankName": "HDFC Bank",
          "accountLast4": "4821",
          "ifsc": "HDFC0000240",
          "modes": ["neft", "rtgs", "imps", "cash"]
        }
      ],
      "limits": {
        "minAmount": 10000,
        "maxAmount": 50000000,
        "depositDateWindowDays": $windowDays
      }
    }
""".trimIndent()

private fun creditResponseJson(
    state: String = "pending",
    id: String = "11111111-1111-4111-8111-111111111101",
    mode: String = "neft",
) = """
    {
      "id": "$id",
      "account": {"bankName": "HDFC Bank", "accountLast4": "4821"},
      "mode": "$mode",
      "amount": 50000,
      "utrLast4": ${if (mode == "cash") "null" else "\"3456\""},
      "utr": ${if (mode == "cash") "null" else "\"UTR123456\""},
      "depositDate": "2026-12-12",
      "branch": "Connaught Place",
      "branchName": "Connaught Place",
      "branchCode": "CP001",
      "remarks": "Morning float",
      "hasSlip": true,
      "slipId": "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
      "state": "$state",
      "reason": null,
      "createdAt": "2026-12-12T10:00:00Z",
      "updatedAt": "2026-12-12T10:00:00Z",
      "decidedAt": ${if (state == "pending") "null" else "\"2026-12-12T10:01:00Z\""},
      "message": "${if (state == "success") "Wallet credited." else "We’ll update your wallet after it is approved."}"
    }
""".trimIndent()

private fun CreditViewModel.fillValidNonCash() {
    selectAccount("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1")
    selectMode(AppGetCreditAccountsResponseAccountsItemModesItem.NEFT)
    updateAmount("500.00")
    updateDepositDate("2026-12-12")
    updateUtr("UTR123456")
    updateBranchName("Connaught Place")
    updateBranchCode("CP001")
    updateRemarks("Morning float")
    setSlip(byteArrayOf(1, 2, 3, 4), "image/png", "slip.png")
}

class CreditViewModelTest {

    @Test
    fun validationRequiresAllFieldsAndDynamicDateWindow() = runTest {
        val host = FakeCreditHost(getHandler = { ok(accountsJson(windowDays = 7)) })
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()

        // The only account is preselected; its four modes stay an explicit choice.
        assertEquals("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", vm.state.value.selectedAccountId)
        assertFalse(vm.validateForConfirm())
        assertNull(vm.state.value.fieldErrors.accountId)
        assertNotNull(vm.state.value.fieldErrors.mode)
        assertNotNull(vm.state.value.fieldErrors.amount)
        assertNotNull(vm.state.value.fieldErrors.depositDate)
        assertNotNull(vm.state.value.fieldErrors.branchName)
        assertNotNull(vm.state.value.fieldErrors.branchCode)
        assertNotNull(vm.state.value.fieldErrors.remarks)
        assertNotNull(vm.state.value.fieldErrors.slip)

        vm.selectAccount("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1")
        vm.selectMode(AppGetCreditAccountsResponseAccountsItemModesItem.NEFT)
        vm.updateAmount("50.00") // below min 100.00
        vm.updateDepositDate("2026-12-01") // older than 7-day window
        vm.updateUtr("12") // too short
        assertFalse(vm.validateForConfirm())
        assertNotNull(vm.state.value.fieldErrors.amount)
        assertNotNull(vm.state.value.fieldErrors.depositDate)
        assertTrue(vm.state.value.fieldErrors.depositDate!!.contains("7 days"))
        assertNotNull(vm.state.value.fieldErrors.utr)

        vm.fillValidNonCash()
        assertTrue(vm.validateForConfirm())
    }

    @Test
    fun slipUploadThenSubmitSuccessPromptsTpinAndOpensReceipt() = runTest {
        var uploadCalled = false
        var createBodySeen: String? = null
        val host = FakeCreditHost(
            getHandler = { ok(accountsJson()) },
            bytesHandler = { path, _, type ->
                assertEquals("/app/credit/v1/slips", path)
                assertEquals("image/png", type)
                uploadCalled = true
                ok("""{"slipId":"cccccccc-cccc-4ccc-8ccc-ccccccccccc1"}""", 201)
            },
            postHandler = { path, body, key ->
                assertEquals("/app/credit/v1/requests", path)
                assertNotNull(key)
                createBodySeen = body
                ok(creditResponseJson(state = "success"), 201)
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        vm.fillValidNonCash()
        assertTrue(vm.validateForConfirm())

        vm.submitCreditRequest()

        assertTrue(uploadCalled)
        assertEquals(1, host.tpinPromptCalls)
        assertTrue(createBodySeen?.contains("cccccccc-cccc-4ccc-8ccc-ccccccccccc1") == true)
        assertTrue(createBodySeen?.contains(""""tpin":"123456"""") == true)
        assertTrue(createBodySeen?.contains(""""branchName":"Connaught Place"""") == true)
        assertTrue(createBodySeen?.contains(""""branchCode":"CP001"""") == true)
        assertEquals(CreditNavEvent.OpenReceipt, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.receipt)
        assertEquals("", vm.state.value.amountInput)
    }

    @Test
    fun pendingOutcomeOpensPendingAndCheckStatusTransitionsToSuccess() = runTest {
        var getCalls = 0
        val host = FakeCreditHost(
            getHandler = { path ->
                when {
                    path == "/app/credit/v1/accounts" -> ok(accountsJson())
                    path.startsWith("/app/credit/v1/requests/") -> {
                        getCalls += 1
                        ok(creditResponseJson(state = "success"))
                    }
                    else -> ok("{}")
                }
            },
            postHandler = { _, _, _ -> ok(creditResponseJson(state = "pending"), 201) },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        vm.fillValidNonCash()
        assertTrue(vm.validateForConfirm())

        vm.submitCreditRequest()
        assertEquals(CreditNavEvent.OpenPending, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.pending)

        vm.checkPendingStatus()
        assertEquals(1, getCalls)
        assertEquals(CreditNavEvent.OpenReceipt, vm.lastNavEvent.value)
        assertNull(vm.state.value.pending)
        assertNotNull(vm.state.value.receipt)
    }

    @Test
    fun failureOutcomeMapsServerFieldErrorsAndKeepsInputs() = runTest {
        val host = FakeCreditHost(
            getHandler = { ok(accountsJson()) },
            postHandler = { _, _, _ ->
                err(
                    422,
                    "VALIDATION_ERROR",
                    "Please check the highlighted fields.",
                    fieldsJson = """{"branchCode":["Branch code invalid"]}""",
                )
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        vm.fillValidNonCash()
        assertTrue(vm.validateForConfirm())

        vm.submitCreditRequest()

        val dialog = vm.state.value.outcomeDialog
        assertNotNull(dialog)
        assertEquals(ReceiptStatus.FAILED, dialog?.status)
        assertEquals("Branch code invalid", vm.state.value.fieldErrors.branchCode)
        assertEquals("500.00", vm.state.value.amountInput)
        assertEquals("UTR123456", vm.state.value.utr)
    }

    @Test
    fun editPendingPrefillsLocksAmountAndReusesIdempotencyKeyOnRetry() = runTest {
        val patchKeys = mutableListOf<String?>()
        val patchBodies = mutableListOf<String>()
        val host = FakeCreditHost(
            getHandler = { path ->
                when (path) {
                    "/app/credit/v1/accounts" -> ok(accountsJson())
                    "/app/credit/v1/requests/11111111-1111-4111-8111-111111111101" ->
                        ok(creditResponseJson(state = "pending"))
                    "/app/credit/v1/requests?from=2026-11-12&to=2026-12-12" ->
                        ok("""{"items":[],"nextCursor":null}""")
                    else -> ok("{}")
                }
            },
            patchHandler = { path, body, key ->
                assertEquals("/app/credit/v1/requests/11111111-1111-4111-8111-111111111101", path)
                patchKeys.add(key)
                patchBodies.add(body)
                if (patchKeys.size == 1) {
                    err(503, "SERVICE_UNAVAILABLE", "Temporary error")
                } else {
                    ok("", 204)
                }
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.startEdit("11111111-1111-4111-8111-111111111101")

        assertTrue(vm.state.value.isEditing)
        assertEquals("500.00", vm.state.value.amountInput)
        assertEquals("Connaught Place", vm.state.value.branchName)
        assertEquals("CP001", vm.state.value.branchCode)
        assertEquals("cccccccc-cccc-4ccc-8ccc-ccccccccccc1", vm.state.value.existingSlipId)

        // Amount/mode locked while editing
        vm.updateAmount("999.00")
        assertEquals("500.00", vm.state.value.amountInput)

        vm.updateRemarks("Updated note")
        assertTrue(vm.validateForConfirm())

        // First attempt fails -> keeps edit mode & key
        vm.submitCreditRequest()
        assertNotNull(vm.state.value.outcomeDialog)
        assertTrue(vm.state.value.isEditing)

        // Retry with same fields -> reuses exact same idempotency key
        vm.submitCreditRequest()
        assertEquals(2, patchKeys.size)
        assertNotNull(patchKeys[0])
        assertEquals(patchKeys[0], patchKeys[1])
        assertEquals(2, host.tpinPromptCalls)
        assertTrue(patchBodies.last().contains(""""tpin":"123456""""))
        assertFalse(vm.state.value.isEditing)
        assertEquals(CreditTab.TODAY, vm.state.value.tab)
    }

    @Test
    fun cancelRequestRequiresRemarksAndSendsRemarksBody() = runTest {
        var cancelBodySeen: String? = null
        val host = FakeCreditHost(
            getHandler = { path ->
                if (path.startsWith("/app/credit/v1/requests")) ok("""{"items":[],"nextCursor":null}""")
                else ok(accountsJson())
            },
            postHandler = { path, body, _ ->
                if (path.endsWith("/cancel")) {
                    cancelBodySeen = body
                    ok(creditResponseJson(state = "failed"))
                } else {
                    ok("{}")
                }
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.promptCancelRequest("11111111-1111-4111-8111-111111111101")

        // Empty remarks rejected before network call
        vm.confirmCancelRequest()
        assertNotNull(vm.state.value.cancelRemarksError)
        assertNotNull(vm.state.value.cancelConfirmId)
        assertNull(cancelBodySeen)

        // Valid remarks sends JSON body
        vm.updateCancelRemarks("Entered wrong branch")
        vm.confirmCancelRequest()
        assertNull(vm.state.value.cancelConfirmId)
        assertEquals("""{"remarks":"Entered wrong branch"}""", cancelBodySeen)
    }

    @Test
    fun sessionExpiredNotifiesNavigator() = runTest {
        val host = FakeCreditHost(
            getHandler = { ok(accountsJson()) },
            authHeadersProvider = { null },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        assertEquals(1, host.sessionExpiredCalls)
        assertEquals(CreditNavEvent.SessionExpired, vm.lastNavEvent.value)
    }

    @Test
    fun pendingResumeSubmitsWithSameIdempotencyKey() = runTest {
        val keysSeen = mutableListOf<String?>()
        val host = FakeCreditHost(
            getHandler = { ok(accountsJson()) },
            postHandler = { _, _, key ->
                keysSeen.add(key)
                if (keysSeen.size == 1) {
                    err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                } else {
                    ok(creditResponseJson(state = "success"), 201)
                }
            },
        )
        val vm = CreditViewModel(
            host,
            pendingRecordsProvider = { host.money.pendingRecords("credit") },
            clock = fixedClock,
        )
        vm.loadAccounts()
        vm.fillValidNonCash()
        assertTrue(vm.validateForConfirm())

        vm.submitCreditRequest()
        assertEquals(CreditNavEvent.OpenPending, vm.lastNavEvent.value)

        vm.checkStoredPendingRecords()
        assertNotNull(vm.state.value.availablePendingRecord)

        vm.resumePending()
        assertEquals(2, keysSeen.size)
        assertEquals(keysSeen[0], keysSeen[1])
        assertEquals(CreditNavEvent.OpenReceipt, vm.lastNavEvent.value)
    }

    @Test
    fun requestsListEmptyAndErrorRetry() = runTest {
        var shouldFail = true
        val host = FakeCreditHost(
            getHandler = { path ->
                if (path.startsWith("/app/credit/v1/requests")) {
                    if (shouldFail) err(500, "SERVER_ERROR", "Temporary error")
                    else ok("""{"items":[],"nextCursor":null}""")
                } else {
                    ok(accountsJson())
                }
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadRequests()
        assertEquals("Temporary error", vm.state.value.requestsError)

        shouldFail = false
        vm.loadRequests()
        assertNull(vm.state.value.requestsError)
        assertTrue(vm.state.value.requests.isEmpty())
    }

    @Test
    fun depositBankWhitelistFiltersAccountsAndRequiresWhitelistedSelection() = runTest {
        val twoAccountsJson = """
            {
              "accounts": [
                {
                  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
                  "bankName": "HDFC Bank",
                  "accountLast4": "4821",
                  "ifsc": "HDFC0000240",
                  "modes": ["neft", "cash"]
                },
                {
                  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
                  "bankName": "Non-Whitelisted Bank",
                  "accountLast4": "9999",
                  "ifsc": "TEST0000001",
                  "modes": ["neft"]
                }
              ],
              "limits": {
                "minAmount": 10000,
                "maxAmount": 50000000,
                "depositDateWindowDays": 30
              }
            }
        """.trimIndent()
        val depositBanksJson = """
            {
              "banks": [
                {
                  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
                  "bankName": "HDFC Bank",
                  "accountLast4": "4821",
                  "ifsc": "HDFC0000240",
                  "modes": ["neft", "cash"],
                  "depositDetails": null,
                  "hasCashBranches": false
                }
              ]
            }
        """.trimIndent()
        val host = FakeCreditHost(
            getHandler = { path ->
                if (path == "/app/credit/v1/deposit-banks") ok(depositBanksJson)
                else ok(twoAccountsJson)
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        vm.selectAccount("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2")
        assertEquals("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", vm.state.value.selectedAccountId)

        vm.loadDepositBanks()
        assertTrue(vm.state.value.depositBanksLoaded)
        assertEquals(1, vm.state.value.whitelistedAccounts.size)
        assertEquals("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", vm.state.value.whitelistedAccounts.first().id)
        // The non-whitelisted choice is dropped and the one account left is preselected.
        assertEquals("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", vm.state.value.selectedAccountId)

        // Cannot select a non-whitelisted bank.
        vm.selectAccount("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2")
        assertEquals("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", vm.state.value.selectedAccountId)
    }

    @Test
    fun pendingThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val host = unknownOutcomeHost(writes)
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        vm.fillValidNonCash()
        vm.submitCreditRequest()
        vm.submitCreditRequest()

        assertEquals(1, writes.size)
        assertNull(vm.state.value.prepared)
        assertEquals(writes[0].second, vm.state.value.pending?.record?.idempotencyKey)
    }

    @Test
    fun twoPendingRequestsResumeWithTheirOwnBodyAndKey() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val host = unknownOutcomeHost(writes)
        val vm = CreditViewModel(host, clock = fixedClock)
        vm.loadAccounts()
        for (utr in listOf("UTR111111", "UTR222222")) {
            vm.fillValidNonCash()
            vm.updateUtr(utr)
            vm.submitCreditRequest()
        }
        assertEquals(writes[1].second, vm.state.value.pending?.record?.idempotencyKey)

        val saved = host.money.pendingRecords("credit")
        val resumed = CreditViewModel(host, clock = fixedClock)
        resumed.resumePending(saved[1])
        resumed.resumePending(saved[0])

        assertEquals(writes[1], writes[2])
        assertEquals(writes[0], writes[3])
    }

    @Test
    fun startEditResetsLoadingWhenCancelledAndLoadDetailLoadsOnDestination() = runTest {
        var cancelEdit = true
        val host = FakeCreditHost(
            getHandler = { path ->
                if (path == "/app/credit/v1/requests/req-1") {
                    if (cancelEdit) {
                        cancelEdit = false
                        throw kotlinx.coroutines.CancellationException("left screen")
                    }
                    ok(creditResponseJson(id = "req-1"))
                } else {
                    ok(accountsJson())
                }
            },
        )
        val vm = CreditViewModel(host, clock = fixedClock)
        runCatching { vm.startEdit("req-1") }
        assertFalse(vm.state.value.loadingEdit)

        vm.openDetail("req-1")
        assertEquals(CreditNavEvent.OpenDetail, vm.lastNavEvent.value)
        assertEquals("req-1", vm.state.value.detailId)
        assertNull(vm.state.value.detail)

        vm.loadDetail("req-1")
        assertEquals("req-1", vm.state.value.detail?.id)
        assertFalse(vm.state.value.loadingDetail)
    }

    private fun unknownOutcomeHost(writes: MutableList<Pair<String, String?>>) = FakeCreditHost(
        getHandler = { ok(accountsJson()) },
        postHandler = { path, body, key ->
            if (path == "/app/credit/v1/requests") {
                writes.add(body to key)
                err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
            } else {
                ok("""{"slipId":"cccccccc-cccc-4ccc-8ccc-ccccccccccc1"}""", 201)
            }
        },
    )
}
