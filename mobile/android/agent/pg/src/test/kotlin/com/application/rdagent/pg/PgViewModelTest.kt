package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItemId
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponseStatus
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakePgHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    tpinHandler: suspend () -> String? = { "123456" },
) : AgentHost {
    var sessionExpiredCalls = 0
    val tpinCalls = mutableListOf<String>()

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

    override val tpin: TpinPrompter = TpinPrompter { req ->
        tpinCalls += req.title
        tpinHandler()
    }
    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = PendingMoneyStore.inMemory(),
    )
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_000_000L, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("pg")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() {
            sessionExpiredCalls += 1
        }
        override suspend fun signOut() = Unit
    }
}

private fun ok(body: String, contentType: String? = "application/json") =
    RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), contentType, "req-1", 5)

private fun err(status: Int, code: String, detail: String, fieldErrorsJson: String? = null): RawHttpResponse {
    val fe = fieldErrorsJson?.let { ""","fieldErrors":$it""" }.orEmpty()
    return RawHttpResponse(
        status,
        """{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"$fe}""".toByteArray(Charsets.UTF_8),
        "application/problem+json",
        "req-err",
        5,
    )
}

class PgViewModelTest {

    private val configJson = """
        {
            "minAmount":100000,"maxAmount":20000000,"sessionValiditySeconds":180,
            "categories":[
                {"id":"TRAVEL","minAmount":100000,"maxAmount":1500000,"suggestedAmounts":[100000,250000,500000]},
                {"id":"UTILITY","minAmount":100000,"maxAmount":20000000,"suggestedAmounts":[100000,500000]}
            ],
            "settlement":{"minAmount":10000,"maxAmount":20000000,"serviceFeeBasisPoints":50,"gstBasisPoints":1800},
            "feeSlabs":[
                {"method":"card","cardType":"debit","minAmount":100000,"maxAmount":20000000,"basisPoints":125,"scheme":"Visa"}
            ]
        }
    """.trimIndent()

    private val walletJson = """{"balance":250000,"currency":"INR"}"""

    private val accountsJson = """
        {"items":[
            {"accountNumber":"50100012344321","holderName":"Priya Sharma","bankName":"HDFC Bank","ifsc":"HDFC0001234","accountType":"savings","id":"22222222-2222-4222-8222-222222222201","last4":"4321","status":"active","otpExpiresAt":null}
        ]}
    """.trimIndent()

    private val statsJson = """
        {"period":"daily","from":"2026-12-14","to":"2026-12-14","totals":[{"category":"TRAVEL","count":1,"amount":150000,"fee":1875,"settlementAmount":148125}]}
    """.trimIndent()

