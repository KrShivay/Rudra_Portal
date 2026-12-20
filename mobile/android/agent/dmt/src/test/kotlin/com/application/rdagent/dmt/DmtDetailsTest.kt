package com.application.rdagent.dmt

import com.application.rdagent.common.api.generated.AppLookupDmtIfscResponse
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DmtDetailsTest {

    @Test
    fun transferQuoteRequestMatchesWebJson() {
        val actual = DmtValidation.buildTransferQuoteRequest(
            senderMobile = "9876543210",
            amountPaise = 100_000L,
            mode = DmtMode.IMPS,
        )
        val expected = Json.parseToJsonElement(
            """{"kind":"transfer","senderMobile":"9876543210","amount":100000,"mode":"imps"}""",
        )
        assertEquals(expected, actual)
    }

    @Test
    fun verifyQuoteRequestMatchesWebJson() {
        val actual = DmtValidation.buildVerifyQuoteRequest("9876543210")
        val expected = Json.parseToJsonElement(
            """{"kind":"verify","senderMobile":"9876543210"}""",
        )
        assertEquals(expected, actual)
    }

    @Test
    fun transferTransactionDetailsMatchWebJson() {
        val actual = DmtValidation.buildTransferTransactionDetails(
            senderMobile = "9876543210",
            beneficiaryId = "bene-1",
            mode = DmtMode.NEFT,
            quoteRef = "q-123",
        )
        val expected = Json.parseToJsonElement(
            """{"kind":"transfer","senderMobile":"9876543210","beneficiaryId":"bene-1","mode":"neft","quoteRef":"q-123"}""",
        )
        assertEquals(expected, actual)
    }

    @Test
    fun verifyDraftTransactionDetailsMatchWebJson() {
        val actual = DmtValidation.buildVerifyDraftTransactionDetails(
            senderMobile = "9876543210",
            name = "Neha Gupta",
            accountNumber = "123456789012",
            ifsc = "SBIN0000001",
        )
        val expected = Json.parseToJsonElement(
            """{"kind":"verify","senderMobile":"9876543210","account":{"name":"Neha Gupta","accountNumber":"123456789012","ifsc":"SBIN0000001"}}""",
        )
        assertEquals(expected, actual)
    }

    @Test
    fun verifyExistingTransactionDetailsMatchWebJson() {
        val actual = DmtValidation.buildVerifyExistingTransactionDetails(
            senderMobile = "9876543210",
            beneficiaryId = "bene-2",
        )
        val expected = Json.parseToJsonElement(
            """{"kind":"verify","senderMobile":"9876543210","beneficiaryId":"bene-2"}""",
        )
        assertEquals(expected, actual)
    }

    @Test
    fun amountAndBeneficiaryValidationMatchWebRules() {
        assertEquals(100050L, DmtValidation.parseRupeesToPaise("1000.50"))
        assertNull(DmtValidation.parseRupeesToPaise("abc"))

        val (lowErr, _) = DmtValidation.validateAmount("0.50", 500_000L, 500_000L)
        assertNotNull(lowErr)

        val (belowMinErr, belowMinPaise) = DmtValidation.validateAmount("99.99", 500_000L, 500_000L)
        assertEquals("Enter an amount of at least ₹100 with up to two decimal places.", belowMinErr)
        assertNull(belowMinPaise)

        val (hiErr, _) = DmtValidation.validateAmount("99.99", 500_000L, 500_000L, DmtStrings.hi)
        assertEquals(DmtStrings.hi.amountMinError, hiErr)

        val (minOkErr, minOkPaise) = DmtValidation.validateAmount("100", 500_000L, 500_000L)
        assertNull(minOkErr)
        assertEquals(10_000L, minOkPaise)

        val (limitErr, _) = DmtValidation.validateAmount("6000", 500_000L, 1_000_000L)
        assertNotNull(limitErr)

        val (balErr, _) = DmtValidation.validateAmount("6000", 1_000_000L, 500_000L)
        assertNotNull(balErr)

        val (okErr, okPaise) = DmtValidation.validateAmount("1000", 1_000_000L, 1_000_000L)
        assertNull(okErr)
        assertEquals(100_000L, okPaise)

        val mismatch = DmtValidation.validateBeneficiaryDraft(
            name = "Neha",
            account = "123456789",
            confirmAccount = "987654321",
            ifsc = "SBIN0000001",
            ifscLookup = AppLookupDmtIfscResponse("SBIN0000001", "SBI", "Main"),
            ifscNotFound = false,
        )
        assertTrue(mismatch.hasErrors)
        assertEquals("The account numbers do not match.", mismatch.confirmAccountNumber)
    }

    @Test
    fun aadhaarVerhoeffAndMaskedNumber() {
        assertNull(DmtValidation.aadhaarError("999999990019"))
        assertNotNull(DmtValidation.aadhaarError("123456789012"))
        assertEquals("••••3210", maskedNumber("9876543210"))
    }
}
