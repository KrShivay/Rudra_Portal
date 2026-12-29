package com.application.rdagent.settlement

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

internal class FakeSettlementHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    private val uploadHandler: (String, ByteArray, String) -> RawHttpResponse = { _, _, _ -> ok("""{"slipId":"slip-1"}""") },
    private val deleteHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("null") },
    tpinHandler: suspend () -> String? = { "123456" },
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
    availablePaise: Long = 1_000_000L,
) : AgentHost {
    var sessionExpiredCalls = 0
    var deleteCalls = 0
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

        override suspend fun deleteJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ): RawHttpResponse {
            deleteCalls++
            return deleteHandler(pathOrUrl, jsonBody, idempotencyKey)
        }

        override suspend fun postBytes(
            pathOrUrl: String,
            bytes: ByteArray,
            contentType: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = uploadHandler(pathOrUrl, bytes, contentType)
    }

    override val tpin: TpinPrompter = TpinPrompter { tpinHandler() }
    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = pendingStore,
    )
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(availablePaise, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("settlement")))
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

class SettlementViewModelTest {

    private val accountsJson = """
        {
          "items": [
            {
              "id": "acc-1",
              "bankName": "HDFC Bank",
              "ifsc": "HDFC0000240",
              "accountMasked": "XXXXXX4321",
              "holderName": "Demo Agent",
              "status": "active",
              "addedAt": "2026-10-01T08:00:00Z",
              "payoutAllowedAt": "2026-10-01T08:30:00Z",
              "deletedAt": null,
              "accountNumber": "50100012344321"
            }
          ],
          "limits": {
            "minPaise": 10000,
            "impsMaxPaise": 20000000,
            "neftMaxPaise": 50000000,
            "dailyMaxPaise": 100000000,
            "dailyUsedPaise": 0,
            "maxAccounts": 5,
            "payoutWaitHours": 24
          }
        }
    """.trimIndent()

