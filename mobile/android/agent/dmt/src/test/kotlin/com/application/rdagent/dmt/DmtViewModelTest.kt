package com.application.rdagent.dmt

import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import com.application.rdagent.common.ui.AgentLeavePolicy
import java.time.Instant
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
import com.application.rdagent.common.ui.ReceiptStatus
import dev.rd.kit.biometric.BiometricCaptureConfig
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.biometric.BiometricClient
import dev.rd.kit.biometric.ParsedDeviceInfo
import dev.rd.kit.biometric.PidDataSuccess
import dev.rd.kit.biometric.PidOptionsCaptureResult
import dev.rd.kit.biometric.RdDeviceRegistry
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

private class FakeDmtHost(
    private val getHandler: (String) -> RawHttpResponse = { ok("{}") },
    private val postHandler: (String, String, String?) -> RawHttpResponse = { _, _, _ -> ok("{}") },
    private val deleteHandler: (String) -> RawHttpResponse = { RawHttpResponse(204, ByteArray(0), null, "req-del", 5) },
    tpinHandler: suspend () -> String? = { "123456" },
    val pendingStore: PendingMoneyStore = PendingMoneyStore.inMemory(),
    override val biometricClient: BiometricClient? = null,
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
        ) = deleteHandler(pathOrUrl)
    }

    override val tpin: TpinPrompter = TpinPrompter { tpinHandler() }
    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = pendingStore,
    )
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_000_000L, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("dmt")))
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

private fun ok(body: String, status: Int = 200) =
    RawHttpResponse(status, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)

private fun err(status: Int, code: String, detail: String) = RawHttpResponse(
    status,
    """{"status":$status,"code":"$code","detail":"$detail","requestId":"req-err"}""".toByteArray(Charsets.UTF_8),
    null,
    "req-err",
    5,
)

class DmtViewModelTest {

    @Test
    fun unreadableSavedBodyShowsAMessageAndKeepsTheSubmitButtonsIdle() = runTest {
        val vm = DmtViewModel(FakeDmtHost())
        vm.resumePending(PendingMoneyRecord("dmt", "key-1", "/app/transactions/v1/transactions", "not json", 0L))
        assertEquals(DmtStrings.en.cannotResumeTitle, vm.state.value.outcomeDialog?.title)
        assertFalse(vm.state.value.submitting)
    }

    private val activeSenderJson =
        """{"mobile":"9876543210","name":"Aarav Sharma","status":"active","kyc":"verified","aadhaarMasked":"XXXXXXXX1234","limits":{"monthly":2500000,"used":500000,"available":2000000}}"""

    private val beneListJson =
        """{"items":[{"id":"bene-1","name":"Neha Gupta","bankName":"State Bank of India","ifsc":"SBIN0000001","accountMasked":"••••9012","verified":true,"verifiedName":"NEHA GUPTA","accountNumber":"123456789012"}]}"""

    private val futureQuoteJson =
        """{"quoteRef":"q-1","amount":100000,"fee":1000,"total":101000,"expiresAt":"2099-01-01T00:00:00Z"}"""

    private val verifyQuoteJson =
        """{"quoteRef":"qv-1","amount":0,"fee":400,"total":400,"expiresAt":"2099-01-01T00:00:00Z"}"""

