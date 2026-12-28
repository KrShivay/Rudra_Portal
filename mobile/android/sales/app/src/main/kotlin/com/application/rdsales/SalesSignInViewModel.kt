package com.application.rdsales

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldAuthBindDeviceRequest
import com.application.rdsales.api.generated.FieldAuthLoginRequest
import com.application.rdsales.api.generated.FieldAuthLoginRequestCaptcha
import com.application.rdsales.api.generated.FieldAuthOtpVerifyRequest
import dev.rd.session.DeviceKeys
import dev.rd.session.SessionAuthException
import dev.rd.session.TokenStore
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class SalesSignInStep {
    SIGN_IN,
    OTP,
    BINDING,
}

data class SalesOutcomeError(
    val title: String,
    val message: String,
    val code: String? = null,
    val requestId: String? = null,
)

data class SalesSignInUiState(
    val step: SalesSignInStep = SalesSignInStep.SIGN_IN,
    val loading: Boolean = false,
    val captchaId: String? = null,
    val captchaImage: String? = null,
    val captchaLength: Int = 5,
    val captchaLoading: Boolean = false,
    val challengeId: String? = null,
    val maskedMobile: String = "",
    val resendInSeconds: Int? = null,
    val sendsLeft: Int? = null,
    val mobileError: String? = null,
    val captchaError: String? = null,
    val otpError: String? = null,
    val sessionNotice: String? = null,
    val outcomeError: SalesOutcomeError? = null,
    val authenticated: Boolean = false,
)

/**
 * Sign-in state machine for Sales app: captcha -> mobile+captcha login -> OTP (with resend &
 * sends left) -> device binding -> active session.
 *
 * Security: OTP codes and tokens are never written to [SavedStateHandle].
 */
