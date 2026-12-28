package com.application.rdagent.common.session

import com.application.rdagent.common.api.generated.*
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.net.appProblem
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString

class AppAuthException(
    val code: String,
    override val message: String,
    val attemptsLeft: Long? = null,
    val requestId: String? = null,
    val status: Int? = null,
    /** The call that failed (HTTP method, route template without IDs) and the BFF problem reason; diagnostics only. */
    val method: String? = null,
    val route: String? = null,
    val reason: String? = null,
    /** This build is below the server's minimum: only set by login, unlock and biometric unlock. */
    val updateRequired: Boolean = false,
) : Exception(message) {
    // A 401 with a specific code (e.g. INVALID_CREDENTIALS on login) is not a lost session.
    val isSessionExpired: Boolean
        get() = code in SESSION_LOST_CODES || (status == 401 && code.startsWith("HTTP_"))
    val isSessionReplaced: Boolean
        get() = code == "SESSION_REPLACED" || reason == "SESSION_REPLACED"
}

class AppAuthApi(private val transport: AppTransport) {
    suspend fun captcha(): AppCaptchaResponse = get(AppRoutes.appCaptcha())

    suspend fun login(request: AppLoginRequest): AppLoginResponse =
        versionGated { post(AppRoutes.appLogin(), AppJson.encodeToString(request)) }

    suspend fun resendOtp(challengeId: String): AppOtpResendResponse =
        post(AppRoutes.appOtpResend(challengeId))

    suspend fun verifyOtp(challengeId: String, request: AppOtpVerifyRequest): AppOtpVerifyResponse =
        post(AppRoutes.appOtpVerify(challengeId), AppJson.encodeToString(request))

    suspend fun fallbackToSmsOtp(challengeId: String): AppOtpFallbackResponse =
        post(AppRoutes.appOtpFallback(challengeId))

    suspend fun recoverPassword(request: AppRecoverPasswordRequest): AppRecoverPasswordResponse =
        post(AppRoutes.appRecoverPassword(), AppJson.encodeToString(request))

    suspend fun verifyRecoveryPassword(request: AppVerifyRecoveryPasswordRequest): AppVerifyRecoveryPasswordResponse =
        post(AppRoutes.appVerifyRecoveryPassword(), AppJson.encodeToString(request))

    suspend fun resetPassword(request: AppResetPasswordRequest): AppResetPasswordResponse =
        post(AppRoutes.appResetPassword(), AppJson.encodeToString(request))

    suspend fun challenge(challengeId: String): AppChallengeResponse =
        get(AppRoutes.appChallenge(challengeId))

    suspend fun bindDevice(request: AppBindDeviceRequest): AppBindDeviceResponse =
        post(AppRoutes.appBindDevice(), AppJson.encodeToString(request))

    suspend fun setupPin(request: AppSetupPinRequest): AppSetupPinResponse =
        post(AppRoutes.appSetupPin(), AppJson.encodeToString(request))

    suspend fun nonce(request: AppNonceRequest): AppNonceResponse =
        post(AppRoutes.appNonce(), AppJson.encodeToString(request))

    suspend fun unlock(request: AppUnlockRequest): AppUnlockResponse =
        versionGated { post(AppRoutes.appUnlock(), AppJson.encodeToString(request)) }

    suspend fun unlockBiometric(request: AppBiometricUnlockRequest): AppBiometricUnlockResponse =
        versionGated { post(AppRoutes.appBiometricUnlock(), AppJson.encodeToString(request)) }

    suspend fun refresh(request: AppRefreshRequest): AppRefreshResponse =
        post(AppRoutes.appRefresh(), AppJson.encodeToString(request))

    suspend fun registerBiometric(
        request: AppRegisterBiometricRequest,
        headers: Map<String, String> = emptyMap(),
    ): AppRegisterBiometricResponse =
        post(AppRoutes.appRegisterBiometric(), AppJson.encodeToString(request), headers)

    suspend fun disableBiometric(headers: Map<String, String> = emptyMap()): AppDisableBiometricResponse =
        post(AppRoutes.appDisableBiometric(), headers = headers)

    suspend fun logout(headers: Map<String, String> = emptyMap()): AppLogoutResponse =
        post(AppRoutes.appLogout(), headers = headers)

    suspend fun session(headers: Map<String, String> = emptyMap()): AppSessionResponse =
        get(AppRoutes.appSession(), headers)

    private inline fun <Res> versionGated(call: () -> Res): Res = try {
        call()
    } catch (error: AppAuthException) {
        if (error.status != 426 || error.code != "APP_UPDATE_REQUIRED") throw error
        throw AppAuthException(
            error.code, error.message, requestId = error.requestId, status = error.status, updateRequired = true,
        )
    }

    private suspend inline fun <reified Res> get(
        route: AppRoute,
        headers: Map<String, String> = emptyMap(),
    ): Res = execute { transport.get(route.path, route.requiresAuth, headers) }

    private suspend inline fun <reified Res> post(
        route: AppRoute,
        body: String = "{}",
        headers: Map<String, String> = emptyMap(),
    ): Res = execute {
        transport.postJson(route.path, body, requiresAuth = route.requiresAuth, headers = headers)
    }

    private suspend inline fun <reified Res> execute(send: () -> RawHttpResponse): Res {
        val response = try {
            send()
        } catch (error: KitError) {
            throw error.appProblem().toAuthException(error as? KitError.SessionExpired)
        }
        response.appProblem()?.let { throw it.toAuthException() }
        return try {
            AppJson.decodeFromString<Res>(response.bodyText)
        } catch (_: SerializationException) {
            throw AppAuthException(
                "INVALID_RESPONSE",
                "Unexpected authentication response",
                requestId = response.requestId,
                status = response.status,
            )
        }
    }

    private fun AppProblem.toAuthException(expired: KitError.SessionExpired? = null): AppAuthException {
        val resolvedCode = code ?: "UNKNOWN_ERROR"
        return AppAuthException(
            resolvedCode, detail ?: resolvedCode, attemptsLeft, requestId, status?.toInt(),
            method = expired?.method, route = expired?.route, reason = expired?.reason ?: reason,
        )
    }
}

private val SESSION_LOST_CODES = setOf("SESSION_EXPIRED", "SESSION_REPLACED", "APP_DEVICE_PROOF_INVALID")
