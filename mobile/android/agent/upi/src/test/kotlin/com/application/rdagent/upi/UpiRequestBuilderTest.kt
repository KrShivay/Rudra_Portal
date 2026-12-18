package com.application.rdagent.upi

import com.application.rdagent.common.api.generated.AppCreateUpiCollectionRequest
import com.application.rdagent.common.api.generated.AppQuoteUpiRequest
import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class UpiRequestBuilderTest {

    @Test
    fun quoteRequestMatchesWebJson() {
        val req = UpiValidation.buildQuoteRequest(
            amountPaise = 50_000L,
            customerMobile = " 9876543210 ",
        )
        val actual = AppJson.parseToJsonElement(AppJson.encodeToString(AppQuoteUpiRequest.serializer(), req)) as JsonObject
        val expected = AppJson.parseToJsonElement(
            """
            {
              "amount": 50000,
              "customerMobile": "9876543210"
            }
            """.trimIndent(),
        ) as JsonObject
        assertEquals(expected, actual)
    }

    @Test
    fun createCollectionRequestMatchesWebJson() {
        val req = UpiValidation.buildCreateCollectionRequest(
            amountPaise = 50_000L,
            payablePaise = 50_750L,
            customerMobile = " 9876543210 ",
        )
        val actual = AppJson.parseToJsonElement(AppJson.encodeToString(AppCreateUpiCollectionRequest.serializer(), req)) as JsonObject
        val expected = AppJson.parseToJsonElement(
            """
            {
              "amount": 50000,
              "payable": 50750,
              "customerMobile": "9876543210",
              "consent": true
            }
            """.trimIndent(),
        ) as JsonObject
        assertEquals(expected, actual)
    }

    @Test
    fun dynamicQrOutcomeUsesMerchantCollectionCopy() {
        val dynamicTitle = UpiValidation.outcomeTitle("success", 500_00L, isDynamicQr = true)
        assertTrue(dynamicTitle != null && !dynamicTitle.contains("cash", ignoreCase = true))
        val withdrawalTitle = UpiValidation.outcomeTitle("success", 500_00L, isDynamicQr = false)
        assertTrue(withdrawalTitle != null && withdrawalTitle.contains("cash", ignoreCase = true))
        assertEquals("नया कलेक्शन", UpiStrings.hi.newCollection)
    }
}
