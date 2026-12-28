package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppRoute
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.ui.ReceiptStatus
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private data class Write(val path: String, val body: JsonObject, val key: String?)

private class FakeResumeHost : AgentHost {
    val writes = mutableListOf<Write>()
    var pin: String? = "111111"
    var tpinPrompts = 0
    var respond: (String) -> RawHttpResponse = { unknown() }

    private fun write(path: String, body: String, key: String?): RawHttpResponse {
        writes += Write(path, AppJson.parseToJsonElement(body) as JsonObject, key)
        return respond(path)
    }

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
    }
    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            RawHttpResponse(200, "{}".toByteArray(), "application/json", "req-1", 5)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = write(pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = write(pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = get(pathOrUrl, requiresAuth, headers)
    }
    override val tpin = TpinPrompter {
        tpinPrompts += 1
        pin
    }
    override val money = MoneySubmitter(transport, session, tpin, PendingMoneyStore.inMemory())
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(WalletBalance(1_000_000L, 0L))
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("pg")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }

    fun resumeViewModel(): PgResumeViewModel =
        PgResumeViewModel(this, PgViewModel(this), PgTopUpCreditViewModel(this))

    /** Leaves one saved payment behind, as a submit with an unknown outcome does. */
    suspend fun save(route: AppRoute, body: String): PendingMoneyRecord {
        val fields = AppJson.parseToJsonElement(body) as JsonObject
        money.submit(
            MoneyAction(
                serviceId = "pg",
                route = route,
                title = "seed",
                amountPaise = null,
                buildBody = { tpin -> JsonObject(fields + ("tpin" to JsonPrimitive(tpin))) },
                serializer = JsonElement.serializer(),
                responseSerializer = JsonElement.serializer(),
                stateOf = { TxnState.SUCCESS },
                referenceOf = { null },
                messageOf = { null },
            ),
        )
        return money.pendingRecords("pg").last()
    }
}

private fun unknown() = RawHttpResponse(
    503,
    """{"status":503,"code":"OUTCOME_UNKNOWN","detail":"Outcome unknown","requestId":"req-err"}""".toByteArray(),
    "application/problem+json",
    "req-err",
    5,
)

private fun ok(body: String) = RawHttpResponse(200, body.toByteArray(), "application/json", "req-1", 5)

private val savedPayments: List<Pair<AppRoute, String>> = listOf(
    AppRoutes.appCreatePgSession() to """{"method":"card","category":"TRAVEL","amount":150000}""",
    AppRoutes.appVerifyPgImpsBeneficiary() to
        """{"mobile":"9876543210","service":"SENDER_TRANSFER","bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Home","expectedCharges":590}""",
    AppRoutes.appCreatePgImpsTransfer() to
        """{"mobile":"9876543210","service":"VENDOR_TRANSFER","beneficiaryId":"bene-1","amount":100000,"nickname":"Home","expectedCharges":1180,"isMerchantOtp":false,"otpRef":"otp-1"}""",
    AppRoutes.appCreatePgIntraTransfer() to
        """{"recipientId":"rec-1","amount":100000,"customBasisPoints":0,"expectedFinalAmount":99800}""",
    AppRoutes.appCreatePgInterTransfer() to """{"counterpartyId":"cp-1","amount":20000,"mode":"push"}""",
    AppRoutes.appCreatePgTopUp() to """{"amount":50000}""",
    AppRoutes.appCreatePgSettlement() to """{"accountId":"acct-1","amount":100000,"expectedCharges":590}""",
    AppRoutes.appCreatePgCreditRequest() to
        """{"accountId":"acct-1","mode":"neft","amount":50000,"depositDate":"2026-12-15","utr":"UTR1234567890","branchName":"CP","branchCode":"CP01","slipId":"slip-1"}""",
    AppRoutes.appAddPgAccount() to """{"verificationId":"ver-1"}""",
    AppRoutes.appAddPgCustomerAccount("cust 1") to """{"verificationId":"ver-2"}""",
    AppRoutes.appSetPgAccountStatus("acct-1") to """{"status":"inactive"}""",
)

