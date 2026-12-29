package com.application.rdagent.common.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReceiptRowStyleTest {
    private fun styled(key: String, label: String = key, value: String = "x") =
        ReceiptRow(labelKey = key, label = label, value = value).toStyledKeyValueRow()

    @Test
    fun onlyRealIdentifiersAreMonospace() {
        listOf("payment_id", "bookingId", "bankRef", "provider_ref", "reference", "utr").forEach {
            assertTrue(it, styled(it).isMono)
        }
        listOf("biometric_pid", "service", "counterparty").forEach { assertFalse(it, styled(it).isMono) }
        assertFalse(styled("service", label = "Paid service").isMono)
    }

    @Test
    fun onlyTheFinalAmountIsATotal() {
        assertTrue(styled("total", value = "₹10.00").isTotal)
        assertFalse(styled("service", label = "Own network").isTotal)
        assertFalse(styled("total_charges", label = "Total charges").isTotal)
    }

    @Test
    fun longIdentifiersTakeTheFullWidth() {
        assertEquals(true, styled("payment_id", value = "a".repeat(36)).fullWidthValue)
        assertEquals(false, styled("payment_id", value = "a".repeat(12)).fullWidthValue)
    }
}
