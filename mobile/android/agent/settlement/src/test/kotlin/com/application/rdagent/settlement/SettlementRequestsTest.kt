package com.application.rdagent.settlement

import com.application.rdagent.common.api.generated.AppAddSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Test

class SettlementRequestsTest {

    @Test
    fun quoteVerifyBodyMatchesWeb() {
        val json = AppJson.encodeToString(SettlementRequests.quoteVerifyBody())
        assertEquals("""{"kind":"verify"}""", json)
    }

    @Test
    fun quotePayoutBodyMatchesWeb() {
        val json = AppJson.encodeToString(
            SettlementRequests.quotePayoutBody(
                mode = SettlementMode.IMPS,
                accountId = "acc-123",
                amountPaise = 250_000L,
            ),
        )
        assertEquals(
            """{"kind":"payout","mode":"imps","accountId":"acc-123","amount":250000}""",
            json,
        )
    }

    @Test
    fun verifyCreateTransactionBodyMatchesWeb() {
        val req = AppCreateTransactionRequest(
            service = AppCreateTransactionRequestService.SETTLEMENT,
            amount = 336L,
            details = SettlementRequests.verifyDetailsBody("50100012344321", "HDFC0000240"),
            tpin = "123456",
        )
        val parsed = AppJson.parseToJsonElement(
            AppJson.encodeToString(AppCreateTransactionRequest.serializer(), req),
        ).jsonObject
        assertEquals("settlement", parsed["service"]!!.jsonPrimitive.content)
        assertEquals(336L, parsed["amount"]!!.jsonPrimitive.long)
        assertEquals("123456", parsed["tpin"]!!.jsonPrimitive.content)
        val details = parsed["details"]!!.jsonObject
        assertEquals("verify", details["kind"]!!.jsonPrimitive.content)
        val account = details["account"]!!.jsonObject
        assertEquals("50100012344321", account["accountNumber"]!!.jsonPrimitive.content)
        assertEquals("HDFC0000240", account["ifsc"]!!.jsonPrimitive.content)
    }

    @Test
    fun payoutCreateTransactionBodyMatchesWeb() {
        val req = AppCreateTransactionRequest(
            service = AppCreateTransactionRequestService.SETTLEMENT,
            amount = 250_590L,
            details = SettlementRequests.payoutDetailsBody("acc-123", SettlementMode.NEFT, "sq-999"),
            tpin = "123456",
        )
        val parsed = AppJson.parseToJsonElement(
            AppJson.encodeToString(AppCreateTransactionRequest.serializer(), req),
        ).jsonObject
        assertEquals("settlement", parsed["service"]!!.jsonPrimitive.content)
        assertEquals(250_590L, parsed["amount"]!!.jsonPrimitive.long)
        val details = parsed["details"]!!.jsonObject
        assertEquals("payout", details["kind"]!!.jsonPrimitive.content)
        assertEquals("acc-123", details["accountId"]!!.jsonPrimitive.content)
        assertEquals("neft", details["mode"]!!.jsonPrimitive.content)
        assertEquals("sq-999", details["quoteRef"]!!.jsonPrimitive.content)
    }

    @Test
    fun addAccountBodyMatchesWeb() {
        val body = SettlementRequests.addAccountBody("50100012344321", "HDFC0000240", "ver-ref-1", "Demo Agent")
        val json = AppJson.encodeToString(AppAddSettlementAccountRequest.serializer(), body)
        assertEquals(
            """{"accountNumber":"50100012344321","ifsc":"HDFC0000240","verificationRef":"ver-ref-1","holderName":"Demo Agent"}""",
            json,
        )
    }
}