private const val SETTLED_JSON =
    """{"id":"set-1","amount":100000,"serviceFee":500,"gst":90,"totalCharges":590,"debitAmount":100590,"availableBalance":900000,"status":"success","accountId":"acct-1","accountLast4":"4321","createdAt":"2026-12-15T10:00:00Z","message":"Settled."}"""

class PgResumeViewModelTest {

    @Test
    fun everySavedRouteResumesWithItsOwnKeyFieldsAndAFreshTpin() = runTest {
        val kinds = mutableSetOf<PgPendingKind>()
        for ((route, body) in savedPayments) {
            val host = FakeResumeHost()
            val record = host.save(route, body)
            host.pin = "222222"
            val vm = host.resumeViewModel()
            vm.refresh()
            kinds += vm.state.value.entries.single().kind!!

            vm.resume(record)

            val (first, again) = host.writes
            assertEquals(route.path, again.path)
            assertEquals(record.idempotencyKey, again.key)
            assertEquals(JsonObject(first.body - "tpin"), JsonObject(again.body - "tpin"))
            assertEquals(JsonPrimitive("222222"), again.body["tpin"])
            assertEquals(2, host.tpinPrompts)
            assertEquals(ReceiptStatus.PENDING, vm.state.value.dialog?.status)
            assertEquals(listOf(record.idempotencyKey), host.money.pendingRecords("pg").map { it.idempotencyKey })
        }
        assertEquals(PgPendingKind.entries.toSet(), kinds)
    }

    @Test
    fun recordsOfDifferentTypesAreListedAndOnlyTheChosenOneIsSent() = runTest {
        val host = FakeResumeHost()
        val settlement = host.save(savedPayments[6].first, savedPayments[6].second)
        val topUp = host.save(savedPayments[5].first, savedPayments[5].second)
        val vm = host.resumeViewModel()
        vm.refresh()
        assertEquals(listOf(PgPendingKind.SETTLEMENT, PgPendingKind.TOP_UP), vm.state.value.entries.map { it.kind })
        assertEquals(listOf(100_000L, 50_000L), vm.state.value.entries.map { it.amountPaise })

        host.respond = { ok(SETTLED_JSON) }
        vm.resume(settlement)

        assertEquals(3, host.writes.size)
        assertEquals(settlement.idempotencyKey, host.writes[2].key)
        assertEquals(PgResumeEvent.OpenReceipt, vm.takeEvent())
        assertEquals(100_000L, vm.state.value.receipt?.amountPaise)
        assertEquals(listOf(topUp.idempotencyKey), vm.state.value.entries.map { it.record.idempotencyKey })
    }

    @Test
    fun cancellingTheTpinSendsNothingAndKeepsTheRecord() = runTest {
        val host = FakeResumeHost()
        val record = host.save(savedPayments[6].first, savedPayments[6].second)
        host.pin = null
        val vm = host.resumeViewModel()

        vm.resume(record)

        assertEquals(1, host.writes.size)
        assertNull(vm.state.value.dialog)
        assertEquals(false, vm.state.value.resuming)
        assertEquals(listOf(record), host.money.pendingRecords("pg"))
    }

    @Test
    fun unreadableBodyShowsAMessageSendsNothingAndKeepsTheRecord() = runTest {
        val host = FakeResumeHost()
        val record = host.save(AppRoutes.appCreatePgSettlement(), """{"unexpected":true}""")
        val vm = host.resumeViewModel()

        vm.resume(record)

        assertEquals(1, host.writes.size)
        assertEquals(1, host.tpinPrompts)
        assertEquals(PgStrings.en.cannotResumeMessage, vm.state.value.dialog?.message)
        assertEquals(listOf(record), host.money.pendingRecords("pg"))
    }

