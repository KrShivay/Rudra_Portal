package dev.rd.kit.core.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RedactorTest {
    private fun assertMasked(input: String, secret: String) {
        val out = Redactor.redact(input)
        assertFalse("'$secret' leaked in '$out'", out.contains(secret))
        assertTrue(out.contains(Redactor.MASK))
    }

    @Test
    fun masksMobileNumbers() {
        assertMasked("call 9876543210 now", "9876543210")
        assertMasked("call +91 9876543210 now", "9876543210")
    }

    @Test
    fun masksAadhaarPanEmail() {
        assertMasked("aadhaar 2345 6789 0123 end", "6789")
        assertMasked("id 234567890123", "234567890123")
        assertMasked("pan ABCDE1234F ok", "ABCDE1234F")
        assertMasked("mail a.b+c@example.co.in ok", "example.co.in")
    }

    @Test
    fun masksBearerAndJwt() {
        assertMasked("Authorization header Bearer abc.DEF-123_x", "abc.DEF-123_x")
        assertMasked("t eyJhbGciOi.eyJzdWIiOiIx.sig_na-ture", "eyJhbGciOi")
    }

    @Test
    fun masksSensitiveKeyValues() {
        for (key in listOf("pin", "tpin", "otp", "password", "accessToken", "refreshToken", "mobileNumber")) {
            assertMasked("$key=SECRETVALUE", "SECRETVALUE")
            assertMasked("""{"$key":"SECRETVALUE"}""", "SECRETVALUE")
        }
    }

    @Test
    fun masksLongNumbers() {
        assertMasked("account 123456789012345", "123456789012345")
    }

    @Test
    fun keepsHarmlessText() {
        val text = "GET /app/session -> 401 in 42ms code=SESSION_EXPIRED"
        assertEquals(text, Redactor.redact(text))
        assertEquals("", Redactor.redact(null))
    }

    @Test
    fun redactValueMasksWholeValueForSensitiveKey() {
        assertEquals(Redactor.MASK, Redactor.redactValue("pin", "1234"))
        assertEquals("POST", Redactor.redactValue("method", "POST"))
    }

    @Test
    fun routeTemplateReplacesIds() {
        assertEquals("/app/otp/:id/verify", Redactor.routeTemplate("/app/otp/123456/verify"))
        assertEquals(
            "/app/x/:id",
            Redactor.routeTemplate("/app/x/123e4567-e89b-12d3-a456-426614174000?pin=1234"),
        )
        assertEquals("/app/session", Redactor.routeTemplate("/app/session"))
        assertEquals("/a/:id/b", Redactor.routeTemplate("/a/:id/b"))
    }
}
