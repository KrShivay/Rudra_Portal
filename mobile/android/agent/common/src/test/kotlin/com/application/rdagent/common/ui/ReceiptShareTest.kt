package com.application.rdagent.common.ui

import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ReceiptShareTest {

    @Test
    fun createsPngUnderCacheReceiptsWithFileProviderUriAndPrunesOldFiles() {
        val context = RuntimeEnvironment.getApplication()
        val now = 1_765_432_200_000L
        val dir = File(context.cacheDir, "receipts").apply { mkdirs() }

        val stale = File(dir, "old-receipt.png").apply {
            writeBytes(byteArrayOf(1, 2, 3))
            setLastModified(now - 2L * 24L * 60L * 60L * 1000L)
        }
        val recent = File(dir, "recent-receipt.png").apply {
            writeBytes(byteArrayOf(4, 5, 6))
            setLastModified(now - 60_000L)
        }

        val receipt = ReceiptModel(
            title = "BBPS receipt",
            status = ReceiptStatus.SUCCESS,
            amountPaise = 124550L,
            rows = listOf(
                ReceiptRow("biller", "Biller", "BESCOM"),
                ReceiptRow("consumer", "Consumer number", "1002938475"),
                ReceiptRow("aadhaar", "Aadhaar", "XXXX XXXX 9999"),
            ),
            reference = "BBPS-12345",
            occurredAtMillis = now,
            message = "Bill paid successfully.",
        )

        val uri = createReceiptImageUri(context, receipt, nowMillis = now)

        assertEquals("content", uri.scheme)
        assertEquals("${context.packageName}.rdagent.receipts", uri.authority)

        val created = File(dir, "BBPS-12345.png")
        assertTrue("Expected receipt PNG at $created", created.exists())
        assertTrue("Expected non-empty PNG", created.length() > 0L)
        assertFalse("Expected stale receipt file to be pruned", stale.exists())
        assertTrue("Expected recent receipt file to remain", recent.exists())

        shareReceipt(context, uri)
        val started = shadowOf(context).nextStartedActivity
        assertEquals(Intent.ACTION_CHOOSER, started.action)
        @Suppress("DEPRECATION")
        val target = started.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
        assertEquals(Intent.ACTION_SEND, target?.action)
        assertEquals("image/png", target?.type)
        assertTrue((target?.flags ?: 0) and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
    }
}