    @Test
    fun failedResumeShowsTheFailedDialog() = runTest {
        val host = FakeResumeHost()
        val record = host.save(savedPayments[6].first, savedPayments[6].second)
        host.respond = {
            RawHttpResponse(
                422,
                """{"status":422,"code":"INSUFFICIENT_BALANCE","detail":"Low balance","requestId":"req-err"}""".toByteArray(),
                "application/problem+json",
                "req-err",
                5,
            )
        }
        val vm = host.resumeViewModel()

        vm.resume(record)

        assertEquals(ReceiptStatus.FAILED, vm.state.value.dialog?.status)
        assertEquals(PgStrings.en.settlementFailedTitle, vm.state.value.dialog?.title)
        assertTrue(host.money.pendingRecords("pg").isEmpty())
    }

    @Test
    fun resumedPendingSessionAndTopUpOpenTheSameHostedPageAndKeepTheRecord() = runTest {
        val host = FakeResumeHost()
        val session = host.save(savedPayments[0].first, savedPayments[0].second)
        host.respond = {
            ok(
                """{"method":"card","amount":150000,"fee":1875,"settlementAmount":148125,"card":null,"category":"TRAVEL","last4":"4242","id":"pay-1","status":"pending","reason":null,"accountId":null,"accountLast4":null,"providerRef":null,"createdAt":"2026-12-14T10:00:00Z","expiresAt":"2026-12-14T10:03:00Z","completedAt":null,"redirectUrl":"https://pg.example.com/pay","message":"Complete payment."}""",
            )
        }
        val vm = host.resumeViewModel()

        vm.resume(session)

        assertEquals(PgResumeEvent.OpenHostedPayment("https://pg.example.com/pay"), vm.takeEvent())
        assertEquals(listOf(session), host.money.pendingRecords("pg"))

        val topUp = host.save(savedPayments[5].first, savedPayments[5].second.also { host.respond = { unknown() } })
        host.respond = {
            ok("""{"id":"topup-1","amount":50000,"status":"pending","redirectUrl":"https://pay.test/checkout","expiresAt":"2026-12-15T12:00:00Z","createdAt":"2026-12-15T10:00:00Z","completedAt":null,"message":"Created"}""")
        }
        val pgVm = PgViewModel(host)
        val topUpVm = PgTopUpCreditViewModel(host)
        val resumeTopUp = PgResumeViewModel(host, pgVm, topUpVm)

        resumeTopUp.resume(topUp)

        assertEquals(PgResumeEvent.OpenTopUp, resumeTopUp.takeEvent())
        assertEquals("https://pay.test/checkout", topUpVm.addFundsState.value.hostedUrl)
        assertNotNull(topUpVm.navEvent.value as? PgTransferNavEvent.OpenTopUpHosted)
        assertEquals(2, host.money.pendingRecords("pg").size)
    }

    @Test
    fun resumedPennyDropOffersToSaveTheVerifiedAccount() = runTest {
        val host = FakeResumeHost()
        val record = host.save(savedPayments[1].first, savedPayments[1].second)
        host.respond = {
            ok("""{"bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Home","fee":500,"gst":90,"totalCharges":590,"verificationId":"ver-1","holderName":"Ramesh Kumar","expiresAt":"2026-12-15T12:00:00Z"}""")
        }
        val vm = host.resumeViewModel()

        vm.resume(record)

        assertEquals("ver-1", vm.state.value.dialog?.beneficiary?.verificationId)
        assertTrue(vm.state.value.dialog!!.message.endsWith("•••• 7801"))
        host.respond = {
            ok("""{"bankName":"HDFC Bank","accountNumber":"1234567801","ifsc":"HDFC0001234","nickname":"Home","id":"bene-1","holderName":"Ramesh Kumar","status":"active","message":"Saved."}""")
        }
        vm.saveBeneficiary()

        assertEquals("/app/pg/v1/imps/beneficiaries", host.writes.last().path)
        assertEquals(JsonPrimitive("ver-1"), host.writes.last().body["verificationId"])
        assertNull(vm.state.value.dialog?.beneficiary)
    }
}