class SalesSignInViewModel(
    private val savedStateHandle: SavedStateHandle,
    private val authApi: SalesAuthApi,
    private val session: SalesSessionManager,
    private val tokenStore: TokenStore,
    private val deviceKeys: DeviceKeys,
    private val deviceModel: String,
    private val appVersion: String,
    private val langProvider: () -> String = { "en" },
    initialSessionNotice: String? = null,
) : ViewModel() {

    private fun strings(): SalesMessageSet = SalesStrings.forLang(langProvider())

    private val mutableState = MutableStateFlow(restoreState(initialSessionNotice))
    val state: StateFlow<SalesSignInUiState> = mutableState.asStateFlow()

    private var countdownJob: Job? = null

    init {
        val current = mutableState.value
        if (current.step == SalesSignInStep.OTP && (current.resendInSeconds ?: 0) > 0) {
            startResendCountdown(current.resendInSeconds!!)
        }
    }

    fun bootstrap() {
        val current = mutableState.value
        if (session.state.value is SalesSessionState.Active) {
            updateState { copy(authenticated = true, loading = false) }
            return
        }
        if (current.step == SalesSignInStep.SIGN_IN && current.captchaId == null) {
            refreshCaptcha()
        }
    }

    fun onSessionStateChanged(sessionState: SalesSessionState, notice: String? = null) {
        when (sessionState) {
            is SalesSessionState.Active -> updateState { copy(authenticated = true, loading = false) }
            SalesSessionState.SignedOut -> {
                if (mutableState.value.authenticated) {
                    countdownJob?.cancel()
                    updateState {
                        copy(
                            authenticated = false,
                            step = SalesSignInStep.SIGN_IN,
                            loading = false,
                            challengeId = null,
                            maskedMobile = "",
                            resendInSeconds = null,
                            sendsLeft = null,
                            otpError = null,
                            sessionNotice = notice ?: strings().sessionExpiredMessage,
                        )
                    }
                    persistStepState()
                    refreshCaptcha()
                } else if (notice != null) {
                    updateState { copy(sessionNotice = notice) }
                }
            }
        }
    }

    fun refreshCaptcha(clearError: Boolean = true) {
        viewModelScope.launch {
            updateState {
                copy(
                    captchaLoading = true,
                    captchaError = if (clearError) null else captchaError,
                )
            }
            try {
                val captcha = authApi.captcha()
                updateState {
                    copy(
                        captchaId = captcha.id,
                        captchaImage = captcha.image,
                        captchaLength = captcha.length.toInt(),
                        captchaLoading = false,
                    )
                }
                persistStepState()
            } catch (error: SessionAuthException) {
                updateState {
                    copy(
                        captchaLoading = false,
                        outcomeError = error.toOutcomeError(),
                    )
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        captchaLoading = false,
                        outcomeError = SalesOutcomeError(
                            title = strings().signInErrorTitle,
                            message = strings().captchaLoadFailed,
                        ),
                    )
                }
            }
        }
    }

    fun submitLogin(mobile: String, captchaAnswer: String) {
        val trimmedMobile = mobile.trim()
        val trimmedCaptcha = captchaAnswer.trim()

        val mobileError = if (!MOBILE_REGEX.matches(trimmedMobile)) strings().mobileErrorInvalid else null
        val captchaError = if (trimmedCaptcha.isEmpty()) strings().captchaErrorEmpty else null

        if (mobileError != null || captchaError != null) {
            updateState { copy(mobileError = mobileError, captchaError = captchaError) }
            return
        }

        val captchaId = mutableState.value.captchaId
        if (captchaId == null) {
            refreshCaptcha()
            updateState { copy(captchaError = strings().captchaLoadFailed) }
            return
        }

        viewModelScope.launch {
            updateState {
                copy(
                    loading = true,
                    mobileError = null,
                    captchaError = null,
                    sessionNotice = null,
                )
            }
            try {
                val resp = authApi.login(
                    FieldAuthLoginRequest(
                        mobile = trimmedMobile,
                        captcha = FieldAuthLoginRequestCaptcha(id = captchaId, answer = trimmedCaptcha),
                    ),
                )
                val resend = resp.resendIn?.toInt()
                updateState {
                    copy(
                        step = SalesSignInStep.OTP,
                        loading = false,
                        challengeId = resp.challengeId,
                        maskedMobile = resp.maskedMobile,
                        resendInSeconds = resend,
                        sendsLeft = resp.sendsLeft.toInt(),
                        otpError = null,
                    )
                }
                persistStepState()
                if (resend != null && resend > 0) startResendCountdown(resend)
            } catch (error: SessionAuthException) {
                if (error.code == "CAPTCHA_INVALID") {
                    updateState {
                        copy(
                            loading = false,
                            captchaError = error.serverMessageOrDefault(strings().captchaLoadFailed),
                        )
                    }
                    refreshCaptcha(clearError = false)
                } else {
                    updateState {
                        copy(
                            loading = false,
                            outcomeError = error.toOutcomeError(),
                        )
                    }
                    if (error.status == 422 || error.status == 400) {
                        refreshCaptcha(clearError = false)
                    }
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = SalesOutcomeError(
                            title = strings().signInErrorTitle,
                            message = strings().noNetworkMessage,
                        ),
                    )
                }
            }
        }
    }

    fun resendOtp() {
        val challengeId = mutableState.value.challengeId ?: return
        val sendsLeft = mutableState.value.sendsLeft
        if (sendsLeft != null && sendsLeft <= 0) return
        if ((mutableState.value.resendInSeconds ?: 0) > 0) return

        viewModelScope.launch {
            updateState { copy(loading = true, otpError = null) }
            try {
                val resp = authApi.resendOtp(challengeId)
                val resend = resp.resendIn?.toInt()
                updateState {
                    copy(
                        loading = false,
                        resendInSeconds = resend,
                        sendsLeft = resp.sendsLeft.toInt(),
                    )
                }
                persistStepState()
                if (resend != null && resend > 0) startResendCountdown(resend)
            } catch (error: SessionAuthException) {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = error.toOutcomeError(),
                    )
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = SalesOutcomeError(
                            title = strings().signInErrorTitle,
                            message = strings().noNetworkMessage,
                        ),
                    )
                }
            }
        }
    }

    fun submitOtp(code: String) {
        val trimmed = code.trim()
        if (!OTP_REGEX.matches(trimmed)) {
            updateState { copy(otpError = strings().otpErrorIncomplete) }
            return
        }
        val challengeId = mutableState.value.challengeId
        if (challengeId == null) {
            changeNumber()
            return
        }

        viewModelScope.launch {
            updateState { copy(loading = true, otpError = null) }
            try {
                authApi.verifyOtp(challengeId, FieldAuthOtpVerifyRequest(code = trimmed))
                countdownJob?.cancel()
                updateState { copy(step = SalesSignInStep.BINDING, loading = true) }
                persistStepState()
                bindDevice(challengeId)
            } catch (error: SessionAuthException) {
                if (error.code == "OTP_INVALID") {
                    updateState {
                        copy(
                            loading = false,
                            otpError = error.serverMessageOrDefault(strings().otpErrorIncomplete),
                        )
                    }
                } else {
                    updateState {
                        copy(
                            loading = false,
                            outcomeError = error.toOutcomeError(),
                        )
                    }
                    if (error.code == "SALES_CHALLENGE_INVALID") {
                        changeNumber(keepOutcomeError = true)
                    }
                }
            } catch (_: Exception) {
                updateState {
                    copy(
                        loading = false,
                        outcomeError = SalesOutcomeError(
                            title = strings().signInErrorTitle,
                            message = strings().noNetworkMessage,
                        ),
                    )
                }
            }
        }
    }

    private suspend fun bindDevice(challengeId: String) {
        try {
            val pubKey = deviceKeys.devicePublicKeySpki()
            val bound = authApi.bindDevice(
                FieldAuthBindDeviceRequest(
                    challengeId = challengeId,
                    installId = tokenStore.installId,
                    publicKey = pubKey,
                    model = deviceModel,
                    appVersion = appVersion,
                ),
            )
            session.activateBoundSession(
                deviceId = bound.deviceId,
                accessToken = bound.accessToken,
                refreshToken = bound.refreshToken,
                expiresIn = bound.expiresIn,
                employeeCode = bound.employeeCode,
            )
            updateState {
                copy(
                    loading = false,
                    authenticated = true,
                    challengeId = null,
                    maskedMobile = "",
                    resendInSeconds = null,
                    sendsLeft = null,
                )
            }
            persistStepState()
        } catch (error: SessionAuthException) {
            updateState {
                copy(
                    step = SalesSignInStep.SIGN_IN,
                    loading = false,
                    challengeId = null,
                    outcomeError = error.toOutcomeError(),
                )
            }
            persistStepState()
            refreshCaptcha()
        } catch (_: Exception) {
            updateState {
                copy(
                    step = SalesSignInStep.SIGN_IN,
                    loading = false,
                    challengeId = null,
                    outcomeError = SalesOutcomeError(
                        title = strings().signInErrorTitle,
                        message = strings().noNetworkMessage,
                    ),
                )
            }
            persistStepState()
            refreshCaptcha()
        }
    }

    fun changeNumber(keepOutcomeError: Boolean = false) {
        countdownJob?.cancel()
        updateState {
            copy(
                step = SalesSignInStep.SIGN_IN,
                loading = false,
                challengeId = null,
                maskedMobile = "",
                resendInSeconds = null,
                sendsLeft = null,
                otpError = null,
                outcomeError = if (keepOutcomeError) outcomeError else null,
            )
        }
        persistStepState()
        refreshCaptcha()
    }

    fun dismissOutcomeError() {
        updateState { copy(outcomeError = null) }
    }

    fun dismissSessionNotice() {
        updateState { copy(sessionNotice = null) }
    }

    private fun startResendCountdown(initialSeconds: Int) {
        countdownJob?.cancel()
        countdownJob = viewModelScope.launch {
            var remaining = initialSeconds
            while (remaining > 0) {
                delay(1_000L)
                remaining -= 1
                updateState { copy(resendInSeconds = remaining) }
                savedStateHandle[KEY_RESEND_IN] = remaining
            }
        }
    }

    private fun SessionAuthException.serverMessageOrDefault(fallback: String): String =
        message.takeIf { it.isNotBlank() && it != code } ?: fallback

    private fun SessionAuthException.toOutcomeError(): SalesOutcomeError {
        val s = strings()
        val msg = when {
            code == "NETWORK" || code == "TIMEOUT" || status == null && code != "RATE_LIMITED" -> s.noNetworkMessage
            code == "RATE_LIMITED" || status == 429 -> {
                val wait = retryAfterSeconds
                if (message.isNotBlank() && message != code) {
                    message
                } else if (wait != null && wait > 0) {
                    s.rateLimitedWaitMessage(wait)
                } else {
                    s.rateLimitedMessage
                }
            }
            isSessionReplaced -> s.sessionReplacedMessage
            message.isNotBlank() && message != code -> message
            else -> s.unexpectedErrorMessage
        }
        return SalesOutcomeError(
            title = s.signInErrorTitle,
            message = msg,
            code = code,
            requestId = requestId,
        )
    }

    private inline fun updateState(transform: SalesSignInUiState.() -> SalesSignInUiState) {
        mutableState.update(transform)
    }

    private fun persistStepState() {
        val current = mutableState.value
        savedStateHandle[KEY_STEP] = current.step.name
        savedStateHandle[KEY_CHALLENGE_ID] = current.challengeId
        savedStateHandle[KEY_MASKED_MOBILE] = current.maskedMobile
        savedStateHandle[KEY_RESEND_IN] = current.resendInSeconds
        savedStateHandle[KEY_SENDS_LEFT] = current.sendsLeft
        savedStateHandle[KEY_CAPTCHA_ID] = current.captchaId
    }

    private fun restoreState(initialSessionNotice: String?): SalesSignInUiState {
        val step = savedStateHandle.get<String>(KEY_STEP)
            ?.let { runCatching { SalesSignInStep.valueOf(it) }.getOrNull() }
            ?: SalesSignInStep.SIGN_IN
        // If process died during BINDING, return to SIGN_IN cleanly.
        val safeStep = if (step == SalesSignInStep.BINDING) SalesSignInStep.SIGN_IN else step
        val challengeId = savedStateHandle.get<String>(KEY_CHALLENGE_ID)
        val resolvedStep = if (safeStep == SalesSignInStep.OTP && challengeId == null) {
            SalesSignInStep.SIGN_IN
        } else {
            safeStep
        }
        return SalesSignInUiState(
            step = resolvedStep,
            challengeId = if (resolvedStep == SalesSignInStep.OTP) challengeId else null,
            maskedMobile = savedStateHandle.get<String>(KEY_MASKED_MOBILE).orEmpty(),
            resendInSeconds = savedStateHandle.get<Int>(KEY_RESEND_IN),
            sendsLeft = savedStateHandle.get<Int>(KEY_SENDS_LEFT),
            captchaId = savedStateHandle.get<String>(KEY_CAPTCHA_ID),
            sessionNotice = initialSessionNotice,
        )
    }

    companion object {
        private val MOBILE_REGEX = Regex("^[6-9]\\d{9}$")
        private val OTP_REGEX = Regex("^\\d{6}$")

        private const val KEY_STEP = "sales.signin.step"
        private const val KEY_CHALLENGE_ID = "sales.signin.challenge_id"
        private const val KEY_MASKED_MOBILE = "sales.signin.masked_mobile"
        private const val KEY_RESEND_IN = "sales.signin.resend_in"
        private const val KEY_SENDS_LEFT = "sales.signin.sends_left"
        private const val KEY_CAPTCHA_ID = "sales.signin.captcha_id"
    }
}
