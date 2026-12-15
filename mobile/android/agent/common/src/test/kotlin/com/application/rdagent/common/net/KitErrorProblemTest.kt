package com.application.rdagent.common.net

import dev.rd.kit.core.KitError
import org.junit.Assert.assertEquals
import org.junit.Test

class KitErrorProblemTest {
    @Test
    fun validationErrorKeepsTheBffCodeAndAttempts() {
        val error = KitError.Validation(
            fields = emptyMap(),
            message = "Wrong TPIN",
            requestId = "req-1",
            problemStatus = 422,
            problemBody = """{"code":"TPIN_INVALID","detail":"Wrong TPIN","attemptsLeft":2,"extra":true}""",
        )
        val problem = error.appProblem()
        assertEquals("TPIN_INVALID", problem.code)
        assertEquals(2L, problem.attemptsLeft)
        assertEquals(422L, problem.status)
        assertEquals("req-1", problem.requestId)
    }

    @Test
    fun unauthorizedLoginKeepsInvalidCredentials() {
        val error = KitError.SessionExpired(
            message = "Invalid credentials",
            problemStatus = 401,
            problemBody = """{"code":"INVALID_CREDENTIALS","requestId":"req-2"}""",
        )
        val problem = error.appProblem()
        assertEquals("INVALID_CREDENTIALS", problem.code)
        assertEquals("req-2", problem.requestId)
        assertEquals(401L, problem.status)
    }

    @Test
    fun networkErrorWithoutBodyFallsBackToKitCode() {
        assertEquals("NETWORK_ERROR", KitError.Network().appProblem().code)
    }
}
