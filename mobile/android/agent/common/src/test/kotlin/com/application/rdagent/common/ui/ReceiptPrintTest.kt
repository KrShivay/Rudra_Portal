package com.application.rdagent.common.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ReceiptPrintTest {

    private val sampleReceipt = ReceiptModel(
        title = "Recharge receipt",
        status = ReceiptStatus.SUCCESS,
        amountPaise = 29900L,
        rows = listOf(
            ReceiptRow("mobile", "Mobile", "9876543210"),
            ReceiptRow("operator", "Operator", "Airtel"),
        ),
        reference = "RCH-998877",
        occurredAtMillis = 1_765_432_200_000L,
        message = "Recharge successful.",
    )

    @Test
    fun printReceiptHandsOffToPrintManager() {
        val context = RuntimeEnvironment.getApplication()
        val ok = printReceipt(context, sampleReceipt, strings = AgentStrings.en)
        assertTrue(ok)
    }

    @Test
    fun rendersReceiptBitmapForHindiLabelsAndComputesA4AndThermalSlices() {
        val bitmap = renderReceiptBitmap(sampleReceipt, AgentStrings.hi)
        try {
            assertTrue(bitmap.width > 0 && bitmap.height > 0)

            val a4Slices = computePrintPageSlices(bitmap.width, bitmap.height, 595f, 842f)
            assertTrue(a4Slices.isNotEmpty())
            assertEquals(0, a4Slices.first().srcTop)
            assertEquals(bitmap.height, a4Slices.last().srcBottom)
            assertTrue(a4Slices.first().margin in 25f..36f)

            val thermalSlices = computePrintPageSlices(bitmap.width, bitmap.height, 164f, 842f)
            assertTrue(thermalSlices.isNotEmpty())
            assertEquals(0, thermalSlices.first().srcTop)
            assertEquals(bitmap.height, thermalSlices.last().srcBottom)
            assertTrue(thermalSlices.first().margin <= 12f)
        } finally {
            bitmap.recycle()
        }
    }
}
