package com.application.rdagent

import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequest
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsRequestDocument
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsResponse
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsResponseDocumentsItem
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.api.generated.AppBindDeviceRequest
import com.application.rdagent.common.api.generated.AppBindDeviceResponse
import com.application.rdagent.common.api.generated.AppBindDeviceResponsePin
import com.application.rdagent.common.api.generated.AppBiometricUnlockResponse
import com.application.rdagent.common.api.generated.AppCaptchaResponse
import com.application.rdagent.common.api.generated.AppChallengeResponse
import com.application.rdagent.common.api.generated.AppChallengeResponseStatus
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppDisableBiometricResponse
import com.application.rdagent.common.api.generated.AppFetchBbpsBillRequest
import com.application.rdagent.common.api.generated.AppFetchBbpsBillResponse
import com.application.rdagent.common.api.generated.AppGetBbpsConsentResponse
import com.application.rdagent.common.api.generated.AppGetBbpsConsentResponseStatus
import com.application.rdagent.common.api.generated.AppGetDthCustomerInfoRequest
import com.application.rdagent.common.api.generated.AppGetDthCustomerInfoResponse
import com.application.rdagent.common.api.generated.AppGetRechargeSuggestionsResponse
import com.application.rdagent.common.api.generated.AppGetRechargeSuggestionsResponseLast
import com.application.rdagent.common.api.generated.AppGetRechargeSuggestionsResponsePopularItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponse
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemAmountRule
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemParamsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemParamsItemOptionsItem
import com.application.rdagent.common.api.generated.AppListBbpsCategoriesResponse
import com.application.rdagent.common.api.generated.AppListBbpsCategoriesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintReasonsResponse
import com.application.rdagent.common.api.generated.AppListBbpsComplaintReasonsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponse
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListOttPlansResponse
import com.application.rdagent.common.api.generated.AppListOttPlansResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargeCirclesResponse
import com.application.rdagent.common.api.generated.AppListRechargeCirclesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponse
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListRechargePlansResponse
import com.application.rdagent.common.api.generated.AppListRechargePlansResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupPostalCodeResponse
import com.application.rdagent.common.api.generated.AppLookupPostalCodeResponseOfficesItem
import com.application.rdagent.common.api.generated.AppLookupRechargeNumberRequest
import com.application.rdagent.common.api.generated.AppLookupRechargeNumberResponse
import com.application.rdagent.common.api.generated.AppQuoteBbpsPaymentRequest
import com.application.rdagent.common.api.generated.AppQuoteBbpsPaymentResponse
import com.application.rdagent.common.api.generated.AppRaiseBbpsComplaintRequest
import com.application.rdagent.common.api.generated.AppSubmitBbpsConsentResponse
import com.application.rdagent.common.api.generated.AppSubmitBbpsConsentResponseStatus
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponse
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseLast7DaysItem
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseServiceMixItem
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseServiceMixItemService
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseToday
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseYesterday
import com.application.rdagent.common.api.generated.AppGetHomeResponse
import com.application.rdagent.common.api.generated.AppGetHomeResponseBannersItem
import com.application.rdagent.common.api.generated.AppGetHomeResponseNoticesItem
import com.application.rdagent.common.api.generated.AppGetHomeResponseNoticesItemSeverity
import com.application.rdagent.common.api.generated.AppGetHomeResponseRecentTransactionsItem
import com.application.rdagent.common.api.generated.AppGetHomeResponseRecentTransactionsItemService
import com.application.rdagent.common.api.generated.AppGetHomeResponseRecentTransactionsItemState
import com.application.rdagent.common.api.generated.AppGetHomeResponseTilesItem
import com.application.rdagent.common.api.generated.AppGetHomeResponseTilesItemCode
import com.application.rdagent.common.api.generated.AppGetProfileDetailsResponse
import com.application.rdagent.common.api.generated.AppGetProfileDetailsResponseAddress
import com.application.rdagent.common.api.generated.AppGetProfileResponse
import com.application.rdagent.common.api.generated.AppGetProfileResponseFactors
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItem
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseAepsReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseAepsReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseBbpsReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtReceiptMode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseService
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptMode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppGetWalletResponse
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponse
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItem
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListReportResponse
import com.application.rdagent.common.api.generated.AppListReportResponseCounts
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItem
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemMode
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemState
import com.application.rdagent.common.api.generated.AppListReportResponseService
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppLoginRequest
import com.application.rdagent.common.api.generated.AppLoginResponse
import com.application.rdagent.common.api.generated.AppLoginResponseMethod
import com.application.rdagent.common.api.generated.AppLoginResponseSimBinding
import com.application.rdagent.common.api.generated.AppLogoutResponse
import com.application.rdagent.common.api.generated.AppNonceResponse
import com.application.rdagent.common.api.generated.AppOtpResendResponse
import com.application.rdagent.common.api.generated.AppOtpVerifyRequest
import com.application.rdagent.common.api.generated.AppOtpVerifyResponse
import com.application.rdagent.common.api.generated.AppProblem
import com.application.rdagent.common.api.generated.AppRefreshResponse
import com.application.rdagent.common.api.generated.AppRegisterBiometricResponse
import com.application.rdagent.common.api.generated.AppSessionResponse
import com.application.rdagent.common.api.generated.AppSessionResponseEntitlementsItem
import com.application.rdagent.common.api.generated.AppSetupPinRequest
import com.application.rdagent.common.api.generated.AppSetupPinResponse
import com.application.rdagent.common.api.generated.AppUnlockRequest
import com.application.rdagent.common.api.generated.AppUnlockResponse
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Debug-only in-memory fake for `/app/auth/v1/…` and placeholder wallet/dashboard reads.
 * Excluded from release builds (verified by `ReleaseBackendAbsenceTest`).
 *
 * Defaults:
 * - Captcha challenge: PNG image → answer `12345`
 * - OTP code: `123456`
 * - Agent code: `10000001`
 * - Terms of use not yet accepted: password `newterms` (accepted for every other sign-in)
 * - Old build (`APP_UPDATE_REQUIRED`): password `oldapp`, or app PIN `426426` on unlock
 */
private const val FAKE_CAPTCHA_IMAGE =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

class FakeAppTransport : AppTransport {
    private val lock = Any()
    private val requestCounter = AtomicInteger(1)
    private var lastCaptchaId: String? = null
    private var activeChallengeId: String? = null
    private var challengeVerified = false
    private var otpAttemptsLeft = 3
    private var otpSendsLeft = 3
    private var maskedMobile = "XXXXXX3210"
    private var boundDeviceId: String? = null
    private var savedPin: String? = null
    private var pinAttemptsLeft = 3
    private var biometricEnabled = false
    private var lastAccessToken: String? = null
    private var lastRefreshToken: String? = null

    var simBindingMode: Boolean = false
    var tpinSetupRequired: Boolean = false
    var simulateDashboardError: Boolean = false
    var emptyDashboardDay: Boolean = false
    private var termsAcceptedVersion: String? = "2.0"
    private var referralTermsAcceptedVersion: String? = "1.0"
    private var tpinAttemptsLeft = 3
    var bbpsConsentAccepted: Boolean = false
    private val idempotencyResponses = mutableMapOf<String, AppCreateTransactionResponse>()
    private val fakeTransactions = mutableMapOf<String, AppGetTransactionResponse>()
    private val pollCounts = mutableMapOf<String, Int>()
    private val fakeBbpsComplaints = mutableListOf<AppListBbpsComplaintsResponseItemsItem>()

    fun reset() = synchronized(lock) {
        fakeRouteGroups.forEach { it.reset() }
        lastCaptchaId = null
        activeChallengeId = null
        challengeVerified = false
        otpAttemptsLeft = 3
        otpSendsLeft = 3
        boundDeviceId = null
        savedPin = null
        pinAttemptsLeft = 3
        biometricEnabled = false
        lastAccessToken = null
        lastRefreshToken = null
        simulateDashboardError = false
        emptyDashboardDay = false
        termsAcceptedVersion = "2.0"
        referralTermsAcceptedVersion = "1.0"
        tpinAttemptsLeft = 3
        bbpsConsentAccepted = false
        idempotencyResponses.clear()
        fakeTransactions.clear()
        pollCounts.clear()
        fakeBbpsComplaints.clear()
    }

