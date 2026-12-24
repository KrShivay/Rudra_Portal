package com.application.rdagent.common.session

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AppAuthExceptionTest {
    private fun error(code: String, status: Int?) = AppAuthException(code, "x", status = status)

    @Test
    fun lostSessionCodesClearTheSession() {
        assertTrue(error("SESSION_EXPIRED", 401).isSessionExpired)
        assertTrue(error("SESSION_REPLACED", 401).isSessionExpired)
        assertTrue(error("SESSION_REPLACED", 401).isSessionReplaced)
        assertTrue(AppAuthException("SESSION_EXPIRED", "x", status = 401, reason = "SESSION_REPLACED").isSessionReplaced)
        assertTrue(error("APP_DEVICE_PROOF_INVALID", 401).isSessionExpired)
        assertTrue(error("HTTP_401", 401).isSessionExpired)
    }

    @Test
    fun specific401CodesAndPinErrorsDoNot() {
        assertFalse(error("INVALID_CREDENTIALS", 401).isSessionExpired)
        assertFalse(error("TEMPORARY_PASSWORD_EXPIRED", 401).isSessionExpired)
        assertFalse(error("APP_PIN_INVALID", 422).isSessionExpired)
        assertFalse(error("APP_PIN_LOCKED", 423).isSessionExpired)
    }
}