    @Test
    fun loadAccountsErrorThenRetryRecovers() = runTest {
        var shouldFail = true
        val host = FakeSettlementHost(
            getHandler = { path ->
                if (path == "/app/settlement/v1/accounts") {
                    if (shouldFail) err(503, "UNAVAILABLE", "Service down") else ok(accountsJson)
                } else {
                    ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        assertEquals("Service down", vm.state.value.accountsError)
        assertNull(vm.state.value.accountsData)

        shouldFail = false
        vm.loadAccounts()
        assertNull(vm.state.value.accountsError)
        assertEquals(1, vm.state.value.activeAccounts.size)
        assertEquals("acc-1", vm.state.value.selectedAccountId)
    }

    @Test
    fun deleteSuccessReloadsAccountsAndMovesAccountToDeleted() = runTest {
        var deleted = false
        var loads = 0
        val host = FakeSettlementHost(
            getHandler = { path ->
                if (path == "/app/settlement/v1/accounts") {
                    loads++
                    val json = if (deleted) accountsJson.replace("\"status\": \"active\"", "\"status\": \"deleted\"") else accountsJson
                    ok(json)
                } else ok("{}")
            },
            deleteHandler = { path, body, _ ->
                assertEquals("/app/settlement/v1/accounts/acc-1", path)
                assertTrue(body.contains("\"tpin\":\"123456\""))
                deleted = true
                RawHttpResponse(204, "null".toByteArray(), null, "delete-ref", 1)
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.requestDeleteAccount("acc-1")
        vm.deleteAccount("acc-1")

        assertEquals(2, loads)
        assertTrue(vm.state.value.activeAccounts.isEmpty())
        assertEquals("acc-1", vm.state.value.deletedAccounts.single().id)
        assertFalse(vm.state.value.submitting)
        assertEquals(1, host.deleteCalls)
    }

    @Test
    fun cancellingTpinDoesNotSendDelete() = runTest {
        val host = FakeSettlementHost(
            getHandler = { ok(accountsJson) },
            tpinHandler = { null },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.requestDeleteAccount("acc-1")
        vm.deleteAccount("acc-1")

        assertEquals(0, host.deleteCalls)
        assertFalse(vm.state.value.submitting)
        assertTrue(vm.state.value.outcomeDialog == null)
        assertTrue(host.money.pendingRecords("settlement").isEmpty())
    }

    @Test
    fun payoutValidationRejectsBelowMinAndExceedingBalance() = runTest {
        val host = FakeSettlementHost(
            getHandler = { ok(accountsJson) },
            availablePaise = 50_000L,
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()

        vm.updateAmount("50")
        assertFalse(vm.requestPayoutQuote())
        assertTrue(vm.state.value.payoutError!!.contains("₹100.00"))

        vm.updateAmount("600")
        assertFalse(vm.requestPayoutQuote())
        assertTrue(vm.state.value.payoutError!!.contains("balance"))
    }

    @Test
    fun payoutSuccessOpensReceipt() = runTest {
        val host = FakeSettlementHost(
            getHandler = { ok(accountsJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> ok(
                        """{"id":"txn-1","service":"settlement","amount":20590,"state":"success","reason":null,"partnerRef":"UTR123","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Settlement payout completed."}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        assertTrue(vm.lastNavEvent.value is SettlementNavEvent.OpenPayoutConfirm)
        vm.consumeNavEvent()

        vm.submitPayout()
        assertEquals(SettlementNavEvent.OpenReceipt("txn-1"), vm.lastNavEvent.value)
        assertEquals("", vm.state.value.amountInput)
    }

    @Test
    fun payoutPendingOpensPendingAndCheckStatusResolvesToReceipt() = runTest {
        var pollCount = 0
        val host = FakeSettlementHost(
            getHandler = { path ->
                when {
                    path == "/app/settlement/v1/accounts" -> ok(accountsJson)
                    path == "/app/transactions/v1/transactions/txn-p" -> {
                        pollCount += 1
                        if (pollCount < 7) {
                            ok(
                                """{"id":"txn-p","service":"settlement","amount":20590,"state":"pending","reason":null,"partnerRef":"UTR-P","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":null,"reversedAt":null,"message":"Still processing"}""",
                            )
                        } else {
                            ok(
                                """{"id":"txn-p","service":"settlement","amount":20590,"state":"success","reason":null,"partnerRef":"UTR-P","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:05Z","completedAt":"2026-12-12T10:00:05Z","reversedAt":null,"message":"Done"}""",
                            )
                        }
                    }
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> ok(
                        """{"id":"txn-p","service":"settlement","amount":20590,"state":"pending","reason":null,"partnerRef":"UTR-P","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":null,"reversedAt":null,"message":"Bank processing"}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        vm.consumeNavEvent()

        vm.submitPayout()
        assertEquals(SettlementNavEvent.OpenPending, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.pending)

        vm.checkPendingStatusById("txn-p")
        assertNull(vm.state.value.pending)
        assertEquals(SettlementNavEvent.OpenReceipt("txn-p"), vm.lastNavEvent.value)
    }

    @Test
    fun payoutFailedShowsBackendMessageVerbatim() = runTest {
        val host = FakeSettlementHost(
            getHandler = { ok(accountsJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> ok(
                        """{"id":"txn-f","service":"settlement","amount":20590,"state":"failed","reason":{"code":"PARTNER_DECLINED"},"partnerRef":null,"createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":null,"reversedAt":null,"message":"Beneficiary bank declined the payout."}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        vm.submitPayout()

        val dialog = vm.state.value.outcomeDialog
        assertNotNull(dialog)
        assertEquals("Beneficiary bank declined the payout.", dialog!!.message)
    }

    @Test
    fun payoutCancelKeepsInputs() = runTest {
        val host = FakeSettlementHost(
            getHandler = { ok(accountsJson) },
            postHandler = { _, _, _ ->
                ok("""{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""")
            },
            tpinHandler = { null },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        vm.submitPayout()

        assertEquals("200", vm.state.value.amountInput)
        assertNotNull(vm.state.value.payoutQuote)
        assertNull(vm.state.value.outcomeDialog)
    }

    @Test
    fun payoutSessionExpiredNotifiesNavigator() = runTest {
        val host = FakeSettlementHost(
            getHandler = { ok(accountsJson) },
            postHandler = { path, _, _ ->
                if (path == "/app/settlement/v1/quote") {
                    ok("""{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""")
                } else {
                    err(401, "SESSION_EXPIRED", "Session expired")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        vm.submitPayout()
        assertEquals(1, host.sessionExpiredCalls)
    }

    @Test
    fun pendingRecordOfferedOnStartAndResumes() = runTest {
        val store = PendingMoneyStore.inMemory()
        var resolveNow = false
        val host = FakeSettlementHost(
            pendingStore = store,
            getHandler = { ok(accountsJson) },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> if (!resolveNow) {
                        err(500, "OUTCOME_UNKNOWN", "Outcome unknown")
                    } else {
                        ok("""{"id":"txn-resumed","service":"settlement","amount":20590,"state":"success","reason":null,"partnerRef":"UTR99","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Done"}""")
                    }
                    else -> ok("{}")
                }
            },
        )
        val firstVm = SettlementViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("settlement") })
        firstVm.loadAccounts()
        firstVm.updateAmount("200")
        assertTrue(firstVm.requestPayoutQuote())
        firstVm.submitPayout()

        resolveNow = true
        val resumedVm = SettlementViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("settlement") })
        resumedVm.checkStoredPendingRecords()
        assertNotNull(resumedVm.state.value.availablePendingRecord)

        resumedVm.resumePending()
        assertEquals(SettlementNavEvent.OpenReceipt("txn-resumed"), resumedVm.lastNavEvent.value)
        assertNull(resumedVm.state.value.availablePendingRecord)
    }

    @Test
    fun addAccountValidationAndVerifyFlow() = runTest {
        val host = FakeSettlementHost(
            getHandler = { path ->
                if (path == "/app/settlement/v1/ifsc/HDFC0000240") {
                    ok("""{"ifsc":"HDFC0000240","bank":"HDFC Bank","branch":"CP"}""")
                } else if (path == "/app/transactions/v1/transactions/txn-v") {
                    ok("""{"id":"txn-v","service":"settlement","amount":336,"state":"success","reason":null,"partnerRef":"PENNY1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Verified","settlementReceipt":{"amount":100,"fee":200,"gst":36,"total":336,"kind":"verify","accountNumber":"50100012344321","ifsc":"HDFC0000240","bankName":"HDFC Bank","holderName":"DEMO","bankRef":"PENNY1","verifiedName":"DEMO AGENT","verificationRef":"ver-123","completedAt":"2026-12-12T10:00:01Z"}}""")
                } else {
                    ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-v","amount":100,"fee":200,"gst":36,"total":336,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> ok(
                        """{"id":"txn-v","service":"settlement","amount":336,"state":"success","reason":null,"partnerRef":"PENNY1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Verified"}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.updateIfsc("HDFC0000240")
        vm.lookupIfsc()
        vm.updateAccountNumber("50100012344321")
        vm.updateConfirmAccountNumber("50100012344329")
        assertFalse(vm.proceedToVerifyQuote())
        assertEquals("The account numbers do not match.", vm.state.value.addFieldErrors.confirmAccountNumber)

        vm.updateConfirmAccountNumber("50100012344321")
        assertTrue(vm.proceedToVerifyQuote())
        assertEquals(1, vm.state.value.addStep)

        vm.submitVerifyAccount()
        assertEquals(2, vm.state.value.addStep)
        assertEquals("DEMO AGENT", vm.state.value.verifiedName)
        assertEquals("ver-123", vm.state.value.verificationRef)
    }

    @Test
    fun quickAddMismatchPromptsOtpThenVerifiesAndAddsAccount() = runTest {
        val host = FakeSettlementHost(
            getHandler = { path ->
                when (path) {
                    "/app/settlement/v1/ifsc/HDFC0000240" ->
                        ok("""{"ifsc":"HDFC0000240","bank":"HDFC Bank","branch":"CP"}""")
                    "/app/transactions/v1/transactions/txn-v" ->
                        ok("""{"id":"txn-v","service":"settlement","amount":336,"state":"success","reason":null,"partnerRef":"PENNY1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Verified","settlementReceipt":{"amount":100,"fee":200,"gst":36,"total":336,"kind":"verify","accountNumber":"ABC1234567","ifsc":"HDFC0000240","bankName":"HDFC Bank","holderName":"DEMO","bankRef":"PENNY1","verifiedName":"DEMO AGENT","verificationRef":"ver-123","completedAt":"2026-12-12T10:00:01Z"}}""")
                    else -> ok("{}")
                }
            },
            postHandler = { path, body, _ ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-v","amount":100,"fee":200,"gst":36,"total":336,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    "/app/transactions/v1/transactions" -> ok(
                        """{"id":"txn-v","service":"settlement","amount":336,"state":"success","reason":null,"partnerRef":"PENNY1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Verified"}""",
                    )
                    "/app/settlement/v1/accounts" -> when {
                        body.contains(""""code":"999999"""") ->
                            err(409, "OTP_INVALID", "Incorrect OTP. 2 attempts left.")
                        body.contains(""""code":"123456"""") -> RawHttpResponse(
                            201,
                            """{"id":"acc-new","bankName":"HDFC Bank","ifsc":"HDFC0000240","accountMasked":"XXXXXX4567","holderName":"Other Name","status":"active","addedAt":"2026-12-12T10:01:00Z","payoutAllowedAt":"2026-12-13T10:01:00Z","deletedAt":null,"accountNumber":"ABC1234567","otpFlag":1}""".toByteArray(),
                            null,
                            "req-201",
                            5,
                        )
                        body.contains(""""sendOtp":true""") -> RawHttpResponse(
                            202,
                            """{"otpFlag":1,"mobileMasked":"******3210","message":"Enter the OTP sent to your mobile.","otpSent":true,"challengeId":"11111111-1111-4111-8111-111111111111","expiresIn":300,"resendIn":30,"sendsLeft":2}""".toByteArray(),
                            null,
                            "req-202b",
                            5,
                        )
                        else -> RawHttpResponse(
                            202,
                            """{"otpFlag":1,"mobileMasked":"******3210","message":"Name did not match bank records. Send SMS OTP?","otpSent":false}""".toByteArray(),
                            null,
                            "req-202a",
                            5,
                        )
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.updateIfsc("HDFC0000240")
        vm.lookupIfsc()
        vm.updateAccountNumber("abc1234567")
        vm.updateConfirmAccountNumber("ABC1234567")
        assertEquals("ABC1234567", vm.state.value.accountNumberInput)
        assertTrue(vm.proceedToVerifyQuote())
        vm.submitVerifyAccount()

        // Requires holder name
        assertFalse(vm.confirmAddAccount())
        assertNotNull(vm.state.value.addFieldErrors.holderName)

        vm.updateHolderName("Other Name")
        assertFalse(vm.confirmAddAccount())
        val prompt1 = vm.state.value.otpPrompt
        assertNotNull(prompt1)
        assertFalse(prompt1!!.otpSent)
        assertEquals("******3210", prompt1.mobileMasked)

        // Confirm SMS send
        assertFalse(vm.sendQuickAddOtp())
        val prompt2 = vm.state.value.otpPrompt
        assertNotNull(prompt2)
        assertTrue(prompt2!!.otpSent)
        assertEquals("11111111-1111-4111-8111-111111111111", prompt2.challengeId)
        assertEquals(300L, prompt2.expiresRemainingSeconds)
        assertEquals(30L, prompt2.resendRemainingSeconds)
        assertEquals(2, prompt2.sendsLeft)

        // Wrong OTP -> attemptsLeft & error under OTP field
        vm.updateOtpCode("999999")
        assertFalse(vm.verifyQuickAddOtp())
        assertEquals(2, vm.state.value.otpPrompt?.attemptsLeft)
        assertNotNull(vm.state.value.addFieldErrors.otpCode)

        // Valid OTP -> adds account & closes
        vm.updateOtpCode("123456")
        assertTrue(vm.verifyQuickAddOtp())
        assertEquals(SettlementNavEvent.CloseAddAccount, vm.lastNavEvent.value)
        assertTrue(vm.state.value.activeAccounts.any { it.id == "acc-new" })
    }

    @Test
    fun manualAddUploadsChequeRequiresTpinCreatesPendingAndCountsTowardLimit() = runTest {
        var uploadedBytesCount = 0
        val host = FakeSettlementHost(
            getHandler = { ok("""{"items":[],"limits":{"minPaise":10000,"impsMaxPaise":20000000,"neftMaxPaise":50000000,"dailyMaxPaise":100000000,"dailyUsedPaise":0,"maxAccounts":1,"payoutWaitHours":24}}""") },
            uploadHandler = { path, bytes, _ ->
                assertEquals("/app/settlement/v1/slips", path)
                uploadedBytesCount = bytes.size
                ok("""{"slipId":"22222222-2222-4222-8222-222222222222"}""")
            },
            postHandler = { path, body, _ ->
                assertEquals("/app/settlement/v1/accounts/manual", path)
                assertTrue(body.contains(""""tpin":"123456""""))
                assertTrue(body.contains(""""slipId":"22222222-2222-4222-8222-222222222222""""))
                RawHttpResponse(
                    201,
                    """{"id":"acc-man","bankName":"SBI","ifsc":"SBIN0000123","accountMasked":"XXXXXX6789","holderName":"Manual User","status":"pending","remarks":null,"addedAt":"2026-12-12T10:00:00Z","payoutAllowedAt":null,"deletedAt":null,"accountNumber":"123456789"}""".toByteArray(),
                    null,
                    "req-man",
                    5,
                )
            },
        )
        val vm = SettlementViewModel(host)
        vm.loadAccounts()
        vm.selectAddMode(AddAccountMode.MANUAL)
        vm.updateBankName("SBI")
        vm.updateIfsc("SBIN0000123")
        vm.updateAccountNumber("123456789")
        vm.updateConfirmAccountNumber("123456789")
        vm.updateHolderName("Manual User")
        vm.setManualSlip(byteArrayOf(1, 2, 3), "image/png", "cheque.png")

        assertTrue(vm.submitManualAccount())
        assertEquals(3, uploadedBytesCount)
        assertEquals(1, vm.state.value.pendingAccounts.size)
        assertTrue(vm.state.value.atAccountLimit)
        assertEquals(SettlementTab.ACCOUNTS, vm.state.value.tab)
        assertEquals(SettlementNavEvent.CloseAddAccount, vm.lastNavEvent.value)
    }

    @Test
    fun bankDirectoryCascadePopulatesIfscAndBankName() = runTest {
        val host = FakeSettlementHost(
            getHandler = { path ->
                when (path) {
                    "/app/settlement/v1/banks" -> ok("""{"items":[{"id":"HDFC","name":"HDFC Bank"}]}""")
                    "/app/settlement/v1/banks/HDFC/states" -> ok("""{"items":[{"id":"DL","name":"Delhi"}]}""")
                    "/app/settlement/v1/banks/HDFC/states/DL/districts" -> ok("""{"items":[{"id":"ND","name":"New Delhi"}]}""")
                    "/app/settlement/v1/banks/HDFC/states/DL/districts/ND/branches" -> ok("""{"items":[{"id":"CP","name":"Connaught Place","ifsc":"HDFC0000240"}]}""")
                    "/app/settlement/v1/ifsc/HDFC0000240" -> ok("""{"ifsc":"HDFC0000240","bank":"HDFC Bank","branch":"Connaught Place"}""")
                    else -> ok("{}")
                }
            },
        )
        val vm = SettlementViewModel(host)
        vm.openBankDirectory()
        assertEquals(1, vm.state.value.directoryBanks.size)
        vm.selectDirectoryBank(vm.state.value.directoryBanks.first())
        assertEquals(1, vm.state.value.directoryStates.size)
        vm.selectDirectoryState(vm.state.value.directoryStates.first())
        assertEquals(1, vm.state.value.directoryDistricts.size)
        vm.selectDirectoryDistrict(vm.state.value.directoryDistricts.first())
        assertEquals(1, vm.state.value.directoryBranches.size)
        vm.selectDirectoryBranch(vm.state.value.directoryBranches.first())

        assertFalse(vm.state.value.directoryOpen)
        assertEquals("HDFC0000240", vm.state.value.ifscInput)
        assertEquals("HDFC Bank", vm.state.value.bankNameInput)
        assertEquals("Connaught Place", vm.state.value.ifscBank?.branch)
    }

    @Test
    fun todayRequestsTheIstDayJustAfterIstMidnight() = runTest {
        val paths = mutableListOf<String>()
        val host = FakeSettlementHost(
            getHandler = { path ->
                paths.add(path)
                ok("""{"items":[],"nextCursor":null}""")
            },
        )
        // 18:45 UTC on 28 Dec is 00:15 on 29 Dec in India.
        val vm = SettlementViewModel(host, clock = { Instant.parse("2026-12-28T18:45:00Z").toEpochMilli() })
        vm.loadTodayTransactions()

        assertEquals(
            listOf("/app/transactions/v1/transactions?from=2026-12-29&to=2026-12-29&service=settlement"),
            paths,
        )
    }

    @Test
    fun resumeAsksFreshTpinAndReusesKeyAndBodyAndCancelKeepsRecord() = runTest {
        var nextTpin: String? = "111111"
        var prompts = 0
        val bodies = mutableListOf<String>()
        val keys = mutableListOf<String?>()
        val host = FakeSettlementHost(
            tpinHandler = {
                prompts++
                nextTpin
            },
            getHandler = { ok(accountsJson) },
            postHandler = { path, body, key ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(
                        """{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}""",
                    )
                    else -> {
                        bodies.add(body)
                        keys.add(key)
                        err(500, "OUTCOME_UNKNOWN", "Outcome unknown")
                    }
                }
            },
        )
        val records = { host.money.pendingRecords("settlement") }
        val firstVm = SettlementViewModel(host, pendingRecordsProvider = records)
        firstVm.loadAccounts()
        firstVm.updateAmount("200")
        assertTrue(firstVm.requestPayoutQuote())
        firstVm.submitPayout()

        val resumedVm = SettlementViewModel(host, pendingRecordsProvider = records)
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
        assertEquals(2, bodies.size)
        assertEquals(bodies[0].replace("111111", "222222"), bodies[1])
        assertEquals(keys[0], keys[1])

        // The same view model, with the payment still pending, asks again.
        nextTpin = "333333"
        resumedVm.resumePending()
        assertEquals(4, prompts)
        assertEquals(bodies[0].replace("111111", "333333"), bodies[2])
        assertEquals(keys[0], keys[2])
    }

    private val quoteJson =
        """{"quoteRef":"sq-1","amount":20000,"fee":500,"gst":90,"total":20590,"expiresAt":"2099-01-01T00:00:00Z"}"""

    private fun txnJson(state: String, extra: String = "") =
        """{"id":"txn-p","service":"settlement","amount":20590,"state":"$state","reason":null,"partnerRef":"UTR-P","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:01Z","completedAt":null,"reversedAt":null,"message":"m"$extra}"""

    private fun pendingHost(
        writes: MutableList<Pair<String, String?>>,
        status: () -> String = { "pending" },
        reply: () -> RawHttpResponse = { err(500, "OUTCOME_UNKNOWN", "Outcome unknown") },
    ) = FakeSettlementHost(
        getHandler = { path ->
            when (path) {
                "/app/settlement/v1/accounts" -> ok(accountsJson)
                "/app/settlement/v1/ifsc/SBIN0001234" -> ok("""{"ifsc":"SBIN0001234","bank":"B","branch":"CP"}""")
                else -> ok(txnJson(status()))
            }
        },
        postHandler = { path, body, key ->
            when (path) {
                "/app/settlement/v1/quote" -> ok(quoteJson)
                "/app/transactions/v1/transactions" -> {
                    writes.add(body to key)
                    reply()
                }
                else -> ok("{}")
            }
        },
    )

    @Test
    fun payoutPendingThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val vm = SettlementViewModel(pendingHost(writes))
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        vm.submitPayout()
        vm.submitPayout()

        assertEquals(1, writes.size)
        assertEquals("", vm.state.value.amountInput)
        assertNull(vm.state.value.payoutQuote)
    }

    @Test
    fun verifyPendingThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val host = pendingHost(writes)
        val vm = SettlementViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("settlement") })
        vm.proceedToVerify()
        vm.submitVerifyAccount()
        vm.submitVerifyAccount()

        assertEquals(1, writes.size)
        assertNull(vm.state.value.verifyQuote)
        assertEquals("", vm.state.value.accountNumberInput)
        assertEquals(writes[0].second, vm.state.value.pending?.record?.idempotencyKey)
    }

    private suspend fun SettlementViewModel.proceedToVerify() {
        updateIfsc("SBIN0001234")
        lookupIfsc()
        updateAccountNumber("123456789012")
        updateConfirmAccountNumber("123456789012")
        proceedToVerifyQuote()
    }

    @Test
    fun twoPendingPayoutsResumeWithTheirOwnBodyAndKey() = runTest {
        val writes = mutableListOf<Pair<String, String?>>()
        val host = pendingHost(writes)
        val records = { host.money.pendingRecords("settlement") }
        val vm = SettlementViewModel(host, pendingRecordsProvider = records)
        vm.loadAccounts()
        for (amount in listOf("200", "300")) {
            vm.updateAmount(amount)
            assertTrue(vm.requestPayoutQuote())
            vm.submitPayout()
        }
        // The pending screen holds the record just saved, not the banner's first one.
        assertEquals(writes[1].second, vm.state.value.pending?.record?.idempotencyKey)

        val saved = records()
        val resumed = SettlementViewModel(host, pendingRecordsProvider = records)
        resumed.resumePending(saved[1])
        resumed.resumePending(saved[0])

        assertEquals(writes[1], writes[2])
        assertEquals(writes[0], writes[3])
    }

    @Test
    fun pendingRecordIsClearedOnlyByAFinalStatusCheck() = runTest {
        var status = "pending"
        val writes = mutableListOf<Pair<String, String?>>()
        val host = pendingHost(writes, status = { status }, reply = { ok(txnJson("pending")) })
        val records = { host.money.pendingRecords("settlement") }
        val vm = SettlementViewModel(host, pendingRecordsProvider = records)
        vm.loadAccounts()
        vm.updateAmount("200")
        assertTrue(vm.requestPayoutQuote())
        vm.submitPayout()

        assertFalse(vm.checkPendingStatusById("txn-p"))
        assertEquals(1, records().size)

        status = "failed"
        assertTrue(vm.checkPendingStatusById("txn-p"))
        assertEquals(0, records().size)
        assertNull(vm.state.value.availablePendingRecord)
    }

    @Test
    fun resumedVerificationOpensTheNameStepWithTheSavedAccount() = runTest {
        var resolved = false
        val writes = mutableListOf<Pair<String, String?>>()
        val receipt = ""","settlementReceipt":{"amount":300,"fee":300,"gst":0,"total":300,"kind":"verify","accountNumber":"123456789012","ifsc":"SBIN0001234","bankName":"B","holderName":"A","bankRef":"br-1","verifiedName":"RAVI","verificationRef":"vref-1","completedAt":"2026-12-12T10:00:01Z"}"""
        val host = FakeSettlementHost(
            getHandler = { path -> if ("/ifsc/" in path) ok("""{"ifsc":"SBIN0001234","bank":"B","branch":"CP"}""") else ok(txnJson("success", receipt)) },
            postHandler = { path, body, key ->
                when (path) {
                    "/app/settlement/v1/quote" -> ok(quoteJson)
                    else -> {
                        writes.add(body to key)
                        if (resolved) ok(txnJson("success")) else err(500, "OUTCOME_UNKNOWN", "Outcome unknown")
                    }
                }
            },
        )
        val records = { host.money.pendingRecords("settlement") }
        val first = SettlementViewModel(host, pendingRecordsProvider = records)
        first.proceedToVerify()
        first.submitVerifyAccount()

        resolved = true
        val resumed = SettlementViewModel(host, pendingRecordsProvider = records)
        resumed.checkStoredPendingRecords()
        resumed.resumePending()

        assertEquals(SettlementNavEvent.OpenVerified, resumed.lastNavEvent.value)
        assertEquals(2, resumed.state.value.addStep)
        assertEquals("123456789012", resumed.state.value.accountNumberInput)
        assertEquals("SBIN0001234", resumed.state.value.ifscInput)
    }
}
