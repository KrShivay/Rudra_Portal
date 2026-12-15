package com.application.rdagent.bbps

import com.application.rdagent.common.api.generated.AppFetchBbpsBillResponse
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemAmountRule
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemParamsItem
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BbpsDetailsTest {

    @Test
    fun bbpsDetailsWithFetchRefAndQuoteRefMatchesWebJson() {
        val details = BbpsValidation.buildBbpsDetailsJson(
            billerId = "elec-bses",
            params = mapOf("consumerNo" to " 1234567890 "),
            fetchRef = "fetch-123",
            quoteRef = "11111111-1111-1111-1111-111111111111",
        )
        val expected = Json.parseToJsonElement(
            """{"billerId":"elec-bses","params":{"consumerNo":"1234567890"},"fetchRef":"fetch-123","quoteRef":"11111111-1111-1111-1111-111111111111"}""",
        ).jsonObject
        assertEquals(expected, details)
    }

    @Test
    fun bbpsDetailsWithPayerMatchesWebJson() {
        val payer = PayerFormValues(
            mobile = "9876543210",
            name = "Asha Sharma",
            dob = "1990-05-15",
            gender = "female",
            line1 = "12 MG Road",
            pinCode = "110001",
            postOffice = "Connaught Place",
            documentType = "pan",
            documentNumber = "abcde1234f",
        )
        val details = BbpsValidation.buildBbpsDetailsJson(
            billerId = "cc-hdfc",
            params = mapOf("cardLast4" to "4242"),
            fetchRef = "fetch-cc",
            quoteRef = "22222222-2222-2222-2222-222222222222",
            payer = payer,
        )
        val expected = Json.parseToJsonElement(
            """{"billerId":"cc-hdfc","params":{"cardLast4":"4242"},"fetchRef":"fetch-cc","quoteRef":"22222222-2222-2222-2222-222222222222","payer":{"mobile":"9876543210","name":"Asha Sharma","dob":"1990-05-15","gender":"female","address":{"line1":"12 MG Road","pinCode":"110001","postOffice":"Connaught Place"},"documentType":"pan","documentNumber":"ABCDE1234F"}}""",
        ).jsonObject
        assertEquals(expected, details)
    }

    @Test
    fun validParamHonorsRequiredMaxLengthAndRegex() {
        val param = AppListBbpsBillersResponseItemsItemParamsItem(
            name = "consumerNo",
            label = "Consumer number",
            regex = "^[0-9]{10}$",
            required = true,
            maxLength = 10,
        )
        assertTrue(BbpsValidation.validParam(param, "1234567890"))
        assertFalse(BbpsValidation.validParam(param, ""))
        assertFalse(BbpsValidation.validParam(param, "12345"))
        assertFalse(BbpsValidation.validParam(param, "12345678901"))
    }

    @Test
    fun amountRulesEnforceExactPartialAndAny() {
        val now = 1_700_000_000_000L
        val future = "2099-01-01T00:00:00Z"
        val bill = AppFetchBbpsBillResponse(
            fetchRef = "f1",
            customerName = "Ravi",
            amount = 150000L,
            minAmount = 50000L,
            maxAmount = 200000L,
            expiresAt = future,
        )
        val exactBiller = AppListBbpsBillersResponseItemsItem(
            id = "b1", name = "B1", category = "ELEC", fetchRequired = true,
            amountRule = AppListBbpsBillersResponseItemsItemAmountRule.EXACT, params = emptyList(),
        )
        val partialBiller = exactBiller.copy(amountRule = AppListBbpsBillersResponseItemsItemAmountRule.PARTIAL)
        val anyBiller = exactBiller.copy(amountRule = AppListBbpsBillersResponseItemsItemAmountRule.ANY)

        assertEquals(150000L, BbpsValidation.paymentAmount(exactBiller, "1500.00", bill, now).first)
        assertNotNull(BbpsValidation.paymentAmount(exactBiller, "1000.00", bill, now).second)

        assertEquals(100000L, BbpsValidation.paymentAmount(partialBiller, "1000.00", bill, now).first)
        assertNotNull(BbpsValidation.paymentAmount(partialBiller, "1600.00", bill, now).second)
        assertNotNull(BbpsValidation.paymentAmount(partialBiller, "100.00", bill, now).second)

        assertEquals(180000L, BbpsValidation.paymentAmount(anyBiller, "1800.00", bill, now).first)
        assertNotNull(BbpsValidation.paymentAmount(anyBiller, "2500.00", bill, now).second)
        assertNull(BbpsValidation.paymentAmount(anyBiller, "1800.00", bill, now).second)
    }
}
