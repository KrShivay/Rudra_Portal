package com.application.rdagent.network

import com.application.rdagent.common.api.generated.AppCreateNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppListNetworkMembersRequest
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientRequest
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferRequest
import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Test

class NetworkRequestsTest {

    @Test
    fun membersSearchBodyMatchesWeb() {
        val req = NetworkRequests.membersSearchBody(search = "Aarav", cursor = "c-1")
        val json = AppJson.encodeToString(AppListNetworkMembersRequest.serializer(), req)
        assertEquals("""{"search":"Aarav","cursor":"c-1"}""", json)
    }

    @Test
    fun lookupRecipientBodyMatchesWeb() {
        val req = NetworkRequests.lookupRecipientBody(" 9876543210 ")
        val json = AppJson.encodeToString(AppLookupNetworkRecipientRequest.serializer(), req)
        assertEquals("""{"identifier":"9876543210"}""", json)
    }

    @Test
    fun quoteBodyMatchesWeb() {
        val req = NetworkRequests.quoteBody(
            kind = NetworkKind.INTER_NETWORK,
            recipientId = "rec-1",
            amountPaise = 100_000L,
        )
        val json = AppJson.encodeToString(AppQuoteNetworkTransferRequest.serializer(), req)
        assertEquals("""{"kind":"inter_network","recipientId":"rec-1","amount":100000}""", json)
    }

    @Test
    fun createTransferBodyMatchesWeb() {
        val req = NetworkRequests.createTransferBody(
            quoteId = "q-1",
            expectedTotal = 100_500L,
            remarks = "  Float top-up  ",
            tpin = "123456",
        )
        val json = AppJson.encodeToString(AppCreateNetworkTransferRequest.serializer(), req)
        assertEquals(
            """{"quoteId":"q-1","expectedTotal":100500,"remarks":"Float top-up","tpin":"123456"}""",
            json,
        )
    }
}
