package com.application.rdagent.credit

import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Test

class CreditRequestBuilderTest {

    @Test
    fun nonCashRequestMatchesWebJsonWithTpinAndBranchFields() {
        val actual = buildCreditCreateRequestJson(
            accountId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
            mode = "neft",
            amountPaise = 500_050L,
            depositDate = "2026-12-12",
            utr = "  utr123456  ",
            branchName = "  Connaught Place  ",
            branchCode = " CP001 ",
            remarks = "  Morning float  ",
            slipId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
            tpin = "123456",
        )
        val expected = AppJson.parseToJsonElement(
            """
            {
              "accountId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
              "mode": "neft",
              "amount": 500050,
              "depositDate": "2026-12-12",
              "utr": "UTR123456",
              "branchName": "Connaught Place",
              "branchCode": "CP001",
              "remarks": "Morning float",
              "slipId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
              "tpin": "123456"
            }
            """.trimIndent(),
        ) as JsonObject
        assertEquals(expected, actual)
    }

    @Test
    fun cashRequestMatchesWebJsonWithoutUtr() {
        val actual = buildCreditCreateRequestJson(
            accountId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
            mode = "cash",
            amountPaise = 100_000L,
            depositDate = "2026-12-12",
            utr = "SHOULD_OMIT",
            branchName = "  Sansad Marg  ",
            branchCode = "SM12",
            remarks = "Cash deposit",
            slipId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
            tpin = "654321",
        )
        val expected = AppJson.parseToJsonElement(
            """
            {
              "accountId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
              "mode": "cash",
              "amount": 100000,
              "depositDate": "2026-12-12",
              "branchName": "Sansad Marg",
              "branchCode": "SM12",
              "remarks": "Cash deposit",
              "slipId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
              "tpin": "654321"
            }
            """.trimIndent(),
        ) as JsonObject
        assertEquals(expected, actual)
    }

    @Test
    fun editRequestSupportsClearingUtrOnCash() {
        val actual = buildCreditEditRequestJson(
            depositDate = "2026-12-12",
            branchName = "Main Branch",
            branchCode = "MB01",
            remarks = "Updated cash deposit",
            clearUtr = true,
            slipId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
            tpin = "112233",
        )
        val expected = AppJson.parseToJsonElement(
            """
            {
              "depositDate": "2026-12-12",
              "branchName": "Main Branch",
              "branchCode": "MB01",
              "remarks": "Updated cash deposit",
              "utr": null,
              "slipId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
              "tpin": "112233"
            }
            """.trimIndent(),
        ) as JsonObject
        assertEquals(expected, actual)
    }
}
