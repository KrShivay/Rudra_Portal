package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetPgReportResponse
import com.application.rdagent.common.api.generated.AppGetPgReportResponseActionsItem
import com.application.rdagent.common.api.generated.AppGetPgReportResponseActionsItemActionsItem
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponseStatus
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeTransferHost(
    private val getHandler: (String) -> RawHttpResponse = { okJson("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> okJson("{}") },
    private val multipartHandler: (String, ByteArray, String) -> RawHttpResponse = { _, _, _ -> okJson("{}") },
    tpinHandler: suspend () -> String? = { "123456" },
) : AgentHost {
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

        override suspend fun postBytes(
            pathOrUrl: String,
            bytes: ByteArray,
            contentType: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = multipartHandler(pathOrUrl, bytes, contentType)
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
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

private fun okJson(body: String, status: Int = 200) =
    RawHttpResponse(status, body.toByteArray(Charsets.UTF_8), "application/json", "req-1", 5)

private fun errJson(status: Int, code: String, detail: String, fieldErrorsJson: String? = null): RawHttpResponse {
    val fe = fieldErrorsJson?.let { ""","fieldErrors":$it""" }.orEmpty()
    return RawHttpResponse(
        status,
        """{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"$fe}""".toByteArray(Charsets.UTF_8),
        "application/problem+json",
        "req-err",
        5,
    )
}

private const val TRANSFER_CONFIG_JSON = """
{
  "imps": {"minAmount": 10000, "maxAmount": 500000, "dailyLimit": 2500000, "pennyDropFee": 500, "feeBasisPoints": 100, "gstBasisPoints": 1800},
  "intra": {"minAmount": 10000, "maxAmount": 10000000, "fixedBasisPoints": 20},
  "inter": {"minAmount": 10000, "maxAmount": 10000000, "step": 100},
  "topUp": {"minAmount": 20000, "maxAmount": 500000, "step": 10000, "sessionValiditySeconds": 180}
}
"""

private const val SENDER_FOUND_JSON = """
{
  "status": "found",
  "name": "Ramesh Kumar",
  "mobile": "9876543210",
  "profile": {
    "firstName": "Ramesh", "lastName": "Kumar", "dob": "1990-05-12", "gender": "male",
    "pincode": "110001", "stateName": "Delhi", "address1": "12 CP", "address2": null,
    "district": "New Delhi", "city": "CP", "documentType": "aadhaar", "idLast4": "4321"
  },
  "remainingDailyLimit": 2500000,
  "dailyLimit": 2500000,
  "beneficiaries": []
}
"""

class PgTransferViewModelTest {

    @Test
    fun dmpLookupOtpRequiredThenAddBeneficiaryAndTransferReceipt() = runTest {
        var viewVerified = false
        var recentCalls = 0
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2400000,"currency":"INR"}""")
                    path.startsWith("/app/pg/v1/imps/banks") -> okJson("""{"items":[{"bankName":"HDFC Bank","ifsc":"HDFC0001234"}]}""")
                    path.startsWith("/app/pg/v1/imps/transfers") -> {
                        recentCalls += 1
                        okJson("""{"items":[]}""")
                    }
                    else -> okJson("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/pg/v1/imps/senders/lookup" ->
                        okJson(if (viewVerified) SENDER_FOUND_JSON else """{"status":"otp_required"}""")
                    "/app/pg/v1/imps/otp" ->
                        okJson("""{"otpRef":"otp-ref-1","expiresAt":"2026-12-15T12:00:00Z","resendAvailableAt":"2026-12-15T11:55:00Z","message":"Sent"}""")
                    "/app/pg/v1/imps/otp/verify" -> {
                        viewVerified = true
                        okJson("""{"otpRef":"otp-ref-1","purpose":"view","message":"Verified"}""")
                    }
                    "/app/pg/v1/imps/penny-drop/quote" ->
                        okJson("""{"fee":500,"gst":90,"totalCharges":590}""")
                    "/app/pg/v1/imps/penny-drop" ->
                        okJson("""{"bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Decline","fee":500,"gst":90,"totalCharges":590,"verificationId":"ver-1","holderName":"Ramesh Kumar","expiresAt":"2026-12-15T12:00:00Z"}""")
                    "/app/pg/v1/imps/beneficiaries" ->
                        okJson("""{"bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Decline","id":"bene-1","holderName":"Ramesh Kumar","status":"active"}""", 201)
                    "/app/pg/v1/imps/quote" ->
                        okJson("""{"fee":1000,"gst":180,"totalCharges":1180,"amount":100000,"debitAmount":100000,"remainingDailyLimit":2500000}""")
                    "/app/pg/v1/imps/transfers" ->
                        okJson("""{"fee":1000,"gst":180,"totalCharges":1180,"amount":100000,"debitAmount":0,"remainingDailyLimit":2500000,"id":"tx-1","service":"SENDER_TRANSFER","mobile":"9876543210","beneficiary":{"bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Decline","id":"bene-1","holderName":"Ramesh Kumar","status":"active"},"nickname":"Decline","status":"failed","reason":"PARTNER_DECLINED","createdAt":"2026-12-15T10:00:00Z","message":"Transfer declined by bank."}""")
                    else -> okJson("{}")
                }
            },
        )
        val vm = PgImpsViewModel(host)
        vm.loadInitial(PgImpsService.SENDER_TRANSFER)
        vm.updateSenderMobile("9876543210")
        vm.lookupSender()
        assertTrue(vm.state.value.lookupState is PgImpsLookupState.OtpRequired)

        vm.sendViewOtp()
        vm.updateViewOtp("123456")
        vm.verifyViewOtp()
        assertTrue(vm.state.value.lookupState is PgImpsLookupState.Found)

        vm.toggleAddBeneficiary(true)
        vm.selectBank(vm.state.value.banks.first())
        vm.updateBeneAccountNumber("1234567801")
        vm.updateBeneNickname("Decline")
        vm.quotePennyDrop()
        vm.verifyPennyDrop()
        assertEquals("Ramesh Kumar", vm.state.value.pennyDropResult?.holderName)
        vm.confirmBeneficiary()
        val bene = (vm.state.value.lookupState as PgImpsLookupState.Found).beneficiaries.first()

        vm.selectBeneficiaryForTransfer(bene)
        vm.updateTransferAmount("1000")
        vm.setMerchantOtp(true)
        vm.quoteTransfer()
        vm.sendTransferOtp()
        vm.updateTransferOtp("654321")
        vm.verifyTransferOtp()
        vm.submitTransfer()

        val receipt = vm.state.value.receipt
        assertNotNull(receipt)
        assertEquals(ReceiptStatus.FAILED, receipt?.status)
        assertEquals("Transfer declined by bank.", receipt?.message)
        assertEquals(2, host.tpinCalls.size)
        assertTrue(recentCalls >= 2)
    }

    @Test
    fun intraFtConvertsPercentToBasisPointsAndPreservesIdempotencyOnRetry() = runTest {
        assertEquals(0L, PgTransferValidation.parsePercentToBasisPoints(""))
        assertEquals(25L, PgTransferValidation.parsePercentToBasisPoints("0.25"))
        assertEquals(10000L, PgTransferValidation.parsePercentToBasisPoints("100"))
        assertNull(PgTransferValidation.parsePercentToBasisPoints("101"))

        val seenKeys = mutableListOf<String?>()
        var failOnce = true
        var currentWalletBalance = 2500000L
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":$currentWalletBalance,"currency":"INR"}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { path, body, idempKey ->
                when (path) {
                    "/app/pg/v1/intra-ft/recipient" ->
                        okJson("""{"id":"rec-1","name":"Anil Verma","mobile":"9811111111","zone":"DL"}""")
                    "/app/pg/v1/intra-ft/quote" -> {
                        assertTrue(body.contains("\"customBasisPoints\":50"))
                        okJson("""{"recipientId":"rec-1","amount":100000,"customBasisPoints":50,"fixedBasisPoints":20,"fixedCharge":200,"customCharge":500,"finalAmount":99300,"balance":2500000}""")
                    }
                    "/app/pg/v1/intra-ft/transfers" -> {
                        seenKeys += idempKey
                        if (failOnce) {
                            failOnce = false
                            errJson(503, "SERVICE_UNAVAILABLE", "Temporary error.")
                        } else {
                            assertTrue(body.contains("\"expectedFinalAmount\":99300"))
                            currentWalletBalance = 2400700L
                            okJson("""{"recipientId":"rec-1","amount":100000,"customBasisPoints":50,"fixedBasisPoints":20,"fixedCharge":200,"customCharge":500,"finalAmount":99300,"balance":2400700,"id":"intra-1","recipient":{"id":"rec-1","name":"Anil Verma","mobile":"9811111111","zone":"DL"},"status":"success","createdAt":"2026-12-15T10:00:00Z","message":"Intra FT done."}""")
                        }
                    }
                    else -> okJson("{}")
                }
            },
        )
        val vm = PgFundTransferViewModel(host)
        vm.loadIntraInitial()
        vm.updateIntraMobile("9811111111")
        vm.lookupIntraRecipient()
        vm.updateIntraAmount("1000")
        vm.updateIntraCustomCharge("0.50")
        vm.quoteIntraTransfer()
        vm.submitIntraTransfer()
        assertNotNull(vm.intraState.value.outcomeDialog)
        vm.submitIntraTransfer()

        assertEquals(2, seenKeys.size)
        assertNotNull(seenKeys[0])
        assertEquals(seenKeys[0], seenKeys[1])
        assertEquals(99300L, vm.intraState.value.receipt?.amountPaise)
        assertEquals(2400700L, vm.intraState.value.walletBalancePaise)
    }

    @Test
    fun intraFtKeepsIdempotencyKeyAfterTimeoutAndAsksFreshTpin() = runTest {
        val seenKeys = mutableListOf<String?>()
        var timeoutOnce = true
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2500000,"currency":"INR"}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { path, _, idempKey ->
                when (path) {
                    "/app/pg/v1/intra-ft/recipient" ->
                        okJson("""{"id":"rec-1","name":"Anil Verma","mobile":"9811111111","zone":"DL"}""")
                    "/app/pg/v1/intra-ft/quote" ->
                        okJson("""{"recipientId":"rec-1","amount":100000,"customBasisPoints":0,"fixedBasisPoints":20,"fixedCharge":200,"customCharge":0,"finalAmount":99800,"balance":2500000}""")
                    "/app/pg/v1/intra-ft/transfers" -> {
                        seenKeys += idempKey
                        if (timeoutOnce) {
                            timeoutOnce = false
                            throw dev.rd.kit.core.KitError.Timeout()
                        }
                        okJson("""{"recipientId":"rec-1","amount":100000,"customBasisPoints":0,"fixedBasisPoints":20,"fixedCharge":200,"customCharge":0,"finalAmount":99800,"balance":2400200,"id":"intra-2","recipient":{"id":"rec-1","name":"Anil Verma","mobile":"9811111111","zone":"DL"},"status":"success","createdAt":"2026-12-15T10:00:00Z","message":"Intra FT done."}""")
                    }
                    else -> okJson("{}")
                }
            },
        )
        val vm = PgFundTransferViewModel(host)
        vm.loadIntraInitial()
        vm.updateIntraMobile("9811111111")
        vm.lookupIntraRecipient()
        vm.updateIntraAmount("1000")
        vm.quoteIntraTransfer()
        vm.submitIntraTransfer()

        assertEquals(2, seenKeys.size)
        assertNotNull(seenKeys[0])
        assertEquals(seenKeys[0], seenKeys[1])
        assertEquals(1, host.tpinCalls.size)
        assertNotNull(vm.intraState.value.receipt)
    }

    @Test
    fun intraFtReceiptRefreshesPostTransferBalanceAndOmitsBlankZone() = runTest {
        var walletBalance = 199500L
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":$walletBalance,"currency":"INR"}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/pg/v1/intra-ft/recipient" ->
                        okJson("""{"id":"rec-1","name":"Asha Fictional","mobile":"9999000006","zone":""}""")
                    "/app/pg/v1/intra-ft/quote" ->
                        okJson("""{"recipientId":"rec-1","amount":10000,"customBasisPoints":0,"fixedBasisPoints":20,"fixedCharge":20,"customCharge":0,"finalAmount":9980,"balance":199500}""")
                    "/app/pg/v1/intra-ft/transfers" -> {
                        walletBalance = 189520L
                        okJson("""{"recipientId":"rec-1","amount":10000,"customBasisPoints":0,"fixedBasisPoints":20,"fixedCharge":20,"customCharge":0,"finalAmount":9980,"balance":199500,"id":"intra-3","recipient":{"id":"rec-1","name":"Asha Fictional","mobile":"9999000006","zone":""},"status":"success","createdAt":"2026-12-16T10:00:00Z","message":"Intra FT done."}""")
                    }
                    else -> okJson("{}")
                }
            },
        )
        val vm = PgFundTransferViewModel(host)
        vm.loadIntraInitial()
        vm.updateIntraMobile("9999000006")
        vm.lookupIntraRecipient()
        vm.updateIntraAmount("100")
        vm.quoteIntraTransfer()
        vm.submitIntraTransfer()

        val receipt = vm.intraState.value.receipt!!
        assertEquals(189520L, vm.intraState.value.walletBalancePaise)
        assertEquals("₹1,895.20", receipt.rows.first { it.labelKey == "balance" }.value)
        assertNull(receipt.rows.firstOrNull { it.labelKey == "zone" })
    }

    @Test
    fun interFtPullFromReportRowUsesOriginalTransferAndCounterparty() = runTest {
        var submittedBody = ""
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2500000,"currency":"INR"}""")
                    path.startsWith("/app/pg/v1/inter-ft/agents") -> okJson("""{"items":[{"id":"cp-1","name":"Sub Agent","mobile":"9822222222","zone":"DL","balance":500000,"relationship":"sub_agent"}]}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { path, body, _ ->
                if (path == "/app/pg/v1/inter-ft/transfers") {
                    submittedBody = body
                    okJson("""{"id":"inter-2","counterparty":{"id":"cp-1","name":"Sub Agent","mobile":"9822222222","zone":"DL"},"amount":20000,"mode":"pull","originalTransferId":"orig-push-1","remaining":10000,"status":"success","createdAt":"2026-12-15T10:00:00Z","message":"Pulled."}""")
                } else okJson("{}")
            },
        )
        val pgVm = PgViewModel(host)
        pgVm.triggerReportAction(
            AppGetPgReportResponseActionsItemActionsItem("pull", "Pull funds", "orig-push-1"),
        )
        // Verify report action with row data in PgViewModel
        val ftVm = PgFundTransferViewModel(host)
        ftVm.loadInterInitial(
            PgInterPullPrefill(
                originalTransferId = "orig-push-1",
                counterpartyId = "cp-1",
                counterpartyName = "Sub Agent",
                remainingPaise = 30_000L,
            ),
        )
        assertEquals(PgInterMode.PULL, ftVm.interState.value.mode)
        assertEquals("orig-push-1", ftVm.interState.value.originalTransferIdInput)
        assertEquals(30_000L, ftVm.interState.value.effectiveMaxCapPaise())

        ftVm.updateInterAmount("200")
        ftVm.submitInterTransfer()
        assertTrue(submittedBody.contains("\"originalTransferId\":\"orig-push-1\""))
        assertTrue(submittedBody.contains("\"counterpartyId\":\"cp-1\""))
        assertEquals(ReceiptStatus.SUCCESS, ftVm.interState.value.receipt?.status)
    }

    @Test
    fun addFundsReturnReadsTopUpIdAndUpdatesWallet() = runTest {
        var syncedBalance: Long? = null
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2600000,"currency":"INR"}""")
                    path == "/app/pg/v1/add-funds/sessions/topup-99" ->
                        okJson("""{"id":"topup-99","amount":100000,"status":"success","redirectUrl":"https://pay.test/pg/return?topUpId=topup-99","expiresAt":"2026-12-15T12:00:00Z","createdAt":"2026-12-15T10:00:00Z","completedAt":"2026-12-15T10:01:00Z","message":"Top-up succeeded."}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { path, _, _ ->
                if (path == "/app/pg/v1/add-funds/sessions") {
                    okJson("""{"id":"topup-99","amount":100000,"status":"pending","redirectUrl":"https://pay.test/checkout","expiresAt":"2026-12-15T12:00:00Z","createdAt":"2026-12-15T10:00:00Z","completedAt":null,"message":"Created"}""", 201)
                } else okJson("{}")
            },
        )
        val vm = PgTopUpCreditViewModel(host) { syncedBalance = it }
        vm.loadAddFundsInitial()
        vm.updateAddFundsAmount("1000")
        vm.startTopUp()
        assertEquals("topup-99", vm.addFundsState.value.activeTopUpId)

        val extracted = PgUrlPolicy.extractReturnTopUpId("https://app.test/pg/return?topUpId=topup-99")
        assertEquals("topup-99", extracted)
        vm.onTopUpReturn(extracted)
        assertEquals(AppGetPgTopUpResponseStatus.SUCCESS, vm.addFundsState.value.topUpStatus?.status)
        assertEquals(2600000L, syncedBalance)
    }

    @Test
    fun topUpRejectedUrlShowsOutcomeDialogWithRequestId() = runTest {
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2500000,"currency":"INR"}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { path, _, _ ->
                if (path == "/app/pg/v1/add-funds/sessions") {
                    okJson("""{"id":"topup-http","amount":50000,"status":"pending","redirectUrl":"http://127.0.0.1:3201/_sim/pg/top-up/tok","expiresAt":"2026-12-15T12:00:00Z","createdAt":"2026-12-15T10:00:00Z","completedAt":null,"requestId":"req-topup-1"}""", 201)
                } else okJson("{}")
            },
        )
        val vm = PgTopUpCreditViewModel(host) {}
        vm.loadAddFundsInitial()
        vm.updateAddFundsAmount("500")
        vm.startTopUp()
        vm.onTopUpHostedRejected(PgStrings.en.blockedUrlHttpsOnly, PgStrings.en)
        val dlg = vm.addFundsState.value.outcomeDialog
        assertNotNull(dlg)
        assertEquals(PgStrings.en.blockedUrlTitle, dlg?.title)
        assertEquals(PgStrings.en.blockedUrlHttpsOnly, dlg?.message)
        assertEquals("req-1", dlg?.requestId)
    }

    @Test
    fun creditRequestValidatesFieldsUploadsSlipAndSubmitsWithTpin() = runTest {
        var slipUploaded = false
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path == "/app/pg/v1/credit/accounts" ->
                        okJson("""{"accounts":[{"bankName":"HDFC Bank","accountLast4":"4321","id":"acct-1","ifsc":"HDFC0001234","modes":["neft","imps"]}],"limits":{"minAmount":10000,"maxAmount":50000000,"depositDateWindowDays":30}}""")
                    else -> okJson("{}")
                }
            },
            multipartHandler = { path, _, contentType ->
                if (path == "/app/pg/v1/credit/slips") {
                    slipUploaded = true
                    assertEquals("image/png", contentType)
                    okJson("""{"slipId":"slip-1"}""")
                } else okJson("{}")
            },
            postHandler = { path, body, _ ->
                if (path == "/app/pg/v1/credit/requests") {
                    assertTrue(body.contains("\"slipId\":\"slip-1\""))
                    okJson("""{"id":"cr-1","account":{"bankName":"HDFC Bank","accountLast4":"4321"},"mode":"neft","amount":50000,"utrLast4":"7890","utr":"UTR1234567890","depositDate":"2026-12-15","branch":"CP","branchName":"CP Branch","branchCode":"CP01","remarks":"Test","hasSlip":true,"slipId":"slip-1","state":"pending","reason":null,"createdAt":"2026-12-15T10:00:00Z","updatedAt":"2026-12-15T10:00:00Z","message":"Submitted."}""", 201)
                } else okJson("{}")
            },
        )
        val vm = PgTopUpCreditViewModel(host)
        vm.loadCreditAccounts()

        // Submit empty -> all field errors populated
        vm.submitCreditRequest()
        val errs = vm.creditState.value.fieldErrors
        assertNotNull(errs.amount)
        assertNotNull(errs.utr)
        assertNotNull(errs.branchName)
        assertNotNull(errs.branchCode)
        assertNotNull(errs.slip)

        vm.updateCreditAmount("500")
        vm.updateCreditUtr("UTR1234567890")
        vm.updateCreditBranchName("CP Branch")
        vm.updateCreditBranchCode("CP01")
        vm.onSlipPicked(byteArrayOf(1, 2, 3), "image/png", "slip.png")
        vm.submitCreditRequest()

        assertTrue(slipUploaded)
        assertEquals("cr-1", vm.creditState.value.activeRequest?.id)
        assertEquals(1, host.tpinCalls.size)
    }

    @Test
    fun topUpCancelTpinResetsSubmittingWithoutPost() = runTest {
        var postCalls = 0
        val host = FakeTransferHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                    path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2500000,"currency":"INR"}""")
                    else -> okJson("{}")
                }
            },
            postHandler = { _, _, _ ->
                postCalls++
                okJson("{}")
            },
            tpinHandler = { null },
        )
        val vm = PgTopUpCreditViewModel(host) {}
        vm.loadAddFundsInitial()
        vm.updateAddFundsAmount("500")
        vm.startTopUp()

        assertFalse(vm.addFundsState.value.submitting)
        assertEquals(0, postCalls)
        assertEquals(1, host.tpinCalls.size)
    }

    private fun unknownTransferHost(writes: MutableList<String>) = FakeTransferHost(
        getHandler = { path ->
            when {
                path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2500000,"currency":"INR"}""")
                path.startsWith("/app/pg/v1/inter-ft/agents") -> okJson("""{"items":[{"id":"cp-1","name":"Sub Agent","mobile":"9822222222","zone":"DL","balance":500000,"relationship":"sub_agent"}]}""")
                else -> okJson("{}")
            }
        },
        postHandler = { path, _, _ ->
            when (path) {
                "/app/pg/v1/intra-ft/recipient" -> okJson("""{"id":"rec-1","name":"Anil Verma","mobile":"9811111111","zone":"DL"}""")
                "/app/pg/v1/intra-ft/quote" -> okJson("""{"recipientId":"rec-1","amount":100000,"customBasisPoints":0,"fixedBasisPoints":20,"fixedCharge":200,"customCharge":0,"finalAmount":99800,"balance":2500000}""")
                else -> {
                    writes += path
                    errJson(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                }
            }
        },
    )

    @Test
    fun pendingIntraTransferThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgFundTransferViewModel(unknownTransferHost(writes))
        vm.loadIntraInitial()
        vm.updateIntraMobile("9811111111")
        vm.lookupIntraRecipient()
        vm.updateIntraAmount("1000")
        vm.quoteIntraTransfer()
        vm.submitIntraTransfer()
        vm.submitIntraTransfer()

        assertEquals(1, writes.size)
        assertNull(vm.intraState.value.quote)
    }

    @Test
    fun pendingInterTransferThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgFundTransferViewModel(unknownTransferHost(writes))
        vm.loadInterInitial(
            PgInterPullPrefill(
                originalTransferId = "orig-push-1",
                counterpartyId = "cp-1",
                counterpartyName = "Sub Agent",
                remainingPaise = 30_000L,
            ),
        )
        vm.updateInterAmount("200")
        vm.submitInterTransfer()
        vm.submitInterTransfer()

        assertEquals(1, writes.size)
        assertEquals("", vm.interState.value.amountInput)
    }

    @Test
    fun pendingTopUpThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgTopUpCreditViewModel(unknownTransferHost(writes))
        vm.loadAddFundsInitial()
        vm.updateAddFundsAmount("500")
        vm.startTopUp()
        vm.startTopUp()

        assertEquals(1, writes.size)
        assertEquals("", vm.addFundsState.value.amountInput)
    }

    private fun unknownImpsHost(writes: MutableList<String>) = FakeTransferHost(
        getHandler = { path ->
            when {
                path.startsWith("/app/pg/v1/transfer-config") -> okJson(TRANSFER_CONFIG_JSON)
                path.startsWith("/app/pg/v1/wallet") -> okJson("""{"balance":2500000,"currency":"INR"}""")
                path.startsWith("/app/pg/v1/imps/banks") -> okJson("""{"items":[{"bankName":"HDFC Bank","ifsc":"HDFC0001234"}]}""")
                path.startsWith("/app/pg/v1/imps/transfers") -> okJson("""{"items":[]}""")
                path == "/app/pg/v1/credit/accounts" ->
                    okJson("""{"accounts":[{"bankName":"HDFC Bank","accountLast4":"4321","id":"acct-1","ifsc":"HDFC0001234","modes":["neft"]}],"limits":{"minAmount":10000,"maxAmount":50000000,"depositDateWindowDays":30}}""")
                else -> okJson("{}")
            }
        },
        postHandler = { path, _, _ ->
            when (path) {
                "/app/pg/v1/imps/senders/lookup" -> okJson(
                    SENDER_FOUND_JSON.replace(
                        "\"beneficiaries\": []",
                        """"beneficiaries": [{"bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Home","id":"bene-1","holderName":"Ramesh Kumar","status":"active"}]""",
                    ),
                )
                "/app/pg/v1/imps/penny-drop/quote" -> okJson("""{"fee":500,"gst":90,"totalCharges":590}""")
                "/app/pg/v1/imps/quote" ->
                    okJson("""{"fee":1000,"gst":180,"totalCharges":1180,"amount":100000,"debitAmount":100000,"remainingDailyLimit":2500000}""")
                "/app/pg/v1/imps/otp" ->
                    okJson("""{"otpRef":"otp-ref-1","expiresAt":"2026-12-15T12:00:00Z","resendAvailableAt":"2026-12-15T11:55:00Z","message":"Sent"}""")
                "/app/pg/v1/imps/otp/verify" -> okJson("""{"otpRef":"otp-ref-1","purpose":"transfer","message":"Verified"}""")
                else -> {
                    writes += path
                    errJson(503, "OUTCOME_UNKNOWN", "Outcome unknown")
                }
            }
        },
        multipartHandler = { _, _, _ -> okJson("""{"slipId":"slip-1"}""") },
    )

    @Test
    fun pendingPennyDropThenVerifyAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgImpsViewModel(unknownImpsHost(writes))
        vm.loadInitial(PgImpsService.SENDER_TRANSFER)
        vm.updateSenderMobile("9876543210")
        vm.lookupSender()
        vm.toggleAddBeneficiary(true)
        vm.selectBank(vm.state.value.banks.first())
        vm.updateBeneAccountNumber("1234567801")
        vm.updateBeneNickname("Home")
        vm.quotePennyDrop()
        vm.verifyPennyDrop()
        vm.verifyPennyDrop()

        assertEquals(listOf("/app/pg/v1/imps/penny-drop"), writes)
        assertNull(vm.state.value.pennyDropQuote)
    }

    @Test
    fun pendingImpsTransferThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgImpsViewModel(unknownImpsHost(writes))
        vm.loadInitial(PgImpsService.SENDER_TRANSFER)
        vm.updateSenderMobile("9876543210")
        vm.lookupSender()
        vm.selectBeneficiaryForTransfer((vm.state.value.lookupState as PgImpsLookupState.Found).beneficiaries.first())
        vm.updateTransferAmount("1000")
        vm.quoteTransfer()
        vm.sendTransferOtp()
        vm.updateTransferOtp("654321")
        vm.verifyTransferOtp()
        vm.submitTransfer()
        vm.submitTransfer()

        assertEquals(listOf("/app/pg/v1/imps/transfers"), writes)
        assertNull(vm.state.value.transferQuote)
    }

    @Test
    fun pendingCreditRequestThenSubmitAgainMakesNoRequest() = runTest {
        val writes = mutableListOf<String>()
        val vm = PgTopUpCreditViewModel(unknownImpsHost(writes))
        vm.loadCreditAccounts()
        vm.updateCreditAmount("500")
        vm.updateCreditUtr("UTR1234567890")
        vm.updateCreditBranchName("CP Branch")
        vm.updateCreditBranchCode("CP01")
        vm.onSlipPicked(byteArrayOf(1, 2, 3), "image/png", "slip.png")
        vm.submitCreditRequest()
        vm.submitCreditRequest()

        assertEquals(listOf("/app/pg/v1/credit/requests"), writes)
        assertEquals("", vm.creditState.value.amountInput)
    }
}
