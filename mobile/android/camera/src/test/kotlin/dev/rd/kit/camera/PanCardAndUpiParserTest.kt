package dev.rd.kit.camera

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PanCardAndUpiParserTest {

    // Ported from sfrta panCardUtils.test.js
    @Test
    fun extractsPanNumberFromOcrText() {
        assertEquals(
            "ABCDE1234F",
            PanCardParser.extractPANNumber("Name: RAVI KUMAR\nPAN: abcde1234f"),
        )
        assertEquals(
            "ABCDE1234F",
            PanCardParser.extractPANNumber("PAN Card: ABCDE 1234 F"),
        )
        assertNull(PanCardParser.extractPANNumber("No PAN here"))
    }

    // Ported from sfrta panCardUtils.test.js
    @Test
    fun parsesValidPanQrPayloadsWithCommonLabelVariations() {
        val result = PanCardParser.parsePANCardQR(
            "Name: RAVI KUMAR\nFather Name: SURESH KUMAR\nDOB: 01/01/1990\nPAN: ABCDE1234F",
        )
        assertTrue(result.isValid)
        assertEquals("RAVI KUMAR", result.name)
        assertEquals("SURESH KUMAR", result.fatherName)
        assertEquals("01/01/1990", result.dateOfBirth)
        assertEquals("ABCDE1234F", result.panNumber)
    }

    // Ported from sfrta panCardUtils.test.js
    @Test
    fun parsesXmlStylePanQrPayloads() {
        val result = PanCardParser.parsePANCardQR(
            "<PAN><NAME>RAVI KUMAR</NAME><FATHERNAME>SURESH KUMAR</FATHERNAME><DOB>01/01/1990</DOB><PANNO>ABCDE1234F</PANNO></PAN>",
        )
        assertTrue(result.isValid)
        assertEquals("RAVI KUMAR", result.name)
        assertEquals("SURESH KUMAR", result.fatherName)
        assertEquals("01/01/1990", result.dateOfBirth)
        assertEquals("ABCDE1234F", result.panNumber)
    }

    @Test
    fun incompletePanQrMarksInvalid() {
        val result = PanCardParser.parsePANCardQR("Name: RAVI KUMAR\nPAN: ABCDE1234F")
        assertFalse(result.isValid)
        assertEquals("ABCDE1234F", result.panNumber)
    }

    @Test
    fun parsesUpiQrParams() {
        val parsed = UpiQrParser.parse("upi://pay?pa=merchant@upi&pn=Ravi%20Store&am=250.00&cu=INR&tr=REF123")
        assertNotNull(parsed)
        assertEquals("merchant@upi", parsed?.pa)
        assertEquals("Ravi Store", parsed?.pn)
        assertEquals("250.00", parsed?.am)
        assertEquals("INR", parsed?.cu)
        assertEquals("REF123", parsed?.tr)

        assertNull(UpiQrParser.parse("https://example.com"))
    }

    @Test
    fun ocrExtractorSupportsPanAndCustomRegex() {
        assertEquals("ABCDE1234F", OcrExtractor.extract("ID: abcde1234f", OcrExtractorKind.PAN))
        assertEquals("110001", OcrExtractor.extract("PIN: 110001", OcrExtractorKind.REGEX, "[0-9]{6}"))
    }
}
