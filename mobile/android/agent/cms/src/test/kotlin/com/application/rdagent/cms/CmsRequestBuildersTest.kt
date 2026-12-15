package com.application.rdagent.cms

import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItemFormat
import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Test

class CmsRequestBuildersTest {

    @Test
    fun buildFetchRequestMatchesWebJsonAndOmitsBlankOptionalFields() {
        val fields = listOf(
            AppListCmsBillersResponseItemsItemFieldsItem(
                id = "loan_account",
                label = "Loan account number",
                format = AppListCmsBillersResponseItemsItemFieldsItemFormat.DIGITS,
                required = true,
                minLength = 8,
                maxLength = 16,
            ),
            AppListCmsBillersResponseItemsItemFieldsItem(
                id = "mobile",
                label = "Customer mobile",
                format = AppListCmsBillersResponseItemsItemFieldsItemFormat.MOBILE,
                required = false,
                minLength = 10,
                maxLength = 10,
            ),
        )
        val req = CmsRequestBuilders.buildFetchRequest(
            billerId = "bajaj_finserv",
            fields = fields,
            values = mapOf("loan_account" to " 400012345678 ", "mobile" to "   "),
        )
        assertEquals(
            """{"billerId":"bajaj_finserv","fields":{"loan_account":"400012345678"}}""",
            AppJson.encodeToString(req),
        )
    }

    @Test
    fun buildQuoteAndPayRequestsMatchWebJson() {
        val quoteReq = CmsRequestBuilders.buildQuoteRequest(
            fetchRef = "11111111-1111-4111-8111-111111111111",
            amountPaise = 450_000L,
        )
        assertEquals(
            """{"fetchRef":"11111111-1111-4111-8111-111111111111","amount":450000}""",
            AppJson.encodeToString(quoteReq),
        )

        val payReq = CmsRequestBuilders.buildPayRequest(
            fetchRef = "11111111-1111-4111-8111-111111111111",
            amountPaise = 450_000L,
            expectedTotalPaise = 450_500L,
            tpin = "123456",
        )
        assertEquals(
            """{"fetchRef":"11111111-1111-4111-8111-111111111111","amount":450000,"expectedTotal":450500,"tpin":"123456"}""",
            AppJson.encodeToString(payReq),
        )
    }
}