    @Test
    fun senderNotFoundTriggersRegistrationAndKycOtpClearsAadhaar() = runTest {
        var lookupCount = 0
        val host = FakeDmtHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> {
                        lookupCount++
                        err(404, "SENDER_NOT_FOUND", "No sender was found for this mobile number.")
                    }
                    "/app/dmt/v1/senders" -> ok("""{"otpRef":"otp-1"}""", status = 201)
                    "/app/dmt/v1/senders/verify" -> ok(
                        """{"mobile":"9876543211","name":"Priya","status":"active","kyc":"none","aadhaarMasked":null,"limits":{"monthly":1000000,"used":0,"available":1000000}}""",
                    )
                    "/app/dmt/v1/senders/kyc/otp" -> ok("""{"kycRef":"kyc-1"}""")
                    "/app/dmt/v1/senders/kyc/otp/verify" -> ok(
                        """{"mobile":"9876543211","name":"Priya","status":"active","kyc":"verified","aadhaarMasked":"XXXXXXXX0019","limits":{"monthly":2500000,"used":0,"available":2500000}}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543211")
        vm.lookupSender()
        assertEquals(1, lookupCount)
        assertTrue(vm.state.value.senderNotFound)

        vm.updateRegisterName("Priya")
        vm.registerSender()
        assertEquals("otp-1", vm.state.value.registerOtpRef)

        vm.updateRegisterOtp("123456")
        vm.verifySenderOtp()
        assertEquals(DmtSenderStatus.ACTIVE, vm.state.value.sender?.status)
        assertTrue(vm.state.value.showKyc)

        vm.updateKycAadhaar("999999990019")
        vm.updateKycConsent(true)
        vm.startKycOtp()
        assertEquals("", vm.state.value.kycAadhaar)
        assertEquals("kyc-1", vm.state.value.kycRef)

        vm.updateKycOtp("123456")
        vm.verifyKycOtp()
        assertEquals(DmtKycStatus.VERIFIED, vm.state.value.sender?.kyc)
        assertFalse(vm.state.value.showKyc)
    }

    @Test
    fun beneficiariesErrorRetryAndAddAndDelete() = runTest {
        var failList = true
        var deletedId: String? = null
        val host = FakeDmtHost(
            getHandler = { path ->
                if (path.startsWith("/app/dmt/v1/ifsc/")) {
                    ok("""{"ifsc":"SBIN0000001","bank":"State Bank of India","branch":"Main"}""")
                } else {
                    ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> {
                        if (failList) err(500, "INTERNAL_ERROR", "Beneficiaries unavailable")
                        else ok(beneListJson)
                    }
                    "/app/dmt/v1/senders/beneficiaries" -> ok(
                        """{"id":"bene-new","name":"Amit","bankName":"State Bank of India","ifsc":"SBIN0000001","accountMasked":"••••4321","verified":false,"verifiedName":null,"accountNumber":"123456784321"}""",
                        status = 201,
                    )
                    else -> ok("{}")
                }
            },
            deleteHandler = { path ->
                deletedId = path.removePrefix("/app/dmt/v1/beneficiaries/")
                RawHttpResponse(204, ByteArray(0), null, "req-del", 5)
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        vm.proceedToBeneficiaries()
        vm.loadBeneficiaries()
        assertEquals("Beneficiaries unavailable", vm.state.value.beneficiariesError)

        failList = false
        vm.loadBeneficiaries()
        assertEquals(1, vm.state.value.beneficiaries.size)

        vm.openAddBeneficiary()
        vm.updateAddName("Amit")
        vm.updateAddAccount("123456784321")
        vm.updateAddConfirmAccount("123456784321")
        vm.updateAddIfsc("SBIN0000001")
        vm.lookupIfsc()
        vm.addBeneficiaryDirectly()
        assertFalse(vm.state.value.showAddBeneficiary)
        assertEquals("123456784321", vm.state.value.rememberedAccounts["bene-new"])

        vm.requestDeleteBeneficiary(vm.state.value.beneficiaries.first())
        vm.confirmDeleteBeneficiary()
        assertEquals("bene-1", deletedId)
    }

    @Test
    fun verifyAndAddRunsPaidVerificationViaMoneySubmitter() = runTest {
        val host = FakeDmtHost(
            getHandler = { path ->
                when {
                    path.startsWith("/app/dmt/v1/ifsc/") ->
                        ok("""{"ifsc":"SBIN0000001","bank":"State Bank of India","branch":"Main"}""")
                    path == "/app/transactions/v1/transactions/txn-v1" ->
                        ok("""{"id":"txn-v1","service":"bc","amount":400,"state":"success","reason":null,"partnerRef":"VRF-1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Account verified.","dmtReceipt":{"bankRef":"VRF-1","verificationRef":"vref-1","kind":"verify","senderMobile":"9876543210","beneficiaryName":"NEHA GUPTA","bankName":"State Bank of India","accountNumber":"123456789012","ifsc":"SBIN0000001","amount":400,"fee":400,"completedAt":"2026-12-12T10:00:01Z"}}""")
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, key ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/quote" -> ok(verifyQuoteJson)
                    "/app/transactions/v1/transactions" -> {
                        assertNotNull(key)
                        ok("""{"id":"txn-v1","service":"bc","amount":400,"state":"success","reason":null,"partnerRef":"VRF-1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Account verified."}""")
                    }
                    "/app/dmt/v1/senders/beneficiaries" -> ok(
                        """{"id":"bene-v1","name":"Neha","bankName":"State Bank of India","ifsc":"SBIN0000001","accountMasked":"••••9012","verified":true,"verifiedName":"NEHA GUPTA","accountNumber":"123456789012"}""",
                        status = 201,
                    )
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        vm.openAddBeneficiary()
        vm.updateAddName("Neha")
        vm.updateAddAccount("123456789012")
        vm.updateAddConfirmAccount("123456789012")
        vm.updateAddIfsc("SBIN0000001")
        vm.lookupIfsc()
        vm.startVerifyAndAdd()
        vm.submitVerification()

        val dialog = vm.state.value.verifyDialog
        assertNotNull(dialog)
        assertEquals(ReceiptStatus.SUCCESS, dialog?.outcomeStatus)
        assertEquals("vref-1", dialog?.verificationRef)
        assertEquals("NEHA GUPTA", dialog?.verifiedName)

        vm.saveVerifiedDraftBeneficiary(withVerificationRef = true)
        assertNull(vm.state.value.verifyDialog)
        assertEquals("bene-v1", vm.state.value.selectedBeneficiaryId)
    }

    @Test
    fun transferOutcomesSuccessPendingFailedCancelledAndSessionExpired() = runTest {
        // 1. Success -> navigates to receipt
        val successHost = FakeDmtHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    "/app/dmt/v1/quote" -> ok(futureQuoteJson)
                    "/app/transactions/v1/transactions" -> ok(
                        """{"id":"txn-s1","service":"bc","amount":101000,"state":"success","reason":null,"partnerRef":"DMT-1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Money transfer successful."}""",
                    )
                    else -> ok("{}")
                }
            },
        )
        val vmSuccess = DmtViewModel(successHost)
        prepareTransfer(vmSuccess, successHost)
        vmSuccess.submitTransfer()
        assertTrue(successHost.openedRoutes.contains("dmt" to "dashboard/receipt/txn-s1"))

        // 2. Failed -> AgentOutcomeDialog with verbatim message
        val failHost = FakeDmtHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    "/app/dmt/v1/quote" -> ok(futureQuoteJson)
                    "/app/transactions/v1/transactions" -> err(400, "QUOTE_INVALID", "Fee quote expired, get a new fee.")
                    else -> ok("{}")
                }
            },
        )
        val vmFail = DmtViewModel(failHost)
        prepareTransfer(vmFail, failHost)
        vmFail.submitTransfer()
        assertEquals(ReceiptStatus.FAILED, vmFail.state.value.outcomeDialog?.status)
        assertEquals("Fee quote expired, get a new fee.", vmFail.state.value.outcomeDialog?.message)
        assertTrue(vmFail.state.value.outcomeDialog?.quoteInvalid == true)

        // 3. Cancelled -> keeps inputs
        val cancelHost = FakeDmtHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    "/app/dmt/v1/quote" -> ok(futureQuoteJson)
                    else -> ok("{}")
                }
            },
            tpinHandler = { null },
        )
        val vmCancel = DmtViewModel(cancelHost)
        prepareTransfer(vmCancel, cancelHost)
        vmCancel.submitTransfer()
        assertFalse(vmCancel.state.value.submitting)
        assertEquals("1000", vmCancel.state.value.amountInput)
        assertNull(vmCancel.state.value.outcomeDialog)

        // 4. SessionExpired -> calls navigator.sessionExpired()
        val expHost = FakeDmtHost(
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    "/app/dmt/v1/quote" -> ok(futureQuoteJson)
                    "/app/transactions/v1/transactions" -> err(401, "SESSION_EXPIRED", "Session expired")
                    else -> ok("{}")
                }
            },
        )
        val vmExp = DmtViewModel(expHost)
        prepareTransfer(vmExp, expHost)
        vmExp.submitTransfer()
        assertEquals(1, expHost.sessionExpiredCalls)
    }

    @Test
    fun pendingResumeAndCheckStatusResolvesToReceipt() = runTest {
        val store = PendingMoneyStore.inMemory()
        val host = FakeDmtHost(
            getHandler = { path ->
                if (path == "/app/transactions/v1/transactions/txn-p1") {
                    ok("""{"id":"txn-p1","service":"bc","amount":101000,"state":"pending","reason":null,"partnerRef":"DMT-P1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":null,"reversedAt":null,"message":"Transfer pending"}""")
                } else {
                    ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    "/app/dmt/v1/quote" -> ok(futureQuoteJson)
                    "/app/transactions/v1/transactions" ->
                        ok("""{"id":"txn-p1","service":"bc","amount":101000,"state":"pending","reason":null,"partnerRef":"DMT-P1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":null,"reversedAt":null,"message":"Transfer pending"}""")
                    else -> ok("{}")
                }
            },
            pendingStore = store,
        )
        val vm = DmtViewModel(
            host = host,
            pendingRecordsProvider = { host.money.pendingRecords("dmt") },
        )
        prepareTransfer(vm, host)
        vm.submitTransfer()
        assertNotNull(vm.state.value.pending)

        vm.checkStoredPendingRecords()
        assertNotNull(vm.state.value.availablePendingRecord)

        val hostResolved = FakeDmtHost(
            getHandler = { path ->
                if (path == "/app/transactions/v1/transactions/txn-p1") {
                    ok("""{"id":"txn-p1","service":"bc","amount":101000,"state":"success","reason":null,"partnerRef":"DMT-P1","createdAt":"2026-12-12T10:00:00Z","updatedAt":"2026-12-12T10:00:00Z","completedAt":"2026-12-12T10:00:01Z","reversedAt":null,"message":"Money transfer successful."}""")
                } else {
                    ok("{}")
                }
            },
        )
        val vmResolved = DmtViewModel(hostResolved)
        vmResolved.checkPendingStatusById("txn-p1")
        assertTrue(hostResolved.openedRoutes.contains("dmt" to "dashboard/receipt/txn-p1"))
    }

    @Test
    fun configRequiredSenderFieldsValidateAllAndBankPickerPrefillsIfsc() = runTest {
        var sentRegisterBody = ""
        val host = FakeDmtHost(
            getHandler = { path ->
                when (path) {
                    "/app/dmt/v1/config" ->
                        ok("""{"splitEnabled":true,"chunkAmount":500000,"requiredSenderFields":["address","dateOfBirth","pincode"]}""")
                    "/app/dmt/v1/banks" ->
                        ok("""{"items":[{"name":"State Bank of India","ifscPrefix":"SBIN"}]}""")
                    else -> ok("{}")
                }
            },
            postHandler = { path, body, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> err(404, "SENDER_NOT_FOUND", "Not found")
                    "/app/dmt/v1/senders" -> {
                        sentRegisterBody = body
                        ok("""{"otpRef":"otp-ref-1"}""", 201)
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.loadConfigAndBanks()
        assertEquals(1, vm.state.value.banks.size)

        vm.updateMobileInput("9876543299")
        vm.lookupSender()
        assertTrue(vm.state.value.senderNotFound)

        vm.registerSender()
        assertNotNull(vm.state.value.registerNameError)
        assertNotNull(vm.state.value.registerAddressError)
        assertNotNull(vm.state.value.registerDobError)
        assertNotNull(vm.state.value.registerPincodeError)

        vm.updateRegisterName("Kiran Rao")
        vm.updateRegisterAddress("12 MG Road")
        vm.updateRegisterDob("1992-05-14")
        vm.updateRegisterPincode("560001")
        vm.registerSender()
        assertTrue(sentRegisterBody.contains("\"address\":\"12 MG Road\""))
        assertTrue(sentRegisterBody.contains("\"dateOfBirth\":\"1992-05-14\""))
        assertTrue(sentRegisterBody.contains("\"pincode\":\"560001\""))

        vm.selectBank(vm.state.value.banks.first())
        assertEquals("SBIN", vm.state.value.addIfsc)
    }

    @Test
    fun splitTransferMixedChunksCheckStatusAndReceipt() = runTest {
        val splitQuoteJson = """{"quoteRef":"q-split","amount":1200000,"fee":13000,"total":1213000,"expiresAt":"2099-12-31T23:59:59Z","split":{"chunkCount":3,"chunks":[{"amount":500000,"fee":5000},{"amount":500000,"fee":5000},{"amount":200000,"fee":3000}]}}"""
        val chunk1Id = "11111111-1111-4111-8111-111111111101"
        val chunk2Id = "22222222-2222-4222-8222-222222222202"
        val chunk3Id = "33333333-3333-4333-8333-333333333303"
        val splitTxnJson = """{"id":"txn-split-1","service":"bc","amount":1213000,"state":"pending","reason":null,"partnerRef":"DMT-S1","createdAt":"2026-12-15T10:00:00Z","updatedAt":"2026-12-15T10:00:00Z","completedAt":null,"reversedAt":null,"message":"Split transfer in progress","dmtChunks":[{"id":"$chunk1Id","amount":500000,"fee":5000,"reference":"REF-1","state":"success","reasonCode":null,"completedAt":"2026-12-15T10:00:01Z","message":"Paid"},{"id":"$chunk2Id","amount":500000,"fee":5000,"reference":"REF-2","state":"pending","reasonCode":null,"completedAt":null,"message":"Pending"},{"id":"$chunk3Id","amount":200000,"fee":3000,"reference":"REF-3","state":"failed","reasonCode":"PARTNER_DECLINED","completedAt":"2026-12-15T10:00:02Z","message":"Declined"}]}"""
        val host = FakeDmtHost(
            getHandler = { path ->
                when {
                    path == "/app/transactions/v1/transactions/txn-split-1" -> ok(splitTxnJson)
                    path.endsWith("/chunks/$chunk2Id") ->
                        ok("""{"id":"$chunk2Id","amount":500000,"fee":5000,"reference":"REF-2","state":"success","reasonCode":null,"completedAt":"2026-12-15T10:00:05Z","message":"Chunk 2 paid","receipt":{"kind":"transfer","amount":500000,"fee":5000,"bankRef":"UTR-2","completedAt":"2026-12-15T10:00:05Z","senderMobile":"9876543210","beneficiaryName":"Neha Gupta","bankName":"State Bank of India","accountNumber":"123456789012","ifsc":"SBIN0000001","mode":"imps"}}""")
                    else -> ok("{}")
                }
            },
            postHandler = { path, _, _ ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                    "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    "/app/dmt/v1/quote" -> ok(splitQuoteJson)
                    "/app/transactions/v1/transactions" -> ok(splitTxnJson)
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        vm.proceedToBeneficiaries()
        vm.loadBeneficiaries()
        vm.selectBeneficiary(vm.state.value.beneficiaries.first())
        vm.validateBeneficiarySelection()
        vm.updateAmountInput("12000")
        vm.fetchTransferQuote(2_000_000L)
        assertEquals(3, vm.state.value.transferQuote?.split?.chunks?.size)
        assertTrue(vm.validateAmountForConfirm(2_000_000L))

        vm.submitTransfer()
        assertEquals(DmtNavEvent.OpenPending, vm.lastNavEvent.value)
        assertEquals(3, vm.state.value.pending?.chunks?.size)

        vm.checkChunkStatus(chunk2Id)
        val updatedChunk2 = vm.state.value.pending?.chunks?.first { it.id == chunk2Id }
        assertNotNull(updatedChunk2?.receipt)

        vm.openChunkReceipt(chunk2Id)
        assertEquals("UTR-2", vm.state.value.pending?.chunkReceipt?.bankRef)
    }

    private suspend fun prepareTransfer(vm: DmtViewModel, host: FakeDmtHost) {
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        vm.proceedToBeneficiaries()
        vm.loadBeneficiaries()
        vm.selectBeneficiary(vm.state.value.beneficiaries.first())
        vm.validateBeneficiarySelection()
        vm.updateAmountInput("1000")
        vm.fetchTransferQuote(host.wallet.value?.availablePaise)
        assertTrue(vm.validateAmountForConfirm(host.wallet.value?.availablePaise))
    }

    @Test
    fun biometricKycValidatesSubmitsWithFreshIdempotencyKeyAndResetsPidOnFailure() = runTest {
        val seenKeys = mutableListOf<String?>()
        var failNext = true
        val client = object : BiometricClient {
            override suspend fun capture(
                config: BiometricCaptureConfig,
                onState: (BiometricCaptureState) -> Unit,
            ): BiometricCaptureState {
                val state = BiometricCaptureState.Captured(
                    device = RdDeviceRegistry.byId("mantra-l1")!!,
                    result = PidDataSuccess(
                        pidData = "<PidData/>",
                        qScore = 80,
                        nmPoints = 35,
                        fCount = 1,
                        deviceInfo = ParsedDeviceInfo("MANTRA.L1", "MANTRA.WIN.001", "2.0", "MFS110", null, "dc-1"),
                        hasSkey = true,
                        hasHmac = true,
                        hasData = true,
                    ),
                )
                onState(state)
                return state
            }

            override suspend fun captureWithPidOptions(pidOptionsXml: String) =
                PidOptionsCaptureResult.Cancelled
        }
        val host = FakeDmtHost(
            biometricClient = client,
            postHandler = { path, _, key ->
                when (path) {
                    "/app/dmt/v1/senders/lookup" -> ok(
                        """{"mobile":"9876543211","name":"Priya Verma","status":"active","kyc":"none","aadhaarMasked":null,"limits":{"monthly":1000000,"used":0,"available":1000000}}""",
                    )
                    "/app/dmt/v1/senders/kyc/biometric" -> {
                        seenKeys.add(key)
                        if (failNext) {
                            failNext = false
                            RawHttpResponse(
                                422,
                                """{"code":"VALIDATION_ERROR","message":"Invalid Aadhaar","fieldErrors":{"aadhaar":"Aadhaar mismatch."}}""".toByteArray(),
                                null,
                                "req-bio-1",
                                5,
                            )
                        } else {
                            ok(
                                """{"mobile":"9876543211","name":"Priya Verma","status":"active","kyc":"verified","aadhaarMasked":"XXXXXXXX0019","limits":{"monthly":2500000,"used":0,"available":2500000}}""",
                            )
                        }
                    }
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543211")
        vm.lookupSender()
        vm.openKyc(true)
        vm.selectKycTab(DmtKycTab.FINGERPRINT)

        // Submit without inputs shows validation errors
        vm.submitKycBiometric()
        assertNotNull(vm.state.value.kycAadhaarError)
        assertNotNull(vm.state.value.kycConsentError)
        assertNotNull(vm.state.value.kycBiometricError)

        // Capture + fail maps fieldErrors and resets single-use PID state
        vm.updateKycAadhaar("999999990019")
        vm.updateKycConsent(true)
        vm.captureKycBiometric()
        assertTrue(vm.state.value.kycBiometricState is BiometricCaptureState.Captured)
        vm.submitKycBiometric()
        assertEquals("Aadhaar mismatch.", vm.state.value.kycAadhaarError)
        assertEquals(BiometricCaptureState.Idle, vm.state.value.kycBiometricState)

        // Re-capture + succeed uses a fresh Idempotency-Key and verifies sender
        vm.updateKycAadhaar("999999990019")
        vm.captureKycBiometric()
        vm.submitKycBiometric()
        assertEquals(DmtKycStatus.VERIFIED, vm.state.value.sender?.kyc)
        assertFalse(vm.state.value.showKyc)
        assertEquals(2, seenKeys.size)
        assertNotNull(seenKeys[0])
        assertNotNull(seenKeys[1])
        assertTrue(seenKeys[0] != seenKeys[1])
    }

    @Test
    fun leaveGuardBlocksInFlightConfirmsOtpAndUnsavedEntry() {
        val idle = DmtUiState()
        val s = DmtStrings.en
        assertNull(dmtLeavePolicy(idle, s))
        assertTrue(dmtLeavePolicy(idle.copy(submitting = true), s) is AgentLeavePolicy.Block)
        assertTrue(dmtLeavePolicy(idle.copy(quotingTransfer = true), s) is AgentLeavePolicy.Block)
        assertTrue(dmtLeavePolicy(idle.copy(verifyingSenderOtp = true), s) is AgentLeavePolicy.Block)
        assertTrue(dmtLeavePolicy(idle.copy(registerOtpRef = "otp-1"), s) is AgentLeavePolicy.Confirm)
        assertTrue(dmtLeavePolicy(idle.copy(senderNotFound = true, registerName = "Asha"), s) is AgentLeavePolicy.Confirm)
        assertNull(dmtLeavePolicy(idle.copy(pending = DmtPendingState(message = "Processing")), s))
    }

    @Test
    fun todayListAsksForIstTodayAndAppendsTheNextPage() = runTest {
        val paths = mutableListOf<String>()
        val host = FakeDmtHost(
            getHandler = { path ->
                paths.add(path)
                ok("""{"items":[],"nextCursor":"next-1"}""")
            },
        )
        // 20:00 UTC on 27 Dec is already 28 Dec in India.
        val vm = DmtViewModel(host, clock = { Instant.parse("2026-12-27T20:00:00Z").toEpochMilli() })
        vm.loadToday()
        vm.loadToday(vm.state.value.todayNextCursor)

        assertTrue(paths[0].contains("service=bc"))
        assertTrue(paths[0].contains("from=2026-12-28&to=2026-12-28"))
        assertTrue(paths[1].contains("cursor=next-1"))
    }

    @Test
    fun pendingPollerIsSharedPerIdAndStopsAfterTheFinalStatus() = runTest {
        val vm = DmtViewModel(FakeDmtHost())
        val poller = vm.pendingPoller("txn-p1")
        assertSame(poller, vm.pendingPoller("txn-p1"))

        var checks = 0
        poller.poll { ++checks == 3 }
        poller.checkNow { ++checks > 0 }
        assertEquals(3, checks)
    }

    private fun unknownOutcomeHost(
        sent: MutableList<Pair<String?, String>>,
        tpin: suspend () -> String? = { "123456" },
        answer: () -> RawHttpResponse = { err(409, "OUTCOME_UNKNOWN", "Outcome unknown") },
    ) = FakeDmtHost(
        tpinHandler = tpin,
        postHandler = { path, body, key ->
            when (path) {
                "/app/dmt/v1/senders/lookup" -> ok(activeSenderJson)
                "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                "/app/dmt/v1/quote" -> ok(futureQuoteJson)
                "/app/transactions/v1/transactions" -> {
                    sent.add(key to body)
                    answer()
                }
                else -> ok("{}")
            }
        },
    )

    @Test
    fun sentTransferIsSpentUntilANewReviewAndResumeUsesItsOwnRecord() = runTest {
        val sent = mutableListOf<Pair<String?, String>>()
        val host = unknownOutcomeHost(sent)
        var now = 1_000_000L
        val vm = DmtViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("dmt") }, clock = { now })
        prepareTransfer(vm, host)
        vm.submitTransfer()
        val first = host.money.pendingRecords("dmt").single()
        assertEquals(first, vm.state.value.pending?.record)
        assertEquals("", vm.state.value.amountInput)

        now += DmtValidation.PENDING_COOLDOWN_MS + 1
        vm.submitTransfer()
        assertEquals(1, sent.size)
        assertEquals(listOf(first), host.money.pendingRecords("dmt"))

        vm.updateAmountInput("2000")
        vm.fetchTransferQuote(host.wallet.value?.availablePaise)
        assertTrue(vm.validateAmountForConfirm(host.wallet.value?.availablePaise))
        vm.submitTransfer()
        assertEquals(2, sent.size)
        assertNotEquals(sent[0].first, sent[1].first)
        assertEquals(2, host.money.pendingRecords("dmt").size)

        // Two records: resuming the first sends the first one's body and key.
        vm.resumePending(first)
        assertEquals(first.idempotencyKey, sent[2].first)
        assertEquals(withoutTpin(first.bodyWithoutTpinJson), withoutTpin(sent[2].second))
    }

    @Test
    fun cancelledOrFailedResumeStopsTheSpinnerAndRechecksTheBanner() = runTest {
        val sent = mutableListOf<Pair<String?, String>>()
        var pin: String? = "123456"
        var fail = false
        val host = unknownOutcomeHost(sent, tpin = { pin }) {
            if (fail) err(422, "VALIDATION_ERROR", "Rejected") else err(409, "OUTCOME_UNKNOWN", "Outcome unknown")
        }
        val vm = DmtViewModel(host, pendingRecordsProvider = { host.money.pendingRecords("dmt") })
        prepareTransfer(vm, host)
        vm.submitTransfer()
        vm.checkStoredPendingRecords()

        pin = null
        vm.resumePending()
        assertFalse(vm.state.value.pending?.checking == true)
        assertFalse(vm.state.value.submitting)
        assertEquals(1, host.money.pendingRecords("dmt").size)

        pin = "123456"
        fail = true
        vm.resumePending()
        assertFalse(vm.state.value.pending?.checking == true)
        assertNull(vm.state.value.availablePendingRecord)
    }

    @Test
    fun loadBeneficiariesResetsLoadingWhenCancelled() = runTest {
        val host = FakeDmtHost(
            postHandler = { route, _, _ ->
                if (route.contains("beneficiaries")) throw kotlinx.coroutines.CancellationException("left screen")
                if (route.contains("lookup")) {
                    ok(activeSenderJson)
                } else {
                    ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        runCatching { vm.loadBeneficiaries() }
        assertFalse(vm.state.value.loadingBeneficiaries)
    }

    @Test
    fun secondSenderNeverShowsFirstSendersBeneficiaries() = runTest {
        val started = java.util.concurrent.CountDownLatch(1)
        val release = java.util.concurrent.CountDownLatch(1)
        var blockFirst = true
        val host = FakeDmtHost(
            postHandler = { route, body, _ ->
                when {
                    route == "/app/dmt/v1/senders/beneficiaries/lookup" && body.contains("9876543210") -> {
                        if (blockFirst) {
                            started.countDown()
                            release.await(2, java.util.concurrent.TimeUnit.SECONDS)
                        }
                        ok(beneListJson.replace("bene-1", "b-first"))
                    }
                    route == "/app/dmt/v1/senders/beneficiaries/lookup" && body.contains("9876543211") ->
                        ok(beneListJson.replace("bene-1", "b-second"))
                    route.contains("lookup") && body.contains("9876543210") -> ok(activeSenderJson)
                    route.contains("lookup") && body.contains("9876543211") ->
                        ok(activeSenderJson.replace("9876543210", "9876543211"))
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        val staleLoad = launch(kotlinx.coroutines.Dispatchers.IO) { vm.loadBeneficiaries() }
        started.await(2, java.util.concurrent.TimeUnit.SECONDS)

        vm.updateMobileInput("9876543211")
        vm.lookupSender()
        vm.proceedToBeneficiaries()
        assertEquals(DmtNavEvent.OpenBeneficiaries, vm.lastNavEvent.value)
        vm.loadBeneficiaries()
        assertEquals(listOf("b-second"), vm.state.value.beneficiaries.map { it.id })

        release.countDown()
        staleLoad.join()
        assertEquals(listOf("b-second"), vm.state.value.beneficiaries.map { it.id })
    }

    @Test
    fun beneficiariesScreenNeverOpensOnThePreviousSendersList() = runTest {
        val host = FakeDmtHost(
            postHandler = { route, body, _ ->
                when {
                    route == "/app/dmt/v1/senders/beneficiaries/lookup" -> ok(beneListJson)
                    route.contains("lookup") && body.contains("9876543211") ->
                        ok(activeSenderJson.replace("9876543210", "9876543211"))
                    route.contains("lookup") -> ok(activeSenderJson)
                    else -> ok("{}")
                }
            },
        )
        val vm = DmtViewModel(host)
        vm.updateMobileInput("9876543210")
        vm.lookupSender()
        vm.loadBeneficiaries()
        assertTrue(vm.state.value.beneficiaries.isNotEmpty())

        vm.updateMobileInput("9876543211")
        vm.lookupSender()
        vm.proceedToBeneficiaries()
        assertTrue(vm.state.value.beneficiaries.isEmpty())
    }

    private fun withoutTpin(body: String) =
        JsonObject(AppJson.parseToJsonElement(body).jsonObject.filterKeys { it != "tpin" })
}