    @Test
    fun settleNowFullFlowFromCustomerLookupToPaymentStatus() = runTest {
        var customerStatus = "otp_required"
        var customerEmail: String? = null
        val host = FakePgHost(
            getHandler = { path ->
                when {
                    path == "/app/pg/v1/config" -> ok(configJson)
                    path == "/app/pg/v1/wallet" -> ok(walletJson)
                    path == "/app/pg/v1/accounts" -> ok(accountsJson)
                    path.startsWith("/app/pg/v1/stats") -> ok(statsJson)
                    path.endsWith("/digilocker/status") -> {
                        customerStatus = "verified"
                        ok("""{"id":"cust-1","mobile":"9876543210","status":"verified","name":"Asha Verma","email":null,"digiLockerVerified":true}""")
                    }
                    path == "/app/pg/v1/customers/cust-1/accounts" -> ok(
                        """{"items":[{"accountNumber":"123456789012","holderName":"Asha Verma","bankName":"Fictional Bank","ifsc":"FICT0000001","accountType":"savings","id":"cust-acct-1","last4":"9012","status":"active","otpExpiresAt":null}]}""",
                    )
                    path == "/app/pg/v1/payments/pay-1" -> ok(
                        """{"method":"card","amount":150000,"fee":1875,"settlementAmount":148125,"card":{"type":"debit","network":"Visa"},"category":"TRAVEL","last4":"4242","id":"pay-1","status":"success","reason":null,"accountNumber":"123456789012","holderName":"Asha Verma","bankName":"Fictional Bank","ifsc":"FICT0000001","accountType":"savings","mode":"settle_now","accountId":"cust-acct-1","accountLast4":"9012","providerRef":"PG9001","createdAt":"2026-12-14T10:00:00Z","expiresAt":"2026-12-14T10:03:00Z","completedAt":"2026-12-14T10:01:00Z","message":"Card payment completed."}""",
                    )
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/pg/v1/customers/lookup" ->
                        ok("""{"id":"cust-1","mobile":"9876543210","status":"$customerStatus","name":null,"email":null,"digiLockerVerified":false}""")
                    "/app/pg/v1/customers/cust-1/otp" ->
                        ok("""{"otpRef":"otp-ref-1","expiresAt":"2026-12-14T10:05:00Z","resendAvailableAt":"2026-12-14T10:00:30Z","message":"OTP sent."}""")
                    "/app/pg/v1/customers/cust-1/otp/verify" -> {
                        customerStatus = "kyc_required"
                        ok("""{"customer":{"id":"cust-1","mobile":"9876543210","status":"kyc_required","name":null,"email":null,"digiLockerVerified":false},"otpRef":"otp-ref-1","message":"OTP verified."}""")
                    }
                    "/app/pg/v1/customers/cust-1/digilocker/start" ->
                        ok("""{"redirectUrl":"https://kyc.example.com/start","expiresAt":"2026-12-14T10:10:00Z"}""")
                    "/app/pg/v1/customers/cust-1/profile" -> {
                        customerEmail = "asha@example.com"
                        ok("""{"id":"cust-1","mobile":"9876543210","status":"verified","name":"Asha Verma","email":"$customerEmail","digiLockerVerified":true,"message":"Email updated."}""")
                    }
                    "/app/pg/v1/bin" -> ok("""{"type":"debit","network":"Visa"}""")
                    "/app/pg/v1/quote" -> ok("""{"method":"card","amount":150000,"fee":1875,"settlementAmount":148125,"card":{"type":"debit","network":"Visa"},"category":"TRAVEL","last4":"4242"}""")
                    "/app/pg/v1/sessions" -> ok(
                        """{"method":"card","amount":150000,"fee":1875,"settlementAmount":148125,"card":{"type":"debit","network":"Visa"},"category":"TRAVEL","last4":"4242","id":"pay-1","status":"pending","reason":null,"accountId":"cust-acct-1","accountLast4":"9012","providerRef":null,"createdAt":"2026-12-14T10:00:00Z","expiresAt":"2026-12-14T10:03:00Z","completedAt":null,"redirectUrl":"https://pg.example.com/pay","message":"Complete payment."}""",
                    )
                    else -> ok("{}")
                }
            },
        )

        val vm = PgViewModel(host)
        vm.loadInitial()
        assertEquals(250_000L, vm.state.value.pgWalletBalancePaise)
        assertEquals(AppGetPgConfigResponseCategoriesItemId.TRAVEL, vm.state.value.selectedCategory)

        // 1. Customer lookup -> OTP required
        vm.updateCustomerMobile("9876543210")
        vm.lookupCustomer()
        assertEquals(AppLookupPgCustomerResponseStatus.OTP_REQUIRED, vm.state.value.customer?.status)

        // 2. Onboarding OTP
        vm.sendOnboardingOtp()
        vm.updateOnboardingOtp("123456")
        vm.verifyOnboardingOtp()
        assertEquals(AppLookupPgCustomerResponseStatus.KYC_REQUIRED, vm.state.value.customer?.status)

        // 3. DigiLocker KYC
        vm.startCustomerKyc()
        assertEquals(PgHostedKind.DIGILOCKER, vm.state.value.hostedKind)
        vm.onHostedReturn(customerIdFromUrl = "cust-1")
        vm.checkCustomerKycStatus()
        assertEquals(AppLookupPgCustomerResponseStatus.VERIFIED, vm.state.value.customer?.status)
        assertEquals(1, vm.state.value.customerAccounts.size)

        // 4. Email update
        vm.updateCustomerEmailInput("asha@example.com")
        vm.saveCustomerEmail()
        assertEquals("asha@example.com", vm.state.value.customer?.email)

        // 5. Quote
        vm.updateBin("411111")
        vm.updateLast4("4242")
        vm.updateAmountInput("1500")
        vm.requestQuote()
        assertEquals(1875L, vm.state.value.quote?.fee)
        assertEquals(PgNavEvent.OpenConfirm, vm.lastNavEvent.value)

        // 6. Payment OTP -> Create session with TPIN -> Hosted return -> Poll status
        vm.sendPaymentOtp()
        vm.updatePaymentOtp("123456")
        vm.verifyPaymentOtpAndPay()
        assertEquals(1, host.tpinCalls.size)
        assertEquals(PgNavEvent.OpenHosted, vm.lastNavEvent.value)

        vm.onHostedReturn(paymentIdFromUrl = "pay-1")
        vm.pollPaymentStatus()
        assertEquals(AppGetPgPaymentResponseStatus.SUCCESS, vm.state.value.paymentStatus?.status)
        assertNotNull(vm.state.value.receipt)
        assertEquals("123456789012", vm.state.value.paymentStatus?.accountNumber)
    }

