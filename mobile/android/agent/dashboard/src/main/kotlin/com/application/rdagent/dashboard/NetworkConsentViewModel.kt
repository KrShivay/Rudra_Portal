package com.application.rdagent.dashboard

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetNetworkConsentOtpDeliveryResponse
import com.application.rdagent.common.api.generated.AppGetNetworkConsentOtpDeliveryResponseStatus
import com.application.rdagent.common.api.generated.AppGetNetworkConsentResponse
import com.application.rdagent.common.api.generated.AppIssueNetworkConsentOtpRequest
import com.application.rdagent.common.api.generated.AppIssueNetworkConsentOtpResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSetNetworkConsentRequest
import com.application.rdagent.common.api.generated.AppSetNetworkConsentResponse
import com.application.rdagent.common.api.generated.AppSetNetworkReversalConsentRequest
import com.application.rdagent.common.api.generated.AppSetNetworkReversalConsentRequestOtp
import com.application.rdagent.common.api.generated.AppSetNetworkReversalConsentResponse
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

data class NetworkConsentMessageSet(
    val title: String,
    val creditTitle: String,
    val creditLoading: String,
    val creditUnavailable: String,
    val noDistributor: String,
    val creditAcceptedState: String,
    val creditNotAcceptedState: String,
    val acceptCredit: String,
    val withdrawCredit: String,
    val creditAcceptedToast: String,
    val creditWithdrawnToast: String,
    val reversalTitle: String,
    val reversalTermsV1: String,
    val reversalAccepted: String,
    val reversalWithdrawn: String,
    val reversalAwaiting: String,
    val acceptReversal: String,
    val withdrawReversal: String,
    val otpInstruction: String,
    val otpLabel: String,
    val verifyOtp: String,
    val resendOtp: String,
    val cancel: String,
    val otpExpired: String,
    val deliveryFailedFallback: String,
    val cooldownLabel: (Int) -> String,
    val sendsLeftLabel: (Long) -> String,
    val attemptsLeftLabel: (Long) -> String,
)

object NetworkConsentStrings {
    val en = NetworkConsentMessageSet(
        title = "Network consent",
        creditTitle = "Network credit consent",
        creditLoading = "Loading credit consent…",
        creditUnavailable = "Credit consent is unavailable.",
        noDistributor = "This account has no distributor for network credit.",
        creditAcceptedState = "Consent accepted",
        creditNotAcceptedState = "Consent not accepted",
        acceptCredit = "Accept consent",
        withdrawCredit = "Withdraw consent",
        creditAcceptedToast = "Credit consent accepted.",
        creditWithdrawnToast = "Credit consent withdrawn.",
        reversalTitle = "Network reversal consent",
        reversalTermsV1 = "Allow your current distributor to pull funds from your wallet. You can withdraw consent for future reversals at any time.",
        reversalAccepted = "Reversal consent accepted.",
        reversalWithdrawn = "Reversal consent withdrawn.",
        reversalAwaiting = "Reversal consent is off.",
        acceptReversal = "Accept reversal consent",
        withdrawReversal = "Withdraw reversal consent",
        otpInstruction = "Enter the SMS code sent to your registered mobile number.",
        otpLabel = "SMS OTP",
        verifyOtp = "Verify OTP",
        resendOtp = "Resend OTP",
        cancel = "Cancel",
        otpExpired = "This OTP has expired.",
        deliveryFailedFallback = "SMS delivery failed. Please resend.",
        cooldownLabel = { s -> "Resend in ${s}s" },
        sendsLeftLabel = { n -> "Resends left: $n" },
        attemptsLeftLabel = { n -> "Attempts left for this code: $n" },
    )

