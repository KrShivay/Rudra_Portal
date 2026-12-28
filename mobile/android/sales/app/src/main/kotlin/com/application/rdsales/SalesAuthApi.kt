package com.application.rdsales

import com.application.rdsales.api.generated.FieldAuthBindDeviceRequest
import com.application.rdsales.api.generated.FieldAuthBindDeviceResponse
import com.application.rdsales.api.generated.FieldAuthCaptchaResponse
import com.application.rdsales.api.generated.FieldAuthLoginRequest
import com.application.rdsales.api.generated.FieldAuthLoginResponse
import com.application.rdsales.api.generated.FieldAuthLogoutResponse
import com.application.rdsales.api.generated.FieldAuthNonceRequest
import com.application.rdsales.api.generated.FieldAuthNonceResponse
import com.application.rdsales.api.generated.FieldAuthOtpResendResponse
import com.application.rdsales.api.generated.FieldAuthOtpVerifyRequest
import com.application.rdsales.api.generated.FieldAuthOtpVerifyResponse
import com.application.rdsales.api.generated.FieldAuthRefreshRequest
import com.application.rdsales.api.generated.FieldAuthRefreshResponse
import com.application.rdsales.api.generated.FieldHttpMethod
import com.application.rdsales.api.generated.FieldMeResponse
import com.application.rdsales.api.generated.FieldRoute
import com.application.rdsales.api.generated.FieldRoutes
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.session.SessionAuthException
import dev.rd.session.SessionJson
import dev.rd.session.SessionProblem
import dev.rd.session.SessionTransport
import dev.rd.session.sessionProblem
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString

class SalesAuthApi(private val transport: SessionTransport) {
    suspend fun captcha(): FieldAuthCaptchaResponse = execute(FieldRoutes.fieldAuthCaptcha())

    suspend fun login(request: FieldAuthLoginRequest): FieldAuthLoginResponse =
        execute(FieldRoutes.fieldAuthLogin(), SessionJson.encodeToString(request))

    suspend fun resendOtp(challengeId: String): FieldAuthOtpResendResponse =
        execute(FieldRoutes.fieldAuthOtpResend(challengeId))

    suspend fun verifyOtp(challengeId: String, request: FieldAuthOtpVerifyRequest): FieldAuthOtpVerifyResponse =
        execute(FieldRoutes.fieldAuthOtpVerify(challengeId), SessionJson.encodeToString(request))

    suspend fun bindDevice(request: FieldAuthBindDeviceRequest): FieldAuthBindDeviceResponse =
        execute(FieldRoutes.fieldAuthBindDevice(), SessionJson.encodeToString(request))

    suspend fun nonce(request: FieldAuthNonceRequest): FieldAuthNonceResponse =
        execute(FieldRoutes.fieldAuthNonce(), SessionJson.encodeToString(request))

    suspend fun refresh(request: FieldAuthRefreshRequest): FieldAuthRefreshResponse =
        execute(FieldRoutes.fieldAuthRefresh(), SessionJson.encodeToString(request))

    suspend fun logout(headers: Map<String, String>): FieldAuthLogoutResponse =
        execute(FieldRoutes.fieldAuthLogout(), headers = headers)

    suspend fun me(headers: Map<String, String>): FieldMeResponse =
        execute(FieldRoutes.fieldMe(), headers = headers)

    private suspend inline fun <reified Res> execute(
        route: FieldRoute,
        body: String = "{}",
        headers: Map<String, String> = emptyMap(),
    ): Res {
        val response = try {
            when (route.method) {
                FieldHttpMethod.GET -> transport.get(route.path, route.requiresAuth, headers)
                FieldHttpMethod.POST -> transport.postJson(route.path, body, null, route.requiresAuth, headers, route.requiresIntegrity)
                FieldHttpMethod.PUT -> transport.putJson(route.path, body, null, route.requiresAuth, headers, route.requiresIntegrity)
                FieldHttpMethod.PATCH -> transport.patchJson(route.path, body, null, route.requiresAuth, headers, route.requiresIntegrity)
                FieldHttpMethod.DELETE -> transport.delete(route.path, null, route.requiresAuth, headers, route.requiresIntegrity)
            }
        } catch (error: KitError) {
            throw error.toAuthException()
        }
        response.sessionProblem()?.let { throw it.toAuthException() }
        return try {
            SessionJson.decodeFromString<Res>(response.bodyText)
        } catch (_: SerializationException) {
            throw SessionAuthException(
                code = "INVALID_RESPONSE",
                message = "Unexpected response",
                requestId = response.requestId,
                status = response.status,
            )
        }
    }

    private fun KitError.toAuthException(): SessionAuthException {
        val problem = sessionProblem()
        val expired = this as? KitError.SessionExpired
        val rateLimited = this as? KitError.RateLimited
        val resolvedCode = problem.code ?: code
        return SessionAuthException(
            code = resolvedCode,
            message = problem.detail ?: message,
            attemptsLeft = problem.attemptsLeft,
            requestId = problem.requestId ?: requestId,
            status = problem.status?.toInt() ?: problemStatus,
            method = expired?.method,
            route = expired?.route,
            reason = expired?.reason ?: problem.reason,
            retryAfterSeconds = rateLimited?.retryAfterSeconds,
        )
    }

    private fun SessionProblem.toAuthException(): SessionAuthException {
        val resolvedCode = code ?: "UNKNOWN_ERROR"
        return SessionAuthException(
            code = resolvedCode,
            message = detail ?: resolvedCode,
            attemptsLeft = attemptsLeft,
            requestId = requestId,
            status = status?.toInt(),
            reason = reason,
        )
    }
}