    override suspend fun get(
        pathOrUrl: String,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = synchronized(lock) {
        fakeRouteGroups.firstNotNullOfOrNull { it.handle("GET", pathOrUrl, null, null) }?.let { return@synchronized it }
        when {
            pathOrUrl == "/app/auth/v1/captcha" -> {
                val id = UUID.randomUUID().toString()
                lastCaptchaId = id
                ok(
                    AppJson.encodeToString(
                        AppCaptchaResponse(
                            id = id,
                            image = FAKE_CAPTCHA_IMAGE,
                            length = 5,
                            expiresIn = 300,
                        ),
                    ),
                )
            }
            pathOrUrl.startsWith("/app/auth/v1/challenge/") -> {
                val challengeId = pathOrUrl.removePrefix("/app/auth/v1/challenge/")
                val status = when {
                    challengeId != activeChallengeId -> AppChallengeResponseStatus.EXPIRED
                    challengeVerified -> AppChallengeResponseStatus.VERIFIED
                    else -> AppChallengeResponseStatus.PENDING
                }
                ok(AppJson.encodeToString(AppChallengeResponse(status = status)))
            }
            pathOrUrl == "/app/auth/v1/session" -> {
                if (!hasValidBearer(headers)) {
                    return@synchronized problem(401, "SESSION_EXPIRED", "Your session has expired. Please sign in again.")
                }
                val deviceId = boundDeviceId ?: UUID.randomUUID().toString()
                ok(
                    AppJson.encodeToString(
                        AppSessionResponse(
                            agentCode = FAKE_AGENT_CODE,
                            name = "Demo Agent",
                            maskedMobile = maskedMobile,
                            deviceId = deviceId,
                            required = if (tpinSetupRequired) listOf("tpin_setup") else emptyList(),
                            biometricEnabled = biometricEnabled,
                            entitlements = FAKE_SERVICES.map {
                                AppSessionResponseEntitlementsItem(serviceCode = it, enabled = true)
                            },
                            moneyBlockedUntil = null,
                            termsAccepted = termsAcceptedVersion == "2.0",
                        ),
                    ),
                )
            }
            pathOrUrl.startsWith("/app/wallet/v1/wallet/statement") -> handleWalletStatement(pathOrUrl)
            pathOrUrl.startsWith("/app/wallet/v1/wallet") -> handleWallet()
            pathOrUrl.startsWith("/app/dashboard/v1/dashboard/summary") -> handleDashboardSummary()
            pathOrUrl.startsWith("/app/dashboard/v1/home") -> handleHome()
            pathOrUrl.startsWith("/app/dashboard/v1/profile") -> handleProfile()
            pathOrUrl.startsWith("/app/profile/v1/me/profile/details") -> handleProfileDetails()
            pathOrUrl.startsWith("/app/profile/v1/me/profile/terms") -> handleProfileTerms()
            pathOrUrl.startsWith("/app/reports/v1/reports") -> handleReports(pathOrUrl)
            pathOrUrl.startsWith("/app/recharge/v1/operators") -> handleRechargeOperators(pathOrUrl)
            pathOrUrl.startsWith("/app/recharge/v1/circles") -> handleRechargeCircles()
            pathOrUrl.startsWith("/app/recharge/v1/suggestions") -> handleRechargeSuggestions()
            pathOrUrl.startsWith("/app/recharge/v1/ott/plans") -> handleOttPlans()
            pathOrUrl.startsWith("/app/recharge/v1/plans") -> handleRechargePlans()
            pathOrUrl.startsWith("/app/bbps/v1/consent") -> handleGetBbpsConsent()
            pathOrUrl.startsWith("/app/bbps/v1/categories") -> handleBbpsCategories()
            pathOrUrl.startsWith("/app/bbps/v1/billers") -> handleBbpsBillers(pathOrUrl)
            pathOrUrl.startsWith("/app/bbps/v1/complaints/reasons") -> handleBbpsComplaintReasons()
            pathOrUrl.startsWith("/app/bbps/v1/complaints") -> handleListBbpsComplaints(pathOrUrl)
            pathOrUrl.startsWith("/app/profile/v1/me/profile/postal/") -> handlePostalLookup(pathOrUrl)
            pathOrUrl.startsWith("/app/transactions/v1/transactions/") -> handleGetTransaction(pathOrUrl)
            pathOrUrl.startsWith("/app/transactions/v1/transactions") -> handleListTransactions()
            else -> ok("{}")
        }
    }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = synchronized(lock) {
        fakeRouteGroups.firstNotNullOfOrNull { it.handle("POST", pathOrUrl, jsonBody, idempotencyKey) }
            ?.let { return@synchronized it }
        when {
            pathOrUrl == "/app/auth/v1/login" -> handleLogin(jsonBody)
            pathOrUrl == "/app/auth/v1/recover/password" -> ok(
                """{"id":"${UUID.randomUUID()}","expiresIn":300,"resendIn":30,"sendsLeft":2}""",
            )
            pathOrUrl == "/app/auth/v1/recover/password/verify" -> ok(
                """{"resetToken":"${"r".repeat(43)}","expiresIn":300}""",
            )
            pathOrUrl == "/app/auth/v1/recover/password/reset" -> {
                boundDeviceId = null
                savedPin = null
                biometricEnabled = false
                lastAccessToken = null
                lastRefreshToken = null
                ok("""{"status":"ok"}""")
            }
            pathOrUrl.startsWith("/app/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/resend") -> handleResend()
            pathOrUrl.startsWith("/app/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/verify") -> handleVerifyOtp(jsonBody)
            pathOrUrl.startsWith("/app/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/fallback") -> handleResend()
            pathOrUrl == "/app/push/v1/push-tokens" -> ok("""{"status":"ok"}""")
            pathOrUrl == "/app/auth/v1/device" -> handleBindDevice(jsonBody)
            pathOrUrl == "/app/auth/v1/pin/setup" -> handleSetupPin(jsonBody)
            pathOrUrl == "/app/auth/v1/nonce" -> ok(
                AppJson.encodeToString(
                    AppNonceResponse(
                        nonceId = UUID.randomUUID().toString(),
                        nonce = UUID.randomUUID().toString().replace("-", ""),
                        expiresIn = 60,
                    ),
                ),
            )
            pathOrUrl == "/app/auth/v1/unlock" -> handleUnlock(jsonBody)
            pathOrUrl == "/app/auth/v1/unlock/biometric" -> {
                val (access, refresh) = issueTokens()
                ok(
                    AppJson.encodeToString(
                        AppBiometricUnlockResponse(
                            accessToken = access,
                            refreshToken = refresh,
                            expiresIn = 600,
                            agentCode = FAKE_AGENT_CODE,
                            biometricOffer = false,
                        ),
                    ),
                )
            }
            pathOrUrl == "/app/auth/v1/refresh" -> {
                val (access, refresh) = issueTokens()
                ok(
                    AppJson.encodeToString(
                        AppRefreshResponse(
                            accessToken = access,
                            refreshToken = refresh,
                            expiresIn = 600,
                            agentCode = FAKE_AGENT_CODE,
                            biometricOffer = false,
                        ),
                    ),
                )
            }
            pathOrUrl == "/app/auth/v1/biometric" -> {
                biometricEnabled = true
                ok(AppJson.encodeToString(AppRegisterBiometricResponse(status = "ok")))
            }
            pathOrUrl == "/app/auth/v1/biometric/disable" -> {
                biometricEnabled = false
                ok(AppJson.encodeToString(AppDisableBiometricResponse(status = "ok")))
            }
            pathOrUrl == "/app/auth/v1/logout" -> {
                lastAccessToken = null
                lastRefreshToken = null
                ok(AppJson.encodeToString(AppLogoutResponse(status = "ok")))
            }
            pathOrUrl == "/app/profile/v1/me/profile/terms" -> handleAcceptProfileTerms(jsonBody)
            pathOrUrl == "/app/recharge/v1/lookup" -> handleRechargeLookup(jsonBody)
            pathOrUrl == "/app/recharge/v1/dth/customer-info" -> handleDthCustomerInfo(jsonBody)
            pathOrUrl == "/app/bbps/v1/consent" -> handleSubmitBbpsConsent()
            pathOrUrl == "/app/bbps/v1/bills/fetch" -> handleBbpsFetch(jsonBody)
            pathOrUrl == "/app/bbps/v1/payments/quote" -> handleBbpsQuote(jsonBody)
            pathOrUrl == "/app/bbps/v1/complaints" -> handleRaiseBbpsComplaint(jsonBody)
            pathOrUrl == "/app/transactions/v1/transactions" -> handleCreateTransaction(jsonBody, idempotencyKey)
            else -> ok("""{"id":"fake-txn","state":"success","status":"success","message":"Fake transaction completed"}""")
        }
    }

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = synchronized(lock) {
        fakeRouteGroups.firstNotNullOfOrNull { it.handle("PUT", pathOrUrl, jsonBody, idempotencyKey) }
            ?: ok("""{"status":"ok"}""")
    }

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = synchronized(lock) {
        fakeRouteGroups.firstNotNullOfOrNull { it.handle("DELETE", pathOrUrl, null, idempotencyKey) }
            ?: ok("""{"status":"ok"}""")
    }

    override suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = synchronized(lock) {
        fakeRouteGroups.firstNotNullOfOrNull { it.handle("DELETE", pathOrUrl, jsonBody, idempotencyKey) }
            ?: problem(404, "NOT_FOUND", "No fake route for $pathOrUrl")
    }

    override suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = synchronized(lock) {
        fakeRouteGroups.firstNotNullOfOrNull { it.handle("BYTES", pathOrUrl, contentType, idempotencyKey) }
            ?: problem(404, "NOT_FOUND", "No fake upload route for $pathOrUrl")
    }

    private fun handleLogin(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppLoginRequest>(jsonBody)
        if (req.captcha.id != lastCaptchaId || req.captcha.answer.replace(" ", "") != "12345") {
            return problem(422, "CAPTCHA_INVALID", "Captcha answer is incorrect. Please try again.")
        }
        if (req.mobile.length != 10 || req.mobile[0] !in '6'..'9' || req.password.isBlank()) {
            return problem(401, "INVALID_CREDENTIALS", "Mobile number or password is incorrect")
        }
        if (req.password == "oldapp") return updateRequired()
        if (req.password == "wrong") {
            return problem(401, "INVALID_CREDENTIALS", "Mobile number or password is incorrect")
        }
        if (req.password == "newterms") termsAcceptedVersion = null
        val challengeId = UUID.randomUUID().toString()
        activeChallengeId = challengeId
        challengeVerified = false
        otpAttemptsLeft = 3
        otpSendsLeft = 2
        maskedMobile = "XXXXXX${req.mobile.takeLast(4)}"
        val method = if (simBindingMode) AppLoginResponseMethod.SIM_BINDING else AppLoginResponseMethod.SMS_OTP
        return ok(
            AppJson.encodeToString(
                AppLoginResponse(
                    challengeId = challengeId,
                    method = method,
                    expiresIn = 300,
                    maskedMobile = maskedMobile,
                    simBinding = if (simBindingMode) {
                        AppLoginResponseSimBinding(
                            destination = "+919999999999",
                            payload = "RDA 123456",
                        )
                    } else {
                        null
                    },
                ),
            ),
        )
    }

    fun simulateBindingSmsSent(challengeId: String) = synchronized(lock) {
        if (challengeId == activeChallengeId) {
            challengeVerified = true
        }
    }

    private fun handleResend(): RawHttpResponse {
        if (otpSendsLeft <= 0) {
            return problem(429, "OTP_LIMIT_REACHED", "You have reached the OTP limit for this sign-in. Please sign in again.")
        }
        otpSendsLeft -= 1
        return ok(
            AppJson.encodeToString(
                AppOtpResendResponse(
                    expiresIn = 300,
                    resendIn = if (otpSendsLeft > 0) 30L else null,
                    sendsLeft = otpSendsLeft.toLong(),
                ),
            ),
        )
    }

    private fun handleVerifyOtp(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppOtpVerifyRequest>(jsonBody)
        if (req.code == FAKE_OTP) {
            challengeVerified = true
            return ok(AppJson.encodeToString(AppOtpVerifyResponse(status = "verified")))
        }
        otpAttemptsLeft = (otpAttemptsLeft - 1).coerceAtLeast(0)
        return if (otpAttemptsLeft <= 0) {
            problem(429, "OTP_LIMIT_REACHED", "You have reached the OTP limit for this sign-in. Please sign in again.")
        } else {
            problem(422, "OTP_INVALID", "The OTP entered is incorrect.", attemptsLeft = otpAttemptsLeft.toLong())
        }
    }

    private fun handleBindDevice(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppBindDeviceRequest>(jsonBody)
        if (req.challengeId != activeChallengeId || !challengeVerified) {
            return problem(422, "CHALLENGE_NOT_VERIFIED", "Please verify your OTP before binding this device.")
        }
        val deviceId = boundDeviceId ?: UUID.randomUUID().toString()
        boundDeviceId = deviceId
        return ok(
            AppJson.encodeToString(
                AppBindDeviceResponse(
                    deviceId = deviceId,
                    pin = AppBindDeviceResponsePin.SETUP,
                    tpinSetupRequired = tpinSetupRequired,
                ),
            ),
        )
    }

    private fun handleSetupPin(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppSetupPinRequest>(jsonBody)
        if (isWeakPin(req.pin)) {
            return problem(422, "PIN_TOO_WEAK", "Avoid repeated or consecutive digits such as 111111 or 123456.")
        }
        savedPin = req.pin
        pinAttemptsLeft = 3
        val (access, refresh) = issueTokens()
        return ok(
            AppJson.encodeToString(
                AppSetupPinResponse(
                    accessToken = access,
                    refreshToken = refresh,
                    expiresIn = 600,
                    agentCode = FAKE_AGENT_CODE,
                    biometricOffer = true,
                ),
            ),
        )
    }

    private fun updateRequired() = problem(426, "APP_UPDATE_REQUIRED", "Update the app to continue.")

    private fun handleUnlock(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppUnlockRequest>(jsonBody)
        if (req.pin == "426426") return updateRequired()
        val expected = savedPin
        if (expected == null || req.pin == expected) {
            pinAttemptsLeft = 3
            val (access, refresh) = issueTokens()
            return ok(
                AppJson.encodeToString(
                    AppUnlockResponse(
                        accessToken = access,
                        refreshToken = refresh,
                        expiresIn = 600,
                        agentCode = FAKE_AGENT_CODE,
                        biometricOffer = false,
                    ),
                ),
            )
        }
        pinAttemptsLeft = (pinAttemptsLeft - 1).coerceAtLeast(0)
        return if (pinAttemptsLeft <= 0) {
            problem(423, "APP_PIN_LOCKED", "Your app PIN is locked. Use Forgot PIN to set a new one.")
        } else {
            // Return 422 in fake mode because AgentSessionManager treats any 401 as SESSION_EXPIRED.
            problem(422, "APP_PIN_INVALID", "Incorrect app PIN.", attemptsLeft = pinAttemptsLeft.toLong())
        }
    }

    private fun isWeakPin(pin: String): Boolean {
        if (pin.length != 6 || pin.any { !it.isDigit() }) return true
        if (pin.toSet().size == 1) return true
        val ascending = "0123456789"
        val descending = "9876543210"
        return ascending.contains(pin) || descending.contains(pin)
    }

    private fun hasValidBearer(headers: Map<String, String>): Boolean {
        val auth = headers.entries.firstOrNull { it.key.equals("Authorization", ignoreCase = true) }?.value
        return !auth.isNullOrBlank() && auth.startsWith("Bearer ") && (lastAccessToken == null || auth == "Bearer $lastAccessToken")
    }

    private fun issueTokens(): Pair<String, String> {
        val access = "app_" + randomTokenBody()
        val refresh = "apr_" + randomTokenBody()
        lastAccessToken = access
        lastRefreshToken = refresh
        return access to refresh
    }

    private fun randomTokenBody(): String {
        val raw = (UUID.randomUUID().toString() + UUID.randomUUID().toString()).replace("-", "")
        return raw.take(43).padEnd(43, 'a')
    }

    private fun ok(body: String): RawHttpResponse = RawHttpResponse(
        status = 200,
        body = body.toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "fake-${requestCounter.getAndIncrement()}",
        durationMs = 10,
    )

    private fun problem(
        status: Int,
        code: String,
        detail: String,
        attemptsLeft: Long? = null,
    ): RawHttpResponse {
        val reqId = "fake-${requestCounter.getAndIncrement()}"
        val body = AppJson.encodeToString(
            AppProblem(
                status = status.toLong(),
                code = code,
                detail = detail,
                requestId = reqId,
                attemptsLeft = attemptsLeft,
            ),
        )
        return RawHttpResponse(
            status = status,
            body = body.toByteArray(Charsets.UTF_8),
            etag = null,
            requestId = reqId,
            durationMs = 10,
        )
    }

    // -----------------------------------------------------------------------
    // Dashboard / Wallet / Reports / Transactions / Profile fake handlers
    // -----------------------------------------------------------------------

    private fun handleWallet(): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "WALLET_UNAVAILABLE", "The wallet service is temporarily unavailable. Please try again.")
        }
        return ok(
            AppJson.encodeToString(
                AppGetWalletResponse(
                    currency = "INR",
                    balance = 1485050L,
                    held = 25000L,
                    available = 1460050L,
                    asOf = "2026-12-12T12:15:00Z",
                ),
            ),
        )
    }

    private fun handleDashboardSummary(): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "SUMMARY_UNAVAILABLE", "Dashboard summary could not be loaded.")
        }
        if (emptyDashboardDay) {
            return ok(
                AppJson.encodeToString(
                    AppGetDashboardSummaryResponse(
                        asOf = "2026-12-12T12:15:00Z",
                        today = AppGetDashboardSummaryResponseToday(0, 0),
                        yesterday = AppGetDashboardSummaryResponseYesterday(0, 0),
                        last7Days = emptyList(),
                        serviceMix = emptyList(),
                    ),
                ),
            )
        }
        return ok(
            AppJson.encodeToString(
                AppGetDashboardSummaryResponse(
                    asOf = "2026-12-12T12:15:00Z",
                    today = AppGetDashboardSummaryResponseToday(
                        volume = 842500L,
                        count = 14,
                    ),
                    yesterday = AppGetDashboardSummaryResponseYesterday(volume = 610000L, count = 11),
                    last7Days = listOf(
                        AppGetDashboardSummaryResponseLast7DaysItem(420000, 8, "2026-12-06"),
                        AppGetDashboardSummaryResponseLast7DaysItem(510000, 9, "2026-12-07"),
                        AppGetDashboardSummaryResponseLast7DaysItem(390000, 7, "2026-12-08"),
                        AppGetDashboardSummaryResponseLast7DaysItem(680000, 12, "2026-12-09"),
                        AppGetDashboardSummaryResponseLast7DaysItem(730000, 13, "2026-12-10"),
                        AppGetDashboardSummaryResponseLast7DaysItem(610000, 11, "2026-12-11"),
                        AppGetDashboardSummaryResponseLast7DaysItem(842500, 14, "2026-12-12"),
                    ),
                    serviceMix = listOf(
                        AppGetDashboardSummaryResponseServiceMixItem(390000, 7, AppGetDashboardSummaryResponseServiceMixItemService.RECHARGE),
                        AppGetDashboardSummaryResponseServiceMixItem(242500, 4, AppGetDashboardSummaryResponseServiceMixItemService.BBPS),
                        AppGetDashboardSummaryResponseServiceMixItem(210000, 3, AppGetDashboardSummaryResponseServiceMixItemService.BC),
                    ),
                ),
            ),
        )
    }

    private fun handleHome(): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "HOME_UNAVAILABLE", "Home data could not be loaded.")
        }
        val notices = if (emptyDashboardDay) emptyList() else listOf(
            AppGetHomeResponseNoticesItem(
                id = "00000000-0000-0000-0000-000000000101",
                title = "Scheduled bank maintenance",
                body = "IMPS transfers for partner bank may be delayed between 23:00 and 23:30 IST.",
                severity = AppGetHomeResponseNoticesItemSeverity.INFO,
                publishedAt = "2026-12-12T06:30:00Z",
            ),
        )
        val recent = if (emptyDashboardDay) emptyList() else listOf(
            AppGetHomeResponseRecentTransactionsItem(
                id = TXN_RECHARGE_OK,
                service = AppGetHomeResponseRecentTransactionsItemService.RECHARGE,
                amount = 29900L,
                state = AppGetHomeResponseRecentTransactionsItemState.SUCCESS,
                createdAt = "2026-12-12T10:15:00Z",
            ),
            AppGetHomeResponseRecentTransactionsItem(
                id = TXN_BBPS_PENDING,
                service = AppGetHomeResponseRecentTransactionsItemService.BBPS,
                amount = 145000L,
                state = AppGetHomeResponseRecentTransactionsItemState.PENDING,
                createdAt = "2026-12-12T09:42:00Z",
            ),
        )
        return ok(
            AppJson.encodeToString(
                AppGetHomeResponse(
                    tiles = listOf(
                        AppGetHomeResponseTilesItem(AppGetHomeResponseTilesItemCode.RECHARGE, "service.recharge.title", "phone", "/recharge", "recharge", true, null),
                        AppGetHomeResponseTilesItem(AppGetHomeResponseTilesItemCode.BBPS, "service.bbps.title", "receipt", "/bbps", "bbps", true, null),
                        AppGetHomeResponseTilesItem(AppGetHomeResponseTilesItemCode.BC, "service.bc.title", "send", "/dmt", "dmt", true, null),
                        AppGetHomeResponseTilesItem(AppGetHomeResponseTilesItemCode.SETTLEMENT, "service.settlement.title", "bank", "/settlement", "settlement", true, null),
                    ),
                    banners = listOf(
                        AppGetHomeResponseBannersItem(
                            id = "00000000-0000-0000-0000-000000000201",
                            title = "Instant wallet top-up",
                            body = "Load funds via verified company accounts.",
                            linkRoute = "/credit",
                        ),
                    ),
                    notices = notices,
                    recentTransactions = recent,
                ),
            ),
        )
    }

    private fun handleListTransactions(): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "TXN_LIST_UNAVAILABLE", "Transactions could not be loaded.")
        }
        val items = if (emptyDashboardDay) emptyList() else listOf(
            AppListTransactionsResponseItemsItem(
                id = TXN_RECHARGE_OK,
                service = AppListTransactionsResponseItemsItemService.RECHARGE,
                amount = 29900L,
                state = AppListTransactionsResponseItemsItemState.SUCCESS,
                reason = null,
                partnerRef = "OPR202612120001",
                createdAt = "2026-12-12T10:15:00Z",
                updatedAt = "2026-12-12T10:15:08Z",
                completedAt = "2026-12-12T10:15:08Z",
                reversedAt = null,
                message = "Recharge completed successfully.",
            ),
            AppListTransactionsResponseItemsItem(
                id = TXN_BBPS_PENDING,
                service = AppListTransactionsResponseItemsItemService.BBPS,
                amount = 145000L,
                state = AppListTransactionsResponseItemsItemState.PENDING,
                reason = null,
                partnerRef = "BBPS202612120088",
                createdAt = "2026-12-12T09:42:00Z",
                updatedAt = "2026-12-12T09:42:05Z",
                completedAt = null,
                reversedAt = null,
                message = "Awaiting confirmation from biller.",
            ),
            AppListTransactionsResponseItemsItem(
                id = TXN_DMT_OK,
                service = AppListTransactionsResponseItemsItemService.BC,
                amount = 502500L,
                state = AppListTransactionsResponseItemsItemState.SUCCESS,
                reason = null,
                partnerRef = "UTR634712345678",
                createdAt = "2026-12-12T08:10:00Z",
                updatedAt = "2026-12-12T08:10:12Z",
                completedAt = "2026-12-12T08:10:12Z",
                reversedAt = null,
                message = "Money transfer completed.",
            ),
            AppListTransactionsResponseItemsItem(
                id = TXN_RECHARGE_FAILED,
                service = AppListTransactionsResponseItemsItemService.RECHARGE,
                amount = 19900L,
                state = AppListTransactionsResponseItemsItemState.FAILED,
                reason = null,
                partnerRef = "OPR202612120004",
                createdAt = "2026-12-12T07:55:00Z",
                updatedAt = "2026-12-12T07:55:09Z",
                completedAt = null,
                reversedAt = null,
                message = "Operator declined the recharge.",
            ),
        )
        return ok(AppJson.encodeToString(AppListTransactionsResponse(items = items, nextCursor = null)))
    }

    private fun handleGetTransaction(pathOrUrl: String): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "TXN_UNAVAILABLE", "Transaction details could not be loaded.")
        }
        val id = pathOrUrl.substringAfter("/app/transactions/v1/transactions/").substringBefore("?")
        fakeTransactions[id]?.let { stored ->
            if (stored.state == AppGetTransactionResponseState.PENDING) {
                val count = (pollCounts[id] ?: 0) + 1
                pollCounts[id] = count
                if (count >= 2) {
                    val finalized = stored.copy(
                        state = AppGetTransactionResponseState.SUCCESS,
                        updatedAt = "2026-12-12T12:16:00Z",
                        completedAt = "2026-12-12T12:16:00Z",
                        message = "Transaction completed successfully.",
                    )
                    fakeTransactions[id] = finalized
                    return ok(AppJson.encodeToString(finalized))
                }
            }
            return ok(AppJson.encodeToString(stored))
        }
        val response = when (id) {
            TXN_BBPS_PENDING -> AppGetTransactionResponse(
                id = id,
                service = AppGetTransactionResponseService.BBPS,
                amount = 145000L,
                state = AppGetTransactionResponseState.PENDING,
                reason = null,
                partnerRef = "BBPS202612120088",
                createdAt = "2026-12-12T09:42:00Z",
                updatedAt = "2026-12-12T09:42:05Z",
                completedAt = null,
                reversedAt = null,
                message = "Awaiting confirmation from biller.",
                bbpsReceipt = AppGetTransactionResponseBbpsReceipt(
                    bbpsRef = "BBPS202612120088",
                    approvalRef = "APR998877",
                    billAmount = 144500L,
                    fee = 500L,
                    billerName = "Tata Power DDL",
                    category = "electricity",
                    params = buildJsonObject { put("consumerNumber", "102938475612") },
                    customerName = "Ramesh Sharma",
                    billNumber = "INV-2026-12-901",
                    amount = 145000L,
                    completedAt = "2026-12-12T09:42:05Z",
                ),
            )
            TXN_DMT_OK -> AppGetTransactionResponse(
                id = id,
                service = AppGetTransactionResponseService.BC,
                amount = 500000L,
                state = AppGetTransactionResponseState.SUCCESS,
                reason = null,
                partnerRef = "BANKREF776655",
                createdAt = "2026-12-12T08:10:00Z",
                updatedAt = "2026-12-12T08:10:12Z",
                completedAt = "2026-12-12T08:10:12Z",
                reversedAt = null,
                message = "Money transfer completed.",
                dmtReceipt = AppGetTransactionResponseDmtReceipt(
                    bankRef = "BANKREF776655",
                    utr = "UTR634712345678",
                    kind = AppGetTransactionResponseDmtReceiptKind.TRANSFER,
                    senderMobile = "9876543210",
                    beneficiaryName = "Anita Verma",
                    bankName = "HDFC Bank",
                    accountNumber = "50100234567890",
                    ifsc = "HDFC0001234",
                    mode = AppGetTransactionResponseDmtReceiptMode.IMPS,
                    amount = 500000L,
                    fee = 2500L,
                    completedAt = "2026-12-12T08:10:12Z",
                ),
            )
            TXN_AEPS_OK -> AppGetTransactionResponse(
                id = id,
                service = AppGetTransactionResponseService.AEPS,
                amount = 200000L,
                state = AppGetTransactionResponseState.SUCCESS,
                reason = null,
                partnerRef = "RRN263460112233",
                createdAt = "2026-12-12T07:20:00Z",
                updatedAt = "2026-12-12T07:20:06Z",
                completedAt = "2026-12-12T07:20:06Z",
                reversedAt = null,
                message = "Cash withdrawal completed.",
                aepsReceipt = AppGetTransactionResponseAepsReceipt(
                    rrn = "RRN263460112233",
                    bankName = "State Bank of India",
                    aadhaarMasked = "XXXXXXXX1234",
                    balance = 452000L,
                    kind = AppGetTransactionResponseAepsReceiptKind.WITHDRAWAL,
                    customerMobile = "9811122233",
                    amount = 200000L,
                    completedAt = "2026-12-12T07:20:06Z",
                ),
            )
            TXN_SETTLEMENT_OK -> AppGetTransactionResponse(
                id = id,
                service = AppGetTransactionResponseService.SETTLEMENT,
                amount = 1000000L,
                state = AppGetTransactionResponseState.SUCCESS,
                reason = null,
                partnerRef = "SETL2026121201",
                createdAt = "2026-12-12T06:45:00Z",
                updatedAt = "2026-12-12T06:45:10Z",
                completedAt = "2026-12-12T06:45:10Z",
                reversedAt = null,
                message = "Settlement payout completed.",
                settlementReceipt = AppGetTransactionResponseSettlementReceipt(
                    amount = 1000000L,
                    fee = 1000L,
                    gst = 180L,
                    total = 1001180L,
                    kind = AppGetTransactionResponseSettlementReceiptKind.PAYOUT,
                    accountNumber = "12345678901234",
                    ifsc = "ICIC0000456",
                    bankName = "ICICI Bank",
                    holderName = "Demo Enterprises",
                    mode = AppGetTransactionResponseSettlementReceiptMode.IMPS,
                    bankRef = "SETL2026121201",
                    utr = "UTR998877665544",
                    completedAt = "2026-12-12T06:45:10Z",
                ),
            )
            else -> AppGetTransactionResponse(
                id = id,
                service = AppGetTransactionResponseService.RECHARGE,
                amount = 29900L,
                state = AppGetTransactionResponseState.SUCCESS,
                reason = null,
                partnerRef = "OPR202612120001",
                createdAt = "2026-12-12T10:15:00Z",
                updatedAt = "2026-12-12T10:15:08Z",
                completedAt = "2026-12-12T10:15:08Z",
                reversedAt = null,
                message = "Recharge completed successfully.",
                receipt = AppGetTransactionResponseReceipt(
                    kind = AppGetTransactionResponseReceiptKind.PREPAID,
                    operatorName = "Jio Prepaid",
                    circleName = "Delhi NCR",
                    number = "9876543210",
                    amount = 29900L,
                    operatorRef = "OPR202612120001",
                    completedAt = "2026-12-12T10:15:08Z",
                ),
            )
        }
        return ok(AppJson.encodeToString(response))
    }

    private fun handleReports(pathOrUrl: String): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "REPORT_UNAVAILABLE", "Reports could not be loaded right now. Please retry.")
        }
        val query = pathOrUrl.substringAfter("?", "")
        val params = query.split("&").mapNotNull { part ->
            val idx = part.indexOf('=')
            if (idx <= 0) null else part.substring(0, idx) to part.substring(idx + 1)
        }.toMap()
        val serviceStr = params["service"] ?: "recharge"
        val cursor = params["cursor"]
        val serviceEnum = AppListReportResponseService.entries.firstOrNull {
            it.name.equals(serviceStr, ignoreCase = true)
        } ?: AppListReportResponseService.RECHARGE

        if (emptyDashboardDay) {
            return ok(
                AppJson.encodeToString(
                    AppListReportResponse(
                        service = serviceEnum,
                        items = emptyList(),
                        nextCursor = null,
                        counts = AppListReportResponseCounts(0),
                    ),
                ),
            )
        }

        val pageItems = if (cursor == "page-2") {
            listOf(
                AppListReportResponseItemsItem(
                    id = TXN_DMT_OK,
                    service = AppListReportResponseItemsItemService.BC,
                    kind = AppListReportResponseItemsItemKind.TRANSFER,
                    createdAt = "2026-12-12T08:10:00Z",
                    completedAt = "2026-12-12T08:10:12Z",
                    amount = 500000L,
                    fee = 2500L,
                    total = 502500L,
                    state = AppListReportResponseItemsItemState.SUCCESS,
                    reasonCode = null,
                    reference = "BANKREF776655",
                    senderMobile = "9876543210",
                    beneficiaryName = "Anita Verma",
                    bankName = "HDFC Bank",
                    accountNumber = "50100234567890",
                    ifsc = "HDFC0001234",
                    mode = AppListReportResponseItemsItemMode.IMPS,
                    utr = "UTR634712345678",
                ),
            )
        } else {
            listOf(
                AppListReportResponseItemsItem(
                    id = TXN_RECHARGE_OK,
                    service = AppListReportResponseItemsItemService.RECHARGE,
                    kind = AppListReportResponseItemsItemKind.PREPAID,
                    createdAt = "2026-12-12T10:15:00Z",
                    completedAt = "2026-12-12T10:15:08Z",
                    amount = 29900L,
                    total = 29900L,
                    state = AppListReportResponseItemsItemState.SUCCESS,
                    reasonCode = null,
                    reference = "OPR202612120001",
                    operator = "Jio Prepaid",
                    circle = "Delhi NCR",
                    number = "9876543210",
                ),
                AppListReportResponseItemsItem(
                    id = TXN_BBPS_PENDING,
                    service = AppListReportResponseItemsItemService.BBPS,
                    createdAt = "2026-12-12T09:42:00Z",
                    completedAt = null,
                    amount = 145000L,
                    fee = 500L,
                    total = 145500L,
                    state = AppListReportResponseItemsItemState.PENDING,
                    reasonCode = null,
                    reference = "BBPS202612120088",
                    biller = "Tata Power DDL",
                    category = "electricity",
                    customerName = "Ramesh Sharma",
                    billNumber = "INV-2026-12-901",
                ),
                AppListReportResponseItemsItem(
                    id = TXN_RECHARGE_FAILED,
                    service = AppListReportResponseItemsItemService.RECHARGE,
                    kind = AppListReportResponseItemsItemKind.PREPAID,
                    createdAt = "2026-12-12T07:55:00Z",
                    completedAt = null,
                    amount = 19900L,
                    total = 19900L,
                    state = AppListReportResponseItemsItemState.FAILED,
                    reasonCode = "PARTNER_DECLINED",
                    reference = "OPR202612120004",
                    operator = "Airtel Prepaid",
                    number = "9123456780",
                ),
            )
        }
        return ok(
            AppJson.encodeToString(
                AppListReportResponse(
                    service = serviceEnum,
                    items = pageItems,
                    nextCursor = if (cursor == "page-2") null else "page-2",
                    counts = AppListReportResponseCounts(success = 2),
                ),
            ),
        )
    }

    private fun handleWalletStatement(pathOrUrl: String): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "STATEMENT_UNAVAILABLE", "Wallet statement could not be loaded.")
        }
        if (emptyDashboardDay) {
            return ok(AppJson.encodeToString(AppGetWalletStatementResponse(items = emptyList(), nextCursor = null)))
        }
        val items = listOf(
            AppGetWalletStatementResponseItemsItem(
                id = "stmt-1",
                direction = AppGetWalletStatementResponseItemsItemDirection.DEBIT,
                amount = 29900L,
                balanceAfter = 1460050L,
                narration = "Jio Prepaid recharge 9876543210",
                at = "2026-12-12T10:15:08Z",
                transactionReference = TXN_RECHARGE_OK,
                service = AppGetWalletStatementResponseItemsItemService.RECHARGE,
            ),
            AppGetWalletStatementResponseItemsItem(
                id = "stmt-2",
                direction = AppGetWalletStatementResponseItemsItemDirection.CREDIT,
                amount = 500000L,
                balanceAfter = 1489950L,
                narration = "Wallet load approved (IMPS UTR112233445566)",
                at = "2026-12-12T08:30:00Z",
                transactionReference = null,
                service = null,
            ),
            AppGetWalletStatementResponseItemsItem(
                id = "stmt-3",
                direction = AppGetWalletStatementResponseItemsItemDirection.DEBIT,
                amount = 145000L,
                balanceAfter = 989950L,
                narration = "BBPS electricity bill — Tata Power DDL",
                at = "2026-12-12T09:42:05Z",
                transactionReference = TXN_BBPS_PENDING,
                service = AppGetWalletStatementResponseItemsItemService.BBPS,
            ),
        )
        return ok(AppJson.encodeToString(AppGetWalletStatementResponse(items = items, nextCursor = null)))
    }

    private fun handleProfile(): RawHttpResponse {
        if (simulateDashboardError) {
            return problem(503, "PROFILE_UNAVAILABLE", "Profile could not be loaded.")
        }
        return ok(
            AppJson.encodeToString(
                AppGetProfileResponse(
                    id = "00000000-0000-0000-0000-000000000001",
                    name = "Demo Agent",
                    mobile = "9876543210",
                    status = "active",
                    role = "distributor",
                    createdAt = "2026-01-15T06:00:00Z",
                    entitlements = FAKE_SERVICES,
                    factors = AppGetProfileResponseFactors(
                        pinSet = true,
                        tpinSet = true,
                        tpinChangedAt = "2026-11-20T09:15:00Z",
                    ),
                    moneyBlockedUntil = null,
                ),
            ),
        )
    }

    private fun handleProfileDetails(): RawHttpResponse {
        return ok(
            AppJson.encodeToString(
                AppGetProfileDetailsResponse(
                    ownerName = "Demo Agent",
                    mobileLast4 = "3210",
                    businessName = "Demo Digital Seva Kendra",
                    email = "demo.agent@example.invalid",
                    address = AppGetProfileDetailsResponseAddress(
                        line1 = "Shop 12, Main Market",
                        line2 = "Near Bus Stand",
                        pinCode = "110001",
                        postOffice = "Connaught Place",
                        district = "New Delhi",
                        state = "Delhi",
                    ),
                    updatedAt = "2026-11-10T11:20:00Z",
                ),
            ),
        )
    }

    private fun handleProfileTerms(): RawHttpResponse {
        return ok(
            AppJson.encodeToString(
                AppGetProfileTermsResponse(
                    documents = listOf(
                        AppGetProfileTermsResponseDocumentsItem(
                            document = AppGetProfileTermsResponseDocumentsItemDocument.TERMS,
                            currentVersion = "2.0",
                            acceptedVersion = termsAcceptedVersion,
                            acceptedAt = if (termsAcceptedVersion != null) "2026-12-12T10:00:00Z" else null,
                        ),
                        AppGetProfileTermsResponseDocumentsItem(
                            document = AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS,
                            currentVersion = "1.0",
                            acceptedVersion = referralTermsAcceptedVersion,
                            acceptedAt = if (referralTermsAcceptedVersion != null) "2026-02-01T08:00:00Z" else null,
                        ),
                    ),
                ),
            ),
        )
    }

    private fun handleAcceptProfileTerms(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppAcceptProfileTermsRequest>(jsonBody)
        when (req.document) {
            AppAcceptProfileTermsRequestDocument.TERMS -> termsAcceptedVersion = req.version
            AppAcceptProfileTermsRequestDocument.REFERRAL_TERMS -> referralTermsAcceptedVersion = req.version
        }
        return ok(
            AppJson.encodeToString(
                AppAcceptProfileTermsResponse(
                    documents = listOf(
                        AppAcceptProfileTermsResponseDocumentsItem(
                            document = AppAcceptProfileTermsResponseDocumentsItemDocument.TERMS,
                            currentVersion = "2.0",
                            acceptedVersion = termsAcceptedVersion,
                            acceptedAt = if (termsAcceptedVersion != null) "2026-12-12T12:15:00Z" else null,
                        ),
                        AppAcceptProfileTermsResponseDocumentsItem(
                            document = AppAcceptProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS,
                            currentVersion = "1.0",
                            acceptedVersion = referralTermsAcceptedVersion,
                            acceptedAt = if (referralTermsAcceptedVersion != null) "2026-02-01T08:00:00Z" else null,
                        ),
                    ),
                ),
            ),
        )
    }

    // -----------------------------------------------------------------------
    // Recharge / BBPS / Create transaction fake handlers
    // -----------------------------------------------------------------------

    private fun handleRechargeOperators(pathOrUrl: String): RawHttpResponse {
        val kind = when {
            pathOrUrl.contains("kind=postpaid") -> AppListRechargeOperatorsResponseItemsItemKind.POSTPAID
            pathOrUrl.contains("kind=dth") -> AppListRechargeOperatorsResponseItemsItemKind.DTH
            pathOrUrl.contains("kind=ott") -> AppListRechargeOperatorsResponseItemsItemKind.OTT
            else -> AppListRechargeOperatorsResponseItemsItemKind.PREPAID
        }
        val items = when (kind) {
            AppListRechargeOperatorsResponseItemsItemKind.DTH -> listOf(
                AppListRechargeOperatorsResponseItemsItem("TATA_PLAY", "Tata Play", kind, minAmountPaise = 5000L, maxAmountPaise = 999900L),
                AppListRechargeOperatorsResponseItemsItem("AIRTEL_DTH", "Airtel Digital TV", kind, minAmountPaise = 5000L, maxAmountPaise = 999900L),
                AppListRechargeOperatorsResponseItemsItem("DISH_TV", "Dish TV", kind, minAmountPaise = 15000L, maxAmountPaise = 999900L),
            )
            AppListRechargeOperatorsResponseItemsItemKind.OTT -> listOf(
                AppListRechargeOperatorsResponseItemsItem("HOTSTAR", "Disney+ Hotstar", kind),
                AppListRechargeOperatorsResponseItemsItem("SONYLIV", "SonyLIV", kind),
                AppListRechargeOperatorsResponseItemsItem("ZEE5", "ZEE5", kind),
            )
            AppListRechargeOperatorsResponseItemsItemKind.POSTPAID -> listOf(
                AppListRechargeOperatorsResponseItemsItem("JIO", "Reliance Jio", kind, minAmountPaise = 10000L, maxAmountPaise = 1000000L),
                AppListRechargeOperatorsResponseItemsItem("AIRTEL", "Airtel", kind, minAmountPaise = 10000L, maxAmountPaise = 1000000L),
                AppListRechargeOperatorsResponseItemsItem("VI", "Vi (Vodafone Idea)", kind, minAmountPaise = 10000L, maxAmountPaise = 1000000L),
                AppListRechargeOperatorsResponseItemsItem("BSNL", "BSNL", kind, minAmountPaise = 10000L, maxAmountPaise = 1000000L),
            )
            AppListRechargeOperatorsResponseItemsItemKind.PREPAID -> listOf(
                AppListRechargeOperatorsResponseItemsItem("JIO", "Reliance Jio", kind),
                AppListRechargeOperatorsResponseItemsItem("AIRTEL", "Airtel", kind),
                AppListRechargeOperatorsResponseItemsItem("VI", "Vi (Vodafone Idea)", kind),
                AppListRechargeOperatorsResponseItemsItem("BSNL", "BSNL", kind),
            )
        }
        return ok(AppJson.encodeToString(AppListRechargeOperatorsResponse(items = items)))
    }

    private fun handleOttPlans(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppListOttPlansResponse(
                items = listOf(
                    AppListOttPlansResponseItemsItem("ott-149", "monthly", 14900L, "1 month", "Mobile HD 1 screen"),
                    AppListOttPlansResponseItemsItem("ott-499", "quarterly", 49900L, "3 months", "Super 2 screens + TV"),
                    AppListOttPlansResponseItemsItem("ott-1499", "annual", 149900L, "12 months", "Premium 4K 4 screens"),
                ),
                version = "2026.12.1",
            ),
        ),
    )

    private fun handleDthCustomerInfo(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppGetDthCustomerInfoRequest>(jsonBody)
        return ok(
            AppJson.encodeToString(
                AppGetDthCustomerInfoResponse(
                    operatorCode = req.operatorCode,
                    number = req.number,
                    customerName = "Ramesh Verma",
                    balance = 24500L,
                    nextDueDate = "2026-12-28",
                    planName = "Hindi Family HD",
                    status = "Active",
                ),
            ),
        )
    }

    private fun handleRechargeCircles(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppListRechargeCirclesResponse(
                items = listOf(
                    AppListRechargeCirclesResponseItemsItem("DEL", "Delhi NCR"),
                    AppListRechargeCirclesResponseItemsItem("MUM", "Mumbai"),
                    AppListRechargeCirclesResponseItemsItem("MAH", "Maharashtra"),
                    AppListRechargeCirclesResponseItemsItem("KAR", "Karnataka"),
                    AppListRechargeCirclesResponseItemsItem("UPW", "UP West"),
                ),
            ),
        ),
    )

    private fun handleRechargeLookup(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppLookupRechargeNumberRequest>(jsonBody)
        val op = if (req.number.startsWith("98")) "AIRTEL" else "JIO"
        val circle = if (req.number.endsWith("0")) "DEL" else "MUM"
        return ok(AppJson.encodeToString(AppLookupRechargeNumberResponse(operatorCode = op, circleCode = circle)))
    }

    private fun handleRechargeSuggestions(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppGetRechargeSuggestionsResponse(
                last = AppGetRechargeSuggestionsResponseLast(
                    amount = 29900L,
                    operatorCode = "JIO",
                    circleCode = "DEL",
                    at = "2026-12-05T10:15:00Z",
                ),
                popular = listOf(
                    AppGetRechargeSuggestionsResponsePopularItem(19900L, 4),
                    AppGetRechargeSuggestionsResponsePopularItem(29900L, 7),
                    AppGetRechargeSuggestionsResponsePopularItem(39900L, 3),
                ),
            ),
        ),
    )

    private fun handleRechargePlans(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppListRechargePlansResponse(
                items = listOf(
                    AppListRechargePlansResponseItemsItem("p-199", "unlimited", 19900L, "28 days", "1.5 GB/day + unlimited calls"),
                    AppListRechargePlansResponseItemsItem("p-299", "unlimited", 29900L, "28 days", "2 GB/day + unlimited calls + 100 SMS/day"),
                    AppListRechargePlansResponseItemsItem("p-499", "unlimited", 49900L, "56 days", "2 GB/day + unlimited calls"),
                    AppListRechargePlansResponseItemsItem("p-15", "data", 1500L, "1 day", "1 GB high-speed data add-on"),
                    AppListRechargePlansResponseItemsItem("p-100", "topup", 10000L, "Unlimited", "Talktime ₹81.75"),
                ),
                version = "2026.12.1",
            ),
        ),
    )

    private fun handleGetBbpsConsent(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppGetBbpsConsentResponse(
                status = if (bbpsConsentAccepted) AppGetBbpsConsentResponseStatus.ACCEPTED else AppGetBbpsConsentResponseStatus.PENDING,
                message = "I authorise Bharat Bill Payment System (BBPS) bill fetch and payment processing on behalf of my customers.",
                acceptedAt = if (bbpsConsentAccepted) "2026-12-14T10:00:00Z" else null,
            ),
        ),
    )

    private fun handleSubmitBbpsConsent(): RawHttpResponse {
        bbpsConsentAccepted = true
        return ok(
            AppJson.encodeToString(
                AppSubmitBbpsConsentResponse(
                    status = AppSubmitBbpsConsentResponseStatus.ACCEPTED,
                    message = "BBPS operating terms accepted.",
                    acceptedAt = "2026-12-14T10:00:00Z",
                ),
            ),
        )
    }

    private fun handleBbpsCategories(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppListBbpsCategoriesResponse(
                items = listOf(
                    AppListBbpsCategoriesResponseItemsItem("ELEC", "Electricity"),
                    AppListBbpsCategoriesResponseItemsItem("GAS", "Gas"),
                    AppListBbpsCategoriesResponseItemsItem("WATER", "Water"),
                    AppListBbpsCategoriesResponseItemsItem("BROADBAND", "Broadband"),
                ),
            ),
        ),
    )

    private fun handleBbpsBillers(pathOrUrl: String): RawHttpResponse {
        val category = pathOrUrl.substringAfter("category=", "ELEC").substringBefore("&").uppercase()
        val query = if (pathOrUrl.contains("q=")) {
            pathOrUrl.substringAfter("q=").substringBefore("&").lowercase()
        } else {
            ""
        }
        val all = listOf(
            AppListBbpsBillersResponseItemsItem(
                id = "elec-bses",
                name = "BSES Rajdhani Power",
                category = "ELEC",
                fetchRequired = true,
                amountRule = AppListBbpsBillersResponseItemsItemAmountRule.EXACT,
                params = listOf(
                    AppListBbpsBillersResponseItemsItemParamsItem("caNumber", "CA number", "^[0-9]{9,12}$", true, 12),
                    AppListBbpsBillersResponseItemsItemParamsItem(
                        name = "circle",
                        label = "Circle",
                        regex = "^[A-Z_]+$",
                        required = true,
                        maxLength = 32,
                        options = listOf(
                            AppListBbpsBillersResponseItemsItemParamsItemOptionsItem("SOUTH", "South Delhi"),
                            AppListBbpsBillersResponseItemsItemParamsItemOptionsItem("WEST", "West Delhi"),
                        ),
                    ),
                ),
            ),
            AppListBbpsBillersResponseItemsItem(
                id = "elec-tata",
                name = "Tata Power DDL",
                category = "ELEC",
                fetchRequired = true,
                amountRule = AppListBbpsBillersResponseItemsItemAmountRule.PARTIAL,
                params = listOf(
                    AppListBbpsBillersResponseItemsItemParamsItem("consumerNo", "Consumer number", "^[0-9]{10}$", true, 10),
                ),
            ),
            AppListBbpsBillersResponseItemsItem(
                id = "gas-igl",
                name = "Indraprastha Gas",
                category = "GAS",
                fetchRequired = true,
                amountRule = AppListBbpsBillersResponseItemsItemAmountRule.EXACT,
                params = listOf(
                    AppListBbpsBillersResponseItemsItemParamsItem("bpNumber", "BP number", "^[0-9]{10}$", true, 10),
                ),
            ),
            AppListBbpsBillersResponseItemsItem(
                id = "water-djb",
                name = "Delhi Jal Board",
                category = "WATER",
                fetchRequired = false,
                amountRule = AppListBbpsBillersResponseItemsItemAmountRule.ANY,
                params = listOf(
                    AppListBbpsBillersResponseItemsItemParamsItem("kNumber", "K number", "^[0-9]{10}$", true, 10),
                ),
            ),
            AppListBbpsBillersResponseItemsItem(
                id = "bb-airtel",
                name = "Airtel Xstream Fiber",
                category = "BROADBAND",
                fetchRequired = true,
                amountRule = AppListBbpsBillersResponseItemsItemAmountRule.EXACT,
                params = listOf(
                    AppListBbpsBillersResponseItemsItemParamsItem("accountId", "Account ID", "^[A-Za-z0-9]{6,16}$", true, 16),
                ),
            ),
        )
        val filtered = all.filter { b ->
            b.category.equals(category, ignoreCase = true) &&
                (query.isBlank() || b.name.lowercase().contains(query))
        }
        return ok(AppJson.encodeToString(AppListBbpsBillersResponse(items = filtered, nextCursor = null)))
    }

    private fun handleBbpsFetch(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppFetchBbpsBillRequest>(jsonBody)
        return ok(
            AppJson.encodeToString(
                AppFetchBbpsBillResponse(
                    fetchRef = "fetch-${UUID.randomUUID().toString().take(8)}",
                    customerName = "Ramesh Verma",
                    billNumber = "BILL-${req.billerId.uppercase().take(4)}-202612",
                    billDate = "2026-12-01",
                    dueDate = "2026-12-25",
                    amount = 145000L,
                    minAmount = 10000L,
                    maxAmount = 500000L,
                    expiresAt = "2099-01-01T00:00:00Z",
                ),
            ),
        )
    }

    private fun handleBbpsQuote(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppQuoteBbpsPaymentRequest>(jsonBody)
        val fee = if (req.billAmount >= 100000L) 500L else 0L
        return ok(
            AppJson.encodeToString(
                AppQuoteBbpsPaymentResponse(
                    quoteRef = UUID.randomUUID().toString(),
                    billAmount = req.billAmount,
                    fee = fee,
                    total = req.billAmount + fee,
                    payerRequired = false,
                    expiresAt = "2099-01-01T00:00:00Z",
                ),
            ),
        )
    }

    private fun handleBbpsComplaintReasons(): RawHttpResponse = ok(
        AppJson.encodeToString(
            AppListBbpsComplaintReasonsResponse(
                items = listOf(
                    AppListBbpsComplaintReasonsResponseItemsItem("TXN_FAILED_DEBITED", "Transaction failed, amount debited"),
                    AppListBbpsComplaintReasonsResponseItemsItem("BILL_NOT_UPDATED", "Bill payment not updated by biller"),
                    AppListBbpsComplaintReasonsResponseItemsItem("DUPLICATE_PAYMENT", "Duplicate payment"),
                ),
            ),
        ),
    )

    private fun handleListBbpsComplaints(pathOrUrl: String): RawHttpResponse {
        val statusParam = pathOrUrl.substringAfter("status=", "").substringBefore("&").lowercase()
        val searchParam = pathOrUrl.substringAfter("search=", "").substringBefore("&").lowercase()
        val filtered = fakeBbpsComplaints.filter { c ->
            val stOk = statusParam.isBlank() || c.status.name.lowercase() == statusParam
            val qOk = searchParam.isBlank() || c.complaintRef.lowercase().contains(searchParam) ||
                c.description.lowercase().contains(searchParam)
            stOk && qOk
        }
        return ok(AppJson.encodeToString(AppListBbpsComplaintsResponse(items = filtered, nextCursor = null)))
    }

    private fun handleRaiseBbpsComplaint(jsonBody: String): RawHttpResponse {
        val req = AppJson.decodeFromString<AppRaiseBbpsComplaintRequest>(jsonBody)
        val item = AppListBbpsComplaintsResponseItemsItem(
            id = UUID.randomUUID().toString(),
            complaintRef = "CMP-${1000 + fakeBbpsComplaints.size}",
            transactionId = req.transactionId,
            disposition = req.disposition,
            dispositionLabel = when (req.disposition) {
                "TXN_FAILED_DEBITED" -> "Transaction failed, amount debited"
                "BILL_NOT_UPDATED" -> "Bill payment not updated by biller"
                "DUPLICATE_PAYMENT" -> "Duplicate payment"
                else -> req.disposition
            },
            description = req.description,
            status = AppListBbpsComplaintsResponseItemsItemStatus.OPEN,
            resolution = null,
            createdAt = "2026-12-14T10:30:00Z",
            updatedAt = "2026-12-14T10:30:00Z",
        )
        fakeBbpsComplaints.add(0, item)
        return RawHttpResponse(
            status = 201,
            body = AppJson.encodeToString(item).toByteArray(Charsets.UTF_8),
            etag = null,
            requestId = "fake-r${requestCounter.getAndIncrement()}",
            durationMs = 10,
        )
    }

    private fun handlePostalLookup(pathOrUrl: String): RawHttpResponse {
        val pin = pathOrUrl.substringAfterLast("/").substringBefore("?")
        return ok(
            AppJson.encodeToString(
                AppLookupPostalCodeResponse(
                    pinCode = pin,
                    offices = listOf(
                        AppLookupPostalCodeResponseOfficesItem("Connaught Place", "New Delhi", "Delhi"),
                        AppLookupPostalCodeResponseOfficesItem("Parliament Street", "New Delhi", "Delhi"),
                    ),
                ),
            ),
        )
    }

    private fun handleCreateTransaction(jsonBody: String, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotencyResponses[idempotencyKey]?.let { replayed ->
                return ok(AppJson.encodeToString(replayed))
            }
        }
        val req = AppJson.decodeFromString<AppCreateTransactionRequest>(jsonBody)
        when (req.tpin) {
            "000000" -> {
                tpinAttemptsLeft = (tpinAttemptsLeft - 1).coerceAtLeast(1)
                return problem(401, "TPIN_INVALID", "Incorrect TPIN. Please try again.", tpinAttemptsLeft.toLong())
            }
            "999999" -> return problem(429, "MONEY_COOLDOWN", "Please wait 30 seconds before trying again.")
            "888888" -> return problem(403, "SERVICE_NOT_ENABLED", "This service is not enabled for your account.")
        }
        val id = UUID.randomUUID().toString()
        val isPendingCase = req.amount == 145500L || req.amount == 145000L || req.amount == 39900L
        val isFailedCase = req.amount == 1500L
        val state = when {
            isFailedCase -> AppCreateTransactionResponseState.FAILED
            isPendingCase -> AppCreateTransactionResponseState.PENDING
            else -> AppCreateTransactionResponseState.SUCCESS
        }
        val serviceResp = when (req.service) {
            AppCreateTransactionRequestService.BBPS -> AppCreateTransactionResponseService.BBPS
            else -> AppCreateTransactionResponseService.RECHARGE
        }
        val message = when (state) {
            AppCreateTransactionResponseState.SUCCESS -> "Payment completed successfully."
            AppCreateTransactionResponseState.PENDING -> "Awaiting confirmation from partner. Check status shortly."
            AppCreateTransactionResponseState.FAILED -> "The operator declined this request."
            AppCreateTransactionResponseState.REVERSED -> "The payment was reversed."
        }
        val created = AppCreateTransactionResponse(
            id = id,
            service = serviceResp,
            amount = req.amount,
            state = state,
            reason = null,
            partnerRef = "FAKE${id.take(8).uppercase()}",
            createdAt = "2026-12-12T12:15:00Z",
            updatedAt = "2026-12-12T12:15:00Z",
            completedAt = if (state == AppCreateTransactionResponseState.SUCCESS) "2026-12-12T12:15:02Z" else null,
            reversedAt = null,
            message = message,
        )
        if (!idempotencyKey.isNullOrBlank()) {
            idempotencyResponses[idempotencyKey] = created
        }
        fakeTransactions[id] = AppGetTransactionResponse(
            id = id,
            service = when (req.service) {
                AppCreateTransactionRequestService.BBPS -> AppGetTransactionResponseService.BBPS
                else -> AppGetTransactionResponseService.RECHARGE
            },
            amount = req.amount,
            state = when (state) {
                AppCreateTransactionResponseState.SUCCESS -> AppGetTransactionResponseState.SUCCESS
                AppCreateTransactionResponseState.PENDING -> AppGetTransactionResponseState.PENDING
                AppCreateTransactionResponseState.FAILED -> AppGetTransactionResponseState.FAILED
                AppCreateTransactionResponseState.REVERSED -> AppGetTransactionResponseState.REVERSED
            },
            reason = null,
            partnerRef = created.partnerRef,
            createdAt = created.createdAt,
            updatedAt = created.updatedAt,
            completedAt = created.completedAt,
            reversedAt = null,
            message = message,
        )
        return ok(AppJson.encodeToString(created))
    }

    companion object {
        const val FAKE_AGENT_CODE = "10000001"
        const val FAKE_OTP = "123456"
        const val TXN_RECHARGE_OK = "11111111-1111-1111-1111-111111111101"
        const val TXN_BBPS_PENDING = "11111111-1111-1111-1111-111111111102"
        const val TXN_DMT_OK = "11111111-1111-1111-1111-111111111103"
        const val TXN_RECHARGE_FAILED = "11111111-1111-1111-1111-111111111104"
        const val TXN_AEPS_OK = "11111111-1111-1111-1111-111111111105"
        const val TXN_SETTLEMENT_OK = "11111111-1111-1111-1111-111111111106"
    }
}

/** Every service the app has a module for, so all modules show on the fake backend. */
private val FAKE_SERVICES = listOf("recharge", "bbps", "bc", "settlement", "aeps", "upi", "pg", "cms", "network")