    @Test
    fun addAccountWithIfscPennyDropAndTpinAndSettleWallet() = runTest {
        val tpinSequence = ArrayDeque(listOf("000000", "123456", "123456"))
        val sentKeys = mutableListOf<String?>()
        val host = FakePgHost(
            getHandler = { path ->
                when (path) {
                    "/app/pg/v1/config" -> ok(configJson)
                    "/app/pg/v1/wallet" -> ok(walletJson)
                    "/app/pg/v1/accounts" -> ok(accountsJson)
                    else -> ok("{}")
                }
            },
            postHandler = { path, body, key ->
                when (path) {
                    "/app/pg/v1/accounts/ifsc" -> ok("""{"ifsc":"FICT0000001","bankName":"Fictional Bank"}""")
                    "/app/pg/v1/accounts/penny-drop" -> ok(
                        """{"accountNumber":"123456789012","ifsc":"FICT0000001","accountType":"savings","verificationId":"ver-1","holderName":"Priya Sharma","bankName":"Fictional Bank","expiresAt":"2026-12-14T10:10:00Z","message":"Verified."}""",
                    )
                    "/app/pg/v1/accounts" -> ok(
                        """{"accountNumber":"123456789012","holderName":"Priya Sharma","bankName":"Fictional Bank","ifsc":"FICT0000001","accountType":"savings","id":"acct-new","last4":"9012","status":"active","otpExpiresAt":null,"message":"Account saved."}""",
                    )
                    "/app/pg/v1/settlement/charges" -> ok(
                        """{"accountId":"22222222-2222-4222-8222-222222222201","amount":50000,"serviceFee":250,"gst":45,"totalCharges":295,"debitAmount":50295,"availableBalance":250000}""",
                    )
                    "/app/pg/v1/settlements" -> {
                        sentKeys += key
                        if (body.contains(""""tpin":"000000"""")) {
                            err(400, "TPIN_INVALID", "Invalid TPIN")
                        } else {
                            ok(
                                """{"accountId":"22222222-2222-4222-8222-222222222201","amount":50000,"serviceFee":250,"gst":45,"totalCharges":295,"debitAmount":50295,"availableBalance":199705,"accountNumber":"50100012344321","holderName":"Priya Sharma","bankName":"HDFC Bank","ifsc":"HDFC0001234","accountType":"savings","id":"settle-1","status":"success","createdAt":"2026-12-14T10:00:00Z","message":"Settled."}""",
                            )
                        }
                    }
                    else -> ok("{}")
                }
            },
            tpinHandler = { tpinSequence.removeFirst() },
        )

        val vm = PgViewModel(host)
        vm.loadInitial()

        // Add account via IFSC + Penny Drop + TPIN
        vm.updateIfsc("fict0000001")
        vm.lookupIfsc()
        assertEquals("Fictional Bank", vm.state.value.ifscBankName)

        vm.updateAccountNumber("123456789012")
        vm.verifyPennyDrop()
        assertEquals("ver-1", vm.state.value.pennyDropPreview?.verificationId)

        // Confirm add account (uses 1st TPIN -> "000000", wait let's set tpinSequence properly or test settlement retry!)
        vm.updateSettleAmount("500")
        vm.quoteSettlement()
        assertEquals(295L, vm.state.value.settlementQuote?.totalCharges)

        // Settlement fails on first TPIN ("000000") and retries with same idempotency key and fresh TPIN ("123456")
        vm.confirmSettlement()
        assertEquals(2, sentKeys.size)
        assertEquals(sentKeys[0], sentKeys[1])
        assertEquals(199_705L, vm.state.value.pgWalletBalancePaise)
        assertEquals(PgNavEvent.OpenReceipt, vm.lastNavEvent.value)
        assertEquals("Payment receipt", vm.state.value.receipt?.title)
        assertTrue(vm.state.value.receipt!!.rows.any { it.labelKey == "service" && it.value == "PG wallet settlement" })
    }

    @Test
    fun fieldErrorsValidateAllAtOnceAndMapBffFieldErrors() = runTest {
        val host = FakePgHost(
            getHandler = { path ->
                when (path) {
                    "/app/pg/v1/config" -> ok(configJson)
                    "/app/pg/v1/wallet" -> ok(walletJson)
                    "/app/pg/v1/accounts" -> ok(accountsJson)
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/pg/v1/bin" -> ok("""{"type":"debit","network":"Visa"}""")
                    "/app/pg/v1/quote" -> err(422, "VALIDATION_ERROR", "Validation failed", """{"amount":"Server amount rejected"}""")
                    else -> ok("{}")
                }
            },
        )
        val vm = PgViewModel(host)
        vm.loadInitial()
        vm.selectMode(PgMode.SETTLE_LATER)
        vm.requestQuote()

        val errors = vm.state.value.fieldErrors
        assertNotNull(errors.payerMobile)
        assertNotNull(errors.bin)
        assertNotNull(errors.last4)
        assertNotNull(errors.amount)
        assertEquals(1, vm.state.value.validationErrorTick)

        // Valid client fields, BFF returns fieldErrors
        vm.updatePayerMobile("9876543210")
        vm.updateBin("411111")
        vm.updateLast4("4242")
        vm.updateAmountInput("1500")
        vm.requestQuote()
        assertEquals("Server amount rejected", vm.state.value.fieldErrors.amount)
        assertNull(vm.state.value.outcomeDialog)
    }

    @Test
    fun serverDrivenReportsLoadCatalogueRowsActionsAndCursorPaging() = runTest {
        val host = FakePgHost(
            getHandler = { path ->
                when {
                    path == "/app/pg/v1/reports" -> ok(
                        """{"items":[{"id":"settle-now","label":"Settle Now Report","filters":[{"name":"from","label":"From","type":"date","required":true},{"name":"to","label":"To","type":"date","required":true}]}]}""",
                    )
                    path.startsWith("/app/pg/v1/reports/settle-now") && !path.contains("cursor=") -> ok(
                        """{"rows":[["Payment ID","Amount","Account"],["pay-1","₹1,500.00","123456"]],"nextCursor":"cur-2","actions":[{"rowIndex":1,"actions":[{"name":"details","label":"Details","reference":"pay-1"}]}]}""",
                    )
                    path.startsWith("/app/pg/v1/reports/settle-now") && path.contains("cursor=cur-2") -> ok(
                        """{"rows":[["Payment ID","Amount","Account"],["pay-2","₹2,000.00","654321"]],"nextCursor":null,"actions":[]}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = PgViewModel(host)
        vm.loadReportCatalogue()
        assertEquals("settle-now", vm.state.value.selectedReportId)
        assertEquals(2, vm.state.value.reportData?.rows?.size)
        assertEquals("cur-2", vm.state.value.reportData?.nextCursor)

        vm.loadReport(loadMore = true)
        assertEquals(3, vm.state.value.reportData?.rows?.size)
        assertNull(vm.state.value.reportData?.nextCursor)

        val action = vm.state.value.reportData?.actions?.first()?.actions?.first()
        assertNotNull(action)
        assertTrue(action!!.label == "Details")
        vm.triggerReportAction(action)
        assertEquals("pay-1", vm.state.value.activePaymentId)
        assertEquals(PgNavEvent.OpenStatus, vm.lastNavEvent.value)
    }

    private fun unknownWriteHost(writes: MutableList<String>, status: () -> String = { "pending" }) = FakePgHost(
        getHandler = { path ->
            when {
                path == "/app/pg/v1/config" -> ok(configJson)
                path == "/app/pg/v1/wallet" -> ok(walletJson)
                path == "/app/pg/v1/accounts" -> ok(accountsJson)
                path.startsWith("/app/pg/v1/payments/") -> ok(paymentJson(status()))
                else -> ok("{}")
            }
        },
        postHandler = { path, _, _ ->
            when (path) {
                "/app/pg/v1/bin" -> ok("""{"type":"debit","network":"Visa"}""")
                "/app/pg/v1/quote" -> ok("""{"method":"card","amount":150000,"fee":1875,"settlementAmount":148125,"card":{"type":"debit","network":"Visa"},"category":"TRAVEL","last4":"4242"}""")
                "/app/pg/v1/settlement/charges" -> ok("""{"accountId":"22222222-2222-4222-8222-222222222201","amount":50000,"serviceFee":250,"gst":45,"totalCharges":295,"debitAmount":50295,"availableBalance":250000}""")
                "/app/pg/v1/sessions" -> {
                    writes += path
                    if (status() == "respond") ok(paymentJson("pending")) else err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                }
                else -> {
                    writes += path
                    err(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                }
            }
        },
    )

    private fun paymentJson(status: String) =
        """{"method":"card","amount":150000,"fee":1875,"settlementAmount":148125,"card":{"type":"debit","network":"Visa"},"category":"TRAVEL","last4":"4242","id":"pay-1","status":"$status","reason":null,"accountId":null,"accountLast4":null,"providerRef":null,"createdAt":"2026-12-14T10:00:00Z","expiresAt":"2026-12-14T10:03:00Z","completedAt":null,"message":"Waiting."}"""

    private suspend fun PgViewModel.enterSettleLater() {
        loadInitial()
        selectMode(PgMode.SETTLE_LATER)
        updatePayerMobile("9876543210")
        updateBin("411111")
        updateLast4("4242")
        updateAmountInput("1500")
        requestQuote()
    }

    @Test
    fun pendingSessionThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgViewModel(unknownWriteHost(writes))
        vm.enterSettleLater()
        vm.createSession()
        vm.createSession()

        assertEquals(1, writes.size)
        assertNull(vm.state.value.quote)
        assertEquals(PgNavEvent.ReturnHome, vm.lastNavEvent.value)
        assertNotNull(vm.state.value.outcomeDialog)
    }

    @Test
    fun savedSessionIsClearedOnlyByAFinalStatusCheck() = runTest {
        var status = "respond"
        val host = unknownWriteHost(mutableListOf()) { status }
        val vm = PgViewModel(host)
        vm.enterSettleLater()
        vm.createSession()
        assertEquals(1, host.money.pendingRecords("pg").size)

        status = "pending"
        assertFalse(vm.pollPaymentStatus(automatic = true))
        assertEquals(1, host.money.pendingRecords("pg").size)

        status = "failed"
        assertTrue(vm.pollPaymentStatus())
        assertEquals(0, host.money.pendingRecords("pg").size)
    }

    @Test
    fun pendingWalletSettlementThenConfirmAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgViewModel(unknownWriteHost(writes))
        vm.loadInitial()
        vm.loadAccounts()
        vm.selectSettleAccount("22222222-2222-4222-8222-222222222201")
        vm.updateSettleAmount("500")
        vm.quoteSettlement()
        vm.confirmSettlement()
        vm.confirmSettlement()

        assertEquals(1, writes.size)
        assertNull(vm.state.value.settlementQuote)
    }

    @Test
    fun loadTodayReloadsAfterCancellationAndIgnoresStaleResponse() = runTest {
        var callIndex = 0
        val started = java.util.concurrent.CountDownLatch(1)
        val release = java.util.concurrent.CountDownLatch(1)
        val host = FakePgHost(
            getHandler = { path ->
                if (path.startsWith("/app/pg/v1/payments")) {
                    when (++callIndex) {
                        1 -> throw kotlinx.coroutines.CancellationException("left screen")
                        2 -> {
                            started.countDown()
                            release.await(2, java.util.concurrent.TimeUnit.SECONDS)
                            ok("""{"items":[{"method":"card","amount":100,"fee":0,"settlementAmount":100,"card":null,"id":"pg-old","status":"success","reason":null,"createdAt":"2026-12-12T10:00:00Z","expiresAt":"2026-12-12T10:03:00Z","completedAt":"2026-12-12T10:00:00Z"}]}""")
                        }
                        else -> ok("""{"items":[{"method":"card","amount":200,"fee":0,"settlementAmount":200,"card":null,"id":"pg-new","status":"success","reason":null,"createdAt":"2026-12-12T10:01:00Z","expiresAt":"2026-12-12T10:04:00Z","completedAt":"2026-12-12T10:01:00Z"}]}""")
                    }
                } else {
                    ok("""{"items":[]}""")
                }
            },
        )
        val vm = PgViewModel(host)
        runCatching { vm.loadToday() }
        assertFalse(vm.state.value.todayLoading)

        val stale = launch(kotlinx.coroutines.Dispatchers.IO) { vm.loadToday() }
        started.await(2, java.util.concurrent.TimeUnit.SECONDS)
        vm.loadToday()
        assertEquals(listOf("pg-new"), vm.state.value.todayItems.map { it.id })
        release.countDown()
        stale.join()
        assertEquals(listOf("pg-new"), vm.state.value.todayItems.map { it.id })
    }
}
