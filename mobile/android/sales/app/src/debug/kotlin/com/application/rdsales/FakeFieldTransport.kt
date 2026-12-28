package com.application.rdsales

import com.application.rdsales.api.generated.FieldAuthBindDeviceResponse
import com.application.rdsales.api.generated.FieldAuthCaptchaResponse
import com.application.rdsales.api.generated.FieldAuthLoginRequest
import com.application.rdsales.api.generated.FieldAuthLoginResponse
import com.application.rdsales.api.generated.FieldAuthLogoutResponse
import com.application.rdsales.api.generated.FieldAuthNonceResponse
import com.application.rdsales.api.generated.FieldAuthOtpResendResponse
import com.application.rdsales.api.generated.FieldAuthOtpVerifyRequest
import com.application.rdsales.api.generated.FieldAuthOtpVerifyResponse
import com.application.rdsales.api.generated.FieldAuthRefreshResponse
import com.application.rdsales.api.generated.FieldMeResponse
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import java.util.UUID
import kotlinx.serialization.encodeToString

/**
 * Debug-only in-memory fake transport for field routes.
 * Captcha answer: `5`, OTP: `123456`.
 * Enforces X-Geo presence on every `/field` route except `/field/auth/v1/captcha`.
 */
class FakeFieldTransport(
    private val geoProvider: () -> GeoFix? = { null },
    private val onLocationRequired: () -> Unit = {},
) : SessionTransport {
    private var sendsLeft = 2L

    private fun checkGeo(pathOrUrl: String): RawHttpResponse? {
        if (pathOrUrl == "/field/auth/v1/captcha") return null
        val fix = geoProvider()
        if (fix == null) {
            onLocationRequired()
            return problem(428, "LOCATION_REQUIRED", "Location is required to continue.")
        }
        if (fix.mock) {
            return problem(422, "LOCATION_MOCKED", "Mock location is not allowed.")
        }
        return null
    }

    override suspend fun get(
        pathOrUrl: String,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        checkGeo(pathOrUrl)?.let { return it }
        return when (pathOrUrl) {
            "/field/auth/v1/captcha" -> ok(
                SessionJson.encodeToString(
                    FieldAuthCaptchaResponse(
                        id = UUID.randomUUID().toString(),
                        image = "2 + 3 = ?",
                        length = 1,
                        expiresIn = 300,
                    ),
                ),
            )
            "/field/me/v1/" -> ok(
                SessionJson.encodeToString(
                    FieldMeResponse(
                        employeeId = "11111111-1111-4111-8111-111111111111",
                        employeeCode = "EMP001",
                        name = "Asha Verma",
                        levelLabel = "Field Officer",
                        permissions = emptyList(),
                        maskedMobile = "******4321",
                    ),
                ),
            )
            else -> problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")
        }
    }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        checkGeo(pathOrUrl)?.let { return it }
        return when {
            pathOrUrl == "/field/auth/v1/login" -> {
                val req = SessionJson.decodeFromString(FieldAuthLoginRequest.serializer(), jsonBody)
                if (req.captcha.answer.trim() != "5") {
                    problem(422, "CAPTCHA_INVALID", "Enter the security code shown.")
                } else {
                    sendsLeft = 2L
                    ok(
                        SessionJson.encodeToString(
                            FieldAuthLoginResponse(
                                expiresIn = 300,
                                resendIn = 30,
                                sendsLeft = sendsLeft,
                                challengeId = UUID.randomUUID().toString(),
                                maskedMobile = "******${req.mobile.takeLast(4)}",
                            ),
                        ),
                    )
                }
            }
            pathOrUrl.startsWith("/field/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/resend") -> {
                if (sendsLeft <= 0) {
                    problem(429, "RATE_LIMITED", "No OTP resends left.")
                } else {
                    sendsLeft -= 1
                    ok(SessionJson.encodeToString(FieldAuthOtpResendResponse(300, 30, sendsLeft)))
                }
            }
            pathOrUrl.startsWith("/field/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/verify") -> {
                val req = SessionJson.decodeFromString(FieldAuthOtpVerifyRequest.serializer(), jsonBody)
                if (req.code != "123456") {
                    problem(422, "OTP_INVALID", "Incorrect OTP. Please try again.")
                } else {
                    ok(SessionJson.encodeToString(FieldAuthOtpVerifyResponse("verified")))
                }
            }
            pathOrUrl == "/field/auth/v1/device" -> ok(
                SessionJson.encodeToString(
                    FieldAuthBindDeviceResponse(
                        accessToken = "slfa_" + "a".repeat(43),
                        refreshToken = "slfr_" + "r".repeat(43),
                        expiresIn = 600,
                        employeeCode = "EMP001",
                        deviceId = UUID.randomUUID().toString(),
                    ),
                ),
            )
            pathOrUrl == "/field/auth/v1/nonce" -> ok(
                SessionJson.encodeToString(
                    FieldAuthNonceResponse(
                        nonceId = UUID.randomUUID().toString(),
                        nonce = "debug-nonce",
                        expiresIn = 60,
                    ),
                ),
            )
            pathOrUrl == "/field/auth/v1/refresh" -> ok(
                SessionJson.encodeToString(
                    FieldAuthRefreshResponse(
                        accessToken = "slfa_" + "b".repeat(43),
                        refreshToken = "slfr_" + "s".repeat(43),
                        expiresIn = 600,
                        employeeCode = "EMP001",
                    ),
                ),
            )
            pathOrUrl == "/field/auth/v1/logout" -> ok(
                SessionJson.encodeToString(FieldAuthLogoutResponse("ok")),
            )
            else -> problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")
        }
    }

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = checkGeo(pathOrUrl) ?: problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = checkGeo(pathOrUrl) ?: problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")

    private fun ok(body: String) = RawHttpResponse(
        status = 200,
        body = body.toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "debug-req",
        durationMs = 0L,
    )

    private fun problem(status: Int, code: String, detail: String) = RawHttpResponse(
        status = status,
        body = """{"status":$status,"code":"$code","detail":"$detail","requestId":"debug-req"}""".toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "debug-req",
        durationMs = 0L,
    )
}