    val hi = NetworkConsentMessageSet(
        title = "नेटवर्क सहमति",
        creditTitle = "नेटवर्क क्रेडिट सहमति",
        creditLoading = "क्रेडिट सहमति लोड हो रही है…",
        creditUnavailable = "क्रेडिट सहमति उपलब्ध नहीं है।",
        noDistributor = "इस खाते में नेटवर्क क्रेडिट के लिए कोई वितरक नहीं है।",
        creditAcceptedState = "सहमति मिली",
        creditNotAcceptedState = "सहमति नहीं मिली",
        acceptCredit = "सहमति दें",
        withdrawCredit = "सहमति वापस लें",
        creditAcceptedToast = "क्रेडिट सहमति दी गई।",
        creditWithdrawnToast = "क्रेडिट सहमति वापस ली गई।",
        reversalTitle = "नेटवर्क रिवर्सल की सहमति",
        reversalTermsV1 = "अपने मौजूदा वितरक को अपने वॉलेट से पैसे वापस लेने की अनुमति दें। आगे के रिवर्सल के लिए आप किसी भी समय सहमति वापस ले सकते हैं।",
        reversalAccepted = "रिवर्सल की सहमति दी गई।",
        reversalWithdrawn = "रिवर्सल की सहमति वापस ली गई।",
        reversalAwaiting = "रिवर्सल की सहमति बंद है।",
        acceptReversal = "रिवर्सल की सहमति दें",
        withdrawReversal = "रिवर्सल की सहमति वापस लें",
        otpInstruction = "अपने पंजीकृत मोबाइल नंबर पर भेजा गया SMS कोड दर्ज करें।",
        otpLabel = "SMS OTP",
        verifyOtp = "OTP सत्यापित करें",
        resendOtp = "OTP फिर भेजें",
        cancel = "रद्द करें",
        otpExpired = "इस OTP की समय सीमा समाप्त हो गई है।",
        deliveryFailedFallback = "SMS डिलीवरी विफल रही। कृपया फिर भेजें।",
        cooldownLabel = { s -> "$s सेकंड में फिर भेजें" },
        sendsLeftLabel = { n -> "फिर भेजने के शेष मौके: $n" },
        attemptsLeftLabel = { n -> "इस कोड के शेष प्रयास: $n" },
    )

    fun forLocale(locale: Locale = Locale.getDefault()): NetworkConsentMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberNetworkConsentStrings(): NetworkConsentMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return NetworkConsentStrings.forLocale(locale)
}

data class ReversalOtpChallenge(
    val challengeId: String,
    val expiresAtMs: Long,
    val resendAtMs: Long,
    val sendsLeft: Long,
)

data class NetworkConsentUiState(
    val loading: Boolean = false,
    val loadError: UiError? = null,
    val consent: AppGetNetworkConsentResponse? = null,
    val savingCredit: Boolean = false,
    val creditFeedback: String? = null,
    val creditError: String? = null,
    val otpOpen: Boolean = false,
    val issuingOtp: Boolean = false,
    val savingReversal: Boolean = false,
    val challenge: ReversalOtpChallenge? = null,
    val otpCode: String = "",
    val retryAtMs: Long = 0L,
    val deliveryFailedMessage: String? = null,
    val reversalStatusMessage: String? = null,
    val inlineOtpErrorCode: String? = null,
    val inlineOtpErrorMessage: String? = null,
    val attemptsLeft: Long? = null,
    val dialogError: UiError? = null,
)

