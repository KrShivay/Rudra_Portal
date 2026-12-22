package dev.rd.kit.camera

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CameraRedactionTest {

    private val pan = PanCardParser.parsePANCardQR(
        "Name: RAVI KUMAR\nFather Name: SURESH KUMAR\nDOB: 01/01/1990\nPAN: ABCDE1234F",
    )
    private val upi = UpiQrParser.parse("upi://pay?pa=ravi@okbank&pn=Ravi%20Kumar&am=10")!!

    private fun assertRedacted(text: String, vararg secrets: String) {
        secrets.forEach { assertFalse("toString leaked '$it': $text", text.contains(it, ignoreCase = true)) }
        assertTrue(text.contains("redacted"))
    }

    @Test
    fun qrResultsDoNotPrintValues() {
        assertRedacted(pan.toString(), "ABCDE1234F", "RAVI", "SURESH", "1990")
        assertRedacted(upi.toString(), "ravi@okbank", "Ravi")
    }

    @Test
    fun metadataAndResultDoNotPrintScanOrOcrValues() {
        val metadata = CaptureMetadata(
            mode = CaptureMode.OCR,
            scanRaw = "PAN: ABCDE1234F",
            panQr = pan,
            upiQr = upi,
            ocrText = "ABCDE1234F RAVI KUMAR",
            ocrExtracted = "ABCDE1234F",
        )
        assertRedacted(metadata.toString(), "ABCDE1234F", "RAVI", "ravi@okbank")
        val success = CaptureResult.Success(files = listOf(CapturedFile(path = "/cache/a.jpg")), metadata = metadata)
        assertRedacted(success.toString(), "ABCDE1234F", "RAVI", "ravi@okbank")
    }
}
