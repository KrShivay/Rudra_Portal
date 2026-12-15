package com.application.rdagent.common.api

import com.application.rdagent.common.api.generated.AppLoginRequest
import com.application.rdagent.common.api.generated.AppLoginRequestCaptcha
import com.application.rdagent.common.api.generated.AppLoginResponse
import com.application.rdagent.common.api.generated.AppLoginResponseMethod
import com.application.rdagent.common.api.generated.AppLoginResponseSimBinding
import com.application.rdagent.common.api.generated.AppProblem
import com.application.rdagent.common.api.generated.AppRoutes
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GeneratedClientTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun decodesLoginWithSimBinding() {
        val response = json.decodeFromString<AppLoginResponse>(
            """
            {
              "challengeId": "00000000-0000-0000-0000-000000000001",
              "method": "sim_binding",
              "expiresIn": 60,
              "maskedMobile": "******1234",
              "simBinding": {"destination": "+15550001234", "payload": "binding-challenge"}
            }
            """.trimIndent(),
        )
        assertEquals(AppLoginResponseMethod.SIM_BINDING, response.method)
        assertEquals(60L, response.expiresIn)
        assertEquals(
            AppLoginResponseSimBinding("+15550001234", "binding-challenge"),
            response.simBinding,
        )
    }

    @Test
    fun decodesLoginWithoutSimBinding() {
        val response = json.decodeFromString<AppLoginResponse>(
            """
            {
              "challengeId": "00000000-0000-0000-0000-000000000001",
              "method": "sms_otp",
              "expiresIn": 60,
              "maskedMobile": "******1234"
            }
            """.trimIndent(),
        )
        assertEquals(AppLoginResponseMethod.SMS_OTP, response.method)
        assertNull(response.simBinding)
    }

    @Test
    fun encodesLoginWithContractKeys() {
        val request = AppLoginRequest(
            mobile = "9000001234",
            password = "example",
            captcha = AppLoginRequestCaptcha("00000000-0000-0000-0000-000000000002", "ABC"),
            installId = "example-install",
        )
        val encoded = json.parseToJsonElement(json.encodeToString(request)).jsonObject
        assertEquals(setOf("mobile", "password", "captcha", "installId"), encoded.keys)
        assertEquals(setOf("id", "answer"), encoded.getValue("captcha").jsonObject.keys)
    }

    @Test
    fun decodesPartialProblemWithExtraKeys() {
        val problem = json.decodeFromString<AppProblem>(
            """{"status":400,"code":"example","futureField":{"enabled":true}}""",
        )
        assertEquals(400L, problem.status)
        assertEquals("example", problem.code)
        assertNull(problem.requestId)
    }

    @Test
    fun encodesOtpVerificationPathSegment() {
        assertEquals(
            "/app/auth/v1/challenge/a%20b%2Fc/otp/verify",
            AppRoutes.appOtpVerify("a b/c").path,
        )
    }
}