class NetworkConsentViewModel(
    private val host: AgentHost,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow(NetworkConsentUiState())
    val state: StateFlow<NetworkConsentUiState> = _state.asStateFlow()

    companion object {
        private val INLINE_OTP_CODES = setOf(
            "OTP_INVALID",
            "OTP_EXPIRED",
            "OTP_LIMIT_REACHED",
            "OTP_RESEND_COOLDOWN",
        )
    }

    suspend fun load() {
        _state.update { it.copy(loading = true, loadError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appGetNetworkConsent(),
                responseSerializer = AppGetNetworkConsentResponse.serializer(),
            )
            _state.update { it.copy(loading = false, consent = response, loadError = null) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(loading = false, loadError = error.toUiError()) }
        }
    }

    suspend fun toggleCreditConsent() {
        val current = _state.value
        val consent = current.consent ?: return
        val managerId = consent.managerId ?: return
        if (current.savingCredit) return
        _state.update { it.copy(savingCredit = true, creditError = null, creditFeedback = null) }
        try {
            val req = AppSetNetworkConsentRequest(
                accepted = !consent.accepted,
                termsVersion = consent.termsVersion,
                managerId = managerId,
            )
            val result = host.call(
                route = AppRoutes.appSetNetworkConsent(),
                responseSerializer = AppSetNetworkConsentResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppSetNetworkConsentRequest.serializer(), req),
            )
            _state.update {
                it.copy(
                    savingCredit = false,
                    consent = AppGetNetworkConsentResponse(
                        accepted = result.accepted,
                        termsVersion = result.termsVersion,
                        terms = result.terms,
                        updatedAt = result.updatedAt,
                        managerId = result.managerId,
                        reversal = AppGetNetworkConsentResponse(
                            accepted = result.accepted,
                            termsVersion = result.termsVersion,
                            terms = result.terms,
                            updatedAt = result.updatedAt,
                            managerId = result.managerId,
                            reversal = consent.reversal.copy(
                                accepted = result.reversal.accepted,
                                termsVersion = result.reversal.termsVersion,
                                terms = result.reversal.terms,
                                updatedAt = result.reversal.updatedAt,
                            ),
                        ).reversal,
                    ),
                    creditFeedback = if (result.accepted) "accepted" else "withdrawn",
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            _state.update { it.copy(savingCredit = false, creditError = error.message) }
        }
    }

    fun updateOtpCode(input: String) {
        val cleaned = input.filter { it.isDigit() }.take(6)
        _state.update {
            it.copy(
                otpCode = cleaned,
                inlineOtpErrorCode = if (it.inlineOtpErrorCode == "OTP_INVALID") null else it.inlineOtpErrorCode,
                inlineOtpErrorMessage = if (it.inlineOtpErrorCode == "OTP_INVALID") null else it.inlineOtpErrorMessage,
            )
        }
    }

    fun cancelOtp() {
        _state.update {
            it.copy(
                otpOpen = false,
                otpCode = "",
                inlineOtpErrorCode = null,
                inlineOtpErrorMessage = null,
            )
        }
    }

    fun dismissDialogError() {
        _state.update { it.copy(dialogError = null) }
    }

    suspend fun sendReversalOtp() {
        val current = _state.value
        val consent = current.consent ?: return
        val managerId = consent.managerId ?: return
        if (current.issuingOtp || current.savingReversal) return

        val now = clock()
        val challenge = current.challenge
        val notExpired = challenge != null && now < challenge.expiresAtMs
        val cooldownActive = maxOf(current.retryAtMs, challenge?.resendAtMs ?: 0L) > now
        if (cooldownActive || (notExpired && challenge?.sendsLeft == 0L)) return

        _state.update {
            it.copy(
                otpOpen = true,
                issuingOtp = true,
                inlineOtpErrorCode = null,
                inlineOtpErrorMessage = null,
                attemptsLeft = null,
                deliveryFailedMessage = null,
                reversalStatusMessage = null,
                dialogError = null,
            )
        }
        try {
            val req = AppIssueNetworkConsentOtpRequest(
                termsVersion = consent.reversal.termsVersion,
                managerId = managerId,
            )
            val result = host.call(
                route = AppRoutes.appIssueNetworkConsentOtp(),
                responseSerializer = AppIssueNetworkConsentOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppIssueNetworkConsentOtpRequest.serializer(), req),
            )
            val issuedAt = clock()
            _state.update {
                it.copy(
                    issuingOtp = false,
                    otpCode = "",
                    challenge = ReversalOtpChallenge(
                        challengeId = result.challengeId,
                        expiresAtMs = issuedAt + result.expiresIn * 1000L,
                        resendAtMs = issuedAt + (result.resendIn ?: 0L) * 1000L,
                        sendsLeft = result.sendsLeft,
                    ),
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            applyReversalError(error)
        }
    }

    suspend fun pollOtpDelivery() {
        val current = _state.value
        val challenge = current.challenge ?: return
        if (!current.otpOpen || clock() >= challenge.expiresAtMs) return
        try {
            val delivery = host.call(
                route = AppRoutes.appGetNetworkConsentOtpDelivery(challenge.challengeId),
                responseSerializer = AppGetNetworkConsentOtpDeliveryResponse.serializer(),
            )
            if (delivery.status == AppGetNetworkConsentOtpDeliveryResponseStatus.FAILED) {
                _state.update {
                    it.copy(deliveryFailedMessage = delivery.message ?: "SMS delivery failed.")
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
            }
        }
    }

    suspend fun verifyReversalConsent() {
        val current = _state.value
        val consent = current.consent ?: return
        val managerId = consent.managerId ?: return
        val challenge = current.challenge ?: return
        if (current.issuingOtp || current.savingReversal) return
        if (clock() >= challenge.expiresAtMs || current.otpCode.length != 6) return
        if (current.deliveryFailedMessage != null || current.attemptsLeft == 0L) return

        val code = current.otpCode
        _state.update {
            it.copy(
                savingReversal = true,
                otpCode = "",
                inlineOtpErrorCode = null,
                inlineOtpErrorMessage = null,
                reversalStatusMessage = null,
                dialogError = null,
            )
        }
        try {
            val req = AppSetNetworkReversalConsentRequest(
                accepted = true,
                termsVersion = consent.reversal.termsVersion,
                managerId = managerId,
                otp = AppSetNetworkReversalConsentRequestOtp(
                    challengeId = challenge.challengeId,
                    code = code,
                ),
            )
            val result = host.call(
                route = AppRoutes.appSetNetworkReversalConsent(),
                responseSerializer = AppSetNetworkReversalConsentResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppSetNetworkReversalConsentRequest.serializer(), req),
            )
            _state.update {
                it.copy(
                    savingReversal = false,
                    otpOpen = false,
                    challenge = null,
                    consent = consent.copy(
                        accepted = result.accepted,
                        termsVersion = result.termsVersion,
                        terms = result.terms,
                        updatedAt = result.updatedAt,
                        managerId = result.managerId,
                        reversal = consent.reversal.copy(
                            accepted = result.reversal.accepted,
                            termsVersion = result.reversal.termsVersion,
                            terms = result.reversal.terms,
                            updatedAt = result.reversal.updatedAt,
                        ),
                    ),
                    reversalStatusMessage = if (result.reversal.accepted) "accepted" else "withdrawn",
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            applyReversalError(error)
        }
    }

    suspend fun withdrawReversalConsent() {
        val current = _state.value
        val consent = current.consent ?: return
        val managerId = consent.managerId ?: return
        if (current.issuingOtp || current.savingReversal) return

        _state.update {
            it.copy(
                savingReversal = true,
                reversalStatusMessage = null,
                dialogError = null,
            )
        }
        try {
            val req = AppSetNetworkReversalConsentRequest(
                accepted = false,
                termsVersion = consent.reversal.termsVersion,
                managerId = managerId,
                otp = null,
            )
            val result = host.call(
                route = AppRoutes.appSetNetworkReversalConsent(),
                responseSerializer = AppSetNetworkReversalConsentResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppSetNetworkReversalConsentRequest.serializer(), req),
            )
            _state.update {
                it.copy(
                    savingReversal = false,
                    otpOpen = false,
                    challenge = null,
                    consent = consent.copy(
                        accepted = result.accepted,
                        termsVersion = result.termsVersion,
                        terms = result.terms,
                        updatedAt = result.updatedAt,
                        managerId = result.managerId,
                        reversal = consent.reversal.copy(
                            accepted = result.reversal.accepted,
                            termsVersion = result.reversal.termsVersion,
                            terms = result.reversal.terms,
                            updatedAt = result.reversal.updatedAt,
                        ),
                    ),
                    reversalStatusMessage = if (result.reversal.accepted) "accepted" else "withdrawn",
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                return
            }
            applyReversalError(error)
        }
    }

    private fun applyReversalError(error: AgentCallException) {
        val retryAfter = error.retryAfterSeconds
        val newRetryAtMs = if (retryAfter != null && retryAfter > 0) {
            clock() + retryAfter * 1000L
        } else {
            _state.value.retryAtMs
        }
        if (error.code in INLINE_OTP_CODES) {
            _state.update {
                it.copy(
                    issuingOtp = false,
                    savingReversal = false,
                    retryAtMs = newRetryAtMs,
                    inlineOtpErrorCode = error.code,
                    inlineOtpErrorMessage = error.message,
                    attemptsLeft = error.attemptsLeft ?: it.attemptsLeft,
                )
            }
        } else {
            _state.update {
                it.copy(
                    issuingOtp = false,
                    savingReversal = false,
                    retryAtMs = newRetryAtMs,
                    dialogError = error.toUiError(),
                )
            }
        }
    }
}
