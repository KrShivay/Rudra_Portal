package com.application.rdagent.common.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class MoneyTest {

    @Test
    fun formatRupeesUsesIndianGroupingAndTwoDecimals() {
        assertEquals("₹0.00", formatRupees(0L))
        assertEquals("₹0.01", formatRupees(1L))
        assertEquals("₹0.99", formatRupees(99L))
        assertEquals("₹99.00", formatRupees(9_900L))
        assertEquals("₹999.00", formatRupees(99_900L))
        assertEquals("₹1,000.00", formatRupees(100_000L))
        assertEquals("₹1,00,000.00", formatRupees(10_000_000L))
        assertEquals("₹1,23,456.50", formatRupees(12_345_650L))
        assertEquals("₹1,00,00,000.00", formatRupees(1_000_000_000L))
        assertEquals("₹12,34,567.89", formatRupees(123_456_789L))
        assertEquals("₹1,00,00,00,000.00", formatRupees(100_000_000_000L))
        assertEquals("-₹500.00", formatRupees(-50_000L))
    }

    @Test
    fun amountInWordsMatchesWebPort() {
        assertEquals("Zero rupees", amountInWords(0L))
        assertEquals("Zero rupees and one paisa", amountInWords(1L))
        assertEquals("Zero rupees and ninety-nine paise", amountInWords(99L))
        assertEquals("One rupee", amountInWords(100L))
        assertEquals("One rupee and one paisa", amountInWords(101L))
        assertEquals("Ninety-nine rupees", amountInWords(9_900L))
        assertEquals("One lakh rupees", amountInWords(10_000_000L))
        assertEquals("One crore rupees", amountInWords(1_000_000_000L))
        assertEquals(
            "Twelve lakh thirty-four thousand five hundred sixty-seven rupees and eighty-nine paise",
            amountInWords(123_456_789L),
        )
        assertEquals(
            "One hundred crore rupees",
            amountInWords(100_000_000_000L),
        )
        assertEquals(
            "One thousand two hundred thirty-four crore fifty-six lakh seventy-eight thousand nine hundred one rupees and twenty-three paise",
            amountInWords(1_234_567_890_123L),
        )
        assertEquals("", amountInWords(-1L))
    }

    @Test
    fun amountInWordsSupportsHindiIndianNumbering() {
        assertEquals("शून्य रुपये", amountInWords(0L, "hi"))
        assertEquals("एक रुपया और एक पैसा", amountInWords(101L, "hi"))
        assertEquals("पाँच सौ दो रुपये और पचास पैसे", amountInWords(50_250L, "hi"))
        assertEquals("एक लाख रुपये", amountInWords(10_000_000L, "hi"))
        assertEquals("एक करोड़ रुपये", amountInWords(1_000_000_000L, "hi"))
        assertEquals("", amountInWords(-1L, "hi"))
    }
}
